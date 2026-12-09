import logger from '../utils/logger.js';

/*
|--------------------------------------------------------------------------
| KEEP-ALIVE (RENDER FREE PLAN)
|--------------------------------------------------------------------------
| Render's free plan stops the server after 15 minutes without an incoming
| request, and waking it takes about half a minute - longer than the frontend
| host waits, so the first visitor after a quiet spell gets a 502.
|
| This calls the server's own public /api/health every 10 minutes so it never
| counts as idle. It only runs on Render (RENDER_EXTERNAL_URL is set by Render
| itself), so local development is untouched. Set KEEP_ALIVE_ENABLED=0 to turn
| it off, e.g. on a paid plan that never sleeps.
|
| Deliberately never throws: a failed ping is not an error worth a request's
| attention - it is logged and the next one is tried.
*/

const KEEP_ALIVE_INTERVAL_MS = 10 * 60 * 1000;
const KEEP_ALIVE_TIMEOUT_MS = 30 * 1000;

let keepAliveTimer = null;

const pingSelf = async (url) => {
    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(KEEP_ALIVE_TIMEOUT_MS) });
        if (!response.ok) {
            logger.logWarning('Keep-alive ping answered with an error status', { status: response.status });
        }
    } catch (err) {
        logger.logWarning('Keep-alive ping failed', { error: err.message });
    }
};

const startKeepAlive = () => {
    try {
        const baseUrl = (process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
        if (!baseUrl || process.env.KEEP_ALIVE_ENABLED === '0' || keepAliveTimer) {
            return false;
        }

        const url = `${baseUrl}/api/health`;
        keepAliveTimer = setInterval(() => pingSelf(url), KEEP_ALIVE_INTERVAL_MS);
        // Never the reason the process stays up.
        keepAliveTimer.unref();

        logger.logInfo('Keep-alive started', { url });
        return true;
    } catch (err) {
        logger.logWarning('Keep-alive could not be started', { error: err.message });
        return false;
    }
};

export default { startKeepAlive };
