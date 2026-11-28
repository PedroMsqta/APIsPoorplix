const Keys = require('../Services/Keys.js');
const Billing = require('../Services/Billing.js');

function extractKey(req) {
  const header = req.get('x-api-key');
  if (header) return header.trim();
  const auth = req.get('authorization');
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  const q = req.query.apikey || req.query.api_key;
  return typeof q === 'string' ? q.trim() : null;
}

function apiKeyAuth(req, res, next) {
  const key = extractKey(req);
  if (!key) {
    return res.status(401).json({ error: true, message: 'API Key obrigatória. Envie no header x-api-key ou no parâmetro apikey.' });
  }

  const owner = Keys.validate(key);
  if (!owner) {
    return res.status(401).json({ error: true, message: 'API Key inválida ou revogada.' });
  }
  if (owner.status !== 'active') {
    return res.status(403).json({ error: true, message: 'Acesso suspenso para esta conta.' });
  }

  if (!Billing.consume(owner.user_id)) {
    const conta = Billing.getAccount(owner.user_id);
    return res.status(402).json({
      error: true,
      message: conta.plano_ativo ? 'Seus requests acabaram. Atualize seu plano.' : 'Seu plano expirou ou não existe. Atualize seu plano.'
    });
  }

  const route = req.baseUrl + req.path;
  res.on('finish', () => {
    try {
      if (res.statusCode >= 500) Billing.refund(owner.user_id);
      Billing.logUsage(owner.user_id, owner.key_id, route, res.statusCode);
    } catch (err) {
      console.error('[Uso]', err.message);
    }
  });

  req.apiUser = owner;
  next();
}

module.exports = apiKeyAuth;
