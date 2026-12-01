import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { getRequestContext } from '../middlewares/requestContext.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const logsDir = path.join(__dirname, '../../logs');

// Keys whose values must never reach a log line, wherever they sit in the
// logged object (one or two levels deep). utils/logger.js also redacts the
// request data it stores in ErrorLog, using the same idea.
const REDACT_KEYS = ['password', 'newPassword', 'oldPassword', 'token', 'accessToken', 'refreshToken',
    'secret', 'otp', 'cvv', 'pin', 'authorization', 'cookie'];
const redactPaths = REDACT_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]);

// Development: readable, coloured lines in the terminal.
// Production: JSON lines to stdout (for the host's log viewer) AND to a file
// that rolls over every day, keeping the last 14 files (logs/app.<n>.log).
const transport = isProd
    ? pino.transport({
        targets: [
            { target: 'pino/file', options: { destination: 1 } },
            {
                target: 'pino-roll',
                options: {
                    file: path.join(logsDir, 'app'),
                    extension: '.log',
                    frequency: 'daily',
                    limit: { count: 14 },
                    mkdir: true
                }
            }
        ]
    })
    : pino.transport({
        target: 'pino-pretty',
        options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname'
        }
    });

const pinoLogger = pino(
    {
        level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
        base: null, // removes pid, hostname noise
        redact: { paths: redactPaths, censor: '[REDACTED]' },
        serializers: { err: pino.stdSerializers.err, error: pino.stdSerializers.err },
        // Every line written while a request is in flight carries its
        // requestId and vendorId, so one request's lines can be found together.
        mixin() {
            const ctx = getRequestContext();
            if (!ctx) return {};
            return {
                requestId: ctx.requestId,
                ...(ctx.req?.vendorId ? { vendorId: String(ctx.req.vendorId) } : {})
            };
        }
    },
    transport
);

export default pinoLogger;
