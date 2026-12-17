#!/usr/bin/env node
// Build sources/citation-audit.md from links in the KB (official pages + issues).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scanFiles = [];
function walk(rel, out) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const r = path.join(rel, ent.name);
    if (ent.isDirectory()) walk(r, out);
    else if (ent.isFile() && ent.name.endsWith('.md')) out.push(r.replaceAll('\\', '/'));
  }
}
for (const d of ['docs', 'checklists', 'templates', 'target-profiles', 'sources', 'experiments']) walk(d, scanFiles);
for (const f of ['README.md', 'CONTRIBUTING.md', 'CHANGELOG.md']) if (fs.existsSync(path.join(root, f))) scanFiles.push(f);
scanFiles.push('sources/source-index.md');
const files = [...new Set(scanFiles)].filter((f) => f !== 'sources/citation-audit.md').sort();

const linkRe = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
const official = new Map(); // slug -> {slug, refs:Set<file>, urls:Set<string>}
const issues = new Map();
const other = new Map();
for (const f of files) {
  let inFence = false;
  for (const rawLine of fs.readFileSync(path.join(root, f), 'utf8').split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(rawLine)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const line = rawLine.replace(/`[^`]*`/g, (s) => ' '.repeat(s.length));
    let m; linkRe.lastIndex = 0;
    while ((m = linkRe.exec(line)) !== null) {
      let u = m[1].trim();
      if (u.startsWith('<') && u.includes('>')) u = u.slice(1, u.indexOf('>'));
      if (!/^https?:/i.test(u)) continue;
      u = u.split('#')[0];
      const sm = u.match(/\/doc\/80-N3040-23\/topic\/([^/?#]+\.html)$/);
      const gm = u.match(/^https:\/\/github\.com\/llvm\/llvm-project\/issues\/(\d+)$/);
      if (sm) {
        if (!official.has(sm[1])) official.set(sm[1], { slug: sm[1], refs: new Set(), urls: new Set() });
        official.get(sm[1]).refs.add(f);
        official.get(sm[1]).urls.add(u);
      } else if (gm) {
        if (!issues.has(gm[1])) issues.set(gm[1], { num: gm[1], refs: new Set(), url: u });
        issues.get(gm[1]).refs.add(f);
      } else if (u.includes('docs.qualcomm.com')) {
        if (!other.has(u)) other.set(u, new Set());
        other.get(u).add(f);
      }
    }
  }
}

const idx = JSON.parse(await (await fetch('https://docs.qualcomm.com/bundle/publicresource/80-N3040-23/topics/index.md')).text());
const titleBySlug = new Map();
function collect(nodes, rootTitle) {
  for (const n of nodes || []) {
    const rt = rootTitle || n.title;
    if (n.link) titleBySlug.set(n.link.split('#')[0], { title: n.title, root: rt });
    collect(n.children, rt);
  }
}
collect(idx.topics, '');

const issueMeta = new Map();
for (const [num] of issues) {
  try {
    const res = await fetch(`https://api.github.com/repos/llvm/llvm-project/issues/${num}`, { headers: { 'user-agent': 'HVX-KB-citation-audit', accept: 'application/vnd.github+json' } });
    if (res.ok) { const j = await res.json(); issueMeta.set(num, { title: j.title, state: j.state }); }
  } catch {}
}

// Captured 2026-12-17; fallback if the unauthenticated GitHub API is rate-limited.
const issueFallback = {
  '245360': { title: '[Hexagon] HVX vector copy loops become scalar memcpy libcalls (4x slowdown in an HVX kernel)', state: 'open' },
  '244148': { title: '[Hexagon] HVX int-to-fp expansion (ExpandHvxIntToFp) loses the rounding carry into the exponent: (float)33554431 == 16777216.0f', state: 'open' },
  '204825': { title: '[Hexagon] HVX qf32 values are silently corrupted when spilled (qfloat extended state not preserved by the register allocator)', state: 'open' },
  '252291': { title: '[Hexagon] HVX llvm.minimum and llvm.maximumnum give wrong results for NaN', state: 'open' },
  '246036': { title: '[Hexagon] Packetizer miscompiles an HVX spill followed by an aliasing scalar store', state: 'closed' },
  '212471': { title: '[Hexagon][Driver] Target features (e.g. -mhvx) not forwarded to the external assembler with -fno-integrated-as', state: 'closed' }
};
for (const [num] of issues) if (!issueMeta.has(num) && issueFallback[num]) issueMeta.set(num, issueFallback[num]);

