const isProduction = process.env.NODE_ENV === 'production';

// The frontend calls the API on its own origin (the Vite proxy in
// development, the frontend host's /api rewrite in production), so the
// refresh-token cookie is a same-site cookie in both cases.
// sameSite 'none' + secure in production also allows a separate API origin
// (CORS_ALLOWED_ORIGINS) if that is ever used.

const refreshTokenCookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days - keep in step with REFRESH_TOKEN_EXPIRY
    path: '/api/auth' // only sent to the auth routes, reduces exposure
};

export {
    refreshTokenCookieOptions
};
