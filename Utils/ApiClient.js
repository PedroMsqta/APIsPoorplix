const axios = require('axios');

const TIMEOUT_MS = 30000;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function normalizeError(err, url) {
  if (axios.isCancel(err) || err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    const e = new Error(`Timeout: ${String(url).substring(0, 100)}`);
    e.name = 'AbortError';
    e.noRetry = !!err.__external;
    return e;
  }
  if (err.response) {
    const e = new Error(`API Error ${err.response.status}: ${err.response.statusText || 'Erro'}`);
    e.status = err.response.status;
    e.noRetry = err.response.status >= 400 && err.response.status < 500 && err.response.status !== 429;
    return e;
  }
  return err;
}

async function retryRequest(fn, signal, retries = MAX_RETRIES) {
  let lastError;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (err.noRetry || signal?.aborted || i === retries - 1) break;
      await sleep(RETRY_DELAY_MS * (i + 1));
    }
  }
  throw lastError;
}

function buildConfig(url, options = {}) {
  const { body, data, headers, timeout, ...rest } = options;
  return {
    url,
    timeout: timeout || TIMEOUT_MS,
    maxRedirects: 5,
    ...rest,
    data: body !== undefined ? body : data,
    headers: { 'User-Agent': DEFAULT_UA, 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8', ...(headers || {}) }
  };
}

async function RequestRaw(url, options = {}) {
  return retryRequest(async () => {
    try {
      return await axios(buildConfig(url, { method: 'GET', ...options }));
    } catch (err) {
      if (options.signal?.aborted) err.__external = true;
      throw normalizeError(err, url);
    }
  }, options.signal);
}

async function Request(url, options = {}) {
  const response = await RequestRaw(url, options);
  return response.data;
}

async function RequestPost(url, data = {}, options = {}) {
  return Request(url, { ...options, method: 'POST', data });
}

async function RequestGet(url, options = {}) {
  return Request(url, { ...options, method: 'GET' });
}

module.exports = { Request, RequestRaw, RequestPost, RequestGet, DEFAULT_UA };
