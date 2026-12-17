# 07 决策指南：拿到原型后先问什么

> 版本：v0.1 ｜ 最新核验：2026-12-17 ｜ 证据：E1（官方文档）+ E2（工程判断，已标明）
> 这是入口页。机制和完整清单见 01–06；本页只给“下一步该去哪”。没有目标机数据时，所有“预计收益”都只是假设。

## 1. 先决定是否值得优化这个算子

1. **找出热路径**：用测量确定哪个 kernel 占了多少端到端时间；不要从“看起来适合 SIMD”的代码开始。
2. **算收益上限**：若该 kernel 只占总时间 p，理想加速也最多约 1/(1−p) 倍（Amdahl 上界，E2 工程常识）。先确认 p 值得做。
3. **确认并行形态**：有规则的逐元素/归约/点积/卷积等数据并行；如果随机访问占主导，先看 [内存文档](02-memory-l2fetch-vtcm.md) 的 VTCM 与 scatter/gather 是否可行。
4. **确认基线**：标量参考和编译器自动向量化都先可运行、可测量。
5. **确认工具链**：具体 HVX 代际与编译参数未定时，先补齐 [目标档案](../target-profiles/PUBLIC-BASELINE.md)，不要盲编。

如果不满足，先补齐测量/契约/数据布局，不要直接写 intrinsics。完整清单：[prototype-intake.md](../checklists/prototype-intake.md)。

## 2. 选实现路线：从便宜到昂贵

| 你的情况 | 先试 | 理由与证据 |
|---|---|---|
| 已有库/算子能满足语义、性能和集成约束 | **先用库，做基线** | 重写只有在能证明更快或必须定制时才值得（E2）。 |
| 规则循环，简单整数/位运算/加载/存储 | **编译器自动向量化** | 文档说明 HVX 自动向量化默认关闭；用 `-fvectorize` 打开，且需 `-mhvx` 与明确的 `-mhvx-length`。见 [自动向量化](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)。 |
| 自动向量化未命中，或需要控制布局/谓词/特殊指令 | **HVX intrinsics** | 官方文档建议需要特定指令时优先用 compiler intrinsic；intrinsics 更可移植。见 [Coding practices § Avoid using inline assembly](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#avoid-using-inline-assembly)。 |
| intrinsics 无法表达/表达不佳，且已有明确汇编级理由 | **独立汇编函数**，由 C/C++ 调用 | 官方更反对在 C 文件中塞 inline asm：难写对、难调试、不可移植。 |
| 数据随机查找/非连续访问、或工作集需要确定性驻留 | **先改数据路径**：VTCM / scatter-gather / 重排，再选 compute | VTCM 与 scatter/gather 是独立机制；见 [内存文档](02-memory-l2fetch-vtcm.md)。 |

**自动向量化先行的理由**：文档给出 `-Rpass=loop-vectorize`、`-Rpass-missed=loop-vectorize`、`-Rpass-analysis=loop-vectorize` 来检查命中/失败原因，而且说明它会生成运行时别名检查、未对齐访问与标量尾巴。先看这些反馈再决定是否需要手写。

需要注意的两点：

- 自动向量化的文档同时写了“支持浮点标量向量化到 HVX 等价类型”，而同一文档的 Programming considerations 又写“Floating-point types cannot be vectorized”。**这是官方文档内部的表述不一致/可能带条件**，应视为待目标工具链确认项，不能无条件转述。
- 自动向量化默认关闭：仅开优化级别不够；`-fvectorize` + `-mhvx` + `-mhvx-length` 都要检查。详见 [工作流](03-prototype-to-hvx-workflow.md)。

## 3. 数据路径的六个快速判断

| 你看到的现象/结构 | 先看什么 | 依据 |
|---|---|---|
| 数据是连续、按 tile/行被复用，准备计算前还在等它 | L2FETCH，通常 <8 KB；提前“数百 cycle”但要避免过早被逐出 | [V85 L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch) |
| 指针/数据不按向量对齐 | 优先 padding/布局对齐；VMEMU 会多次访问 L2 并用 permute 对齐，成本高 | [Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data) |
| 需要随机查表/非连续地址访问 | VTCM + scatter/gather；确认整个区域在 VTCM 且不跨页 | [Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#scatter-and-gather) |
| 刚 VMEM store，又马上 VMEM load 同一地址 | 避免；文档称 store 完全到 L2 前 load 会等，建议中间约有 15 packets 的工作 | [Avoid store to load stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-store-to-load-stalls) |
| VMEM 写完后标量马上读 | 先 DCFETCH 数据到 L1，并留至少约 30 cycles | [Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data) |
| 最后一次读/写这份数据 | 考虑 `:nt`（nontemporal）提示 | [Use nontemporal for final data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-nontemporal-for-final-data) |

还有一条更大的原则：**减少 VMEM 次数**。寄存器里的数据比内存便宜；能在 VRF 中完成的中间结果不要落回内存。见 [Minimize VMEM access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#minimize-vmem-access)。

## 4. 性能排查的先后顺序

1. **正确性**：golden/边界用例失败时停止性能比较。
2. **划边界**：只算 kernel；是否包含拷贝、调用和同步？端到端与 kernel 分开。
3. **确认向量化了**：看编译器 remarks 与汇编；有没有意外标量化、额外 VMEMU、spill。
4. **查典型 hazard**：对齐、store-load、L2FETCH、scatter/gather、early source、accumulator；见 02 与 05。
5. **看证据**：Profiler / HVX PMU / HVX Stalls / Resource Analyzer；不是只凭体感。
6. **改结构**：布局/tiling、减少搬运、指令组合、并发/向量上下文，然后重做正确性门。

完整排查树：[04-debugging.md](04-debugging.md)；已知问题：[06-known-issues.md](06-known-issues.md)。

## 5. 版本与证据的硬门

- 文档事实必须对得上具体 HVX 代际。V85 结论不能无依据地用于 V75/V79/V81/V83。
- 无本地硬件的结论最多是“官方依据 + 候选”；只有目标上复现的才可写“实测”。
- 测量必须用 [benchmark-protocol.md](../checklists/benchmark-protocol.md)：固定环境/flags、正确性先行、区分冷热、重复统计。

## 6. 三条常见错误路线

1. **先写 intrinsics，最后才做标量参考** → 无法知道哪一步错了。先参考与测试向量。
2. **只凭 `-O3` 就认为已自动向量化** → 官方文档明确说默认关闭；必须显式开启并看 remarks。
3. **所有读都加 L2FETCH / 所有写都加 :nt** → 官方建议是带条件的；过早 L2FETCH 可能被逐出，`:nt` 只用于最后使用。

## 7. 关联

- 首次使用：[README](../README.md)
- 具体步骤：[03-prototype-to-hvx-workflow.md](03-prototype-to-hvx-workflow.md)
- 指令组合候选：[05-instruction-patterns.md](05-instruction-patterns.md)
