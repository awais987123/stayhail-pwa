# StayHail Reels — backend guide

Short (5–10 s) vertical property videos. Hosts upload them, the server processes them with FFmpeg, an
admin approves each one, and approved reels appear in a public, scrollable feed. Travellers can like,
save and share them and open the property.

**Cost: zero.** Everything runs on the existing stack:

| Piece | Implementation |
|---|---|
| Storage | Local disk: `STORAGE_DIR/reels/…`, the same Docker volume as photos |
| Processing | FFmpeg and ffprobe on the same server (free, open source) |
| Queue | A PostgreSQL table; no Redis |
| Auth | The existing JWT and row-level security |
| Moderation | The existing admin API and audit log |

There are no third-party video, CDN, analytics or processing services. Reels charge nothing and don't
touch offers, bookings, payments or payouts. The codebase has no host top-up or credit system, so
there is nothing for reels to deduct.

---

## 1. How it works

```
host app ──multipart──▶ POST /v1/host/reels
                           1. role + property ownership + eligibility + daily limit   (SQL: reel_upload_check)
                           2. quota / free-disk check
                           3. stream to reels/tmp (never held in memory), size limit
                           4. MP4 signature + ffprobe: H.264, AAC/no audio, 5–10 s, vertical, sane size
                           5. row + job in one transaction; file moved to reels/originals/<id>.mp4
                        ◀── 201 {status: "processing"}
worker (inside the API process, PostgreSQL queue, FOR UPDATE SKIP LOCKED)
                           6. re-probe original → FFmpeg → 9:16 H.264/AAC, ≤1080×1920, ≤30 fps,
                              capped bitrate, faststart, metadata (GPS!) stripped
                           7. thumbnail JPEG → files renamed into processed/ and thumbnails/
                           8. processing_status = ready  (moderation_status = pending_review)
admin dashboard ──▶ POST /admin/reels/:id/approve  (only if ready)  → published  + audit log
traveller app   ──▶ GET  /v1/reels  (anonymous OK) → playback_url → GET /v1/reels/:id/video (Range)
```

A reel is public only when all of these hold:
- processing is `ready`;
- moderation is `approved` and it's published;
- it isn't archived;
- its property is `active`;
- the host role is `active`, not suspended.

Uploading never makes a reel public.

**Statuses a host sees:** `processing`, `failed`, `pending_review`, `approved`, `rejected`, `archived`.

**Rules:**
- Editing the caption of an approved reel sends it back to `pending_review` and unpublishes it until
  an admin approves it again.
- A rejected reel can be resubmitted with `POST /v1/host/reels/:id/submit`.
- `DELETE` **archives**: the reel is unpublished, but its files and history are kept. No hard deletes
  until a retention policy exists.

## 2. Database (migration `0013_reels.sql`)

