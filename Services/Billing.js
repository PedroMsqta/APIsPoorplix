const { db, tx, audit } = require('../Utils/Db.js');

const DAY = 86400000;

function getAccount(userId) {
  const a = db.prepare('SELECT requests_balance, requests_used, expires_at FROM accounts WHERE user_id = ?').get(userId)
    || { requests_balance: 0, requests_used: 0, expires_at: 0 };
  const now = Date.now();
  const active = a.expires_at > now;
  return {
    disponiveis: a.requests_balance,
    utilizadas: a.requests_used,
    total: a.requests_balance + a.requests_used,
    expira_em: a.expires_at || null,
    plano_ativo: active,
    dias_restantes: active ? Math.ceil((a.expires_at - now) / DAY) : 0
  };
}

function listPlans(onlyActive = true) {
  return db.prepare(`SELECT id, name, requests, days, price_cents, active FROM plans ${onlyActive ? 'WHERE active = 1' : ''} ORDER BY id`).all();
}

function createPurchase(userId, planId, provider = 'manual') {
  const plan = db.prepare('SELECT * FROM plans WHERE id = ? AND active = 1').get(planId);
  if (!plan) throw Object.assign(new Error('Plano não encontrado'), { status: 404 });
  const pending = db.prepare("SELECT COUNT(*) AS n FROM purchases WHERE user_id = ? AND status = 'pending'").get(userId).n;
  if (pending >= 5) throw Object.assign(new Error('Você já tem solicitações pendentes demais'), { status: 429 });
  const r = db.prepare('INSERT INTO purchases (user_id, plan_id, plan_name, requests, days, provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(userId, plan.id, plan.name, plan.requests, plan.days, provider, Date.now());
  return Number(r.lastInsertRowid);
}

function confirmPurchase(purchaseId, actorId, providerRef = null) {
  return tx(() => {
    const p = db.prepare("SELECT * FROM purchases WHERE id = ? AND status = 'pending'").get(purchaseId);
    if (!p) throw Object.assign(new Error('Compra não encontrada ou já confirmada'), { status: 409 });

    const now = Date.now();
    const marked = db.prepare("UPDATE purchases SET status = 'confirmed', confirmed_at = ?, provider_ref = COALESCE(?, provider_ref) WHERE id = ? AND status = 'pending'")
      .run(now, providerRef, purchaseId);
    if (!marked.changes) throw Object.assign(new Error('Compra já confirmada'), { status: 409 });

    db.prepare('INSERT OR IGNORE INTO accounts (user_id) VALUES (?)').run(p.user_id);
    db.prepare(`UPDATE accounts SET
      requests_balance = requests_balance + ?,
      expires_at = MAX(expires_at, ?) + ?
      WHERE user_id = ?`).run(p.requests, now, p.days * DAY, p.user_id);

    audit(actorId, 'purchase.confirm', p.user_id, { purchaseId, plan: p.plan_name, requests: p.requests, days: p.days });
    return getAccount(p.user_id);
  });
}

function cancelPurchase(purchaseId, actorId) {
  const r = db.prepare("UPDATE purchases SET status = 'cancelled' WHERE id = ? AND status = 'pending'").run(purchaseId);
  if (!r.changes) throw Object.assign(new Error('Compra não encontrada ou já processada'), { status: 409 });
  audit(actorId, 'purchase.cancel', null, { purchaseId });
}

function adjust(userId, actorId, { requests = 0, days = 0, reason = '' }) {
  return tx(() => {
    db.prepare('INSERT OR IGNORE INTO accounts (user_id) VALUES (?)').run(userId);
    const a = db.prepare('SELECT requests_balance, expires_at FROM accounts WHERE user_id = ?').get(userId);
    const newBalance = Math.max(0, a.requests_balance + Math.trunc(requests));
    const base = a.expires_at > Date.now() ? a.expires_at : (days > 0 ? Date.now() : a.expires_at);
    const newExpiry = Math.max(0, base + Math.trunc(days) * DAY);
    db.prepare('UPDATE accounts SET requests_balance = ?, expires_at = ? WHERE user_id = ?').run(newBalance, newExpiry, userId);
    audit(actorId, 'account.adjust', userId, { requests, days, reason });
    return getAccount(userId);
  });
}

function consume(userId) {
  const r = db.prepare('UPDATE accounts SET requests_balance = requests_balance - 1, requests_used = requests_used + 1 WHERE user_id = ? AND requests_balance > 0 AND expires_at > ?')
    .run(userId, Date.now());
  return r.changes === 1;
}

function refund(userId) {
  db.prepare('UPDATE accounts SET requests_balance = requests_balance + 1, requests_used = MAX(0, requests_used - 1) WHERE user_id = ?').run(userId);
}

function logUsage(userId, keyId, route, status) {
  db.prepare('INSERT INTO usage_log (user_id, key_id, route, status, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, keyId, route, status, Date.now());
}

function usage(userId, limit = 50) {
  return db.prepare('SELECT route, status, created_at FROM usage_log WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit);
}

function purchases(userId) {
  return db.prepare('SELECT id, plan_name, requests, days, status, created_at, confirmed_at FROM purchases WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(userId);
}

module.exports = { getAccount, listPlans, createPurchase, confirmPurchase, cancelPurchase, adjust, consume, refund, logUsage, usage, purchases };
