# 02 内存与数据搬运：VMEM、VMEMU、VTCM、scatter/gather 与 L2FETCH

> **来源**：文内链接均为 2026-12-17 实际抓取的 Qualcomm 官方文档页面（带章节锚点）；简称约定与完整清单见 §10。

> **适用版本**：Hexagon V85 HVX PRM（80-N2040-72，Rev AA）与 Hexagon V85 Programmer's Reference Manual（80-N3040-23 收录，80-N2040-71）；Hexagon LLVM Tools 23.0 仅作编译器/ABI/运行库补充。V75 HVX PRM（80-N2040-58）与 V75 scalar PRM 只用于跨版本对照。
> **状态**：v0.1 公开资料基线 ｜ **最后核验**：2026-12-17 ｜ **证据等级**：E1 官方文档 + E2 推导（逐处标注）
> 本版没有 Hexagon 工具链、模拟器或硬件实测，因此没有 E4 数据；文中所有数字（8 KB、12 packets、30 cycles 等）都是官方文档的表述或建议，不是本环境测得的性能结论。

## 0. 先看结论

1. **对齐是硬契约，但 VMEM 不报错**：普通 VMEM 会把地址低对齐位直接丢掉（`R0 & ~(ALIGNMENT-1)`），不会 fault；要任意字节对齐只能显式用 VMEMU。VMEMU 会多访问 L2 cache line、占 permute 资源，并且 slot 1 必须为空、packet 内最多 3 条指令，热循环里优先靠 padding/布局消除它。
2. **VMEM 直连 L2，不走 L1 data cache**：所以给 VMEM 预热 L1 没有意义，`dcfetch` 是给 scalar 读准备的。VMEM store 后如果 scalar 要读同一份结果，文档给的路径是 `DCFETCH` 后再 scalar load，并至少留约 30 cycles；同地址 VMEM store→load 约需 15 packets 的间隔。
3. **VTCM 是 HVX 的 local memory，不是 cache**：容量是 implementation-defined（查 configuration table），用于 scratch buffer 和 scatter/gather；好处是免逐出、更低延迟/功耗、减轻 L2$ 压力，但要满足页大小、单页、上电等一批 invalid condition。
4. **scatter/gather 只能访问 VTCM，region 还必须落在一个可翻译 page 内**：越界或负 offset 会被静默丢弃；跨页、越出 VTCM、Mu<0 则生成 exception。gather 必须与同一 packet 里的 `.new` VMEM store 配对。
5. **L2FETCH 是 scalar 的 SYSTEM 指令，不是 HVX 指令**：两种位域形式（`Rs,Rt` 与 `Rs,Rtt`）描述 2-D 区域；单个请求建议 <8 KB、提前数百 cycles；pending 队列 3 深（V85 文档写第 4 个请求会 stall 线程；V75 文档自相矛盾，见 §7.2）；任一子字段为 0 会取消该线程全部 pending prefetch。
6. **决策顺序（E2）**：能留 VRF 就别搬（E1 建议）→ 尽量对齐 → 需要确定驻留、免逐出或 scatter/gather 才上 VTCM → 流式数据留 L2，再考虑 L2FETCH/硬件预取。所有阈值都只应作为待实测的起点。

## 1. 地址空间、对齐与 VMEM/VMEMU

### 1.1 VMEM 的对齐语义

