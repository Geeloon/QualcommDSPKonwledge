# 01 HVX 架构与执行模型（V85 基线）

> 版本：v0.1 ｜ 适用：Hexagon V85 HVX（80-N2040-72 Rev AA）；版本差异对照 V75–V85 ｜ 最后核验：2026-12-17 ｜ 证据：E1 官方文档 + E2 已标注推导 ｜ 本版无本地编译与硬件实测
>
> **来源约定**：`V85 HVX PRM` = *Hexagon V85 HVX Programmer’s Reference Manual*（80-N2040-72）；`V85 PRM` = *Hexagon V85 Programmer’s Reference Manual*（80-N2040-71）；`LLVM 23.0` = *Hexagon LLVM Tools 23.0*（80-N3040-23）文档集。文内链接为 2026-12-17 实际抓取的官方页面，`§` 后为章节名；把链接中的 `/topic/<name>.html` 换成 `/topics/<name>.md` 可读同一节的 Markdown 镜像。

## 先看结论

1. **HVX 是可选的 SIMD 协处理器扩展，不是独立核心。** HVX 指令与普通 Hexagon 指令可在同一个 VLIW packet 中混排，并可读取标量核心的源操作数（`Rt`/`Rtt`）。[V85 HVX PRM § SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor)
2. **V85 的向量宽度是 1024 bit = 128 B，另有 64 B 编译模式。** 32 个向量寄存器 `V0`–`V31` 可组成向量对；4 个谓词寄存器 `Q0`–`Q3` 各有 1 bit/byte，即 128 bit。[V85 HVX PRM § Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-length)、[§ Vector registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-registers)
3. **VLIW 有两层硬约束：Hexagon slot（0–3）与 HVX 资源（load / store / shift / permute / 2×multiply）。** 资源不可超订；不在白名单内的 slot 组合非法；非法 packet 的硬件行为未定义。[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)、[§ Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction)
4. **latency 是 implementation-defined。** 文档给的是 early source 规则与 `Input latency` 分类（0/1/2），不是可直接套用的周期数或吞吐承诺。[V85 HVX PRM § Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)
5. **V75→V85 的主干模型未变**（长度、寄存器、资源表、slot 表、latency 规则基本一致）；V79/V81/V85 的 revision history 是各自相对上一版的修订记录，**不能把 V85 revision AA 的清单当作相对 V75 的差异**。不要把 V75 的 qfloat 规则直接套到 V79+；判断某条指令能不能用，必须查目标代际的 ISET。[V85 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html)

## 1. HVX 在 Hexagon 中的位置与执行模型

### 1.1 SIMD 协处理器，与标量共用一个 VLIW 发射窗口

V85 HVX PRM 把 HVX 描述为 “an optional coprocessor”：一块包含向量寄存器、向量计算单元与 dedicated memory 的 SIMD 协处理器，用来扩展基础 Hexagon ISA 的影像/视觉类并行负载能力（[§ SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor)）。HVX 是 load-store 架构：compute 操作数来自寄存器，load/store 在内存与寄存器间搬数据（[§ Registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers)）。

两个容易忽视的“位置”事实：

