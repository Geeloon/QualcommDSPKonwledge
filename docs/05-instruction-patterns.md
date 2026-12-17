# 05 HVX 指令组合与优化配方

> 版本：v0.1 公开资料基线 ｜ 最后核验：2026-12-17 ｜ 证据：E1（官方文档）+ E2（推导，已标注）
> 适用：Hexagon V85 HVX PRM（80-N3040-23）为主，V75 HVX PRM 仅作显式对照。
> 本版没有 Hexagon 工具链、没有目标机，也没有任何 E4 实测；本文所有“最优组合”都只是候选。

**主要来源**（均于 2026-12-17 访问）：[V85 HVX PRM § Vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html)、[§ HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html)、[§ HVX ISA quick reference](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)、[§ Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html)、[LLVM Tools 23.0 § Code optimization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html)。完整清单见 §7。

本文把可复用的 HVX 指令组合整理成 12 张配方卡（HVX-PAT-01～12）。每张卡固定回答七件事：适用/不适用、语义、候选指令序列、资源与约束、正确性陷阱、待测性能问题、来源。指令拼写、语法、行为与资源/槽位来自 E1；把若干 E1 事实拼成“建议这样组合”的部分是 E2。标为“伪代码”的片段不是可编译汇编；标为“官方示例”的片段也未在本地编译或运行。

## 0. 先看结论

- **顺序**：语义正确（舍入、饱和、边界）→ packet 合法（资源、slot）→ 依赖可控 → 才轮到比较性能。任何一步不过，后面的性能比较没有意义（E2）。
- **资源不可超订**：V85 列出的向量资源为 load、store、shift、permute/shift、two multiply；一个 packet 最多 4 条指令，外加 end loop。资源或分组违规是未定义行为。
- **V85 与 V75 对照**：两版 PRM 的 execution resource usage 表、slot 表与 slot/resource/latency 表逐行一致；V85 资源列表把 shift 与 permute 合写为 `permute/shift`，并多出一句 “The permute resource allows shift resource instructions”。V85 修订（2026-09，Revision AA）的 revision history 相对上一版 V83 提及了一批指令；**不能直接当作 V75→V85 的新增清单**，需逐条对照 ISET（§5）。
- **两种“免 ALU 资源”的直通**：aligned `.tmp` load 与 `.new` store 只占 load/store 资源，但必须同 packet 消费、约束严格（C02）。
- **普通 `vmem` 遇到未对齐地址会静默丢弃低位**；未对齐读写用 VMEMU 或“对齐读 + valign”（C01、C03）。
- **V85 的归约型乘法都是 per-word-lane 的 2/3/4-wide 归约**，不是跨全向量的标量求和；需要全向量归约时还要自己折叠（C06、C07，E2）。
- **本版没有“最优组合”**；比较字段与可复制的空表头见 §4。官方给出的峰值数字也要注明是官方值、未在本地复现。

**配方导航**：01 对齐流式装载 · 02 `.tmp`/`.new` 直通 · 03 未对齐与 valign · 04 谓词/掩码尾部 · 05 宽窄化与饱和 · 06 乘加归约 · 07 跨 lane 重排 · 08 in-lane 查表 · 09 VTCM gather/scatter · 10 双向量/双乘 · 11 循环与软件流水 · 12 逐元素算子族。

## 1. 资源与 packet 约束速查（E1）

### 1.1 执行资源（V85 execution resource usage）

| 指令类型 | 使用的资源 |
| --- | --- |
| Histogram | All |
| Unaligned memory access | Load, store, and permute |
| Double vector cross-lane permute | Permute and shift |
| Cross-lane permute | Permute |
| Shift | Shift |
| Double vector & halfword multiplies | Both multiply |
| Single vector | Either multiply |
| Double vector ALU operation | Either shift and permute or both multiply |
| Single vector ALU operation | Shift, permute, or multiply |
| Aligned memory | Shift, permute, or multiply and one of load or store |
| Aligned memory (.tmp/.new) | Load or store only |
| Scatter (single vector indexing) | Store and one of shift, permute, or multiply |
| Scatter (double vector indexing) | Store and either shift and permute or both multiply |
| Gather (single vector indexing) | Load and one of shift, permute, or multiply |
| Gather (double vector indexing) | Load and either shift and permute or both multiply |

读法：单向量 ALU（`vadd`、`vcmp`、`vmux` 等）可以占用 shift、permute 或任一 multiply 资源，最适合填空；普通 aligned load/store 还会占掉一种向量计算资源，只有 `.tmp` load 与 `.new` store 例外。V85 的开头资源列表写作 load、store、shift、permute/shift、two multiply（V75 写作 …shift、permute、… 且没有 “permute allows shift” 那句），但两版后面的表逐行相同——不要把措辞差异扩大成硬件差异结论。

### 1.2 Hexagon slot 映射与 packet 约束

| 指令类别 | 使用的 Hexagon slot | 额外限制 |
| --- | --- | --- |
| Aligned memory load | 0 或 1 | |
| Aligned memory store | 0 | |
| Unaligned memory load/store | 0 | slot 1 必须为空；packet 最多 3 条指令 |
| Scatter | 0 | |
| Gather | 1 | 必须配 slot 0 的 `.new` store 同 packet |
| Vextract | — | 只能单独成 packet |
| Histogram | 0、1、2、3 任一 | 必须与 `.tmp` load 同 packet |
| Multiplies | 2 或 3 | |
| 使用完整 32/64-bit Rt/Rtt 的 ALU（含 lookup table、splat、insert、add/sub with Rt） | 2 或 3 | |
| Simple ALU、permute、shift | 0、1、2、3 任一 | |

- packet 上限是 4 条指令加 end loop；`endloop` 不占指令槽，可以同时带 endloop0 与 endloop1（E1，见 C11）。
- 内存指令不能任意组合。官方 “Valid VMEM load/store and scatter/gather combinations” 表规定合法组合：例如 `VMEM St` 在 slot 0、`VMEM Ld` 在 slot 1；`VMEMU Ld` 需要 slot 1 为空；`.new VMEM St` 配 Gather；`Scatter` 后可接 Nonmemory、Scalar St/Ld 或 VMEM Ld。表外组合非法，可能触发 invalid packet 异常。
- **汇编器应报出非法 packet**，但“应报出”不等于“一定报出”。没有工具链时，不要把手工拼的 4 条指令当成已检查通过。

### 1.3 Input latency 与 early source

V85 的 slot/resource/latency 表还有一列 `Input latency`：ALU 为 1；Abs-diff、Multiply、Cross-lane、Shift or count 为 2；aligned store 为 1、`.new` store 为 0、unaligned store 为 2；gather/scatter 为 1；histogram 为 2；extract 为 1；load 为 “-”。**本文没有在 PRM 中找到对 “Input latency” 列的进一步定义，因此不把它换算成绝对 cycle**（待确认）。

