#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const srcPath = path.join(root, 'index.src.html');
const outPath = path.join(root, 'index.html');

const src = fs.readFileSync(srcPath, 'utf8');

// Extract and syntax-check inline script before emitting
const scriptMatch = src.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) {
  console.error('No <script> block found in index.src.html');
  process.exit(1);
}
new vm.Script(scriptMatch[1], { filename: 'index.src.html' });

// Safe lightweight minification: compact CSS block and trim leading/trailing spaces per JS line
const out = src
  .replace(/<style>([\s\S]*?)<\/style>/, (_, css) => {
    const minCss = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s*\n\s*/g, '')
      .trim();
    return `<style>${minCss}</style>`;
  })
  .replace(/<script>([\s\S]*?)<\/script>/, (_, js) => {
    const minJs = js
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .join('\n');
    return `<script>\n${minJs}\n</script>`;
  });

// Syntax-check built script as well
const outScriptMatch = out.match(/<script>([\s\S]*?)<\/script>/);
new vm.Script(outScriptMatch[1], { filename: 'index.html' });

fs.writeFileSync(outPath, out, 'utf8');
console.log(`Built index.html (${Buffer.byteLength(src, 'utf8')}B -> ${Buffer.byteLength(out, 'utf8')}B)`);
