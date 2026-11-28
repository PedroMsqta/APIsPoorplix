const crypto = require('crypto');
const { db, tx, sha256, audit } = require('../Utils/Db.js');
const Keys = require('./Keys.js');

const SESSION_MS = 30 * 86400000;

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function checkPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

const lengthOf = (text) => Array.from(text).length;
const usernameKey = (username) => username.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const cleanPassword = (password) => password.normalize('NFC');

function cleanUsername(raw) {
  if (typeof raw !== 'string') throw fail('Informe um nome de usuário');
  const username = raw.normalize('NFC').trim();
  const size = lengthOf(username);
  if (size < 1) throw fail('Informe um nome de usuário');
  if (size > 40) throw fail('O usuário pode ter no máximo 40 caracteres');
  if (/[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/u.test(username)) throw fail('O usuário contém caracteres inválidos');
  if (/[\p{Cf}]/u.test(username.replace(/[\u200C\u200D]/g, ''))) throw fail('O usuário contém caracteres inválidos');
  return username;
}

function usernameTaken(username) {
  return !!db.prepare('SELECT 1 FROM users WHERE username_key = ?').get(usernameKey(username));
}

function checkUsername(raw) {
  const username = cleanUsername(raw);
  if (usernameTaken(username)) throw fail('Usuário já em uso', 409);
  return username;
}

function validate({ username, email, password }) {
  const clean = cleanUsername(username);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email || '') || email.length > 120) throw fail('E-mail inválido');
  if (typeof password !== 'string' || lengthOf(password) < 8) throw fail('A senha deve ter no mínimo 8 caracteres');
  if (password.length > 256) throw fail('A senha é longa demais');
  return clean;
}

function createUser({ username, email, passwordHash = null, googleId = null }) {
  return tx(() => {
    if (usernameTaken(username)) throw fail('Usuário já em uso', 409);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw fail('Este e-mail já está cadastrado', 409);

    const r = db.prepare('INSERT INTO users (username, username_key, email, password_hash, google_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(username, usernameKey(username), email, passwordHash, googleId, Date.now());
    const userId = Number(r.lastInsertRowid);
    db.prepare('INSERT INTO accounts (user_id) VALUES (?)').run(userId);
    Keys.ensureKey(userId);
    audit(userId, 'user.register', userId, { google: !!googleId });
    return userId;
  });
}

function register({ username, email, password }) {
  const clean = validate({ username, email, password });
  return createUser({ username: clean, email: email.trim().toLowerCase(), passwordHash: hashPassword(cleanPassword(password)) });
}

function login({ login: id, password }) {
  if (!id || !password || typeof id !== 'string' || typeof password !== 'string') throw fail('Informe usuário/e-mail e senha');
  const typed = id.trim();
  const candidates = [
    db.prepare('SELECT * FROM users WHERE username_key = ?').get(usernameKey(typed)),
    db.prepare('SELECT * FROM users WHERE email = ?').get(typed.toLowerCase())
  ].filter(Boolean);
  const pass = cleanPassword(password);
  const user = candidates.find(u => checkPassword(pass, u.password_hash));
  if (!user) throw fail('Usuário ou senha incorretos', 401);
  if (user.status !== 'active') throw fail('Conta suspensa. Fale com o suporte.', 403);
  return user.id;
}

async function googleLogin(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw fail('Login com Google não está configurado (GOOGLE_CLIENT_ID)', 503);
  if (typeof credential !== 'string' || credential.length > 4000) throw fail('Credencial inválida');

  const axios = require('axios');
  let info;
  try {
    info = (await axios.get('https://oauth2.googleapis.com/tokeninfo', { params: { id_token: credential }, timeout: 10000 })).data;
  } catch {
    throw fail('Não foi possível validar o login do Google', 401);
  }

  if (info.aud !== clientId || String(info.email_verified) !== 'true' || !info.email) throw fail('Login do Google não autorizado', 401);

  const email = info.email.toLowerCase();
  let user = db.prepare('SELECT * FROM users WHERE google_id = ? OR email = ?').get(info.sub, email);

  if (user) {
    if (user.status !== 'active') throw fail('Conta suspensa. Fale com o suporte.', 403);
    if (!user.google_id) db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(info.sub, user.id);
    return user.id;
  }

  const base = email.split('@')[0].replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 14) || 'user';
  let username = base.length >= 3 ? base : `${base}user`;
  while (usernameTaken(username)) {
    username = `${base.slice(0, 12)}${crypto.randomInt(100, 9999)}`;
  }
  return createUser({ username, email, googleId: info.sub });
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, Date.now() + SESSION_MS);
  return { token, maxAge: SESSION_MS };
}

function userFromSession(token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.username, u.email, u.role, u.status, u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(sha256(token), Date.now());
  return row && row.status === 'active' ? row : null;
}

function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

function setStatus(userId, actorId, status, reason) {
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId);
  if (status !== 'active') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  audit(actorId, status === 'active' ? 'user.reactivate' : 'user.suspend', userId, { reason });
}

function setRole(username, role) {
  const r = db.prepare('UPDATE users SET role = ? WHERE username = ?').run(role, username);
  return r.changes > 0;
}

module.exports = { checkUsername, register, login, googleLogin, createSession, userFromSession, destroySession, setStatus, setRole };
