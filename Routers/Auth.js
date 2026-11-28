const express = require('express');
const rateLimit = require('express-rate-limit');
const Auth = require('../Services/Auth.js');
const { setSessionCookie, clearSessionCookie, sameOrigin, requireUser, sessionToken } = require('../Middleware/Session.js');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: true, message: 'Muitas tentativas. Aguarde alguns minutos.' }
});

router.use(limiter, sameOrigin);

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (!err.status) console.error('[Auth]', err.message);
    res.status(err.status || 500).json({ error: true, message: err.status ? err.message : 'Erro interno' });
  }
};

function startSession(req, res, userId) {
  const { token, maxAge } = Auth.createSession(userId);
  setSessionCookie(req, res, token, maxAge);
}

router.post('/register', handle(async (req, res) => {
  const { username, email, password } = req.body || {};
  const userId = Auth.register({ username, email, password });
  startSession(req, res, userId);
  res.status(201).json({ success: true, message: 'Conta criada com sucesso' });
}));

router.post('/login', handle(async (req, res) => {
  const userId = Auth.login({ login: req.body?.login, password: req.body?.password });
  startSession(req, res, userId);
  res.json({ success: true, message: 'Login realizado' });
}));

router.post('/google', handle(async (req, res) => {
  const userId = await Auth.googleLogin(req.body?.credential);
  startSession(req, res, userId);
  res.json({ success: true, message: 'Login com Google realizado' });
}));

router.get('/username', handle(async (req, res) => {
  Auth.checkUsername(req.query.u);
  res.json({ success: true, disponivel: true });
}));

router.get('/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null });
});

router.post('/logout', handle(async (req, res) => {
  Auth.destroySession(sessionToken(req));
  clearSessionCookie(res);
  res.json({ success: true });
}));

router.get('/me', requireUser, (req, res) => {
  const { id, username, email, role } = req.user;
  res.json({ success: true, usuario: { id, username, email, role } });
});

module.exports = router;