能确定的是 early source 名单：multiplier 输入（累加器不算）、shift/bit-count 的被移/被计寄存器、permute 的源、unaligned store 的数据。**early source 若由上一个 vector packet 产生，可能触发 interlock stall**；PRM 建议在 producer 与 early-source consumer 之间插入一个 packet。另一条硬规则：**3 向量源且用累加器（Vx）的指令，要求该 Vx 由上一 packet 产生才不 stall**；对应 PMU 事件 `HVX_ACC_ORDER`。官方示例中，`V24.w += vrmpy(...)` 的上一 packet 若不含对 V24 的写，就会 stall。

## 2. 组合的通用原则（标注处为 E2）

1. **先资源互补，再谈 4 条满载（E2）**：把指令按 §1.1 的资源类别分组：load/store、shift/permute、multiply、simple ALU。单向量 ALU 可任选一种资源，是最灵活的填充者；乘法与 Rt 型 ALU 只能去 slot 2/3，store 只能去 slot 0。4 条全是相互独立、跨迭代来得及的工作时，满载才可能降低 packet 数；不要为了“凑 4 条”引入无收益的指令。
2. **依赖先于填充（E1 + E2）**：按 §1.3 给 early source 留距离；累加器链按上一 packet 产出的规则排；`store → load` 同地址按内存文档建议留约 15 个 packet 的工作；标量读 VMEM 结果前先 `DCFETCH` 并留至少约 30 cycle。这些是官方指导值，不是本文测出的阈值。
3. **延迟隐藏要看 dependency，不是堆指令（E2）**：PRM 明确 latency 由实现定义、packet 以流水方式执行、多个向量 context 时间交错（用满 context 可能才达到峰值带宽）。没有目标机时，可做的候选实验是：两个独立累加器交错、load 提前一迭代（软件流水，C11）、用独立工作填 early-source 间隔。不要预设 “1 cycle 出结果”。
4. **寄存器压力是隐形成本（E1 事实 + E2）**：V85 有 32 个向量寄存器 V0–V31 与 4 个谓词寄存器 Q0–Q3；double vector 占一对（如 `V5:4`），`vcombine`、`vunpack`、widening `vmpy` 都产出 pair。`.tmp` 不写 VRF，但仍要“指定一个不被覆盖的寄存器名”；`.new` 要求 producer 在同一 packet 的 1–3 条 HVX 指令之内。寄存器不够会 spill 成栈上的 `vmem`，把“省一条指令”的收益吃掉；先看 `-S` 的栈访问。
5. **permute 是首先要怀疑的成本（E1 + E2）**：跨 lane 重排、`valign`、`vlut`、`vdelta/vrdelta` 都走 permute 或 permute/shift 资源；cross-lane 与 double vector 重排还要吃掉 shift+permute 一对。官方明确说未对齐访问可以用“两次 aligned load + valign”合成；热循环里的重复重排往往更该改成一次性的数据布局/tile 顺序（E2）。
6. **用证据闭环（E2）**：每版先 `hexagon-clang -S` 看 packet、资源/槽位是否如预期、有没有 spill；自动向量化用 `-Rpass=loop-vectorize` 等 remark 核对；再到目标机按 §4 比较。没有看汇编就推断“组合更优”，不符合本库的证据规则。

## 3. 配方卡（HVX-PAT-01～12）

本节的 12 张卡按固定字段写；每张卡都是候选方案，未经本地实测。卡里的 slot/资源判断以 §1 的两张表为准（[V85 VEC § Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)、[§ Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction)，后者即 slot 映射）。

### HVX-PAT-01 对齐流式装载与 post-increment 地址

**适用 / 不适用**：连续、按向量对齐的整块读写（逐元素 map、点积、卷积输入行），每轮推进一个向量。不适用于未对齐指针（→C03）、非向量整数倍步长、无边界检查的越界输入。

**语义**：`Vd=vmem(Rx++#s3)` 读对齐地址并后增 `Rx`；`Vd=vmem(Rt+#s4)` 用偏移；`Vd=vmem(Rx++Mu)` 用 modifier 后增（Mu 是 byte offset）。立即数单位是“向量个数”不是字节，`#s3`/`#s4` 为有符号 N-bit。写回同为 `vmem(Rx++#s3)=Vs`。`if (Pv)` 为假时整条变 NOP，且后增不执行。`:nt` 是可选提示。

**候选序列**（官方助记符，未在本地汇编）：

```
V0 = vmem(R0++#1)        // 128B 模式：R0 += 128
{ vmem(R0++#1) = V2 }    // 对齐 store 在 slot 0
```

同 packet 既读又写时，按 §1.2 的合法组合（`VMEM St` 在 slot 0、`VMEM Ld` 在 slot 1）。

**资源与约束**：aligned load 用 slot 0 或 1；store 只用 slot 0；普通 aligned load/store 另占 shift/permute/multiply 之一（`.tmp`/`.new` 只占 load/store，见 C02）。与标量内存指令的组合必须以官方 combination 表为准。后增立即数范围有限时改用 `Rx++Mu`。

**正确性陷阱**：未对齐地址会被 `EA & ~(ALIGNMENT-1)` 静默对齐，不报错；谓词为假时 `Rx++` 不更新；`#1` 是 1 个向量不是 1 字节；有符号立即数与负步长；同地址 store→load 要留距离（官方约 15 packets）。

**待测性能问题**：每迭代 packet 数能否压到 ≤4 且填满；`Rx++#1` 与 `Rt+#s4` 的差异；尾部标量处理占比；冷/热态 `HVXLD_L2_MISS`、`HVX_LD_L2_OUTSTANDING`；`:nt` 的效果。

