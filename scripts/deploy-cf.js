#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { buildHtml } = require('./build');

const root = path.resolve(__dirname, '..');
const ACCT = process.env.CLOUDFLARE_ACCOUNT_ID || '2e40dca3958a7404802145fb8bd293ec';
const PROJ = process.env.CLOUDFLARE_PAGES_PROJECT || 'grade7-kanban-home';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const BASE = 'https://api.cloudflare.com/client/v4';
const isPreview = process.argv.includes('--preview');

if (!TOKEN) {
  console.error('Missing CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function preflightGuard() {
  const src = fs.readFileSync(path.join(root, 'index.src.html'), 'utf8');
  const expectedOut = buildHtml(src);
  const curOut = fs.existsSync(path.join(root, 'index.html'))
    ? fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    : '';
  if (curOut !== expectedOut) {
    console.error('[ANTI-DRIFT GUARD] index.html is not up-to-date with index.src.html. Run `node scripts/build.js` and commit first.');
    process.exit(1);
  }

  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (isPreview) {
    const targetBranch = branch === 'main' ? 'preview' : branch;
    console.log(`[PREVIEW DEPLOY] Deploying branch "${targetBranch}" as Cloudflare preview (production untouched)...`);
    return targetBranch;
  }

  const dirty = git(['status', '--porcelain']);
  if (dirty) {
    console.error('[ANTI-DRIFT GUARD] Working tree has uncommitted changes. Commit & merge to origin/main before production deploy (or pass --preview).');
    process.exit(1);
  }

  try {
    git(['fetch', 'origin', 'main']);
  } catch (e) {
    console.error('[ANTI-DRIFT GUARD] Failed to fetch origin/main:', e.message);
    process.exit(1);
  }

  const headSha = git(['rev-parse', 'HEAD']);
  const originMainSha = git(['rev-parse', 'origin/main']);
  if (headSha !== originMainSha) {
    console.error(
      `[ANTI-DRIFT GUARD] Refusing production deploy: local HEAD (${headSha.slice(0, 7)} on "${branch}") !== origin/main (${originMainSha.slice(0, 7)}).\n` +
      `Merge your PR into origin/main and checkout main first so GitHub Pages and Cloudflare Pages never diverge (or pass --preview).`
    );
    process.exit(1);
  }
  return 'main';
}

async function cfJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const txt = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}: ${txt}`);
  return JSON.parse(txt);
}

(async () => {
  const targetBranch = preflightGuard();

  const tokRes = await cfJson(`${BASE}/accounts/${ACCT}/pages/projects/${PROJ}/upload-token`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const jwt = tokRes.result.jwt;

  const htmlBuf = fs.readFileSync(path.join(root, 'index.html'));
  const hash = crypto.createHash('sha256').update(htmlBuf).digest('hex').slice(0, 32);
  const manifest = { '/index.html': hash };

  const chk = await cfJson(`${BASE}/pages/assets/check-missing`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes: [hash] }),
  });

  if (Array.isArray(chk.result) && chk.result.includes(hash)) {
    await cfJson(`${BASE}/pages/assets/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([{
        key: hash,
        value: htmlBuf.toString('base64'),
        metadata: { contentType: 'text/html; charset=utf-8' },
        base64: true,
      }]),
    });
  }

  await cfJson(`${BASE}/pages/assets/upsert-hashes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes: [hash] }),
  });

  const syncSrc = fs.readFileSync(path.join(root, 'functions/api/sync.js'), 'utf8');
  const workerSrc = `${syncSrc}\nexport default {\n  async fetch(request, env) {\n    const url = new URL(request.url);\n    if (url.pathname === '/api/sync') {\n      if (request.method === 'OPTIONS') return onRequestOptions({ request, env });\n      if (request.method === 'GET') return onRequestGet({ request, env });\n      if (request.method === 'PUT') return onRequestPut({ request, env });\n      return jsonRes({ ok: false, error: 'method_not_allowed' }, 405);\n    }\n    return env.ASSETS.fetch(request);\n  }\n};\n`;

  const form = new FormData();
  form.append('manifest', JSON.stringify(manifest));
  form.append('branch', targetBranch);
  form.append('_worker.js', new Blob([workerSrc], { type: 'application/javascript+module' }), '_worker.js');

  const dep = await cfJson(`${BASE}/accounts/${ACCT}/pages/projects/${PROJ}/deployments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: form,
  });
  console.log(`Deployed (${targetBranch}):`, dep.result?.id, dep.result?.url);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
