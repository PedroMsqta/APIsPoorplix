const Auth = require('../Services/Auth.js');

const COOKIE = 'px_session';

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function setSessionCookie(req, res, token, maxAge) {
  const secure = req.secure || req.get('x-forwarded-proto') === 'https';
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge, path: '/' });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch { host = null; }
    if (host !== req.get('host')) return res.status(403).json({ error: true, message: 'Origem não permitida' });
  }
  next();
}

function requireUser(req, res, next) {
  const user = Auth.userFromSession(parseCookies(req)[COOKIE]);
  if (!user) return res.status(401).json({ error: true, message: 'Faça login para continuar' });
  req.user = user;
  next();
}

const PERMISSIONS = {
  owner: ['*'],
  admin: ['users.read', 'keys.manage', 'users.suspend', 'usage.read', 'purchases.read', 'audit.read']
};

function requirePerm(perm) {
  return (req, res, next) => {
    const perms = PERMISSIONS[req.user?.role] || [];
    if (!perms.includes('*') && !perms.includes(perm)) {
      return res.status(403).json({ error: true, message: 'Sem permissão para esta ação' });
    }
    next();
  };
}

const sessionToken = (req) => parseCookies(req)[COOKIE];

module.exports = { setSessionCookie, clearSessionCookie, sameOrigin, requireUser, requirePerm, sessionToken };