- HVX 指令 “use HVX compute resources and can freely mix with normal Hexagon instructions in a very long instruction word (VLIW) packet”；它们也 “can also use scalar source operands from the core”（[§ SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor)）。因此 packet 内可同时有标量指令、标量 load/store 与 HVX 指令，slot 也共用同一套 0–3。
- V85 PRM 的 [§ Execution units](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#execution-units) 把两个相同的 X unit 描述为各含 64-bit shifter 与一个带 4 个 16×16 乘法器的 vector multiply/accumulate unit，“to support both scalar and vector instructions”。不要把 HVX 想成完全独立、可无限并行的另一颗核：它受同 packet 的 slot 与 HVX 资源表约束。
- HVX 是否存在于具体 SKU 是 “optional”、由实现决定的（同样的措辞见 [§ SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor)）；文档没有给出某 SoC 必有的保证。

V85 PRM 的 [§ Instruction sequencer](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#instruction-sequencer) 说 sequencer 每周期处理 1–4 条指令的 packet；packet 多于一条时并行执行。通用规则见第 3 节。

### 1.2 向量上下文：谁在“拥有” VRF

- **向量上下文（vector context）** = 向量寄存器文件 + 向量谓词文件 + 执行 HVX 指令的能力（[§ Vector contexts](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-contexts)）。
- 标量硬件线程**动态**关联到一个向量上下文；多个硬件线程可并行，各自用不同的上下文。**支持的上下文数由实现定义**；每个 `SSR.XA` 取值只承诺 “if it is available”。
- V85 文档列 `SSR.XA = 0…7` 分别对应 vector context 0…7；V75 文档用的是 `SSR:XA = 4…7` 对应 context 0…3（见第 5 节）。
- “标量核心的线程数可以大于等于上下文数”；当上下文少于线程时，LLVM runtime 文档要求先用 `SIM_ACQUIRE_HVX` / `acquire_vector_unit()` 取得 HVX 引擎，用完 `SIM_RELEASE_HVX`；release 会复位 `SSR:XA` 与 `SSR:XE`，此后执行 HVX 指令会触发 `SSR:CAUSE` 0x16 的非法协处理器指令异常（[LLVM 23.0 § SIM_ACQUIRE_HVX](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#sim-acquire-hvx)、[§ acquire_vector_unit()](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#acquire-vector-unit)）。
- 官方还提醒：HVX packet 跨多个周期并在 context 间时间交错，“using all contexts **might** be required to reach peak compute bandwidth”（[§ Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)）。这是带 “might” 的定性说明，不是可复制的调优数字。

### 1.3 内存侧的位置（只给定位，细节见 02）

VMEM 指令用 Hexagon 通用寄存器 `R0`–`R31` 形成地址，访问大小是向量长度；与标量 load/store 共享同一 32-bit 虚拟地址空间，硬件维护一致性（[§ Memory access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#memory-access)）。HVX 向量处理器**直接连 L2**：“VMEM loads/stores move data to/from L2 and do not use L1 data cache. To ensure coherency with L1, VMEM stores check L1 and invalidate on hit.”（[§ Maximizing performance of the vector memory system](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#maximizing-performance-of-the-vector-memory-system)）VTCM、L2FETCH、scatter/gather 与内存一致性细节留给 [02 内存文档](02-memory-l2fetch-vtcm.md)。

## 2. 数据模型：向量长度、寄存器与谓词

### 2.1 1024-bit 向量与元素

V85 HVX 支持 **1024-bit（128 byte）** 向量；文档同时建议把向量长度当作“任意的 2 的幂常量”以便移植（[§ Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-length)）。一个向量寄存器可按元素类型解释为 32 个 word、64 个 halfword 或 128 个 byte；字节序为 little-endian，“lowest byte in the least-significant position”（[§ Vector registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-registers)）。

元素类型后缀：`.b`/`.ub`（signed/unsigned byte）、`.h`/`.uh`、`.w`/`.uw`、`.qf16`/`.qf32`（16/32-bit HVX floating point）、`.hf`/`.sf`（half/single precision）；完整列表与示例见 [§ Vector compute instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-compute-instructions)。

**混合元素宽度**的规则要记住：较小元素操作数用单个向量寄存器，较大（两倍）元素操作数用向量寄存器对；“One vector in a pair contains even elements and the other odd elements.”（同节）例如文档的 `v5:4.w = vmpy(v0.h,v1.h)`（16×16→32 的 widening multiply）。

### 2.2 32 个数据寄存器与向量对

- 32 个向量寄存器 `V0`–`V31`，每寄存器一个向量长度。它们 “are not for addressing or control information … only accessible using HVX compute or load/store instructions”（[§ Registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers)）。
- 向量对记法如 `V5:4.w = vadd(V3:2.w, V1:0.w)`（[§ Vector data registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers)）。伪代码中的 `Vdd.v[0]`、`Vdd.v[1]` 是这一对的两个成员。
- **反向向量对（reversed vector pairs）**：V85 支持对 destination 和 pair 源“把寄存器号翻转”，例如 `v7:6.b = vadd(v3:2.b, v4:5.b)` 的反向写法 `v6:7.b = vadd(v2:3.b, v4:5.b)`；这会改变输入运算：原式 `V7=V3+V4, V6=V2+V5`，反向式 `V6=V2+V4, V7=V3+V5`（[§ Reversed vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#reversed-vector-pairs)）。V75 同名能力叫 “Unaligned vector pairs”（[V75 HVX PRM § Unaligned vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-registers.html#unaligned-vector-pairs)）。
- 就此次抓取的 V85 文档而言，寄存器章节**没有**写“向量对必须从偶数号开始”的一般规则，反而明确支持反向对；因此不要机械套用 V85 PRM 中标量 `R1:0` 式对的“首寄存器为奇数”规则（[V85 PRM § Register pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_registers.html#register-pairs)）。具体到某条指令的合法 pair 编码，以该指令的 “Class / Slots / Encodings” 为准（E2 提醒，待编码表核对）。
- **VRF↔GRF**：`Rd.w=extractw(Vu,Rs)`（`Rd = Vu.uw[Rs&0xF]`）与 `Vx.w=insertw(Rss)`（低 word 是数据，高 word 是下标，`Rss.w[1]&0xF`）。一个 packet 最多两条 insert 或一条 extract；extract 有长延迟停顿，**主要用于 debug**（[§ VRF to GRF transfers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vrf-to-grf-transfers)）。

### 2.3 四个 Q 谓词寄存器

- 4 个谓词寄存器 `Q0`–`Q3`，每个有 “one bit per byte of vector length”（128 B 模式下 128 bit）（[§ Vector registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-registers)、[§ Vector predicate registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-predicate-registers)）。
- `Q3 = vcmp.eq(V2.w, V5.w)`：对 32-bit 字段比较后，谓词里 “the corresponding 4-bit field is set”；半字操作每 halfword 2 bit，byte 操作每 byte 1 bit（[§ Vector predicate registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-predicate-registers)）。
- `vmux` 按**每个 byte 对应的谓词 bit** 从两个源里选 byte（`V4 = vmux(Q2, V5, V6)`）；谓词也可用于 `if Q0 vmem(R1++M1) = V20` 的 byte-enabled 部分 store（[§ Predicate stores](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#predicate-stores)）。
- 由此可推出：谓词不是“每元素 1 bit”的通用 mask。做 word 级 mask 时要按文档的 4-bit/word 编码来用（如 vcmp 的产物），不能按位自行收缩（E2 推导）。

### 2.4 对齐：向量内存 vs 标量内存

这是最容易被标量规则误导的地方。

- 标量 PRM 写 “Data must be aligned to its native access size”，未对齐会产生 memory-alignment exception（[V85 PRM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#alignment)）。
- HVX 的 [§ Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment) 则说：“Unlike on the scalar processor, an unaligned pointer (a pointer that is not a multiple of the vector size) does not cause a memory fault or exception. When using a general VMEM load or store, the least-significant bits of the address are ignored.” 文档示例写 `VMEM(R0) = V1 // Store to R0 & ~(0x3F)`。
- 该示例的掩码是 64 B 对齐（`0x3F`），与 64-byte 向量模式一致；**128-byte 模式下按同节“忽略低位”的规则应为 128 B 对齐**（低 7 位被忽略），但原文没有单独给 128B 示例——这是 E2 推导，列入待确认。
- 真正跨向量边界的未对齐访问要用 **VMEMU**：“generate multiple accesses to the L2 cache and use the permute network to align the data”（[§ Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)）。官方在 [§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data) 说 VMEMU “access multiple L2 cache lines and are expensive in bandwidth and power”，建议把数据结构按向量边界对齐、用 padding。
- 另一个容易错位的地方：**`vmem(R1+#4)` 的 `#4` 是向量个数，不是字节数**——“The immediate increment and post increments values are vector counts … byte offset is in multiples of the vector length”（[§ Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)）。
- LLVM 文档提醒应使用 `hexagon_types.h` 的 `HVX_Vector` / `HVX_VectorPair` / `HVX_VectorPred`，以保证向量数据的正确对齐（[LLVM 23.0 § HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。

## 3. VLIW packet、资源、slot 与 latency

### 3.1 Packet 的通用规则

- 一个 packet 含 **1–4 条指令**（外加 end loop）；未显式用花括号分组的单条指令就是单指令 packet（[V85 PRM § Instruction packets](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#instruction-packets)、[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)）。`endloopN` 不占 slot（[§ Resource constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#resource-constraints)）。
- 形成 packet 要同时满足资源、分组、依赖、顺序、对齐五类约束（[§ Instruction packets](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#instruction-packets)）。**资源不能超订**；“The assembler should check and flag invalid packet combinations. When an invalid packet executes, the behavior is undefined.”（[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)）HVX PRM 的 § Memory instruction slot combinations 还写：不在表内的组合由汇编器拒绝，硬件执行非法 packet 时产生 invalid packet error exception（[§ Memory instruction slot combinations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#memory-instruction-slot-combinations)）。
- **语义**：packet 内的指令并行读源、执行、并行写目的（[§ Packet execution semantics](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#packet-execution-semantics)）；packet 原子，单一 PC，分支不能跳到 packet 中间（[§ Sequencing semantics](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#sequencing-semantics)）。例外是 dual stores、dual jumps、new-value stores 等少数特性（同节 Note）。
- **依赖**：packet 内不能两条指令写同一目的寄存器（通用寄存器会触发异常；predicate/control 寄存器多写为未定义）；多个 compare 写同一谓词可做逻辑 AND（[§ Dependency constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#dependency-constraints)）。
- **顺序**：汇编里指令书写顺序随意（除 dual jumps），由汇编器编码为 “Slot 3 → Slot 0”；内存中 packet 按 slot 严格递减排列，空 slot 跳过、不需要 NOP；若指令能放进更高编号的空 slot 就必须放（[§ Ordering constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#ordering-constraints)）。
- **对齐**：packet 必须 32-bit 对齐；跳到跨 16-byte 边界的 packet 会产生 1 cycle 的取指停顿（[§ Alignment constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#alignment-constraints)）。

- 通用分组约束的几个例子：ST 类只在 dual store 时可放 slot 1（此时 slot 0 也必须是 ST 类）；J 类只在 dual jumps 等特定组合可成对；部分 SYSTEM 类指令须在 slot 0 且只可与 ALU32/XTYPE 同 packet；`brkpt`、`trap`、`pause`、`icinva`、`isync`、`syncht` 必须独占 packet（[§ Grouping constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#grouping-constraints)）。

### 3.2 HVX 资源与占用

HVX 有这些资源：**load、store、shift、permute/shift、两个 multiply**。“Each HVX instruction consumes some combination of these resources … VLIW packets cannot oversubscribe resources.”（[§ VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)）。V79 起文档明确补充 “The permute resource allows shift resource instructions.”（[§ VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)；[V79 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/hvx-revision.html)）。

**HVX execution resource usage**（[§ Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)）：

| 指令 | 使用的 HVX 资源 |
|---|---|
| Histogram | 全部 |
| Unaligned memory access | load、store、permute |
| Double vector cross-lane permute | permute、shift |
| Cross-lane permute | permute |
| Shift | shift |
| Double vector & halfword multiplies | 两个 multiply |
| Single vector | 任一 multiply |
| Double vector ALU operation | 任一对 shift+permute，或两个 multiply |
| Single vector ALU operation | shift、permute 或 multiply 之一 |
| Aligned memory | shift/permute/multiply 之一 + load 或 store 之一 |
| Aligned memory (.tmp/.new) | 仅 load 或 store |
| Scatter（单向量索引） | store + shift/permute/multiply 之一 |
| Scatter（双向量索引） | store + (shift+permute 或 两个 multiply) |
| Gather（单向量索引） | load + shift/permute/multiply 之一 |
| Gather（双向量索引） | load + (shift+permute 或 两个 multiply) |

注意“单向量 ALU”可以落在 shift/permute/multiply 任一上，而“对齐内存”除了 load/store 还额外占 shift/permute/multiply 之一；“unaligned memory access” 还要占 permute；“Histogram” 占全部。

### 3.3 Slot 映射与允许的内存组合

**指令 → Hexagon slot**（[§ Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction)）：

| 指令 | Hexagon slot | 附加限制 |
|---|---|---|
| Aligned memory load | 0 或 1 |  |
| Aligned memory store | 0 |  |
| Unaligned memory load/store | 0 | slot 1 必须为空；packet 最多 3 条指令 |
| Scatter | 0 |  |
| Gather | 1 | slot 0 需有 `.new` store |
| Vextract | — | 只能独占 packet |
| Histogram | 0、1、2 或 3 | 同 packet 需有 `.tmp` load |
| Multiplies | 2 或 3 |  |
| Using full 32–64 bit R | 2 或 3 |  |
| Simple ALU、permute、shift | 0、1、2 或 3 |  |

**内存指令 slot 组合**（[§ Memory instruction slot combinations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#memory-instruction-slot-combinations)）：只有下表列出的 `Slot 0 / Slot 1` 配对合法，未列出者 invalid。

| Slot 0 | Slot 1 |
|---|---|
| VMEM Ld | Nonmemory |
| VMEM St | Nonmemory |
| VMEM Ld | Scalar Ld |
| Scalar St | VMEM Ld |
| Scalar Ld | VMEM Ld |
| VMEM St | Scalar St |
| VMEM St | Scalar Ld |
| VMEM St | VMEM Ld |
| VMEMU Ld | Empty |
| VMEMU St | Empty |
| .new VMEM St | Gather |
| Scatter | Nonmemory |
| Scatter | Scalar St |
| Scatter | Scalar Ld |
| Scatter | VMEM Ld |

要点：aligned store 只能 slot 0；unaligned load/store 只能 slot 0，且 slot 1 必须空、packet 最多 3 条；`gather` 在 slot 1，必须有 slot 0 的 `.new` store；`Vextract` 只能独占 packet；histogram 可任选 slot，但要有 `.tmp` load 同 packet；乘法和“用满 32/64 bit R”的指令只能在 slot 2 或 3；简单 ALU/permute/shift 可任意 slot。

### 3.4 double-vector 指令

“Certain instructions consume a pair of resources, either both the shift and permute as a pair or both multiply resources as another pair … double vector instructions … because they use two vector compute resources. Halfword by halfword multiplies are double vector instructions …”（[§ Double vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#double-vector-instructions)）。典型：`Vdd`（向量对）目的，如 `Vdd.w=vmpy(Vu.h,Vv.h)`——偶数结果进 `Vdd.v[0]`、奇数结果进 `Vdd.v[1]`（[§ Multiply double resource vector by vector](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-double-resource-vector-by-vector)）。

**不要把 “double vector” 与 “64-byte 模式” 或 “加倍向量长度” 混为一谈**：它说的是指令占用两个 HVX 资源（shift+permute 或双 multiply），不是把 128 B 变成 256 B（E2 提醒）。

### 3.5 同 packet 数据流：`.tmp` / `.cur` / `.new`

- **`.tmp`**：load 数据不写寄存器文件；“A register must be specified, but it is not overwritten.” 不占 vector ALU 资源；但其目的寄存器不能是该 packet 中的 accumulator，否则行为未定义（[§ Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)）。
- **`.cur`**：与 `.tmp` 类似，但会写入寄存器文件，因此消耗一个 vector ALU 资源（同节）。
- **`.new`**：store 本 packet 内刚产生的值；不读写寄存器文件，不占 vector ALU 资源；“The store must be in slot 0.”（[§ New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store)）。新值编码里 producer 必须比 consumer 提前 1–3 条 HVX 指令（“ahead” 指内存地址更低的指令，计数不计空 slot、constant extender 与标量指令）（[§ New-value operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#new-value-operands)）。示例 `O4.new` 即表示 2 words 之前的 producer。
- 还有 **`.tmp` 例子**（官方原文，**未在本地编译**）：

```
{
    V2.tmp = vmem(R1+#1)                 // Data loaded to a tmp
    V5:4.ub = vadd(V3.ub,V2.ub)          // Use loaded data as V2 source
    V7:6.uw = vrmpy(V5:4.ub,R5.ub, #0)
}
```

（[§ Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)，保留原文写法。）

- 除这些显式数据流外，**packet 内默认是并行语义**：不要假设“第一条的写结果能被第二条读到”（E2 总结，依据 § Packet execution semantics）。

### 3.6 Latency：没有公开固定值，只有 early source 与 input latency

“Latencies are implementation-defined and can change with future versions.”（[§ Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)）文档故意不给完整周期表。可以核对的是：

- packet 跨多个 clock cycle，但通常流水化到 “issue and complete a packet on every context cycle”；contexts 时间交错。“using all contexts might be required to reach peak compute bandwidth.”
- 除 histogram、extract 等少数例外，packet 的结果在开始执行后的固定时间产生；但**对源操作数的需求时间**不同：需要更多流水线的指令要 “early sources”。“Only HVX registers are early source registers.” early source 包括：乘法器的输入（accumulate 的 accumulator 不算）、shift/bit-count 的 shifted/counted 寄存器、permute 的被置换寄存器、unaligned store 的数据（[§ Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)）。
- “An early source register produced in the previous vector packet can incur an interlock stall. Software should strive to schedule an intervening packet between the producer and an early source consumer.” 官方例：`V0=vadd(...)` 后紧接 `V1=vmpy(V0,R0)` 会 STALL，而 `V2=vsub(V2,V1)` 不会；`V5:4=vunpack(V2)` 会 stall 等（同上）。
- **accumulator 规则**：三向量源且用 accumulator（`Vx`）的指令，其 accumulator 必须在**前一个 packet** 产生才能避免 stall；`HVX_ACC_ORDER` PMU 事件报告此类 stall（[§ Avoiding accumulator stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#avoiding-accumulator-stalls)）。
- **`Input latency` 列**（[§ Slot/resource/latency summary](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#slot-resource-latency-summary)）只有 0/1/2：ALU 类为 1；abs-diff、8/16-bit multiply、cross-lane、shift/count 为 2；aligned store 1、`.new` store 0、unaligned store 2；gather/scatter 1；histogram 2；extract 1；load 为 “–”。**文档没有在该表里给该列下单位定义**；它与 “early source” 列表大体吻合（值为 2 的 multiply、cross-lane、shift 等正是 early source 类别；abs-diff 也标 2，但原文的 early source 列表未单独点名它），**更像“输入提前量等级”而不是总执行延迟**（E2 推导；别当作实际 cycle 数）。
- 想确认实际 stall，用 HVX PMU：`HVX_REG_ORDER`（interlock stall）、`HVX_ACC_ORDER`（accumulator 未在前一 context cycle 产生）、`HVX_PKT_PARTIAL` 等（[V85 HVX PRM § HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)）。本版没有目标机，这些只能列为待实测。

> 官方把“不用自己管 latency”的路径写成：“Programmers can avoid the need to manage the latency rules by utilizing intrinsics and letting the compiler’s scheduler optimize the latency scheduling.”（[§ Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)）

## 4. 对 C/C++ intrinsics 与汇编写法的影响

### 4.1 编译期：先固定“面向哪个 HVX、多宽”

- 用 `-mv85` 选 Hexagon 处理器版本，用 `-mhvx` 开 HVX（默认 HVX 协处理器版本 = 处理器版本），或 `-mhvx=version` 显式指定（[LLVM 23.0 § Processor version](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version)；该页的 `-mhvx=version` 列表缺 `V83`，列入待确认）。
- 用 `-mhvx-length=64B|128B` 选向量长度；Clang 23.0 文档说未指定时 128 B 是所有支持处理器的默认值，并警告 64 B 模式即将弃用；但 [§ Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization) 又写默认向量长度 “depends on the specific HVX version”，两处说法不一致——所以总是显式传 `-mhvx-length`（[同上](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version)、[§ HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。
- **同一个源文件只能含一种向量宽度的 HVX 指令**；同一可执行文件可在链接期合并分别按 64B/128B 编译的 object（[§ HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。跨模式函数调用的 ABI 未在文档说明 → 待确认。
- 想用编译器自动向量化，必须同时：`-O*` + `-mhvx` + `-fvectorize`（默认关闭！）+ 建议显式 `-mhvx-length`；再用 `-Rpass=loop-vectorize` / `-Rpass-missed=...` / `-Rpass-analysis=...` 看反馈（[§ Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)）。
- 预处理宏：`__HVX__`、`__HVX_<ARCH>__`、`__HVX_LENGTH__`（64 或 128）可用于条件编译（[§ Predefined symbols for HVX coprocessor versions](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html#predefined-symbols-for-hvx-coprocessor-versions)）。不要硬编码 128。
- 浮点：`-mhvx-ieee-fp` / `-mhvx-qfloat` 等选项及 V79 后语义变化见 [§ HVX and floating-point code generation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-and-floating-point-code-generation)；这不是本文范围。注意 V79 起 “Qfloat” 改称 HVX floating point 且 “changed to achieve IEEE-754 compliance”（第 5 节）。

### 4.2 Intrinsics：让编译器调度，但要喂对类型和约束

- HVX instruction intrinsics 在 `hvx_hexagon_protos.h`；`HVX_Vector`、`HVX_VectorPair`、`HVX_VectorPred` 等类型在 `hexagon_types.h`；`Q6_` 前缀的 intrinsic 对应指令（[LLVM 23.0 § HVX-specific library](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html#hvx-specific-library)）。
- 例（官方示例，未在本地编译）：`v1 = Q6_V_vzero(); v2 = Q6_V_vzero(); result = Q6_W_vcombine_VV(v1,v2);`；从 vector pair 读低/高向量：`Q6_V_lo_W(vp)`、`Q6_V_hi_W(vp)`（同页）。
- 每条指令页都列了 C intrinsics。例如 `Vd.b=vabs(Vu.b)` → `HVX_Vector Q6_Vb_vabs_Vb(HVX_Vector Vu)`（[§ Absolute value](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#absolute-value)）。写之前先查这一页，不要凭记忆拼 intrinsic 名。
- 用 intrinsics 的主要收益是编译器替你排 packet、选 slot、安排 early source 距离；但**不能改变**资源总账：编译器仍只在合法 packet 内调度（E2 推导）。把 64 B 与 128 B intrinsic 混进同一 translation unit 也不行（4.1）。
- `HVX_Vector` 是 generic vector data type，官方要求用它以保证对齐（4.1 的链接）。把 `int*` 随手指针强转成 `HVX_Vector*` 或自行拼对齐要自证满足向量对齐（E2）。

### 4.3 函数调用约定（会影响 C 与汇编的接口）

- 向量参数：`V0`–`V15`；向量对参数用 `W0`–`W7`（`V1:V0`…）。放 pair 的“第一个可用寄存器应为偶数”；被跳过的寄存器可被后续参数复用（例：`Vector, VectorPair, Vector` → `V0`, `V3:V2`, `V1`）。返回值：`V0` 与 `V1:V0`；可变参数向量参数走栈。**所有向量寄存器（含谓词）都是 caller-saves**（[LLVM 23.0 § Vector register usage for function calls](https://docs.qualcomm.com/doc/80-N3040-23/topic/parameter-passing.html#vector-register-usage-for-function-calls)）。
- HVX boolean vector（`vXi1`）有单独提升/拆分规则，例如 128-byte 模式下 `v16i1` → widen 到 `v32i1` 再 promote 到 `v32i32`，`v32i1` → `v32i32`，`v64i1` → `v64i16`；`vXi1`（X≥128 且 2 的幂）拆成 (X/128) 个 `v128i1` 并 promoted 到 `v128i8`（[§ HVX Calling Conventions for vXi1 Call Operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/parameter-passing.html#hvx-calling-conventions-for-vxi1-call-operands)）。
- 结论（E2）：手写汇编函数若与 C 混用，必须按上述寄存器/返回值约定；任何跨 C 调用的“寄存器原样保留”假设都不成立。

### 4.4 汇编：packet 是显式写出来的

在汇编里，花括号 `{ ... }` **显式**定义 packet（[V85 PRM § Instruction packets](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#instruction-packets)），因此写汇编的人就是 packet 的规划者：资源、slot、依赖、顺序的合法性都要自己保证。以下步骤是 E2 工程推导（规则依据见前文）：

1. 查指令的 `Class: HVX (slots ...)` 和 `Note`（如 “uses both HVX multiply resources”、“uses the HVX permute/shift resource”）。**逐条指令**的 class/slot 比 summary 表更权威（[V85 HVX PRM § HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html)）。
2. 按 3.2/3.3 的表把候选指令摆进 4 个 slot；不占用的 slot 直接空着，不需要 NOP。slot 0 的 store、slot 1 的 gather、slot 2/3 的 multiply 是常见硬点。
3. 检查同 packet 无重复目的、`.new`/`.tmp` 的规则；需要跨 packet 的 early source 时插入至少一个 intervening packet；accumulator 跨 packet 要满足前 packet 产生的规则（3.6）。
4. 用 `-S` 看编译器产出的 packet（官方示例见 [§ Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)）、用汇编器验证；`-mno-packets` 仅 `-O1`/`-O2` 支持（[LLVM 23.0 § Processor version](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version)）。**不要关掉 packet 化来“省事”**。
5. 非法 packet 是 undefined behavior，不是“可能慢一点”（[V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)）。

官方一个小例子（来自 [§ New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store)，**未在本地编译**）：

```
{
    V20.w = vmax(V0.w, V1.w)
    vmem(R1+#1)= V20.new
}
```

## 5. V75 → V85：主干对照与各代修订记录

先给结论：**长度（1024-bit）、32×V、4×Q、HVX 资源表、slot 映射/组合表、latency 规则等主干在 V75→V85 的文档中一致**（逐节对比 V75 与 V85 HVX PRM 的 introduction / registers / vector-instructions 得到，E1）。可核对的相同点与修订线索如下（E1，除注明外）；**各版 revision history 代表相对上一版的更新，不是从 V75 起算的“新增清单”**，尤其 V85 行不可直接当作 V75→V85 的差异：

| 版本 | 修订记录摘要 | 来源 |
|---|---|---|
| V75 | 基线；已存在 “Unaligned vector pairs”；VLIW packing 段落**没有** “permute allows shift” 一句；`SSR:XA = 4…7` 映射 context 0…3 | [V75 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html#vliw-packing-rules)、[§ Unaligned vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-registers.html#unaligned-vector-pairs)、[§ Vector contexts](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html#vector-contexts) |
| V79 | 1) “Permute resource now allows shift resource instructions”；2) Qfloat 改名 HVX floating point，并改为 IEEE-754 compliance；3) 新增 multiply by scalar register 的 HVX FP 指令；4) 更新 reversed vector pair 措辞；5) 补充 dot-new 向量操作描述 | [V79 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/hvx-revision.html) |
| V81 | 新增 HVX FP convert（`Vd.qf32=Vu.sf` 等）、IEEE convert（`Vd.f8=Vu.qf16`）、double convert（`Vdd.qf16=Vu.f8`）、`vilog2` 取指数、FP abs/neg；mixed subtract；`vcmp.eq`（hf/sf，含 NaN 检测）与 min/max 的 NaN 传播；`valign4` | [V81 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/src_hvx-revision.html) |
| V83 | “AA, September 2026: No changes” | [V83 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-70_v83_hvx_prm_src_hvx-revision.html) |
| V85 | Rev AA（2026-09）的 revision history（**相对上一版 V83**）：提及 double-resource saturating add/sub、`vadd/vsub(...):sat` 输出 `.uh`、`uw` min/max、unsigned `vnavg`、piecewise `vmpa/vmps` 的 Rtt 等新形式、double-resource/32×16 的 `vmpy` 变体、`vabsdiff` 的 uw 形式等。**这不等于相对 V75 的新增**：V75 ISET 已有 signed `vnavg`、部分 `vmpa`/`vmpye`/`vmpyo` 形式；逐条可用性须对照目标代际 ISET。 | [V85 HVX PRM § HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html) |

> **不要把 revision history 当成 V75→V85 的差异清单**：V85 的 [HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html) 是相对上一版 V83 的记录；V75 的 [HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-instruction-set.html) 已含 signed `vnavg`、部分 `vmpa`/`vmps`、`vmpye`/`vmpyo` 形式。本版没有完成 V75→V85 的逐条指令可用性矩阵；判断某条指令能否使用，必须以目标代际 ISET 与工具链为准。

其他文档层面的差异（不要当成硬件能力变化）：

- V75 的 **“Unaligned vector pairs”** 在 V85 改称 **“Reversed vector pairs”**，V79 修订记录说的是 “Updated … wording”，不是新增能力。
- V75 引言写 `SSR:XA = 4…7`（context 0…3），V79 起改为 `SSR.XA = 0…7`（context 0…7）。上下文数仍明确是 **implementation-defined**，且每个都带 “if it is available”。这更像文档重写，不能据此断言硬件从 4 个 context 变成 8 个（待确认）。
- 相对 V75，V85 的 HVX floating point 独立成章，并另有 HVX ISA quick reference（V81 已有）；这些是文档组织变化，不等同于新指令。
- V85 的 revision AA 与文档 “Last Published: Dec 08, 2026” 只是文档日期；某颗具体 V85 是否支持其中提到的指令，需看该 SoC 及工具链版本（待确认）。

## 6. 常见误解 / 陷阱

（每条的依据见正文对应小节；纯 E2 提醒已标注。）

1. **“HVX 是独立核心”**：不是。它是可选 SIMD 协处理器，与标量共享 packet slot；HVX 指令也读标量 `Rt`。
2. **“向量一定是 128 B”**：LLVM 23.0 仍提供 64-byte（512-bit）HVX 模式（`-mhvx-length=64B`，已标注将弃用）；同一源文件不能同时用两种宽度，模式由 `-mhvx-length` 决定。默认 128B 不代表可以忽略 `__HVX_LENGTH__`。
3. **“开了 -O2 就会自动向量化”**：自动向量化默认关闭；需要 `-fvectorize`、`-mhvx`，且建议显式 `-mhvx-length`。
4. **“未对齐的 VMEM 会像标量一样报 alignment exception”**：不会；普通 VMEM 忽略地址低位（示例 `R0 & ~(0x3F)`）；跨边界用 VMEMU，但成本高。别把标量 PRM 的 alignment 条文直接搬过来。
5. **“`vmem(R1+#4)` 的 #4 是 4 字节”**：不是，是 4 个向量（4×vector length 字节）。
6. **“double vector = 双倍宽/64B 模式”**：不是。double vector 指令指占一对 HVX 资源（shift+permute 或两个 multiply）；与 64B 模式无关。halfword×halfword multiply 就属于此类。
7. **“谓词 1 bit = 1 元素”**：不是；1 bit/byte。word compare 是在每 word 的 4 bit 上置位。`vmux` 按 byte 选。
8. **“同 packet 内可以顺序依赖”**：默认并行读源、并行写目的；只有 `.tmp`/`.cur`/`.new` 等显式形式跨指令传值，且受各自 slot/资源约束。
9. **“资源只看 load/store 数”**：aligned memory 还占 shift/permute/multiply 之一；unaligned 还占 permute；histogram 占全部；double vector 占两个资源。
10. **“任意放置 slot”**：unaligned memory 必须 slot 0、slot 1 空、最多 3 条；gather 在 slot 1 且要有 slot 0 的 .new store；Vextract 独占 packet；histogram 要有 .tmp load 同 packet；multiply 只能在 slot 2/3。
11. **“`.new` 可以跨 packet / 随便放”**：.new store 必须 slot 0，producer 是同一 packet 内前 1–3 条 HVX 指令；“ahead”只按内存地址、不数空 slot/常量扩展/标量指令（[§ New-value operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#new-value-operands)）。
12. **“`.tmp` 会写寄存器”**：.tmp 不写寄存器文件、不占 vector ALU 资源；其目的寄存器不能是 packet 内 accumulator，否则未定义。
13. **“表中 Input latency 就是执行周期”**：不是。文档没给它单位；它是输入提前量的分类（E2）。不要拿它当 fixed latency/吞吐。
14. **“累加链只要把 Vx 放前面就行”**：3 个向量源且带 accumulator 的指令要求 accumulator 在上一 packet 产生，否则可能触发 `HVX_ACC_ORDER` stall。
15. **“跨调用向量寄存器会保留”**：全部 caller-saves（含向量谓词）；向量参数 `V0`–`V15`，返回 `V0`/`V1:V0`。
16. **“V75 的规则 / qfloat 语义可以直接用在 V85”**：不行。V79 起浮点语义已改；V79/V81/V85 均有各自 revision history 的指令变化（以对应 ISET 为准）。
17. **“反向向量对是 V85 新能力”**：V75 已有（叫 unaligned vector pairs）；V79 是 wording 更新。
18. **“同一个 packet 写同一个目的寄存器是软件的事”**：依赖约束禁止；通用寄存器多写会触发 error exception，谓词/控制寄存器为未定义（有少量合法例外）。

## 7. 面向写代码的规则清单

（逐条依据见第 3–4 节；本节是检查表，不新增事实。）

**A. 编译（C/C++）**
- [ ] `-mv85`（或目标版本）、`-mhvx`（必要时 `-mhvx=…`）、`-mhvx-length=128B`（或 64B）三件事对齐。
- [ ] 要自动向量化才加 `-fvectorize`；用 `-Rpass*` 看是否命中，不要瞎猜。
- [ ] 用 `__HVX__` / `__HVX_LENGTH__` 做条件编译，不硬编码 128 和 lane 数。
- [ ] 用 `hexagon_types.h` 的 `HVX_Vector` / `HVX_VectorPair` / `HVX_VectorPred`；从 `hvx_hexagon_protos.h` 查 `Q6_...` intrinsic（对照 V85 HVX PRM 的 Intrinsics 表）。
- [ ] 一个翻译单元只用一种 `-mhvx-length`；跨模式只在链接期合并（跨模式 ABI 待确认）。

**B. 数据与对齐**
- [ ] 数据结构按向量边界对齐（padding）；不要默认 VMEMU 免费。
- [ ] 注意 `vmem(...+#k)` 的 k 单位是向量；VMEMU 会产生多次 L2 访问并占 permute 资源。
- [ ] 注意标量 alignment 规则不适用于 VMEM：普通 VMEM 会忽略地址低位（mask 待确认）。
- [ ] 谓词按 byte 粒度理解；word/halfword mask 用 vcmp 生成而不是自己拼 bit。

**C. 汇编（或读编译器 `-S` 时）**
- [ ] 查该条指令的 `Class`/`Slots`/`Note`，不要只看 summary 表。
- [ ] packet 1–4 条（+ endloop）；不超订 load/store/shift/permute/2×multiply；不在允许表里的 slot 组合不用。
- [ ] unaligned 只能 slot 0、slot 1 空、≤3 条；gather 配 slot 0 的 `.new` store；Vextract 独占；histogram 配 `.tmp` load；multiply / full-32-64-bit R 在 slot 2 或 3。
- [ ] 同一 packet 不重复写同一目的寄存器；不依赖默认并行语义下的顺序读写。
- [ ] `.new` store 在 slot 0、producer 同 packet 前 1–3 条；`.tmp` 不写寄存器也不能是 packet 内 accumulator。
- [ ] 给 early source（乘/shift/permute/unaligned store data）留间距；3-vector-source accumulator 要在上一 packet 产生。
- [ ] packet 32-bit 对齐；不要分支到 packet 中间；跨 16B 边界取指有代价。
- [ ] 用 PMU `HVX_REG_ORDER` / `HVX_ACC_ORDER` 等验证停顿来源，而不是猜。

## 8. 待实测 / 待确认

| 项 | 为什么未决 | 怎么确认 |
|---|---|---|
| 具体 SoC 的 vector context 数 | 文档写 implementation-defined；V85 `SSR.XA` 0–7 每项带 “if it is available”，V75→V79 的写法变化也可能只是文档重写 | 查具体 SoC 配置表 / 运行时查询 / 目标机 |
| 128B 模式下 VMEM 地址被忽略的位数 | 原文例子 `R0 & ~(0x3F)` 是 64B 的 mask；128B 的 mask 需推导（E2） | 看 128B 模式的汇编/文档其他章节或实测 |
| `Input latency` 的精确语义/单位 | 文档表格未给定义；本文按 early source 相关性解读（E2） | 对照原始 HTML 表题/工具链；目标机 PMU |
| 实际 stall、吞吐与最优调度 | 本版无硬件与工具链，任何性能数字都是猜测 | 固定编译选项/输入，用 PMU 与 profiler 测（见 [benchmark-protocol](../checklists/benchmark-protocol.md)） |
| 64B/128B 目标文件链接后的函数调用 ABI | 文档只说可链接期混合，未说明跨模式调用约定 | 查 ABI 手册 + 实测 |
| `-mhvx=version` 列表无 V83 | LLVM 23.0 文档列表是 V68…V91 但漏了 V83，而 `-mv83` 存在 | `hexagon-clang --help` / toolchain 实测 |
| 默认向量长度是否随版本变化 | 三处措辞不一：use-the-compilers 说 Clang 23.0 对所有支持处理器默认 128 B；HVX vector operand widths 说默认模式依 Hexagon 版本或 HVX 版本而定；automatic-vectorization 又说 default depends on the specific HVX version | 不依赖默认值：显式传 `-mhvx-length` |
| V85 revision AA 提到的指令是否所有 V85 都支持 | 修订记录是文档页的；具体 SKU/编译器支持需确认 | 查目标配置 + 编译测试 |
| 自动向量化的 FP 能力 | 同一 LLVM 页一处说支持 FP 标量向量化、另一处说 “Floating-point types cannot be vectorized” | 用 `-Rpass*` 在目标工具链核对（另见 [07 决策指南](07-decision-guides.md)） |
| 向量寄存器对的通用编号/对齐限制 | 寄存器章节未给一般规则，仅 .new 处出现 “aligned pair” | 逐指令编码表 / 汇编器校验 |

## 9. 来源与相关文档

**官方页面（均已实际抓取）**

- V85 HVX PRM：Introduction（[SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor)、[Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-length)、[Vector contexts](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-contexts)、[Memory access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#memory-access)、[Vector registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-registers)、[Vector compute instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-compute-instructions)）；[HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html)；Registers（[Vector data registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers)、[Reversed vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#reversed-vector-pairs)、[VRF to GRF transfers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vrf-to-grf-transfers)、[Vector predicate registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-predicate-registers)）；[Memory § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)；Vector instructions（[VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules)、[Double vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#double-vector-instructions)、[Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)、[Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction)、[Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)、[Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)、[New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store)、[Predicate stores](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#predicate-stores)、[Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#scatter-and-gather)、[Memory instruction slot combinations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#memory-instruction-slot-combinations)、[Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency)、[Avoiding accumulator stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#avoiding-accumulator-stalls)、[Slot/resource/latency summary](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#slot-resource-latency-summary)）；[HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)；[HVX ISA quick reference](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)；[HVX instruction set § New-value operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#new-value-operands)。
- V85 PRM：Introduction（[Hexagon V85 processor architecture](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#hexagon-v85-processor-architecture)、[Instruction sequencer](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#instruction-sequencer)、[Execution units](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#execution-units)）；Instructions（[Instruction packets](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#instruction-packets)、[Packet execution semantics](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#packet-execution-semantics)、[Resource constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#resource-constraints)、[Grouping constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#grouping-constraints)、[Dependency constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#dependency-constraints)、[Ordering constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#ordering-constraints)、[Alignment constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instructions.html#alignment-constraints)）；[Memory § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#alignment)；[Registers § Register pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_registers.html#register-pairs)。
- V75 HVX PRM：Introduction（[Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html#vector-length)、[Vector contexts](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html#vector-contexts)）、[Registers § Unaligned vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-registers.html#unaligned-vector-pairs)、[Vector instructions § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html#vliw-packing-rules)、[§ Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html#instruction-latency)、[§ Slot/resource/latency summary](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html#slot-resource-latency-summary)。
- V79 / V81 / V83 HVX PRM 的 HVX Revision history 页面（见第 5 节表格链接）。
- LLVM 23.0：[Processor version](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version)、[HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)、[HVX and floating-point code generation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-and-floating-point-code-generation)、[Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)、[Predefined symbols for HVX coprocessor versions](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html#predefined-symbols-for-hvx-coprocessor-versions)、[Vector register usage for function calls](https://docs.qualcomm.com/doc/80-N3040-23/topic/parameter-passing.html#vector-register-usage-for-function-calls)、[HVX Calling Conventions for vXi1 Call Operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/parameter-passing.html#hvx-calling-conventions-for-vxi1-call-operands)、[HVX-specific library](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html#hvx-specific-library)、[SIM_ACQUIRE_HVX](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#sim-acquire-hvx)、[acquire_vector_unit()](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#acquire-vector-unit)、[set_double_vector_mode()](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#set-double-vector-mode)。

**相关文档**

- [00 证据等级与写作约定](00-evidence-and-style.md)——本文 E1/E2 的用法以它为准。
- [02 内存：L2Fetch、VTCM 与内存一致性](02-memory-l2fetch-vtcm.md)——VMEM 对齐、VTCM、L2FETCH、scatter/gather。
- [03 原型到 HVX 的编译器与工作流](03-prototype-to-hvx-workflow.md)——编译选项与检查。
- [05 指令组合与优化配方](05-instruction-patterns.md)——具体 pattern。
- [04 调试](04-debugging.md)、[06 已知问题](06-known-issues.md)。

**核验记录**：2026-12-17，依据 V85 HVX PRM (80-N2040-72) Rev AA、V85 PRM、V75/V79/V81/V83 HVX PRM 与 LLVM Tools 23.0 文档（80-N3040-23）建立 v0.1；无本地编译/实测数据。文内外链均于当日实测 HTTP 200，章节锚点对照 80-N3040-23 索引的 anchor 表核对。
