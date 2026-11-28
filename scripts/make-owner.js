const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Auth = require('../Services/Auth.js');

const username = process.argv[2];
const role = process.argv[3] || 'owner';

if (!username || !['owner', 'admin', 'user'].includes(role)) {
  console.log('Uso: npm run make-owner -- <usuario> [owner|admin|user]');
  process.exit(1);
}

console.log(Auth.setRole(username, role) ? `${username} agora é ${role}` : `Usuário "${username}" não encontrado. Crie a conta no site primeiro.`);
