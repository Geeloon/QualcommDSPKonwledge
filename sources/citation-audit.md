# 引用审计（Citation Audit）

> 自动生成：2026-12-17 ｜ 生成器：`scripts/build-citation-audit.mjs` ｜ 扫描 24 个 Markdown 文件
> 目的：列出正文实际引用的每个官方文档页面，以及被多少个文档引用。链接核验结果见 [../reports/link-check-v0.1.txt](../reports/link-check-v0.1.txt)。

本页是引用清单，不是证据分级；每条结论的证据等级以正文标记为准。官方页面标题来自 Qualcomm 文档索引（Hexagon LLVM Tools 23.0，revision AB）。

## 1. 概览

| 类别 | 不重复页面数 | 说明 |
|---|---:|---|
| Qualcomm 官方主题页 | 71 | 全部来自 80-N3040-23 文档集 |
| 文档集首页 / 索引 / 其他官方入口 | 12 | 首页与导航入口 |
| LLVM 公开 issue | 6 | E3 线索，未本地复现 |

## 2. Qualcomm 官方主题页（按被引用文档数降序）

| 官方页面 | 所属文档 | 被多少文档引用 | 链接 |
|---|---|---:|---|
| Avoid scatter/gather stalls | Hexagon V85 HVX Programmer’s Reference Manual | 9 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html) |
| Slot/resource/latency summary | Hexagon V85 HVX Programmer’s Reference Manual | 9 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html) |
| HVX PMU events | Hexagon V85 HVX Programmer’s Reference Manual | 6 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html) |
| Vector compute instructions | Hexagon V85 HVX Programmer’s Reference Manual | 6 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html) |
| HVX and floating-point code generation | LLVM C/C++ Compiler User Guide | 6 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html) |
| Verify the section assignment | LLVM C/C++ Compiler User Guide | 6 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html) |
| Store - unaligned | Hexagon V85 HVX Programmer’s Reference Manual | 5 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html) |
| Vector predicate registers | Hexagon V85 HVX Programmer’s Reference Manual | 5 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html) |
| Restrictions | LLVM C/C++ Compiler User Guide | 5 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html) |
| Optional HVX Stalls tab | Profiler User Guide | 5 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html) |
| Hexagon V85 HVX Programmer’s Reference Manual | Hexagon V85 HVX Programmer’s Reference Manual | 4 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html) |
| IEEE converts | Hexagon V85 HVX Programmer’s Reference Manual | 4 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html) |
| Packet statistics files | Simulator User Guide | 4 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html) |
| power_vector_unit() | Standalone Application User Guide | 4 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html) |
| Avoid scatter/gather stalls | Hexagon V75 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-memory.html) |
| Slot/resource/latency summary | Hexagon V75 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html) |
| Store - unaligned | Hexagon V75 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-instruction-set.html) |
| Vector compute instructions | Hexagon V75 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html) |
| HVX Revision history | Hexagon V85 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html) |
| Store - unaligned | Hexagon V85 HVX Programmer’s Reference Manual | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html) |
| Avoid using inline assembly | LLVM C/C++ Compiler User Guide | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html) |
| LLVM C/C++ Compiler User Guide | LLVM C/C++ Compiler User Guide | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-vb419-8988_llvm_ccpp_compiler_user_guide.html) |
| Predefined symbols for HVX coprocessor versions | LLVM C/C++ Compiler User Guide | 3 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html) |
| gprof Profiler User Guide | gprof Profiler User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-29_gprof_profiler_user_guide.html) |
| Hexagon V75 HVX Programmer’s Reference Manual | Hexagon V75 HVX Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-58_v75_hvx_prm.html) |
| Vector predicate registers | Hexagon V75 HVX Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-registers.html) |
| Hexagon V79 HVX Programmer’s Reference Manual | Hexagon V79 HVX Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-61_v79_hvx_prm.html) |
| Hexagon V81 HVX Programmer’s Reference Manual | Hexagon V81 HVX Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-63_v81_hvx_prm.html) |
| Hexagon V83 HVX Programmer’s Reference Manual | Hexagon V83 HVX Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-70_v83_hvx_prm.html) |
| Atomics | Hexagon V85 Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html) |
| Instruction pipeline | Hexagon V85 Programmer’s Reference Manual | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html) |
| LLDB Debugger User Guide | LLDB Debugger User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-31_lldb_debugger_user_guide.html) |
| Attributes | LLVM C/C++ Compiler User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/attributes.html) |
| Constraint modifiers | LLVM C/C++ Compiler User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/inline-assembly-language.html) |
| Profiler User Guide | Profiler User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-10_profiler_user_guide.html) |
| Handling recursive and indeterminate functions | Resource Analyzer User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-the-analyzer.html) |
| Resource Analyzer User Guide | Resource Analyzer User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-21_resource_analyzer_user_guide.html) |
| Simulator User Guide | Simulator User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1787_simulator_user_guide.html) |
| Trace32 User Guide | Trace32 User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-28_trace32_user_guide.html) |
| Utilities User Guide | Utilities User Guide | 2 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1588_utilities_user_guide.html) |
| Application Binary Interface User Guide | Application Binary Interface User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-23_application_binary_interface_user_guide.html) |
| Heap allocation | Application Binary Interface User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/data-types.html) |
| HVX Calling Conventions for vXi1 Call Operands | Application Binary Interface User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/parameter-passing.html) |
| Profiling accuracy | gprof Profiler User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/gprof-profiler-ug-use-the-profiler.html) |
| HVX PMU events | Hexagon V75 HVX Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-pmu-events.html) |
| Atomic operations | Hexagon V75 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-prm-memory.html) |
| Hexagon V75 Programmer’s Reference Manual | Hexagon V75 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-57_v75_prm.html) |
| Vector shift words with truncate and pack | Hexagon V75 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/instruction-set.html) |
| HVX Revision history | Hexagon V79 HVX Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/hvx-revision.html) |
| HVX Revision history | Hexagon V81 HVX Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/src_hvx-revision.html) |
| HVX Revision history | Hexagon V83 HVX Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-70_v83_hvx_prm_src_hvx-revision.html) |
| Code | Hexagon V85 HMX Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/llama_fp16_basic_example.html) |
| Duplex instructions | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html) |
| Exceptions | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_program-flow.html) |
| Hexagon V85 Programmer’s Reference Manual | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-71_v85_prm.html) |
| UPMUCNT registers | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_registers.html) |
| V85 processor event symbols | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_pmu-events.html) |
| Vector shift words with truncate and pack | Hexagon V85 Programmer’s Reference Manual | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html) |
| Check for debug symbols | LLDB Debugger User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/troubleshooting.html) |
| Miscellaneous commands | LLDB Debugger User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-debugger.html) |
| Execute program | LLVM C/C++ Compiler User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/get-started.html) |
| Documentation | Picolibc User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/picolibc-h2.html) |
| View the profile report file | Profiler User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/profiler-ug-use-the-profiler.html) |
| Qualcomm Hexagon Development Tools Overview | Qualcomm Hexagon Development Tools Overview | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1288_development_tools_overview.html) |
| Limitations | Resource Analyzer User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/resource-analyzer-ug-overview.html) |
| hexagon_buffer_inv() | Simulator User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/cache-interface.html) |
| hexagon_sim_read_pcycles() | Simulator User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/timer-interface.html) |
| Parameters | Standalone Application User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/build-procedure.html) |
| Standalone Application User Guide | Standalone Application User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-2286_standalone_application_user_guide.html) |
| Running the debugger without the GUI | Trace32 User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-trace32.html) |
| Options | Utilities User Guide | 1 | [打开](https://docs.qualcomm.com/doc/80-N3040-23/topic/object-file-viewer.html) |

## 3. 文档集首页与其他官方入口

| 入口 | 被多少文档引用 |
|---|---:|
| <https://docs.qualcomm.com/doc/80-N3040-23/> | 4 |
| <https://docs.qualcomm.com/nav/home/htp_vtcm_sharing.html?product=924033590759186372&version=2.52.0> | 1 |
| <https://docs.qualcomm.com/bundle/publicresource/80-N3040-23/topics/index.md> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/Introduction.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/resource_management.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/dsp_optimizations.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/index_itrace.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/index_qhl_hvx.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/index_examples.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_compute_res.html> | 1 |
| <https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_power.html> | 1 |
| <https://docs.qualcomm.com/doc/80-PD002-1/> | 1 |

## 4. LLVM 公开 issue（E3，未本地复现）

| Issue | 标题 | 上游状态（审计时） | 被引用文档数 |
|---|---|---|---:|
| [#252291](https://github.com/llvm/llvm-project/issues/252291) | [Hexagon] HVX llvm.minimum and llvm.maximumnum give wrong results for NaN | open | 2 |
| [#246036](https://github.com/llvm/llvm-project/issues/246036) | [Hexagon] Packetizer miscompiles an HVX spill followed by an aliasing scalar store | closed | 2 |
| [#245360](https://github.com/llvm/llvm-project/issues/245360) | [Hexagon] HVX vector copy loops become scalar memcpy libcalls (4x slowdown in an HVX kernel) | open | 2 |
| [#244148](https://github.com/llvm/llvm-project/issues/244148) | [Hexagon] HVX int-to-fp expansion (ExpandHvxIntToFp) loses the rounding carry into the exponent: (float)33554431 == 16777216.0f | open | 2 |
| [#212471](https://github.com/llvm/llvm-project/issues/212471) | [Hexagon][Driver] Target features (e.g. -mhvx) not forwarded to the external assembler with -fno-integrated-as | closed | 2 |
| [#204825](https://github.com/llvm/llvm-project/issues/204825) | [Hexagon] HVX `qf32` values are silently corrupted when spilled (qfloat extended state not preserved by the register allocator) | open | 2 |

## 5. 维护

- 本文件由脚本生成，不要手改；新增/删除引用后重跑 `node scripts/build-citation-audit.mjs`。
- 链接的 HTTP 可达性由 `node scripts/check-kb.mjs --online` 验证；官方页面的章节锚点是否仍匹配需结合文档 TOC 抽查。
- 未登记在正文或不在 80-N3040-23 的文档，不进入本表；其他外部来源见 [source-index.md](source-index.md)。