Hexagon 是单一 32-bit 虚拟地址空间、little-endian；标量与向量的所有地址都经过 MMU 做地址转换和权限检查（[V85-HVX-MEM § Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html)）。V85 HVX PRM 以 1024-bit（128 byte）描述 vector length（[V85-HVX-INTRO § Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-length)）；而 LLVM 23.0 仍提供 `-mhvx-length=64B|128B`，并规定同一个源文件不能混用两种长度（[LLVM-CC § HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。

- 普通 VMEM 要求 "vector-size-aligned address"，低对齐位被忽略：`VMEM(R0) = V1   // Store to R0 & ~(0x3F)`。**这不会产生 memory fault**，只是默默访问下取整后的地址（[V85-HVX-MEM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)）。
- 文档的 `~(0x3F)` 例子是 64 B 掩码，而 V85 HVX PRM 的 vector length 写的是 128 B；指令语义写的是 `ALIGNMENT-1`。按文字规则，128 B 模式下对齐量是 128 B（E2）；不要用这个示例反推 V85 只有 64 B 对齐。这条矛盾列入 §7.3。
- 地址里的立即数增量是 **vector 个数**，不是字节：`V2 = vmem(R1+#4)` 的地址是 `R1 + 4 × vector-size`；`vmem(R1++M1)` 用 M1 的字节数做 post-modify（[V85-HVX-VI § Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)）。
- VMEMU 才是显式的任意字节对齐 load/store：`V0 = VMEMU(R0)`（[V85-HVX-MEM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)）。

### 1.2 VMEMU 的代价与约束

- 语法（[V85-HVX-ISA § Load - unaligned](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-unaligned)）：`Vd = vmemu(Rt+#s4)`、`Vd = vmemu(Rx++#s3)`、`Vd = vmemu(Rx++Mu)`；store 对应 `vmemu(Rt+#s4) = Vs` 等。立即数仍是 vector 个数，Mu 是字节偏移。
- 文档明说：非对齐访存 "require two accesses to the memory system"，比 aligned "increased power and bandwidth"，但指令数更少（[V85-HVX-ISA § Load - unaligned](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-unaligned)）。VMEMU 会访问多条 L2 cache line，并用 permute network 对齐数据（[V85-HVX-VI § Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)）。
- 它使用 HVX 的 load、store 和 permute 资源；按 slot 映射表，"Unaligned memory load/store | 0 | Slot 1 must be empty. Maximum of 3 instructions allowed in the packet"（[V85-HVX-VI § Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction)）。它不能像普通 VMEM 那样自由地与访存指令同包。
- 替代方案：文档建议尽量用 aligned 访存，必要时用 "multiple aligned memory accesses and the valign operation" 合成非对齐访问（[V85-HVX-ISA § Load - unaligned](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#load-unaligned)）；并直接建议 "align data structures to vector boundaries. Padding the image is often the most effective technique"（[V85-HVX-MEM § Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data)）。
- 原子性：Atomicity 表里 "Aligned vector = base vector size；Unaligned vector = 1 B"（[V85-HVX-MEM § Atomicity](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#atomicity)）。若其他线程要观察中间结果，VMEMU 只保证 1 B 原子，不能当整向量原子读写。
- 权限：文档说自然对齐的 VMEMU 只要求对被访问 line 的 MMU 权限、硬件会抑制对未使用部分的访问；但按 byte 使能的 conditional VMEM store 则无论 Q 是否使能该字节都要权限（[V85-HVX-MEM § Permissions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#permissions)）。

### 1.3 C 代码里的对齐坑

- 官方指南要求 HVX 代码用 `hexagon_types.h` 的 `HVX_Vector` / `HVX_VectorPair` / `HVX_VectorPred` 来保证向量数据对齐（[LLVM-CC § HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)）。
- ABI 规定：**stack 上只保证最多 8-byte 对齐**；`malloc/realloc/calloc` 返回的地址也是 8-byte（当前实现）；要更大对齐用 `memalign`，或手动上取整；编译器不支持 stack realignment（[LLVM-ABI § Memory alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/data-types.html#memory-alignment)）。把 `HVX_Vector` 放在局部变量里或直接 `malloc` 后强转，不能想当然认为 128 B 对齐。
- `__attribute__((aligned(N)))` 可用；指针强转到更严格对齐类型时，编译器可能生成假设对齐的访存而破坏数据（[LLVM-ABI § Memory alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/data-types.html#memory-alignment)）。

## 2. 缓存层次、cacheability 与 memory type

### 2.1 VMEM 位于 L2 一侧

- "The HVX vector processor is attached directly to the L2 cache. VMEM loads/stores move data to/from L2 and do not use L1 data cache. To ensure coherency with L1, VMEM stores check L1 and invalidate on hit."（[V85-HVX-MEM § Maximizing performance of the vector memory system](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#maximizing-performance-of-the-vector-memory-system)）
- 这意味着：VMEM 读无法从 L1 命中受益，也不要指望 `dcfetch` 给 VMEM 预热；`dcfetch` 只查 L1 data cache（见 §5.4）。**E2**：若数据先由 scalar 写入（L1 中），要保证 VMEM 看到，应依赖文档所述的一致性机制（VMEM store 检查并使 L1 invalid on hit），而不是手工假定 L1 内容可见。
- HVX 与 scalar 共享 32-bit 虚拟地址空间，文档称 "VMEM load/stores are coherent with scalar load/stores and hardware maintains coherency"（[V85-HVX-INTRO § Memory access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#memory-access)）。
- 反方向：VMEM store 只落 L2，L1 无有效副本；scalar 要读需先 `DCFETCH`。官方路径是 "VMEM store → DCFETCH → scalar load"，并建议 DCFETCH 后 "budget at least 30 cycles before issuing the scalar load"（[V85-HVX-MEM § Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data)）。
- 同地址的 VMEM store 后紧跟 VMEM load 有 store-to-load penalty："the store must fully reach L2 before the load starts"；文档建议中间放 "approximately 15 packets of intervening work"（[V85-HVX-MEM § Avoid store to load stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-store-to-load-stalls)）。
- DMA 不自动相干：external AXI slave port 的 DMA 与 coprocessor threads 不一致，要用 store release 或 scalar polling DMA descriptor 做显式同步（[V85-HVX-MEM § Ordering](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#ordering)）。

### 2.2 页属性：cached / uncached 与 device-type

- 页可由 MMU 配成 cached 或 uncached；caching 又分 write-through 与 write-back（[V85-PRM-MEM § Cache memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#cache-memory)）。
- uncached 又分两类：**device-type**（有副作用的地址，如 MMIO FIFO，硬件不重排、不会因 interrupt 取消 pending access）和 **uncached-type**（类内存地址，硬件可重复 load、可重排）（[V85-PRM-MEM § Uncached memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#uncached-memory)）。
- **硬限制**：HVX 的 VMEM 或 scatter/gather "that target device-type memory raise a VMEM address error exception"；"It is also illegal to use HVX memory instructions while the MMU is off."（[V85-HVX-MEM § Memory type](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#memory-type)）
- 同节 Note 给出 page 属性的选择："Mark memory as L2-cacheable for L2 cache data and uncached for data that resides in L2TCM or VTCM."（同上）
- 运行时入口是 `add_translation(void *va, void *pa, int cacheability)`，它把重映射页的 L1 data、L1 instruction、L2 属性一次配好（[LLVM-RSL § Cache properties](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#cache-properties)、[LLVM-BUILD § L1 and L2 cache attributes](https://docs.qualcomm.com/doc/80-N3040-23/topic/build-procedure.html#l1-and-l2-cache-attributes)）。文档表列出的取值 0–15（12、14 为 reserved）中，与本主题最相关的几行：

| value | L1 data | L1 instruction | L2 |
| --- | --- | --- | --- |
| 0 | Cached, WB | Cached | Uncached |
| 6 | Uncached | Uncached | Uncached |
| 7 | Cached, WB | Cached | Cached, WB（若支持写回，否则 WT） |
| 13 | Uncached | Uncached | Cached, WT |
| 15 | Uncached | Uncached | Cached, WB |
| 10、11 | Cached, WB/WT | Uncached | Cached, WB/WT，分配进 L2 的 Auxiliary partition |

（其余取值与脚注以原表为准。）**E2**：VMEM 不走 L1D，因此选 value 时 L1D 那一列对 VMEM 路径意义有限；真正关键的是 L2 列，以及不要给 VTCM/L2TCM 页配 cached。
- 把 L2 改成 TCM（L2TCM）与 VTCM 是两件事：V85 说 "A unified L2 cache is partly or wholly configured as tightly coupled memory (TCM)"（[V85-PRM-INTRO § Cache memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html#cache-memory)），而 VTCM 是 HVX 的 local memory。PMU 也分别给出 `HVXLD_L2_TCM` 与 VTCM 相关事件（[V85-HVX-PMU](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)）。**E2**：不要把文档里的 "TCM" 一律读成 VTCM。
- standalone 构建时还有 `L2_CACHE_SIZE`（含 "0 KB L2 cache (all TCM)" 到 1024 KB 的选项）、`L2_WB`、`TCM_BASE_ADDR` 等链接参数会影响这一层（[LLVM-BUILD § L1 and L2 cache attributes](https://docs.qualcomm.com/doc/80-N3040-23/topic/build-procedure.html#l1-and-l2-cache-attributes)）；比较不同实验前要先固定这些配置。

### 2.3 非临时提示 `:nt`

- VMEM 可选 `:nt` 后缀（load 与 store 的语法表都有）。它告诉微架构 "the data is no longer needed after the instruction"，cache 用来做 replacement/allocation 决策（[V85-HVX-MEM § Nontemporal](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#nontemporal)）。
- 使用指导："On the last use of data, use the :nt attribute. The cache uses this hint to optimize the replacement algorithm."（[V85-HVX-MEM § Use nontemporal for final data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-nontemporal-for-final-data)）
- 对 dcfetch，`:nt` 表示 "the life of the cache line fetched is short"（[V85-PRM-ISA § Data cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#data-cache-prefetch)）。
- `:nt` 是 hint（提示），不是同步或正确性保证，也不替代 cache maintenance；**E2**：不要指望它强制逐出或避免下一次 miss。

### 2.4 cache maintenance（与本题相关的边界）

- `dccleana` / `dccleaninva` / `dcinva` 同时作用于 L1 与 L2；`icinva` 只作用于 L1。要让 instruction 在 L1 与 L2 都失效，需 `icinva` + `dcinva` 两步（[V85-PRM-MEM § Cache maintenance operations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#cache-maintenance-operations)）。
- `dcfetch` 永不产生 exception；`dczeroa` 要求 Rs 32-byte aligned（[V85-PRM-MEM § Cache line zero](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#cache-line-zero)）。

## 3. VTCM

### 3.1 定位与收益

V85 HVX PRM 对 VTCM 的定义（[V85-HVX-MEM § HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm)）：

- "HVX supports a local memory called vector tightly coupled memory (VTCM) for scratch buffers and scatter/gather operations."
- "The size of the memory is implementation-defined. The size is discoverable from the configuration table."
- "VTCM needs normal virtual to physical translation just like other memory."
- 文档称其 "has higher performance and lower power"（无具体数字）。
- "Use VTCM for intermediate vector data, or as a temporary buffer. It serves as the input or output of the scatter/gather instructions."
- "In addition to HVX VMEM access, normal Hexagon memory access instructions can access this memory."

文档列的五点收益（原文，非本地实测）：guarantees no eviction (vs. L2 if the set is full)；faster than L2$；reduces L2$ pressure；lower power than L2$；supports continuous read and write for every packet without contention。（同上）

**E2**：这些是文档的定性说法，不是针对具体 shape 的 benchmark。什么时候把中间结果放 VTCM，应基于可测的指标（miss、stall、copy 开销）再决定。

### 3.2 使用 VTCM 的 invalid conditions

[V85-HVX-MEM § HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm) 列出的 invalid condition（任一都足以让访问非法）：

- 使用大于 VTCM size 的 page size；
- 试图从 VTCM 取指（包括 speculative access）；
- HVX fuse 被熔断（disabled）时的 scalar VTCM 访问；
- 对 VTCM 做 load-locked 或 store-conditional；
- 多于一个线程 active 时，用 `memw_phys` 从 VTCM load；
- HVX 未完全上电或 VTCM bank 处于 asleep 时访问；
- 跨 VTCM 与非 VTCM page 的 unaligned access。

这些条件说明：VTCM 的合法使用前提是**页表、页面大小、线程数、电源状态**都对，而不是只有"拿到地址"就行。**E2**：初始化时应有显式的断言/检查（页属性、page size、HVX power state），避免靠异常才发现。

### 3.3 大小、页与分配：文档说到了哪一步

- PRM 只说大小是实现定义、可查 configuration table；**没有说明配置表在哪个寄存器/内存，也没有给出分配 API**。要得到"本 SoC 上实际可用的 VTCM 字节数与 base"，必须另查目标平台的系统配置/运行时文档；v0.1 尚无目标 SoC 档案，故这里只能记为待确认。
- 页大小约束有两个方向：page size 不能大于 VTCM size；scatter/gather 的 region 不能跨 page；unaligned access 不能跨 VTCM/非 VTCM page（§3.2、§4.3）。
- 官方 V85 HMX 编译示例把 VTCM 分配描述为 "a 2 KB aligned VTCM allocation of at least 8192 bytes for the basic example"（[HMX-EXAMPLE § Data setup in VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/llama_fp16_basic_example.html#data-setup-in-vtcm)）。这只能作为示例中的分配约定（2 KB 对齐、≥8 KB），**不是** HVX PRM 的一般性规定。
- QAIRT/HTP 侧的 VTCM 共享/分配（`HAP_compute_res_*` 等）属于 HTP/QNN 资源管理路径，不是 HVX 指令层契约；本版不展开（入口见 [HTP VTCM Sharing](https://docs.qualcomm.com/nav/home/htp_vtcm_sharing.html?product=924033590759186372&version=2.52.0)，该页 JS 渲染、未逐字核验）。
- **E2**：如果目标运行时能把 VTCM 页配成 cached，这与 PRM 的 "uncached for ... VTCM" 提示相悖——应按 PRM 用 uncached；是否真的会出问题属待实测。

## 4. scatter/gather：VTCM 内的按元素随机访问

### 4.1 操作数模型

- 三个来源：Rt = region base；Mu = 最后一个有效 byte 的 byte offset（即 region size − 1）；Vv（或双向量 Vvv）= 每个 element 的 byte offset（[V85-HVX-VI § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#scatter-and-gather)）。
- region "must be within VTCM (scatter/gather capable) and be within one translatable page"（同上）。**Gather 的目的地址也必须在 VTCM 内**（[V85-HVX-MEM § Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)）。
- 元素粒度：半字 `.h` 与字 `.w`；gather 每条最多 64 个元素；byte gather 用 predicate 花两个 packet 模拟（[V85-HVX-MEM § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather)）。"Use gather for large lookup tables (up to VTCM size)."（同上）
- 偏移向量可以放 halfword 或 word 大小的 byte offset；scatter 的 double-vector 形式（`Vvv`）明确写 "The vector pair contains even element offsets in the lower vector and the odd in the upper vector"，且 offset 只按 word 大小（[V85-HVX-ISA § SCATTER-DOUBLE-RESOURCE](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#scatter-double-resource)）；gather 的 double-resource 正文没有复述 even/odd 细节（§7.3）。
- 主要指令（[V85-HVX-ISA § SCATTER](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#scatter)、[§ GATHER](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#gather)）：

```text
vscatter(Rt,Mu,Vv.w).w = Vw32
vscatter(Rt,Mu,Vv.h).h = Vw32
vscatter(Rt,Mu,Vv.w).w += Vw32      // scatter-accumulate
if (Qs4) vscatter(Rt,Mu,Vv.w).w = Vw32

{ vtmp.h = vgather(Rt,Mu,Vv.h).h
  vmem(Rs+#1) = vtmp.new }
```

- PRM 的 intrinsic 表（只在 PRM Intrinsics 表中确认过，未在本地编译）：scatter 有 `Q6_vscatter_RMVwV` / `Q6_vscatter_RMVhV` / `Q6_vscatteracc_RMVwV` / `Q6_vscatteracc_RMVhV` / `Q6_vscatter_QRMVwV` / `Q6_vscatter_QRMVhV`；gather 有 `Q6_vgather_ARMVw` / `Q6_vgather_ARMVh` / `Q6_vgather_AQRMVw` / `Q6_vgather_AQRMVh`（[V85-HVX-ISA § SCATTER](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#scatter)、[§ GATHER](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#gather)）。参数签名以原表为准。

### 4.2 gather 必须成对

- "A gather is formed by two instructions, one for reading from VTCM and one for storing to VTCM"（[V85-HVX-MEM § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather)）。
- "The gather instruction must be paired with a VMEM .new store that uses a tmp register source."（[V85-HVX-ISA § GATHER](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html#gather)）"If a vgather is not paired with a .new store in the same packet, it is discarded and no memory accesses occur."（[V85-HVX-MEM § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather)）
- 槽位：`.new VMEM store` 在 slot 0、Gather 在 slot 1（[V85-HVX-VI § Memory instruction slot combinations](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#memory-instruction-slot-combinations)）。**资源**：按 [V85-HVX-VI § Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)，gather 本体占 load + shift/permute/multiply 之一；配对的 `.new` store 另占 store（`.new` 只占 load/store）。Memory 章的 [§ Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather) 把整对描述为 “HVX load + store resources”，没有列出额外 ALU 资源；做 packet 资源预算时按资源表，见 §7.3。
- **gather 不能直接在 DDR 或 L2 上做**："If the input data of a gather is in DDR or L2 cache, it must first be copied to VTCM."（[V85-HVX-MEM § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather)）

### 4.3 边界、顺序与原子性

- offset 是 byte 偏移："Offsets that are negative or beyond the end of the region are dropped."（[V85-HVX-MEM § Scatter](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter)）——**不报错**，所以要由软件保证 offset 合法。
- 普通 scatter 的地址 "do not need to be aligned"；scatter-accumulate 会把访问按 element size 对齐（同上）。
- 非法条件（会 exception）：region 跨 page；Mu（length−1）为负；任一次访问不在 VTCM（包括 gather 目标地址）；同一 packet 里同时有 gather region 指令与 scatter（[V85-HVX-MEM § Invalid conditions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#invalid-conditions)）。
- 顺序："element accesses within a single scatter or gather instruction are not ordered, and distinct scatter instructions are not ordered with respect to each other." 但后续对结果的 vector memory 操作与先前的 scatter/gather 有序（[V85-HVX-MEM § Scatter/Gather ordering](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-gather-ordering)）。
- 同一个 byte 被多个 enabled write 写，顺序未定义、不得依赖；对互不相交的 byte 集合做多个操作是合法的（同上）。
- 原子性表把 scatter、scatter-accumulate、gather read、gather write 都记为 1 B；"Individual scatter and gather accesses are only guaranteed atomic with other scatter or gather accesses."（[V85-HVX-MEM § Atomicity](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#atomicity)）——"scatter-accumulate is atomic add" 的 "atomic" 粒度也只是 1 B。

### 4.4 性能指引（官方定量表）

[V85-HVX-MEM § Avoid scatter/gather stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#avoid-scatter-gather-stalls)：

- 把访问分散到低地址位：address bits [10:3] 对避免 conflict 重要；
- 降低密度：把 scatter/gather 摊到更大的循环中，"limit bursts to four for a specified thread"；
- 依赖距离：冲突不严重时 "generally a distance of 12 or more packets is sufficient. Double that distance if the addresses of in-flight accesses are not correlated."；
- 文档的峰值表（V85 与 V75 相同）：

| Operation | Addressing | Vector bandwidth (per packet) | Latency (packets) |
| --- | --- | --- | --- |
| Scatter | Conflict-free | 1/2 | 18 |
| Gather | Conflict-free | 1/2 | 24 |
| Scatter | Random | 1/6 | 30 |
| Gather | Random | 1/6 | 48 |

这是文档的 "Peak scatter/gather performance for v85" 表，不是本地实测，也不代表任意 kernel 能达到。

## 5. L2FETCH

### 5.1 指令与两种位域形式

`l2fetch` 属 scalar 的 SYSTEM 类（slot 0，user-level 的 cache 指令），在 V85 HVX 文档里写作 L2FETCH（[V85-PRM-ISA § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#l2-cache-prefetch)、[V85-HVX-MEM § L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch)）。"The l2fetch instruction initiates background prefetch of code or data into the L2 cache. There are two forms of this instruction." 两条指令的位域如下（按 V85 scalar PRM，[§ L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#l2-cache-prefetch)）：

| 形式 | 起始地址 | 位域 |
| --- | --- | --- |
| `l2fetch(Rs,Rt)` | Rs：32-bit virtual start address | Rt[7:0]=Height；Rt[15:8]=Width（block 的字节数）；Rt[31:16]=Stride（每取完一个 width-sized block 后加给指针的 unsigned byte offset） |
| `l2fetch(Rs,Rtt)` | 同上 | Rtt[15:0]=Height；Rtt[31:16]=Width；Rtt[47:32]=Stride；Rtt[48]=Direction（0=row-major；1=column-major） |

- Direction 的语义："If 0, prefetches in row-major order. All cache lines in a row are fetched before proceeding to the next row. If 1, prefetches in column-major order. All cache lines in a column are fetched before proceeding to the next column."
- Width 是 "a fetch block in bytes" 的宽度；Height 是 "the number of width-sized blocks to fetch"；Stride 是 "an unsigned byte offset added to the pointer after fetching each width-sized block"。
- 文档的图 5-2 把大线性区域的尺寸写成 `Lines × 128`（[V85-PRM-MEM § Software-based l2fetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#software-based-l2fetch)）；PMU 文本中也有 "128-byte-line" 的说法（[V85-HVX-PMU](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)），可以把 128 B 理解为文档示例中的 L2 line 粒度。但同一份 PMU 文本在 `HVXLD_L2_MISS` 条目里写的是 "64-byte address"，二者不一致，见 §7.3。
- 位域上限：form 1 的 Width、Height 各 8 bit（可表示 0–255）；form 2 放宽到 16 bit，并多了 Direction。**E2** 推算：form 1 单次最大覆盖 255×255 B，与 "小于 8 KB" 的建议不在同一数量级——"位域能表示" 不等于 "应该这么用"。
- Intrinsic：PRM 的 Intrinsics 表给出 `void Q6_l2fetch_AR(Address a, Word32 Rt)` 与 `void Q6_l2fetch_AP(Address a, Word64 Rtt)`（[V85-PRM-ISA § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#l2-cache-prefetch)）。这是 PRM 表的原文；具体头文件与可用性以目标 SDK 为准（本版未编译）。

### 5.2 语义、排队与取消

- 非阻塞："After the instruction is initiated, the program will continue to the next instruction while prefetching occurs in the background."
- 只补缺失的 line："If and only if the lines are missing from the L2 cache, the hardware attempts to fetch them from the system memory."
- 低优先级："prefetches at a lower priority than demand fetches."
- 排队：最多 3 个 pending；**V85** 当 3 个 pending 时，"the next l2fetch stalls the hardware thread until the oldest request is complete"（[V85-PRM-ISA § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#l2-cache-prefetch)）。V75 文档在这个点上自相矛盾（§7.2）。
- 状态可查：`USR.PFA == 1` 表示该线程有 prefetch 在途。
- **取消**："Executing an l2fetch with any subfield programmed as zero cancels all pending prefetches by the calling thread."——任何子字段为 0 都会清空该线程全部 pending prefetch。
- 可能被丢："The implementation may drop prefetches."
- 分组限制："This instruction may only be grouped with ALU32 or non-floating-point XTYPE instructions."（[V85-PRM-ISA § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#l2-cache-prefetch)）
- 页面属性：HVX 文档的 L2FETCH 段明确说 "Prefetch L2 cacheable data that VMEM uses"；对 device-type/uncached 或 VTCM 执行 L2FETCH 的语义文档未写（**E2**：不要这么用）。
- 注意：文档没有给出 Rs 的对齐要求，也没规定 Width 必须是 cache line 的整数倍；做实验时先验证非对齐起点/非整行宽度的行为，不要默认硬件会取整。

### 5.3 什么时候用、怎么用

[V85-HVX-MEM § L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch) 的原文要点：

- "Use the L2FETCH instruction to prepopulate the L2 cache with data prior to using VMEM loads."
- "L2FETCH is best performed in sizes less than 8 KB and issued at least several hundred cycles prior to using the data. If the L2FETCH instruction is issued too early, data can be evicted before use. In general, prefetching and processing on image rows or tiles works best."
- "Prefetch L2 cacheable data that VMEM uses, even if it is not used in the computation." / "Even though the pad data is not used in computation, the VMEM stalls if it has not been prefetched into L2."
- 推论（**E2**）：把 L2FETCH 放在 tile 循环里对下一块做 lookahead：块大小 ≤ 8 KB、距离约几百 cycles、循环体处理当前块。提前量需要基准扫描；太近来不及，太远被逐出。

### 5.4 与 dcfetch、硬件预取的区别

| 机制 | 层级 | 谁触发 | 文档要点 |
| --- | --- | --- | --- |
| `dcfetch` / `dcfetch_multi` | L1 data cache | 软件（scalar） | 查 L1，缺失才从下一层填；线程不停顿；无效地址当 NOP、不产生 exception；行为 implementation-dependent（[V85-PRM-MEM § Software-based data cache prefetching](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#software-based-data-cache-prefetching)、[V85-PRM-ISA § Data cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#data-cache-prefetch)） |
| `l2fetch` | L2 | 软件（scalar SYSTEM 指令） | 2-D 区域、非阻塞、队列 3 深、可取消/可被丢（见 §5.2） |
| 硬件 data prefetch | L1 data | 硬件 | `USR.HFD` 四级；对固定 stride 的 miss 模式做预测（[V85-PRM-MEM § Hardware-based data cache prefetching](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#hardware-based-data-cache-prefetching)） |
| 硬件 instruction prefetch | I-cache | 硬件 | `USR.HFI`，按硬件线程开关（[V85-PRM-MEM § Hardware-based instruction cache prefetching](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#hardware-based-instruction-cache-prefetching)） |

- **E2**：VMEM 不走 L1D，所以 `dcfetch` 对 VMEM load 没有直接收益；`dcfetch` 的正当场景是 VMEM store 后给 scalar 读、或 scalar 自己的代码。`dcfetch` 只有 L1 粒度，也不带 2-D 形状控制。
- `dcfetch` 的 immediate 形式写作 `dcfetch(Rs+#u11:3)`，并有 `:nt` 变体；`dcfetch_multi(Rs,Rt)` 的 behavior 只写了 `dcache_fetch_multi(EA,Rt[(10+0-1):0])`，文档没有再解释参数语义（[V85-PRM-ISA § Data cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html#data-cache-prefetch)）。
- 与硬件预取的关系：`USR.HFD` 是 4 个等级（00 关闭；01/10 针对硬件循环内的 load 预测最多 4 条 line；11 最多 8 条）[同上]。**E2**：开了硬件预取后，再对同样数据集中发 L2FETCH 可能重复；实验应分别测 HFD=00 与默认设置。

## 6. 决策树与候选模式

> 本节除引用处外均为 **E2 推导**；不是 Qualcomm 的硬性规定，必须按 §8 的清单验证。

### 6.1 中间缓冲放 L2 还是 VTCM？

按顺序问：

1. **能放进 VRF 吗？** 能就不搬——文档把 "Minimize VMEM access" 列为第一项（[V85-HVX-MEM § Minimize VMEM access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#minimize-vmem-access)）。
2. **需要 scatter/gather 吗？** 是 → **只能 VTCM**，且 region 要在单个 page 内、Mu≥0、所有访问（含 gather 目标）都在 VTCM。
3. **同一中间结果会被反复读，且要避免被 L2 逐出吗？** 是 → **VTCM 候选**（"Guarantees no eviction"，见 §3.1）。先确认实际 VTCM 容量、可用 page 大小与 page 权限。
4. **流式一次性数据（读多写少、每像素只用一次）？** → **L2**（不改 cache 属性），让 VMEM 直连 L2；需要时可加 L2FETCH。
5. **结果要立刻给 scalar 读？** → 走 "VMEM store → DCFETCH → scalar load"，并按 30 cycles 预算（[§ Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data)）。**E2**：VTCM 也能被普通 memory access 指令访问，可能省掉 DCFETCH，但这条路文档没有给时序保证，需单独验证。
6. **L2 容量/组相联不够？** 文档建议改连续布局、tiling、striping/decimation、padding，并提到 set aliasing 与 micro-TLB（[§ Access data contiguously](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#access-data-contiguously)）。先改布局，再考虑 VTCM。

**不要用 VTCM 的情形（E2）**：数据只读一次、总 working set 明显大于实际 VTCM、page size 规则无法满足、需要 load-locked/store-conditional、或者需要从 VTCM 取指。这些会把复杂度带进来而未必有净收益。

### 6.2 何时考虑 L2FETCH

满足以下全部（或多数）时再试：

- 用 VMEM load 访问 **L2-cacheable** 数据（不是 VTCM / L2TCM / device-type / uncached）；
- 访问模式可提前知道（tile、行、列、stride 固定）；
- 每次请求覆盖 **<8 KB**，提前 **数百 cycles** 发出；
- 数据预计会 miss L2，且没有别的预取把它带进来；
- 该线程的 pending l2fetch 不到 3 个。

何时不试：数据已经在 L2 / 已在 VRF；地址未知或需要跨页；prefetch 区域偏大（可能逐出有用数据）；离使用太近（来不及）或太远（已被逐出）；任何子字段为 0（会取消全部 pending）；把它当正确性保证（文档说 "may drop prefetches"）。**E2**：先测不预取的 baseline，再用 `HVXLD_L2_MISS`、`HVX_LD_L2_OUTSTANDING`、`HVXLD_L2_SECONDARY_MISS`（见 §8.3）确认瓶颈确实是 L2 miss。

### 6.3 何时用 VMEMU / 重排对齐

优先"重排对齐"：把大块数据 pad 到 vector boundary、把 stride 访问改 tile/stripe/decimate。"Padding the image is often the most effective technique."（[§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data)）当同一数据会被多次访问或被热循环反复使用时，一次性对齐拷贝/重排更可能摊平成本。

考虑 VMEMU：偶尔的、不可改布局的开始/结尾/边界 row 访问；只有一次性的读且不想为它做整块拷贝；非对齐不跨 VTCM/非 VTCM 页（否则 invalid），也不依赖整向量原子性。

不要用 VMEMU：大热循环的常规路径（每次多访 L2 line + permute + slot 约束）；需要用 vector 原子性保证的共享数据（非对齐原子性只有 1 B）；能靠 padding 或 `valign` 用两条 aligned load 解决时。**E2**：替代方案的成本要在目标上测（两条 aligned load + valign vs 一条 VMEMU）。

### 6.4 候选模式（E2，需要实测）

- **P1 — tile + lookahead L2FETCH**：外层按行/tile 遍历；处理 tile i 时对 tile i+1 发 l2fetch，单次 ≤8 KB、提前数百 cycles。tile 大小与提前量作为两个实验变量。
- **P2 — VTCM ping-pong（双缓冲）**：两块 VTCM buffer，VMEM load 下一块与当前块的 vector compute 重叠；用 `.new` store 写回时避免先写回再紧接同址 load（15 packets 规则）。**E2**：需要实测 VTCM 容量能否容下 2×buffer + 对齐余量。
- **P3 — 载入即用的融合**：`load-temp` / `load-current`（`.tmp`/`.cur`）在同一 packet 立即使用 load 数据，`new-value store`（`.new`）把计算结果直接 store，不写回 VRF（[V85-HVX-VI § Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current)、[§ New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store)）。这些是文档特性，怎么排进 packet 属 E2 调度设计。
- **P4 — VTCM LUT/permutation gather**：把 lookup table 或 offset 表放在 VTCM，`vgather` 取回后用 `.new` store 落地（文档给 "large lookup tables (up to VTCM size)" 的用例，[§ Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather)）。先按 §4.4 分布地址、拉开依赖、限 burst。
- **P5 — 一次性对齐 staging**：入口把数据 pad/重排到 vector 对齐的连续 buffer，内层全部用 aligned VMEM；边界 row 用 VMEMU 或 mask。对照方案是内层直接用 VMEMU。
- **P6 — 首尾拆分**：aligned 主体 + 少量 VMEMU 首尾；不要让 VMEMU 进入内层循环。

## 7. 常见坑与文档歧义

### 7.1 有文档依据的坑

1. **把非对齐指针交给 VMEM**：低位被静默丢弃，不 fault；用 `VMEMU` 或先对齐。
2. **以为 `HVX_Vector` 自动对齐**：stack 只保证 8 B、malloc 8 B；用 `memalign` / aligned 属性（§1.3）。
3. **VMEMU 进 packet 时不看 slot**：slot 1 必须为空、最多 3 条指令（§1.2）。
4. **VMEM store 后 scalar 直接读**：L1 无有效副本；需 `DCFETCH`，至少 ~30 cycles 预算；同址 store→load 还要 ~15 packets。
5. **给 VMEM 用 dcfetch**：VMEM 不走 L1D；dcfetch 只填 L1。
6. **VTCM invalid**：page size 大于 VTCM size、跨 VTCM/非 VTCM page 的 unaligned access、从 VTCM 取指、对 VTCM 做 LL/SC、`memw_phys` load 且多线程、HVX 未上电 / bank asleep、fuse 关闭时的 scalar VTCM 访问（§3.2）。
7. **scatter/gather invalid**：region 跨 page、Mu<0、访问落出 VTCM（含 gather 目标）、同 packet 同时有 scatter 与 gather（§4.3）。
8. **scatter/gather offset 越界或为负**：被静默 drop；不检查就会得到少写的 bug（§4.3）。
9. **对同一 byte 多个 scatter 写**：结果未定义（§4.3）。
10. **把 `:nt` 当逐出指令或同步**：它只是 hint（§2.3）。
11. **以 device-type 页做 VMEM**：VMEM address error exception；MMU 关闭时用 HVX memory 指令非法（§2.2）。
12. **l2fetch 任一子字段为 0**：会取消该线程全部 pending prefetch；不要把 0 当默认（§5.2）。
13. **l2fetch 太早/太大**：会被逐出；文档建议 <8 KB 且提前数百 cycles（§5.3）。
14. **把 l2fetch 当保证**：implementation 可能 drop；pending 队列满（V85 第 4 个）会 stall 线程（§5.2）。
15. **DMA 后不显式同步**：AXI slave port DMA 与 coprocessor threads 不是自动相干的（§2.1）。
16. **代码改写后只 icinva**：icinva 只作用于 L1，L2 指令缓存还要 dcinva（§2.4）。
17. **微 TLB 与 bank conflict**：文档说地址位 [7:1] 在 vector 内唯一则 conflict-free、[10:3] 对 scatter/gather 重要，且 "Containing data to a smaller number of pages helps translation performance"（[§ Access data contiguously](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#access-data-contiguously)）。

### 7.2 V75 → V85 的版本差异（只列已核对者）

- HVX Memory 两版基本逐句相同；V85 把 scatter/gather 拆成 `Scatter` / `Gather` / `Scatter/Gather ordering` / `Invalid conditions` 小节，并明确：distinct scatter 彼此无序；同 byte 多写未定义；对不相交 byte 集合的组合合法；后续 vector memory 操作对先前 scatter/gather 有序（[V85-HVX-MEM § Scatter/Gather ordering](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scatter-gather-ordering)）。
- V85 的 gather 输入描述为 "DDR or L2 cache"（V75 在 Gather 节先写 DDR，后句才写 "DDR or L2$"）；两者都要求先拷贝到 VTCM（[V75-HVX-MEM § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-memory.html#scatter-and-gather)）。
- **l2fetch 队列的版本差异要先打问号**：V85 的 memory 章与 instruction-set 条目都写，3 个 pending 时下一次 l2fetch "stalls the hardware thread until the oldest request is complete"；V75 的 memory 章也是同一句，但 V75 的 instruction-set 条目写的是 "drops the oldest request and enqueues the newest"（[V85-PRM-MEM § Software-based l2fetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html#software-based-l2fetch) vs [V75-PRM-MEM § Software-based l2fetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-prm-memory.html#software-based-l2fetch) vs [V75-PRM-ISA § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/instruction-set.html#l2-cache-prefetch)）。也就是 V75 文档内部不一致；不能把它当作确定的代际行为差异，需实测/向 vendor 确认。
- V85 与 V75 的 HVX Memory 中 l2fetch 段落，以及 memory 章的 "Software-based l2fetch" 段，逐字相同；位域定义、scatter/gather 峰值表与 "12 packets" 建议也一致。V79/V81/V83 未逐条对照。

### 7.3 文档歧义与空白（不是 bug 结论）

- **0x3F 对齐示例**：V85 的 `~(0x3F)` 例子与 128 B vector length 不一致；权威表述是 "vector-size-aligned" / `ALIGNMENT-1`（§1.1）。
- **gather 的资源口径**：[Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage) 表给 gather = load + shift/permute/multiply 之一，配对 `.new` store 另占 store；[Memory § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather) 的散文说整对用 “HVX load + store resources”。前者是逐指令资源表，后者未列 ALU 资源；做预算时按资源表，并把该 ALU 资源算进去。
- **L2 line 粒度**：图注的 128 B 与 `HVXLD_L2_MISS` 文本的 "64-byte address" 并存（§5.1）；需要以目标实现或实验确认。
- **l2fetch 的起始地址对齐 / 宽度是否为 line 整数倍**：文档未写。
- **l2fetch 对 uncached/device 页的语义**：文档未写；只从 "L2 cacheable data" 的上下文推断不要用。
- **VTCM 大小如何读、如何分配**：PRM 只说 "configuration table" 与 implementation-defined，没有给 API；本版也没有目标 SoC。
- **dcfetch_multi 的参数语义**：只有一句 behavior 表达式，没展开。
- **gather double-resource 的 offset pair 语义**：语法用 `Vvv.w`，但正文仍写 `Vv` 可为 halfword 或 word，未说明 even/odd 分配；按 §4.1 的记录以指令语法为准，待核对。
- **跨 TLB 的边界**：文档只在 "Access data contiguously" 提到 micro-TLB miss（"Containing data to a smaller number of pages helps translation performance"），并在 scatter/gather 给出单 page 限制；没有给出跨 TLB 的失效/同步规定。
- **simulator 的 VTCM 建模**：LLVM 23.0 Simulator Guide 只看到 TCM modeling（`--tcm:lowaddr` 等）与 `--l2tcm_base` 等选项，未找到 VTCM 专属选项（[LLVM-SIM § TCM modeling](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#tcm-modeling)）；模拟器上能否忠实复现 VTCM 行为待确认。
- **编译器侧的 l2fetch 入口**：在 LLVM 23.0 Compiler User Guide 与 Libraries 中未检索到 l2fetch 的说明；PRM 只给了 `Q6_l2fetch_AR/AP` 名字。

## 8. 测量与验证清单

### 8.1 先固定实验条件（缺一项，结果就不可比）

- SoC 型号 / Hexagon 版本（V85？）/ HVX 版本与 vector length（`-mhvx`、`-mhvx-length=128B|64B`）；
- Hexagon SDK / LLVM 版本（本文基线 23.0）；
- standalone 的 L2 配置：`L2_CACHE_SIZE`、`L2_WB`、`TCM_BASE_ADDR`，以及 `add_translation()` 的 cacheability 值；
- 当次 VTCM 可用大小、page size、基址对齐；线程数与 HVX context 数；
- 数据布局、对齐、shape；冷/热 cache 状态；是否开了 `USR.HFD` / `USR.HFI`；
- 计时方法（pcycles/timer、PMU、模拟器）与样本数。

（配置项见 [LLVM-BUILD § L1 and L2 cache attributes](https://docs.qualcomm.com/doc/80-N3040-23/topic/build-procedure.html#l1-and-l2-cache-attributes)；`add_translation` 见 [LLVM-RSL § Cache properties](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#cache-properties)。）

### 8.2 功能正确性

- 对齐断言：`assert(((uintptr_t)p & 127) == 0)`（128 B 模式）；用 canary 包住 buffer，检查 VMEM 沉默下取整是否踩到别处；
- VMEMU 边界：从 offset 1…127 各起一次，与标量参考结果比较；
- scatter/gather：offset = 0、Mu、超过 Mu、负数；region 末 page 边界；gather 目标是否 VTCM；同 packet 是否配对；越界是否按文档 drop；
- 顺序：重复写同 byte、不同 byte 的并发 scatter、scatter→load 的观察结果（文档说有序）；
- 多线程：atomicity 只到 1 B（非对齐 vector、scatter/gather）；
- 负例：device-type 页、MMU 关、page size 过大等应走 exception 路径；
- 代码生成检查：反汇编确认没有意外的 VMEMU、slot 组合合法、immediate 增量确实按 vector 个数。

### 8.3 性能测量（候选指标）

- 模拟器：`--l2cachetrace <file>` / `--dcachetrace <file>` 生成 cache trace，但需启用 processor modeling（[LLVM-SIM § Cache trace](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#cache-trace)）。cache interface 可以在模拟时做 `hexagon_buffer_clean/cleaninv/inv`（[LLVM-CACHEIF](https://docs.qualcomm.com/doc/80-N3040-23/topic/cache-interface.html)）。
- Profiler：有 HVX instructions 的 ELF 会显示 "Optional HVX Stalls tab"，按 stall 类型汇总 cycle 并列出最热 packet（[LLVM-PROF § Optional HVX Stalls tab](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html#optional-hvx-stalls-tab)）。
- PMU（[V85-HVX-PMU](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)；事件号/名称照文档）：

| 事件 | 文档含义 |
| --- | --- |
| `HVX_LD_L2_OUTSTANDING` (0x103) | load pending 的 stall cycles |
| `HVX_LD_VTCM_OUTSTANDING` (0x105) | VTCM LD 事务 pending 的 stall cycles |
| `HVX_ST_VTCM_OUTSTANDING` (0x10e) | VTCM ST 事务 pending 的 stall cycles |
| `HVX_SCATGATH_IN_FULL` (0x107) | scatter/gather 输入 buffer 满 |
| `HVX_SCATGATH_OUTSTANDING` (0x10f) | scatter/gather 事务 pending 的 stall cycles |
| `HVXLD_L2_MISS` (0x11a) | HVX 的 L2 cacheable load miss |
| `HVXLD_L2_SECONDARY_MISS` (0x11b) | 该 line 之前有 pending load / pending L2Fetch，load 未能返回 |
| `HVXST_L2_MISS` (0x124) | HVX store 的 L2 cacheable miss |
| `HVXLD_L2` (0x118) / `HVXST_L2` (0x123) | L2 cacheable load / store access |

- **A/B 建议（E2）**：不预取 vs L2FETCH；对齐 + `valign` vs VMEMU；L2 中间缓冲 vs VTCM ping-pong；HFD 开/关；不同提前量（0 / 数百 / 更早）；不同 tile 大小（≤8 KB 与更大）。
- 报告：分位数（不只均值）、冷/热、总 cycles、VMEM 次数、L2 miss、stall 类型、异常/重试；PMU 名称的语义由文档给定，计数细节以实际工具为准。

### 8.4 记录模板要点

实验记录至少写：日期、commit、编译器与 flags、SoC/模拟器版本、L2/VTCM 配置、输入形状与对齐、冷热、线程数、重复次数、中位数/最大值、结论是否可复现。v0.1 的 `experiments/` 尚未建立实测记录。

## 9. 待实测 / 待确认

1. 目标 SoC 的 VTCM 实际大小、base、允许的 page size，以及如何读 "configuration table"；`add_translation` 之后 VTCM 页应采用哪个 cacheability 值。
2. L2FETCH：实际收益、最佳提前量、8 KB 建议在本机的边界效应；起始地址未对齐、Width 非 128 倍数时的行为；实际 line/sector 粒度（128 vs 64 B 歧义）。
3. L2FETCH 的 pending 队列行为（V85 stall）与 zero-subfield cancel 的实际开销；和硬件预取（USR.HFD）重叠时是否重复。
4. `VMEMU` vs 两条 aligned load + `valign` 的实际 cycle/带宽比；跨 cache line 次数；128 B 模式下对齐的实际最坏情形。
5. scatter/gather 在真实地址分布下的吞吐/延迟，是否接近文档峰值表；12-packet 依赖距离、burst=4、地址位分散的实际效果。
6. store→load 的 15-packet 建议、DCFETCH 后的 30-cycle 预算是否在目标上成立。
7. `HVX_Vector` 的栈/堆对齐是否如 ABI 所述（8 B）导致踩坑；`memalign` / attribute 修法是否够用。
8. VTCM 的功耗状态（"banks asleep"）与多线程共享时的行为；VTCM 上是否适合 `memw_phys`（文档禁止 >1 thread）。
9. 模拟器是否真的建模 VTCM（本文未找到对应选项）；若无，则 VTCM 相关只能上真机/其它模拟器。
10. 编译器是否会自动生成 VMEMU/L2FETCH；`Q6_l2fetch_AR/AP` 在目标 SDK 的头文件里如何声明，是否需要 inline asm；`-mhvx-length=64B` 时对齐/掩码示例（0x3F）如何对应。
11. 是否有官方"最优" tile / 双缓冲参数：本文没有给，也不存在通用值。

## 10. 来源（访问日期：2026-12-17）

**V85 HVX PRM（80-N2040-72）**

- [V85-HVX-MEM — Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html)：`#alignment`、`#hvx-local-memory-vtcm`、`#scatter-and-gather`、`#scatter`、`#gather`、`#scatter-gather-ordering`、`#invalid-conditions`、`#memory-type`、`#nontemporal`、`#permissions`、`#ordering`、`#atomicity`、`#maximizing-performance-of-the-vector-memory-system`、`#minimize-vmem-access`、`#use-aligned-data`、`#avoid-store-to-load-stalls`、`#l2fetch`、`#access-data-contiguously`、`#use-nontemporal-for-final-data`、`#scalar-processing-of-vector-data`、`#avoid-scatter-gather-stalls`。原文镜像：<https://docs.qualcomm.com/bundle/publicresource/80-N2040-72/topics/memory.md>。
- [V85-HVX-INTRO — Introduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html)：`#vector-length`、`#memory-access`。
- [V85-HVX-VI — Vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html)：`#vector-load-store`、`#load-temp-and-load-current`、`#new-value-store`、`#scatter-and-gather`、`#memory-instruction-slot-combinations`、`#vector-instruction`。
- [V85-HVX-ISA — HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html)：`#load-unaligned`、`#store-unaligned`、`#store-aligned`、`#load-aligned`、`#scatter`、`#gather`、`#scatter-double-resource`、`#gather-double-resource`。
- [V85-HVX-PMU — HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)：事件表。

**V85 scalar PRM（80-N3040-23 收录，80-N2040-71）**

- [V85-PRM-MEM — Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_memory.html)：`#cache-memory`、`#uncached-memory`、`#tightly-coupled-memory`、`#cache-maintenance-operations`、`#cache-line-zero`、`#cache-prefetch-types-supported-by-the-hexagon-processor`、`#software-based-data-cache-prefetching`、`#software-based-l2fetch`、`#hardware-based-data-cache-prefetching`、`#hardware-based-instruction-cache-prefetching`。镜像：<https://docs.qualcomm.com/bundle/publicresource/80-N3040-23/topics/80-n2040-71_v85_prm_src_memory.md>。
- [V85-PRM-ISA — Instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_instruction-set.html)：`#l2-cache-prefetch`、`#data-cache-prefetch`、`#data-cache-maintenance-user-operations`。
- [V85-PRM-INTRO — Introduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-71_v85_prm_src_introduction.html)：`#cache-memory`、`#virtual-memory`。

**LLVM Tools 23.0（80-N3040-23）**

- [LLVM-CC — Use the compilers § HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths)
- [LLVM-ABI — Data types § Memory alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/data-types.html#memory-alignment)
- [LLVM-RSL — Runtime support library § Cache properties](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#cache-properties)
- [LLVM-BUILD — Build procedure § L1 and L2 cache attributes](https://docs.qualcomm.com/doc/80-N3040-23/topic/build-procedure.html#l1-and-l2-cache-attributes)
- [LLVM-LIB — Libraries § HVX-specific library](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html#hvx-specific-library)
- [LLVM-SIM — Use the simulator § Cache trace](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#cache-trace)、[§ TCM modeling](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#tcm-modeling)；[LLVM-CACHEIF — Cache interface](https://docs.qualcomm.com/doc/80-N3040-23/topic/cache-interface.html)
- [LLVM-PROF — Hexagon profiler user interface § Optional HVX Stalls tab](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html#optional-hvx-stalls-tab)
- [HMX-EXAMPLE — HMX FP16 matrix multiplication example § Data setup in VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/llama_fp16_basic_example.html#data-setup-in-vtcm)

**V75 对照（80-N2040-58 / 80-N3040-23）**

- [V75-HVX-MEM — Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-memory.html)：`#scatter-and-gather`、`#l2fetch`、`#avoid-scatter-gather-stalls`。
- [V75-PRM-MEM — Memory § Software-based l2fetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-prm-memory.html#software-based-l2fetch)
- [V75-PRM-ISA — Instruction set § L2 cache prefetch](https://docs.qualcomm.com/doc/80-N3040-23/topic/instruction-set.html#l2-cache-prefetch)

**未逐字核验（仅入口）**

- [HTP VTCM Sharing — Qualcomm Documentation](https://docs.qualcomm.com/nav/home/htp_vtcm_sharing.html?product=924033590759186372&version=2.52.0)：QAIRT/HTP 的 VTCM 共享入口；页面由 JS 渲染，本版未据此写结论。

## 核验记录

- 2026-12-17：依据 V85 HVX PRM（80-N2040-72 AA）、V85/V75 scalar PRM（80-N3040-23）、Hexagon LLVM Tools 23.0 建立 v0.1；未做本地编译或硬件/模拟器实测。
