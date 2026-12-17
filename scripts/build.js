#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const srcPath = path.join(root, 'index.src.html');
const outPath = path.join(root, 'index.html');
const syncFnPath = path.join(root, 'functions', 'api', 'sync.js');

function minifyCssSafe(css) {
  const strings = [];
  let s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/("([^"\\]|\\.)*"|'([^'\\]|\\.)*')/g, m => {
    strings.push(m);
    return `__CSS_STR_${strings.length - 1}__`;
  });
  s = s
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>~])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;\}/g, '}')
    .trim();
  strings.forEach((val, idx) => {
    s = s.replace(`__CSS_STR_${idx}__`, val);
  });
  return s;
}

function buildHtml(src) {
  if (!fs.existsSync(syncFnPath) || !src.includes('/api/sync')) {
    throw new Error('Anti-downgrade guard failed: cloud-sync module (/api/sync) is missing!');
  }
  const scriptMatch = src.match(/<script>([\s\S]*?)<\/script>/);
  if (!scriptMatch) throw new Error('No <script> block found in index.src.html');
  new vm.Script(scriptMatch[1], { filename: 'index.src.html' });

  const out = src
    .replace(/<style>([\s\S]*?)<\/style>/, (_, css) => `<style>${minifyCssSafe(css)}</style>`)
    .replace(/<script>([\s\S]*?)<\/script>/, (_, js) => {
      const minJs = js.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
      return `<script>\n${minJs}\n</script>`;
    });

  const outScriptMatch = out.match(/<script>([\s\S]*?)<\/script>/);
  new vm.Script(outScriptMatch[1], { filename: 'index.html' });
  return out;
}

if (require.main === module) {
  const checkOnly = process.argv.includes('--check');
  const src = fs.readFileSync(srcPath, 'utf8');
  const out = buildHtml(src);
  if (checkOnly) {
    const cur = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
    if (cur !== out) {
      console.error('index.html is out of sync with index.src.html! Run `node scripts/build.js` or `python3 scripts/build.py`.');
      process.exit(1);
    }
    console.log('Build check passed: index.html is up-to-date and JS syntax is valid.');
  } else {
    fs.writeFileSync(outPath, out, 'utf8');
    console.log(`Built index.html (${Buffer.byteLength(src, 'utf8')}B -> ${Buffer.byteLength(out, 'utf8')}B)`);
  }
}

module.exports = { buildHtml };
