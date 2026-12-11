const jwt = require('jsonwebtoken');

const DEFAULT_DEV_SECRET = 'farmlink_ai_dev_secret_key_default';

const getJwtSecret = () => {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret === DEFAULT_DEV_SECRET || secret.length < 24) {
      throw new Error(
        'FATAL SECURITY ERROR: A strong JWT_SECRET (minimum 24 characters) must be configured in production.'
      );
    }
    return secret;
  }
  return secret || DEFAULT_DEV_SECRET;
};

const resolveCookiePolicy = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredSameSite = (process.env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const allowedSameSite = ['strict', 'lax', 'none'];
  const sameSite = allowedSameSite.includes(configuredSameSite)
    ? configuredSameSite
    : isProduction
      ? 'none'
      : 'lax';
  const secure = isProduction || sameSite === 'none';

  return { sameSite, secure };
};

const generateToken = (userId, role) => {
  return jwt.sign(
    { id: userId, role },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRE || '7d' }
  );
};

const verifyToken = (token) => {
  return jwt.verify(token, getJwtSecret());
};

const sendTokenResponse = (user, statusCode, res, message = 'Success') => {
  const token = generateToken(user._id, user.role);

  const cookieExpireDays = parseInt(process.env.COOKIE_EXPIRE, 10) || 7;
  const { sameSite, secure } = resolveCookiePolicy();

  const cookieOptions = {
    expires: new Date(Date.now() + cookieExpireDays * 24 * 60 * 60 * 1000),
    httpOnly: true,
    secure,
    sameSite,
    path: '/'
  };

  // Ensure passwordHash is never returned
  const userObj = user.toObject ? user.toObject() : { ...user };
  delete userObj.passwordHash;

  res.cookie('farmlink_token', token, cookieOptions);

  return res.status(statusCode).json({
    success: true,
    message,
    token,
    user: userObj
  });
};

const clearTokenCookie = (res) => {
  const { sameSite, secure } = resolveCookiePolicy();
  res.cookie('farmlink_token', '', {
    httpOnly: true,
    expires: new Date(0),
    secure,
    sameSite,
    path: '/'
  });
};

module.exports = {
  getJwtSecret,
  generateToken,
  verifyToken,
  sendTokenResponse,
  clearTokenCookie
};
