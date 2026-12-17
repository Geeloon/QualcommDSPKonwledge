#!/usr/bin/env node
// Offline checks always run; pass --online to also verify HTTP(S) links.
// Usage: node scripts/check-kb.mjs [--online] [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const online = args.has('--online');
const verbose = args.has('--verbose');
const skipDirs = new Set(['.git', 'node_modules', '.acl-recovery']);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || skipDirs.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.isFile() && ent.name.toLowerCase().endsWith('.md')) out.push(p);
  }
  return out;
}

const files = walk(root).sort();
const linkRe = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
const errors = [];
const warnings = [];
const external = new Map();
let linkCount = 0;

function addExternal(raw, source) {
  let u = raw.trim();
  if (u.startsWith('<') && u.endsWith('>')) u = u.slice(1, -1);
  if (!/^https?:\/\//i.test(u)) return;
  // HTTP requests ignore fragments; normalise them so anchor variants share one check.
  u = u.split('#')[0];
  if (!external.has(u)) external.set(u, new Set());
  external.get(u).add(path.relative(root, source));
}

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file).replaceAll('\\', '/');
  if (text.charCodeAt(0) === 0xfeff) errors.push(`${rel}: UTF-8 BOM present`);
  const lines = text.split(/\r?\n/);
  let inFence = false;
  let fenceMarker = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fm = line.match(/^\s*(`{3,}|~{3,})/);
    if (fm) {
      if (!inFence) { inFence = true; fenceMarker = fm[1][0]; }
      else if (fm[1][0] === fenceMarker) { inFence = false; fenceMarker = ''; }
      continue;
    }
    if (inFence) continue;
    // Mask inline code spans so placeholder links inside them are not treated as live links.
    const scanLine = line.replace(/`[^`]*`/g, (s) => ' '.repeat(s.length));
    let m;
    linkRe.lastIndex = 0;
    while ((m = linkRe.exec(scanLine)) !== null) {
      let target = m[1].trim();
      if (!target) continue;
      // Remove optional markdown title: (path "title")
      const titleMatch = target.match(/^(.*?)\s+["'(].*$/);
      if (titleMatch && !target.startsWith('<')) target = titleMatch[1].trim();
      if (target.startsWith('<') && target.includes('>')) target = target.slice(1, target.indexOf('>'));
      if (/^(https?:|mailto:)/i.test(target)) { linkCount++; addExternal(target, file); continue; }
      if (target.startsWith('#')) continue;
      linkCount++;
      const hashAt = target.indexOf('#');
      let rawPath = hashAt >= 0 ? target.slice(0, hashAt) : target;
      if (!rawPath) continue;
      try { rawPath = decodeURIComponent(rawPath); } catch {}
      const dest = path.resolve(path.dirname(file), rawPath);
      if (!fs.existsSync(dest)) errors.push(`${rel}:${i + 1}: missing relative link -> ${target}`);
    }
  }
  if (inFence) errors.push(`${rel}: unclosed fenced code block`);
}


async function checkUrl(url) {
  let last = { ok: false, status: 0, error: 'no attempt' };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 20000);
    try {
      const res = await fetch(url, { redirect: 'follow', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 HVX-KB-link-check/0.1' } });
      if (res.body) { try { await res.body.cancel(); } catch {} }
      return { ok: res.ok, status: res.status, final: res.url };
    } catch (e) {
      last = { ok: false, status: 0, error: String(e?.message || e) + (e?.cause?.code ? ' (' + e.cause.code + ')' : '') };
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    } finally { clearTimeout(timer); }
  }
  return last;
}

async function runLimited(items, limit, fn) {
  let i = 0; const out = [];
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}

let linkResults = [];
if (online) {
  const urls = [...external.keys()];
  process.stdout.write(`Checking ${urls.length} unique external URLs...\n`);
  linkResults = await runLimited(urls, 3, async (u) => ({ url: u, ...(await checkUrl(u)) }));
  for (const r of linkResults) {
    const refs = [...external.get(r.url)].slice(0, 4).join(', ');
    if (!r.ok) errors.push(`HTTP ${r.status}${r.error ? ' ' + r.error : ''}: ${r.url} (in ${refs})`);
    else if (verbose) console.log(`OK ${r.status} ${r.url}`);
  }
}

console.log(`Checked ${files.length} Markdown files; ${linkCount} links; ${external.size} unique external URLs.`);
for (const w of warnings) console.log(`WARN ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(errors.length ? `FAIL: ${errors.length} error(s)` : 'PASS: structure/link checks passed');
process.exitCode = errors.length ? 1 : 0;