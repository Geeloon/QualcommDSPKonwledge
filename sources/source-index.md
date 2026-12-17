# 来源索引（Source Index）

> 最后核验：2026-12-17（Asia/Shanghai）｜ 核验方式：实际抓取文档页面/Markdown 镜像。在线链接检查报告：[../reports/link-check-v0.1.txt](../reports/link-check-v0.1.txt)。
> 本页是主题入口；正文实际引用到的 71 个官方主题页与 6 个公开 issue 的计数和清单见 [citation-audit.md](citation-audit.md)。

## 0. 证据等级与使用规则

- **E1 官方**：Qualcomm/LLVM 官方文档页面、文档中直接给出的指令语义、限制、建议与示例。按对应版本使用。
- **E2 推导**：本库从 E1 组合出的工程建议；正文会标明“推导”。
- **E3 公开线索**：公开 issue/论坛/社区资料，未在本地复现。只能作排查线索。
- **E4 本地实测**：目标机/模拟器上可复现的结果；v0.1 尚无。
- 访问日期为 2026-12-17。网页可能更新；引用时同时保留章节名与文档版本（Hexagon LLVM Tools 23.0，revision AB；页面标注 Last Published: Dec 08, 2026）。

## 1. Qualcomm 官方：HVX Programmer’s Reference Manuals

| 来源 ID | 文档/章节 | 主要内容 | 链接 |
|---|---|---|---|
| Q-HVX85-PRM | Hexagon V85 HVX Programmer’s Reference Manual（总入口） | v0.1 主参考 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html) |
| Q-HVX85-INTRO | V85 HVX PRM — Introduction / SIMD coprocessor / HVX features | 向量长度、上下文、寄存器、计算模型 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html) |
| Q-HVX85-REV | V85 HVX PRM — HVX Revision history | V85 对比早期版本的官方修订信息 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html) |
| Q-HVX85-REG | V85 HVX PRM — Registers | VRF/谓词/寄存器对/GRF 传输 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html) |
| Q-HVX85-MEM | V85 HVX PRM — Memory | 对齐、VTCM、scatter/gather、cache、L2FETCH、性能规则 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html) |
| Q-HVX85-VINS | V85 HVX PRM — Vector instructions | VLIW 打包、资源/slot、load/store、延迟、累加器 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html) |
| Q-HVX85-FP | V85 HVX PRM — HVX floating point | HVX 浮点格式与语义 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html) |
| Q-HVX85-PMU | V85 HVX PRM — HVX PMU events | HVX 性能事件 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html) |
| Q-HVX85-QREF | V85 HVX PRM — HVX ISA quick reference | 指令速查 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html) |
| Q-HVX85-ISA | V85 HVX PRM — HVX instruction set | 逐条指令语义/语法 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html) |
| Q-HVX75-PRM | Hexagon V75 HVX Programmer’s Reference Manual（总入口） | 对照版本 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-58_v75_hvx_prm.html) |
| Q-HVX75-INTRO | V75 HVX PRM — Introduction | 对照 HVX 特性与上下文 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html) |
| Q-HVX75-REG | V75 HVX PRM — Registers | 对照寄存器/寄存器对规则 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-registers.html) |
| Q-HVX75-MEM | V75 HVX PRM — Memory | 对照内存系统、L2FETCH、scatter/gather | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-memory.html) |
| Q-HVX75-VINS | V75 HVX PRM — Vector instructions | 对照 VLIW/资源/延迟规则 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html) |
| Q-HVX75-PMU | V75 HVX PRM — HVX PMU events | 对照 PMU 事件 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-pmu-events.html) |
| Q-HVX75-ISA | V75 HVX PRM — HVX instruction set | 对照指令集 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-instruction-set.html) |

**说明**：V85 是 v0.1 的主参考；V75 只用于明确标注的对照。V79、V81、V83 的 PRM 入口见 [PUBLIC-BASELINE](../target-profiles/PUBLIC-BASELINE.md)，尚未完整整理。

### 1.1 标量 PRM 与各代入口（版本对照用）

| 文档 | 用途 | 链接 |
|---|---|---|
| Hexagon V85 Programmer’s Reference Manual | 标量指令/内存/寄存器/PMU；多篇正文引用（如 L2FETCH 位域、ABI 相关） | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-71_v85_prm.html) |
| Hexagon V75 Programmer’s Reference Manual | V75 对照 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-57_v75_prm.html) |
| Hexagon V79 HVX Programmer’s Reference Manual | 修订对照（当前仅引用 revision 页） | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-61_v79_hvx_prm.html) |
| Hexagon V81 HVX Programmer’s Reference Manual | 修订对照（当前仅引用 revision 页） | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-63_v81_hvx_prm.html) |
| Hexagon V83 HVX Programmer’s Reference Manual | 修订对照（当前仅引用 revision 页） | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-70_v83_hvx_prm.html) |

其余官方文档子页（ABI 的 data-types/parameter-passing、build-procedure、Picolibc H2、timer interface、object-file-viewer 等）由 [citation-audit.md](citation-audit.md) 自动列出，不再逐条赋来源 ID。

