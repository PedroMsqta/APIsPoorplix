const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const axios = require('axios');
const Link = require('../Utils/GitHubUpload.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const url = await Link(PNG);
  if (!url) {
    console.log('FALHOU: o upload retornou null (veja o erro acima)');
    process.exit(1);
  }
  console.log('Upload enviado:', url);

  for (let i = 0; i < 5; i++) {
    try {
      const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
      if (Buffer.compare(Buffer.from(res.data), PNG) === 0) {
        console.log('OK: a URL pública (raw.githubusercontent.com) devolveu o mesmo arquivo');
        process.exit(0);
      }
      console.log('FALHOU: a URL devolveu conteúdo diferente');
      process.exit(1);
    } catch (e) {
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  console.log('FALHOU: o arquivo foi enviado, mas a URL pública não respondeu a tempo');
  process.exit(1);
})();
