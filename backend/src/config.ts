import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(4000),
  TRUST_PROXY: bool.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /** Honoured only when NODE_ENV=test (the automated suite sends hundreds of requests from one IP). */
  DISABLE_RATE_LIMIT: bool.default(false),

  /** Runtime connection: the restricted `stayhail_app` login. */
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Open live-notification streams (Server-Sent Events) per account; a new one beyond this closes the oldest. */
  LIVE_MAX_STREAMS_PER_USER: z.coerce.number().int().positive().default(10),
  /** On shutdown, requests still running get this long to finish before their connections are closed (Docker stops after 10 s). */
  SHUTDOWN_GRACE_SECONDS: z.coerce.number().int().min(0).default(8),
  /** Keep-alive comment interval on live streams, so proxies and mobile networks keep the connection open. */
  LIVE_HEARTBEAT_SECONDS: z.coerce.number().int().positive().default(25),

  /** Public base URL of this API, used to build file URLs (e.g. https://api.example.com). */
  PUBLIC_API_URL: z.string().url(),
  /** Comma-separated list of browser origins allowed to call the API. */
  CORS_ORIGINS: z.string().default(''),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(8).default(8),

  STORAGE_DIR: z.string().default('./storage-data'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),

  // ---- Reels (short property videos). All processing is local FFmpeg; no external services.
  /** Root for reel files (originals/, processed/, thumbnails/, tmp/). Defaults to STORAGE_DIR/reels so the existing backup covers it. */
  REELS_STORAGE_DIR: z.string().optional(),
  /** Base URL used in playback/thumbnail URLs. Defaults to PUBLIC_API_URL. */
  REELS_PUBLIC_BASE_URL: z.string().url().optional(),
  REELS_MAX_FILE_SIZE_MB: z.coerce.number().positive().max(500).default(30),
  REELS_MIN_DURATION_SECONDS: z.coerce.number().positive().default(5),
  REELS_MAX_DURATION_SECONDS: z.coerce.number().positive().default(10),
  /** Accepted source aspect ratio range (width / height). 9:16 = 0.5625, square = 1. */
  REELS_MIN_ASPECT_RATIO: z.coerce.number().positive().default(0.45),
  REELS_MAX_ASPECT_RATIO: z.coerce.number().positive().default(1.0),
  REELS_MIN_SOURCE_DIMENSION: z.coerce.number().int().positive().default(240),
  REELS_MAX_SOURCE_DIMENSION: z.coerce.number().int().positive().default(4096),
  /** Maximum processed output frame (always 9:16, never upscaled beyond the source). */
  REELS_MAX_WIDTH: z.coerce.number().int().positive().default(1080),
  REELS_MAX_HEIGHT: z.coerce.number().int().positive().default(1920),
  REELS_VIDEO_CRF: z.coerce.number().int().min(15).max(35).default(23),
  REELS_VIDEO_MAX_BITRATE_KBPS: z.coerce.number().int().positive().default(2500),
  REELS_AUDIO_BITRATE_KBPS: z.coerce.number().int().positive().default(128),
  REELS_FFMPEG_PRESET: z.enum(['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium']).default('veryfast'),
  REELS_FFMPEG_THREADS: z.coerce.number().int().min(1).max(16).default(2),
  REELS_MAX_PROCESSING_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
  REELS_JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(3),
  REELS_JOB_TIMEOUT_SECONDS: z.coerce.number().int().min(10).default(300),
  REELS_WORKER_ENABLED: bool.default(true),
  REELS_WORKER_POLL_SECONDS: z.coerce.number().positive().default(5),
  /** Lets separate processes (e.g. the test suite) use their own job queue in a shared database. */
  REELS_WORKER_QUEUE: z.string().regex(/^[a-z0-9_-]{1,40}$/).default('default'),
  /** Uploads are refused once reels use this much disk (originals + processed + thumbnails). */
  REELS_MAX_STORAGE_GB: z.coerce.number().positive().default(20),
  /** Uploads are refused when the disk has less free space than this. */
  REELS_MIN_FREE_DISK_MB: z.coerce.number().int().min(0).default(2048),
  /**
   * Accepted Reels uploads per host account per rolling hour (enforced in the database,
   * see migration 0016). The per-host daily limit lives in platform_config "reels".
   */
  REELS_UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(10),
  /** Upload attempts (accepted or refused) per account per hour, so invalid uploads cannot be used to load the server. */
  REELS_UPLOAD_ATTEMPTS_PER_HOUR: z.coerce.number().int().positive().default(30),
  /** A view only counts after this much playback (reported by the client). */
  REELS_MIN_VIEW_MS: z.coerce.number().int().min(0).default(2000),
  FFMPEG_PATH: z.string().default('ffmpeg'),
  FFPROBE_PATH: z.string().default('ffprobe'),

  /** smtp = real delivery; console = print emails to the API log (development only). */
  MAIL_TRANSPORT: z.enum(['smtp', 'console']).default('console'),
  MAIL_FROM: z.string().default('StayHail <no-reply@localhost>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: bool.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** Refuse to send unless the connection is encrypted (STARTTLS on 587, or SMTP_SECURE on 465).
   *  Defaults to true in production, so a password or code is never sent in clear text. */
  SMTP_REQUIRE_TLS: bool.optional(),
  /** Give up on an unresponsive mail server after this long (connect, greeting and each reply). */
  SMTP_TIMEOUT_SECONDS: z.coerce.number().int().min(3).max(120).default(15),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid API configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const config = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  isProduction: parsed.data.NODE_ENV === 'production',
  rateLimitEnabled: !(parsed.data.NODE_ENV === 'test' && parsed.data.DISABLE_RATE_LIMIT),
  reelsStorageDir: parsed.data.REELS_STORAGE_DIR ?? `${parsed.data.STORAGE_DIR.replace(/[\\/]+$/, '')}/reels`,
  reelsPublicBaseUrl: (parsed.data.REELS_PUBLIC_BASE_URL ?? parsed.data.PUBLIC_API_URL).replace(/\/+$/, ''),
  reelsMaxFileBytes: Math.floor(parsed.data.REELS_MAX_FILE_SIZE_MB * 1024 * 1024),
};

