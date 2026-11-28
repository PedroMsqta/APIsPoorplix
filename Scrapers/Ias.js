const axios = require('axios');

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const TIMEOUT_MS = 120000;
const DEFAULT_COPILOT_MODEL = process.env.NVIDIA_COPILOT_MODEL || 'meta/llama-3.1-70b-instruct';

function getKey() {
  const key = process.env.TOKEN_NVIDIA;
  if (!key || key === 'SeuToken') {
    throw new Error('Variável de ambiente TOKEN_NVIDIA não configurada');
  }
  return key;
}

function validatePrompt(prompt, maxLength = 4000) {
  if (!prompt || typeof prompt !== 'string') {
    throw new Error('Parâmetro obrigatório ausente: prompt');
  }
  const trimmed = prompt.trim();
  if (trimmed.length === 0) {
    throw new Error('Prompt não pode estar vazio');
  }
  if (trimmed.length > maxLength) {
    throw new Error(`Prompt excede o limite de ${maxLength} caracteres`);
  }
  return trimmed;
}

function nvidiaError(e) {
  if (e.response) {
    const status = e.response.status;
    const detail = e.response.data?.detail || e.response.data?.error?.message || e.response.data?.message || e.response.statusText;
    if (status === 401 || status === 403) return new Error('Chave da NVIDIA inválida, expirada ou sem acesso ao modelo');
    if (status === 404) return new Error(`Modelo não encontrado na NVIDIA${detail ? `: ${detail}` : ''}`);
    if (status === 429) return new Error('Limite de requisições da NVIDIA excedido. Tente novamente mais tarde.');
    return new Error(`NVIDIA retornou ${status}${detail ? `: ${detail}` : ''}`);
  }
  if (e.code === 'ECONNABORTED' || axios.isCancel(e)) return new Error('Timeout ao consultar a NVIDIA');
  return e;
}

async function Nvidia(modelo, prompt) {
  if (!modelo || typeof modelo !== 'string') {
    throw new Error('Parâmetro obrigatório ausente: modelo');
  }

  const promptLimpo = validatePrompt(prompt, 4000);
  const key = getKey();

  try {
    const result = await axios.post(
      NVIDIA_URL,
      {
        messages: [
          { role: 'system', content: 'Você é um assistente útil e respeitoso.' },
          { role: 'user', content: promptLimpo }
        ],
        model: modelo,
        temperature: 0.7,
        max_tokens: 2000,
        top_p: 0.95
      },
      {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        timeout: TIMEOUT_MS
      }
    );

    const content = result?.data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Resposta da NVIDIA veio sem conteúdo');
    }

    return { success: true, response: content, model: modelo, source: 'nvidia' };
  } catch (e) {
    const err = nvidiaError(e);
    console.error('[Nvidia]', modelo, err.message);
    throw err;
  }
}

async function Copilot(prompt) {
  return Nvidia(DEFAULT_COPILOT_MODEL, prompt);
}

async function NvidiaStream(modelo, prompt, onChunk) {
  if (!modelo || typeof modelo !== 'string') {
    throw new Error('Parâmetro obrigatório ausente: modelo');
  }

  const promptLimpo = validatePrompt(prompt, 4000);
  const key = getKey();

  let response;
  try {
    response = await axios.post(
      NVIDIA_URL,
      { messages: [{ role: 'user', content: promptLimpo }], model: modelo, temperature: 0.7, max_tokens: 2000, stream: true },
      {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        timeout: TIMEOUT_MS,
        responseType: 'stream'
      }
    );
  } catch (e) {
    const err = nvidiaError(e);
    console.error('[NvidiaStream]', err.message);
    throw err;
  }

  return new Promise((resolve, reject) => {
    let fullResponse = '';
    let buffer = '';

    response.data.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data: ') || line.trim() === 'data: [DONE]') continue;
        try {
          const content = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content || '';
          if (content) {
            fullResponse += content;
            if (onChunk) onChunk(content);
          }
        } catch {}
      }
    });

    response.data.on('end', () => resolve({ success: true, response: fullResponse, model: modelo, source: 'nvidia' }));
    response.data.on('error', reject);
  });
}

module.exports = { Copilot, Nvidia, NvidiaStream };