## 2. Qualcomm 官方：Hexagon LLVM Tools 23.0 文档集

文档集入口为 [Hexagon LLVM Tools 23.0](https://docs.qualcomm.com/doc/80-N3040-23/)。以下每个主题属于该文档集：

| 来源 ID | 文档/章节 | 主要内容 | 链接 |
|---|---|---|---|
| Q-LLVM-23 | Hexagon LLVM Tools 23.0 文档集（80-N3040-23，revision AB） | 工具链文档总入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1288_development_tools_overview.html) |
| Q-LLVM-GUIDE | LLVM C/C++ Compiler User Guide | 编译器选项与语言扩展 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-vb419-8988_llvm_ccpp_compiler_user_guide.html) |
| Q-LLVM-TOOLS | Use the compilers | 目标参数、HVX 模式、浮点选项 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html) |
| Q-LLVM-OPT | Code optimization | 自动向量化、软件流水、LTO、profile 驱动 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html) |
| Q-LLVM-PRACTICES | Coding practices | 循环计数、restrict、控制流、inline asm 等 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html) |
| Q-LLVM-LIBS | Libraries | HVX 类型/intrinsics/库支持 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html) |
| Q-LLVM-LANG | Language extensions | HVX 预定义宏与语言扩展 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html) |
| Q-LLVM-ASM | Inline assembly language | 内联汇编约束（有特殊必要时） | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/inline-assembly-language.html) |
| Q-LLVM-ATTR | Attributes | 函数/指针对齐、always_inline 等属性 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/attributes.html) |

## 3. Qualcomm 官方：调试、模拟器、运行与工具

| 来源 ID | 文档/章节 | 主要内容 | 链接 |
|---|---|---|---|
| Q-SIM-UG | Simulator User Guide | 模拟器入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1787_simulator_user_guide.html) |
| Q-SIM-USE | Use the simulator | 模拟器运行、trace、统计 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html) |
| Q-LLDB-UG | LLDB Debugger User Guide | 调试器入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-31_lldb_debugger_user_guide.html) |
| Q-PROFILER-UG | Profiler User Guide | Profiler 入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-10_profiler_user_guide.html) |
| Q-PROFILER-UI | Hexagon profiler user interface | PMU Events、Instructions、HVX Stalls 视图 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html) |
| Q-RESOURCE-UG | Resource Analyzer User Guide | 资源分析/静态分析入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-21_resource_analyzer_user_guide.html) |
| Q-GPROF | gprof Profiler User Guide | 采样/gprof 入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-29_gprof_profiler_user_guide.html) |
| Q-TRACE32 | Trace32 User Guide | 硬件调试入口 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-28_trace32_user_guide.html) |
| Q-STANDALONE | Standalone Application User Guide | standalone 构建与运行 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-2286_standalone_application_user_guide.html) |
| Q-RUNTIME | Runtime support library | 内存映射、cache 属性、HVX 单元获取/电源 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html) |
| Q-ABI | Application Binary Interface User Guide | ABI、向量调用约定 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-23_application_binary_interface_user_guide.html) |
| Q-UTILITIES | Utilities User Guide | objdump/ELF/DWARF 等工具 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1588_utilities_user_guide.html) |

## 4. 官方文档的在线入口与机器可读索引

- 文档集首页（HTML5 交互）：<https://docs.qualcomm.com/doc/80-N3040-23/>
- 文档集导航 JSON/Markdown 索引：<https://docs.qualcomm.com/bundle/publicresource/80-N3040-23/topics/index.md>
- 主题的 raw Markdown（当页面需要 JavaScript 渲染时）：把 `.../doc/80-N3040-23/topic/<slug>.html` 换成 `.../bundle/publicresource/80-N3040-23/topics/<slug>.md`。

## 5. 公开 issue 与补充来源

### 5.1 LLVM 公开 issue（E3，未本地复现；2026-12-17 核验）