{
  const problems: string[] = [];
  if (config.REELS_MIN_DURATION_SECONDS >= config.REELS_MAX_DURATION_SECONDS)
    problems.push('REELS_MIN_DURATION_SECONDS must be less than REELS_MAX_DURATION_SECONDS');
  if (config.REELS_MIN_ASPECT_RATIO >= config.REELS_MAX_ASPECT_RATIO) problems.push('REELS_MIN_ASPECT_RATIO must be less than REELS_MAX_ASPECT_RATIO');
  if (config.REELS_MAX_WIDTH % 2 || config.REELS_MAX_HEIGHT % 2) problems.push('REELS_MAX_WIDTH/HEIGHT must be even numbers');
  if (problems.length) {
    console.error('Invalid reels configuration:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
}

if (config.isProduction) {
  const problems: string[] = [];
  if (config.MAIL_TRANSPORT !== 'smtp') problems.push('MAIL_TRANSPORT must be "smtp" in production');
  if (config.MAIL_TRANSPORT === 'smtp' && !config.SMTP_HOST) problems.push('SMTP_HOST is required');
  if (config.SMTP_USER && !config.SMTP_PASS) problems.push('SMTP_PASS is required when SMTP_USER is set');
  const fromAddress = /<([^>]+)>/.exec(config.MAIL_FROM)?.[1] ?? config.MAIL_FROM;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fromAddress) || /@localhost$|@example\.(com|org|net)$/i.test(fromAddress))
    problems.push('MAIL_FROM must be a real sender address on your verified domain, e.g. "StayHail <no-reply@your-domain>"');
  if (config.corsOrigins.length === 0 || config.corsOrigins.includes('*'))
    problems.push('CORS_ORIGINS must list explicit origins in production');
  if (!config.PUBLIC_API_URL.startsWith('https://')) problems.push('PUBLIC_API_URL must be https in production');
  if (config.JWT_SECRET === config.OTP_SECRET) problems.push('JWT_SECRET and OTP_SECRET must differ');
  if (problems.length) {
    console.error('Refusing to start in production:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
}
