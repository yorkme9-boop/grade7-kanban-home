#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const ACCT = process.env.CLOUDFLARE_ACCOUNT_ID || '2e40dca3958a7404802145fb8bd293ec';
const PROJ = process.env.CLOUDFLARE_PAGES_PROJECT || 'grade7-kanban-home';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const BASE = 'https://api.cloudflare.com/client/v4';

if (!TOKEN) {
  console.error('Missing CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

async function cfJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const txt = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}: ${txt}`);
  return JSON.parse(txt);
}

(async () => {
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
  const workerSrc = `${syncSrc}\nexport default {\n  async fetch(request, env) {\n    const url = new URL(request.url);\n    if (url.pathname === '/api/sync') {\n      if (request.method === 'GET') return onRequestGet({ request, env });\n      if (request.method === 'PUT') return onRequestPut({ request, env });\n      return jsonRes({ ok: false, error: 'method_not_allowed' }, 405);\n    }\n    return env.ASSETS.fetch(request);\n  }\n};\n`;

  const form = new FormData();
  form.append('manifest', JSON.stringify(manifest));
  form.append('branch', 'main');
  form.append('_worker.js', new Blob([workerSrc], { type: 'application/javascript+module' }), '_worker.js');

  const dep = await cfJson(`${BASE}/accounts/${ACCT}/pages/projects/${PROJ}/deployments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: form,
  });
  console.log('Deployed:', dep.result?.id, dep.result?.url);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
