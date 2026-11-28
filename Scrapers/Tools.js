const { Request } = require('../Utils/ApiClient.js');
const cheerio = require('cheerio');

const TIMEOUT_MS = 15000;
const CACHE_TTL = 300000;
const cache = new Map();

async function cachedRequest(key, fn, ttl = CACHE_TTL) {
  if (cache.has(key)) {
    const { data, expiry } = cache.get(key);
    if (Date.now() < expiry) return data;
    cache.delete(key);
  }

  const result = await fn();
  cache.set(key, { data: result, expiry: Date.now() + ttl });
  return result;
}

async function safeRequest(url, options = {}, timeout = TIMEOUT_MS) {
  return Request(url, { ...options, timeout, signal: AbortSignal.timeout(timeout) });
}

const MORSE = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---',
  k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-',
  u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...',
  ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.', '$': '...-..-', '@': '.--.-.', "'": '.----.'
};

async function Lyrics(query) {
  if (!query || typeof query !== 'string') return [];

  const api = await safeRequest('https://lrclib.net/api/search', {
    params: { q: query },
    headers: { 'User-Agent': 'Poorplix-API (https://github.com/PedroMsqta)' }
  });

  if (!Array.isArray(api) || !api.length) return [];

  return api.map(item => ({
    id: item.id,
    nome: item.name,
    faixa: item.trackName,
    artista: item.artistName,
    tempo: item.duration,
    instrumental: item.instrumental,
    letra: item.plainLyrics
  }));
}

async function Codificar(query) {
  if (!query || typeof query !== 'string') return null;

  return Array.from(Buffer.from(query.substring(0, 500), 'utf8'))
    .map(byte => byte.toString(2).padStart(8, '0'))
    .join(' ');
}

async function Decodificar(query) {
  if (!query || typeof query !== 'string') return null;

  const bytes = query.substring(0, 2000).replace(/[^01]/g, '').match(/.{1,8}/g);
  if (!bytes || bytes.some(b => b.length !== 8)) {
    throw new Error('Binário inválido: use grupos de 8 bits (0 e 1)');
  }

  return Buffer.from(bytes.map(b => parseInt(b, 2))).toString('utf8');
}

async function Morse(query) {
  if (!query || typeof query !== 'string') return null;

  return query
    .substring(0, 200)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(palavra => Array.from(palavra).map(char => MORSE[char]).filter(Boolean).join(' '))
    .filter(Boolean)
    .join(' / ');
}

async function GerarNick(query) {
  if (!query || typeof query !== 'string') return [];

  const data = await safeRequest('https://qaz.wtf/u/convert.cgi', {
    params: { text: query.substring(0, 50) }
  });

  const $ = cheerio.load(data);
  const resultado = [];

  $('table > tbody > tr').each((_, element) => {
    const fonte = $(element).find('td:nth-child(1) > span').text();
    const nome = $(element).find('td:nth-child(2)').text().trim();
    if (fonte && nome) {
      resultado.push({ fonte, nome });
    }
  });

  return resultado;
}

async function Pensador(query) {
  if (!query || typeof query !== 'string') return [];

  return cachedRequest(`pensador_${query.toLowerCase()}`, async () => {
    const data = await safeRequest('https://www.pensador.com/busca.php', { params: { q: query } });

    const $ = cheerio.load(data);
    const imagem = $('meta[property="og:image"]').attr('content') || null;
    const dados = [];

    $('p.frase').each((_, element) => {
      const frase = $(element).text().trim();
      if (frase && frase.length > 5) {
        dados.push({ imagem, frase });
      }
    });

    return dados.slice(0, 20);
  }, 1800000);
}

async function Historias() {
  const base = 'https://historiaparadormir.org/';
  const data = await safeRequest(base);
  const $ = cheerio.load(data);
  const historiasURLs = [];

  $('.posts-items .post-item').each((_, element) => {
    const href = $(element).find('.post-title a').attr('href');
    if (href) {
      historiasURLs.push(new URL(href, base).href);
    }
  });

  if (historiasURLs.length === 0) return [];

  const shuffled = [...historiasURLs];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const resultado = [];

  for (const url of shuffled.slice(0, 3)) {
    try {
      const pageData = await safeRequest(url);
      const $page = cheerio.load(pageData);

      const titulo = $page('.entry-header .post-title').text().trim() || 'Sem título';

      const imagemSrc = $page('.single-featured-image img').attr('data-src') || $page('.single-featured-image img').attr('src');
      const imagem = imagemSrc ? new URL(imagemSrc, base).href : 'Sem imagem';

      const historia = $page('.entry-content p')
        .map((_, el) => $page(el).text().trim())
        .get()
        .filter(text => text.length > 10)
        .join('\n\n');

      if (historia) {
        resultado.push({ titulo, imagem, url, historia });
      }
    } catch (err) {
      console.error('[Historias] Erro na URL:', url, err.message);
    }
  }

  return resultado;
}

module.exports = { Lyrics, GerarNick, Historias, Codificar, Decodificar, Morse, Pensador };
