# 04 调试手册：按现象定位 HVX 问题

> 适用：Hexagon LLVM Tools 23.0（以 V85 HVX PRM 为主） ｜ 版本：v0.1 公开资料基线 ｜ 状态：公开资料基线，无本地实测 ｜ 最后核验：2026-12-17
> 证据：E1（官方文档）+ E2（推导，已标注）。**本版没有 Hexagon 工具链、模拟器或硬件：以下命令均为官方文档模板，未在本地运行，无 E4 数据。**
> 来源 ID 与索引见 [sources/source-index.md](../sources/source-index.md)。Simulator User Guide（80-N2040-1787）、LLDB Debugger User Guide（80-N2040-31）、Profiler User Guide（80-N2040-10）、gprof Profiler User Guide（80-N2040-29）、Resource Analyzer User Guide（80-N2040-21）、TRACE32 User Guide（80-N2040-28）、LLVM C/C++ Compiler User Guide（80-VB419-8988）、V85 HVX PRM（80-N2040-72）；正文逐条给出章节链接，总表见 §9。

## 0. 先看结论

1. **顺序固定**：复现 → 最小化 → 标量对照 → 查合法性与对齐 → 再看性能。正确性没过，不比较速度（[基准测量协议](../checklists/benchmark-protocol.md)）。
2. **先查文档写明的非法条件，再怀疑编译器**。普通 VMEM 的地址低位被忽略、VTCM 与 scatter/gather 的区域/跨页限制、非法 VLIW packet，都能解释大量“玄学”错误。
3. **PMU / packet 统计要在 `--timing` 下采集**：`--pmu_statsfile` 必须与 `--timing` 同用，否则统计不一定有效（[Simulator § Statistics](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#statistics)）。
4. **测之前显式指定硬件模型**：文档建议把目标硬件参数写全（总线 ratio/penalty、`--dsp_clock` 等），默认值并非对每个目标都合适（[Simulator § Options](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#options)）。
5. **模拟器是模型，不是硅片**：文档只说 `--timing` “更准确地建模”处理器行为，不能把结果当成目标芯片实测。

**0.1 十分钟初筛。** ① 保存失败命令、编译器版本与 flags；② 在最小输入上稳定复现；③ 按 §3.2 加边界与偏移；④ 用 `hexagon-llvm-objdump -disassemble -source` 看是否出现 VMEMU、spill 或标量回退；⑤ 开 `--timing` 重跑并生成 profiler 报告；⑥ 对照 [06-known-issues.md](06-known-issues.md) 查重。每一步只改一个变量，并把“没变 / 更慢”的结果也记下。

## 1. 工具速查

| 现象 | 先看 | 章节 |
|---|---|---|
| 编译/链接失败 | flags 一致性、debug info、`.type/.size`、picolibc 链接脚本 | §2 |
| 数值/边界错 | 标量差分、对齐偏移、页边界、LLDB 向量寄存器 | §3 |
| 崩溃/异常 | simulator 警告、`--coredump`、LLDB 崩溃点、异常类别 | §4 |
| 性能不如预期 | `--timing`、Profiler、HVX PMU / HVX Stalls、gprof | §5 |
| 读汇编 | `hexagon-llvm-objdump -disassemble` | §3.4 |

## 2. 编译 / 链接排查树

**2.1 先核对目标与 HVX 选项。** 确认 `-mv85`（或实际目标版本）、`-mhvx`、`-mhvx-length=128B` 一致。23.0 文档说 V68 起默认向量长度是 128 字节，显式写出更利于复现。`-mhvx-ieee-fp`、`-mhvx-qfloat` 缺 `-mhvx` 时会报 `... requires HVX, use -mhvx/-mhvx= to enable it`。同一源文件不能混用 64B 与 128B 指令，跨目标文件的混用可发生在链接期（[Compiler § HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。`-mhvx-length=64B` 会产生弃用警告（E1）。

**2.2 断点打不上，先查 debug info 与路径。** LLDB 文档列出的原因：二进制或共享库被 strip；库搜索路径不对（`target modules search-paths add`）；代码没执行；先运行后设断点；file:line 断点受内联/编译单元影响（`settings set target.inline-breakpoint-strategy always`）。可用 `image list` 或 `GetNumCompileUnits()` 检查；每个可执行文件只支持一个符号表（[LLDB § Troubleshooting](https://docs.qualcomm.com/doc/80-N3040-23/topic/troubleshooting.html#breakpoints-on-target-are-not-being-hit)）。

**2.3 自写汇编缺 `.type` / `.size`。** Resource Analyzer 会对缺 `@function` / `@object` 和 `.size` 的符号报警，把它们当成 `STT_NOTYPE`；profiler 也不把它们当函数（[Resource Analyzer § Errors and warnings](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-the-analyzer.html#errors-and-warnings)）。

**2.4 链接失败先查运行时与链接脚本。** 若用 H2 + Picolibc：缺 `-T` 链接脚本会报 `undefined reference to '__heap_start'` 等；target triple 不对会找不到 `stdio.h` 或 `-lh2`；缺 `--section-start=.start=0x2000000` 会让程序不启动；small-data 配置不一致会报 `relocation truncated to fit: R_HEX_GPREL16_X`。官方模板为 `--target=hexagon-unknown-h2-elf --cstdlib=picolibc` 加 `-T .../static-executable-h2-picolibc.lcs.template`（[Picolibc § Troubleshooting](https://docs.qualcomm.com/doc/80-N3040-23/topic/picolibc-h2.html#troubleshooting)）。

**2.5 其它。** `-G` 要与库一致；`-fno-integrated-as` 下 `-mhvx` 特性转发曾出问题（见 [HVX-ISS-015](06-known-issues.md)）；`-save-temps` 可保留中间文件，`-dumpversion` / `-dumpmachine` 用来记录编译器身份（[Compiler § Debugging](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#debugging)）。

**2.6 一页命令模板（官方文档选项的转写，未在本地运行）。**

```sh
# 编译（-mv85 / -mhvx / -mhvx-length 需与目标一致）
hexagon-clang -mv85 -mhvx -mhvx-length=128B -O2 -g app.c -o app.elf

# 反汇编：-t 看符号表，-source 混排源码
hexagon-llvm-objdump -disassemble -source app.elf

# 本地调试：第一个 -- 后是 simulator 参数，第二个 -- 后是程序参数
hexagon-lldb app.elf -- -mv85 -- program_arg

# 连接已启动的 simulator；在 (lldb) 里输入 gdb-remote localhost:8000
hexagon-sim -G 8000 app.elf
hexagon-lldb app.elf

# 统计与 Profiler
hexagon-sim --timing --packet_analyze app.json --pmu_statsfile pmu.txt app.elf
hexagon-profiler --packet_analyze --elf=app.elf --json=app.json -o app.html

# gprof 与栈分析
hexagon-sim --profile app.elf
hexagon-gprof app.elf gmon*
hexagon-analyzer-backend --elffile app.elf --outdir out
```

注意：`hexagon-analyzer-backend` 文档的 `--dsp` 取值列表只到 v68，V85 是否可用待确认；缺运行时库时可能还要 `--aidfile`。这些命令都没有在本版运行过，使用前先核对当前版本的 `--help` 输出。

## 3. 结果错误类排查树

**3.1 先做标量差分。** 用独立标量参考实现（建议单独 `-O0` 编译，避免受同一优化影响）对同一输入比较：整数逐位相等；浮点按契约比较 ULP 或误差，并明确 NaN / ±0 / 舍入规则。输入至少含 0、1、-1、全 0xFF/0x80、min/max、交替位和接近舍入边界的值。若比较含 HVX qf32 中间值，先确定是否要求严格 IEEE-754：`-mhvx-ieee-fp`、`-mhvx-qfloat` 会改变语义（[Compiler § HVX and floating-point code generation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-and-floating-point-code-generation)）。

**3.2 边界矩阵。**（E2 工程建议）
- 长度：0、1、15、16、31、32、63、64、65、127、128、129，以及“向量宽度倍数 ±1”。
- 对齐偏移：同一块 buffer 用偏移 0、1、4、63、64、127 分别测，不要只测对齐指针。
- 页边界：把输入/输出放在页尾附近，检验不跨页的假设。
- 输出前后放 canary，确认没有多写 tail。
- 用 `hexagon-sim --memfill_rand <seed>` 初始化内存，避免未初始化数据掩盖错误（[Simulator § Memory initialization](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#memory-initialization)）。

**3.3 依次排查这些官方限制。**
- **对齐**：普通 VMEM 的地址低位被忽略，原文示例写作 `VMEM(R0) = V1` 等价于 `R0 & ~(0x3F)`（掩码是原文示例，按目标向量长度核对），所以未对齐不会报异常，只会读错/写错。确实是未对齐访问时用 VMEMU，或把数据 padding 到向量边界（[V85 HVX PRM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)、[§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data)）。
- **qf32 扩展状态**：`vmem(R0) = V0` 会丢掉 qf32 的扩展状态，任何非 qf 指令读源也会丢；存之前用 `v0.sf = v0.qf32` 转回 IEEE 格式（[HVX FP § Handling the extended state](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html#handling-the-extended-state-of-hvx-floating-point)）。
- **scatter/gather**：区域必须全在 VTCM 且不跨页；gather 要与 `.new` store 同 packet，否则被丢弃；同一 packet 不能同时有 gather 与 scatter；scatter 对同一 byte 的多次写未定义。跨页/出 VTCM 会抛异常（[V85 HVX PRM § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-and-gather)、[§ Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)）。
- **VTCM**：页大小大于 VTCM、从 VTCM 执行指令、跨 VTCM 与非 VTCM 页的非对齐访问、`memw_phys` 且多于一个线程活动时读 VTCM 等，均列为非法（[§ HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm)）。
- **内存类型与权限**：VMEM / scatter-gather 指向 device-type memory 会触发 VMEM address error；MMU 关闭时使用 HVX 访存也非法；byte-enabled conditional store 不论 Q 是否置位都需要 MMU 权限。文档建议 L2 cache 数据标 L2-cacheable，L2TCM / VTCM 数据标 uncached（[§ Memory type](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#memory-type)、[§ Permissions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#permissions)）。
- **访存顺序**：VMEM 不走 L1；VMEM store 命中 L1 时会 invalidate。标量要读 VMEM store 的结果，先 `DCFETCH`，并预留至少约 30 cycle（[§ Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data)）。多线程还要考虑 scatter 内部无序与线程间可见性（[§ Ordering](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#ordering)、[§ Atomicity](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#atomicity)）。
- **编译器缺陷**：以上都排除后，才对照 [06-known-issues.md](06-known-issues.md) 的公开 issue；例如 int→fp 舍入进位、qf32 spill、min/max 的 NaN 语义都有待复现的 issue。

**3.4 读汇编与 LLDB 观测。** `hexagon-llvm-objdump -disassemble -source app.elf` 可混看源码；`-t` 符号表、`-r` 重定位、`-section-headers`、`-no-show-raw-insn` 均可用（[Utilities § Object file viewer](https://docs.qualcomm.com/doc/80-N3040-23/topic/object-file-viewer.html)）。LLDB 中：`breakpoint set -n kernel`、`run`、`thread step-inst`、`register read`、`memory read --size 4 --format x --count 4 <addr>`、`disassemble --pc`。Hexagon 版 LLDB 有 `pv8/pv16/pv32` 按 8/16/32 位数组显示寄存器值，还有 TLB/页表扩展命令（如 `get tlb info`）；详见 [LLDB § Debug commands](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-debugger.html#debug-commands)。

**3.5 隔离变量。** `-O0` 与 `-O2` 都跑；同一输入分别跑标量、自动向量化、intrinsics。`-Rpass=loop-vectorize`、`-Rpass-missed=loop-vectorize`、`-Rpass-analysis=loop-vectorize` 可看是否向量化及原因（[Compiler § Code optimization § Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)）。怀疑某个 pass 时，issue 中的绕过 flags 只能记为“未验证的线索”。

## 4. 崩溃 / 异常排查树

**4.1 先读 simulator 的警告。** 常见输出含 `WARNING: NULL pointer dereference: TNUM=…` 和 TLB miss 异常行；`--verbose` 让中断/异常警告更详细；`--nullptr` 控制 NULL 解引用动作（0 忽略、1 警告、2 报错退出，默认 2）（[Simulator § Warning messages](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#warning-messages)、[§ Simulation environment](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#simulation-environment)）。

**4.2 让崩溃停在现场。** 以 LLDB 为 simulator 前端时，默认在提交异常前停在 crash site；`--bypass_crash_handle` 才回到“提交异常并退出”的旧行为（[§ Simulation environment](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#simulation-environment)）。`--coredump <file>` 可在异常终止后产生 core dump；simulator 文档指向 LLDB 指南，但该指南没有载入 core 的命令（待确认）。`--plimit <pcycles>` 用来防止测试失控。

**4.3 按异常类别定位。**
- invalid packet error：资源超额或非法 slot 组合；文档说 assembler 应报错，若真执行则行为未定义（[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)）。
- VMEM address error：VMEM 访问 device-type memory，或 MMU 关闭（[§ Memory type](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#memory-type)）。
- scatter/gather 非法：区域跨页、`Mu` 为负、访问出 VTCM（[§ Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)）。
- VTCM 非法条件：见 §3.3 与 [§ HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm)。
- 栈问题：用 Resource Analyzer 看累积栈；H2 + Picolibc 文档写默认 stack 4 KB，可用 `-Wl,--defsym=__stack_size=...` 增大（[Picolibc § Stack overflow](https://docs.qualcomm.com/doc/80-N3040-23/topic/picolibc-h2.html#issue-stack-overflow)）。
- TRACE32 场景：在 `hexagon_page_fault`、`hexagon_error_exception` 等标签设断点；`running(off)` 通常表示线程越过了 stop（文档推测与 crash/assert 有关）（[TRACE32 § Debugging exceptions](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-trace32.html#debugging-exceptions-in-the-target-application)、[§ Error message running(off)](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-trace32.html#error-message-running-off)）。

**4.4 保留现场。** 异常消息原文（含 TNUM、PCYC、PC、VADDR）、`--coredump` 文件、完整 simulator 命令行、编译版本与 flags、触发输入；然后按 §7 做最小复现。

## 5. 性能不如预期排查树

**5.1 先排除“测错”。** 没开 `--timing` 的 PMU 数字不算数；是否显式给了 `--dsp_clock` 与总线 ratio/penalty；是否把冷启动算进稳态；变体之间 flags、对齐、输入是否一致。

**5.2 确认真的向量化了。** 反汇编看主循环是否仍有标量拷贝、过量 spill 或 VMEMU；用 remark 查自动向量化命中。另见公开 issue：HVX 向量拷贝循环被改成 memcpy 库调用（[HVX-ISS-011](06-known-issues.md)）。

**5.3 用 Profiler 看停顿与事件。** 官方示例流程（未在本地运行）：

```sh
hexagon-sim --timing --packet_analyze app.json app.elf
hexagon-profiler --packet_analyze --elf=app.elf --json=app.json -o app.html
```

CORE Stalls 看总 cycle、commit/stall 与各 stall type；Events 与 PMU Events 看事件计数；Derived Stats 仅 V66+；**HVX Stalls** 在 ELF 含 HVX 指令时出现，列出 HVX cycle 与按类型的 stall（[Profiler § Run the Hexagon profiler](https://docs.qualcomm.com/doc/80-N3040-23/topic/profiler-ug-use-the-profiler.html#run-the-hexagon-profiler)、[Profiler UI § Optional HVX Stalls tab](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html#optional-hvx-stalls-tab)）。在 HVX Stalls 页，点左栏某 stall 类型可看该类型最高的 instruction packet，点 PC 地址可跳到对应反汇编；CORE Stalls 的交互相同（[Profiler UI § CORE Stalls tab](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html#core-stalls-tab)）。V85 HVX PMU 常用事件：`HVX_ACC_ORDER`（累加器未在上一 context cycle 产生）、`HVX_REG_ORDER`（interlock）、`HVX_LD_L2_OUTSTANDING` / `HVX_ST_L2_OUTSTANDING` / `HVX_LD_VTCM_OUTSTANDING`（访存未完成）、`HVX_SCATGATH_IN_FULL` / `HVX_ST_FULL`（缓冲满）、`HVX_PKT_PARTIAL`（多发射 packet 的 stall）、`HVX_WARMUP` / `HVX_EMPTY`（VFIFO 相关）、`HVX_CORE_VFIFO_FULL_STALL`（线程因 VFIFO 停顿）、`HVXLD_L2_MISS` / `HVXST_L2_MISS`（L2 miss）。事件集按版本不同，不要拿 V85 表套 V75（[HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)、[V85 core PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_pmu-events.html#v85-processor-event-symbols)）。

按 stall 类别先分流：`HVX_EMPTY` 多，查 HVX 工作量是否不足或是否没用到足够的向量上下文；`HVX_ACC_ORDER` / `HVX_REG_ORDER` 多，查生成调度与依赖；`HVX_LD_L2_OUTSTANDING` / `HVXST_L2_MISS` 多，查 L2FETCH 与数据布局；`HVX_SCATGATH_*` / `HVX_ST_FULL` 多，降低 scatter/gather 密度；若主要时间花在标量代码，先看有没有标量回退或 spill。PMU 计数只说明“发生了什么”，不单独证明原因——要回到反汇编与源码。

**5.4 gprof 与 Resource Analyzer。** `--profile` 或 `--fast-profile` 生成 `gmon*` 文件，用 `hexagon-gprof app.elf gmon*` 看 flat profile 与 call graph；子节点和调用者 cycle 是估算值，文档写明了假设（[gprof § Profiling accuracy](https://docs.qualcomm.com/doc/80-N3040-23/topic/gprof-profiler-ug-use-the-profiler.html#profiling-accuracy)）。Resource Analyzer 看栈使用与调用路径，不是 cycle profiler；其限制见 [HVX-ISS-012](06-known-issues.md)。

**5.5 对照候选原因。** 按官方建议逐项排查：VRF 能完成的不要落内存；对齐数据、少用 VMEMU；避免 store→load 同地址（约 15 个 packet 间隔）；L2FETCH 通常小于 8 KB、提前数百 cycle、太早可能被逐出；VMEM store 后标量读要 DCFETCH + 约 30 cycle；scatter/gather 要分散、别挤在紧循环里、延迟内别急着读结果；文档说使用全部向量 context 可能是达到峰值计算带宽的必要条件（原文用 might be required）（[V85 HVX PRM § Maximizing performance](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#maximizing-performance-of-the-vector-memory-system)）。

**5.6 常见误判（E2）。** 把 simulator 的 Pcycles/Tcycles 当硅片时间，且没写 `--dsp_clock` 与总线模型；一次改了对齐、输入和 flags 却只比较优化级；只看 gprof 的 children 估算值就断言某函数是瓶颈；没查 `-fvectorize` 与 remark 就说“编译器不向量化”；把 issue 的 workaround 当修复却未写适用版本。

## 6. 测量协议（最小版）

1. **固定环境**：`-mv`、`-mhvx`、`-mhvx-length`、优化级、LTO、调试信息、输入、随机种子、simulator flags 一致；一次只改一个变量。
2. **正确性门**：所有变体先通过同一组标量与边界测试，再计时。
3. **计时边界**：写清只算 kernel 还是含搬运/调用。simulator timer 可用 `hexagon_sim_read_pcycles()` 读全处理器 cycle；`hexagon_sim_start_timer()` / `hexagon_sim_end_timer()` / `hexagon_sim_show_timer(stdout)` 测区段（只能有一个 timer，区段不可嵌套，跨多次调用累计）；RTOS 下准确 cycle 用 RTOS profiling 或 hexagon-gprof / hexagon-profiler（[Timer interface](https://docs.qualcomm.com/doc/80-N3040-23/topic/timer-interface.html)）。
4. **冷/热分开**：冷 = 新进程首次触碰该数据；热 = 同进程反复调用同一输入（E2 定义）。首次调用不混入稳态。`--timing` 建模 cache 属性、线程模式与 processor stalls；同页又写 “Perfect caches are assumed” 与 “no modeling of data”，而 `--relaxed_timing` 写为 “--timing with perfect cache”，措辞有出入，引用时以原文为准（[Simulator § Processor modeling](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#processor-modeling)）。`--relaxed_timing` 移除 cache miss 代价并最小化内存延迟。两者不可混比。
5. **重复、噪声与离散度**：先预热再重复；本库默认建议至少 5 次预热、20 次正式，并报中位数与 min/max，波动大就加次数（E2 工程约定，可按成本调整）。不要只报最快一次；离群值要保留并说明处理方式；A/B 交叉跑。官方未规定重复次数（[benchmark-protocol.md](../checklists/benchmark-protocol.md)）。
6. **频率**：simulator 用 `--dsp_clock` 指定模拟时钟；文档说若关注模拟时间，还要给出影响 cycle 的参数。报告要写清频率与换算假设；真机另记频点、温控与后台负载（E2）。
7. **记录**：simulator `--version`、编译器 `-dumpversion`、全部 flags、输入尺寸、seed、pmu/packet 文件路径。

对照公平性（E2）：除被测项外，各变体的链接方式、LTO、线程数、输入布局、是否含冷启动都要一致；同一进程内交替测 A/B 可减少漂移，跨进程则用重复与随机顺序。报告要带原始样本，不只写一个百分比。


## 7. 最小复现与上报

- 从失败用例删起：降维输入、固定值、去无关代码；保留“期望 vs 实际”的标量对照。
- 附 `hexagon-clang -dumpversion`、完整编译/链接命令、`-mv/-mhvx/-mhvx-length/-O`、目标、输入构造、`hexagon-sim` 完整命令、warning 原文、反汇编关键片段、profiler/pmu 文件。
- 若用 `-mllvm` 或 `-fno-*` 绕过，注明“绕过不等于修复”。
- 对照 [06-known-issues.md](06-known-issues.md) 查重后，按 [issue-card 模板](../templates/issue-card.md) 建卡；没有本地复现只能写 `watch`。

## 8. 待验证 / 证据缺口

- 本版未运行任何命令；命令模板按官方文档转写，可能随 23.0.x 小版本变化。
- `--pmu_statsfile` 与 `--packet_analyze` 能否同一次运行同时生效，文档未给出明示；待确认。
- simulator timing 模型与具体 SoC 的贴合度未知，文档没给 cycle 误差数字。
- `--coredump` 的 LLDB 载入方式未在 LLDB 指南中找到；待确认。
- VTCM 大小、页大小等由实现定义，要读目标 CFG。
- 15 packet、30 cycle、8 KB 等数字都是文档原文条件的转述，需目标机验证。
- Simulator 文档对 `--timing` 与 perfect cache 的措辞有出入（`--timing` 条目下写 “Perfect caches are assumed…”，`--relaxed_timing` 条目说它才是 “--timing with perfect cache”）→ 需目标工具链确认，不要据此断言 cache miss 是否被建模。

## 9. 主要来源

- [Qualcomm Hexagon Simulator User Guide（80-N2040-1787）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1787_simulator_user_guide.html)
- [Qualcomm Hexagon LLDB Debugger User Guide（80-N2040-31）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-31_lldb_debugger_user_guide.html)
- [Hexagon Profiler User Guide（80-N2040-10）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-10_profiler_user_guide.html)
- [Hexagon gprof Profiler User Guide（80-N2040-29）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-29_gprof_profiler_user_guide.html)
- [Qualcomm Hexagon Resource Analyzer User Guide（80-N2040-21）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-21_resource_analyzer_user_guide.html)
- [Hexagon TRACE32 User Guide（80-N2040-28）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-28_trace32_user_guide.html)
- [Qualcomm Hexagon LLVM C/C++ Compiler User Guide（80-VB419-8988）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-vb419-8988_llvm_ccpp_compiler_user_guide.html)
- [Qualcomm Hexagon Utilities User Guide（80-N2040-1588）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-1588_utilities_user_guide.html)
- [Qualcomm Hexagon V85 HVX Programmer’s Reference Manual（80-N2040-72）](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html)

## 核验记录

- 2026-12-17：依据 80-N3040-23 Hexagon LLVM Tools 23.0 与 V85 HVX PRM 公开文档建立 v0.1；未运行任何命令，无 E4。

## 相关文档

- 机制：[01 HVX 架构与执行模型](01-hvx-architecture-and-model.md) · [02 内存与数据搬运：VMEM、VMEMU、VTCM、scatter/gather 与 L2FETCH](02-memory-l2fetch-vtcm.md) · [05 指令组合与优化配方](05-instruction-patterns.md)
- 流程与决策：[03 从原型到 HVX：编译选项、intrinsics 与端到端工作流](03-prototype-to-hvx-workflow.md) · [07 决策指南](07-decision-guides.md) · [08 术语表](08-glossary.md)
- 模板与清单：[issue-card 模板](../templates/issue-card.md) · [benchmark-protocol](../checklists/benchmark-protocol.md) · [kernel-review](../checklists/kernel-review.md)