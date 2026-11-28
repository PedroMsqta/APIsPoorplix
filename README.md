# Poorplix API

> API REST com múltiplos serviços, desenvolvida por **Dev Pedro ☕︎**.

## 📖 Funcionalidades

- 📥 Downloads de conteúdo
- 🔧 Ferramentas diversas
- 🤖 APIs de IA (NVIDIA)
- 🔍 Pesquisas e consultas
- 👁️ Stalkers (redes sociais)
- 🖌️ Manipulação Canvas
- 🎨 Geração de logotipos

## 🛠️ Stack

```
Node.js 22.13+ + Express.js
├── helmet, cors, rate-limit (2000 req/min), compression
├── @napi-rs/canvas (Canvas sem dependência do canvas.node)
├── cheerio + axios (scrapers diretos nas fontes originais)
├── NVIDIA (única fornecedora externa de IA)
├── Upload de mídias pelo GitHub (PedroMsqta/midias)
└── Auto-descoberta de rotas (/api/routes)
```

## 🚀 Instalação (Linux e Termux)

```bash
git clone https://github.com/PedroMsqta/PoorplixAPI.git
cd PoorplixAPI
cp .env.example .env
npm install
npm start
```

Preencha o `.env` antes de iniciar:

| Variável | Para quê |
|----------|----------|
| `PORT` | Porta do servidor (padrão 3000 se omitida) |
| `TOKEN_NVIDIA` | Chave da NVIDIA para as rotas `/api/ias/*` |
| `GOOGLE_CLIENT_ID` | (opcional) ID do cliente OAuth do Google para o botão "Entrar com Google" |
| `APP_SECRET` | (opcional) segredo para criptografar as API Keys no banco; se vazio, é gerado em `data/.secret` |
| `GITHUB_TOKEN` | Token do GitHub com permissão de escrita em `PedroMsqta/midias` (usado pelas rotas `/api/canvas/*`) |

## 👤 Contas, API Key e planos

- Páginas: `/` (página inicial com planos e FAQ), `/login` (entrar e criar conta, com card 3D), `/app` (dashboard com menu lateral, API Key, plano e uso) e `/admin`.
- Cada conta recebe uma API Key própria ao ser criada. Toda rota `/api/*` (exceto `/api/routes`) exige a chave no header `x-api-key`, em `Authorization: Bearer` ou no parâmetro `apikey`.
- As chaves ficam com hash (validação) e criptografadas com AES-256-GCM (para o cliente rever a própria chave). Chave revogada para de funcionar na hora.
- Cada request autorizada desconta 1 do saldo (estornado se a rota der erro 5xx). Planos contratados somam requests e dias ao que o cliente já tem.
- Pagamento: o cliente solicita o plano no painel e o proprietário confirma em `/admin` > Compras. A função `Billing.confirmPurchase` é a única porta de entrada do saldo e já está pronta para ser chamada por um webhook de pagamento.
- Dados em `data/poorplix.db` (SQLite nativo do Node 22.13+). Faça backup dessa pasta, inclusive `data/.secret`.
- Para virar proprietário: crie sua conta no site e rode `npm run make-owner -- seuUsuario`. Os planos iniciais (Básico, Pro, Ultra) não têm preço; ajuste em `/admin` > Planos.

Nunca coloque tokens no código nem no repositório. O `.env` está no `.gitignore`.

### Termux

```bash
pkg install nodejs git
```

O Canvas usa `@napi-rs/canvas`, que já traz binários para Android/arm64, então não precisa compilar nada. Se o texto dos cards sair sem fonte, instale uma fonte: `pkg install fontconfig-utils ttf-dejavu` (o projeto também tenta usar `/system/fonts/Roboto-*.ttf` do Android automaticamente).

## 🖼️ Upload de mídias (GitHub)

Os cards do Canvas são enviados para o GitHub e a rota devolve a URL pública em `raw.githubusercontent.com`.

- Repositório: `PedroMsqta/midias`
- Branch: `main`
- Pasta: `uploads`
- Token: variável `GITHUB_TOKEN`
- Código: `Utils/GitHubUpload.js`

## ✅ Verificações e testes

```bash
npm run test:core      # lógica de contas, chaves, planos e consumo (banco em memória)
npm run check          # Node, dependências, módulo nativo do canvas, sintaxe, exportações e referências proibidas
npm test               # sobe o servidor, confere todas as rotas do painel e testa cada uma com parâmetros reais
npm test -- --category=downloads
npm run test:upload    # envia um PNG de 1px ao GitHub e confere a URL pública
npm run test:nvidia    # chama cada modelo da NVIDIA
```

Para testar os downloads, preencha as URLs vazias em `scripts/samples.json`. O `npm test` marca como FALHOU qualquer rota que retorne erro, resultado vazio ou parâmetros sem validação (400). `npm start` roda a checagem de dependências antes de subir e para sozinho se o servidor cair 5 vezes seguidas ao iniciar.

## 🌐 Endpoints

Acesse `http://seuservidor:PORTA/api/routes` para ver todas as rotas.

```
/api/downloads/*   /api/tools/*      /api/ias/*        /api/pesquisas/*
/api/stalkers/*    /api/consultas/*  /api/canvas/*     /api/logotipos/*
```

### IAs

Todas usam a NVIDIA. `/api/ias/copilot` usa o modelo definido em `NVIDIA_COPILOT_MODEL` (padrão `meta/llama-3.1-70b-instruct`). Se a NVIDIA retirar um modelo do catálogo, a rota retorna o erro dela, sem resposta falsa.

### Consultas

As rotas `/api/consultas/*` (nome, cpf, telefone, placa) foram mantidas, mas retornam erro 501: não existe fonte pública e legítima para esses dados e a integração anterior com fornecedor externo foi removida.

### Observações sobre as fontes

- Os scrapers consultam diretamente YouTube, TikTok, Instagram, Facebook, Twitter/X, Google Drive, F-Droid, Pinterest, Bing, Dicionário, LRCLIB, ephoto360 e demais sites originais. Essas plataformas mudam o HTML com frequência e podem bloquear IPs de datacenter; quando isso acontece a rota retorna o erro real.
- `/api/downloads/youtube/audio` devolve o áudio em M4A/AAC direto do YouTube (sem conversão para MP3).

## 🔒 Segurança

Helmet, rate limit global, CORS aberto, compressão GZIP, tratamento global de erros e timeouts ajustados (IAs até 120s).

## 📄 Licença

MIT.

## 👨‍💻 Autor

**Dev Pedro ☕︎**
- E-mail: pedromsqta1@gmail.com
- GitHub: [PedroMsqta](https://github.com/PedroMsqta)
