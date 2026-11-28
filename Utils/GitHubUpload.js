const axios = require('axios');
const crypto = require('crypto');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GITHUB_OWNER = 'PedroMsqta';
const GITHUB_REPO = 'midias';
const GITHUB_BRANCH = 'main';
const UPLOAD_FOLDER = 'uploads';

function detectFileInfo(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return { ext: 'gif', mime: 'image/gif' };
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return { ext: 'webp', mime: 'image/webp' };
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return { ext: 'mp3', mime: 'audio/mpeg' };
  if (buf[0] === 0x4F && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return { ext: 'ogg', mime: 'audio/ogg' };
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) return { ext: 'mp4', mime: 'video/mp4' };
  return { ext: 'bin', mime: 'application/octet-stream' };
}

async function Link(media) {
  if (!Buffer.isBuffer(media)) {
    throw new Error('Media deve ser um Buffer');
  }

  try {
    if (!GITHUB_TOKEN) {
      throw new Error('Variável de ambiente GITHUB_TOKEN não configurada');
    }

    const { ext } = detectFileInfo(media);
    const fileName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const filePath = `${UPLOAD_FOLDER}/${fileName}`;
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${filePath}`;

    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Poorplix-API-Uploader',
      Authorization: `Bearer ${GITHUB_TOKEN}`
    };

    await axios.put(
      apiUrl,
      {
        message: `upload ${fileName}`,
        content: media.toString('base64'),
        branch: GITHUB_BRANCH
      },
      { headers, timeout: 30000 }
    );

    return `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_BRANCH}/${filePath}`;
  } catch (err) {
    console.error('[GitHub Upload]', err.response?.data?.message || err.message);
    return null;
  }
}

module.exports = Link;
