# HVX 工程知识库 · 高通 Hexagon DSP

> 把 C++/Python 原型变成**可验证、可解释、可优化**的 HVX 实现。
> 版本：**v0.1 公开资料基线** ｜ 最后核验：2026-12-17 ｜ 证据级别：E1 官方文档 + E2 明确标注的推导；**尚无本地实测**。
> 验证：见 [VALIDATION.md](VALIDATION.md) 与 [reports/link-check-v0.1.txt](reports/link-check-v0.1.txt)。

## 先看这里

| 你要做什么 | 从这里开始 |
|---|---|
| 第一次接触本库 | 本页的“路线” → [决策指南](docs/07-decision-guides.md) → [架构](docs/01-hvx-architecture-and-model.md) |
| 手上有一个 C++/Python 原型 | [原型接收清单](checklists/prototype-intake.md) → [从原型到 HVX 工作流](docs/03-prototype-to-hvx-workflow.md) |
| 想用 L2 Fetch、VTCM 或优化访存 | [内存与数据流](docs/02-memory-l2fetch-vtcm.md) |
| 不知道该用哪条指令组合 | [指令组合与配方](docs/05-instruction-patterns.md) → [决策指南](docs/07-decision-guides.md) |
| 结果不对、崩溃或性能差 | [调试手册](docs/04-debugging.md) → [已知问题库](docs/06-known-issues.md) |
| 记录一次实验 / 新增经验 | [实验模板](templates/experiment-record.md)、[贡献指南](CONTRIBUTING.md) |

## 当前状态（必读）

