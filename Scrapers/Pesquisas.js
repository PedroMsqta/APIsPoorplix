const yts = require("yt-search");
const cheerio = require('cheerio');
const { Request, RequestRaw, DEFAULT_UA } = require('../Utils/ApiClient.js');

const removerAcentos = (s) => typeof s === 'string' ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : '';

const USER_AGENT = DEFAULT_UA;
const MOBILE_USER_AGENT = 'Mozilla/5.0 (Linux; Android 10; SM-G975F Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0.4324.152 Mobile Safari/537.36';
const CRIADOR = 'Dev Pedro ☕︎';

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

function safeRequest(url, options = {}, timeout = TIMEOUT_MS) {
  return Request(url, { ...options, timeout, signal: AbortSignal.timeout(timeout) });
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function YouTube(query) {
  if (!query || typeof query !== 'string') return [];

  const results = await yts(removerAcentos(query));
  const videos = results.videos
    .slice(0, 10)
    .map(video => ({
      titulo: video.title,
      id: video.videoId,
      autor: video.author?.name || 'Desconhecido',
      url: video.url,
      tempo: video.timestamp,
      views: video.views,
      imagem: video.thumbnail
    }));

  if (videos.length === 0) return [];
  return [pick(videos)];
}

async function Pinterest(query) {
  if (!query || typeof query !== 'string') return { status: false, msg: 'Query inválida' };

  const termo = removerAcentos(query);
  let imagens = [];

  try {
    const sourceUrl = `/search/pins/?q=${encodeURIComponent(termo)}`;
    const api = await safeRequest('https://br.pinterest.com/resource/BaseSearchResource/get/', {
      params: {
        source_url: sourceUrl,
        data: JSON.stringify({ options: { query: termo, scope: 'pins', page_size: 25 }, context: {} })
      },
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json, text/javascript, */*, q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
        Referer: `https://br.pinterest.com${sourceUrl}`
      }
    });

    imagens = (api?.resource_response?.data?.results || [])
      .map(pin => pin?.images?.orig?.url || pin?.images?.['736x']?.url)
      .filter(Boolean);
  } catch (e) {
    console.error('[Pinterest] API interna falhou:', e.message);
  }

  if (imagens.length === 0) {
    const data = await safeRequest(`https://br.pinterest.com/search/pins/?q=${encodeURIComponent(termo)}`, {
      headers: { 'User-Agent': MOBILE_USER_AGENT }
    });

    const $ = cheerio.load(data);
    $('img').each((_, el) => {
      const src = $(el).attr('src');
      if (src && src.startsWith('http') && src.includes('pinimg.com')) {
        imagens.push(src.replace(/\/(?:\d+x\d*|\d+x)\//, '/736x/'));
      }
    });
  }

  if (imagens.length === 0) return { status: false, msg: 'Nenhuma imagem encontrada.' };

  return {
    criador: CRIADOR,
    type: 'image',
    mime: 'image/jpeg',
    imagem: pick(imagens)
  };
}

async function AudioMeme(query) {
  if (!query || typeof query !== 'string') return null;

  const base = 'https://www.myinstants.com';
  const html = await safeRequest(`${base}/pt/search/`, {
    params: { name: removerAcentos(query) },
    headers: { 'User-Agent': USER_AGENT }
  });

  const $ = cheerio.load(html);
  const resultado = [];

  $('.instant').each((_, el) => {
    const onclick = $(el).find('button').first().attr('onclick') || '';
    const caminho = onclick.match(/play\('([^']+)'/)?.[1];
    const titulo = $(el).find('.instant-link').first().text().trim();
    if (caminho) {
      resultado.push({ filename: `${titulo || 'audio'}.mp3`, audio: new URL(caminho, base).href });
    }
  });

  if (!resultado.length) return null;
  return pick(resultado);
}

async function Dicionario(query) {
  if (!query || typeof query !== 'string') return null;
  
  const cacheKey = `dicio_${removerAcentos(query)}`;
  
  try {
    return await cachedRequest(cacheKey, async () => {
      const url = `https://www.dicio.com.br/${encodeURIComponent(removerAcentos(query))}/`;
      const data = await safeRequest(url, {
        headers: { 'User-Agent': USER_AGENT }
      });
      
      const $ = cheerio.load(data);
      
      const palavra = $('h1').first().text().trim().trim();
      if (!palavra) return null;
      
      const resultado = {
        palavra,
        url,
        significado: '',
        significados: [],
        classe: '',
        separacao: '',
        plural: '',
        etimologia: '',
        sinonimos: [],
        antonimos: [],
        frases: [],
        exemplos: [],
        rimas: [],
        anagramas: [],
        imagem: '',
        outrasimagens: [],
        informacoes: {}
      };
      
      resultado.significado = $('.significado.textonovo').text().trim();
      
      $('.significado.textonovo > span:not(.etim)').each((_, el) => {
        const texto = $(el).text().trim();
        if (texto) resultado.significados.push(texto);
      });
      
      $('.adicional:not(.sinonimos)').each((_, el) => {
        const texto = $(el).text().trim();
        if (texto.includes('Classe gramatical:')) {
          resultado.classe = texto.match(/Classe gramatical:\s*(.+?)(?:\n|$)/)?.[1] || '';
          resultado.separacao = texto.match(/Separação silábica:\s*(.+?)(?:\n|$)/)?.[1] || '';
          resultado.plural = texto.match(/Plural:\s*(.+?)(?:\n|$)/)?.[1] || '';
        }
      });
      
      resultado.etimologia = $('.etim').text().trim();
      
      $('.adicional.sinonimos a').each((_, el) => {
        resultado.sinonimos.push($(el).text().trim());
      });
      
      $('.wrap-section').each((_, section) => {
        const titulo = $(section).find('h3').text().trim();
        if (titulo.includes('Antônimos')) {
          $(section).find('a').each((__, el) => {
            resultado.antonimos.push($(el).text().trim());
          });
        }
      });
      
      $('.frases .frase').each((_, el) => {
        const frase = $(el).find('span').text().trim();
        const autor = $(el).find('em').last().text().trim();
        if (frase) {
          resultado.frases.push({
            texto: frase.split('\n')[0],
            autor: autor || 'Desconhecido'
          });
        }
      });
      
      $('.wrap-section').each((_, section) => {
        const titulo = $(section).find('h3').text().trim();
        if (titulo.includes('Exemplos')) {
          $(section).find('.frase').each((__, el) => {
            const exemplo = $(el).text().trim();
            const fonte = $(el).find('em').text().trim();
            if (exemplo) {
              resultado.exemplos.push({
                texto: exemplo.replace(fonte, '').trim(),
                fonte: fonte || 'Desconhecido'
              });
            }
          });
        }
      });
      
      $('.wrap-section').each((_, section) => {
        const titulo = $(section).find('h3').text().trim();
        if (titulo.includes('Rimas')) {
          $(section).find('a').each((__, el) => {
            resultado.rimas.push($(el).text().trim());
          });
        }
      });
      
      $('.wrap-section').each((_, section) => {
        const titulo = $(section).find('h3').text().trim();
        if (titulo.includes('Anagramas')) {
          $(section).find('li').each((__, el) => {
            resultado.anagramas.push($(el).text().trim());
          });
        }
      });
      
      resultado.imagem = $('.imagem-palavra').attr('src') || '';
      
      return resultado;
    });
  } catch (e) {
    console.error('[Dicionario]', e.message);
    if (e.status === 404) return null;
    throw e;
  }
}

async function PlayStore(query) {
  if (!query || typeof query !== 'string') return [];

  const data = await safeRequest('https://play.google.com/store/search', {
    params: { q: removerAcentos(query), c: 'apps', hl: 'pt_BR', gl: 'BR' },
    headers: { 'User-Agent': USER_AGENT }
  });

  const $ = cheerio.load(data);
  const vistos = new Set();
  const resultado = [];

  $('a[href^="/store/apps/details?id="]').each((_, a) => {
    const href = $(a).attr('href');
    const id = href.match(/id=([^&]+)/)?.[1];
    if (!id || vistos.has(id)) return;

    const card = $(a).closest('[data-item-id], .VfPpkd-aGsRMb, div').parent().length ? $(a).parent().parent() : $(a);
    const nome = ($(a).attr('title') || $(a).find('[title]').first().attr('title') || $(a).text()).trim()
      || card.find('.DdYX5').first().text().trim();
    if (!nome) return;

    vistos.add(id);
    resultado.push({
      nome,
      imagem: (card.find('img').first().attr('src') || card.find('img').first().attr('data-src') || '').trim() || null,
      desenvolvedor: card.find('.wMUdtb').first().text().trim(),
      estrelas: card.find('.w2kbF').first().text().trim(),
      link: 'https://play.google.com' + href
    });
  });

  return resultado;
}

async function Horoscopo(query) {
  if (!query || typeof query !== 'string') return null;

  const signosValidos = ['aries', 'touro', 'gemeos', 'cancer', 'leao', 'virgem', 'libra', 'escorpiao', 'sagitario', 'capricornio', 'aquario', 'peixes'];
  const signoLower = removerAcentos(query).toLowerCase();

  if (!signosValidos.includes(signoLower)) return null;

  const dia = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  return cachedRequest(`horoscopo_${signoLower}_${dia}`, async () => {
    const url = `https://www.horoscopovirtual.com.br/horoscopo/${signoLower}`;
    const data = await safeRequest(url, { headers: { 'User-Agent': USER_AGENT } });
    const $ = cheerio.load(data);

    let previsao = $('.text-wrapper[data-type="diario"]').text().trim();
    if (!previsao) {
      previsao = $('.text-wrapper').first().find('p').first().text().trim();
    }
    previsao = previsao.replace(/\s+/g, ' ').trim();

    return {
      signo: query,
      dia,
      previsao: previsao || 'Previsão não disponível',
      imagem: $('meta[property="og:image"]').attr('content') || null,
      url
    };
  }, 3600000);
}

async function TikTok(query) {
  if (!query || typeof query !== 'string') return null;

  const termo = removerAcentos(query);
  const pagina = await RequestRaw(`https://www.tiktok.com/search/video?q=${encodeURIComponent(termo)}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    timeout: TIMEOUT_MS,
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });

  const match = String(pagina.data).match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">(.*?)<\/script>/s);
  if (!match) throw new Error('O TikTok não retornou resultados de busca (possível bloqueio)');

  const scope = JSON.parse(match[1])?.__DEFAULT_SCOPE__ || {};
  const lista = [];
  const coletar = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 10) return;
    if (obj.video?.playAddr && obj.desc !== undefined) lista.push(obj);
    Object.values(obj).forEach(v => coletar(v, depth + 1));
  };
  coletar(scope);

  if (!lista.length) throw new Error('O TikTok não retornou vídeos para esta busca (a busca exige sessão/assinatura)');

  const video = pick(lista);

  return {
    criador: CRIADOR,
    titulo: video.desc || 'Sem título',
    video: video.video.playAddr,
    type: 'video',
    mime: 'video/mp4',
    audio: video.music?.playUrl || null
  };
}

async function Bing(query) {
  if (!query || typeof query !== 'string') return [];

  const data = await safeRequest('https://www.bing.com/images/search', {
    params: { q: removerAcentos(query), form: 'HDRSC2', first: 1 },
    headers: { 'User-Agent': USER_AGENT }
  });

  const $ = cheerio.load(data);
  const results = [];

  $('a.iusc').each((_, el) => {
    const meta = $(el).attr('m');
    if (meta) {
      try {
        const obj = JSON.parse(meta);
        if (obj && obj.murl) results.push(obj.murl);
      } catch {}
    }
  });

  return results.slice(0, 20);
}

module.exports = { YouTube, Pinterest, AudioMeme, Dicionario, PlayStore, Horoscopo, TikTok, Bing };
