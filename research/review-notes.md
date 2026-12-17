# v0.1 独立质量审查记录（task-7）

> 审查者：quality-reviewer ｜ 日期：2026-12-17 ｜ 对象：QualcommDSP HVX 知识库 v0.1
> **处理状态**：根代理已于 2026-12-17 修复 MAJOR-1/2 与 MINOR-1～4（见 VALIDATION §3.1）。本记录保留审查时的行号与原文，供追溯。
> 范围：README.md、VALIDATION.md、docs/00（约定）、docs/01–06（重点）、docs/07–08、sources/source-index.md、sources/citation-audit.md、checklists/、templates/、target-profiles/PUBLIC-BASELINE.md。
> 方法：不重复已有的链接/锚点/issue 元数据机械检查；对高风险事实，用 2026-12-17 抓取的 80-N3040-23 官方 Markdown 镜像（V85/V75/V79/V81/V83 HVX PRM、V85/V75 标量 PRM、LLVM Tools 23.0 相关页）逐条对照，并做跨文档一致性检索。未编译、未运行模拟器/硬件。
> 只读审查：除本文件外未修改任何文件。

## 0. 结论

- **BLOCKER：0 条。**
- **MAJOR：2 条**（V85 修订记录被当成 V75→V85 差异；gather 资源口径在 02 与 01/05 冲突）。
- **MINOR：4 条**（计数、路线术语、vmpy 资源措辞、默认长度引文数）。
- 总体：抽查的核心事实与官方原文一致——L2FETCH 两种位域/队列/零子字段取消、VTCM 与 scatter/gather 限制、V85 PMU 名称与编号、主要 intrinsic 名称、编译 flags、V85/V75 资源/槽位/latency 三张表、V79/V81/V83 修订记录、ABI 与对齐规则等。未发现照做必然出错的硬伤，也未发现把未验证内容写成 E4 的情况；主要问题在少数跨文档口径和版本差异概括。

## 1. MAJOR

### MAJOR-1 「V85 新增指令」被当成 V75→V85 的差异；多项其实 V75 已有

- **位置**：`docs/01-hvx-architecture-and-model.md:247`（§5 V85 行）、`docs/05-instruction-patterns.md:407`（§5）。
- **问题**：docs/05 §5 以 “**V85 vs V75**” 开头，随后把 “V85 修订 AA（2026-09）声明的增量指令” 整个列成差异；docs/01 §5 在 “V75 → V85：官方文档可核对的差异” 下也把 V85 修订记录逐项列为新增。但 V85 的 “HVX Revision history” 是相对上一版（V83）的记录，不能据它推断 “V75 没有”。至少下列名称在 V75 HVX instruction set 中已经存在：`vnavg`（signed b/h/w）、`vmpa`/`vmps` 的 Rtt 形式（如 `Vx.h=vmpa(Vx.h,Vu.uh,Rtt.uh)`）、`vmpye`/`vmpyo`（含 32×16 形式）。
- **证据**：V85 rev AA 的 “average” 新增明确只列 `Vd.h=vnavg(Vu.uh,Vv.uh)`、`Vd.w=vnavg(Vu.uw,Vv.uw)`（无符号形式）；而 V75 指令集已有 `Vd.b=vnavg(Vu.b,Vv.b)`、`Vd.h=vnavg(Vu.h,Vv.h)` 等、`Vx.h=vmpa(Vx.h,Vu.uh,Rtt.uh)`、`Vd.w=vmpye(Vu.w,Vv.uh)`、`Vd.w=vmpyo(...)`。V75：https://docs.qualcomm.com/doc/80-N3040-23/topic/v75-hvx-instruction-set.html ；V85 rev：https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_hvx-revision.html 。（docs/05 §6.4 已正确写 `v6mpy`、`vlut4` 在 V75 已有，说明可以逐项比对。）
- **建议**：把 §5 这句改为 “V85 Rev AA 相对上一版 V83 的修订记录（不等于 V75→V85 差异）”，并逐项对照 V75 指令集；不要把 “V85 修订记录提到” 等同于 “V75 没有”。docs/01 §5 的 V85 行也要加同样限定。

### MAJOR-2 gather 的资源口径在 02 与 01/05 互相矛盾，02 少算了一个 ALU 资源

