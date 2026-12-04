import User from '../models/User.js';
import { verifyAccessToken } from '../utils/token.js';
import common from '../utils/common.js';
import logger from '../utils/logger.js';

// True only when both sides are known AND differ - a user record or request
// without a vendorId is left to the rest of the middleware chain instead of
// being locked out here.
const isForeignVendor = (user, req) =>
  !!user.vendorId && !!req.vendorId && user.vendorId.toString() !== req.vendorId.toString();

const toRequestUser = (user) => ({ _id: user._id, role: user.role, vendorId: user.vendorId });

// Requires a valid access token (Authorization: Bearer <token>) and sets
// req.user = { _id, role, vendorId }, plus req.authUser = the whole user
// record (no password) - checkPermission works a staff user's access out
// from it without reading the user again. Must run after vendorDetection.
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer '))
      return common.sendError(res, 401, 'Please Login Again');

    const token = authHeader.split(' ')[1];

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      // Expired or invalid - the frontend refreshes and retries on a 401.
      return common.sendError(res, 401, 'Please Login Again');
    }

    const user = await User.findById(decoded.userId).lean();

    if (!user || user.status === 'D')
      return common.sendError(res, 401, 'User not found');

    if (user.status === 'I')
      return common.sendError(res, 403, 'Your account has been deactivated. Please contact support.');

    // Tenant check: a token only works on the site its user belongs to.
    // vendorDetection has already resolved req.vendorId from the hostname, so
    // without this an admin of vendor A could call vendor B's domain with A's
    // token and act on B's data.
    if (isForeignVendor(user, req))
      return common.sendError(res, 403, 'You do not have access to this store.');

    req.user = toRequestUser(user);
    req.authUser = user;

    next();
  } catch (error) {
    // Answers the request with a 500 + error reference itself, so it never hangs.
    logger.logException('Exception in authenticate middleware', error);
  }
};

// Guest-tolerant variant, for routes that serve BOTH logged-in users and
// anonymous visitors. A valid token sets req.user exactly like authenticate();
// no token / an invalid one / a deleted or inactive user just carries on as a
// guest (req.user unset).
//
// An EXPIRED token is deliberately NOT treated as "no token": it means a
// logged-in user's session merely went stale mid-visit, so this answers 401,
// which apiClient.js's refresh-and-retry recovers from transparently.
authenticate.optional = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return common.sendError(res, 401, 'Please Login Again');
      }
      return next();
    }

    const user = await User.findById(decoded.userId).lean();

    if (!user || user.status === 'D' || user.status === 'I') {
      return next();
    }

    // A token from another vendor is simply not this site's user - treat the
    // request as a guest rather than failing it.
    if (isForeignVendor(user, req)) {
      return next();
    }

    req.user = toRequestUser(user);

    next();
  } catch (error) {
    // The request carries on as a guest, so this must not answer it.
    logger.logWarning('Exception in authenticate.optional middleware', error);
    next();
  }
};

export default authenticate;
