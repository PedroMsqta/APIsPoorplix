const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  throw new Error('Este projeto precisa do Node.js 22.13 ou superior (módulo node:sqlite). Atualize o Node.');
}

const dataDir = path.join(__dirname, '..', 'data');
const dbPath = process.env.DB_PATH || path.join(dataDir, 'poorplix.db');
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });

function loadSecret() {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 16) return process.env.APP_SECRET;
  if (dbPath === ':memory:') return crypto.randomBytes(32).toString('hex');
  const file = path.join(path.dirname(dbPath), '.secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username_key TEXT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  google_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  key_enc TEXT NOT NULL,
  prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by INTEGER,
  revoke_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_key_per_user ON api_keys(user_id) WHERE status = 'active';
CREATE TABLE IF NOT EXISTS accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  requests_balance INTEGER NOT NULL DEFAULT 0 CHECK (requests_balance >= 0),
  requests_used INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  requests INTEGER NOT NULL CHECK (requests >= 0),
  days INTEGER NOT NULL CHECK (days >= 0),
  price_cents INTEGER,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INTEGER REFERENCES plans(id),
  plan_name TEXT NOT NULL,
  requests INTEGER NOT NULL,
  days INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT,
  provider_ref TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  confirmed_at INTEGER
);
CREATE TABLE IF NOT EXISTS usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  key_id INTEGER,
  route TEXT NOT NULL,
  status INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_user_time ON usage_log(user_id, created_at);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target_user_id INTEGER,
  details TEXT,
  created_at INTEGER NOT NULL
);
`);

if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'username_key')) {
  db.exec('ALTER TABLE users ADD COLUMN username_key TEXT');
}
{
  const missing = db.prepare('SELECT id, username FROM users WHERE username_key IS NULL').all();
  const fill = db.prepare('UPDATE users SET username_key = ? WHERE id = ?');
  missing.forEach(u => fill.run(u.username.normalize('NFC').toLowerCase(), u.id));
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users(username_key)');

if (!db.prepare('SELECT 1 FROM plans LIMIT 1').get()) {
  const ins = db.prepare('INSERT INTO plans (name, requests, days, price_cents) VALUES (?, ?, ?, NULL)');
  ins.run('Básico', 500, 30);
  ins.run('Pro', 1500, 30);
  ins.run('Ultra', 5000, 30);
}

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

const encKey = crypto.createHash('sha256').update(loadSecret()).digest();

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}

function decrypt(payload) {
  const [iv, tag, data] = payload.split('.').map(p => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

function audit(actorId, action, targetUserId, details = {}) {
  db.prepare('INSERT INTO audit_log (actor_id, action, target_user_id, details, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(actorId ?? null, action, targetUserId ?? null, JSON.stringify(details), Date.now());
}

module.exports = { db, tx, encrypt, decrypt, sha256, audit };
