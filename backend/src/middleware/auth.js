const jwt = require('jsonwebtoken');
const User = require('../models/User');

const TOKEN_COOKIE_NAME = 'ctp_token';

/**
 * Reads JWT_SECRET from environment variables. Fails fast if unconfigured
 * so no weak default secret is ever used.
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET environment variable must be configured with a strong secret (min 16 characters)');
  }
  return secret;
}

/**
 * Extracts JWT from HttpOnly cookie first, falling back to Authorization Bearer header
 * for API clients or browsers that block third-party cookies.
 */
function extractToken(req) {
  if (req.cookies && req.cookies[TOKEN_COOKIE_NAME]) {
    return req.cookies[TOKEN_COOKIE_NAME];
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  return null;
}

/**
 * Middleware that requires a valid JWT and attaches the authenticated user to req.user.
 */
async function protect(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Authentication required. Please log in.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findById(decoded.userId).select('-password');
    if (!user) {
      return res.status(401).json({ message: 'Session is no longer valid. Please log in again.' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired. Please log in again.' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ message: 'Invalid authentication token.' });
    }
    next(error);
  }
}

/**
 * Role-based authorization middleware.
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    next();
  };
}

module.exports = {
  TOKEN_COOKIE_NAME,
  getJwtSecret,
  extractToken,
  protect,
  authorize
};
