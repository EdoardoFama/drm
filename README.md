# DRM — Cloudflare Edition (100% TypeScript)

Versão completa do **DRM (Gestão e Manutenção Veicular)** transcrita integralmente do Java/Spring Boot + PostgreSQL para **100% TypeScript** seguindo os padrões oficiais da **Cloudflare (Workers + Static Assets + D1 + R2)**.

- **Zero Cold Start:** roda nos V8 Isolates da Cloudflare (~10–30 ms de inicialização global, nunca hiberna como a Render).
- **Projeto Unificado:** Frontend (React + Vite + Tailwind + PWA) e Backend (Hono + WebCrypto JWT + D1) no mesmo Worker e mesmo domínio (sem problemas de CORS ou proxy separado).
- **Banco 100% Cloudflare D1:** todas as 16 migrations do sistema original consolidadas em SQLite nativo (`migrations/0001_schema.sql` e `migrations/0002_seed_data.sql`).
- **Fotos e Anexos Híbridos (R2 ou D1):** suporta **Cloudflare R2** (`BUCKET`) e possui fallback automático em **D1 (`file_storage`)**, funcionando imediatamente mesmo sem ativar o R2.
- **Migração Fácil de Dados:** botão **`⬆ Importar JSON`** na tela de **Dossiê Completo** para importar o `backup_manutencao.json` exportado do sistema atual.

---

## Estrutura do Projeto

```text
delrey_management_ts/
├── migrations/
│   ├── 0001_schema.sql       # Schema completo adaptado para Cloudflare D1 (SQLite)
│   └── 0002_seed_data.sql    # Catálogo de peças (Carro/Moto), categorias e histórico base
├── worker/                   # Backend 100% TypeScript (Cloudflare Workers + Hono)
│   ├── index.ts              # Entrypoint do Worker, rotas públicas, CORS e Static Assets
│   ├── auth.ts               # JWT HMAC-SHA256 via WebCrypto nativo + Rate Limiting
│   ├── context.ts            # Isolamento multi-usuário e multi-veículo (X-Vehicle-Id)
│   ├── storage.ts            # Camada de arquivos (Cloudflare R2 com fallback automático em D1)
│   ├── types.ts              # Tipagens D1/R2 e utilitários de data/arredondamento
│   └── routes/               # Todos os módulos da API (/carro, /pecas, /trocas, /combustivel, etc.)
├── src/                      # Frontend React 18 + TypeScript + Tailwind CSS
├── public/                   # Manifesto PWA, Service Worker e ícones do aplicativo
└── wrangler.jsonc            # Configuração oficial do Cloudflare Workers + D1 + Assets
```

---

## Rodando Localmente (Simulador Oficial da Cloudflare)

```powershell
# 1. Instalar dependências
npm install

# 2. Criar e popular o banco Cloudflare D1 local (.wrangler/)
npm run db:migrate:local

# 3. Compilar o frontend e iniciar o Cloudflare Worker localmente em http://localhost:8787
npm run build
npm run dev:worker
```

*(Para desenvolvimento com Hot-Reload do React, rode `npm run dev:worker` em um terminal e `npm run dev` em outro — o Vite em `localhost:5173` faz proxy automático de `/api` para `localhost:8787`).*

---

## Publicando no Cloudflare Dash (Passo a Passo)

### 1. Login na Cloudflare
```powershell
npx wrangler login
```

### 2. Criar o Banco de Dados D1
```powershell
npx wrangler d1 create drm-db
```
Copie o `database_id` exibido no terminal e substitua o valor `"SUBSTITUIR_PELO_DATABASE_ID_DO_CLOUDFLARE_D1"` dentro do arquivo `wrangler.jsonc`.

### 3. Aplicar as Migrations no Banco D1 em Produção
```powershell
npm run db:migrate:remote
```

### 4. Fazer o Deploy Completo (Backend + Frontend PWA juntos!)
```powershell
npm run deploy
```
Pronto! A Cloudflare vai gerar sua URL `https://drm.<sua-conta>.workers.dev` (ou você pode conectar um domínio próprio direto no **Cloudflare Dash → Workers & Pages → drm → Settings → Domains & Routes**).

### 5. Configurar Senhas/Segredos em Produção (Recomendado)
No **Cloudflare Dash → Workers & Pages → drm → Settings → Variables and Secrets**, adicione:
- `JWT_SECRET` (Secret com uma chave aleatória forte)
- `APP_ADMIN_USERNAME` / `APP_ADMIN_PASSWORD`
- `APP_KAIO_USERNAME` / `APP_KAIO_PASSWORD`
- `APP_TIGO_USERNAME` / `APP_TIGO_PASSWORD`
- `APP_MONZA_USERNAME` / `APP_MONZA_PASSWORD`
- `APP_LUISPAULO_USERNAME` / `APP_LUISPAULO_PASSWORD`

### 6. Como Trazer os Dados Atuais da Render/Supabase
1. No sistema antigo, entre no veículo desejado → menu **Dossiê Completo** → clique em **`⬇ JSON`** (baixa o arquivo `backup_manutencao.json`).
2. No novo sistema na Cloudflare, selecione o veículo correspondente → menu **Dossiê Completo** → clique em **`⬆ Importar JSON`** e selecione o arquivo baixado.
