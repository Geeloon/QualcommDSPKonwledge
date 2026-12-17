# v0.1 验证记录

> 核验日期：2026-12-17（Asia/Shanghai）｜ 范围：本工作区 `QualcommDSP` 的 v0.1 公开资料基线
> 结论：**结构与链接检查通过；没有本地编译、模拟器或硬件实测。** E4 仍为空。

## 1. 结果摘要

| 检查 | 结果 | 证据 |
|---|---|---|
| Markdown 相对链接、代码围栏、UTF-8 BOM | **PASS** — 扫描 28 个 Markdown，920 个链接；无缺链/未闭合围栏 | `node scripts/check-kb.mjs` |
| 外部链接 HTTP 可达性 | **PASS** — 111 个唯一外部 URL 全部 2xx；失败自动重试最多 3 次 | [reports/link-check-v0.1.txt](reports/link-check-v0.1.txt)、`--online` |
| 逐页引用审计 | 生成 — 71 个官方主题页、12 个其他官方入口、6 个公开 LLVM issue | [sources/citation-audit.md](sources/citation-audit.md)、`node scripts/build-citation-audit.mjs` |
| 官方文档章节锚点 | **PASS** — 449 个锚点链接全部能在官方文档索引中解析（0 unresolved） | `reports/anchor-check-v0.1.txt`、`node scripts/check-anchors.mjs` |
| 引用的 6 个 LLVM issue 元数据 | 2026-12-17 通过 GitHub REST 核对标题与状态：4 open、2 closed | 见 citation-audit §4 与 docs/06 §5 |
| 本地 Hexagon 工具链/模拟器/硬件测试 | **未执行** — 本机没有 hexagon-clang / hexagon-sim 等 | 不产生 E4 结论 |

## 2. 已执行的命令

```powershell
node scripts/check-kb.mjs
node scripts/check-kb.mjs --online
node scripts/build-citation-audit.mjs
node scripts/check-anchors.mjs
```

- 离线脚本检查：相对 Markdown 链接目标存在、围栏成对、无 UTF-8 BOM；跳过 `.git`/临时目录。
- 在线脚本抽取正文链接，去重后 GET（忽略片段），跟随重定向，最多 3 次尝试；输出保存在 `reports/link-check-v0.1.txt`。
- 引用审计读取官方文档索引中的标题与所属大文档，统计每页被多少个知识库文件引用；GitHub API 不可用时使用 2026-12-17 捕获的 issue 元数据回退。
- 锚点检查把正文中指向 `docs.qualcomm.com/doc/80-N3040-23/topic/...html#...` 的链接与该文档集导航索引里的 anchor 集合逐一对齐；首次运行发现 45 个带 `v85-hvx-` 前缀的失效锚点（集中于 05 的 V85 指令页链接）和 1 个 glossary 锚点拼写，均已改为索引中的真实 anchor 后复验通过。该检查基于索引，不等同于浏览器渲染测试。

## 3. 内容层面的校验

- `docs/01`–`06` 顶部均写明适用范围、证据等级以及“本版无本地实测”。
- 关键数值（例如 L2FETCH <8 KB、提前数百 cycle、store→load 约 15 packets、DCFETCH 后约 30 cycle、PMU 计数、带宽/延迟表）在正文中以官方文档条件转述，并标注“未本地复现”。
- 公开 issue 的编号、标题、状态已核对；issue 中的根因分析仍按 E3 处理，不写成本地确认。
- 文档内部矛盾（例如自动向量化对浮点的两种表述、`-mhvx=version` 列表缺项、默认向量长度表述、L2FETCH 的 V75 队列说明不一致、64 B 示例掩码）已列入各自的“待验证/待确认”，未擅自二选一。
- 当前没有真实目标 SoC/SDK 和输入基线；[target-profiles/PUBLIC-BASELINE.md](target-profiles/PUBLIC-BASELINE.md) 明确标为参考基线而非产品配置。

### 3.1 独立质量审查（2026-12-17）

第一轮完成后，另起独立 reviewer 做第二轮事实与一致性抽查（记录：[research/review-notes.md](research/review-notes.md)）：**0 BLOCKER、2 MAJOR、4 MINOR**。按审查结果完成修订：

- **MAJOR-1（已修）**：docs/01 §5、docs/05 §5 原先易把 V85 Rev AA 的 revision history 当成 V75→V85 的差异；现明确它是相对上一版 V83 的记录，V75 ISET 已有 signed `vnavg`、部分 `vmpa`/`vmps`/`vmpye`/`vmpyo` 形式，未做逐条 V75→V85 可用性矩阵。
- **MAJOR-2（已修）**：docs/02 §4.2/§7.3 的 gather 资源口径；现按 resource 表写 gather 本体 = load + shift/permute/multiply 之一，配对的 `.new` store 另占 store，并记录 Memory 散文与资源表的用词差异。
- **MINOR-1～4（已修）**：来源索引 69→71；prototype-intake 末档“内联汇编”→“独立汇编函数（由 C/C++ 调用）”；halfword `vmpy` 的两种资源按 ISET 分节注记区分；默认向量长度按文档三处措辞共同列为待确认。

另自动锚点检查曾发现 45 个错误的 `v85-hvx-*` 前缀和 1 个 glossary 拼写；修复后 449/449 通过（上文）。这些修改未改变“无本地编译/实测”的结论。

## 4. 未验证 / 不能据此声称的事

- **未编译任何 HVX 代码**；所有 C/intrinsics/汇编片段与命令模板来自官方文档或标注为骨架，未在本地 hexagon-clang 验证。
- **未在真机或 hexagon-sim 上运行**；无 cycle、吞吐、带宽或加速度的本地数据；没有“最优组合”的实测结论。
- 锚点已按官方导航索引自动核对（449/449），但仍未用浏览器逐条渲染确认；索引之外的锚点（例如 SDK 介绍页的 `Hexagon HVX unit`）因无法确认已去掉 fragment，只保留页面链接和章节文字。
- V79/V81/V83 的全文差异、具体 SoC 的 VTCM/context 配置、VTCM 分配路径、实际可用的编译器 flags 仍待目标档案补齐。
- supplementary sources（SDK/LLVM/GitHub/社区）是入口级核验，未逐条通读全部原文；详见 [research/06-public-sources.md](research/06-public-sources.md) 的核验深度说明。

## 5. 升级为 E4 的最小步骤

1. 填 [target-profiles/PUBLIC-BASELINE.md](target-profiles/PUBLIC-BASELINE.md) 的真实目标版本，另存一份目标档案。
2. 用 [checklists/prototype-intake.md](checklists/prototype-intake.md) 锁定一个原型、数值契约与 golden 用例。
3. 按 [docs/03](docs/03-prototype-to-hvx-workflow.md) 跑通编译→运行→测量，并记录到 `experiments/`。
4. 用 [debugging](docs/04-debugging.md) 与 [benchmark-protocol](checklists/benchmark-protocol.md) 验证结论后，才能把对应条目升级为 E4。

## 6. 限制与说明

- 本验证证明“文档链接结构、可核验的来源与流程框架可用”，**不证明**任何性能判断。
- 链接可能随时间变化；本报告只代表 2026-12-17 的访问结果。