- **位置**：`docs/02-memory-l2fetch-vtcm.md:153`（§4.2 “gather 同时占 HVX 的 load + store 资源”）；对照 `docs/01-hvx-architecture-and-model.md:111-112`（§3.2 表）、`docs/05-instruction-patterns.md:42-43`（§1.1 表）和 `docs/05-instruction-patterns.md:282`（PAT-09）。
- **问题**：01 与 05 的资源表都写 `Gather (single vector indexing) = Load and one of shift, permute, or multiply`；02 则引用 Memory § Gather 的 “HVX load + store resources”。两处一个来自资源表、一个来自 Memory 散文，KB 没有标出冲突。按 02 可能以为 gather 只占 load+store（漏掉一个 ALU 资源）；按资源表，gather 单指令 = load + shift/permute/multiply 之一，配对的 `.new` VMEM store 另占 store（`.new` 只占 load/store）。所以一个 gather+`.new` 的 packet 实际占 load、store 和 shift/permute/multiply 之一。
- **证据**：V85 HVX PRM § HVX execution resource usage：“Gather (single vector indexing) | Load and one of shift, permute, or multiply”“Aligned memory (.tmp/.new) | Load or store only”；§ HVX local memory: VTCM → Gather：“Gather operations use slot 0 + slot 1 on the scalar side, and HVX load + store resources.” https://docs.qualcomm.com/doc/80-N3040-23/topic/80-n2040-72_v85_hvx_prm_src_vector-instructions.html#v85-tbl-hvx-execution-resource-usage
- **建议**：02 改成 “gather 本体 = load + shift/permute/multiply 之一；与之配对的 `.new` store 另占 store（Memory 的 ‘load + store’ 是就整对操作而言）”，并把该原句列入 §7.3 文档歧义。

## 2. MINOR

### MINOR-1 source-index 写 69 个官方主题页，citation-audit 实为 71

- **位置**：`sources/source-index.md:4`；对照 `sources/citation-audit.md:12` 与 §2 实际 71 行；README:56、VALIDATION:12 也写 71。
- **证据**：逐行数 citation-audit §2 为 71 条（与概览表 71 一致，生成器用 `official.size`）。
- **建议**：`69 → 71`。另外 “逐页引用清单” 实际只有被引文档计数、没有逐文件明细，建议改称 “被引页计数”。

### MINOR-2 prototype-intake 把最后一档写成 “内联汇编”

- **位置**：`checklists/prototype-intake.md:44`。
- **问题**：`已有高性能库/算子 → 编译器自动向量化 → intrinsics → 内联汇编`，与 docs/03 §0/§5、docs/07 §2、README 路线 4 的 “独立汇编函数” 不一致，也与官方 “避免 inline asm” 的建议相反（该行自己链接到 03）。
- **建议**：改为 “独立汇编函数（由 C/C++ 调用）”。

### MINOR-3 “halfword vmpy 资源措辞歧义” 说得过宽，各节注记其实已可区分

- **位置**：`docs/05-instruction-patterns.md:305`（PAT-10）、`:418`（§6 第 5 条）。
- **问题/证据**：ISET 的 “Multiply vector by vector”（单结果 `Vd.h=vmpy(Vu.h,Vv.h)`，含 `:<<1:rnd:sat`）注记为 “uses a HVX multiply resource”；“Multiply double resource vector by vector”（`Vdd.w=vmpy(Vu.h,Vv.h)`）注记为 “uses both HVX multiply resources”。所以 “每节注记都写 a HVX multiply resource” 不成立；真正的歧义只在总述 “Halfword by halfword multiplies are double vector instructions” 与 “Double vector & halfword multiplies” 汇总行。
- **建议**：写明 “单向量结果的 halfword vmpy 用 1 个 multiply；目的为 Vdd 的 widening halfword vmpy 用 two multiply”，只把总述句列为措辞不严。

### MINOR-4 “默认向量长度的两处说法”其实是三处

- **位置**：`docs/01-hvx-architecture-and-model.md:198`、`:316`；`docs/03-prototype-to-hvx-workflow.md:59`。
- **问题**：除 Processor version 段的 “默认 128 B” 与 Automatic vectorization 的 “depends on the specific HVX version” 外，23.0 文档的 “HVX vector operand widths” 还写 “a default mode is set based on either the Hexagon processor version or the Hexagon HVX coprocessor version.”
- **建议**：补第三处引文（结论不变：始终显式 `-mhvx-length`）。

## 3. 已抽查、未发现问题的项（摘要）

