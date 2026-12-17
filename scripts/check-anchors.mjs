#!/usr/bin/env node
// Validate #fragment links to official Qualcomm docs against their navigation index.
// Usage: node scripts/check-anchors.mjs [--no-report]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const writeReport = !process.argv.includes('--no-report');
const files = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || ent.name === 'reports') continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (ent.isFile() && ent.name.endsWith('.md')) files.push(p);
  }
}
walk(root);

const linkRe = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
const anchorLinks = [];
for (const file of files) {
  let inFence = false;
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(rawLine)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const line = rawLine.replace(/`[^`]*`/g, (s) => ' '.repeat(s.length));
    let m; linkRe.lastIndex = 0;
    while ((m = linkRe.exec(line)) !== null) {
      let u = m[1].trim();
      if (u.startsWith('<') && u.includes('>')) u = u.slice(1, u.indexOf('>'));
      if (!u.includes('#')) continue;
      const mm = u.match(/^https?:\/\/docs\.qualcomm\.com\/(?:doc\/([^/]+)\/topic\/([^#?]+)|bundle\/publicresource\/([^/]+)\/topics\/([^#?]+))#(.+)$/);
      if (!mm) continue;
      const doc = mm[1] || mm[3];
      const slug = mm[2] || mm[4];
      const anchor = mm[5];
      anchorLinks.push({ file: path.relative(root, file).replaceAll('\\', '/'), doc, slug, anchor });
    }
  }
}

const docIds = [...new Set(anchorLinks.map((l) => l.doc))];
const anchorMaps = new Map();
const skippedDocs = [];
for (const id of docIds) {
  try {
    const res = await fetch(`https://docs.qualcomm.com/bundle/publicresource/${id}/topics/index.md`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const map = new Map();
    function collect(nodes) {
      for (const n of nodes || []) {
        if (n.link && n.link.includes('#')) {
          const [slug, anchor] = n.link.split('#');
          if (!map.has(slug)) map.set(slug, new Set());
          map.get(slug).add(anchor);
        }
        collect(n.children);
      }
    }
    collect(data.topics);
    anchorMaps.set(id, map);
  } catch (e) {
    skippedDocs.push(id + ': ' + String(e?.message || e));
  }
}

const bad = []; let checked = 0, good = 0;
for (const l of anchorLinks) {
  const map = anchorMaps.get(l.doc);
  if (!map) continue;
  checked++;
  const slug = l.slug;
  const anchors = map.get(slug) || map.get(slug.replace(/\.html$/, '')) || map.get(slug + '.html');
  if (anchors && anchors.has(l.anchor)) good++;
  else bad.push(l.file + ' -> ' + l.doc + '/' + l.slug + '#' + l.anchor);
}
const report = [
  `Anchor check (2026-12-17): ${checked} anchored official-doc links checked; ${good} resolved; ${bad.length} unresolved.`,
  `Docs indexes used: ${docIds.filter((d) => anchorMaps.has(d)).join(', ')}`,
  ...skippedDocs.map((s) => 'SKIP ' + s),
  ...bad.map((b) => 'BAD ' + b),
  bad.length ? 'RESULT FAIL' : 'RESULT PASS',
  ''
].join('\n');
console.log(report);
if (writeReport) fs.writeFileSync(path.join(root, 'reports', 'anchor-check-v0.1.txt'), report, 'utf8');
process.exitCode = bad.length ? 1 : 0;
