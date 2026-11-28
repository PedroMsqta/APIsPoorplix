const { Request, RequestRaw, DEFAULT_UA } = require('../Utils/ApiClient.js');
const axios = require('axios');
const cheerio = require('cheerio');

const cache = new Map();
const TIMEOUT_MS = 20000;
const CACHE_TTL = 300000;

function requestWithTimeout(url, options = {}, timeout = TIMEOUT_MS) {
  return Request(url, { ...options, timeout, signal: AbortSignal.timeout(timeout) });
}

function rawWithTimeout(url, options = {}, timeout = TIMEOUT_MS) {
  return RequestRaw(url, { ...options, timeout, signal: AbortSignal.timeout(timeout) });
}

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

function validateUrl(url, patterns) {
  if (!url || typeof url !== 'string') return false;
  return patterns.some(pattern => pattern.test(url));
}

function decodeEscapes(text) {
  if (!text) return text;
  try {
    return JSON.parse(`"${text}"`);
  } catch {
    return text.replace(/\\u0025/g, '%').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
  }
}

function cookiesFrom(response) {
  const set = response.headers['set-cookie'];
  return Array.isArray(set) ? set.map(c => c.split(';')[0]).join('; ') : '';
}

function formatDuration(seconds) {
  const s = parseInt(seconds, 10) || 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

const YT_PATTERNS = [
  /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/.+$/
];

function youtubeId(link) {
  const match = link.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

const YT_CLIENTS = [
  {
    id: 28,
    ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L', androidSdkVersion: 32 }
  },
  {
    id: 5,
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    client: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }
  }
];

async function youtubePlayer(videoId) {
  let ultimoErro = 'Não foi possível obter os dados do YouTube';

  for (const c of YT_CLIENTS) {
    try {
      const data = await requestWithTimeout('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        data: {
          context: { client: { ...c.client, hl: 'pt', gl: 'BR' } },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true
        },
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': c.ua,
          'X-YouTube-Client-Name': String(c.id),
          'X-YouTube-Client-Version': c.client.clientVersion
        }
      });

      const status = data?.playabilityStatus;
      if (status?.status !== 'OK') {
        ultimoErro = status?.reason || status?.status || ultimoErro;
        continue;
      }

      const formats = [...(data.streamingData?.formats || []), ...(data.streamingData?.adaptiveFormats || [])].filter(f => f.url);
      if (formats.length) return { details: data.videoDetails || {}, formats };
      ultimoErro = 'O YouTube não liberou links diretos para este vídeo';
    } catch (e) {
      ultimoErro = e.message;
    }
  }

  throw new Error(ultimoErro);
}

function safeFilename(title, ext) {
  return `${(title || 'youtube').replace(/[\\/:*?"<>|]/g, '').trim().substring(0, 100)}.${ext}`;
}

async function YtVideo(link) {
  if (!validateUrl(link, YT_PATTERNS)) {
    return { tipo: 'error', erro: 'URL do YouTube inválida' };
  }

  const id = youtubeId(link);
  if (!id) return { tipo: 'error', erro: 'Não foi possível identificar o ID do vídeo' };

  try {
    const { details, formats } = await youtubePlayer(id);
    const muxed = formats
      .filter(f => f.mimeType?.startsWith('video/mp4') && f.audioQuality)
      .sort((a, b) => (b.height || 0) - (a.height || 0));

    if (!muxed.length) throw new Error('Nenhum formato de vídeo com áudio disponível');

    return {
      tipo: 'vídeo',
      titulo: details.title || 'Sem título',
      descricao: details.shortDescription || 'Sem descrição',
      tempo: formatDuration(details.lengthSeconds),
      url: muxed[0].url,
      filename: safeFilename(details.title, 'mp4'),
      qualidade: muxed[0].qualityLabel || `${muxed[0].height}p`
    };
  } catch (error) {
    return { tipo: 'error', erro: error.message };
  }
}

