import mongoose from 'mongoose';

// One document per logged-in session (a browser/device). Only the HASH of the
// refresh token is stored - see utils/token.js hashToken.
const refreshTokenSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    tokenHash: {
        type: String,
        required: true,
        index: true
    },
    userAgent: {
        type: String,
        default: null
    },
    ip: {
        type: String,
        default: null
    },
    isValid: {
        type: Boolean,
        default: true
    },
    // The tokenHash this session just rotated away from, kept valid for a
    // grace window after rotation (see REFRESH_LOST_RESPONSE_GRACE_MS in
    // authService.js). Covers a browser that fires near-simultaneous refresh
    // calls with the same cookie, or never received a rotation's response
    // (aborted fetch / reload) and still holds the old token - so it gets a
    // valid renewed session instead of being logged out.
    previousTokenHash: {
        type: String,
        default: null,
        index: true
    },
    previousTokenExpiresAt: {
        type: Date,
        default: null
    },
    // When this session's token was last rotated. A request presenting the
    // previous token within a few seconds of this is racing that rotation's
    // own response and must not rotate again (see refreshAccessToken).
    rotatedAt: {
        type: Date,
        default: null
    },
    lastUsedAt: {
        type: Date,
        default: Date.now
    },
    // TTL index - MongoDB deletes the document once expiresAt is reached, so
    // expired sessions clean themselves up without a cron job.
    expiresAt: {
        type: Date,
        required: true,
        index: { expires: 0 }
    }
}, {
    timestamps: true
});

export default mongoose.model('RefreshToken', refreshTokenSchema);
