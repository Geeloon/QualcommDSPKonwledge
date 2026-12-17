# 06 已知问题种子库：文档陷阱与公开 LLVM issue

> 适用：Hexagon LLVM Tools 23.0 与 V85 HVX PRM；公开 issue 按卡片所列版本 ｜ 版本：v0.1 公开资料基线 ｜ 状态：公开资料基线，无本地实测 ｜ 最后核验：2026-12-17 ｜ 证据：E1（官方文档写明）+ E3（公开 issue 线索）
> **本版没有 Hexagon 工具链、模拟器或硬件，所有条目都没有本地复现。** 状态一律 `watch`，不写“已确认根因”，不写 confirmed，没有 E4。
> 来源：每条卡片内的官方文档章节与 llvm/llvm-project GitHub issue（访问日期 2026-12-17）。格式来自 [issue-card 模板](../templates/issue-card.md)；排查方法见 [04-debugging.md](04-debugging.md)。

## 1. 先看结论

- **本版共 18 条**：官方文档可核对的限制/行为 **12 条（E1）**，公开 LLVM Hexagon/HVX issue **6 条（E3）**；另有 4 条“待观察”。E3 中 2 条上游已关闭、4 条 open（2026-12-17）。无 E4。
- **官方文档陷阱 ≠ bug**：前者是文档已经写明的架构行为、非法条件或性能规则，按文档使用即可规避；后者只是“可能实现有缺陷”，需要最小复现与上游确认。
- **优先看三条**：非对齐 VMEM 静默对齐（HVX-ISS-001）、VTCM 与 scatter/gather 的页限制（002/003）、qf32 扩展状态被普通 store 丢掉（008）。
- **E3 只作线索**：文中是 issue 作者的报告与假设，不是我们的结论；使用前先照 04 做差分与最小复现。

## 2. issue card 字段与状态

本文卡片用压缩字段，对应 [模板](../templates/issue-card.md)：`现象`、`影响 / 版本`、`证据 / 状态`（依次为证据等级 E1/E3 与状态）、`根因或当前假设`、`复现线索`、`处理方式`、`来源`。模板的完整字段还有环境、验证与回归、历史。

状态词沿用模板：`watch`（线索）/ `triage` / `workaround` / `fixed` / `closed`。**没有本地复现时不得写 confirmed**。本文所有条目的 `状态` 都是 `watch`；“上游 issue”另列 open/closed。E1 条目的“根因”是文档写明的机制；E3 条目只写 issue 作者的根因分析或当前假设。

## 3. 索引