async function YtAudio(link) {
  if (!validateUrl(link, YT_PATTERNS)) {
    return { tipo: 'error', erro: 'URL do YouTube inválida' };
  }

  const id = youtubeId(link);
  if (!id) return { tipo: 'error', erro: 'Não foi possível identificar o ID do vídeo' };

  try {
    const { details, formats } = await youtubePlayer(id);
    const audios = formats
      .filter(f => f.mimeType?.startsWith('audio/mp4'))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    if (!audios.length) throw new Error('Nenhum formato de áudio disponível');

    return {
      tipo: 'audio',
      titulo: details.title || 'Sem título',
      descricao: details.shortDescription || 'Sem descrição',
      tempo: formatDuration(details.lengthSeconds),
      url: audios[0].url,
      filename: safeFilename(details.title, 'm4a'),
      qualidade: `${Math.round((audios[0].averageBitrate || audios[0].bitrate || 0) / 1000)} kbps`
    };
  } catch (error) {
    return { tipo: 'error', erro: error.message };
  }
}

async function InstaDl(url) {
  const match = String(url || '').match(/instagram\.com\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  if (!match) return { error: 'URL do Instagram inválida' };

  try {
    const html = await requestWithTimeout(`https://www.instagram.com/${match[1] === 'reels' ? 'reel' : match[1]}/${match[2]}/embed/captioned/`, {
      headers: { 'User-Agent': DEFAULT_UA, Accept: 'text/html' }
    });

    const text = String(html);
    let video = null;
    let imagem = null;

    const context = text.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
    if (context) {
      try {
        const media = JSON.parse(JSON.parse(`"${context[1]}"`))?.gql_data?.shortcode_media;
        video = media?.video_url || null;
        imagem = media?.display_url || null;
      } catch {}
    }

    if (!video) {
      const v = text.match(/"video_url":"([^"]+)"/);
      video = v ? decodeEscapes(v[1]) : null;
    }

    if (!imagem) {
      const $ = cheerio.load(text);
      imagem = $('img.EmbeddedMediaImage').attr('src') || null;
      if (imagem) imagem = imagem.replace(/&amp;/g, '&');
    }

    if (!video && !imagem) {
      return { error: 'Não foi possível obter dados do Instagram (post privado ou bloqueado)' };
    }

    return { imagem, video };
  } catch (e) {
    console.error('[InstaDl]', e.message);
    return { error: `Falha ao baixar do Instagram: ${e.message}` };
  }
}

async function pinterestDl(url) {
  return cachedRequest(`pinterest_${url}`, async () => {
    let response;
    try {
      response = await requestWithTimeout(url, { headers: { 'User-Agent': DEFAULT_UA } });
    } catch (e) {
      console.error('[Pinterest]', e.message);
      return { msg: `Erro ao processar URL do Pinterest: ${e.message}` };
    }

    const $ = cheerio.load(response);
    const tag = $('script[data-test-id="video-snippet"]');

    if (tag.length > 0) {
      const result = JSON.parse(tag.text());
      if (!result?.name || !result?.thumbnailUrl) {
        return { msg: 'Dados não encontrados, tente outro URL.' };
      }

      return {
        titulo: result.name,
        imagem: result.thumbnailUrl,
        publicado: result.uploadDate ? new Intl.DateTimeFormat('pt-BR', {
          year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
        }).format(new Date(result.uploadDate)) : null,
        source: result['@id'],
        autor: {
          nome: result.creator?.alternateName || 'Desconhecido',
          usuario: '@' + (result.creator?.name || 'Desconhecido'),
          url: result.creator?.url || ''
        },
        keyword: result.keywords ? result.keywords.split(', ').map(k => k.trim()) : [],
        download: result.contentUrl || ''
      };
    }

    const jsonText = $("script[data-relay-response='true']").eq(0).text();
    if (!jsonText) {
      return { msg: 'Não foi possível extrair os dados do Pinterest.' };
    }

    const result = JSON.parse(jsonText).response?.data?.['v3GetPinQuery']?.data;
    if (!result) {
      return { msg: 'Erro ao obter dados do pin.' };
    }

    return {
      titulo: result.title || 'Sem título',
      publicado: result.createdAt || result.createAt ? new Intl.DateTimeFormat('en-US', {
        year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
      }).format(new Date(result.createdAt || result.createAt)) : null,
      source: result.link || url,
      autor: {
        nome: result.pinner?.username || 'Desconhecido',
        username: '@' + (result.pinner?.username || 'Desconhecido')
      },
      keyword: result.pinJoin?.visualAnnotation || [],
      download: result.imageLargeUrl || ''
    };
  });
}

