# BirrBlogs CF Pages Frontend (static pair)

> BismiLLAH. Static zero-worker frontend consuming THIS repo's BirrStack pair backend live.

## Deploy
```bash
cd frontend && npm install
API_BASE=https://birrblogs-birrstack-pair.onrender.com npm run build
npx wrangler pages deploy ./dist --project-name=<project> --commit-dirty=true
```
Env contract (CF Pages → Settings → Environment variables, plain text, editable): API_BASE, SITE_BASE, PUBLIC_SITE_URL. NO secrets (§5.5A).
