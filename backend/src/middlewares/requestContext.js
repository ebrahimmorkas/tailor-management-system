import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

// Lets utils/logger.js reach the in-flight `req` (for vendorId, req.user,
// method/url/params/query/body) from anywhere in the controller/service call
// chain, without every logger call site needing to pass req explicitly.
// Must be the very first middleware mounted in app.js so every downstream
// middleware/controller/service runs inside als.run().
const als = new AsyncLocalStorage();

export const requestContext = (req, res, next) => {
    const requestId = crypto.randomUUID();
    res.setHeader('X-Request-Id', requestId);
    // res is kept too so logException() can answer a failed request itself
    // (a 500 carrying requestId as the error reference) - see utils/logger.js.
    als.run({ req, res, requestId, startedAt: process.hrtime.bigint() }, () => next());
};

export const getRequestContext = () => als.getStore() || null;
