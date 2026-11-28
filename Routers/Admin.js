const express = require('express');
const { db, audit } = require('../Utils/Db.js');
const Auth = require('../Services/Auth.js');
const Keys = require('../Services/Keys.js');
const Billing = require('../Services/Billing.js');
const { requireUser, requirePerm, sameOrigin } = require('../Middleware/Session.js');

const router = express.Router();
router.use(requireUser, sameOrigin);

const handle = (fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (err) {
    if (!err.status) console.error('[Admin]', err.message);
    res.status(err.status || 500).json({ error: true, message: err.status ? err.message : 'Erro interno' });
  }
};

function target(req) {
  const id = parseInt(req.params.id, 10);
  const user = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(id);
  if (!user) throw Object.assign(new Error('Usuário não encontrado'), { status: 404 });
  if (user.role === 'owner' && req.user.role !== 'owner') throw Object.assign(new Error('Sem permissão sobre o proprietário'), { status: 403 });
  return user;
}

router.get('/users', requirePerm('users.read'), handle((req, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  const users = db.prepare(`
    SELECT u.id, u.username, u.email, u.role, u.status, u.created_at,
           a.requests_balance AS disponiveis, a.requests_used AS utilizadas, a.expires_at,
           k.prefix AS chave_prefixo
    FROM users u
    LEFT JOIN accounts a ON a.user_id = u.id
    LEFT JOIN api_keys k ON k.user_id = u.id AND k.status = 'active'
    WHERE u.username LIKE ? OR u.email LIKE ?
    ORDER BY u.id DESC LIMIT 200
  `).all(q, q);
  res.json({ success: true, usuarios: users });
}));

router.get('/users/:id', requirePerm('users.read'), handle((req, res) => {
  const user = target(req);
  res.json({ success: true, conta: Billing.getAccount(user.id), chaves: Keys.history(user.id), compras: Billing.purchases(user.id) });
}));

router.get('/users/:id/usage', requirePerm('usage.read'), handle((req, res) => {
  const user = target(req);
  res.json({ success: true, uso: Billing.usage(user.id, 200) });
}));

router.post('/users/:id/key/revoke', requirePerm('keys.manage'), handle((req, res) => {
  const user = target(req);
  Keys.revoke(user.id, req.user.id, req.body?.reason || 'ação administrativa');
  res.json({ success: true, message: 'API Key revogada' });
}));

router.post('/users/:id/key/renew', requirePerm('keys.manage'), handle((req, res) => {
  const user = target(req);
  Keys.renew(user.id, req.user.id, req.body?.reason || 'ação administrativa');
  res.json({ success: true, message: 'Nova API Key gerada para o usuário' });
}));

router.post('/users/:id/key/reveal', requirePerm('*'), handle((req, res) => {
  const user = target(req);
  audit(req.user.id, 'key.reveal', user.id, {});
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, key: Keys.reveal(user.id) });
}));

router.post('/users/:id/suspend', requirePerm('users.suspend'), handle((req, res) => {
  const user = target(req);
  if (user.id === req.user.id) throw Object.assign(new Error('Você não pode suspender a si mesmo'), { status: 400 });
  Auth.setStatus(user.id, req.user.id, 'suspended', req.body?.reason);
  res.json({ success: true, message: 'Usuário suspenso' });
}));

router.post('/users/:id/reactivate', requirePerm('users.suspend'), handle((req, res) => {
  const user = target(req);
  Auth.setStatus(user.id, req.user.id, 'active', req.body?.reason);
  res.json({ success: true, message: 'Usuário reativado' });
}));

router.post('/users/:id/adjust', requirePerm('*'), handle((req, res) => {
  const user = target(req);
  const requests = parseInt(req.body?.requests || 0, 10);
  const days = parseInt(req.body?.days || 0, 10);
  if (!Number.isFinite(requests) || !Number.isFinite(days)) throw Object.assign(new Error('Valores inválidos'), { status: 400 });
  res.json({ success: true, conta: Billing.adjust(user.id, req.user.id, { requests, days, reason: req.body?.reason }) });
}));

router.get('/purchases', requirePerm('purchases.read'), handle((req, res) => {
  const rows = db.prepare(`
    SELECT p.id, u.username, p.plan_name, p.requests, p.days, p.status, p.created_at, p.confirmed_at
    FROM purchases p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 200
  `).all();
  res.json({ success: true, compras: rows });
}));

router.post('/purchases/:id/confirm', requirePerm('*'), handle((req, res) => {
  res.json({ success: true, conta: Billing.confirmPurchase(parseInt(req.params.id, 10), req.user.id, req.body?.providerRef || null) });
}));

router.post('/purchases/:id/cancel', requirePerm('*'), handle((req, res) => {
  Billing.cancelPurchase(parseInt(req.params.id, 10), req.user.id);
  res.json({ success: true });
}));

router.get('/plans', requirePerm('*'), handle((req, res) => {
  res.json({ success: true, planos: Billing.listPlans(false) });
}));

router.post('/plans', requirePerm('*'), handle((req, res) => {
  const { name, requests, days, price_cents } = req.body || {};
  const r = db.prepare('INSERT INTO plans (name, requests, days, price_cents) VALUES (?, ?, ?, ?)')
    .run(String(name || '').slice(0, 40), parseInt(requests, 10), parseInt(days, 10), price_cents == null ? null : parseInt(price_cents, 10));
  audit(req.user.id, 'plan.create', null, { name, requests, days, price_cents });
  res.status(201).json({ success: true, id: Number(r.lastInsertRowid) });
}));

router.patch('/plans/:id', requirePerm('*'), handle((req, res) => {
  const { name, requests, days, price_cents, active } = req.body || {};
  const p = db.prepare('SELECT * FROM plans WHERE id = ?').get(parseInt(req.params.id, 10));
  if (!p) throw Object.assign(new Error('Plano não encontrado'), { status: 404 });
  db.prepare('UPDATE plans SET name = ?, requests = ?, days = ?, price_cents = ?, active = ? WHERE id = ?').run(
    name ?? p.name, requests ?? p.requests, days ?? p.days, price_cents === undefined ? p.price_cents : price_cents, active === undefined ? p.active : (active ? 1 : 0), p.id
  );
  audit(req.user.id, 'plan.update', null, { id: p.id, ...req.body });
  res.json({ success: true });
}));

router.get('/audit', requirePerm('audit.read'), handle((req, res) => {
  const rows = db.prepare(`
    SELECT l.id, l.action, l.details, l.created_at, a.username AS ator, t.username AS alvo
    FROM audit_log l LEFT JOIN users a ON a.id = l.actor_id LEFT JOIN users t ON t.id = l.target_user_id
    ORDER BY l.id DESC LIMIT 200
  `).all();
  res.json({ success: true, registros: rows });
}));

module.exports = router;
