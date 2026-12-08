const jwt = require('jsonwebtoken');
const { HttpError } = require('../httpError');
const { normalizeRole } = require('../domain/finance');

const hits = new Map();

function rateLimit({ windowMs, max }) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) return next(new HttpError(429, 'Too many requests. Try again shortly.'));
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

function requireAuth(req, _res, next) {
  if (!process.env.JWT_SECRET) return next(new HttpError(500, 'JWT_SECRET is not configured'));
  const token = req.cookies?.token;
  if (!token) return next(new HttpError(401, 'Unauthorized'));
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new HttpError(401, 'Unauthorized'));
  }
}

function optionalAuth(req, _res, next) {
  const token = req.cookies?.token;
  if (!token || !process.env.JWT_SECRET) return next();
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    req.user = null;
  }
  next();
}

function requireRoles(...roles) {
  return (req, _res, next) => {
    const role = normalizeRole(req.user?.role);
    if (role === 'super_admin' || roles.includes(role)) return next();
    return next(new HttpError(403, 'Forbidden'));
  };
}

module.exports = { rateLimit, requireAuth, optionalAuth, requireRoles };
