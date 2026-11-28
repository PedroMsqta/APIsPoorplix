const crypto = require('crypto');
const { db, tx, encrypt, decrypt, sha256, audit } = require('../Utils/Db.js');

const generate = () => `px_${crypto.randomBytes(32).toString('base64url')}`;

function insertKey(userId) {
  const key = generate();
  db.prepare('INSERT INTO api_keys (user_id, key_hash, key_enc, prefix, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, sha256(key), encrypt(key), key.slice(0, 7), Date.now());
  return key;
}

function ensureKey(userId) {
  const active = db.prepare("SELECT id FROM api_keys WHERE user_id = ? AND status = 'active'").get(userId);
  return active ? null : insertKey(userId);
}

function revoke(userId, actorId, reason) {
  return tx(() => {
    const r = db.prepare("UPDATE api_keys SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ? WHERE user_id = ? AND status = 'active'")
      .run(Date.now(), actorId, String(reason || 'sem motivo informado').slice(0, 200), userId);
    if (r.changes) audit(actorId, 'key.revoke', userId, { reason });
    return r.changes > 0;
  });
}

function renew(userId, actorId, reason) {
  return tx(() => {
    db.prepare("UPDATE api_keys SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ? WHERE user_id = ? AND status = 'active'")
      .run(Date.now(), actorId, String(reason || 'renovação').slice(0, 200), userId);
    const key = insertKey(userId);
    audit(actorId, 'key.renew', userId, { reason });
    return key;
  });
}

function reveal(userId) {
  const row = db.prepare("SELECT key_enc FROM api_keys WHERE user_id = ? AND status = 'active'").get(userId);
  return row ? decrypt(row.key_enc) : null;
}

function info(userId) {
  return db.prepare("SELECT id, prefix, status, created_at FROM api_keys WHERE user_id = ? AND status = 'active'").get(userId) || null;
}

function history(userId) {
  return db.prepare('SELECT id, prefix, status, created_at, revoked_at, revoked_by, revoke_reason FROM api_keys WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(userId);
}

function validate(key) {
  if (typeof key !== 'string' || key.length < 20 || key.length > 100) return null;
  return db.prepare(`
    SELECT k.id AS key_id, u.id AS user_id, u.username, u.status
    FROM api_keys k JOIN users u ON u.id = k.user_id
    WHERE k.key_hash = ? AND k.status = 'active'
  `).get(sha256(key)) || null;
}

module.exports = { ensureKey, revoke, renew, reveal, info, history, validate };