| 主题 | 抽查内容与结论 |
|---|---|
| L2FETCH | `l2fetch(Rs,Rt)` / `l2fetch(Rs,Rtt)` 位域（Height/Width/Stride/Direction）与原文一致；队列 3 深、第 4 个 stall、零子字段取消全部 pending、`USR.PFA`、可 drop、SYSTEM slot 0 与分组限制、<8 KB/数百 cycle、`Q6_l2fetch_AR/AP` 均对上；V75 的 “stalls the hardware thread” vs “drops the oldest request and enqueues the newest” 矛盾确证；128 vs 64 B line 措辞矛盾确证 |
| VTCM / scatter-gather | VTCM invalid conditions 7 条、gather 成对 `.new` store、不配对即丢弃、VTCM 单页、`Mu` 为 size−1、越界/负 offset 静默 drop、同 packet 不可 scatter+gather、ordering、atomicity 1 B、`[10:3]`/burst 4/12 packets、峰值表数值均一致 |
| PMU | 抽查 20+ 个 V85 事件名与编号（`HVX_ACC_ORDER` 0x102、`HVX_REG_ORDER` 0x101、`HVX_LD_L2_OUTSTANDING` 0x103、`HVX_SCATGATH_*` 0x107/0x10f、`HVXLD_L2_MISS` 0x11a、`HVXST_L2_MISS` 0x124 等）全部与 V85 PMU events 表一致 |
| intrinsic 名 | `Q6_vscatter_*`/`Q6_vgather_*` 全组、`Q6_V_valign_VVR`、`Q6_V_vmux_QVV`、`Q6_Vub_vpack_VhVh_sat`、`Q6_Vuw_vrmpyacc_VuwVubVub`、`Q6_Vb_vadd_VbVb`、`Q6_Vb_vabs_Vb`、`Q6_V_vzero` 等均能在 V85 ISET 找到；`Q6_V_lo_W`/`Q6_V_hi_W`/`Q6_W_equals_W` 在 Libraries 页找到 |
| 编译 flags | `-fvectorize` 默认关、`-mhvx-length` 默认值与 64B 弃用警告、`-mhvx=version` 列表缺 V71/V83 而 `-mv83` 存在、`-mhvx-ieee-fp`/`-mhvx-qfloat` 依赖 `-mhvx`、`-mno-packets` 仅 O1/O2、V79 qfloat 四模式、160 B `HVX_Vector` 的 `0x0A` 初始化、Processor versions 表只到 8.8.x 等均对上 |
| V85↔V75 表 | 抽取并比对 V75/V85 的 execution resource usage、slot 映射、slot/resource/latency summary 三表，逐字一致；V75 `SSR:XA=4…7`、Unaligned/Reversed vector pairs、VLIW packing 无 “permute allows shift” 均与原文一致；V79/V81/V83 revision 页摘要（含 valign4 等）一致 |
| ABI / 对齐 | 8 B stack/malloc 对齐、`memalign`、caller-saved、向量参数 V0–V15、返回 `V0`/`V1:V0`、vXi1 规则、VMEM 忽略低位/`VMEMU`、`#4` 为向量数等与原文一致 |
| Cache 属性 / 维护 | runtime-support-library 的 cacheability 表（0/6/7/10/11/13/15 等）与 02 的摘录一致；设备型/uncached 型、dcinva/icinva、dcfetch 不抛异常、dczeroa 32 B 对齐等一致 |
| 模拟器/调试（可核部分） | `--pmu_statsfile` 需 `--timing`、`--timing`/`--relaxed_timing` 措辞矛盾、`--nullptr` 0/1/2、`--coredump`、`--memfill_rand`、`--l2cachetrace` 需 processor modeling、`--bypass_crash_handle`、`hexagon_sim_*timer` 限制、objdump 选项等对上 |
| 硬件循环 | 0–1023 immediate、至少执行一次、endloop 不加槽、结束 packet 需花括号、不能带 branch 等一致 |
| 结构/入口 | README 路线、07 决策指南、checklists、templates、PUBLIC-BASELINE 的定位与互链能支撑“原型→HVX→验证→记录”的路径；共发现的有问题处已列在上方 |

## 4. 覆盖边界与未复核项

- 未运行任何编译/模拟器/硬件步骤；E4 为空符合文档声明。
- `hexagon-profiler-user-interface.html` 本次抓取超时，所以 “HVX Stalls tab / Derived Stats 仅 V66+” 等 profiler UI 细节未独立复核（不影响上述结论）；TRACE32、Picolibc、LLDB 的少数细项也未逐条核。
- LLVM issue 的标题/状态/根因文字沿用已完成的 GitHub 核对，未重复检查。
- 链接、锚点、引用计数按既有 report 采信，未重跑脚本。

## 5. 修订建议顺序

1. 先改 MAJOR-1 的版本差异表述（会直接影响“这条指令能不能用”的判断）；
2. 再统一 MAJOR-2 的 gather 资源口径（影响 packet 资源预算）；
3. 顺手修 MINOR-1/2（数字与术语不一致）；MINOR-3/4 属措辞精度。

结论：**可以发布为 v0.1**，但建议先落实 MAJOR-1、MAJOR-2 与两条一句话的 MINOR 修正。
