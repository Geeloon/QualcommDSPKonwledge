# 03 从原型到 HVX：编译选项、intrinsics 与端到端工作流

> 版本：v0.1 公开资料基线 ｜ 建立与最后核验：2026-12-17 ｜ 适用：Hexagon LLVM Tools 23.0（80-N3040-23）、V85 HVX PRM；仅在标注处对照 V75。
> 证据：E1 官方文档事实 + E2 本库方法（流程、决策矩阵、DoD）。**本库没有 Hexagon 工具链，未执行本文任何命令或代码；v0.1 没有 E4 数据。** 全部命令、代码均为待验证模板。
> 来源：Qualcomm 官方文档，条目见 [source-index](../sources/source-index.md)；前置：[00 证据与写作约定](00-evidence-and-style.md)、[公开基线目标档案](../target-profiles/PUBLIC-BASELINE.md)、[原型接收清单](../checklists/prototype-intake.md)。

## 先看结论

1. **自动向量化默认关闭**，即使开了 `-O`。要同时满足：优化级别（如 `-O2`）、`-mhvx`、明确的 `-mhvx-length`、`-fvectorize`；再用 remarks 验证。[LLVM-OPT § Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization)
2. **先固定目标三件套**：`-mv<NN>`（处理器版本）、`-mhvx`（启用 HVX，HVX 版本默认跟随处理器版本）、`-mhvx-length=128B`。V85 公开基线的形状是 `-mv85 -mhvx -mhvx-length=128B`；64-byte 模式将被弃用。23.0 的选项清单与版本表有出入，以本机 `--help` 为准（§1.3）。
3. **路线按代价递增**（E2）：库/标量基线 → 编译器自动向量化 → HVX intrinsics → 独立汇编函数。官方反对把 inline asm 写进 C；需要特定指令时优先 intrinsic。[LLVM-PRACTICES § Avoid using inline assembly](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#avoid-using-inline-assembly)
4. **自动向量化是候选，不是承诺**：典型可向量化循环只含 8/16/32 位整数、load/store、非除法算术、位运算与移位，且无控制流；函数调用会阻断。浮点能否自动向量化，官方同一页自相矛盾，必须待确认。
5. **用 remarks + 汇编确认**：`-Rpass=loop-vectorize`、`-Rpass-missed=loop-vectorize`、`-Rpass-analysis=loop-vectorize`；再以 `-S` 查看 `%vector.body` 与 `vmemu`／`vadd` 等，`-fverbose-asm` 增加可读注记。
6. **先正确性后性能**。golden、尾块、极值、对齐情形未通过前不比较性能；没有目标机/模拟器数据就不写“最优”。
7. **什么时候先别写 HVX**（E2）：热路径占比小、没有规则数据并行、数值契约无法接受向量化后的语义、或瓶颈明显在访存/搬运 —— 先测基线、布局与瓶颈。

## 1. 目标参数、HVX 模式与数值相关开关

### 1.1 目标与 HVX 模式

| 选项 | 官方文档（E1） | 用法 / 注意（E2） |
|---|---|---|
| `-mv68` … `-mv85`、`-mv89`、`-mv91`（另有 `-mv71t`） | 选择生成代码的 Hexagon 处理器版本；并非所有 `-mvX` 都在所有发布中支持，缺省值也随发布变化。 | 目标 V85 → `-mv85`。版本表与选项表的出入见 §1.3。 |
| `-mhvx` / `-mhvx=<version>` / `-mno-hvx` | 开启 HVX；HVX 协处理器版本默认等于处理器版本。`-mhvx=` 列出 V68、V69、V73、V75、V79、V81、V85、V89、V91；`-mno-hvx` 关闭。 | 模板用 `-mhvx` 配合 `-mv85`。`-mhvx=` 列表缺 V71／V83，需以 `--help` 实测确认。 |
| `-mhvx-length=64B`／`128B` | 覆盖 `-mhvx` 的默认向量长度；仅与 `-mhvx`／`-mhvx=<version>` 合用。64B = 512 bit、128B = 1024 bit。64-byte 模式即将弃用，会有 `-Wdeprecated-hvx-length` 警告。 | 23.0 中，未指定时所有受支持处理器版本默认 128 字节（V68 及以后）。新代码显式写 128B。文档示例写小写 `128b`。 |
| `-mhvx-ieee-fp` / `-mno-hvx-ieee-fp` | 生成／不生成符合 IEEE-754 的 HVX 浮点代码。 | 未提供 `-mhvx` 时直接报 error。 |
| `-mhvx-qfloat` / `-mno-hvx-qfloat` | 生成 QFloat 指令（不保证 IEEE-754）；`-fvectorize` 时默认开启。 | 未提供 `-mhvx` 时直接报 error。QFloat 精度低于 IEEE。 |
| `-fvectorize` | 开启自动向量化。 | 只影响自动向量化路线；intrinsics 路线不依赖它。 |

[LLVM-TOOLS § Processor version](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version) ｜ [§ HVX vector operand widths](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-vector-operand-widths) ｜ [§ HVX and floating-point code generation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-and-floating-point-code-generation)

同一份源文件不能混用 64-byte 与 128-byte 的 HVX 指令；一个可执行文件可以在链接期混合，前提是分别用对应长度编译成单独的目标文件。HVX 代码应使用 `hexagon_types.h` 里的通用向量类型 `HVX_Vector`、`HVX_VectorPair`、`HVX_VectorPred`，以保证向量数据对齐。

**“double vector”要分三种上下文**，不要混为一个开关：

- V85 HVX PRM 的 [Double vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#double-vector-instructions) 指消耗两个向量计算资源（shift+permute 或两个 multiply）的指令（如 halfword 乘法）；不是 128-byte 模式。
- `V5:4` 这样的双向量操作数、反向寄存器对见 [Vector data registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#vector-data-registers) 与 [Reversed vector pairs](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html#reversed-vector-pairs)。
- [Runtime support library § set_double_vector_mode()](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#set-double-vector-mode) 把向量单元置入 “Double Vector mode”，`clear_double_vector_mode()` 清 `SYSCFG` 的 128-byte vector mode 位；该页写此模式代码须用 `-mhvx=double`／`-mhvx=single` 构建。但这两个拼写**不在** compiler options 的 `-mhvx` 条目里（那里是 `-mhvx=version` 与 `-mhvx-length`），二者与 SYSCFG 模式位的关系也未说明 → **待确认**；首版命令不要直接写 `-mhvx=double`。

### 1.2 会改变数值或调度的优化开关

| 选项 | 文档事实（E1） | 对本库流程的意思（E2） |
|---|---|---|
| `-O0`（默认）/ `-O1` / `-O2` / `-O3` / `-Os` | `-O1` 只启用少量优化，官方不建议用于性能或代码量；`-O2` 面向性能；`-O3` 更激进；`-Os` 面向代码量。 | 对比时固定同一 `-O`；`-O3` 要单独 A/B。 |
| 软件流水 | 默认关闭；用 `-O3` 开启。[LLVM-OPT § Software pipelining](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#software-pipelining) | 依赖稳态循环流水就需 `-O3`；代码会变大，重过正确性门。 |
| `-ffast-math` | 允许激进、有损的浮点优化，并把 `-ffp-contract=fast`。 | 只在数值契约允许误差时用；用后必须重做差分。 |
| `-ffp-contract=off`（默认）/ `on` / `fast` | 是否合成 FMA；默认 `off`。 | 契约要写清是否允许 FMA，因为会改变舍入。 |
| `-fwrapv` | 有符号整数溢出按二进制补码处理。 | 参考实现若依赖溢出回绕，先写进契约。 |
| `-mllvm -enable-hexagon-vmemcpy=true` | 文档称可启用更快的向量 memcpy 例程（原文有断行 `-enable- hexagon-vmemcpy`）。 | 视为实验开关；拼写以 `--help` 为准。 |
| `-mllvm -enable-loopinterchange=true` | 启用 Loop Interchange pass，文档称可让矩阵乘法内核“最有希望”被向量化。 | 仅当 remarks 指向循环顺序时尝试。 |
| `-flto`／`-flto=thin` | 跨文件 LTO；ThinLTO 自 8.2 起。 | 后期杠杆，不是首版步骤；开启后重跑同一套 golden。 |

### 1.3 开工前必须核对的文档出入

- `-mv85`、`-mv89`、`-mv91` 在 23.0 的选项速查里，但 “Processor versions” 表只列到 8.8.x（V79），并声明“并非所有 `-mvX` 都在所有发布中支持”。先 `hexagon-clang --help`／版本说明确认，再写死模板。
- 自动向量化示例用的是 `-mcpu=v65 -mhvx=v65 -mhvx-length=128b`，选项速查里却是 `-mv<NN>` 与 `-mhvx`／`-mhvx=<version>`。模板采用后者；`-mcpu` 的可行性待确认。
- `-mhvx=double`／`-mhvx=single` 只在 runtime support library 出现；compiler options 没有这两个写法。
- `-mhvx=<version>` 的列表缺 V71／V83，而 `-mv71`／`-mv83` 在处理器版本列表里。
- 默认长度：23.0 文档至少有三处措辞不一致——`use-the-compilers` 说未指定 `-mhvx-length` 时所有受支持处理器默认 128 B；`HVX vector operand widths` 说默认模式由 Hexagon 或 HVX 版本决定；`code-optimization` 的自动向量化段说 “the default HVX vector length depends on the specific HVX version”。→ 都支持的结论是：**始终显式写 `-mhvx-length`**。

## 2. HVX 类型、头文件与 intrinsics

### 2.1 头文件与类型

| 头文件 | 官方用途 | 关键符号 |
|---|---|---|
| `hexagon_types.h` | Hexagon 系列库的向量访问（32/64-bit）；也是 HVX 通用向量类型的定义处 | `HVX_Vector`、`HVX_VectorPair`、`HVX_VectorPred`、`Q6Vect32` |
| `hvx_hexagon_protos.h` | HVX 专用库：instruction access、vector access、vector initialization、vector assignment | `Q6_V_vzero()`、`Q6_W_vcombine_VV()`、`Q6_V_lo_W()`、`Q6_V_hi_W()`、`Q6_W_equals_W()` |
| `hexagon_protos.h` | Hexagon 标量指令 intrinsics | 例：`Q6_P_vminh_PP(v1, v2)` |
| `hexagon_standalone.h` | standalone runtime support library：线程与 HVX 引擎管理 | `SIM_ACQUIRE_HVX`、`SIM_RELEASE_HVX`、`set_double_vector_mode()` |

- **Intrinsic 查到再抄**：V85 PRM 的 HVX instruction set 为每条指令给出 Intrinsics 表。例：`Vd.b=vadd(Vu.b,Vv.b)` 对应 `HVX_Vector Q6_Vb_vadd_VbVb(HVX_Vector Vu, HVX_Vector Vv)`。[V85 PRM § HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html) 名字必须按表核对，不能凭记忆拼。
- 23.0 文档实际出现的 HVX 调用：`Q6_V_vzero()`（向量清零）、`Q6_W_vcombine_VV(v1,v2)`（两向量合成 pair）、`Q6_V_lo_W(vp)`／`Q6_V_hi_W(vp)`（取 pair 的低／高向量）、`Q6_W_equals_W(vp2)`（pair 赋值）。[LIBS § HVX-specific library](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html#hvx-specific-library)
- **v79 起类型变大**：`HVX_Vector` 为 160 B（128 B 向量元素 + 32 B 内部状态），`HVX_VectorPair` 为 320 B；新增的 32 B 要按每字节 `0x0A` 初始化。依赖 `sizeof` 或整体拷贝的旧代码要检查。[LIBS § Hexagon intrinsics emulation library](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html#hexagon-intrinsics-emulation-library)
- **缺口**：23.0 文档没有给出完整的 HVX 向量 load/store intrinsic 例子；写 intrinsics 前需在实际头文件／V85 指令表确认名字与签名。
- 无目标机时，intrinsics emulation library（`libnative`）可在 Linux/Windows host 仿真 Hexagon intrinsics，用于单元测试或移植；文档明确说**不用于性能建模**，且只支持直接对应指令的 intrinsic，不支持 assembler-mapped 的指令（如 `x >= 8` 映射为 `x > 7`）。本库没有安装该库。

### 2.2 最小 intrinsics 骨架（本库模板，未编译）

```c
/* E2 骨架；本库未编译。名字均来自 23.0 文档。 */
#include <hexagon_types.h>
#include <hvx_hexagon_protos.h>

void hvx_skeleton(void) {
    HVX_Vector z = Q6_V_vzero();                  /* Vector initialization */
    HVX_VectorPair p = Q6_W_vcombine_VV(z, z);     /* Instruction access */
    HVX_Vector lo = Q6_V_lo_W(p);                  /* Vector access */
    HVX_Vector hi = Q6_V_hi_W(p);
    (void)lo;
    (void)hi;
}
```

这还不是内核：load/store 与 lane 映射还没写。第一次先用 §3／§4 的自动向量化走通闭环；需要特定指令再按 Intrinsics 表补齐。

## 3. 自动向量化：条件、限制与反馈

### 3.1 开启条件

官方列出的步骤：① 开优化（`-O1`、`-O2` 等）；② 开 HVX 代码生成（`-mhvx`、`-mhvx-length`）；③ 开 `-fvectorize`；④（可选）`-mno-hvx-qfloat` 禁用 qfloat。

官方示例（原文）：

    hexagon-clang -O2 -fvectorize -mcpu=v65 -mhvx=v65 -mhvx-length=128b -c file.c

其中 `-mcpu`／`-mhvx=v65` 与选项速查的写法不一致（§1.3）。本库 V85 模板用：

    hexagon-clang -O2 -fvectorize -mv85 -mhvx -mhvx-length=128B -c file.c

### 3.2 可向量化的条件与限制

- 可向量化类型：对应 HVX 数据类型的 8/16/32 位有符号与无符号整数。可向量化运算：load、store、算术（除法除外）、位运算、移位。理想候选：循环体只含可向量化运算、**无控制流**。[LLVM-OPT § Programming considerations](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#programming-considerations)
- 循环里有函数调用时会失败：官方 Example 2 用 `-Rpass-analysis` 得到 `loop not vectorized: call instruction cannot be vectorized`。
- 编译器会为正确性生成运行时别名检查、必要时用未对齐访问，并用标量尾循环收尾；这会拉低性能或增大代码。可缓解：对齐数据并用 `__attribute__((align_value(128)))` 告诉编译器指针 128 B 对齐（官方示例写法；Attributes 章没有收录该属性 → 待确认）；`restrict`（C）／`__restrict`（C++）消除别名检查；`__builtin_assume(...)` 给不变量；`#pragma clang loop interleave(disable)`、`#pragma clang loop unroll(disable)` 等循环提示；以及 `-mllvm -enable-hexagon-vmemcpy=true`、`-mllvm -enable-loopinterchange=true`、`-ffast-math`（§1.2）。
- **浮点：文档自相矛盾，不能当定论**。同页先说 “auto-vectorization supports vectorization of floating-point scalars to their HVX equivalents”，又在 Programming considerations 写 “Floating-point types cannot be vectorized”；同页还给了 `-ffast-math` “to vectorize floating point kernels”、qfloat 默认随 `-fvectorize` 开启。可解释为“浮点向量化需要额外条件（如 qfloat／fast-math）”，但文档没有给出完整、可核对的条件 → 列为**待确认**。浮点原型必须做编译实验（remarks + 数值差分）后才下结论。
- V79 专有：`-mhvx-qfloat` 可生成 IEEE-754 合规代码。用 `-mllvm -enable-xqf-gen=true` 选模式：`-mllvm -hexagon-qfloat-mode=strict-ieee`／`ieee`／`lossy`／`legacy`；启用时默认 lossy，不启用时默认 legacy；`-mhvx-ieee-fp -mllvm -enable-xqf-gen=true` 等价于 `ieee` 模式。**这段只写在 v79 的 “Floating point and v79” 小节，不能自动套到 V85。** 文档还提醒这些模式的浮点代码在 `-O0` 下不保证准确。[LLVM-TOOLS § HVX and floating-point code generation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#hvx-and-floating-point-code-generation)

### 3.3 用 remarks 读“为什么”

| 选项 | 作用（E1） |
|---|---|
| `-Rpass=loop-vectorize` | 循环被向量化时打印 remark |
| `-Rpass-missed=loop-vectorize` | 循环未向量化时打印 remark |
| `-Rpass-analysis=loop-vectorize` | 打印未向量化的原因 |

官方命中示例：

    test.c:2:3: remark: vectorized loop (vectorization width: 32, interleaved count: 2) [-Rpass=loop-vectorize]

**width** 是合并成一条向量运算的标量操作数；128-byte 模式下，4 字节整数宽 32 正好一个向量寄存器；**interleave count** 类似展开、对连续迭代交错。二者不是“越快越好”的保证。官方 Example 2 的 missed／analysis 输出指出：`loop not vectorized: call instruction cannot be vectorized`、`instruction cannot be vectorized`。先看原因，再决定改写循环还是转 intrinsics。

### 3.4 常用代码实践（官方 Coding practices）

以下各条是官方给出的“更可能生成优化代码”的写法（E1）：

- **循环计数器用 `int`**：非 `int` 类型会因 C 规则要求补零／符号扩展，效率更低。
- **指针参数能加 `restrict` 就加**（C++ 用 `__restrict`）：表示该指针独占其指向的内存，允许更激进的访存优化。条件是**所有调用**都满足；标错会生成错误代码。局部指针不便加时，可抽成 `always_inline` 的小函数来加。
- **不要按值传／返回结构体**：会产生运行时拷贝，建议传指针（C++ 可用引用）。
- **最内层循环避免控制流**：软件流水只作用于循环体无控制流的循环；向量化也会受益。无法避免时尽量简单、副作用只有内存写，让编译器尝试谓词化；写 intrinsics 时优先用带谓词的 intrinsic。
- **不要手写循环展开**：先交给编译器（`-funroll-loops`、循环 pragma）。
- **不要用 inline assembly**：难写对（漏 input／output／clobber 很常见）、不可跨代移植；需要特定指令时用 intrinsic，intrinsics 不够就写独立汇编函数由 C 调用。

[LLVM-PRACTICES § Use int types for loop counters](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#use-int-types-for-loop-counters) ｜ [§ Mark function arguments as restrict](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#mark-function-arguments-as-restrict-if-possible) ｜ [§ Do not pass or return structures by value](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#do-not-pass-or-return-structures-by-value) ｜ [§ Avoid control flow in inner-most loops](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#avoid-control-flow-in-inner-most-loops) ｜ [§ Avoid manual loop unrolling](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#avoid-manual-loop-unrolling) ｜ [§ Avoid using inline assembly](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html#avoid-using-inline-assembly)

若要评估内联汇编的边界：文档列出的约束包括 `v`（`v0`–`v31` 向量寄存器）、`q`（`q0`–`q3` 谓词寄存器）等，并说明漏写 operand/clobber 常见地导致错误代码；23.0 仍建议用独立汇编文件替代。见 [LLVM-ASM § Operand constraints](https://docs.qualcomm.com/doc/80-N3040-23/topic/inline-assembly-language.html#operand-constraints)。

## 4. 读汇编与确认向量化

按这个顺序，每一步都留日志：

1. 只看 remarks：命中／未命中／原因（§3.3）。没有命中就先别猜。
2. 用 `-S` 产出汇编（可加 `-o kernel.s`），`-fverbose-asm` 加注释；`-save-temps` 留中间文件；`-###` 看实际驱动命令；`-ftime-report` 看编译期时间分布。[LLVM-TOOLS § Compilation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#compilation) ｜ [§ Debugging](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#debugging)
3. 读 `-S` 输出：找 `%vector.body` 标签和 HVX 指令。官方自动向量化示例的向量循环里出现 `vmemu` 加载、`vadd`、`vmemu` 存回及 `:endloop0` 等包结构。若 remarks 说已向量化但汇编里看不到相应 HVX 指令，要回查编译参数（E2 提醒）。
4. 检查尾块：自动向量化会生成标量 epilogue 处理剩余迭代；对照源码边界 n=0/1/非倍数，确认没有越界。
5. 核对条件编译：`__HVX__`（HVX 启用为 1）、`__HVX_<ARCH>__`（如 V68 → `__HVX_68__`）、`__HVX_LENGTH__`（64 或 128）可做编译期守卫；用 `__HVX_LENGTH__ == 128` 提醒自己当前模式。[LLVM-LANG § Predefined symbols for HVX coprocessor versions](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html#predefined-symbols-for-hvx-coprocessor-versions)
6. 再往下的“是否真的跑了 HVX”证据用模拟器：`--packet_analyze` + Profiler 的 HVX Stalls 标签（只有 ELF 含 HVX 指令时才出现）；`--coproctrace` 与 `--pmu_statsfile` 都要求 `--timing`（见 §6 步 8）。[PROFILER § Optional HVX Stalls tab](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html#optional-hvx-stalls-tab)

## 5. 实现路线决策矩阵

（E2 本库方法；“依据”列为 E1。）

| 情形 | 先试 | 下一档 | 不要做／前提 | 依据 |
|---|---|---|---|---|
| 已有库/算子满足契约 | 作为基线 | — | 未测就假设手写更快 | E2 |
| 规则循环：8/16/32 位整数，load/store、非除法算术、位运算、移位，无控制流 | `-fvectorize` + remarks | 消除控制流／对齐／restrict／循环提示 | 以为 `-O2` 就自动向量化 | LLVM-OPT § Automatic vectorization |
| 浮点 kernel | 先做数值契约；查 §3.2 的矛盾并做实验 | 契约允许误差时试 `-ffast-math`／qfloat；否则 intrinsics | 把 qfloat 当 IEEE；把“不能向量化”当定论 | 同页矛盾 |
| 需要谓词／饱和／宽乘／查表／特定指令 | intrinsics | 独立汇编函数 | 在 C 里写 inline asm | 官方建议 |
| 自动向量化未命中原因是函数调用 | 内联／改写循环 | intrinsics | 把 `-O3` 当解药 | Example 2 |
| 输入／输出未对齐、跨步访问 | 改布局、padding、tiling | 再考虑 VMEMU 等代价 | 把未对齐指针当对齐 VMEM | [V85 PRM § Alignment](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#alignment)、[§ Use aligned data](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#use-aligned-data) |
| 随机访存／查表为主 | 先做 VTCM／scatter-gather 的数据路径设计 | intrinsics | gather 直接读 DDR/L2 | [V85 PRM § Gather](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#gather) |
| 编译器无法表达或调度不理想，intrinsics 也不够 | 独立汇编函数，由 C 调用 | — | 内联汇编 | 官方建议 |
| 算子在端到端占比低，或已明显 memory-bound | 停，先量瓶颈、换优化目标 | — | 继续写 HVX | E2 |

**阶梯的退出条件**：每一档先写下“可证伪的信号”（如 remarks 命中且汇编含预期向量指令、golden 全过）再决定是否升级；失败方案也记录。不要把“换路线”变成没有证据的试错。

## 6. 端到端流程（本库方法，E2）

### 6.1 拿到新原型：一页 intake 表

逐项展开版见 [prototype-intake](../checklists/prototype-intake.md)。一页版：

| # | 必须回答 | 记成什么 | 不满足时 |
|---|---|---|---|
| 1 | 要优化的单个热路径是什么？占端到端多少？ | 文件:函数 + 时间占比 + 测量方法 | 占比小或未知 → 先测，不写 HVX |
| 2 | 数值契约：dtype/shape/轴序/stride；整数溢出与饱和；FP 容差、舍入、NaN/Inf、是否允许 FMA | 可执行的断言 + 契约段落 | 说不清 → 停 |
| 3 | 边界：0/1、非向量倍数、最大长度、padding、tail | golden 用例名 | 未覆盖 → 停 |
| 4 | 数据路径：输入输出字节数、对齐、stride、复用距离；谁能改布局 | 访存草图（每 buffer 一行） | 不能改布局 → 预估 VMEMU |
| 5 | 目标：HVX 代际、`-mv/-mhvx/-mhvx-length`、SDK/LLVM 版本、可用模拟器/Profiler | 目标档案链接 | 未定 → 先补齐 |
| 6 | 基线：标量参考可运行；计时边界与方法已定 | 基线数字 + 命令 | 无基线 → 停 |
| 7 | 验收：正确性标准 + 性能目标 + 需要的证据 | DoD 勾选 | 不明确 → 停 |

### 6.2 十步流程

| 步 | 做什么 | 产物／通过门 |
|---|---|---|
| 0 | Intake（§6.1） | 填表；任一关键项 unknown → 停 |
| 1 | 数值契约 + golden vectors | 可执行断言；比较规则先写死 |
| 2 | 标量 C++ 参考 | 无外部依赖；参考构建不加 `-fvectorize`；golden 全过 |
| 3 | 基线与瓶颈粗分 | 同边界基线时间；一个可证伪的瓶颈假设 |
| 4 | 选路线（§5） | 路线 + 升级信号 |
| 5 | 数据布局 / 分块 / 内存计划 | 一页 buffer 表与访存计划 |
| 6 | 首个 HVX 内核 | remarks／汇编证明向量化；golden 过 |
| 7 | 差分验证 | 全 golden + 尾块 + 对齐偏移通过 |
| 8 | 测量 | 按 benchmark-protocol；正确性已过 |
| 9 | 迭代 | 一次一个变量；回到步 7 再测 |
| 10 | 记录 | 实验记录 + pattern/issue 卡 + 目标档案 |

**步 1（契约与 golden）**：把 Python/C++ 原型的隐式语义写成可执行断言：dtype、广播、整数提升、rounding、饱和、NaN/Inf/denormal、是否允许 FMA。固定随机种子，生成随机 + 手工边界（0、1、width±1、极值、饱和点、非对齐 offset）的 golden 输入/输出；比较方式先写死：整数逐位一致，浮点用绝对/相对/ULP 阈值 + 统计判定（最大误差、失配比例），写清 NaN 的相等规则。golden 是后续所有路线的共同裁判。

**步 3（基线／粗分）**：用同一计时边界取标量基线；看端到端占比（Amdahl 上界，E2）。粗分瓶颈：元素/字节数、每元素运算数、working set；先写一个“compute-bound 还是 memory-bound”的假设和判据；用 `hexagon-sim` 的 Insns/Tcycles/Pcycles 输出做初筛（[SIM § Get started](https://docs.qualcomm.com/doc/80-N3040-23/topic/get-started.html#execute-program)）。`--timing` 打开微架构建模；`--pmu_statsfile` 要求与 `--timing` 同用，`--packet_analyze` 产出 packet 统计供 Profiler 读。模拟器是模型，不能替代目标机 E4。

**步 5（布局／分块／内存计划）**：写一页内存计划：每个 buffer 的字节数、基地址对齐（至少 128 B 或按目标）、padding 后长度、stride、读写次数、是否被标量访问；能否把长度补到向量宽度（128B 模式下 int32×32、int16×64、int8×128）并单独处理尾块。对照 V85 规则：对齐的 VMEM 会忽略地址低位；未对齐要走 VMEMU，代价是多次 L2 访问 + permute 对齐；所以先争取对齐与连续，并逐条核对 [V85 PRM § Maximizing performance of the vector memory system](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html#maximizing-performance-of-the-vector-memory-system) 里的条件建议（Minimize VMEM access、Use aligned data、Avoid store to load stalls、Scalar processing of vector data、L2FETCH、:nt）。具体机制见内存文档，不在此重复。

**步 6（首个 HVX 内核）**：先用一个与原型无关的 vadd smoke test 走通 `编译 → remarks → -S → 模拟器`；再写真实首版：单循环、无函数调用、`int` 循环计数、`restrict`、已知对齐、小的元素类型。先走自动向量化；不行再按 §5 换 intrinsics。首版模板（E2，未编译）：

```c
/* E2 首版模板；本库未编译。假定 a/b 无重叠，n >= 0；对齐由调用方保证。 */
#include <stdint.h>

void vadd_s32_ref(int32_t *a, const int32_t *b, int n) {  /* 参考构建不加 -fvectorize */
    for (int i = 0; i < n; ++i) a[i] += b[i];
}

void vadd_s32_hvx(int32_t *restrict a, const int32_t *restrict b, int n) {
    for (int i = 0; i < n; ++i) a[i] += b[i];
}
```

在 V85 模板下编译后，`-Rpass` 应（待验证）报出向量化；`-S` 中应能看到 32 个 int32 的向量循环。官方等价算例见 LLVM-OPT 的 Example 1。

**步 7（差分验证）**：每条候选对同一 golden 集求差：整数逐位一致；浮点按契约的误差指标。至少覆盖 n=0、1、width−1、width、width+1、最大长度；地址 offset=0…127 的对齐情形；极值与饱和边界。差分失败先停性能比较，把失败输入最小化并记入 issue 卡。参考（不开 `-fvectorize`）与候选（开）同环境双跑。

**步 8（测量）**：按 [benchmark-protocol](../checklists/benchmark-protocol.md)：固定版本/flags/输入/边界；先 warm-up 再重复；冷/热缓存分开；报告 n、中位数、分散程度；多轮 A/B。模拟器证据：`hexagon-sim` 的 Insns/Tcycles/Pcycles；`--timing` 的微架构建模；`--packet_analyze` 生成 packet 统计供 Profiler 读；Profiler 的 HVX Stalls 标签只在 ELF 含 HVX 指令时出现；`--coproctrace` 要求 `--timing` 且可能很大；`--pmu_statsfile` 要求 `--timing`。[SIM § Statistics](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#statistics) ｜ [§ Trace](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#trace) ｜ [§ Processor modeling](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#processor-modeling) 记得做 `-O2` vs `-O3`（软件流水）的 A/B，一次只改一个主要变量；全部数字要带模拟器/设备条件，不能越级。

**步 9（迭代）**：按证据改：remarks 未命中 → 看原因（call、别名、对齐、控制流）；指令不是预期 → 查 intrinsics 或代码形状；VMEM 太多 → 查布局与复用；停顿 → 查资源/延迟。每次只改一个变量，回到步 7；失败变体也记录。

**步 10（记录）**：填 [实验记录模板](../templates/experiment-record.md)；可复用组合写 [pattern 卡](../templates/pattern-card.md)，坑写 [issue 卡](../templates/issue-card.md)，更新目标档案与 source index；注明证据等级与适用范围。

## 7. 首版编译命令：官方依据与占位

```text
# ==== 占位模板：本库未安装 Hexagon 工具链，以下命令均未执行 ====
# 0) 先看本机编译器真实支持（版本与选项都以此为准）
hexagon-clang --version
hexagon-clang --help

# 1) V85 公开基线：自动向量化 + remarks + 汇编
hexagon-clang -O2 -fvectorize -mv85 -mhvx -mhvx-length=128B \
  -Rpass=loop-vectorize -Rpass-missed=loop-vectorize \
  -Rpass-analysis=loop-vectorize -S kernel.c -o kernel.s

# 2) 产出对象文件
hexagon-clang -O2 -fvectorize -mv85 -mhvx -mhvx-length=128B -c kernel.c -o kernel.o

# 3) 首版可执行文件 + 模拟器（--timing 打开微架构建模）
hexagon-clang -O2 -fvectorize -mv85 -mhvx -mhvx-length=128B kernel.c -o kernel
hexagon-sim --timing kernel
```

| 片段 | 官方依据 |
|---|---|
| `hexagon-clang` / `hexagon-clang++` | [LLVM-TOOLS § Start the compilers](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#start-the-compilers) |
| `-O2` | [§ Optimization](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#optimization)：面向性能的优化 |
| `-fvectorize` | [§ Specific optimizations](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#specific-optimizations)；[LLVM-OPT § Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization) |
| `-mv85` | [§ Processor version](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#processor-version) 的 `-mv` 列表 |
| `-mhvx` | 同节：启用 HVX；HVX 版本默认等于处理器版本 |
| `-mhvx-length=128B` | 同节：覆盖默认向量长度；仅与 `-mhvx` 合用 |
| `-Rpass…` | [LLVM-OPT § Automatic vectorization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html#automatic-vectorization) |
| `-S` | [§ Compilation](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html#compilation)；输入输出文件表 |
| `--timing` | [SIM § Processor modeling](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html#processor-modeling) |
| `hexagon-sim` | [LLVM-TOOLS § Get started](https://docs.qualcomm.com/doc/80-N3040-23/topic/get-started.html#execute-program) |

**占位说明**：本机若无 `hexagon-clang`，`--version` 就会失败，不能把它记成“已验证”。`-mv85` 是否被当前发行版支持要按 §1.3 确认。要试 `-O3`（软件流水）或 `-ffast-math` 时单独 A/B 并重过 golden。`-mhvx=double`、`-mcpu=v65` 等只在文档特定段落出现的写法不进首版模板。

运行期还有一件事：当硬件线程数多于 HVX 单元数时，standalone runtime 要求线程先 `SIM_ACQUIRE_HVX`，结束时 `SIM_RELEASE_HVX`；其头文件是 `hexagon_standalone.h`。[RUNTIME § SIM_ACQUIRE_HVX](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html#sim-acquire-hvx) 这是 standalone 环境的说明；你的目标 runtime 是否自动处理，需查目标文档。

## 8. 反模式

1. **以为 `-O2` 就自动向量化**：官方说默认关闭；要 `-fvectorize` 且看 remarks。
2. **只加 `-mhvx-length` 不加 `-mhvx`**，或以为默认长度等于目标代际的某个固定值：文档说该选项仅与 `-mhvx` 合用，且 23.0 缺省是 128 B；显式写清。
3. **在同一源文件混 64B／128B**；或从 runtime 文档抄 `-mhvx=double` 当编译器选项用。
4. **把 qfloat 当 IEEE-754**；或用了 `-ffast-math` 后不重做数值差分。
5. **把浮点自动向量化的“是/否”当定论**：官方同页矛盾，先用小实验确认。
6. **先写 intrinsics，后补标量参考与 golden**：出错时无法定位是哪一步错。
7. **手写循环展开或 inline asm**：官方建议交给编译器／用 intrinsic；必要时写独立汇编函数。
8. **不看 remarks、不看 `-S` 就断言“编译器没优化好”或“已向量化”**。
9. **只报一次最好成绩**，或比较时换了 flags／输入／计时边界；按 [benchmark-protocol](../checklists/benchmark-protocol.md) 做。
10. **只测主循环不测尾块／非对齐 offset**：失败往往在这里；先让 golden 覆盖。
11. **把文档示例原样贴上就说“已验证”**：官方示例未在本库编译；任何复制都要注明状态。

## 9. 完成定义（DoD）

一项不能勾满就不算完成；逐项审查用 [kernel-review](../checklists/kernel-review.md)。

- [ ] intake 表、目标档案齐全；代际、SDK/LLVM 版本、`-mv/-mhvx/-mhvx-length`、`-O` 固定并记录。
- [ ] 数值契约 + golden（含尾块、极值、对齐 offset）通过；FP 的容差／NaN 规则写清。
- [ ] 标量参考、基线、候选同计时边界可比；实验记录含环境、n、原始数据、分散程度。
- [ ] 有向量化证据：remarks 与 `-S` 汇编（或 Profiler HVX Stalls／PMU）；未命中时有原因，不靠猜。
- [ ] 按内存计划核对过对齐、VMEMU、尾块与（若适用）VTCM/L2FETCH/:nt 的条件；无越界。
- [ ] 可复现：版本、命令、flags、提交号、输入与随机种子、日志齐全。
- [ ] 已沉淀：experiment 记录 + pattern／issue 卡，来源与证据等级没有夸大。
- [ ] “待验证”项已列出，有下一步和负责人。

## 10. 待验证与证据缺口

- **无本地工具链**：本文全部命令、选项组合、代码片段未编译未运行（E1 引用 + E2 推导）；没有任何性能数字。
- **浮点自动向量化矛盾**（§3.2）：同一页给出 “supports … floating-point scalars” 与 “Floating-point types cannot be vectorized” 两种说法，仅在加 `-ffast-math`／qfloat 的段落有线索；需目标工具链实验定论。
- **版本表／选项表／示例不一致**（§1.3）：`-mv85` 是否在本发行版支持；`-mcpu=v65` 写法；`-mhvx=` 缺 V71/V83；默认长度是否随版本变化；`-mhvx=double`／`-mhvx=single` 只在 runtime 文档出现，与 `-mhvx-length`、SYSCFG 模式位的关系不明。
- **load/store intrinsic 示例缺失**：23.0 文档未给完整 HVX 向量 load/store intrinsic 例子；需在 `hvx_hexagon_protos.h` 实际内容中确认。
- **`align_value`** 属性只在 code-optimization 示例出现，Attributes 章未收录；需确认可用性。
- **小拼写／形式**：`-mhvx-length` 大小写（示例 `128b`、表 `128B`）；`-mllvm -enable-hexagon-vmemcpy` 原文断行；以 `--help` 为准。
- **V79 的 qfloat 模式**只写在 v79 段：V85 是否有同等模式未说明；`-O0` 下不保证准确。
- **v79 的 160 B `HVX_Vector`**：需用实际头文件的 `sizeof` 与初始化规则确认。
- **HVX engine 获取**：`SIM_ACQUIRE_HVX` 是 standalone runtime 的条件性要求；目标 runtime 是否自动处理未知。
- **模拟器数据不等于真机 E4**：`--timing` 只是建模；需目标机复现才能写实测。

## 11. 来源与相关

- [Hexagon LLVM Tools 23.0 文档集](https://docs.qualcomm.com/doc/80-N3040-23/)；[Use the compilers](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-compilers.html)；[Code optimization](https://docs.qualcomm.com/doc/80-N3040-23/topic/code-optimization.html)；[Coding practices](https://docs.qualcomm.com/doc/80-N3040-23/topic/coding-practices.html)；[Libraries](https://docs.qualcomm.com/doc/80-N3040-23/topic/libraries.html)；[Language extensions](https://docs.qualcomm.com/doc/80-N3040-23/topic/language-extensions.html)；[Inline assembly language](https://docs.qualcomm.com/doc/80-N3040-23/topic/inline-assembly-language.html)；[Attributes](https://docs.qualcomm.com/doc/80-N3040-23/topic/attributes.html)；[Runtime support library](https://docs.qualcomm.com/doc/80-N3040-23/topic/runtime-support-library.html)；[Use the simulator](https://docs.qualcomm.com/doc/80-N3040-23/topic/use-the-simulator.html)；[Hexagon profiler user interface](https://docs.qualcomm.com/doc/80-N3040-23/topic/hexagon-profiler-user-interface.html)。
- [V85 HVX PRM § Introduction](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_introduction.html)；[§ Registers](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_registers.html)；[§ Memory](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_memory.html)；[§ Vector instructions](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html)；[§ HVX floating point](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-floating-point.html)；[§ HVX instruction set](https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-instruction-set.html)。
- 对照：[V75 HVX PRM § Vector length](https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-prm-introduction.html#vector-length)（同样写 1024-bit／128 byte）。
- 相关：[01 HVX 架构与执行模型](01-hvx-architecture-and-model.md)、[04 调试手册](04-debugging.md)、[05 指令组合与优化配方](05-instruction-patterns.md)、[06 已知问题库](06-known-issues.md)、[07 决策指南](07-decision-guides.md)、[08 术语表](08-glossary.md)、[source-index](../sources/source-index.md)。

## 核验记录

- 2026-12-17：依据 Hexagon LLVM Tools 23.0（80-N3040-23）与 V85 HVX PRM 建立 v0.1；对照 V75 的向量长度说明。未安装工具链，未编译未运行。