process.env.DB_PATH = ':memory:';
const assert = require('assert');
const { db } = require('../Utils/Db.js');
const Auth = require('../Services/Auth.js');
const Keys = require('../Services/Keys.js');
const Billing = require('../Services/Billing.js');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log(`OK  ${name}`); };
const DAY = 86400000;

const uid = Auth.register({ username: 'maria', email: 'maria@ex.com', password: 'senha-forte-1' });
const uid2 = Auth.register({ username: 'joao', email: 'joao@ex.com', password: 'senha-forte-2' });

t('cada conta recebe uma chave própria, gerada no cadastro', () => {
  const k1 = Keys.reveal(uid), k2 = Keys.reveal(uid2);
  assert(k1.startsWith('px_') && k1.length >= 40 && k1 !== k2);
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM api_keys WHERE user_id = ?').get(uid).n, 1);
});

t('a chave não fica em texto puro no banco', () => {
  const k = Keys.reveal(uid);
  const rows = JSON.stringify(db.prepare('SELECT * FROM api_keys').all());
  assert(!rows.includes(k));
});

t('usuário aceita qualquer Unicode e símbolos', () => {
  ['𝓟𝓮𝓭𝓻𝓸', 'Dev Pedro ☕︎', '🔥🔥🔥', 'ユーザー', 'José_Álvaro', '★彡[ᴘᴏᴏʀ]彡★', 'a@b'].forEach((name, i) => {
    const id = Auth.register({ username: name, email: `u${i}@ex.com`, password: 'senha-forte-1' });
    assert(id > 0);
  });
});

