#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildHtml } = require('./build');

const root = path.resolve(__dirname, '..');
const CF_URL = 'https://grade7-kanban-home.pages.dev/';
const GH_URL = 'https://yorkme9-boop.github.io/grade7-kanban-home/';

function run(cmd, args) {
  return execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim();
}

function extractTitle(html) {
  const m = html.match(/<title>([^<]+)<\/title>/i);
  return m ? m[1].trim() : '(unknown)';
}

(async () => {
  let hasWarn = false;
  const src = fs.readFileSync(path.join(root, 'index.src.html'), 'utf8');
  const localTitle = extractTitle(src);
  const expected = buildHtml(src);
  const cur = fs.existsSync(path.join(root, 'index.html'))
    ? fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    : '';

  console.log(`[1/4] Local version: ${localTitle}`);
  if (cur !== expected) {
    console.error('  ✗ index.html does NOT match index.src.html (run `node scripts/build.js`)');
    process.exit(1);
  }
  console.log('  ✓ index.html matches index.src.html & cloud-sync guard passed');

  try {
    run('git', ['fetch', 'origin', 'main']);
    const head = run('git', ['rev-parse', 'HEAD']);
    const oMain = run('git', ['rev-parse', 'origin/main']);
    const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
    const dirty = run('git', ['status', '--porcelain']);
    console.log(`[2/4] Git state: branch=${branch}, HEAD=${head.slice(0, 7)}, origin/main=${oMain.slice(0, 7)}`);
    if (dirty) {
      console.warn('  ! Working tree has uncommitted changes');
      hasWarn = true;
    }
    if (head !== oMain) {
      console.warn('  ! HEAD differs from origin/main');
      hasWarn = true;
    }
  } catch (e) {
    console.warn('[2/4] Git remote check skipped:', e.message);
  }

  try {
    const prs = JSON.parse(run('gh', ['pr', 'list', '-R', 'yorkme9-boop/grade7-kanban-home', '--state', 'open', '--json', 'number,title,headRefName']));
    console.log(`[3/4] Open GitHub PRs: ${prs.length}`);
    prs.forEach(p => {
      console.warn(`  ! Unmerged PR #${p.number} (${p.headRefName}): ${p.title}`);
      hasWarn = true;
    });
  } catch {
    console.log('[3/4] Open GitHub PR check skipped (gh unavailable)');
  }

  if (process.argv.includes('--online')) {
    console.log('[4/4] Checking live deployments...');
    for (const [name, url] of [['Cloudflare Pages', CF_URL], ['GitHub Pages', GH_URL]]) {
      try {
        const res = await fetch(url + '?_t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } });
        const txt = await res.text();
        const t = extractTitle(txt);
        const ok = t === localTitle && txt.includes('/api/sync');
        console.log(`  ${ok ? '✓' : '!'} ${name}: title="${t}", hasCloudSync=${txt.includes('/api/sync')}`);
        if (!ok) hasWarn = true;
      } catch (e) {
        console.warn(`  ! ${name} check failed: ${e.message}`);
        hasWarn = true;
      }
    }
  } else {
    console.log('[4/4] Tip: pass `--online` after Ask/Confirm to verify live CF Pages & GH Pages versions.');
  }

  if (hasWarn && process.argv.includes('--strict')) process.exit(1);
})();