| ID | 一句话 | 类别 | 证据 |
|---|---|---|---|
| [HVX-ISS-001](#hvx-iss-001) | 非对齐 VMEM 静默忽略地址低位 | 文档限制 | E1 |
| [HVX-ISS-002](#hvx-iss-002) | VTCM 的非法访问条件 | 文档限制 | E1 |
| [HVX-ISS-003](#hvx-iss-003) | scatter/gather 的 VTCM、单页与配对约束 | 文档限制 | E1 |
| [HVX-ISS-004](#hvx-iss-004) | 累加器未在上一 packet 产生 → HVX_ACC_ORDER | 文档限制 | E1 |
| [HVX-ISS-005](#hvx-iss-005) | early source 引起的 interlock stall | 文档限制 | E1 |
| [HVX-ISS-006](#hvx-iss-006) | VMEM store→同址 load 的 store-to-load 停顿 | 文档限制 | E1 |
| [HVX-ISS-007](#hvx-iss-007) | VMEM store 后标量读：DCFETCH + 约 30 cycle | 文档限制 | E1 |
| [HVX-ISS-008](#hvx-iss-008) | qf32 扩展状态被普通 store / 非 qf 指令丢弃 | 文档限制 | E1 |
| [HVX-ISS-009](#hvx-iss-009) | 非法 VLIW packet 与 .tmp 写 accumulator 的 UB | 文档限制 | E1 |
| [HVX-ISS-010](#hvx-iss-010) | L2FETCH 的尺寸与提前量 | 文档限制 | E1 |
| [HVX-ISS-011](#hvx-iss-011) | HVX 拷贝循环被改成 memcpy 库调用（慢） | 公开 issue | E3 |
| [HVX-ISS-012](#hvx-iss-012) | Resource Analyzer 栈分析的边界 | 文档限制 | E1 |
| [HVX-ISS-013](#hvx-iss-013) | HVX int→fp 舍入进位丢失 | 公开 issue | E3 |
| [HVX-ISS-014](#hvx-iss-014) | qf32 跨 call spill 后静默损坏 | 公开 issue | E3 |
| [HVX-ISS-015](#hvx-iss-015) | -fno-integrated-as 未转发 -mhvx 特性 | 公开 issue（closed） | E3 |
| [HVX-ISS-016](#hvx-iss-016) | llvm.minimum / maximumnum 的 NaN 语义错 | 公开 issue | E3 |
| [HVX-ISS-017](#hvx-iss-017) | packetizer 把 HVX spill 与别名标量 store 同包 | 公开 issue（closed） | E3 |
| [HVX-ISS-018](#hvx-iss-018) | memory type、cacheability 与权限 | 文档限制 | E1 |

索引按 ID 排序；正文分 E1 与 E3 两节，所以 018 排在 E1 节末尾。

## 4. 官方文档写明的限制 / 行为（E1）

### <a id="hvx-iss-001"></a>HVX-ISS-001 非对齐 VMEM 静默忽略地址低位

- **现象**：普通 VMEM 未按向量边界对齐时不报异常，地址低位被忽略，读写落在错位置。
- **影响 / 版本**：V85 HVX PRM § Alignment（E1）；不限定工具链版本。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制，非 bug）。
- **根因 / 当前理解**：文档写明普通 VMEM 的地址低几位被忽略（示例 `VMEM(R0) = V1` 等价于写 `R0 & ~(0x3F)`）；只有 VMEMU 显式支持未对齐。掩码是原文示例，按目标向量长度核对。
- **复现线索**：同一 buffer 用偏移 1、4、63 的指针做 vmem load，与标量结果逐位比较。
- **处理方式**：数据对齐 + padding；确需未对齐时用 VMEMU；检查生成汇编。
- **来源**：[V85 HVX PRM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)

### <a id="hvx-iss-002"></a>HVX-ISS-002 VTCM 的非法访问条件

- **现象**：访问 VTCM 触发异常，或落入文档未定义的行为。
- **影响 / 版本**：V85 HVX PRM § HVX local memory: VTCM（E1）；容量与页大小由实现定义。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：文档列出的非法条件：页大小大于 VTCM；从 VTCM 取指（含推测取指）；HVX fuse 关闭时标量访问 VTCM；对 VTCM 的 load-locked / store-conditional；多于一个线程活动时用 `memw_phys` 读 VTCM；HVX 未完全上电或 VTCM bank 睡眠时访问；跨 VTCM 与非 VTCM 页的未对齐访问。
- **复现线索**：把 buffer 放到 VTCM 边界，让 128B 访问跨页；或在线程数 >1 时用 `memw_phys` 读 VTCM。
- **处理方式**：从 CFG 读容量和页大小；不跨页；不在 VTCM 执行代码；确认 HVX 已上电。
- **来源**：[V85 HVX PRM § HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm)

### <a id="hvx-iss-003"></a>HVX-ISS-003 scatter/gather 的 VTCM、单页与配对约束

- **现象**：gather 没结果、scatter 写丢或触发异常。
- **影响 / 版本**：V85 HVX PRM § Scatter and gather / § Invalid conditions，以及 vector-instructions § Scatter and gather（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：区域必须全在 VTCM 且不跨页；`Mu`（region size − 1）不能为负；gather 必须与 `.new` store 同 packet，否则被丢弃；同一 packet 不能既有 gather 又有 scatter；同一 byte 被多个 enabled scatter 写时顺序未定义；访问出 VTCM 也异常。
- **复现线索**：让 region 跨页；写一个没有 `.new` 配对的 vgather；用重叠 offset 做两次 scatter。
- **处理方式**：把 scatter/gather 缓冲放 VTCM 单页；确保配对；不依赖重叠写顺序。
- **来源**：[V85 HVX PRM § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-and-gather)、[§ Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)

### <a id="hvx-iss-004"></a>HVX-ISS-004 累加器未在上一 packet 产生 → HVX_ACC_ORDER

- **现象**：三向量源累加指令出现 `HVX_ACC_ORDER` 停顿。
- **影响 / 版本**：V85 HVX PRM § Avoiding accumulator stalls；HVX PMU events（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：三源使用 accumulator 的指令要求 accumulator 在前一 packet 产生，否则 stall；`HVX_ACC_ORDER` 表示该停顿。
- **复现线索**：文档示例：相邻两条 `V24.w += vrmpy(...)`，前一条不产生 V24。
- **处理方式**：调度让前一 packet 产生 accumulator，或先 `V24 = #0`；用 intrinsics 时交由编译器 scheduler。
- **来源**：[V85 HVX PRM § Avoiding accumulator stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#avoiding-accumulator-stalls)

### <a id="hvx-iss-005"></a>HVX-ISS-005 early source 引起的 interlock stall

- **现象**：上一 packet 产生的 early source 被下一 packet 消费时出现 interlock 停顿；PMU 记为 `HVX_REG_ORDER`。
- **影响 / 版本**：V85 HVX PRM § Instruction latency；HVX PMU events（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：early source 包括 multiplier 输入、shift/bit-count 的源、permute 的源、unaligned store 数据；文档建议中间隔一个 packet。
- **复现线索**：文档例子：`V8 = vadd(V0,V0)` 后紧跟 `V1 = vmpy(V0,R0)`。
- **处理方式**：重排间隔，或依赖编译器 scheduler。
- **来源**：[V85 HVX PRM § Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)

### <a id="hvx-iss-006"></a>HVX-ISS-006 VMEM store→同址 load 的 store-to-load 停顿

- **现象**：VMEM store 之后立即 load 同地址，出现很大的 store-to-load penalty。
- **影响 / 版本**：V85 HVX PRM § Avoid store to load stalls（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档建议）。
- **根因 / 当前理解**：load 要等 store 完全到达 L2；文档说 penalty 可以很大，建议中间约有 15 个 packet 的工作。
- **复现线索**：相邻的 `vmem(...) = v` 与 `v = vmem(...)` 访问同一地址。
- **处理方式**：重排，插入约 15 packets 有用工作，或消除该依赖。
- **来源**：[V85 HVX PRM § Avoid store to load stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-store-to-load-stalls)

### <a id="hvx-iss-007"></a>HVX-ISS-007 VMEM store 后标量读：DCFETCH + 约 30 cycle

- **现象**：VMEM store 之后标量马上读同一数据，读到旧值或付出额外延迟。
- **影响 / 版本**：V85 HVX PRM § Scalar processing of vector data（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档建议）。
- **根因 / 当前理解**：VMEM store 写 L2，L1 不会自动有有效副本；标量读前需先把数据取到 L1。文档建议 VMEM store 后用 `DCFETCH`，且至少约 30 cycles 后再发标量 load。
- **复现线索**：循环内 VMEM store 后立即标量读同址；对比加 DCFETCH 与留间隔。
- **处理方式**：DCFETCH + 预留约 30 cycle，或让数据留在 VRF 不落内存。
- **来源**：[V85 HVX PRM § Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data)

### <a id="hvx-iss-008"></a>HVX-ISS-008 qf32 扩展状态被普通 store / 非 qf 指令丢弃

- **现象**：qf32 值被 `vmem` store 或非 qf 指令读时，extended state 丢失，数值错或精度降。
- **影响 / 版本**：V85 HVX PRM § Handling the extended state of HVX floating-point（E1）；使用 qf16/qf32 的 HVX 版本。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：源向量被不带 qf16/qf32 的指令读取时 drop extended state；目的向量被非 qf 指令写时 reset。store 前必须 `v0.sf = v0.qf32` 转回 IEEE-754。公开 issue HVX-ISS-014 还报告 qf32 spill 触发。
- **复现线索**：不做 `.sf` 转换就 store 一个 qf32 结果，与标量参考比较。
- **处理方式**：存前转换；别让 qf32 跨 call 长期活跃；见 HVX-ISS-014。
- **来源**：[V85 HVX PRM § Handling the extended state of HVX floating-point](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html#handling-the-extended-state-of-hvx-floating-point)

### <a id="hvx-iss-009"></a>HVX-ISS-009 非法 VLIW packet 与 .tmp 写 accumulator 的 UB

- **现象**：手写 packet 资源超额，或 `.tmp` 目的寄存器是 packet 内的 accumulator，出现 invalid packet error 或未定义行为。
- **影响 / 版本**：V85 HVX PRM § VLIW packing rules、§ Load-temp and load-current（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：VLIW packet 不能超订资源；非法组合应由 assembler 报错，但若真的执行则行为未定义；load-temp 目的寄存器若是 packet 内的 accumulator 也是未定义。
- **复现线索**：按资源表把两个占同一资源的指令放同一 packet；让 `.tmp` 写 accumulator。
- **处理方式**：遵守资源 / slot 表；看汇编器诊断；不要假设 assembler 一定拦住所有非法组合。
- **来源**：[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)、[§ Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)

### <a id="hvx-iss-010"></a>HVX-ISS-010 L2FETCH 的尺寸与提前量

- **现象**：加了 L2FETCH 没有收益，甚至变慢（数据可能被逐出）。
- **影响 / 版本**：V85 HVX PRM § L2FETCH（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档建议）。
- **根因 / 当前理解**：文档建议 L2FETCH 通常小于 8 KB、至少提前数百 cycle 发出；太早会被逐出；应 prefetch VMEM 会用的 L2 cacheable 数据，即使计算不用 padding。
- **复现线索**：改 L2FETCH 大小与提前量，对比 cycle 与 PMU。
- **处理方式**：按文档范围调参；数字是文档建议，需目标机验证。
- **来源**：[V85 HVX PRM § L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch)

### <a id="hvx-iss-018"></a>HVX-ISS-018 memory type、cacheability 与权限

- **现象**：VMEM / scatter-gather 指向 device-type memory → VMEM address error；MMU 关闭时用 HVX 访存非法；byte-enabled conditional store 的权限判断与 Q 无关。
- **影响 / 版本**：V85 HVX PRM § Memory type、§ Permissions（E1）。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（文档限制）。
- **根因 / 当前理解**：文档写明对 device-type memory 的 HVX 访存抛异常，MMU off 时用 HVX 访存非法；文档建议 L2 cache 数据标 L2-cacheable，L2TCM / VTCM 数据标 uncached；byte-enabled conditional VMEM store 不论 Q 是否置位都需要 MMU 权限。
- **复现线索**：用 VMEM 访问 device-type 映射；或对带 Q 掩码的 store 检查未映射页的权限行为。
- **处理方式**：确认内存类型与 cache 属性标记；打开 MMU；不要把 VMEM 用在 device memory 上。
- **来源**：[V85 HVX PRM § Memory type](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#memory-type)、[§ Permissions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#permissions)

## 5. 公开 LLVM / Hexagon issue 线索（E3，未复现）

### <a id="hvx-iss-011"></a>HVX-ISS-011 HVX 拷贝循环被改成 memcpy 库调用（慢）

- **现象**：HVX 向量拷贝循环被 LoopIdiom 识别为 memcpy，Hexagon backend 降为标量 runtime 调用 `__hexagon_memcpy_likely_aligned_min32bytes_mult8bytes`；作者在 VTCM 数据上报告约 4× 变慢。
- **影响 / 版本**：clang 22.1.8 / 23.1.4 / 24.0.0 main，`-mcpu=hexagonv81 -mhvx -mhvx-length=128B -O2`；open；label `backend:Hexagon`。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue open。
- **根因 / 当前假设（issue 作者）**：LoopIdiomRecognize 或 HexagonLoopIdiomRecognition 把循环变成 memcpy，backend 又把 memcpy 降为标量 libcall。
- **复现线索**：issue 的 `hvx-copy-memcpy.c` 与 llc IR；用 `opt -print-after-all` 看哪个 pass 生成 memcpy。
- **处理方式**：作者给的绕过：`-mllvm -disable-loop-idiom-memcpy -mllvm -disable-memcpy-idiom`（未本地验证）；或核对生成汇编。
- **来源**：[llvm/llvm-project#245360](https://github.com/llvm/llvm-project/issues/245360)

### <a id="hvx-iss-012"></a>HVX-ISS-012 Resource Analyzer 栈分析的边界

- **现象**：报 `Could not compute R29…`，栈值是 INDETERMINATE / RECURSIVE，无法算累积栈。
- **影响 / 版本**：Resource Analyzer（E1）；`--dsp` 文档列表只到 v68，V85 支持待确认。
- **证据 / 状态**：E1 · 已核验来源 · `watch`（工具限制）。
- **根因 / 当前理解**：只解释三种栈指针操作（`allocframe(#48)`、`r29 = add(#-48)`、`r29 = sub(#48)`，SP 别名亦可）；其它 → INDETERMINATE。递归 → RECURSIVE；缺 `.type` / `.size` → STT_NOTYPE；累计栈只在 branch type 为 Closed 时准确。
- **复现线索**：看 analyzer 的 warning 与 FunctionsBySize.txt。
- **处理方式**：补 `.type` / `.size`；用 aiding file 或 root spec；人工复核不确定与递归节点。
- **来源**：[Resource Analyzer § Errors and warnings](https://docs.qualcomm.com/doc/80-N3040-23/topic/using-the-analyzer.html#errors-and-warnings)、[§ Limitations](https://docs.qualcomm.com/doc/80-N3040-23/topic/resource-analyzer-ug-overview.html#limitations)

### <a id="hvx-iss-013"></a>HVX-ISS-013 HVX int→fp 舍入进位丢失

- **现象**：HVX 的 int→fp 展开在部分 tie 值上出错：`(float)33554431` 得 16777216.0f（应为 33554432.0f）；i16→f16 也有。
- **影响 / 版本**：`-mcpu=hexagonv68 -mhvx -mhvx-length=128B`，-O0 与 -O2 都有；open，label `miscompilation`。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue open。
- **根因 / 当前假设（issue 作者）**：`ExpandHvxIntToFp` 用 `OR` 合并 fraction 与 exponent，舍入进位丢失；作者建议改用 `ADD`。
- **复现线索**：issue 的 `repro.c` / `exhaustive-i16.ll`；作者用 qemu-hexagon 与 llc 复现。
- **处理方式**：无已验证 workaround；避免依赖该转换，或等上游修复。
- **来源**：[llvm/llvm-project#244148](https://github.com/llvm/llvm-project/issues/244148)

### <a id="hvx-iss-014"></a>HVX-ISS-014 qf32 跨 call spill 后静默损坏

- **现象**：qf32 值跨 call 活跃时被普通 vmem spill / reload，重载后仍被当 qf32 用 → 静默错。
- **影响 / 版本**：hexagonv79、`+hvxv79,+hvx-length128b`；`+hvx-qfloat` 对 v68+ 自动启用；open。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue open。
- **根因 / 当前假设（issue 作者）**：qf32 与 sf 在 MVT（v32f32）与 regclass 上相同，allocator 不知道 extended state；`-verify-machineinstrs` 是干净的。
- **复现线索**：issue 的 `qf32_call_spill` IR（让 qf32 跨 opaque call 存活）。
- **处理方式**：作者称 `-disable-qfp-opt` 使问题消失；也可先把值转为 `.sf` 再 spill。
- **来源**：[llvm/llvm-project#204825](https://github.com/llvm/llvm-project/issues/204825)、[V85 HVX PRM § extended state](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html#handling-the-extended-state-of-hvx-floating-point)

### <a id="hvx-iss-015"></a>HVX-ISS-015 -fno-integrated-as 未转发 -mhvx 特性

- **现象**：加 `-fno-integrated-as` 时，外部汇编器不认 HVX 指令。
- **影响 / 版本**：`clang -target hexagon-unknown-elf -mhvx -mcpu=hexagonv79 -fno-integrated-as -c test.c`；closed 2026-11-20。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue 已 closed。
- **根因 / 当前假设（issue）**：clang 未把 `-mhvx` 等 target features 转发给 external assembler。
- **复现线索**：用上面命令编译任意 HVX 代码。
- **处理方式**：用 integrated assembler（默认）；若必须 external，确认工具链已含修复（未验证）。
- **来源**：[llvm/llvm-project#212471](https://github.com/llvm/llvm-project/issues/212471)

### <a id="hvx-iss-016"></a>HVX-ISS-016 llvm.minimum / maximumnum 的 NaN 语义错

- **现象**：`llvm.minimum` / `maximum` 与 `minimumnum` / `maximumnum` 都被选成同一条 `vmin.sf` / `vmax.sf`，NaN 结果不符合 LangRef。
- **影响 / 版本**：v73、v79 的 128B HVX，f32 与 f16；作者称 hexagon-sim 与 v79 设备一致；open。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue open。
- **根因 / 当前假设（issue 作者）**：一条指令无法同时实现两套 NaN 规则，backend 未区分。
- **复现线索**：issue 的 4 个函数 IR；对照 NaN 操作数表。
- **处理方式**：无；严格 NaN 语义下避免依赖这两个 op，或加显式判断。
- **来源**：[llvm/llvm-project#252291](https://github.com/llvm/llvm-project/issues/252291)

### <a id="hvx-iss-017"></a>HVX-ISS-017 packetizer 把 HVX spill 与别名标量 store 同包

- **现象**：`<20 x float>` 的 variable-index insertelement 经 stack slot 展开时，packetizer 把 HVX spill 与 aliasing scalar store 放同一 packet，scalar store 被覆盖 → 插入值丢失。
- **影响 / 版本**：v79 128B；closed 2026-12-02（有 referenced commit）。
- **证据 / 状态**：E3 · 待验证 · `watch`；上游 issue 已 closed。
- **根因 / 当前假设（issue 作者）**：packetizer 对 store→store 顺序依赖的判断有误（issue 未确认根因）。
- **复现线索**：issue 的 `repro.ll`：`llc -mtriple=hexagon -mcpu=hexagonv79 -mattr=+hvxv79,+hvx-length128b repro.ll`。
- **处理方式**：避免跨 spill 的 aliasing scalar store；升级含修复的版本（未验证）。
- **来源**：[llvm/llvm-project#246036](https://github.com/llvm/llvm-project/issues/246036)

## 6. 待观察（不算 issue）

- `--coredump`：simulator 有该开关，但本 bundle 的 LLDB 指南找不到载入 core 的命令 → 文档缺口，待确认。
- Resource Analyzer 的 `--dsp` 文档列表到 v68；V85 是否正式支持未写 → 待确认。
- `--pmu_statsfile` 与 `--packet_analyze` 同一次运行并用是否都有效 → 待确认。
- 自动向量化文档中“浮点不能向量化”与别处说支持浮点向量化的表述不一致（见 [07-decision-guides.md](07-decision-guides.md)）→ 待目标工具链确认。

## 7. 复现与升级规则

- E3 → E4 的唯一路径：按 [04-debugging.md](04-debugging.md) 建立最小复现，固定 `-mv / -mhvx / -mhvx-length`、编译器版本与 flags、输入，再跑 `hexagon-sim --timing` 与差分。复现后把证据级别改为 E4，状态可进 `triage`，并链接实验记录。
- 无复现时保持 `watch`。若上游修复 / 关闭，保留原卡并更新“上游 issue”状态，不把 `closed` 当成本地 `fixed`。
- 任何 workaround 都写适用版本与来源；不要把它当“根因”。

## 8. 来源

- 官方文档：卡片内链接；入口为 [Hexagon LLVM Tools 23.0 文档索引](https://docs.qualcomm.com/bundle/publicresource/80-N3040-23/topics/index.md)。
- 公开 issue（访问 2026-12-17，llvm/llvm-project）：[#245360](https://github.com/llvm/llvm-project/issues/245360)、[#244148](https://github.com/llvm/llvm-project/issues/244148)、[#204825](https://github.com/llvm/llvm-project/issues/204825)、[#252291](https://github.com/llvm/llvm-project/issues/252291)、[#246036](https://github.com/llvm/llvm-project/issues/246036)、[#212471](https://github.com/llvm/llvm-project/issues/212471)。

## 核验记录

- 2026-12-17：依据 V85 HVX PRM / V85 PRM PMU events / LLVM Tools 23.0 工具文档与 llvm/llvm-project issue 建立 v0.1；全部为 E1/E3，无本地复现（E4）。

## 相关文档

- [04 调试手册](04-debugging.md)（复现流程）
- [01 HVX 架构与执行模型](01-hvx-architecture-and-model.md) · [02 内存与数据搬运：VMEM、VMEMU、VTCM、scatter/gather 与 L2FETCH](02-memory-l2fetch-vtcm.md) · [05 指令组合与优化配方](05-instruction-patterns.md)
- [07 决策指南](07-decision-guides.md) · [08 术语表](08-glossary.md) · [issue-card 模板](../templates/issue-card.md)