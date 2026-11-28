const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const startupOnly = process.argv.includes('--startup');
const pkg = require(path.join(root, 'package.json'));

let errors = 0;
let warnings = 0;

const ok = (msg) => console.log(`  ✓ ${msg}`);
const warn = (msg) => { warnings++; console.log(`  ! ${msg}`); };
const fail = (msg) => { errors++; console.log(`  ✗ ${msg}`); };

function listJs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listJs(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

console.log('\n[1] Node.js');
const major = parseInt(process.versions.node.split('.')[0], 10);
const minor = parseInt(process.versions.node.split('.')[1], 10);
(major > 22 || (major === 22 && minor >= 13)) ? ok(`Node ${process.versions.node}`) : fail(`Node ${process.versions.node} é antigo, use 22.13 ou superior (node:sqlite)`);

console.log('\n[2] Dependências');
for (const dep of Object.keys(pkg.dependencies)) {
  try {
    require.resolve(dep, { paths: [root] });
    ok(dep);
  } catch {
    fail(`${dep} não está instalado`);
  }
}

try {
  const canvas = require(require.resolve('@napi-rs/canvas', { paths: [root] }));
  const c = canvas.createCanvas(10, 10);
  c.getContext('2d').fillRect(0, 0, 10, 10);
  c.toBuffer('image/png');
  ok('@napi-rs/canvas carregou e renderizou (módulo nativo OK)');
} catch (e) {
  fail(`@napi-rs/canvas não carregou: ${e.message}`);
}

if (errors) {
  console.log('\nDependências ausentes. Rode: npm install\n');
  process.exit(1);
}

if (startupOnly) {
  if (!process.env.TOKEN_NVIDIA && !fs.existsSync(path.join(root, '.env'))) {
    console.log('  ! Arquivo .env não encontrado. Copie .env.example para .env e preencha TOKEN_NVIDIA e GITHUB_TOKEN.');
  }
  process.exit(0);
}

require('dotenv').config({ path: path.join(root, '.env') });

console.log('\n[3] Sintaxe');
const files = listJs(root);
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  const rel = path.relative(root, file);
  r.status === 0 ? ok(rel) : fail(`${rel}\n${r.stderr}`);
}

console.log('\n[4] Módulos e exportações');
try {
  const exp = require(path.join(root, 'Exportacoes.js'));
  for (const [grupo, mod] of Object.entries(exp)) {
    const fns = Object.entries(mod).filter(([, v]) => typeof v === 'function').map(([k]) => k);
    fns.length ? ok(`${grupo}: ${fns.join(', ')}`) : fail(`${grupo} não exporta funções`);
  }
} catch (e) {
  fail(`Exportacoes.js: ${e.message}`);
}

for (const router of fs.readdirSync(path.join(root, 'Routers'))) {
  try {
    const r = require(path.join(root, 'Routers', router));
    r.stack && r.stack.length ? ok(`Routers/${router} (${r.stack.length} camadas)`) : fail(`Routers/${router} vazio`);
  } catch (e) {
    fail(`Routers/${router}: ${e.message}`);
  }
}

console.log('\n[5] Referências proibidas');
const proibidos = /cognima|cognigma|cog\.api\.br|catbox|apisnodz|nodz api|devcrician|nazuninha/i;
for (const file of files) {
  if (file === __filename) continue;
  const rel = path.relative(root, file);
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (proibidos.test(line)) fail(`${rel}:${i + 1} ${line.trim().substring(0, 100)}`);
  });
}
if (!errors) ok('nenhuma referência a Cognigma, Catbox ou Nodz no código');

console.log('\n[6] Variáveis de ambiente');
process.env.TOKEN_NVIDIA ? ok('TOKEN_NVIDIA definido') : warn('TOKEN_NVIDIA vazio: as rotas /api/ias/* vão retornar erro');
process.env.GITHUB_TOKEN ? ok('GITHUB_TOKEN definido') : warn('GITHUB_TOKEN vazio: as rotas /api/canvas/* vão retornar erro');

console.log(`\nResultado: ${errors} erro(s), ${warnings} aviso(s)\n`);
process.exit(errors ? 1 : 0);
