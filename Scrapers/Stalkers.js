const { Request, RequestRaw, DEFAULT_UA } = require('../Utils/ApiClient.js');

const TIMEOUT_MS = 20000;
const CACHE_TTL = 3600000;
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

function validateUsername(username) {
  if (!username || typeof username !== 'string') return false;
  const trimmed = username.trim().replace(/^@/, '');
  return trimmed.length > 0 && trimmed.length <= 50 && /^[A-Za-z0-9._]+$/.test(trimmed);
}

function cookiesFrom(response) {
  const set = response.headers['set-cookie'];
  return Array.isArray(set) ? set.map(c => c.split(';')[0]).join('; ') : '';
}

async function IgStalk(user) {
  if (!validateUsername(user)) {
    return { error: 'Username inválido' };
  }

  const username = user.trim().replace(/^@/, '');

  return cachedRequest(`igstalk_${username.toLowerCase()}`, async () => {
    const api = await Request('https://www.instagram.com/api/v1/users/web_profile_info/', {
      params: { username },
      headers: {
        'User-Agent': DEFAULT_UA,
        'X-IG-App-ID': '936619743392459',
        'X-Requested-With': 'XMLHttpRequest',
        Accept: '*/*',
        Referer: `https://www.instagram.com/${username}/`
      },
      timeout: TIMEOUT_MS,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });

    const result = api?.data?.user;
    if (!result) {
      throw new Error('Perfil não encontrado ou o Instagram bloqueou a consulta');
    }

    return {
      id: result.id || null,
      username: result.username || username,
      nome: result.full_name || 'Não informado',
      categoria: result.category_name || null,
      bio: result.biography || '',
      bio_links: result.bio_links || [],
      imagem: result.profile_pic_url_hd || result.profile_pic_url || null,
      empresa: result.is_business_account ? 'sim' : 'nao',
      conta: result.is_private ? 'privada' : 'publica',
      verificada: result.is_verified ? 'sim' : 'nao',
      seguidores: result.edge_followed_by?.count || 0,
      seguindo: result.edge_follow?.count || 0,
      postagens: result.edge_owner_to_timeline_media?.count || 0
    };
  });
}

async function TikTok(user) {
  if (!validateUsername(user)) {
    return { error: 'Username inválido' };
  }

  const username = user.trim().replace(/^@/, '');

  return cachedRequest(`ttstalk_${username.toLowerCase()}`, async () => {
    const response = await RequestRaw(`https://www.tiktok.com/@${encodeURIComponent(username)}`, {
      headers: { 'User-Agent': DEFAULT_UA, Accept: 'text/html,application/xhtml+xml' },
      timeout: TIMEOUT_MS,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });

    const match = String(response.data).match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">(.*?)<\/script>/s);
    if (!match) {
      throw new Error('O TikTok não retornou os dados do perfil (possível bloqueio)');
    }

    const detail = JSON.parse(match[1])?.__DEFAULT_SCOPE__?.['webapp.user-detail'];
    const info = detail?.userInfo;
    if (!info?.user) {
      throw new Error(detail?.statusMsg || 'Perfil não encontrado');
    }

    const { user: u, stats = {} } = info;

    return {
      username: u.uniqueId || username,
      nome: u.nickname || 'Não informado',
      imagem: u.avatarLarger || u.avatarMedium || u.avatarThumb || null,
      bio: u.signature || '',
      bio_links: u.bioLink?.link || null,
      verificada: u.verified ? 'sim' : 'nao',
      idioma: u.language || null,
      seguidores: stats.followerCount || 0,
      seguindo: stats.followingCount || 0,
      curtidas: stats.heartCount || stats.heart || 0,
      postagens: stats.videoCount || 0,
      amigos: stats.friendCount || 0
    };
  });
}

module.exports = { IgStalk, TikTok };