t('usuário repetido (mesmo com maiúsculas/minúsculas ou acentos compostos) dá "Usuário já em uso"', () => {
  assert.throws(() => Auth.register({ username: 'MARIA', email: 'z1@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  assert.throws(() => Auth.register({ username: 'josé_álvaro', email: 'z2@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  assert.throws(() => Auth.register({ username: 'Jose\u0301_A\u0301lvaro', email: 'z3@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  assert.throws(() => Auth.checkUsername('maria'), /Usuário já em uso/);
  assert.strictEqual(Auth.checkUsername('livre-123'), 'livre-123');
});

t('senha livre: só números, só letras, símbolos e emojis, mínimo 8 caracteres', () => {
  ['12345678', 'abcdefgh', '😀😀😀😀😀😀😀😀', '!@#$%^&*', 'ñandú-çãõ'].forEach((pw, i) => {
    const id = Auth.register({ username: `senha${i}`, email: `s${i}@ex.com`, password: pw });
    assert.strictEqual(Auth.login({ login: `senha${i}`, password: pw }), id);
  });
  assert.throws(() => Auth.register({ username: 'curta', email: 'c@ex.com', password: '1234567' }), /mínimo 8/);
  assert.throws(() => Auth.register({ username: 'curta2', email: 'c2@ex.com', password: '😀😀😀😀😀😀😀' }), /mínimo 8/);
});

t('usuário livre: espaços nas pontas são removidos e nomes curtos são aceitos', () => {
  const id = Auth.register({ username: '  Dev Pedro  ', email: 'dp@ex.com', password: 'senha-forte-1' });
  assert.strictEqual(Auth.login({ login: 'dev pedro', password: 'senha-forte-1' }), id);
  assert.throws(() => Auth.register({ username: 'dev   pedro', email: 'dp2@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  assert.throws(() => Auth.register({ username: 'Dev Pedro ', email: 'dp3@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  ['a', 'ab', '#', '😀'].forEach((name, i) => assert(Auth.register({ username: name, email: `curto${i}@ex.com`, password: 'senha-forte-1' }) > 0));
});

t('usuário rejeita só vazio, longo demais e caracteres de controle', () => {
  ['', '   ', 'a\u0000bc', 'x'.repeat(41)].forEach(name =>
    assert.throws(() => Auth.register({ username: name, email: 'q@ex.com', password: 'senha-forte-1' }), /usuário|inválidos/i));
});

t('login não gera chave nova e valida senha', () => {
  const before = Keys.reveal(uid);
  assert.strictEqual(Auth.login({ login: 'maria', password: 'senha-forte-1' }), uid);
  assert.strictEqual(Auth.login({ login: 'MARIA@ex.com', password: 'senha-forte-1' }), uid);
  assert.throws(() => Auth.login({ login: 'maria', password: 'errada123' }), /incorretos/);
  assert.strictEqual(Keys.reveal(uid), before);
});

t('cadastro rejeita duplicados e dados inválidos', () => {
  assert.throws(() => Auth.register({ username: 'MARIA', email: 'x@ex.com', password: 'senha-forte-1' }), /Usuário já em uso/);
  assert.throws(() => Auth.register({ username: 'novo', email: 'maria@ex.com', password: 'senha-forte-1' }), /cadastrado/);
  assert.throws(() => Auth.register({ username: '', email: 'a@ex.com', password: 'senha-forte-1' }), /usuário/i);
  assert.throws(() => Auth.register({ username: 'novo2', email: 'n@ex.com', password: '123' }), /senha/i);
});

t('chave válida autentica; revogada deixa de funcionar na hora', () => {
  const k = Keys.reveal(uid);
  assert.strictEqual(Keys.validate(k).user_id, uid);
  assert.strictEqual(Keys.revoke(uid, uid, 'vazou'), true);
  assert.strictEqual(Keys.validate(k), null);
  assert.strictEqual(Keys.reveal(uid), null);
});

t('renovar invalida a anterior e mantém plano e saldo', () => {
  const pid = Billing.createPurchase(uid, 1);
  Billing.confirmPurchase(pid, 1);
  const before = Billing.getAccount(uid);
  const old = Keys.renew(uid, uid, 'teste');
  const novo = Keys.renew(uid, uid, 'teste 2');
  assert.strictEqual(Keys.validate(old), null);
  assert.strictEqual(Keys.validate(novo).user_id, uid);
  assert.deepStrictEqual(Billing.getAccount(uid), before);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM api_keys WHERE user_id = ? AND status = 'active'").get(uid).n, 1);
});

t('plano acumula requests: 500 + 1000 = 1500', () => {
  db.prepare('UPDATE accounts SET requests_balance = 500, requests_used = 0 WHERE user_id = ?').run(uid2);
  db.prepare("INSERT INTO plans (name, requests, days) VALUES ('Mil', 1000, 30)").run();
  const planId = db.prepare("SELECT id FROM plans WHERE name = 'Mil'").get().id;
  Billing.confirmPurchase(Billing.createPurchase(uid2, planId), 1);
  assert.strictEqual(Billing.getAccount(uid2).disponiveis, 1500);
});

t('validade acumula: 15 dias restantes + 30 = 45', () => {
  const now = Date.now();
  db.prepare('UPDATE accounts SET expires_at = ? WHERE user_id = ?').run(now + 15 * DAY, uid2);
  Billing.confirmPurchase(Billing.createPurchase(uid2, 1), 1);
  const exp = db.prepare('SELECT expires_at FROM accounts WHERE user_id = ?').get(uid2).expires_at;
  assert(Math.abs(exp - (now + 45 * DAY)) < 5000);
});

t('plano expirado reinicia a validade a partir da confirmação', () => {
  db.prepare('UPDATE accounts SET expires_at = ? WHERE user_id = ?').run(Date.now() - 10 * DAY, uid2);
  Billing.confirmPurchase(Billing.createPurchase(uid2, 1), 1);
  const exp = db.prepare('SELECT expires_at FROM accounts WHERE user_id = ?').get(uid2).expires_at;
  assert(Math.abs(exp - (Date.now() + 30 * DAY)) < 5000);
});

t('confirmar a mesma compra duas vezes não duplica o saldo', () => {
  const before = Billing.getAccount(uid2).disponiveis;
  const pid = Billing.createPurchase(uid2, 1);
  Billing.confirmPurchase(pid, 1);
  assert.throws(() => Billing.confirmPurchase(pid, 1), /já confirmada|não encontrada/);
  assert.strictEqual(Billing.getAccount(uid2).disponiveis, before + 500);
});

t('consumo para em zero, sem saldo negativo e sem plano expirado', () => {
  db.prepare('UPDATE accounts SET requests_balance = 2, requests_used = 0, expires_at = ? WHERE user_id = ?').run(Date.now() + DAY, uid2);
  assert(Billing.consume(uid2) && Billing.consume(uid2));
  assert.strictEqual(Billing.consume(uid2), false);
  assert.strictEqual(Billing.getAccount(uid2).disponiveis, 0);
  db.prepare('UPDATE accounts SET requests_balance = 5, expires_at = ? WHERE user_id = ?').run(Date.now() - 1000, uid2);
  assert.strictEqual(Billing.consume(uid2), false);
});

t('estorno devolve 1 request', () => {
  db.prepare('UPDATE accounts SET requests_balance = 1, requests_used = 0, expires_at = ? WHERE user_id = ?').run(Date.now() + DAY, uid2);
  Billing.consume(uid2);
  Billing.refund(uid2);
  assert.deepStrictEqual([Billing.getAccount(uid2).disponiveis, Billing.getAccount(uid2).utilizadas], [1, 0]);
});

t('ajuste do admin respeita o piso zero e gera auditoria', () => {
  Billing.adjust(uid2, 1, { requests: -99999, reason: 'teste' });
  assert.strictEqual(Billing.getAccount(uid2).disponiveis, 0);
  assert(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'account.adjust'").get().n >= 1);
});

t('sessão: válida, destruída e suspensão derruba o acesso', () => {
  const { token } = Auth.createSession(uid2);
  assert.strictEqual(Auth.userFromSession(token).id, uid2);
  Auth.setStatus(uid2, 1, 'suspended', 'teste');
  assert.strictEqual(Auth.userFromSession(token), null);
  assert.throws(() => Auth.login({ login: 'joao', password: 'senha-forte-2' }), /suspensa/);
  Auth.setStatus(uid2, 1, 'active');
  const s = Auth.createSession(uid2);
  Auth.destroySession(s.token);
  assert.strictEqual(Auth.userFromSession(s.token), null);
});

console.log(`\n${passed} testes passaram`);