- **范围**：原生 Hexagon C/C++、HVX intrinsics、自动向量化与必要时汇编；重点覆盖 VMEM、L2FETCH、VTCM、指令组合、验证、调试和问题沉淀。HMX/HLX、QNN 算子集成不在 v0.1 正文。
- **主要依据**：[Hexagon V85 HVX Programmer’s Reference Manual](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html) 与 [Hexagon LLVM Tools 23.0](https://docs.qualcomm.com/doc/80-N3040-23/) 文档；跨版本处对照 V75 并标注。
- **还没有**：具体目标 SoC/HVX 代际、SDK/LLVM 版本、真机或模拟器。没有安装 Hexagon 工具链，因此 **v0.1 没有编译或性能实测数据**；所有“候选/最优”说法都待目标机验证。
- 公开基线见 [target-profiles/PUBLIC-BASELINE.md](target-profiles/PUBLIC-BASELINE.md)。开工前请复制 [target profile 模板](templates/target-profile.md) 填真实目标。
- 证据规则见 [docs/00-evidence-and-style.md](docs/00-evidence-and-style.md)。**E1 官方文档 / E2 有依据推导 / E3 公开线索 / E4 本地实测** 四类绝不混写。

## 推荐路线

1. **立范围和契约**：确定要优化的一个热路径；完成 [原型接收清单](checklists/prototype-intake.md) 与目标档案。
2. **拿到基线**：可运行的标量参考 + golden 用例；先试编译器自动向量化并看 remarks（默认关闭，需显式打开）。
3. **设计数据路径**：先决定对齐/布局/tile/VTCM/L2FETCH，再选指令；见 [02 内存](docs/02-memory-l2fetch-vtcm.md)。
4. **选实现路线**：已有库 → 自动向量化 → intrinsics → 独立汇编；不要默认手写 intrinsics 更快。
5. **写小内核并验证**：对照 golden，覆盖尾块/极值；按 [kernel-review 清单](checklists/kernel-review.md) 审查。
6. **测量与定位**：正确性通过后才比较性能；按 [benchmark 协议](checklists/benchmark-protocol.md) 记录，按 [调试手册](docs/04-debugging.md) 排查。
7. **沉淀**：配方进 [05](docs/05-instruction-patterns.md)，问题进 [06](docs/06-known-issues.md)，实测进 `experiments/`。

完整展开见 [03-prototype-to-hvx-workflow.md](docs/03-prototype-to-hvx-workflow.md)。

## 文档地图

| 文档 | 内容 |
|---|---|
| [00 范围、证据等级与写作约定](docs/00-evidence-and-style.md) | 本库怎么判断事实、怎么写结论 |
| [01 HVX 架构与执行模型](docs/01-hvx-architecture-and-model.md) | 向量上下文/寄存器/谓词、VLIW 资源与延迟、版本差异 |
| [02 内存、L2FETCH 与 VTCM](docs/02-memory-l2fetch-vtcm.md) | 对齐、VMEM/VMEMU、VTCM、scatter/gather、cache、预取决策 |
| [03 从原型到 HVX 的工作流](docs/03-prototype-to-hvx-workflow.md) | 编译器 flags、intrinsics、自动向量化、端到端步骤 |
| [04 调试手册](docs/04-debugging.md) | 按现象的排查树、工具、PMU、测量陷阱 |
| [05 指令组合与优化配方](docs/05-instruction-patterns.md) | 候选指令序列、资源约束、正确性陷阱、比较方法 |
| [06 已知问题库](docs/06-known-issues.md) | 官方约束陷阱与公开问题种子（未本地复现） |
| [07 决策指南](docs/07-decision-guides.md) | 拿到原型后先问什么、选哪条路 |
| [08 术语表](docs/08-glossary.md) | 术语速查与官方出处 |

## 可复用资产

- **清单**：[prototype-intake](checklists/prototype-intake.md) · [kernel-review](checklists/kernel-review.md) · [benchmark-protocol](checklists/benchmark-protocol.md)
- **模板**：[目标平台](templates/target-profile.md) · [配方卡](templates/pattern-card.md) · [问题卡](templates/issue-card.md) · [实验记录](templates/experiment-record.md)
- **来源**：[source-index.md](sources/source-index.md)（官方与补充来源索引） · [citation-audit.md](sources/citation-audit.md)（71 个官方主题页的逐页引用审计） · [research/06-public-sources.md](research/06-public-sources.md)（SDK/LLVM/示例补充来源的详细核验笔记）
- **实验目录**：[experiments/README.md](experiments/README.md)（v0.1 时为空，等待真实目标）
- **校验**：`node scripts/check-kb.mjs`（结构与相对链接）；`node scripts/check-kb.mjs --online`（同时核验外链）；`node scripts/check-anchors.mjs`（官方文档锚点）；`node scripts/build-citation-audit.mjs`（重建引用审计）
- **验证记录**：[VALIDATION.md](VALIDATION.md) · [reports/link-check-v0.1.txt](reports/link-check-v0.1.txt)
- **维护**：[CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## 先记住的十条硬规则（版本与来源详见各文档）

1. **必须绑定版本**：V85 的文档事实不能默认为 V75/V79/V81/V83 同样成立。
2. **自动向量化默认关闭**：仅 `-O2` 不够；需 `-fvectorize`，并开启 `-mhvx`、明确 `-mhvx-length`；用 `-Rpass*` 看是否命中。
3. **先 intrinsics，后汇编**：官方建议需要特定指令时优先 intrinsic；更不推荐把 inline asm 塞进 C 代码。
4. **VMEM 直接访 L2，不走 L1D**：VMEM store 后再读同一地址会有明显等待；文档建议中间约 15 packets 工作。
5. **普通 VMEM 未对齐会忽略地址低位**：要未对齐就用 VMEMU，但它会多次访问 L2；padding/重排往往更划算。
6. **L2FETCH 是带条件的**：文档称通常 <8 KB、在使用前至少数百 cycle 发出；太早会被逐出。pad 数据也要预取。
7. **VTCM 用于 scratch 与 scatter/gather**：gather/scatter 必须在 VTCM 且受页边界等约束；容量实现定义。
8. **`:nt` 只用于最后使用的数据**；标量要读 VMEM 结果时，先 DCFETCH 并留约 30 cycles。
9. **VLIW 资源和依赖是第一等约束**：指令包不能超额订阅资源；注意 early source 和 accumulator stall，优先让编译器调度 intrinsics。
10. **没有正确性就没有性能**：先 golden/边界测试；所有性能结论须带环境、flags、输入、测量方法与原始数据。

> 每条规则的完整上下文、官方原文链接和限定条件在主文档里；不要只照抄本表。

## 目录

```text
docs/             主题文档 00–08
checklists/       工作清单
templates/        目标档案/配方/问题/实验模板
target-profiles/  公开基线与（后续的）真实目标档案
experiments/      可复现实验（v0.1 尚无）
sources/          来源索引、引用审计与逐页引用清单
research/         补充来源的详细核验笔记（已并入 source-index）
reports/          链接核验原始输出
scripts/          check-kb.mjs、build-citation-audit.mjs
VALIDATION.md     v0.1 已执行的验证、结果与未验证项
```

## 已知限制与下一步

- 需要你的目标：SoC/HVX 代际、SDK/LLVM 版本、能否使用真机/模拟器/Profiler、首个真实原型。填到目标档案后，按 03 完成第一个试点，才把内容升级为 E4。
- V79/V81/V83 文档尚未系统整理；跨代差异待补。
- 目前所有 pattern 都是“有官方依据的候选”，不是实测最优；成功/失败实验都要长期积累。
- 外部来源核验与研究现状：见 [sources/source-index.md](sources/source-index.md)、[sources/citation-audit.md](sources/citation-audit.md) 与 [research/06-public-sources.md](research/06-public-sources.md)。

## 快速自检

```powershell
node scripts/check-kb.mjs
# 需要验证外链时：
node scripts/check-kb.mjs --online
```