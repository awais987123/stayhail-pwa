import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message?: string
  ) {
    super(message ?? code);
  }
}

export const notFound = (what = 'not_found') => new HttpError(404, what, 'Not found');
export const unauthorized = (msg = 'Authentication required') => new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'Not allowed') => new HttpError(403, 'not_authorized', msg);
export const badRequest = (code: string, msg?: string) => new HttpError(400, code, msg ?? code);

/** Business-rule exceptions raised by the SQL functions that mean "you may not do this". */
const FORBIDDEN_CODES = new Set([
  'not_authorized',
  'only_host_can_withdraw',
  'only_traveller_can_accept',
  'property_not_owned',
  'account_suspended',
  'contact_locked',
]);

/** Business-rule exceptions that mean "no such (visible) record". Existing codes keep their previous mapping. */
const NOT_FOUND_CODES = new Set(['reel_not_found', 'booking_not_found', 'property_not_found']);

type PgError ={ code?: string; message?: string; constraint?: string };

function isPgError(err: unknown): err is PgError & Error {
  return !!err && typeof err === 'object' && 'code' in err && typeof (err as PgError).code === 'string' && (err as PgError).code!.length === 5;
}

/** Converts any thrown error into a safe JSON response: `{ error: { code, message } }`. */
export function errorHandler(err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) {
  if (err instanceof HttpError) {
    return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
  }
  if (err instanceof ZodError) {
    return reply.status(400).send({
      error: {
        code: 'invalid_input',
        message: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
      },
    });
  }
  if (isPgError(err)) {
    const code = err.code!;
    const msg = err.message ?? '';
    // RAISE EXCEPTION ... USING ERRCODE = 'P0001' from the business-rule functions:
    // the message is a stable, non-sensitive machine code such as 'offer_not_open'.
    if (code === 'P0001') {
      const ruleCode = msg.split(':')[0].trim();
      const status = FORBIDDEN_CODES.has(ruleCode)
        ? 403
        : NOT_FOUND_CODES.has(ruleCode)
          ? 404
          : ruleCode.startsWith('rate_limit')
            ? 429
            : 409;
      return reply.status(status).send({ error: { code: ruleCode, message: msg } });
    }
    if (code === '42501') {
      // insufficient_privilege, incl. "new row violates row-level security policy"
      return reply.status(403).send({ error: { code: 'not_authorized', message: 'Not allowed' } });
    }
    if (code === '23505') return reply.status(409).send({ error: { code: '23505', message: 'Already exists' } });
    if (code === '23503') return reply.status(400).send({ error: { code: 'invalid_reference', message: 'Referenced record does not exist' } });
    if (code === '23514' || code === '23502' || code === '22P02' || code === '22007' || code === '22008' || code === '22003') {
      return reply.status(400).send({ error: { code: 'invalid_input', message: 'Invalid input' } });
    }
  }
  const fe = err as FastifyError;
  if (fe.statusCode && fe.statusCode >= 400 && fe.statusCode < 500) {
    return reply.status(fe.statusCode).send({ error: { code: fe.code ?? 'bad_request', message: fe.message } });
  }
  if (isUnavailable(err)) {
    // Database (or another dependency) unreachable: temporary, so tell clients to retry rather than report a bug.
    req.log.error({ err }, 'dependency unavailable');
    return reply.status(503).header('retry-after', '10').send({ error: { code: 'service_unavailable', message: 'StayHail is temporarily unavailable. Please try again shortly.' } });
  }
  req.log.error({ err }, 'unhandled error');
  return reply.status(500).send({ error: { code: 'internal_error', message: 'Something went wrong' } });
}

const UNAVAILABLE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN', '57P01', '57P02', '57P03', '53300', '08000', '08001', '08003', '08006']);
function isUnavailable(err: Error) {
  const code = (err as { code?: string }).code;
  return (code !== undefined && UNAVAILABLE_CODES.has(code)) || /timeout exceeded when trying to connect|Connection terminated/i.test(err.message);
}
