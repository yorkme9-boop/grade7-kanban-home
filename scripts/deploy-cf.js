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

  const srcHtml = fs.readFileSync(path.join(root, 'index.src.html'), 'utf8');
  const vm = srcHtml.match(/<title>[^<]*?V(\d+)\.(\d+)(?:\.(\d+))?[^<]*<\/title>/i);
  const ver = vm ? `${vm[1]}.${vm[2]}.${vm[3] ?? 0}` : '2.6.0';
  const apkName = `grade7-study-kanban-v${ver}.apk`;
  const apkPath = path.join(root, apkName);
  if (!fs.existsSync(apkPath) && fs.existsSync('/opt/android-sdk/build-tools/35.0.0/aapt2')) {
    console.log(`[APK] Building ${apkName} via scripts/build-apk.js...`);
    execFileSync(process.execPath, [path.join(__dirname, 'build-apk.js')], { cwd: root, stdio: 'inherit' });
  }

  const htmlBuf = fs.readFileSync(path.join(root, 'index.html'));
  const hash = crypto.createHash('sha256').update(htmlBuf).digest('hex').slice(0, 32);
  const manifest = { '/index.html': hash };
  const assets = [{
    hash,
    buf: htmlBuf,
    contentType: 'text/html; charset=utf-8',
  }];

  const hasApk = fs.existsSync(apkPath);
  if (hasApk) {
    const apkBuf = fs.readFileSync(apkPath);
    const apkHash = crypto.createHash('sha256').update(apkBuf).digest('hex').slice(0, 32);
    manifest[`/${apkName}`] = apkHash;
    manifest['/grade7-study-kanban.apk'] = apkHash;
    assets.push({
      hash: apkHash,
      buf: apkBuf,
      contentType: 'application/vnd.android.package-archive',
    });
    console.log(`[APK] Including /${apkName} & /grade7-study-kanban.apk (${apkBuf.length} bytes)`);
  }

  const allHashes = [...new Set(assets.map(a => a.hash))];
  const chk = await cfJson(`${BASE}/pages/assets/check-missing`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes: allHashes }),
  });

  const missingSet = new Set(Array.isArray(chk.result) ? chk.result : []);
  const toUpload = assets
    .filter((a, i, arr) => missingSet.has(a.hash) && arr.findIndex(x => x.hash === a.hash) === i)
    .map(a => ({
      key: a.hash,
      value: a.buf.toString('base64'),
      metadata: { contentType: a.contentType },
      base64: true,
    }));

  if (toUpload.length > 0) {
    await cfJson(`${BASE}/pages/assets/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(toUpload),
    });
  }

  await cfJson(`${BASE}/pages/assets/upsert-hashes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes: allHashes }),
  });

  const syncSrc = fs.readFileSync(path.join(root, 'functions/api/sync.js'), 'utf8');
  const apkWorkerBlock =
    `    if (url.pathname.endsWith('.apk')) {\n` +
    `      const res = await env.ASSETS.fetch(request);\n` +
    `      if (!res.ok) return res;\n` +
    `      const fname = url.pathname === '/grade7-study-kanban.apk' ? '${apkName}' : (url.pathname.split('/').pop() || '${apkName}');\n` +
    `      const h = new Headers(res.headers);\n` +
    `      h.set('Content-Type', 'application/vnd.android.package-archive');\n` +
    `      h.set('Content-Disposition', 'attachment; filename="' + fname + '"');\n` +
    `      h.set('Cache-Control', 'no-store');\n` +
    `      return new Response(res.body, { status: res.status, headers: h });\n` +
    `    }\n`;
  const workerSrc = `${syncSrc}\nexport default {\n  async fetch(request, env) {\n    const url = new URL(request.url);\n    if (url.pathname === '/api/sync') {\n      if (request.method === 'OPTIONS') return onRequestOptions({ request, env });\n      if (request.method === 'GET') return onRequestGet({ request, env });\n      if (request.method === 'PUT') return onRequestPut({ request, env });\n      return jsonRes({ ok: false, error: 'method_not_allowed' }, 405);\n    }\n${apkWorkerBlock}    return env.ASSETS.fetch(request);\n  }\n};\n`;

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
  if (hasApk) {
    console.log(`APK direct link: https://grade7-kanban-home.pages.dev/${apkName}`);
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