const now = '2026-12-17';
const out = [];
out.push('# 引用审计（Citation Audit）');
out.push('');
out.push(`> 自动生成：${now} ｜ 生成器：\`scripts/build-citation-audit.mjs\` ｜ 扫描 ${files.length} 个 Markdown 文件`);
out.push('> 目的：列出正文实际引用的每个官方文档页面，以及被多少个文档引用。链接核验结果见 [../reports/link-check-v0.1.txt](../reports/link-check-v0.1.txt)。');
out.push('');
out.push('本页是引用清单，不是证据分级；每条结论的证据等级以正文标记为准。官方页面标题来自 Qualcomm 文档索引（Hexagon LLVM Tools 23.0，revision AB）。');
out.push('');
out.push('## 1. 概览');
out.push('');
out.push('| 类别 | 不重复页面数 | 说明 |');
out.push('|---|---:|---|');
out.push(`| Qualcomm 官方主题页 | ${official.size} | 全部来自 80-N3040-23 文档集 |`);
out.push(`| 文档集首页 / 索引 / 其他官方入口 | ${other.size} | 首页与导航入口 |`);
out.push(`| LLVM 公开 issue | ${issues.size} | E3 线索，未本地复现 |`);
out.push('');
out.push('## 2. Qualcomm 官方主题页（按被引用文档数降序）');
out.push('');
out.push('| 官方页面 | 所属文档 | 被多少文档引用 | 链接 |');
out.push('|---|---|---:|---|');
const offRows = [...official.values()].map((o) => { const meta = titleBySlug.get(o.slug) || { title: o.slug, root: '' }; return { ...o, title: meta.title, root: meta.root, count: o.refs.size }; }).sort((a, b) => b.count - a.count || a.root.localeCompare(b.root) || a.title.localeCompare(b.title));
for (const o of offRows) out.push(`| ${o.title.replaceAll('|', '\\|')} | ${o.root.replaceAll('|', '\\|')} | ${o.count} | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/${o.slug}) |`);
out.push('');
out.push('## 3. 文档集首页与其他官方入口');
out.push('');
out.push('| 入口 | 被多少文档引用 |');
out.push('|---|---:|');
for (const [u, refs] of [...other.entries()].sort((a, b) => b[1].size - a[1].size)) out.push(`| <${u}> | ${refs.size} |`);
out.push('');
out.push('## 4. LLVM 公开 issue（E3，未本地复现）');
out.push('');
out.push('| Issue | 标题 | 上游状态（审计时） | 被引用文档数 |');
out.push('|---|---|---|---:|');
for (const i of [...issues.values()].sort((a, b) => Number(b.num) - Number(a.num))) {
  const meta = issueMeta.get(i.num) || {};
  out.push(`| [#${i.num}](https://github.com/llvm/llvm-project/issues/${i.num}) | ${(meta.title || '(标题未取到，使用链接)').replaceAll('|', '\\|')} | ${meta.state || '未核验'} | ${i.refs.size} |`);
}
out.push('');
out.push('## 5. 维护');
out.push('');
out.push('- 本文件由脚本生成，不要手改；新增/删除引用后重跑 `node scripts/build-citation-audit.mjs`。');
out.push('- 链接的 HTTP 可达性由 `node scripts/check-kb.mjs --online` 验证；官方页面的章节锚点是否仍匹配需结合文档 TOC 抽查。');
out.push('- 未登记在正文或不在 80-N3040-23 的文档，不进入本表；其他外部来源见 [source-index.md](source-index.md)。');
out.push('');
const text = out.join('\n');
fs.writeFileSync(path.join(root, 'sources', 'citation-audit.md'), text, 'utf8');
console.log(`wrote sources/citation-audit.md: ${official.size} official topics, ${issues.size} issues, ${other.size} other official entries`);