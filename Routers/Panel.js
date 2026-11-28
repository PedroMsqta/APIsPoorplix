const express = require('express');
const Keys = require('../Services/Keys.js');
const Billing = require('../Services/Billing.js');
const { requireUser, sameOrigin } = require('../Middleware/Session.js');

const router = express.Router();
router.use(requireUser, sameOrigin);

const handle = (fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (err) {
    if (!err.status) console.error('[Painel]', err.message);
    res.status(err.status || 500).json({ error: true, message: err.status ? err.message : 'Erro interno' });
  }
};

router.get('/summary', handle((req, res) => {
  const { id, username, email, role } = req.user;
  res.json({
    success: true,
    usuario: { username, email, role },
    chave: Keys.info(id),
    conta: Billing.getAccount(id),
    planos: Billing.listPlans(),
    compras: Billing.purchases(id),
    uso: Billing.usage(id, 20)
  });
}));

router.get('/key', handle((req, res) => {
  const key = Keys.reveal(req.user.id);
  if (!key) return res.status(404).json({ error: true, message: 'Você não tem uma API Key ativa. Gere uma nova.' });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, key });
}));

router.post('/key/revoke', handle((req, res) => {
  const ok = Keys.revoke(req.user.id, req.user.id, req.body?.reason);
  res.json({ success: true, message: ok ? 'API Key revogada' : 'Nenhuma chave ativa para revogar' });
}));

router.post('/key/renew', handle((req, res) => {
  const key = Keys.renew(req.user.id, req.user.id, req.body?.reason);
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, message: 'Nova API Key gerada. A anterior foi invalidada.', key });
}));

router.get('/usage', handle((req, res) => {
  res.json({ success: true, uso: Billing.usage(req.user.id, 100) });
}));

router.post('/plans/checkout', handle((req, res) => {
  const planId = parseInt(req.body?.planId, 10);
  const purchaseId = Billing.createPurchase(req.user.id, planId);
  res.status(201).json({ success: true, message: 'Solicitação criada. O plano é somado ao seu saldo assim que o pagamento for confirmado.', compra: purchaseId });
}));

module.exports = router;