**来源**：[V85 VEC § Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)、[§ Memory instruction slot combinations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#memory-instruction-slot-combinations)、[V85 MEM § Avoid store to load stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-store-to-load-stalls)、[V85 ISET § Load - aligned](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-aligned)。

### HVX-PAT-02 `.tmp` / `.cur` / `.new` 同 packet 直通

**适用 / 不适用**：load 结果立刻被本 packet 的 ALU 消费（`.tmp`/`.cur`）；ALU 结果立刻写回内存（`.new`）。不适用于跨 packet 复用、多个消费者、`.tmp` 目标为累加器的场景（未定义行为）。

**语义**：`.tmp` 只在本 packet 当 source 用，不写 VRF（仍须写一个不会被覆盖的寄存器名），不占向量 ALU 资源；`.cur` 写 VRF、占 ALU 资源；`vmem(...)=Vs.new` 存本 packet 生成的 Vs，不读/写 VRF，store 必须在 slot 0。`.new` 的 `Os8.new` 指向 producer：+1/+2/+3 条 HVX 指令前（不计空 slot、常数扩展、标量指令）。

**候选序列**（官方示例，未在本地编译）：

```
{ V2.tmp = vmem(R1+#1)
  V5:4.ub = vadd(V3.ub, V2.ub) }
{ V20.w = vmax(V0.w, V1.w)
  vmem(R1+#1) = V20.new }
```

**资源与约束**：`.tmp` load 与 `.new` store 只占 load/store 资源；`.cur` 占 load + 一种向量 ALU；`.tmp` 的目标寄存器不能是 accumulator（未定义）；`.new` store 固定 slot 0，producer 距离编码有限。gather 也靠 `vgather` + `vtmp.new` 同 packet 成对（C09）。

**正确性陷阱**：`.tmp` 的目标寄存器不会被写入（下一个 packet 读到旧值）；`.new` 的 producer 必须同 packet 且在 1–3 条 HVX 指令内；`.new` 的 producer 结果仍写回 VRF（“result is also written to the vector register file”）；谓词为假则 store 不执行、后增不更新。

**待测性能问题**：`.tmp`/`.new` 是否真的让同一 packet 塞下原本塞不进的邻居（看反汇编 packet）；`HVX_PKT` 与各 `HVXPIPE_*`；`.new` 的 store buffer 压力（`HVX_ST_L2_OUTSTANDING`）；`.cur` 相对普通 load 的价值。

**来源**：[V85 VEC § Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)、[§ New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store)、[V85 ISET § New-value operands](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#new-value-operands)、[§ Load - temporary immediate use](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-temporary-immediate-use)、[§ Store - new](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#store-new)。

### HVX-PAT-03 未对齐数据（VMEMU）与 valign 重排

**适用 / 不适用**：任意 byte 对齐起点的连续向量读写（外部 buffer、行宽不整）。先试 padding/对齐 copy；数据量大且地址固定时可评估“aligned load + valign”。不适用于需要随机非连续访问的场景（→C09）。

**语义**：`vmemu` 接受任意 byte 对齐地址，会生成多次内存访问并用 permute 网络对齐（官方：更高功耗/带宽，未测）。`valign(Vu,Vv,Rt)` 从 `Vv` 的 `shift=Rt&(VWIDTH-1)` 字节起拼出向量：`Vd.ub[i]=(i+shift>=VWIDTH)?Vu.ub[i+shift-VWIDTH]:Vv.ub[i+shift]`；`vlalign` 用反向 shift。立即数形式只有 3-bit（0–7 字节）；任意偏移用 Rt（限 R0–R7）。

**候选序列**：

```
V0 = vmemu(Rin)                    // 方案 A：一条未对齐 load
Vcur  = vmem(Rin)                  // 方案 B：对齐块 [0..127]
Vnext = vmem(Rin+#1)               //          对齐块 [128..255]
Vwin  = valign(Vnext, Vcur, s)     // 窗口 bytes [s..s+127]（s=Rt&127）
```

**资源与约束**：`vmemu` 用 slot 0 且占 slot 1（slot 1 空；packet ≤3 条），资源表为 load+store+permute；未对齐 store 的数据是 early source。`valign` 用 permute/shift、可在 slot 0–3、Rt 限 R0–R7；官方建议尽量用 aligned 访问 + valign 合成。

**正确性陷阱**：`vmemu` 立即数仍以向量为单位；未对齐向量访问的原子粒度是 1 B（Atomicity 表）；`valign` 的参数方向（第一参数供回绕尾部，第二参数含起点）与 `Rt & 127`；`vlalign` 的 shift 取反；最后一窗可能需读入下一个向量，须保证不越界（padding 或边界保护）。

**待测性能问题**：`vmemu` 对 `2 aligned load + valign` 的 pcycles/元素、`HVXLD_L2`/`HVXLD_L2_MISS` 次数、packet 填充、`HVXPIPE_PERM` 压力；64B vs 128B 模式；两种方案的翻转点。

**来源**：[V85 MEM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)、[§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data)、[§ Atomicity](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#atomicity)、[V85 VEC § Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)、[V85 ISET § Load - unaligned](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-unaligned)、[§ Byte alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#byte-alignment)。

### HVX-PAT-04 谓词比较 + vmux / 掩码 store 与尾部处理

**适用 / 不适用**：逐元素条件选择（ReLU 类阈值）、尾部不足一个向量、按 mask 写回、条件累加。不适用于全量且掩码恒真的循环（直接 store 更简单，是否更快待测）。

**语义**：`vcmp.gt` / `vcmp.eq` 生成 Q 寄存器：byte 1 bit、half 2 bits、word 4 bits；可与已有 Q 用 `&=`、`|=`、`^=` 合并。`vmux(Qt4,Vu,Vv)` 按字节选：`Vd.ub[i]=QtV[i]?Vu.ub[i]:Vv.ub[i]`。`Vd=vand(Qv4,Vu)` 按字节清零；`if (Qv4) vmem(...)=Vs` 是 byte-enabled store；`if (Pv)` 用标量谓词；`vsetq(Rt)`/`vsetq2(Rt)` 生成谓词；`Qd4=not(Qs4)` 取反；`prefixsum(Qv4)` 可产生连续偏移。

**候选序列**：

```
Q0 = vcmp.gt(Vx.w, Vlo.w)
Vsel = vmux(Q0, Vx, Vlo)
if (Q0) vmem(Rout++#1) = Vsel     // 只写 Q0 为真的字节
if (Qtail) vmem(pout) = Vout      // 尾部 masked store，Qtail 由 vsetq/vcmp 构造
```

**资源与约束**：`vcmp`、`vmux`、`vand(Q…)`、conditional accumulate 是 simple ALU（slot 0–3，任一向量资源）；`vsetq` 用 permute/shift；`prefixsum` 只用 shift 资源。带 Q 的 masked store 仍要求 MMU 权限（与 Q 真假无关）。`if (Pv)` 为假的 load/store 是 NOP。

**正确性陷阱**：① quick reference 只有 `.gt` 与 `.eq`，没有 `.ge/.lt/.le/.ne`；整数 `x>=y` 的候选是 `not(vcmp.gt(y,x))`（E2）。② 浮点比较遇 NaN 返回 false，取反会把 NaN 变 true，必须单独验证。③ `vmux` 按字节选；半字/字比较的 2/4 位一组全 0/全 1 模式可整元素选择（behavior 表）。④ 有符号/无符号变体须与数据类型一致。

**待测性能问题**：masked store vs 标量尾部 vs 整向量写后重读的 pcycles；tail mask 构造的 packet 数；谓词复用；`vcmp`+`vmux` 相比算术 clamp 的代价。

**来源**：[V85 QR § Compare vectors / Mux select / Set predicate / Conditional accumulate](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)、[V85 ISET § Compare vectors](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#compare-vectors)、[§ Mux select](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#mux-select)、[§ Byte-conditinal vector assign](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#byte-conditinal-vector-assign)、[V85 MEM § Predicate stores](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#predicate-stores)、[V85 REG § Vector predicate registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-predicate-registers)。

### HVX-PAT-05 扩宽、窄化、舍入与饱和打包

**适用 / 不适用**：int16→int32 乘加、int32→int16 / int16→int8 量化输出。不适用于只要截断（用 `vpacke/vpacko`）或要求 IEEE round-nearest-even 的场合（这些指令的舍入按 behavior 表是加常数后右移，不要假设是 RNE）。

**语义**：扩宽：`Vdd.h=vadd(Vu.ub,Vv.ub)`、`Vdd.w=vadd(Vu.h,Vv.h)`；`vunpack`、`vzxt`/`vsxt` 用于扩展。窄化合入：`vpack(Vu,Vv):sat` 的行为是 `Vd.ub[i]=usat_8(Vv.h[i]); Vd.ub[i+VBITS/16]=usat_8(Vu.h[i])`——**Vv 填低半，Vu 填高半**；`vround(Vu,Vv):sat` 是 `(x+0x8000)>>16`（16 位）或 `(x+0x80)>>8`（8 位）再饱和；`vasr(Vu,Vv,Rt):rnd:sat` 是带舍入的窄化右移（低半取 Vv，高半取 Vu）。`vpacke/vpacko` 取每元素的 even/odd 字节（同样 Vv→低、Vu→高）。

**候选序列**：

```
Vdd.w = vmpy(Vu.h, Vv.h)              // 16x16→32 扩宽乘
Vd.uh = vround(Vu.w, Vv.w):sat       // 32→16 舍入 + 饱和
Vd.b  = vasr(Vu.h, Vv.h, Rt):rnd:sat // 16→8 舍入 + 饱和右移，Rt 限 R0–R7
```

**资源与约束**：`Arithmetic widening` 在 MPY-DOUBLE-RESOURCE 下、slot 2/3、用 both multiply；`vpack` 用 permute/shift；`vround` 与 `vasr` 用 shift 或 permute/shift；`vasr` 的 Rt 限 R0–R7；Narrowing Shift by Vector 还有额外限制（不能与 permute 同 packet；只用 shift 资源；同 packet 的 HVX ALU 必须是一元操作）。

**正确性陷阱**：拼接顺序（Vv 低 / Vu 高）易写反；`:sat` 的 signed/unsigned 目标类型要匹配；`vround` 先加 0x8000 再移位，不是 RNE；`vpacke/vpacko` 非饱和；`vasr` 的 shamt 取 `Rt&15`（word→half）或 `Rt&7`（half→byte），`:rnd` 先加再移；`vunpack` 输出 pair，半序按 behavior 表确认。

**待测性能问题**：`vround:sat` vs `vpack:sat` 的指令数与吞吐；`vmpy` widening 与 `vunpack + vmpy` 的对比；额外的 `vzxt/vsxt` 是否被编译器消去；饱和/舍入选项是否改变 packet 资源。

**来源**：[V85 ISET § Arithmetic widening](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#arithmetic-widening)、[§ Pack](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#pack)、[§ Unpack](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#unpack)、[§ Round to next smaller element size](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#round-to-next-smaller-element-size)、[§ Narrowing Shift](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#narrowing-shift)、[§ Narrowing Shift by Vector](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#narrowing-shift-by-vector)。

### HVX-PAT-06 乘加与 2/3/4-wide 归约

**适用 / 不适用**：点积、卷积、相关、SAD、FIR——每个 word lane 累加多对/多组乘积。不适用于要跨整个向量得一个标量的全归约：本文核对的 V85 quick reference 只列 per-lane 归约形式，全向量归约还要自己折叠（E2）或用 `vextract`。

**语义**：`vdmpy` 把每 word lane 的 2 个半字乘积相加（`:sat` 变体饱和）；`vrmpy` 把 4 个 byte 乘积相加（有 scalar 与 vector 形式；表列形式无 `:sat`）；`vtmpy` 是 3-wide 归约（需 pair 输入 + 标量 Rt）；`vmpa` 乘加（V85 另有 piecewise 的 `vmpa/vmps` 形式）；`vrsad`（byte SAD）与 `vdsad`（halfword SAD）用 pair 输入 + 标量 Rt；`vmpy` 的 widening 形式产生 `Vdd`，可 `Vxx.w += ...` 累加。

**候选序列**（官方助记符）：

```
Vx.uw += vrmpy(Vu.ub, Vv.ub)       // 4-wide byte，per word lane
Vx.w  += vdmpy(Vu.h, Vv.h):sat     // 2-wide halfword，per word lane
Vxx.w += vmpy(Vu.h, Vv.h)          // 16x16 widening MAC
Vdd.uw = vrsad(Vuu.ub, Rt.ub, #u1) // byte SAD（pair 输入）
```

**资源与约束**：乘法类都占 slot 2–3；`vdmpy`/`vrmpy` 的节注记为一个 multiply resource；`vtmpy`、`vrsad`、`vdsad`、`vmpa`、widening `vmpy` 用 both multiply；累加器规则见 §1.3（`HVX_ACC_ORDER`）；`vextract` 只能单独成 packet。

**正确性陷阱**：只有带 `:sat` 的形式才饱和（如 `vdmpy:sat` 的 `sat_32(accum)`）；`vrmpy` 表列形式没有 `:sat`，不要假设会饱和；`vdmpy` 配相邻 h[0],h[1]，`vrmpy` 配 4 个连续 byte——是 per-word 归约不是跨 lane；`vtmpy` 的索引含 `(2*i)%4` 之类，易错位；`vrsad` 的 `#u1` 影响差值对齐；累加器初值与有符号/无符号组合。

**待测性能问题**：每指令每 lane 的 MAC 数（归约宽度）如何换算 packet；`:sat` 是否多耗；scalar 广播（Rt）vs vector 形式；累加器链是否触发 `HVX_ACC_ORDER`；把 32 个 word 折成标量的代价。

**来源**：[V85 ISET § Multiply with 2-wide reduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-with-2-wide-reduction)、[§ Multiply bytes with 4-wide reduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-bytes-with-4-wide-reduction-vector-by-scalar)、[§ Multiply with 3-wide reduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-with-3-wide-reduction)、[§ Sum of absolute differences byte](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#sum-of-absolute-differences-byte)、[§ Sum of reduction of absolute differences halfwords](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#sum-of-reduction-of-absolute-differences-halfwords)、[§ Multiply-add double resource](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-add-double-resource)、[V85 VEC § Avoiding accumulator stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#avoiding-accumulator-stalls)。

### HVX-PAT-07 跨 lane 重排：valign / vshuff / vdeal / vtrans2x2

**适用 / 不适用**：RGB→planar 去交错、2x2 小块转置、前缀和/归约的折叠、两向量拼接。不适用于任意大表的随机排列（→C09 或改布局）；单字节窗口优先 `valign`（E2 候选）。

**语义**：`valign`/`vlalign` 的字节窗口见 C03；`vror(Vu,Rt)` 按字节循环旋转。单向量 `vshuff`/`vdeal` 是 in-lane 重排（按元素尺寸）；`vshuffe/vshuffo` 取 `Vu,Vv` 的偶/奇元素在 lane 内交错。Rt 控制的 `Vdd=vshuff(Vu,Vv,Rt)`、`Vdd=vdeal(Vu,Vv,Rt)` 是 cross-lane：用 `Rt` 的位逐级选择 offset 做 exchange（behavior 表：`offset=1,2,4,…` 时若 `Rt&offset` 则对交换）；`vtrans2x2(Vy,Vx,Rt)` 是 `vshuff` 的汇编映射别称；`vdelta/vrdelta` 按 Vv 的 bit mask 做 general permute network；`vcombine`/`vswap` 组 pair。

**候选序列**（官方助记符，语义见 behavior 表）：

```
Vd.h = vdeal(Vu.h)            // 单向量 in-lane 去交错
Vdd  = vdeal(Vu, Vv, Rt)      // cross-lane（Rt 限 R0–R7）
Vdd  = vshuff(Vu, Vv, Rt)
Vdd  = vcombine(Vu, Vv)       // v[0]=Vv, v[1]=Vu
```

**资源与约束**：`valign`/`vror`/单向量 `vshuff`/`vdeal`/`vdelta` → permute 或 permute/shift；cross-lane `vshuff`/`vdeal` → shift 或 permute/shift；`vcombine`/`vswap` 为 double-vector ALU（任一整对资源：both multiply 或 shift+permute）；`Rt` 限 R0–R7；源是 early source。

**正确性陷阱**：`valign` 的参数方向与字节 shift；`vshuff` 的 `Rt` 是位掩码不是数量；单向量与 cross-lane 形式同名但语义不同；`vtrans2x2` 只是别名；`vror` 按字节旋转；先用小向量 golden 核对半序（`v[0]/v[1]`）再用。

**待测性能问题**：`HVXPIPE_PERM` 与 packet 占用；`vshuff/vdeal` 多 Rt 值（多步）的总步数；in-lane `vshuffe` 与 `valign` 的组合；general permute network 的成本；重排次数能否通过布局减少。

**来源**：[V85 ISET § Byte alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#byte-alignment)、[§ Shuffle - Deal](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#shuffle-deal)、[§ Vector shuffle and deal cross-lane](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#vector-shuffle-and-deal-cross-lane)、[§ General permute network](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#general-permute-network)、[§ Combine](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#combine)、[§ Swap](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#swap)、[§ In-lane shuffle](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#in-lane-shuffle)、[§ Vector rotate right word](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#vector-rotate-right-word)。

### HVX-PAT-08 in-lane 查表：vlut16 / vlut32 / vlut4

**适用 / 不适用**：每 lane 独立的小表（gamma、量化、S-box）或分段函数；`vlut4` 用 64-bit 标量做 4 项查表。不适用于大表或跨 lane 随机查（→C09 VTCM gather）或超过分组宽度的索引。

**语义**：`vlut32(Vu.b,Vv.b,Rt)` 用 `Vu` 的字节索引，`idx` 高 3 位等于 `matchval=Rt&7` 时从 `Vv` 的表中取一个字节（`Rt` 另含 oddhalf 位选 bank）；`vlut16(Vu.b,Vv.h,Rt)` 输出 halfword pair，`matchval=Rt&0xF` 匹配索引高 4 位；`|=` 形式（`Vx.b|=...`）合并多组结果；`nomatch` 变体改变不匹配时的行为。按 behavior 表，一次 `vlut32` 只覆盖 32 个索引（8 组覆盖 256），`vlut16` 每组 16 个（16 组覆盖 256）——由行为表数得（E2）。`vlut4` 走 `Rtt`（64-bit 标量）路径。

**候选序列**：

```
Vx.b  = vlut32(Vu.b, Vv.b, Rt)     // 第 1 组 32 项
Vx.b |= vlut32(Vu.b, Vv.b, #u3)    // 其余组用 OR 形式合并
Vdd.h = vlut16(Vu.b, Vv.h, Rt)     // 输出 halfword pair
```

**资源与约束**：`vlut16/vlut32` → shift 或 permute/shift，slot 0–3，`Rt` 限 R0–R7；`vlut4` 在 MPY-DOUBLE-RESOURCE 下、只允许 slot 2、用 both multiply；`Rtt` 是 64-bit 标量。

**正确性陷阱**：忘记把各 `matchval` 分组 OR 合并会得到残缺结果（不匹配输出 0）；`nomatch` 语义不同；`Rt` 的 oddhalf 位；索引是 byte 类型；`vlut16` 输出 pair 的元素对应（`Vdd.v[0]`/`v[1]`）；`vlut4` 是 64-bit 标量路径。

**待测性能问题**：`vlut32` 8 组 / `vlut16` 16 组的总 packet 数是否比算术近似或 VTCM gather 低（需按目标数据分布测）；`HVXPIPE_PERM` 压力；能否用 `vshuff` 预分组减少调用次数；mask 构造开销。

**来源**：[V85 ISET § Vector in-lane lookup table](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#vector-in-lane-lookup-table)、[§ Lookup table for piecewise from 64-bit scalar](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#lookup-table-for-piecewise-from-64-bit-scalar)、[V85 QR § Vector in-lane lookup table](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)。

### HVX-PAT-09 VTCM gather / scatter

**适用 / 不适用**：非连续逐元素读写，区域在 VTCM 且单页内，元素为 halfword 或 word（最多 64 元素）：稀疏 gather、直方图桶的 scatter-accumulate、大 LUT（最大到 VTCM）。不适用于 DDR/L2 中的数据（必须先拷到 VTCM）、byte 元素（用谓词模拟成两次 packet）、跨页区域，或本应改成连续布局的访问。

**语义**：scatter 形如 `vscatter(Rt,Mu,Vv.h).h=Vw32`，累加用 `+=`；Vv 给每元素 byte offset，Rt 为 base，Mu 为区域长度 −1。gather 必须成对：`vtmp.h=vgather(Rt,Mu,Vv.h).h` 与同 packet 的 `vmem(Rs+#1)=vtmp.new`；不成对时 gather 被丢弃且不访问内存。区域须在 VTCM、不得跨页；越界或负 offset 被丢弃；scatter-accumulate 把地址按元素大小对齐，gather 地址不必对齐。单条 scatter/gather 内元素无序，不同 scatter 间无序；后续 VMEM 与之前有序；多个写同 byte 的结果未定义。官方峰值表（**官方值，未本地复现**）：conflict-free scatter 1/2 vector/packet、18 packets 延迟，gather 1/2、24；random scatter 1/6、30，gather 1/6、48。

**候选序列**：

```
{ vtmp.h = vgather(Rt, Mu, Vv.h).h
  vmem(Rs+#1) = vtmp.new }
vscatter(Rt, Mu, Vv.h).h = Vw.h
vscatter(Rt, Mu, Vv.h).h += Vw.h
```

**资源与约束**：gather 用 slot 1 + slot 0 的 `.new` store；scatter 只用 slot 0；single-vector gather = load + shift/permute/multiply 之一，single scatter = store + 之一，double vector 用整对；scatter 的合法 slot 组合有限。可用 Q 谓词做字节掩码 scatter。gather 与 scatter 不能同 packet。

**正确性陷阱**：gather 不与 `.new` store 同 packet 会被丢弃（静默无结果）；区域越界或跨页 → 异常；Mu 是 size−1 且须非负；offset 越界被丢；多个 scatter 写同一 byte 未定义；scatter-accumulate 的对齐；byte gather 要谓词分两 packet 模拟；VTCM 必须先初始化；原子粒度 1 B（Atomicity 表）。

**待测性能问题**：conflict-free 与 random 的吞吐差（把官方表当假设）；`HVX_SCATGATH_OUTSTANDING`、`HVX_SCATGATH_IN_FULL`；burst 与 defer 的距离（官方建议：分散，burst 限 4，load 推迟 12+ packets，不相关则加倍）；低地址位分布（bits [10:3]）；与连续 load/store 比较；VTCM 容量与页约束。

**来源**：[V85 MEM § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-and-gather)、[§ Scatter/Gather ordering](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-gather-ordering)、[§ Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)、[§ Avoid scatter/gather stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-scatter-gather-stalls)、[V85 VEC § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#scatter-and-gather)、[V85 ISET § Vector gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#vector-gather)、[§ Vector scatter](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#vector-scatter)。

### HVX-PAT-10 双向量与双乘资源的组织

**适用 / 不适用**：输出宽度加倍（16→32 位乘、扩宽加）、要把两个/多组向量送进 `vmpy`/`vmpa`/`vtmpy` 类指令、或要把两条 multiply 资源成对用掉。不适用于本来是单向量宽度、或寄存器已经吃紧的循环（pair 把压力翻倍）。

**语义**：double vector instruction = 消耗一对资源的指令（shift+permute，或两个 multiply）；halfword×halfword 乘法就是 double vector。`Vdd` 表示双向量（如 `V5:4`、`v7:6`）；行为表用 `Vdd.v[0]`、`Vdd.v[1]` 两半；混合宽度时“一个向量装偶数元素、另一个装奇数元素”（intro）。`vcombine(Vu,Vv)` 给 `v[0]=Vv`、`v[1]=Vu`；reversed pairs（如 `v6:7`）会换源/换目的；`vswap(Qt4,Vu,Vv)` 按谓词逐字节分到两半。`Vdd.h=vadd(Vu.ub,Vv.ub)` 的 `v[0]` 取 ub[0]、`v[1]` 取 ub[1]。

**候选序列**：

```
Vdd.h = vadd(Vu.ub, Vv.ub)     // widening add → pair
Vdd.w = vmpy(Vu.h, Vv.h)       // 16x16 → 32 widening multiply
Vxx.w += vmpy(Vu.h, Vv.h)      // accumulate
Vdd = vcombine(Vu, Vv)         // v[0]=Vv, v[1]=Vu
```

**资源与约束**：double vector & halfword multiplies → both multiply；double vector ALU → 任一整对（both multiply 或 shift+permute）；widening 乘法类 slot 2–3；`vcombine`/`vswap` 可 slot 0–3；`Vdd` 占两个向量寄存器。**注意**：ISET 分节注记已区分两种 halfword `vmpy`——单结果 `Vd.h=vmpy(Vu.h,Vv.h)` 用 1 个 multiply resource，目的为 pair 的 widening `Vdd.w=vmpy(Vu.h,Vv.h)` 用 both multiply；PRM 总述 “Halfword by halfword multiplies are double vector instructions” 与汇总行 “Double vector & halfword multiplies” 容易混读。写 packet 以具体指令页的 resource 注记与汇编器为准。

**正确性陷阱**：pair 半序对照 `v[0]/v[1]` 的 behavior 表，不凭直觉；`vcombine(Vu,Vv)` 的 `v[0]=Vv`；reversed pair 会换源；`vunpack` 等输出 pair 的映射；`Vdd` 的合法寄存器对由汇编器约束（PRM 在 new-value 一节称 “aligned pair”）；single-vector 指令可用任一条 multiply，但同一个 packet 里能不能并排放两条单向量乘法，本文未验证（待确认）。

**待测性能问题**：双向量 vs 两条单向量在不同布局下的 packet 数；both multiply 是否让 packet 更空；pair 引起的寄存器压力/spill；`vmpy` widening 与 `vunpack + vmpy` 谁更省；reversed pair 是否减少 copy。

**来源**：[V85 VEC § Double vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#double-vector-instructions)、[§ Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)、[V85 ISET § Arithmetic widening](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#arithmetic-widening)、[§ Combine](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#combine)、[§ Swap](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#swap)、[§ Multiply vector by vector](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-vector-by-vector)、[§ Multiply-add double resource](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#multiply-add-double-resource)、[V85 REG § Reversed vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#reversed-vector-pairs)、[V85 INTRO § Vector compute instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-compute-instructions)。

### HVX-PAT-11 循环调度与软件流水的检查点

**适用 / 不适用**：大 trip count 的规则循环（自动向量化、intrinsics 或汇编）。不适用于少迭代（prologue/epilogue 摊不回）、控制流复杂或调用不纯函数的循环。

**语义**：`loop0`/`loop1` 硬件循环；`loopN(start,#count)` 的立即数范围 0–1023，超出改用寄存器；**循环体至少执行一次**（零次需显式 guard）；`:endloopN` 写在最后 packet，不占指令槽（一个 packet 可带 4 条指令 + 2 个 endloop）。软件流水 = prologue / kernel / epilogue；LLVM 文档：默认关闭，`-O3` 才启用。自动向量化默认关闭，要 `-fvectorize` + `-mhvx` + `-mhvx-length`。

**候选序列**（官方零 trip guard 模式）：

```
P0 = cmp.eq(R1, #0)
if (P0) jump skip
loop0(start, R1)
start:
{ ... } :endloop0
skip:
```

**检查点清单**：

1. 零 trip：loop 体至少执行一次 → 加 guard。
2. 立即数 0–1023；否则用寄存器计数。
3. 循环结束 packet 必须用花括号成 packet；循环结束 packet 不能再带 branch。
4. 每 packet ≤4 指令 + endloop；资源不超订；非法 packet = 未定义。
5. 跨迭代依赖：early source 间隔、accumulator 规则（§1.3）。
6. store→load 同地址约 15 packets；标量读前 `DCFETCH` 约 30 cycle；`L2FETCH` <8 KB、提前数百 cycle（官方建议值）。
7. 对齐与尾部（C01/C03/C04）。
8. `-O3` 的软件流水是否真生成 prologue/kernel/epilogue（看 `-S`）；自动向量化用 `-Rpass=loop-vectorize`、`-Rpass-missed=…`、`-Rpass-analysis=…` 核对。
9. 看栈 spill 与代码大小。

**待测性能问题**：kernel 稳态的 packet/迭代、prologue/epilogue 占比、trip 阈值、尾部成本；`HVX_PKT`；`HVX_ACC_ORDER`、`HVX_REG_ORDER` 等 stall 事件；线程/context 数；`-O2` vs `-O3` 的差异。

**来源**：[V85 PRM § Hardware loops](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_program-flow.html#hardware-loops)、[§ Pipelined hardware loops](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_program-flow.html#pipelined-hardware-loops)、[LLVM § Software pipelining](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#software-pipelining)、[§ Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)、[V85 MEM § L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch)、[§ Avoid store to load stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-store-to-load-stalls)。

### HVX-PAT-12 常见逐元素算子族的指令候选

**适用 / 不适用**：逐元素 kernel 的候选筛选，以及和编译器自动向量化结果的对照。不适用于跨 lane 归约、查表（C06–C09）。表里只是候选，不是自动向量化一定生成的指令。

**语义 / 候选表**：

| 算子族 | 候选（V85 官方语法） | 备注 |
| --- | --- | --- |
| add/sub | `Vd.w=vadd(Vu.w,Vv.w)`；`:sat` 变体 | 无 `:sat` 为回绕；signed/unsigned 分列 |
| min/max | `Vd.h=vmax(Vu.h,Vv.h)`、`vmin` | 有 signed/unsigned 变体 |
| abs | `Vd.h=vabs(Vu.h)`、`:sat` | 最小负值边界靠 `:sat` |
| abs-diff | `Vd.ub=vabsdiff(Vu.ub,Vv.ub)` | 用 multiply 资源、slot 2/3，不是 simple ALU |
| 平均 | `Vd.ub=vavg(Vu.ub,Vv.ub)`、`:rnd` | 加后右移 1；`:rnd` 先加 1；另有 `vnavg` |
| 乘 | `vmpy`（widening/rnd/sat）、`vmpa` | 详见 C05/C06/C10 |
| 归约乘加 | `vdmpy`、`vrmpy`、`vtmpy`、`vrsad`、`vdsad` | C06 |
| 移位 | `vasr`、`vasl`、`vlsr` | 有标量/向量形式；shift 是 early-source 类 |
| 旋转 | `vror(Vu,Rt)` | 按字节 |
| 逻辑 | `vand`、`vor`、`vxor`、`vnot` | 位运算 |
| 比较/选择 | `vcmp.gt/.eq`、`vmux`、`vand(Q…)` | 只有 gt/eq；C04 |
| 条件累加 | `if (Qv4) Vx.h+=Vu.h` | 无饱和（ISET 明说） |
| 饱和 | `vsat`、`vadd:sat` | |
| 宽窄转换 | `vzxt/vsxt`、`vunpack`、`vpack`、`vround` | C05 |
| 查表 | `vlut16/vlut32/vlut4` | C08 |

**资源与约束**：simple ALU（add/min/max/abs/logical/avg/compare/mux/conditional accumulate/saturation）→ 任一资源、slot 0–3；`vabsdiff` → multiply、slot 2–3；shift → shift（或 permute/shift）；乘 → slot 2/3。

**正确性陷阱**：类型后缀必须与 signed/unsigned 一致；无 `:sat` 的 add/sub 是回绕；`vavg:rnd` 是加 1 再右移；`vabs` 对最小负值需 `:sat`；`vabsdiff` 的有符号输入对应 unsigned 输出；`vcmp` 只有 gt/eq；宽窄转换与 C 的整型提升规则不同。

**待测性能问题**：`-Rpass=loop-vectorize` 是否已命中、手写是否还有额外收益；每元素指令数；是否多出 `vsplat`/`vunpack` 等辅助；`vavg` 等复合指令是否比 add+shift 更省 packet。

**来源**：[V85 QR 全表](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)；[V85 ISET § Arithmetic](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#arithmetic)、[§ Min/max](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#min-max)、[§ Absolute value](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#absolute-value)、[§ Absolute value of difference](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#absolute-value-of-difference)、[§ Average](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#average)、[§ Shift](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#shift)、[§ Logical operations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#logical-operations)、[§ Saturation](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#saturation)。

## 4. 在目标机上怎么比较（尚无数据）

### 4.1 固定与记录

- **环境**：目标 SoC、HVX 代际（是否 V85）、核心/线程数、HVX context 数、频率与电源模式、SDK/LLVM 版本（`hexagon-clang --version`）、simulator 或真机。先填 [target-profile](../target-profiles/PUBLIC-BASELINE.md)。
- **编译**：`-O2`/`-O3`、`-mv85`、`-mhvx`、`-mhvx-length=128B`（或 64B）、`-fvectorize`、浮点相关的 `-mhvx-ieee-fp`/`-mhvx-qfloat`、LTO 等要逐字记录；对照版本只改被测项。
- **输入**：长度 n、对齐（128B/64B/未对齐）、数据类型与符号、尾部、padding、数据分布（尤其 scatter/gather 的冲突）。
- **边界**：只算 kernel 还是含拷贝/调用/同步；冷/热缓存；warm-up；重复次数、中位数、分散度；交叉 A/B 顺序。
- **正确性先行**：所有变体先过同一 golden 测试（逐位一致，或事先写清的容差）；失败就停止性能比较。

### 4.2 可复制的比较表（空）

| 配方 ID | 变体 | 编译器与 flags | 输入与对齐 | 缓存态 | 样本 n | 中位数 | 分散度 | 相对基线 | 正确性 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HVX-PAT-0x | | | | | | | | | | |

更细的协议沿用 [benchmark-protocol.md](../checklists/benchmark-protocol.md)；每轮结果写进 `experiments/EXP-*.md`（尚未建立）。

### 4.3 建议一起采的观测

- **反汇编**：`hexagon-clang -S`；看 packet 分界、4 条是否填满、资源/slot 是否如预期、有没有 spill、有没有未预期的 `vmemu` 或 `vunpack`。
- **编译器 remark**：`-Rpass=loop-vectorize`、`-Rpass-missed=loop-vectorize`、`-Rpass-analysis=loop-vectorize`。
- **PMU（若目标可用）**：`HVX_PKT`、`HVX_ACTIVE`、`HVX_REG_ORDER`、`HVX_ACC_ORDER`、`HVX_LD_L2_OUTSTANDING`、`HVX_ST_L2_OUTSTANDING`、`HVX_SCATGATH_OUTSTANDING`、`HVX_SCATGATH_IN_FULL`、`HVXPIPE_ALU`/`MPY`/`SHIFT`/`PERM`、`HVXLD_L2_MISS`。名称取自 V85 HVX PMU events 表；是否可采、是否 maskable 依目标而定。
- **工具**：Profiler 的 Optional HVX Stalls tab；Simulator 的 packet statistics files；`hexagon_sim_read_pcycles()`。

**不要写没有测出来的数字**：例如“用了 vrmpy 就应该快 4 倍”之类的说法不成立；只有同一环境、同一输入、同一计时口径下的 A/B 才是证据。

## 5. 版本差异与适用范围

- **V85 vs V75**：本文对照的两版 PRM，在 “HVX execution resource usage”、Hexagon slot 映射、“slot/resource/latency summary”三张表上逐行一致；“Peak scatter/gather performance”表的数值也一致（表名分别写 v85 / v75）。**V85 的 [HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html) 是相对上一版 V83 的修订记录，不能当作 V75→V85 的新增清单**：V75 的 [HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-instruction-set.html) 已有 signed `vnavg`、部分 `vmpa`/`vmps` Rtt 形式与 `vmpye`/`vmpyo`。V85 Rev AA（2026-09）的修订记录提到例如 `Vdd.uw=vadd(...):sat`、`Vd.uh=vadd(...):sat`、unsigned word `vmax/vmin`、unsigned `vnavg`、`vmpa/vmps` 的 Rtt 等新形式、`vmpy` 的若干 h/uh 混合或 `:rnd` 变体、32×16 `vmpye/vmpyo` 变体、`vabsdiff(...uw)` 等。**修订记录提到 ≠ V75 没有；修订记录 ≠ LLVM Tools 23.0 已支持**：使用前核对目标 ISET、硬件与工具链（本文未编译验证；未完成逐条 V75→V85 可用性矩阵）。
- **向量长度**：V85 PRM 写 1024-bit / 128 byte；LLVM 文档同时有 64B（512-bit）与 128B（1024-bit）两种模式（`-mhvx-length=64B,128B`），同一源文件不能混用两种长度。本文表格按 128B 举例，`VBITS/16` 之类的常量随模式变。
- **V85 不自动适用于 V79/V81/V83**：本版只在 V85 与 V75 做了对照，其它代际的指令有无与延迟未核验。
- **`Input latency` 语义**、**halfword `vmpy` 的资源措辞**、**pair 半序的编号约定**：见 §6。

## 6. 证据缺口与待验证

1. **零本地实测（E4 为空）**：没有工具链、没有模拟器/真机。本文没有任何 cycles、倍速或加速比；“选哪个组合”只能当假设。
2. **`Input latency` 列**没有进一步定义；early source 的“插入一个 packet”也只是官方文字建议，未量化。
3. **intrinsic 覆盖**：V85 指令集各节的 Intrinsics 折叠表可查 `Q6_*` 名称（如 `Q6_V_valign_VVR`、`Q6_V_vmux_QVV`、`Q6_Vub_vpack_VhVh_sat`、`Q6_Vuw_vrmpyacc_VuwVubVub`）；但本文所查的 load/store 章节没有 `Q6_*` 映射。需查 `hvx_hexagon_protos.h` 确认实际名称与签名。
4. **修订条目的编译器支持**：Revision AA 列出的语法（其中部分形式 V75 ISET 已有，如 signed `vnavg`、部分 `vmpa`/`vmpye`/`vmpyo`）是否被 LLVM 23.0 接受，未编译验证。`v6mpy`、`vlut4` 在 V75 指令集中已出现，不是 V85 新增。
5. **资源措辞易混**：PRM 总述把 “Halfword by halfword multiplies” 当 double vector，汇总行也写 “Double vector & halfword multiplies → both multiply”；但 ISET 分节注记明确单结果 `Vd.h=vmpy(Vu.h,Vv.h)` 用 1 个 multiply，目的为 pair 的 widening `Vdd.w=vmpy(...)` 才用 both。以具体指令页的 resource 注记与汇编器为准。
6. **pair 的编号与半序**：PRM 正文用 `Vdd.v[0]/v[1]`，寄存器章用 `V5:4` 与 reversed pair；集中定义不完整，写 intrinsic/汇编前要用小例子验证。
7. **官方性能数字**（scatter/gather 峰值表、store→load 约 15 packets、DCFETCH 约 30 cycle）：是官方指导值，未在本地复现。
8. **冲突率、缓存状态、context 数、频率/功耗模式** 会改变结果；§4 的空表要等目标档案补齐后再填。

## 7. 来源（2026-12-17 访问）

- [V85 HVX PRM — Vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html)（80-n2040-72_v85_hvx_prm_src_vector-instructions）
- [V85 HVX PRM — Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html)（80-n2040-72_v85_hvx_prm_src_memory）
- [V85 HVX PRM — Registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html)（80-n2040-72_v85_hvx_prm_src_registers）
- [V85 HVX PRM — Introduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html)（80-n2040-72_v85_hvx_prm_src_introduction）
- [V85 HVX PRM — HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html)（80-n2040-72_v85_hvx_prm_src_hvx-instruction-set）
- [V85 HVX PRM — HVX ISA quick reference](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-quick-reference.html)（80-n2040-72_v85_hvx_prm_src_hvx-quick-reference）
- [V85 HVX PRM — HVX Revision history](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html)（80-n2040-72_v85_hvx_prm_src_hvx-revision）
- [V85 HVX PRM — HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)（80-n2040-72_v85_hvx_prm_src_hvx-pmu-events）
- [V75 HVX PRM — Vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-vector-instructions.html)；[V75 HVX PRM — Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-memory.html)（对照）
- [V85 PRM — Program flow](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_program-flow.html)（80-n2040-71_v85_prm_src_program-flow，硬件循环）
- [LLVM Tools 23.0 — Code optimization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html)（software pipelining / automatic vectorization）
- [LLVM Tools 23.0 — Use the compilers](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html)（HVX vector operand widths、options）
- [LLVM Tools 23.0 — Libraries](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html)（HVX-specific library）

同一主题的 Markdown 镜像：把 `/doc/80-N3040-23/topic/<name>.html` 换成 `/bundle/publicresource/80-N3040-23/topics/<name>.md`（用于逐字核对原文）。

## 关联

- [00 证据与写作约定](00-evidence-and-style.md)
- [基准测量协议](../checklists/benchmark-protocol.md) ｜ [配方卡模板](../templates/pattern-card.md)
- [目标档案基线](../target-profiles/PUBLIC-BASELINE.md)

## 核验记录

- 2026-12-17：依据 V85 HVX PRM（80-N3040-23，Last Published 2026-12-08）与 Hexagon LLVM Tools 23.0 文档建立 v0.1；对照 V75 HVX PRM。无本地编译/实测。
