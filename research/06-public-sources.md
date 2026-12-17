# 06 补充公开来源与可验证链接清单

> 状态：v0.1 ｜ 核验日期：2026-12-17（Asia/Shanghai） ｜ 证据等级：E1（官方）/ E3（社区） ｜ 范围：主 PRM 与 Hexagon LLVM Tools 23.0 之外的补充来源
> 配套：[00 证据与风格](../docs/00-evidence-and-style.md)、[来源索引](../sources/source-index.md)。本页来源已并入 source-index §5.2；本页保留完整核验记录、按问题找来源表与备用入口。

## 0. 先看结论

- **SDK 文档是最大补充**（Qualcomm Hexagon SDK 文档集 `80-77512-1`）。三篇优先：`resource_management`（VTCM 必须经 HAP Compute Resource Manager 显式申请；HVX context 由 OS 自动分配；L2 line locking 只对 signed PD 开放）、`dsp_optimizations`（HVX packing、latency、software pipelining、VTCM/lookup 等）、`itrace`（HVX activity / HVX L2 / L2 fetch 的 PMU 事件集）。
- **查 intrinsic 的名字与签名，先看 Clang 头**：`hvx_hexagon_protos.h` 是自动生成、带 `__HVX_ARCH__` 守卫的 `Q6_*` 宏集合；`hexagon_types.h` 定义 `HVX_Vector` / `HVX_VectorPair` 等类型。头文件只证明“存在与签名”，指令语义仍以 V85 HVX PRM 的 Intrinsics 表为准。
- **官方开源源码与示例已存在**：`qualcomm/HexagonSamples` 给出 4 条 HVX 路线（自动向量化 / Mojo / `Q6_*` intrinsics / QHL 库调用），`qualcomm/QHLHub` 有 HVX kernel 源码，`qualcomm/toolchain_for_hexagon` 是开源工具链配方（README 写明当前 pin LLVM 23.1.6 等）。它们是官方源码/示例，不是实测；本版未编译。
- **版本差异看 release notes**：LLVM 23.1.0 的 “Changes to the Hexagon Backend” 与 Clang 23.1.0 的 “Hexagon Support” 是最快的版本线索（如 v79+ 的 XQFloat、vselect/partial-reduction lowering、HVX predicate load/store、HVX caller-save remark pass；`-mhvx-ieee-fp` 会定义 `__HVX_IEEE_FP__`）。
- **issue 入口**：`llvm/llvm-project` 的 `backend:Hexagon` label。2026-12-17 经 GitHub Search API 快照：label 全状态 1427 条，label + HVX 273 条，open + label + HVX 11 条（数字会变）。E3，只能当排查线索。QEMU 的 Hexagon 文档是社区模拟器路线（128 B HVX；64 B 模式未实现），只能用来看限制，不能当官方规范。
- **边界**：本页只回答“去哪里查、哪条链接今天能打开、可信度如何”。不重复正文结论，没有本地编译/运行数据（E4 仍为空）；所有推荐理由都是编辑判断，不是性能结论。

## 1. 15 条建议来源（正式清单）

> 访问方式：`docs.qualcomm.com` 逐条 GET 浏览器 URL 与 Markdown 镜像（`/bundle/publicresource/<bundle>/topics/<slug>.md`）并读对应段落；GitHub 页面 + REST API（repo metadata、contents、search）核验；PDF 只核验 HTTP 200 与 `application/pdf`，未逐页通读。§1.1 写明每条读到了哪一层。状态 200 的原始检查均为本次会话实际请求结果，日期 2026-12-17。

