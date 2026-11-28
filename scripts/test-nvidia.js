const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Nvidia, Copilot } = require('../Scrapers/Ias.js');

const router = fs.readFileSync(path.join(__dirname, '..', 'Routers', 'Ias.js'), 'utf8');
const bloco = router.match(/const modelos = \{([\s\S]*?)\};/)[1];
const modelos = [...bloco.matchAll(/'([^']+)':\s*'([^']+)'/g)].map(m => ({ rota: m[1], modelo: m[2] }));

(async () => {
  let falhas = 0;

  const testes = [
    { nome: 'copilot', fn: () => Copilot('Responda apenas: ok') },
    ...modelos.map(m => ({ nome: `${m.rota} (${m.modelo})`, fn: () => Nvidia(m.modelo, 'Responda apenas: ok') }))
  ];

  for (const t of testes) {
    try {
      const r = await t.fn();
      console.log(`OK     ${t.nome}: ${String(r.response).substring(0, 60).replace(/\s+/g, ' ')}`);
    } catch (e) {
      falhas++;
      console.log(`FALHOU ${t.nome}: ${e.message}`);
    }
  }

  console.log(`\n${testes.length - falhas}/${testes.length} modelos responderam`);
  process.exit(falhas ? 1 : 0);
})();
