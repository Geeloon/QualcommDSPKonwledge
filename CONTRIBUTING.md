# 维护与贡献指南

这个知识库要持续变得可信，新增内容比“写更多”更重要的，是让每条记录**可追溯、可复核、可更新**。先读 [docs/00-evidence-and-style.md](docs/00-evidence-and-style.md)。

## 1. 新增/修改一篇主题文档

1. 在开头写清：状态、适用代际/SDK、最后核验日期、证据等级。
2. 关键事实附官方链接（链接到章节）；跨版本的地方写出两边的文档与差异。
3. 工程建议若来自推导，标 **E2**；只有本地实测才写 **E4**。
4. 写“待验证/空白”，不要为了完整而补猜测。
5. 运行 `node scripts/check-kb.mjs`；改了外部链接再运行 `node scripts/check-kb.mjs --online`。

## 2. 新增配方（Pattern）

复制 [templates/pattern-card.md](templates/pattern-card.md)。一个 pattern 应回答：适用/不适用、数据布局、候选序列、资源约束、正确性陷阱、怎么测。没有 benchmark 也可以登记为 `candidate`，但不要写“最优”。

首次验证后：把实验链接、对比结果和适用边界追加到 pattern，再在 [docs/05-instruction-patterns.md](docs/05-instruction-patterns.md) 索引。

## 3. 新增问题（Issue）

复制 [templates/issue-card.md](templates/issue-card.md)。规则：

- 先分清“官方文档明确写的行为/限制”与“可疑 bug”；
- 未复现不要写 confirmed/根因已证实；用“当前假设”；
- 记版本、flags、最小复现、绕过或修复、验证方式；
- 社区帖子只作为 E3 线索，要能追溯并复核；
- 已有 issue 更新状态与日期，不要重复建。把索引链接放入 [docs/06-known-issues.md](docs/06-known-issues.md)。

## 4. 新增实验（Experiment）

复制 [templates/experiment-record.md](templates/experiment-record.md) 到 `experiments/`。按 [checklists/benchmark-protocol.md](checklists/benchmark-protocol.md)：正确性先于性能；固定环境；报告分布和原始数据；负结果照记。

## 5. 新增来源

在 [sources/source-index.md](sources/source-index.md) 登记：源 ID、标题、发布者/文档号、URL、类型、覆盖主题、访问/核验日期、证据等级。

- 官方文档、头文件、工具链文档：E1；
- 官方示例/博客：按实际内容，通常 E1 或 E2；
- 社区/issue：E3，除非有本地复现；
- 不要大段复制原文档；只转述并保留来源。

## 6. 版本与改名

- 文档标题尽量稳定；互链用相对路径。
- 重要变化写入 [CHANGELOG.md](CHANGELOG.md)。
- 旧结论被推翻时不要静默删除：标 `deprecated` 并注明由什么替代。

## 7. 质量门（提交前）

- `node scripts/check-kb.mjs` 必须 PASS；新增/修改官方文档锚点时跑 `node scripts/check-anchors.mjs`；
- 新链接用 `--online` 验证，失败要么修复要么标注不可达；
- 无占位符被当成事实（如 `<...>` 未替换）；
- 不写未经证实的“最优”“已确认根因”“已实测”；
- 与现有文档链接互通：新文档至少被索引到一个入口（README / 07 / 06 / 05）。