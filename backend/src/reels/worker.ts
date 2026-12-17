/**
 * Reel processing worker. Runs inside the API process (no Redis, no extra
 * service): jobs live in public.reel_processing_jobs and are claimed with
 * FOR UPDATE SKIP LOCKED by SECURITY DEFINER functions that only the API's
 * own database login may execute.
 *
 *  - concurrency:  at most REELS_MAX_PROCESSING_CONCURRENCY FFmpeg runs at once
 *  - retries:      failed attempts are retried with backoff up to REELS_JOB_MAX_ATTEMPTS
 *  - recovery:     on start, jobs this host was running are re-queued; jobs stuck
 *                  in 'running' longer than the timeout are reclaimed by any worker
 *  - FFmpeg missing: the job is put back (attempt not counted) and the reel stays
 *                  'queued' with a clear error — it is never marked ready
 *  - temp files:   outputs are written to tmp/ and renamed into place only on success;
 *                  tmp files are removed in every outcome
 */
import { randomUUID } from 'node:crypto';
import { rename, rm, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import path from 'node:path';

import { config } from '../config.js';
import { pool } from '../db.js';
import {
  ensureReelDirs,
  InvalidVideoError,
  keyToPath,
  outputFrame,
  probeVideo,
  reelDirs,
  reelKeys,
  runTool,
  sweepTmp,
  thumbnailArgs,
  ToolMissingError,
  transcodeArgs,
  validateProbe,
  videoTools,
} from './media.js';
import { scrubPaths } from './present.js';

type Job = { job_id: string; reel_id: string; attempts: number; max_attempts: number; original_storage_key: string };
type Logger = { info: (o: object, m?: string) => void; warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };

const RETRY_DELAYS_S = [30, 120, 600];
const TOOL_MISSING_DELAY_S = 300;

export class ReelWorker {
  readonly id: string;
  private readonly hostPrefix: string;
  private active = 0;
  private timer: NodeJS.Timeout | null = null;
  private stopped = true;
  private inFlight = new Set<Promise<void>>();
  /** Highest number of jobs observed running at the same time (diagnostics/tests). */
  maxObservedActive = 0;

  constructor(
    private log: Logger,
    private opts = {
      concurrency: config.REELS_MAX_PROCESSING_CONCURRENCY,
      queue: config.REELS_WORKER_QUEUE,
      pollMs: config.REELS_WORKER_POLL_SECONDS * 1000,
      timeoutMs: config.REELS_JOB_TIMEOUT_SECONDS * 1000,
    }
  ) {
    this.hostPrefix = `${hostname()}:${opts.queue}:`;
    this.id = `${this.hostPrefix}${process.pid}:${randomUUID().slice(0, 8)}`;
  }

  /** Starts background polling. Safe to call once at API start-up. */
  async start() {
    await ensureReelDirs();
    await sweepTmp().catch(() => 0);
    const released = await this.db<{ n: number }>('select public.reel_release_jobs($1) as n', [this.hostPrefix]).then((r) => r[0]?.n ?? 0);
    if (released) this.log.warn({ released }, 'reels: re-queued jobs interrupted by the last shutdown');
    await this.checkTools();
    this.stopped = false;
    this.schedule(0);
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await Promise.allSettled([...this.inFlight]);
  }

  /** Wakes the worker immediately (called after an upload). */
  kick() {
    if (!this.stopped) this.schedule(0);
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick().finally(() => !this.stopped && this.schedule(this.opts.pollMs)), ms);
    this.timer.unref?.();
  }

  /**
   * Claims and runs jobs until the concurrency limit is reached or the queue
   * is empty. Returns the number of jobs started. Awaitable for tests via drain().
   */
  async tick(): Promise<number> {
    let started = 0;
    while (this.active < this.opts.concurrency) {
      let job: Job | undefined;
      try {
        job = (
          await this.db<Job>('select * from public.reel_claim_job($1, $2, $3)', [this.opts.queue, this.id, Math.ceil(this.opts.timeoutMs / 1000) + 60])
        )[0];
      } catch (err) {
        this.log.error({ err }, 'reels: could not claim a job');
        break;
      }
      if (!job?.job_id) break;
      started++;
      this.active++;
      this.maxObservedActive = Math.max(this.maxObservedActive, this.active);
      const p = this.process(job).finally(() => {
        this.active--;
        this.inFlight.delete(p);
        if (!this.stopped) this.schedule(0);
      });
      this.inFlight.add(p);
    }
    return started;
  }

  /** Runs tick() and waits until every started job has finished (used by tests and the CLI). */
  async drain() {
    for (;;) {
      await this.tick();
      if (this.inFlight.size === 0) return;
      await Promise.race([...this.inFlight]);
    }
  }

  get activeJobs() {
    return this.active;
  }

  private async process(job: Job) {
    const keys = reelKeys(job.reel_id);
    const tag = `${job.reel_id}.${randomUUID().slice(0, 8)}`;
    const tmpVideo = path.join(reelDirs.tmp, `${tag}.out.mp4`);
    const tmpThumb = path.join(reelDirs.tmp, `${tag}.thumb.jpg`);
    const started = Date.now();
    try {
      const original = keyToPath(job.original_storage_key);
      if (!(await stat(original).catch(() => null))) throw new PermanentError('original file is missing from storage');

      // Re-validate the stored original (defence in depth: never trust state from the upload step alone).
      const probe = await probeVideo(original).catch((err) => {
        if (err instanceof InvalidVideoError) throw new PermanentError(err.message);
        throw err;
      });
      try {
        validateProbe(probe);
      } catch (err) {
        throw new PermanentError((err as Error).message);
      }

      const frame = outputFrame(probe.width, probe.height);
      const t = await runTool(videoTools.ffmpeg, transcodeArgs(original, tmpVideo, frame, !!probe.audioCodec), this.opts.timeoutMs, true);
      if (t.timedOut) throw new Error('ffmpeg timed out');
      if (t.code !== 0) throw new FfmpegError(lastLines(t.stderr));

      const out = await probeVideo(tmpVideo);
      const thumbAt = Math.min(1, Math.max(0, out.duration / 2));
      const th = await runTool(videoTools.ffmpeg, thumbnailArgs(tmpVideo, tmpThumb, thumbAt, out.width), 60_000, true);
      if (th.code !== 0 || th.timedOut) throw new FfmpegError(`thumbnail: ${lastLines(th.stderr)}`);

      const [vInfo, tInfo] = await Promise.all([stat(tmpVideo), stat(tmpThumb)]);
      await rename(tmpVideo, keyToPath(keys.video));
      await rename(tmpThumb, keyToPath(keys.thumbnail));
      await this.db('select public.reel_job_succeeded($1, $2, $3, $4, $5, $6, $7, $8)', [
        job.job_id,
        keys.video,
        keys.thumbnail,
        vInfo.size,
        tInfo.size,
        Math.round(out.duration * 100) / 100,
        out.width,
        out.height,
      ]);
      this.log.info({ reelId: job.reel_id, ms: Date.now() - started, bytes: vInfo.size }, 'reels: processed');
    } catch (err) {
      await this.fail(job, err);
    } finally {
      await rm(tmpVideo, { force: true }).catch(() => undefined);
      await rm(tmpThumb, { force: true }).catch(() => undefined);
    }
  }

  private async fail(job: Job, err: unknown) {
    let message: string;
    let retry = true;
    let refund = false;
    let delay = RETRY_DELAYS_S[Math.min(job.attempts - 1, RETRY_DELAYS_S.length - 1)];
    if (err instanceof ToolMissingError) {
      message = `ffmpeg_unavailable: ${err.message}`;
      refund = true;
      delay = TOOL_MISSING_DELAY_S;
    } else if (err instanceof PermanentError) {
      message = `invalid_video: ${err.message}`;
      retry = false;
    } else if (err instanceof FfmpegError) {
      message = `ffmpeg_failed: ${err.message}`;
    } else {
      message = `processing_error: ${(err as Error)?.message ?? String(err)}`;
    }
    try {
      const outcome = (await this.db<{ s: string }>('select public.reel_job_failed($1, $2, $3, $4, $5) as s', [job.job_id, message, retry, delay, refund]))[0]?.s;
      this.log[outcome === 'failed' ? 'error' : 'warn']({ reelId: job.reel_id, attempt: job.attempts, outcome, error: message }, 'reels: processing failed');
    } catch (dbErr) {
      // The job stays 'running' and is reclaimed after the timeout.
      this.log.error({ err: dbErr, reelId: job.reel_id }, 'reels: could not record processing failure');
    }
  }

  private async checkTools() {
    for (const [name, bin] of Object.entries(videoTools)) {
      try {
        const r = await runTool(bin, ['-version'], 10_000);
        if (r.code !== 0) throw new Error(`exit ${r.code}`);
      } catch {
        this.log.error({ tool: name, path: bin }, `reels: ${name} not found — uploads are refused and queued reels wait until it is installed (see docs/REELS.md)`);
      }
    }
  }

  private async db<T>(sql: string, params: unknown[]) {
    // The API login itself (not a user identity); it may only execute the worker functions.
    return (await pool.query(sql, params)).rows as T[];
  }
}

class PermanentError extends Error {}
class FfmpegError extends Error {}

const lastLines = (s: string) => scrubPaths(s).trim().split(/\r?\n/).slice(-3).join(' | ').slice(0, 500) || 'unknown error';

let shared: ReelWorker | null = null;
export const setReelWorker = (w: ReelWorker | null) => (shared = w);
/** Called after an upload so processing starts without waiting for the next poll. */
export const kickReelWorker = () => shared?.kick();