async function TikTok(url) {
  if (!/tiktok\.com\//.test(String(url || ''))) return { error: 'URL do TikTok inválida' };

  return cachedRequest(`tiktok_${url}`, async () => {
    try {
      const response = await rawWithTimeout(url, {
        headers: { 'User-Agent': DEFAULT_UA, Accept: 'text/html,application/xhtml+xml' }
      });

      const match = String(response.data).match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">(.*?)<\/script>/s);
      if (!match) return { error: 'O TikTok não retornou os dados do vídeo (possível bloqueio)' };

      const detail = JSON.parse(match[1])?.__DEFAULT_SCOPE__?.['webapp.video-detail'];
      const item = detail?.itemInfo?.itemStruct;
      if (!item) return { error: detail?.statusMsg || 'Não foi possível obter dados do TikTok' };

      const v = item.video || {};
      const m = item.music || {};
      const s = item.stats || {};
      const a = item.author || {};

      return {
        regiao: item.locationCreated || null,
        titulo: item.desc,
        capa: v.cover,
        capa_dinamica_ia: v.dynamicCover,
        capa_original: v.originCover,
        duracao: v.duration,
        video_url: v.playAddr || v.downloadAddr,
        video_url_wm: v.downloadAddr,
        tamanho: v.size || null,
        tamanho_wm: null,
        musica_url: m.playUrl,
        informacoes_musica: {
          id: m.id,
          titulo: m.title,
          url: m.playUrl,
          capa: m.coverLarge || m.coverMedium,
          autor: m.authorName,
          original: m.original,
          duracao: m.duration,
          album: m.album
        },
        visualizacoes: s.playCount,
        curtidas: s.diggCount,
        comentarios: s.commentCount,
        compartilhamentos: s.shareCount,
        downloads: null,
        favoritos: s.collectCount,
        data_criacao: item.createTime,
        ancoras: item.anchors,
        extras_ancoras: null,
        eh_anuncio: item.isAd,
        informacoes_comerciais: item.commerceInfo,
        informacoes_video_comercial: null,
        configuracoes_comentarios: item.itemCommentStatus,
        usuarios_mencionados: item.textExtra?.filter(t => t.userUniqueId).map(t => t.userUniqueId) || [],
        autor: {
          id: a.id,
          id_unico: a.uniqueId,
          apelido: a.nickname,
          avatar: a.avatarLarger
        }
      };
    } catch (e) {
      console.error('[TikTok]', e.message);
      return { error: `Falha ao processar URL do TikTok: ${e.message}` };
    }
  });
}

async function FaceBook(url) {
  if (!/(facebook\.com|fb\.watch)\//.test(String(url || ''))) return { error: 'URL do Facebook inválida' };

  try {
    const html = String(await requestWithTimeout(url, {
      headers: { 'User-Agent': DEFAULT_UA, Accept: 'text/html,application/xhtml+xml', 'Sec-Fetch-Mode': 'navigate' }
    }));

    const find = (keys) => {
      for (const key of keys) {
        const m = html.match(new RegExp(`"${key}":"([^"]+)"`));
        if (m) return decodeEscapes(m[1]);
      }
      return null;
    };

    const video = find(['browser_native_hd_url', 'playable_url_quality_hd', 'browser_native_sd_url', 'playable_url', 'hd_src', 'sd_src']);
    const $ = cheerio.load(html);
    const imagem = $('meta[property="og:image"]').attr('content') || find(['preferred_thumbnail', 'thumbnailImage']) || null;

    if (!video) return { error: 'Não foi possível obter o vídeo do Facebook (conteúdo privado ou bloqueado)' };

    return { imagem, video };
  } catch (e) {
    console.error('[Facebook]', e.message);
    return { error: `Falha ao baixar do Facebook: ${e.message}` };
  }
}

async function Kwai(url) {
  try {
    const response = await requestWithTimeout(url, { headers: { 'User-Agent': DEFAULT_UA } });

    const $ = cheerio.load(response);
    const scriptTag = $('script#VideoObject');

    if (!scriptTag.length) {
      return { error: 'Não foi possível extrair dados do Kwai' };
    }

    const videoData = JSON.parse(scriptTag.html());

    return {
      titulo: videoData.name,
      descricao: videoData.description || 'Sem descrição',
      thumbnail: videoData.thumbnailUrl?.[0],
      publicado: videoData.uploadDate,
      video: videoData.contentUrl,
      duracao: videoData.duration,
      criador: {
        nome: videoData.creator?.mainEntity?.name,
        usuario: videoData.creator?.mainEntity?.alternateName,
        perfil: videoData.creator?.mainEntity?.url
      }
    };
  } catch (e) {
    console.error('[Kwai]', e.message);
    return { error: `Falha ao processar URL do Kwai: ${e.message}` };
  }
}

async function twitterDl(url) {
  const match = String(url || '').match(/(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/);
  if (!match) return { error: 'URL do Twitter inválida' };

  try {
    const id = match[1];
    const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');

    const tweet = await requestWithTimeout('https://cdn.syndication.twimg.com/tweet-result', {
      params: { id, lang: 'pt', token },
      headers: { 'User-Agent': DEFAULT_UA }
    });

    const media = tweet?.mediaDetails?.find(m => m.video_info) || tweet?.mediaDetails?.[0];
    if (!media) return { error: 'Este post não possui mídia' };

    let video = null;
    if (media.video_info) {
      const mp4 = media.video_info.variants
        .filter(v => v.content_type === 'video/mp4')
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      video = mp4[0]?.url || null;
    }

    return {
      imagem: media.media_url_https,
      video: video || media.media_url_https,
      titulo: tweet.user?.name || null,
      descricao: tweet.text || null
    };
  } catch (e) {
    console.error('[Twitter]', e.message);
    return { error: `Falha ao baixar do Twitter: ${e.message}` };
  }
}

async function Gdrive(url) {
  const match = String(url || '').match(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/);
  if (!match) return { error: 'URL do Google Drive inválida' };

  try {
    const id = match[1];
    const base = `https://drive.usercontent.google.com/download?id=${id}&export=download`;

    const response = await axios.get(`${base}&confirm=t`, {
      responseType: 'stream',
      timeout: TIMEOUT_MS,
      headers: { 'User-Agent': DEFAULT_UA },
      validateStatus: () => true
    });

    const type = String(response.headers['content-type'] || '');

    if (response.status === 200 && !type.includes('text/html')) {
      response.data.destroy();
      const disposition = String(response.headers['content-disposition'] || '');
      const name = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || disposition.match(/filename="?([^";]+)"?/i)?.[1] || null;

      return {
        arquivo: `${base}&confirm=t`,
        filename: name ? decodeURIComponent(name) : null,
        tamanho: response.headers['content-length'] ? Number(response.headers['content-length']) : null,
        tipo: type.split(';')[0]
      };
    }

    let body = '';
    for await (const chunk of response.data) {
      body += chunk.toString();
      if (body.length > 200000) break;
    }
    response.data.destroy();

    const $ = cheerio.load(body);
    const mensagem = $('p.uc-warning-caption, .uc-error-subcaption, title').first().text().trim();
    return { error: `Arquivo indisponível para download direto${mensagem ? `: ${mensagem}` : ''}` };
  } catch (e) {
    console.error('[Gdrive]', e.message);
    return { error: `Falha ao processar Google Drive: ${e.message}` };
  }
}

function findKey(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 12) return null;
  for (const key of keys) {
    if (typeof obj[key] === 'string' && obj[key].startsWith('http')) return obj[key];
  }
  for (const value of Object.values(obj)) {
    const found = findKey(value, keys, depth + 1);
    if (found) return found;
  }
  return null;
}

async function CapCut(url) {
  if (!/capcut\.com\//.test(String(url || ''))) return { error: 'URL do CapCut inválida' };

  try {
    const html = String(await requestWithTimeout(url, { headers: { 'User-Agent': DEFAULT_UA, Accept: 'text/html' } }));
    const $ = cheerio.load(html);

    let media = $('meta[property="og:video"]').attr('content') || $('video').attr('src') || null;
    const next = $('script#__NEXT_DATA__').html();

    if (!media && next) {
      try {
        media = findKey(JSON.parse(next), ['videoUrl', 'video_url', 'playUrl', 'play_url', 'originVideoUrl']);
      } catch {}
    }

    if (!media) {
      const m = html.match(/"(?:videoUrl|video_url|playUrl)":"([^"]+)"/);
      media = m ? decodeEscapes(m[1]) : null;
    }

    if (!media) return { error: 'Não foi possível obter o vídeo do CapCut' };

    return {
      titulo: $('meta[property="og:title"]').attr('content') || $('title').text().trim() || null,
      imagem: $('meta[property="og:image"]').attr('content') || null,
      url: media,
      qualidade: 'original'
    };
  } catch (e) {
    console.error('[CapCut]', e.message);
    return { error: `Falha ao baixar do CapCut: ${e.message}` };
  }
}

async function Fdroid(url) {
  const match = String(url || '').match(/f-droid\.org\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?packages\/([A-Za-z0-9._]+)/);
  if (!match) return { error: 'URL do F-Droid inválida' };

  try {
    const html = await requestWithTimeout(`https://f-droid.org/en/packages/${match[1]}/`, { headers: { 'User-Agent': DEFAULT_UA } });
    const $ = cheerio.load(html);

    const nome = $('.package-name').first().text().trim() || $('h3.package-name').first().text().trim();
    if (!nome) return { error: 'Pacote não encontrado no F-Droid' };

    const links = [];
    $('.package-links a, .package-link a').each((_, el) => {
      const href = $(el).attr('href');
      if (href) links.push({ titulo: $(el).text().trim(), link: new URL(href, 'https://f-droid.org').href });
    });

    const versoes = [];
    $('li.package-version').each((_, el) => {
      const header = $(el).find('.package-version-header').text().replace(/\s+/g, ' ').trim();
      const download = $(el).find('.package-version-download a[href$=".apk"]').first();
      const requisitos = $(el).find('.package-version-requirement').text().replace(/\s+/g, ' ').trim();
      const tamanho = $(el).find('.package-version-download').text().match(/[\d.,]+\s?[KMG]iB/)?.[0] || null;

      versoes.push({
        versao: header.match(/Version\s+([^\s]+)/i)?.[1] || null,
        adicionada: header.match(/Added on\s+(.+?)(?:\s{2,}|$)/i)?.[1]?.trim() || header.match(/Added on\s+([A-Za-z]+\s+\d+,\s+\d{4})/i)?.[1] || null,
        requerimentos: requisitos || null,
        link: download.attr('href') ? new URL(download.attr('href'), 'https://f-droid.org').href : null,
        tamanho
      });
    });

    return {
      nome,
      resumo: $('.package-summary').first().text().trim(),
      links,
      versoes
    };
  } catch (e) {
    console.error('[Fdroid]', e.message);
    return { error: `Falha ao processar F-Droid: ${e.message}` };
  }
}

async function Threads(url) {
  if (!/threads\.(net|com)\//.test(String(url || ''))) return { error: 'URL do Threads inválida' };

  try {
    const html = String(await requestWithTimeout(url.replace('threads.com', 'threads.net'), {
      headers: { 'User-Agent': 'facebookexternalhit/1.1', Accept: 'text/html' }
    }));
    const $ = cheerio.load(html);

    const video = $('meta[property="og:video"]').attr('content') || $('meta[property="og:video:secure_url"]').attr('content') || null;
    const imagem = $('meta[property="og:image"]').attr('content') || null;

    if (!video && !imagem) return { error: 'Não foi possível obter mídia do Threads' };

    return {
      url: video || imagem,
      imagem,
      tipo: video ? 'video' : 'image'
    };
  } catch (e) {
    console.error('[Threads]', e.message);
    return { error: `Falha ao baixar do Threads: ${e.message}` };
  }
}

module.exports = {
  YtVideo,
  YtAudio,
  InstaDl,
  pinterestDl,
  TikTok,
  FaceBook,
  Kwai,
  twitterDl,
  Gdrive,
  CapCut,
  Fdroid,
  Threads
};
