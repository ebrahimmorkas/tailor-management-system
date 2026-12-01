import common from '../utils/common.js';
import logger from '../utils/logger.js';

// A request error that is the caller's fault, not the server's: an
// unparsable JSON body, or any error already carrying a 4xx status.
const clientErrorStatus = (err) => {
    const status = err?.status || err?.statusCode;
    if (Number.isInteger(status) && status >= 400 && status < 500) {
        return status;
    }
    return null;
};

// No route matched.
export const notFound = (req, res) => {
    return common.sendError(res, 404, `Not found - ${req.originalUrl}`);
};

// Last middleware in app.js: catches anything thrown or passed to next(err)
// outside a controller's own try/catch. Client errors get a plain 4xx with
// their message; everything else goes through logException(), which saves
// the ErrorLog and answers with the 500 + error reference.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
    try {
        const status = clientErrorStatus(err);
        if (status) {
            logger.logInfo('Request rejected by errorHandler', { status, message: err.message });
            return common.sendError(res, status, err.message || 'Invalid request.');
        }
        logger.logException('Unhandled exception reached errorHandler', { error: err });
    } catch (handlerErr) {
        logger.logException('Exception in errorHandler middleware', { error: handlerErr });
    }
};