| Table / view | Purpose |
|---|---|
| `property_reels` | One row per reel: property, host, caption, storage keys, metadata, processing and moderation status, publication, archive, engagement counters. Constraints make "published" impossible unless the reel is ready, approved and has its output files. |
| `reel_processing_jobs` | PostgreSQL job queue: attempts, `run_after` backoff, lock owner and time, last error, queue name. |
| `reel_likes`, `reel_saves` | Primary key `(reel_id, user_id)`, so duplicates are impossible. Counters are kept by triggers. |
| `reel_views` | At most one row per viewer per reel per UTC day. Signed-in viewers are keyed by user id. Anonymous viewers are keyed by an HMAC of the IP with a daily salt; the raw IP, user agent and device data are never stored. |
| view `published_reels` | Public read model: safe columns only (caption, duration, stats, and the property's title, type, city, country and capacity). |

**Row-level security:**
- Hosts read their own reels; admins read all of them.
- Users read, insert and delete only their own likes and saves, and only on public reels.
- Nobody can write `property_reels` directly; every change goes through `SECURITY DEFINER` functions.
- The worker functions (`reel_claim_job`, `reel_job_succeeded`, `reel_job_failed`, `reel_release_jobs`,
  `reel_storage_summary`) can be executed only by the API login `stayhail_app`, never by users.

**Per-host limits** live in `platform_config` key `reels`, editable on the admin Config page:
`max_uploads_per_day` (default 20) and `max_active_reels_per_property` (default 10).

## 3. API

| Method and path | Who | Notes |
|---|---|---|
| `POST /v1/host/reels` | host | multipart: fields `property_id`, `caption` (optional) **before** the `file` field |
| `GET /v1/host/reels[?property_id=]` | host | own reels with status and signed preview links |
| `GET /v1/host/reels/:id` | host | |
| `PATCH /v1/host/reels/:id` | host | `{ "caption": "…" }` only; anything else is a 400 |
| `DELETE /v1/host/reels/:id` | host | archive |
| `POST /v1/host/reels/:id/submit` | host | resubmit after rejection |
| `GET /v1/reels?cursor=&limit=&city=&property_type=&guests=` | anyone | default 10 per page, max 20; returns `{ items, next_cursor }` |
| `GET /v1/reels/:id` | anyone | 404 unless public |
| `POST /v1/reels/:id/view` | anyone | `{ "watched_ms": 3500 }`; counted at `REELS_MIN_VIEW_MS` or more, once per viewer per day |
| `POST /v1/reels/:id/share` | anyone | increments `share_count`, returns `share_url` |
| `POST`/`DELETE /v1/reels/:id/like` | signed in | idempotent |
| `POST`/`DELETE /v1/reels/:id/save` | signed in | idempotent |
| `GET /v1/me/saved-reels`, `GET /v1/me/liked-reels` | signed in | cursor pages, newest first |
| `GET /v1/reels/:id/video`, `/thumbnail` | anyone if public; else a signed `?token=` | HTTP Range, 206/416, ETag/304 |
| `GET /v1/reels/:id/original?token=` | admin (signed link only) | never public |
| `GET /admin/reels?status=pending_review\|processing\|failed\|approved\|rejected\|archived` | admin | |
| `GET /admin/reels/:id` | admin | includes signed preview links for the processed and original video |
| `POST /admin/reels/:id/approve` | admin | only when processing is `ready` |
| `POST /admin/reels/:id/reject` | admin | `{ "reason": "…" }` required |
| `POST /admin/reels/:id/archive` | admin | |
| `POST /admin/reels/:id/reprocess` | admin | re-queue a failed reel |
| `GET /admin/reels/storage` | admin | disk usage, quota, free space, active limits |

Moderation actions are written to `audit_logs`:
- approve, reject, reprocess;
- archive, when an admin archives someone else's reel.

**What the public feed item contains:**
- id, caption, duration, width/height and `published_at`;
- `playback_url`, `thumbnail_url` and `mime_type`;
- `stats` (likes, views, saves, shares);
- `viewer`: `{liked, saved}` when signed in, otherwise `null`;
- `property`: id, title, type, city, country_code, `location`, capacity, verified.

**Not in the feed item:**
- Bedrooms and prices don't exist on properties yet. Prices are only set per offer, so they're left
  out rather than invented.
- Addresses, host contact details, storage keys, file names and admin notes are never returned.

**Errors** use the existing `{ "error": { "code", "message" } }` format:

| Status | Code | Meaning |
|---|---|---|
| 401 | | not signed in |
| 403 | `not_authorized` / `property_not_owned` | |
| 404 | `reel_not_found` | |
| 409 | `reel_not_ready`, `property_not_eligible`, `reel_limit_reached` | |
| 413 | `file_too_large` | |
| 415 | `unsupported_file_type` | not an MP4 |
| 422 | `invalid_video` | message gives the reason |
| 429 | `rate_limit_exceeded` | |
| 503 | `video_processing_unavailable` | ffprobe missing |
| 507 | `storage_full` | |

## 4. Configuration

All limits are environment variables, documented in `backend/.env.example` and
`deploy/.env.example`. The defaults suit a small VPS:

| Variable | Default | |
|---|---|---|
| `FFMPEG_PATH` / `FFPROBE_PATH` | `ffmpeg` / `ffprobe` | full paths on Windows; `/usr/bin/…` in Docker |
| `REELS_STORAGE_DIR` | `STORAGE_DIR/reels` | keep it inside the backed-up volume |
| `REELS_PUBLIC_BASE_URL` | `PUBLIC_API_URL` | |
| `REELS_MAX_FILE_SIZE_MB` | 30 | keep the Caddy limit (40 MB) above it |
| `REELS_MIN_DURATION_SECONDS` / `REELS_MAX_DURATION_SECONDS` | 5 / 10 | |
| `REELS_MIN_ASPECT_RATIO` / `REELS_MAX_ASPECT_RATIO` | 0.45 / 1.0 | width ÷ height; landscape is rejected |
| `REELS_MIN_SOURCE_DIMENSION` / `REELS_MAX_SOURCE_DIMENSION` | 240 / 4096 | |
| `REELS_MAX_WIDTH` / `REELS_MAX_HEIGHT` | 1080 / 1920 | output; never upscaled past the source |
| `REELS_VIDEO_CRF` / `REELS_VIDEO_MAX_BITRATE_KBPS` / `REELS_AUDIO_BITRATE_KBPS` | 23 / 2500 / 128 | |
| `REELS_FFMPEG_PRESET` / `REELS_FFMPEG_THREADS` | veryfast / 2 | |
| `REELS_MAX_PROCESSING_CONCURRENCY` | 1 | FFmpeg processes at once |
| `REELS_JOB_MAX_ATTEMPTS` / `REELS_JOB_TIMEOUT_SECONDS` | 3 / 300 | retries back off 30 s, 2 min, 10 min |
| `REELS_WORKER_ENABLED` / `REELS_WORKER_POLL_SECONDS` / `REELS_WORKER_QUEUE` | true / 5 / default | |
| `REELS_MAX_STORAGE_GB` / `REELS_MIN_FREE_DISK_MB` | 20 / 2048 | uploads get a 507 beyond these |
| `REELS_UPLOADS_PER_HOUR` | 10 | accepted uploads per **host account** per rolling hour (database-enforced, migration 0016); the per-host daily limit is in `platform_config` |
| `REELS_UPLOAD_ATTEMPTS_PER_HOUR` | 30 | all upload attempts, accepted or refused, per account (per IP without a valid token) |

**Upload quota policy.** An upload counts against `REELS_UPLOADS_PER_HOUR` once it is accepted (stored, reel record created) and keeps counting for an hour, even if processing later fails or the reel is rejected or archived. Uploads refused before acceptance (wrong type, too short/long, too large, interrupted) do not count against it, only against `REELS_UPLOAD_ATTEMPTS_PER_HOUR`. Admin reprocessing never counts. The check runs under a per-host database lock in the same transaction as the insert, so parallel uploads cannot exceed the quota. When it is reached the API answers `429 reel_upload_quota_reached` with a `Retry-After` header (seconds until a slot frees up).
| `REELS_MIN_VIEW_MS` | 2000 | |

## 5. Installing FFmpeg (free)

**Windows (development):**

```powershell
winget install --id Gyan.FFmpeg.Essentials -e --source winget
```

Then set the full paths in `backend\.env`. Windows that were already open don't see the new PATH.

```
FFMPEG_PATH=C:/Users/<you>/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-<version>-essentials_build/bin/ffmpeg.exe
FFPROBE_PATH=…/bin/ffprobe.exe
```

**Ubuntu (VPS, outside Docker):** `sudo apt update && sudo apt install -y ffmpeg`

**Docker (production):** the API image installs Debian's `ffmpeg` package (`backend/Dockerfile`).
Nothing else is needed.

**If FFmpeg is missing:**
- The API still starts and logs an error.
- Uploads get `503 video_processing_unavailable`.
- Already-queued reels stay `queued` with `processing_error = ffmpeg_unavailable…`. They retry every 5
  minutes without using up their attempts.
- Nothing is ever marked ready without being processed.

## 6. Local development (Windows)

1. Install FFmpeg (section 5) and set `FFMPEG_PATH` and `FFPROBE_PATH` in `backend\.env`.
2. Apply the migration: `cd backend; npm run db:migrate`
3. Start everything: `powershell -ExecutionPolicy Bypass -File .\run-stayhail.ps1`.
   The worker starts with the API; look for no `reels: ffmpeg not found` line in the log.
4. Storage folders (`originals`, `processed`, `thumbnails`, `tmp`) are created automatically under
   `backend\storage-data\reels`.

## 7. Manual testing

Run these from PowerShell in `backend\`, using `curl.exe` (built into Windows). First get a host
access token from the app or `/auth/login`, and the id of one of the host's properties.

```powershell
# make a 6-second 720x1280 test clip
ffmpeg -f lavfi -i testsrc2=size=720x1280:rate=30 -f lavfi -i sine=frequency=440 -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest test-reel.mp4
# upload (fields BEFORE the file)
curl.exe -s -H "Authorization: Bearer $env:HOST_TOKEN" -F "property_id=$env:PROPERTY_ID" -F "caption=Test reel" -F "file=@test-reel.mp4;type=video/mp4" http://localhost:4000/v1/host/reels
# status (processing -> pending_review after a few seconds)
curl.exe -s -H "Authorization: Bearer $env:HOST_TOKEN" http://localhost:4000/v1/host/reels
# approve as admin
curl.exe -s -X POST -H "Authorization: Bearer $env:ADMIN_TOKEN" http://localhost:4000/admin/reels/<reel-id>/approve
# public feed (no token needed)
curl.exe -s "http://localhost:4000/v1/reels?limit=5"
# Range request: expect "206 Partial Content" and a Content-Range header
curl.exe -s -D - -o NUL -H "Range: bytes=0-1023" http://localhost:4000/v1/reels/<reel-id>/video
```

To check playback, open `http://localhost:4000/v1/reels/<reel-id>/video` in Chrome and drag the seek
bar. Each seek is a Range request.

The automated tests are `cd backend; npm test`. They include `test/reels.test.ts` with 39 tests that
use real FFmpeg, a temporary storage folder and their own job queue, and archive their test reels
when they finish.

## 8. Backups, restore, integrity

- Reel files are inside the `storage` volume, so the daily backup (`deploy/scripts/backup-loop.sh`)
  archives them with the photos. Metadata is in the daily `pg_dump`.
- `reels/tmp` (in-flight uploads and FFmpeg outputs) is excluded. Finished files are moved into place
  in one step, so an archive never contains half a video.
- Restore with `deploy/scripts/restore.sh <db.dump> <storage.tar.gz>`, which restores both, then run
  the integrity check:
  - development: `npm run reels:check`
  - production: `docker compose run --rm api node dist/cli/reels-check.js`
- The check is read-only. It reports:
  - missing files (a failure if the reel isn't archived);
  - orphan files;
  - failed reels, with the admin reprocess endpoint to fix each one;
  - jobs stuck in `running`;
  - leftover temp files.
- Recovery happens automatically:
  - After a restart, the worker re-queues jobs it was running.
  - Any job stuck in `running` past the timeout is reclaimed.
  - Temp files older than 6 hours are swept at start-up.
- Originals are kept. Nothing deletes published videos or originals automatically.

## 9. VPS sizing and limits of self-hosting video

- **CPU:** one 10-second 1080×1920 transcode with `veryfast` and 2 threads takes a few seconds on a
  typical VPS core. With concurrency 1, uploads queue instead of saturating the CPU, and FFmpeg runs
  at a lower priority.
- **Disk:** about 3–4 MB for a processed 10 s reel at the 2.5 Mbps cap, plus the original (up to
  30 MB) and a roughly 50 KB thumbnail. `REELS_MAX_STORAGE_GB` and `REELS_MIN_FREE_DISK_MB` stop
  uploads before the disk fills.
- **Bandwidth is the real limit.** Every play is served from the VPS (about 3 MB per full view).
  Contabo plans include a large monthly traffic allowance, but heavy usage could need more bandwidth,
  a bigger disk or a second server later. There's no CDN, which is a deliberate zero-cost choice.
  Responses carry `Cache-Control: public, max-age=300` and ETags, so a free caching layer can be
  added later without code changes.
- **Single instance:** the in-memory rate limits and local disk assume one API container, as the rest
  of StayHail already does.

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| Upload returns `503 video_processing_unavailable` | ffprobe not found. Set `FFPROBE_PATH` to the full path and restart the API. |
| Reels stay `processing` | Check the API log for `reels:` lines. Check that `REELS_WORKER_ENABLED=true` and FFmpeg is installed. A queued job with `ffmpeg_unavailable` retries every 5 min. |
| `422 invalid_video` | The message says why: duration, codec (H.264 required), orientation (vertical) or size. iPhone `.mov` files must be exported as MP4. |
| `415 unsupported_file_type` | The file isn't an MP4, whatever its extension. |
| `413` from Caddy (HTML) instead of JSON | Raise `max_size` for `/v1/host/reels` in `deploy/Caddyfile` above `REELS_MAX_FILE_SIZE_MB`. |
| `507 storage_full` | Raise `REELS_MAX_STORAGE_GB` or free up disk. `GET /admin/reels/storage` shows usage. |
| Upload `400 invalid_input` about `property_id` | Send the `property_id` field **before** the file in the multipart body. |
| A video won't seek on a phone | Check that `curl -H "Range: bytes=0-1"` returns 206. Processed files always have faststart. |
