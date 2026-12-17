# 08 术语表

> 版本：v0.1 ｜ 最后核验：2026-12-17 ｜ 证据：E1，除特别标注外均来自 V85 HVX PRM 的公开文档文字。
> 术语按“写 HVX 时实际会用到”的顺序排列。见 [docs/01-hvx-architecture-and-model.md](01-hvx-architecture-and-model.md) 与 [docs/02-memory-l2fetch-vtcm.md](02-memory-l2fetch-vtcm.md) 的完整解释。

| 术语 | 简明含义 | 出处 / 备注 |
|---|---|---|
| **Hexagon** | Qualcomm 的 DSP/处理器架构名称；HVX 是加在 Hexagon 标量核心旁的 SIMD 协处理器扩展。 | [V85 HVX PRM § SIMD coprocessor](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#simd-coprocessor) |
| **HVX** | Hexagon Vector eXtensions。包含向量寄存器、向量计算单元与专用存储的 SIMD 协处理器。 | 同上 |
| **标量核心（scalar core）** | 执行 Hexagon 标量指令的硬件线程所在核心。HVX 指令由标量硬件线程关联的向量上下文执行。 | [V85 HVX PRM § Vector contexts](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-contexts) |
| **向量上下文（vector context）** | 一个向量寄存器文件 + 向量谓词文件 + 执行 HVX 指令的能力。数量由实现定义；硬件线程通过 `SSR.XA` 选择上下文。 | 同上 |
| **向量长度（vector length）** | 一个 HVX 向量包含的位数/字节数。V85 文档写为 1024-bit / 128 byte；并建议把它当作“任意的 2 的幂常量”，以便移植。 | [V85 HVX PRM § Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#vector-length) |
| **VRF** | Vector Register File，向量寄存器文件；V85 有 32 个向量寄存器（V0–V31），可成对使用。 | [V85 HVX PRM § Vector data registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers) |
| **GRF** | General Register File，标量通用寄存器文件。VMEM 的地址由 R0–R31 等标量寄存器形成。 | [V85 HVX PRM § Memory access](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html#memory-access) |
| **向量寄存器对（vector pair）** | 用 `V5:4` 这样的记法表示两个寄存器组成的“双向量”操作数；V85 支持反向对（reversed pair），会改变参与运算的寄存器搭配。 | [V85 HVX PRM § Vector data registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers)、[§ Reversed vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#reversed-vector-pairs) |
| **向量谓词寄存器（Q 寄存器）** | 4 个谓词寄存器；每个 8-bit 数据量对应 1 位决策位（半字/字操作按元素占相应位数）。用于 compare、mux、predicate store 等。 | [V85 HVX PRM § Vector predicate registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-predicate-registers) |
| **VLIW 指令包（packet）** | 一个 package 可包含最多四条指令，外加 end loop；内部指令必须满足分组规则与资源限制。非法组合行为未定义。 | [V85 HVX PRM § VLIW packing rules](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vliw-packing-rules) |
| **执行资源 / slot** | HVX 的 load、store、shift、permute、multiply 等资源不可超额占用；指令还映射到 Hexagon 的 slot 0–3 并带限制。 | [V85 HVX PRM § Vector instruction resource usage](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction-resource-usage)、[§ Vector instruction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-instruction) |
| **双向量指令（double vector instruction）** | 消耗一对资源（shift+permute，或两个 multiply）的指令；例如 halfword×halfword 乘法。 | [V85 HVX PRM § Double vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#double-vector-instructions) |
| **VMEM** | HVX 向量访存指令，在 VRF 与内存间搬数据；直接连接 L2，不使用 L1 data cache，并与标量访问保持一致。 | [V85 HVX PRM § Maximizing performance of the vector memory system](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#maximizing-performance-of-the-vector-memory-system) |
| **VMEMU** | 支持未对齐地址的向量 load/store；会生成多次 L2 访问并用 permute 网络对齐数据。成本与带宽开销较高。 | [V85 HVX PRM § Vector load/store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#vector-load-store)、[§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data) |
| **VTCM** | Vector Tightly Coupled Memory。HVX 的本地存储，用于 scratch buffer 与 scatter/gather；容量实现定义；需正常地址转换，有专门的限制。 | [V85 HVX PRM § HVX local memory: VTCM](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#hvx-local-memory-vtcm) |
| **L2FETCH** | 将数据提前带入 L2 cache 的指令；官方建议通常用于小于 8 KB 的数据并在使用前至少数百 cycle 发出，太早可能被逐出。 | [V85 HVX PRM § L2FETCH](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#l2fetch) |
| **DCFETCH** | 标量数据缓存预取指令（data cache fetch）。当标量要读由 VMEM store 产生的数据时，文档建议先 DCFETCH 并留至少约 30 cycle。 | [V85 HVX PRM § Scalar processing of vector data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#scalar-processing-of-vector-data) |
| **`:nt`（nontemporal）** | VMEM 指令的可选属性，告诉缓存系统“此后不再需要这份数据”，用于影响替换/分配决策；用于数据的最后一次使用。 | [V85 HVX PRM § Nontemporal](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#nontemporal)、[§ Use nontemporal for final data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-nontemporal-for-final-data) |
| **`.tmp` / `.cur`** | 向量 load 的两种同 packet 使用形式：`.tmp` 不把数据写入 VRF，不消耗向量 ALU 资源；`.cur` 会写回寄存器，消耗向量 ALU 资源。 | [V85 HVX PRM § Load-temp and load-current](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#load-temp-and-load-current) |
| **`.new`** | 向 VMEM store 的源寄存器后缀：存储本 packet 内刚生成的值，不读/写寄存器文件、不占向量 ALU 资源；store 必须在 slot 0。 | [V85 HVX PRM § New-value store](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#new-value-store) |
| **scatter / gather** | 非连续访问：scatter 将连续向量写入非连续位置；gather 从非连续位置读入连续向量（gather 需与 `vmem` store 成对）。访问区域必须在 VTCM 内且跨页限制严格。 | [V85 HVX PRM § Scatter and gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#scatter-and-gather) |
| **early source / interlock stall** | 对乘、shift、permute、未对齐 store 等，源寄存器要提前就绪；上一 packet 产生的 early source 可能产生 interlock 停顿。 | [V85 HVX PRM § Instruction latency](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#instruction-latency) |
| **accumulator stall** | 使用累加器的三向量源指令要求相关值在上一 packet 中产生，否则可能停顿；可用 `HVX_ACC_ORDER` PMU 事件观察。 | [V85 HVX PRM § Avoiding accumulator stalls](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#avoiding-accumulator-stalls) |
| **PMU / HVX Stalls** | 性能监控单元及其事件；Profiler 提供 HVX Stalls 相关视图，用来观察停顿来源（具体可用事件依目标与工具版本）。 | [HVX PMU events](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-pmu-events.html)、[Profiler User Guide](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html) |
| **测试向量的“契约”** | 本库术语：对精确/容差、舍入、饱和、边界和布局的共同约定，用来判断 HVX 版本是否“同样正确”。 | 本库工程约定（E2），见 [prototype-intake.md](../checklists/prototype-intake.md) |

## 维护

遇到新术语时先判断它是官方定义还是本库工作用语；本库工作用语必须在表中标明，不混同官方术语。