| Issue | 标题 | 上游状态 |
|---|---|---|
| [#245360](https://github.com/llvm/llvm-project/issues/245360) | HVX vector copy loops become scalar memcpy libcalls (4x slowdown in an HVX kernel) | open |
| [#244148](https://github.com/llvm/llvm-project/issues/244148) | HVX int-to-fp expansion (ExpandHvxIntToFp) loses the rounding carry into the exponent | open |
| [#204825](https://github.com/llvm/llvm-project/issues/204825) | HVX `qf32` values silently corrupted when spilled | open |
| [#252291](https://github.com/llvm/llvm-project/issues/252291) | HVX llvm.minimum/maximumnum give wrong results for NaN | open |
| [#246036](https://github.com/llvm/llvm-project/issues/246036) | Packetizer miscompiles an HVX spill followed by an aliasing scalar store | closed（2026-12-02） |
| [#212471](https://github.com/llvm/llvm-project/issues/212471) | Target features not forwarded to external assembler with `-fno-integrated-as` | closed（2026-11-20） |

逐条分析见 [docs/06-known-issues.md](../docs/06-known-issues.md)。它们只是公开报告，未在本库复现，不能作为本环境已确认的缺陷。

### 5.2 补充官方/公开来源（核验日期：2026-12-17）

> 以下是主 PRM / LLVM Tools 23.0 之外的补充入口，详细核验记录（读取了哪些段落、限制、备用入口）见 [research/06-public-sources.md](../research/06-public-sources.md)。**语义仍以对应版本的 PRM/头文件为准**；这些来源很多面向旧版本（SDK 优化页引用 V68、Halide 支持到 V79、QEMU 文档指向 V79、HexagonSamples 面向 V81），不能直接当 V85 规范。

| 建议 ID | 来源（发布者） | 用途 / 限制 | 链接 |
|---|---|---|---|
| Q-SDK-OVERVIEW | Hexagon SDK overview（Qualcomm） | SDK 结构、cDSP/HVX unit、context、内存子系统 | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/Introduction.html) |
| Q-SDK-RESOURCE | Resource management（Qualcomm） | HVX context/OS 分配、VTCM 申请、L2 line locking | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/resource_management.html) |
| Q-SDK-OPT | DSP optimizations（Qualcomm） | SDK 的 packing/latency/software pipelining 等导读；**引用 V68 PRM，需与 V85 对照** | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/dsp_optimizations.html) |
| Q-SDK-ITRACE | itrace（Qualcomm） | HVX activity/HVX L2/L2 fetch 的 PMU 事件名与采集入口 | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/index_itrace.html) |
| Q-SDK-QHLHVX | Qualcomm Hexagon Libraries for HVX（Qualcomm） | QHMATH/QHBLAS/QHDSP 等 HVX 库；[QHLHub 源码](https://github.com/qualcomm/QHLHub) | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/index_qhl_hvx.html) |
| Q-SDK-EXAMPLES | Hexagon SDK examples（Qualcomm） | 官方示例索引/构建入口；未本地构建 | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/index_examples.html) |
| Q-SDK-VTCM-API | Compute resource manager — HAP_compute_res（Qualcomm） | VTCM 查询/申请/释放的 SDK API 入口 | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_compute_res.html) |
| Q-SDK-POWER | HAP_power APIs（Qualcomm） | HVX 上电/功耗请求入口 | [打开](https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_power.html) |
| Q-HALIDE-HVX | Halide for Hexagon Vector eXtensions (HVX) User Guide（Qualcomm，PDF） | 高层编程模型、DMA、VTCM/scatter-gather、对齐；文档列到 v79 | [入口](https://docs.qualcomm.com/doc/80-PD002-1/) |
| Q-GH-HEXAGON-SAMPLES | HexagonSamples（Qualcomm GitHub） | 官方 HVX 示例路线：自动向量化 / Mojo / Q6 intrinsics / QHL；README 面向 v81 | [打开](https://github.com/qualcomm/HexagonSamples) |
| Q-GH-HEX-TOOLCHAIN | toolchain_for_hexagon（Qualcomm GitHub） | 无 SDK 时构建开源 Hexagon 工具链的配方（README 级核验） | [打开](https://github.com/qualcomm/toolchain_for_hexagon) |
| L-CLANG-HEX-HEADERS | Clang Hexagon/HVX headers（LLVM Project） | 查 Q6_* intrinsic 名/签名与 HVX 类型；main 会变，应换 release tag/permalink | [hvx_hexagon_protos.h](https://github.com/llvm/llvm-project/blob/main/clang/lib/Headers/hvx_hexagon_protos.h) |
| L-LLVM-RELNOTES | LLVM 23.1.0 / Clang 23.1.0 Release Notes — Hexagon（LLVM Project） | 查新特性从哪个版本开始；是摘要不是规范 | [打开](https://releases.llvm.org/23.1.0/docs/ReleaseNotes.html#changes-to-the-hexagon-backend) |
| L-LLVM-HEX-ISSUES | llvm/llvm-project issues — backend:Hexagon（LLVM Project） | 上游 Hexagon bug 线索入口（E3）；用 label+HVX 关键词搜 | [打开](https://github.com/llvm/llvm-project/labels/backend%3AHexagon) |
| C-QEMU-HEX | Hexagon CPU architecture support（QEMU Project，社区 E3） | 无硬件时 QEMU 仿真路线与限制；HVX 仅 128 B，非官方规范 | [打开](https://qemu-project.gitlab.io/qemu/system/hexagon/emulation.html) |

**备用入口（未单列）**：QHLHub、qemu-hexagon-testing、Hexagon SDK manuals、Qualcomm Software Center、Halide HVX training、Ripple HVX Optimization Guide 等；其 URL 与核验程度见 [research/06-public-sources.md](../research/06-public-sources.md) §4。Ripple 指南是社区/概念参考（E3），不是规范。

**按问题找来源**：[research/06-public-sources.md](../research/06-public-sources.md) §2 有 L2FETCH / VTCM / intrinsics / 编译选项 / 指令组合 / PMU / 调试等主题的查表。

## 6. 维护规则

- 新来源先登记 ID 与 URL，再在正文引用；同类主题优先用官方原文。
- 删除/失效来源时在条目保留说明，而不是静默删除。
- v0.1 的链接核验结果：`node scripts/check-kb.mjs --online`。