const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..');
const samples = JSON.parse(fs.readFileSync(path.join(__dirname, 'samples.json'), 'utf8'));
const arg = (name) => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1];

const onlyCategory = arg('category');
const externalHost = arg('host');
const port = 31000 + Math.floor(Math.random() * 2000);
const base = externalHost || `http://127.0.0.1:${port}`;

let apiKey = process.env.API_KEY || '';

function get(url, timeout = 150000, withKey = true) {
  return new Promise((resolve, reject) => {
    const headers = withKey && apiKey ? { 'x-api-key': apiKey } : {};
    const req = http.get(url, { timeout, headers }, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch {}
        resolve({ status: res.statusCode, body, json });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function loadApiData() {
  const code = fs.readFileSync(path.join(root, 'Public', 'rotas.js'), 'utf8');
  return vm.runInNewContext(`${code}; apiData`);
}

function buildUrl(category, route) {
  const [basePath, query = ''] = route.path.split('?');
  const params = query.split('&').filter(Boolean).map(p => p.replace(/=$/, ''));
  const override = samples.overrides[route.path] ?? (category.id === 'ias' ? samples.overrides['/api/ias/'] : undefined);
  const qs = [];

  for (const p of params) {
    let value;
    if (p === 'url') value = samples.url[basePath];
    else if (p === 'text' || p === 'text1' || p === 'text2') value = samples.text;
    else if (p === 'prompt') value = samples.overrides['/api/ias/'];
    else if (p === 'query' || p === 'user' || p === 'dados') value = override ?? samples.query;
    else if (p === 'titulo') value = 'Musica Teste';
    else if (p === 'artista') value = 'Artista';
    else if (p === 'username') value = 'poorplix';
    else if (['views', 'followers', 'following', 'posts'].includes(p)) value = '1000';
    else if (p === 'tempo') value = '03:20';
    else if (p === 'imagem') value = 'https://avatars.githubusercontent.com/u/1?v=4';
    else value = samples.query;

    if (value === undefined || value === '') return { skip: `preencha scripts/samples.json (${p})` };
    qs.push(`${p}=${encodeURIComponent(value)}`);
  }

  return { url: `${basePath}${qs.length ? `?${qs.join('&')}` : ''}`, basePath, params };
}

function judge(res) {
  if (res.status !== 200) return `HTTP ${res.status}: ${res.json?.detalhes || res.json?.error || res.json?.message || res.body.substring(0, 80)}`;
  if (!res.json?.success) return 'resposta sem success:true';

  const r = res.json.resultado;
  if (r === null || r === undefined) return 'resultado nulo (a fonte não retornou nada)';
  if (Array.isArray(r) && r.length === 0) return 'resultado vazio (lista sem itens)';
  if (typeof r === 'object' && !Array.isArray(r)) {
    if (r.error || r.erro) return `erro no resultado: ${r.error || r.erro}`;
    if (r.msg && !r.titulo) return `erro no resultado: ${r.msg}`;
    if (r.success === false) return `falha: ${r.error}`;
    if (r.status === false) return `falha: ${r.msg}`;
  }
  return null;
}

(async () => {
  let server = null;
  let serverLog = '';

  const dbFile = path.join(require('os').tmpdir(), `poorplix-test-${process.pid}.db`);

  if (!externalHost) {
    process.env.DB_PATH = dbFile;
    const Auth = require('../Services/Auth.js');
    const Keys = require('../Services/Keys.js');
    const Billing = require('../Services/Billing.js');
    const uid = Auth.register({ username: 'testroutes', email: 'testroutes@example.com', password: 'senha-de-teste-1' });
    Billing.confirmPurchase(Billing.createPurchase(uid, 3), null);
    apiKey = Keys.reveal(uid);
    server = spawn(process.execPath, ['--no-warnings', 'Server.js'], { cwd: root, env: { ...process.env, PORT: String(port), NODE_ENV: 'production' } });
    server.stdout.on('data', d => { serverLog += d; });
    server.stderr.on('data', d => { serverLog += d; });
  }

  const finish = (code) => { if (server) server.kill(); for (const ext of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbFile + ext); } catch {} } process.exit(code); };

  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    try { up = (await get(`${base}/health`, 2000)).status === 200; } catch { await new Promise(r => setTimeout(r, 500)); }
  }
  if (!up) {
    console.log('FALHOU: o servidor não iniciou\n' + serverLog.split('\n').slice(-25).join('\n'));
    return finish(1);
  }
  console.log(`Servidor respondendo em ${base}\n`);

  if (!apiKey) {
    console.log('Defina API_KEY=<sua chave> para testar um servidor já em execução (--host).');
    return finish(1);
  }

  const semChave = await get(`${base}/api/tools/morse?query=a`, 10000, false);
  console.log(`${semChave.status === 401 ? 'OK     ' : 'FALHOU '} sem API Key a API deve responder 401 (recebeu ${semChave.status})`);


  const registered = new Set();
  const routesRes = await get(`${base}/api/routes`);
  (routesRes.json || []).forEach(c => c.routes.forEach(r => registered.add(r.path)));

  const apiData = loadApiData();
  const results = [];

  for (const category of apiData.categories) {
    if (onlyCategory && !category.id.startsWith(onlyCategory)) continue;

    for (const route of category.routes) {
      const label = `${category.id.padEnd(11)} ${route.path.split('?')[0]}`;
      const built = buildUrl(category, route);

      if (!registered.has(built.basePath || route.path.split('?')[0])) {
        results.push({ label, status: 'FALHOU', note: 'rota listada no painel (rotas.js) mas não registrada no servidor' });
        continue;
      }

      let note = null;

      if (built.params && built.params.length) {
        const vazio = await get(`${base}${built.basePath}`).catch(e => ({ status: 0, body: e.message }));
        if (vazio.status !== 400) note = `sem parâmetros deveria dar 400, deu ${vazio.status}`;
      }

      if (built.skip) {
        results.push({ label, status: note ? 'FALHOU' : 'PULADA', note: note || built.skip });
        continue;
      }

      const t0 = Date.now();
      try {
        const res = await get(`${base}${built.url}`);
        const problema = note || judge(res);
        results.push({ label, status: problema ? 'FALHOU' : 'OK', note: problema || `${Date.now() - t0}ms`, ms: Date.now() - t0 });
      } catch (e) {
        results.push({ label, status: 'FALHOU', note: e.message });
      }
    }
  }

  for (const r of results) console.log(`${r.status.padEnd(7)} ${r.label}  ${r.note || ''}`);

  const count = (s) => results.filter(r => r.status === s).length;
  console.log(`\n${count('OK')} ok, ${count('FALHOU')} falharam, ${count('PULADA')} puladas`);
  finish(count('FALHOU') ? 1 : 0);
})();
