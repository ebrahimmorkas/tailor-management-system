import authService from '../services/authService.js';
import auditTrailService from '../services/auditTrailService.js';
import common from '../utils/common.js';
import logger from '../utils/logger.js';
import { refreshTokenCookieOptions } from '../utils/cookieOptions.js';

// authService's login/refresh both return the same minimal
// { _id, name, email, role } shape - only _id needs encoding.
const formatAuthUserForResponse = (user) => {
    if (!user) return user;
    return { ...user, _id: user._id ? common.encodeId(user._id) : user._id };
};

const getDeviceMeta = (req) => ({
    userAgent: req.headers['user-agent'] || 'unknown',
    ip: req.ip || req.socket?.remoteAddress || 'unknown'
});

const login = async (req, res) => {
    try {
        const { identifier, password } = req.body;

        const result = await authService.loginUser({ identifier, password }, getDeviceMeta(req), req.vendorId);

        if (!result.isSuccess) {
            logger.logInfo('Login refused', { reason: result.message });
            return common.sendError(res, result.statusCode, result.message);
        }

        const { accessToken, refreshToken, user } = result.meta;

        res.cookie('refreshToken', refreshToken, refreshTokenCookieOptions);

        logger.logInfo('User logged in', { userId: user._id });
        auditTrailService.recordAuthEvent(req, 'LOGIN', user);
        return common.sendSuccess(res, result.statusCode, result.message, { user: formatAuthUserForResponse(user), accessToken });
    } catch (err) {
        logger.logException('Error while logging in user', err);
    }
};

const refreshToken = async (req, res) => {
    try {
        const incomingRefreshToken = req.cookies?.refreshToken;

        const result = await authService.refreshAccessToken(incomingRefreshToken, getDeviceMeta(req), req.vendorId);

        if (!result.isSuccess) {
            logger.logInfo('Session refresh refused', { reason: result.message });
            // A refused cookie is useless - drop it so the browser stops sending it.
            if (incomingRefreshToken) res.clearCookie('refreshToken', refreshTokenCookieOptions);
            return common.sendError(res, result.statusCode, result.message);
        }

        const { accessToken, refreshToken: newRefreshToken, user } = result.meta;

        // newRefreshToken is null when this request didn't rotate (it lost a race against
        // another refresh with the same cookie) - the browser's cookie must then be left
        // alone, since the winning response is the one that carries the valid replacement.
        if (newRefreshToken) {
            res.cookie('refreshToken', newRefreshToken, refreshTokenCookieOptions);
        }

        logger.logDebug(result.message, { userId: user._id, rotated: !!newRefreshToken });
        return common.sendSuccess(res, result.statusCode, result.message, { accessToken, user: formatAuthUserForResponse(user) });
    } catch (err) {
        logger.logException('Error while refreshing access token', err);
    }
};

const logout = async (req, res) => {
    try {
        const result = await authService.logoutUser(req.cookies?.refreshToken);

        res.clearCookie('refreshToken', refreshTokenCookieOptions);

        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }

        logger.logInfo(result.message);
        auditTrailService.recordAuthEvent(req, 'LOGOUT', result.meta?.user);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (err) {
        logger.logException('Error while logging out user', err);
    }
};

const logoutAll = async (req, res) => {
    try {
        const result = await authService.logoutAllDevices(req.cookies?.refreshToken);

        res.clearCookie('refreshToken', refreshTokenCookieOptions);

        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }

        logger.logInfo(result.message);
        auditTrailService.recordAuthEvent(req, 'LOGOUT', result.meta?.user);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (err) {
        logger.logException('Error while logging out from all devices', err);
    }
};

export default {
    login,
    refreshToken,
    logout,
    logoutAll
};
