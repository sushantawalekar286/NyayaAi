/**
 * Secure HTTP-only Cookie utility for Refresh Tokens
 */

const REFRESH_TOKEN_COOKIE_NAME = 'refreshToken';
const REFRESH_DAYS = parseInt(process.env.REFRESH_TOKEN_EXPIRES_DAYS, 10) || 30;
const COOKIE_MAX_AGE_MS = REFRESH_DAYS * 24 * 60 * 60 * 1000;

export const getCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: COOKIE_MAX_AGE_MS,
    path: '/',
  };
};

/**
 * Set HTTP-only secure cookie for refresh token
 */
export const setRefreshTokenCookie = (res, rawRefreshToken) => {
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, rawRefreshToken, getCookieOptions());
};

/**
 * Clear refresh token cookie on logout
 */
export const clearRefreshTokenCookie = (res) => {
  const isProduction = process.env.NODE_ENV === 'production';
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
  });
};

export const REFRESH_COOKIE_NAME = REFRESH_TOKEN_COOKIE_NAME;
