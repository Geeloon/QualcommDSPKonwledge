# Changelog

## v0.1 — 2026-12-17 — 公开资料基线

建立第一版可用的 HVX 工程知识库。**没有真机、模拟器或 Hexagon 工具链的本地验证；因此所有性能相关推荐均是候选/待验证。**

### 加入

- 范围与证据规则、目标公开基线档案（无真实目标）。
- HVX 架构与执行模型、内存/L2FETCH/VTCM、编译器与原型到 HVX 工作流、调试、指令组合、已知问题。
- 决策指南、术语表、模板（目标档案/配方/问题/实验）、清单（原型接收/内核评审/基准协议）。
- 来源索引、逐页引用审计 [sources/citation-audit.md](sources/citation-audit.md)、补充来源核验笔记 [research/06-public-sources.md](research/06-public-sources.md)。
- 校验与验证：[VALIDATION.md](VALIDATION.md)、`reports/link-check-v0.1.txt`、`scripts/check-kb.mjs`、`scripts/build-citation-audit.mjs`。
- 2026-12-17 最终验证：28 个 Markdown、920 个链接、111 个唯一外部 URL；离线/在线检查 PASS；449 个官方文档章节锚点全部可由官方索引解析。
- 修复：45 个失效的 `v85-hvx-*` 锚点前缀（docs/05）和 1 个 glossary 锚点拼写；新增 `scripts/check-anchors.mjs`。
- 独立质量审查后修复：V85 revision history 与 V75→V85 差异的混用、gather 资源口径、来源计数、路线术语、halfword `vmpy` 资源措辞、默认向量长度三处矛盾记录；审查记录见 `research/review-notes.md`。

### 已知限制

- 未确定目标 SoC、HVX 代际、SDK/LLVM 版本，也未运行 Hexagon 工具链。
- V79/V81/V83 文档尚未系统整理。
- 已知问题库为公开来源种子（12 条 E1 文档约束 + 6 条 E3 LLVM issue），不是已复现的缺陷清单。
- 具体指令组合只给候选和对照方法，不能替代目标机基准。

### 下一步（待用户输入目标后）

- 填一份真实的目标平台档案；验证一个最小 kernel 的编译→运行→测量链路。
- 对第一个真实原型完成 intake → 基线 → 原实现 → 实验记录 → pattern/issue。
- 用目标机数据把候选升级为本地实测，并补版本差异。