| # | 建议 ID | 标题（发布者） | 类型 | 主 URL | 覆盖主题 | HTTP 2026-12-17 | 推荐与限制 |
|---|---|---|---|---|---|---|---|
| 1 | `Q-SDK-OVERVIEW` | Hexagon SDK overview（Qualcomm） | 官方文档 | [HTML §Hexagon HVX unit](https://docs.qualcomm.com/doc/80-77512-1/topic/Introduction.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/Introduction.md) | SDK 结构、cDSP/HVX unit、HVX context、内存子系统 | 200 | 推荐：SDK 入口。§Hexagon HVX unit 写明 HVX 是给 cDSP 增加 128 B 向量能力的协处理器，指令包先走标量流水线、再进 HVX Vector FIFO。 |
| 2 | `Q-SDK-RESOURCE` | Resource management（Qualcomm） | 官方文档 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/resource_management.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/resource_management.md) | HVX context 共享与切换成本、`qurt_hvx_get_units()`、VTCM 申请、L2 line locking | 200 | 推荐：SDK 侧资源规则。§HVX / §VTCM / §External memory and caches 三段明确：HVX context 由 OS 自动分配、VTCM 不是自动共享资源、L2 锁行只对 signed PD 开放。 |
| 3 | `Q-SDK-OPT` | DSP optimizations（Qualcomm） | 官方文档 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/dsp_optimizations.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/dsp_optimizations.md) | HVX packing rules、HVX latencies、software pipelining、byte manipulations、aligned/unaligned load/store、VTCM/lookup、float/qfloat | 200 | 推荐：SDK 的 HVX 优化导读。限制：多处规则引用的是 **V68** HVX PRM；不能据它单独下 V85 结论，须与 V85 PRM 对照。 |
| 4 | `Q-SDK-ITRACE` | itrace（Qualcomm） | 官方文档（性能分析工具） | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/index_itrace.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/index_itrace.md) | HVX activity 事件组（`HVX_ACTIVE`、`HVX_REG_ORDER`、`HVX_ACC_ORDER`、`HVX_VTCM_OUTSTANDING`、`HVX_LD_L2_OUTSTANDING`、`HVX_ST_L2_OUTSTANDING`、`HVX_ST_FULL`、`HVXST_VTCM_CONFLICT` 等）；HVX L2；L2 fetch（`L2FETCH_ACCESS`、`L2FETCH_MISS`、`L2FETCH_COMMAND`、`L2FETCH_COMMAND_KILLED`、`L2FETCH_COMMAND_OVERWRITE`） | 200 | 推荐：SDK 的 PMU 事件名与采集入口（§HVX activity、§HVX L2、§L2 fetch）。限制：这是工具侧事件名，不是指令语义；没有目标机数据仍不能下性能结论。 |
| 5 | `Q-SDK-QHLHVX` | Qualcomm Hexagon Libraries for HVX（Qualcomm） | 官方库文档/示例 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/index_qhl_hvx.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/index_qhl_hvx.md) · [QHLHub 源码](https://github.com/qualcomm/QHLHub) | QHMATH/QHBLAS/QHDSP 的 HVX 函数、命名约定；v66+，浮点库 v68+；多数实现为 C + intrinsics | 200 | 推荐：看“官方用 HVX intrinsics 写过的 kernel”与库 API。限制：库 API 不是指令规范；源码未在本地编译。 |
| 6 | `Q-SDK-EXAMPLES` | Hexagon SDK examples（Qualcomm） | 官方示例 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/index_examples.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/index_examples.md) | 示例索引与 walkthrough；`qhl_hvx` 示例调用 `qhblas_hvx_*` / `qhdsp_hvx_*`；示例设计为 simulator 与 target 都能跑 | 200 | 推荐：先看官方示例结构与构建入口。限制：本版无 SDK、未实际构建/运行。 |
| 7 | `Q-SDK-VTCM-API` | Compute resource manager — HAP_compute_res（Qualcomm） | 官方 API 文档 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_compute_res.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/index_HAP_compute_res.md) | `HAP_compute_res_attr_set_vtcm_param`、`HAP_compute_res_attr_get_vtcm_ptr`、`HAP_compute_res_query_VTCM`、acquire/release、serialize、cache mode | 200 | 推荐：SDK 客户端申请/查询 VTCM 的 API 入口（§Resource management 指向它）。边界：HTP/QNN 侧的 VTCM sharing 仍不在本版范围（见 [docs/02](../docs/02-memory-l2fetch-vtcm.md)）。 |
| 8 | `Q-SDK-POWER` | HAP_power APIs（Qualcomm） | 官方 API 文档 | [HTML](https://docs.qualcomm.com/doc/80-77512-1/topic/index_HAP_power.html) · [MD](https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/index_HAP_power.md) | `HVX_power_request` / `HVX_power_release`、`HAP_power_hvx_payload`、`HAP_power_set_HVX` 枚举、DCVS/sleep latency | 200 | 推荐：查 HVX 上电/功耗请求的 SDK 入口，记录性能条件时用。限制：与 standalone 的 `SIM_ACQUIRE_HVX` 是不同路径；不是性能结论。 |
| 9 | `Q-HALIDE-HVX` | Halide for Hexagon Vector eXtensions (HVX) User Guide — Halide for HVX 2.6（Qualcomm） | 官方编程指南（PDF） | [PDF (80-PD002-1 Rev F)](https://docs.qualcomm.com/bundle/publicresource/80-PD002-1_REV_F_Halide_for_Qualcomm_Hexagon_Vector_Extensions__HVX__User_Guide.pdf) · [文档入口](https://docs.qualcomm.com/doc/80-PD002-1/) | Halide HVX 编程模型、User DMA、VTCM and scatter-gather、Alignment、Performance on HVX、autoscheduler；支持 v69/v73/v75/v79 | 200 | 推荐：高层编程模型与官方 HVX 对齐/访存经验；不是 C intrinsics 手册，且索引里没有 v85 支持。 |
| 10 | `Q-GH-HEXAGON-SAMPLES` | HexagonSamples（Qualcomm，GitHub qualcomm 组织） | 官方示例（源码） | [github.com/qualcomm/HexagonSamples](https://github.com/qualcomm/HexagonSamples) | 4 条 HVX 路线：`-fvectorize` 自动向量化、Mojo kernel、`Q6_*` intrinsics（calculator-hvx、matrix-hvx）、QHL `qhmath_hvx_sin_af`；全开源 clang/lld + qaic；目标 v81 | 200 | 推荐：目前最直接的官方 HVX 可编译示例。限制：README 自述（新仓库，2026-12-16 最新 push）；面向 v81、称 clang 22+；本版未编译。 |
| 11 | `Q-GH-HEX-TOOLCHAIN` | toolchain_for_hexagon（Qualcomm，GitHub qualcomm 组织） | 官方工具链配方 | [github.com/qualcomm/toolchain_for_hexagon](https://github.com/qualcomm/toolchain_for_hexagon) | 用开源组件构建 Hexagon cross toolchain；README pin LLVM 23.1.6、QEMU、musl、Linux、H2 等 | 200 | 推荐：没有 SDK 时的开源工具链路线。限制：README/脚本级核验，未实际构建。 |
| 12 | `L-CLANG-HEX-HEADERS` | Clang Hexagon/HVX 头：`hvx_hexagon_protos.h`、`hexagon_types.h`、`BuiltinsHexagon.td`（LLVM Project/Clang） | 工具链源码/头文件 | [hvx_hexagon_protos.h](https://github.com/llvm/llvm-project/blob/main/clang/lib/Headers/hvx_hexagon_protos.h) · [hexagon_types.h](https://github.com/llvm/llvm-project/blob/main/clang/lib/Headers/hexagon_types.h) · [BuiltinsHexagon.td](https://github.com/llvm/llvm-project/blob/main/clang/include/clang/Basic/BuiltinsHexagon.td) | `Q6_*` 宏与原型（自动生成）、`__HVX_ARCH__` 守卫、`HVX_Vector`/`HVX_VectorPair` 类型（128 B/64 B 条件定义）、`__HVX_LENGTH__`、Clang Hexagon builtin 定义 | 200 | 推荐：查 intrinsic 名字/签名的第一站。限制：`main` 分支会动，引用时用 release tag 或 permalink；头文件不是语义规范。 |
| 13 | `L-LLVM-RELNOTES` | LLVM 23.1.0 Release Notes — Changes to the Hexagon Backend；Clang 23.1.0 Release Notes — Hexagon Support（LLVM Project） | 工具链文档 | [LLVM](https://releases.llvm.org/23.1.0/docs/ReleaseNotes.html#changes-to-the-hexagon-backend) · [Clang](https://releases.llvm.org/23.1.0/tools/clang/docs/ReleaseNotes.html#hexagon-support) · [滚动 next](https://llvm.org/docs/ReleaseNotes.html#changes-to-the-hexagon-backend) | v79+ XQFloat；vselect/partial reduction lowering；HVX predicate load/store；HVX caller-save remark pass；`-mhvx-ieee-fp` → `__HVX_IEEE_FP__` | 200 | 推荐：确认“某特性从哪个版本起有”的最快入口。限制：release notes 是摘要，不是规范；滚动页会变。 |
| 14 | `L-LLVM-HEX-ISSUES` | llvm/llvm-project issues — label `backend:Hexagon`（LLVM Project） | issue 入口 | [label](https://github.com/llvm/llvm-project/labels/backend%3AHexagon) · [issues 查询](https://github.com/llvm/llvm-project/issues?q=label%3A%22backend%3AHexagon%22) · [加 HVX 关键词](https://github.com/llvm/llvm-project/issues?q=label%3A%22backend%3AHexagon%22+HVX) | 上游 Hexagon backend 缺陷/回归入口；公开 issue 线索（E3） | 200 | 推荐：查已知问题先搜这里。快照（Search API，2026-12-17）：label 1427 条（全状态）/ 含 HVX 273 条 / open + HVX 11 条。限制：issue 作者结论未在本地复现，不能当根因。 |
| 15 | `C-QEMU-HEX` | Hexagon CPU architecture support（QEMU Project，社区文档） | 社区/仿真器文档（E3） | [qemu-project.gitlab.io …/system/hexagon/emulation.html](https://qemu-project.gitlab.io/qemu/system/hexagon/emulation.html) | QEMU 的 Hexagon system emulation；HVX 只实现 128 B（64 B 模式未实现）；PMU 事件与限制；引出 V79 HVX PRM / V85 PMU events | 200 | 可用于“无硬件时先仿真”的路线与限制核对。限制：社区文档，不是 Qualcomm 规范；其规范指向 V79 HVX PRM / V85 PMU 文档，不等于 V85 HVX PRM。 |

### 1.1 补充说明（逐条的限制/核验深度）

- `Q-SDK-OVERVIEW`：读了 `Introduction.md` 的 `Hexagon HVX unit`、`Memory subsystem` 段落。页面为 SPA；正文用同 bundle 的 Markdown 镜像核对。
- `Q-SDK-RESOURCE`：读了 `HVX`、`VTCM`、`External memory and caches` 段。`qurt_hvx_get_units()` 与“OS 自动分配 HVX context”来自同一页。
- `Q-SDK-OPT`：抓到了全部小节标题（HVX packing rules / HVX latencies / HVX optimizations / VTCM/lookup / Float support 等）并读了开头。该页正文明确把 HVX packing 规则指向 **V68** HVX PRM；这是把它归为“SDK 视角、非 V85 规范”的原因。
- `Q-SDK-ITRACE`：只读了 `HVX activity`、`HVX L2`、`HVX usage of L2`、`L2 fetch` 四段的事件名单，未通读全文；适合做事件名速查，不当作 V85 PMU 语义。
- `Q-SDK-VTCM-API` / `Q-SDK-POWER`：读的是 SDK 索引的页面/成员名（API 名与所在 group 页），未逐页通读 API 说明；建议查具体函数语义时再展开对应 group 页。
- `Q-HALIDE-HVX`：读了文档集目录（127 个 topic 标题）与 PDF 的 HTTP 元数据；未逐页通读 PDF。版本提示：PDF 文件名为 Rev F；另有检索结果称 HTML 文档页为 Rev G（Updated Jul 08, 2024），该点未逐页核验。引用时应写清使用的是哪一版。
- `Q-GH-HEXAGON-SAMPLES` / `Q-GH-HEX-TOOLCHAIN`：读了 README 全文；未 clone、未编译。`HexagonSamples` 的 GitHub API `pushed_at` 为 2026-12-16T15:11:17Z。
- `L-CLANG-HEX-HEADERS`：读了 `hvx_hexagon_protos.h` 开头与 `hexagon_types.h` 的 `HVX_Vector` 条件定义块；`BuiltinsHexagon.td` 只核验了存在与 200。`hvx_hexagon_protos.h` 头部写明 “Automatically generated file, do not edit!”。
- `L-LLVM-RELNOTES`：读了 23.1.0 两页的 Hexagon 段，以及当前 next 页的 Hexagon backend 段（内容以 HMX 为主）。
- `L-LLVM-HEX-ISSUES`：只做 GitHub Search API 计数与页面 200 检查；**没有逐条重开 docs/06 里引用的 issue**。
- `C-QEMU-HEX`：读了 HVX、PMU、Limitations 段；属 E3。

## 2. 按问题找来源（速查）

> “主参考列”用 source-index 已有 ID（`Q-HVX85-*` / `Q-LLVM-*` 等）；“补充列”用本页 ID。主参考仍是语义依据，本页来源只作补充或入口。

| 要查什么 | 先查（主参考 / 现有 ID） | 再查（本页补充） | 备注 |
|---|---|---|---|
| HVX 是什么、context/流水线 | Q-HVX85-INTRO；Q-HVX85-REG | Q-SDK-OVERVIEW §Hexagon HVX unit；Q-SDK-RESOURCE §HVX | SDK 视角：OS 自动分配 context；`qurt_hvx_get_units()`。 |
| L2FETCH 语义/参数 | Q-HVX85-MEM §L2FETCH；Q-HVX85-ISA | Q-SDK-ITRACE §L2 fetch（事件）；Q-SDK-OPT §HVX optimizations | itrace 的 `L2FETCH_*` 是 PMU 事件名，不要当指令拼写。 |
| VTCM 容量、对齐、非法条件 | Q-HVX85-MEM §HVX local memory: VTCM | Q-SDK-RESOURCE §VTCM；Q-SDK-VTCM-API；Q-HALIDE-HVX §VTCM and scatter-gather | SDK 侧申请走 `HAP_compute_res_*`；HTP/QNN 侧 sharing 不在本版（[docs/02](../docs/02-memory-l2fetch-vtcm.md) 已划界）。 |
| intrinsics 名称/签名 | Q-HVX85-ISA 各节 Intrinsics 表 | L-CLANG-HEX-HEADERS；Q-SDK-QHLHVX（QHLHub 源码） | 头文件是机器可读清单，语义以 PRM 为准；注意 `__HVX_ARCH__` 守卫。 |
| 编译器 flag、自动向量化 | Q-LLVM-TOOLS；Q-LLVM-OPT | Q-GH-HEXAGON-SAMPLES（4 条路线）；L-LLVM-RELNOTES | 示例未本地编译。 |
| 指令组合、延迟、打包 | Q-HVX85-VINS；Q-HVX85-ISA | Q-SDK-OPT §HVX packing rules / §HVX latencies；Q-GH-RIPPLE-HVX-GUIDE（见 §4） | SDK 页基于 V68 PRM，须与 V85 PRM 对照。 |
| 性能计数器 / stalls | Q-HVX85-PMU；Q-PROFILER-UI §HVX Stalls | Q-SDK-ITRACE §HVX activity / §HVX L2 / §L2 fetch | 两套命名：PRM 的 PMU 事件 vs SDK itrace 的宏/事件名。 |
| 调试 / 模拟器 | Q-LLDB-UG；Q-SIM-UG；Q-PROFILER-UG | C-QEMU-HEX（限制）；L-LLVM-HEX-ISSUES | QEMU 是 E3；官方 simulator 文档仍是主参考。 |
| 已知 bug / 回归 | [docs/06-known-issues.md](../docs/06-known-issues.md) | L-LLVM-HEX-ISSUES | 用 label + `HVX` 关键词。 |
| 官方示例 / 可编译代码 | —（[docs/03](../docs/03-prototype-to-hvx-workflow.md) 已给片段） | Q-SDK-EXAMPLES；Q-GH-HEXAGON-SAMPLES；Q-SDK-QHLHVX | 本版无编译结果。 |
| 无 SDK 的开源工具链 | — | Q-GH-HEX-TOOLCHAIN；Q-GH-HEXAGON-SAMPLES | README 级核验。 |
| HVX 上电 / 功耗请求 | Q-RUNTIME §SIM_ACQUIRE_HVX（standalone）；Q-ABI | Q-SDK-POWER（`HVX_power_request` / `HVX_power_release`） | 两套路径不同：SDK HAP power vs standalone runtime。 |
| 浮点语义 / 版本差异 | Q-HVX85-FP | L-LLVM-RELNOTES；Q-SDK-OPT §Float support | 版本特性以 release notes 为线索，规则仍以 PRM 为准。 |
| 高层编写 HVX（非 C intrinsics） | — | Q-HALIDE-HVX；Q-GH-RIPPLE-HVX-GUIDE | 不同编程模型；不是本版 C/intrinsics 路线的替代规范。 |

## 3. 证据缺口与待验证点

1. **没有本地编译/运行/实测（E4 为空）**：本页的来源都是文档、README、头文件与 API 计数；不能推出性能或“最优”。
2. **SDK 文档版本未钉死**：`80-77512-1` 页面只标 “Last Published … 2026-12-02 / 12-08”，没有在正文里写对应 Hexagon SDK 版本；`qemu-hexagon-testing` 的 README 提到 SDK 6.7.0.0，但不能据此认定 80-77512-1 就是 6.7。引用时以文档集 ID 为准，并注明访问日期。
3. **版本错配**：`Q-SDK-OPT` 引用 V68 PRM；`Q-HALIDE-HVX` 的 topic 目录只列 v69/v73/v75/v79；`C-QEMU-HEX` 指向 V79 HVX PRM / V85 PMU events；`HexagonSamples` 目标 v81（README 称 clang 22+）。它们都不能直接当 V85 的规范。
4. **头文件与 23.0 工具集未对齐**：本页链接的是 llvm-project `main` 分支。要用 LLVM 23 系列，请把 URL 换成 `llvmorg-23.1.0` tag / 具体 commit，再核对 `__HVX_ARCH__` 与新增 intrinsic。
5. **issue 数字是快照且未逐条复现**：1427 / 273 / 11 来自 GitHub Search API（2026-12-17 一次调用）；`docs/06` 引用的 issue 编号本次没有逐条重新打开核验（GitHub 网页连接曾短时超时，改由 API 证明入口存在）。issue 作者结论是 E3。
6. **博客/培训**：本轮检索未找到可核验的独立 Qualcomm HVX 博客条目。`developer.qualcomm.com/downloads/halide-hvx-training` 301 重定向到 `https://docs.qualcomm.com/bundle/publicresource/80-PD002-3.pdf`（200，application/pdf；内容未读），只能当培训附件入口，未纳入 15 条。
7. **链接核验**：本页主 URL 在本会话逐条 GET 为 200；并入 source-index 后，仓库的 `node scripts/check-kb.mjs --online` 会连同本页一起复核（结果见 `reports/link-check-v0.1.txt`）。

## 4. 未单列的已核验入口（备用，不占 15 条）

以下入口在 2026-12-17 也已核验（除注明 301 的跳转外，最终页面/文件均 200），可作为合并 source-index 时的候选；本页不展开评价，也不据此下结论：

- `Q-GH-RIPPLE-HVX-GUIDE`：Ripple HVX Optimization Guide — <https://qualcomm.github.io/learn-ripple/opt/hexagon/print.html>（Qualcomm copyright，BSD-3；章节含 HVX alignment、coalescing、data reordering、2x2 transposition、itrace/sysmon profiling、debugging；页面 `noindex`，非正式规范，属“概念参考”）。
- `Q-GH-QEMU-TESTS`：qualcomm/qemu-hexagon-testing — <https://github.com/qualcomm/qemu-hexagon-testing>（QEMU Hexagon 测试套件；含 `hvx_64b`、`hvx_ext`、`hvx-multi`、`hvx_nocoproc` 等 HVX 测试。README 级核验，未构建）。
- `Q-SDK-MANUALS`：Hexagon SDK Reference manuals — <https://docs.qualcomm.com/bundle/publicresource/80-77512-1/topics/manuals.md>（把 LLVM compiler、LLDB、simulator、profiler 等 PDF 入口汇总）。
- `Q-SDK-SOFTWARECENTER`：Qualcomm Software Center — Hexagon SDK — <https://softwarecenter.qualcomm.com/catalog/item/Hexagon_SDK>（官方下载入口；是否需要登录/授权未验证）。
- `Q-HALIDE-HVX-TRAINING`：Halide HVX training — <https://developer.qualcomm.com/downloads/halide-hvx-training> → 301 到 <https://docs.qualcomm.com/bundle/publicresource/80-PD002-3.pdf>（200，application/pdf；未读内容）。
- `Q-HVX85-QREF` / `Q-HVX85-PMU` 等已在 `sources/source-index.md`，不重复；`Q-HVX85-PMU` 与 `Q-SDK-ITRACE` 的 `HVX_*` / `L2FETCH_*` 事件名是两套命名。

## 5. 核验记录

- 2026-12-17：用 web_search 发现入口；对 15 条主来源逐条实际 GET（`docs.qualcomm.com` HTML + Markdown 镜像、release notes HTML、QEMU 文档、GitHub 页面）；对 GitHub 再用 REST API 校验 repo、contents、label/search 计数（HTTP 200）。
- `docs.qualcomm.com` HTML 是 JS 渲染的 SPA，正文以同 bundle 的 Markdown 镜像核对；样例：把 `/doc/80-77512-1/topic/<slug>.html` 换成 `/bundle/publicresource/80-77512-1/topics/<slug>.md`。
- 本页不把搜索摘要当事实：正文中所有事实性描述均来自实际 GET 到的页面/头文件正文；推荐理由与使用边界标为编辑判断。
- 并入状态（2026-12-17）：15 条建议来源已并入 [sources/source-index.md](../sources/source-index.md) §5.2；本文保留详细核验笔记。
- 合并建议：source-index 第 5 节可按 `Q-SDK-*`（SDK 文档/API）、`Q-GH-*`（Qualcomm GitHub 源码）、`L-*`（LLVM/Clang 工具链）、`C-*`（社区）四组登记；当前全库未使用这些 ID，无冲突。