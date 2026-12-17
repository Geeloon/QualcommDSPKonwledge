# 公开基线目标档案：Hexagon LLVM Tools 23.0 / HVX V85（非真实目标）

> 状态：v0.1 参考基线 ｜ 建立：2026-12-17 ｜ 证据：E1（官方文档）+ 明确标注的缺口
> **这不是某个 SoC 的目标平台档案，也没有经过真机验证。** 它的作用是把“公开文档说适用什么”与“你的设备实际是什么”分开，避免把文档基线当成产品配置。

## 1. 这份基线是什么

本知识库 v0.1 以公开的 **Hexagon LLVM Tools 23.0** 文档集（revision AB，文档页面标注 Last Published: Dec 08, 2026）为主要参考，其中使用 **Hexagon V85 HVX Programmer’s Reference Manual** 作为主版本，并在跨版本处对照 **V75**。

- 文档集入口：[Hexagon LLVM Tools 23.0（80-N3040-23）](https://docs.qualcomm.com/doc/80-N3040-23/)
- 主参考：[Hexagon V85 HVX Programmer’s Reference Manual](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html)
- 对照：[Hexagon V75 HVX Programmer’s Reference Manual](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-58_v75_hvx_prm.html)
- 编译器与工具：[LLVM C/C++ Compiler User Guide](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-vb419-8988_llvm_ccpp_compiler_user_guide.html)

公开文档还提供 V79、V81、V83 的 HVX PRM。v0.1 **没有**完整整理它们的版本差异；在拿到真实目标前，不要假设它们与 V85 相同。

| HVX 代际 | 公开 PRM 入口 | v0.1 使用程度 |
|---|---|---|
| V75 | [Hexagon V75 HVX PRM](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-58_v75_hvx_prm.html) | 对照 L2FETCH/内存说明与部分向量指令规则 |
| V79 | [Hexagon V79 HVX PRM](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-61_v79_hvx_prm.html) | 未系统整理（待补） |
| V81 | [Hexagon V81 HVX PRM](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-63_v81_hvx_prm.html) | 未系统整理（待补） |
| V83 | [Hexagon V83 HVX PRM](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-70_v83_hvx_prm.html) | 未系统整理（待补） |
| V85 | [Hexagon V85 HVX PRM](https://docs.qualcomm.com/doc/80-N3040-23/topic/index_80-n2040-72_v85_hvx_prm.html) | **主参考** |

## 2. 已知的公开文档事实（不是产品配置）

| 项目 | 公开 V85 文档说明 | 你的目标上要确认 |
|---|---|---|
| 向量长度 | 1024-bit（128 byte）；文档建议代码把向量长度当作“任意的 2 的幂常量”以便移植 | 实际设备支持的长度/模式 |
| 向量数据寄存器 | 32 个（V0–V31），支持寄存器对表示双向量 | 是否参与 double-vector 模式；ABI 影响 |
| 向量谓词寄存器 | 4 个，每 8-bit lane 对应一位 | 具体数据/谓词带宽 |
| 向量上下文 | 数量由实现定义；线程通过 SSR.XA 选择上下文 | SoC 实现值、可用上下文数 |
| VTCM | 容量由实现定义，可从配置表发现；需正常虚实地址转换 | 容量、页大小、是否有可用分配 API |
| L2FETCH | 官方建议通常用于小于 8 KB 的数据块，并至少提前数百个 cycle 发起，且不要过早 | 实测最佳距离与大小；与工作集/带宽有关 |
| 工具链 | 文档为 Hexagon LLVM Tools 23.0 | 你的 SDK/LLVM 版本与目标参数 |

这些事实的出处与上下文见 [docs/01-hvx-architecture-and-model.md](../docs/01-hvx-architecture-and-model.md)、[docs/02-memory-l2fetch-vtcm.md](../docs/02-memory-l2fetch-vtcm.md) 与各页链接。

## 3. 当前缺口（必须先填才能做真实目标优化）

- [ ] 设备/SoC/板卡和软件栈；HVX 代际与 firmware。
- [ ] 实际向量长度/上下文数/VTCM 容量、页大小、时钟、可用核心。
- [ ] Hexagon SDK 与 LLVM 精确版本、目标参数、优化选项、构建命令。
- [ ] 真机/模拟器/调试器/Profiler/PMU 的可用性与权限。
- [ ] 首个真实原型的输入类型、shape、精度与性能目标。
- [ ] 数据的实际内存布局与搬运边界（对齐、padding、缓存属性）。

请复制 [templates/target-profile.md](../templates/target-profile.md) 新建 `<设备名>.md` 并逐项填证据。未知项写 `unknown`，不要用本公开基线替代。

## 4. 如何从本基线升级为实测证据

1. 完成目标档案并逐项确认 V85 文档的适用性；对不适用处注明使用的代际文档。
2. 先在目标上验证一个 trivial kernel 的编译、运行、计时与调试链路。
3. 用一条小实验验证实际向量长度/性能计数是否可用（记录到 `experiments/`）。
4. 只有在目标上复现的数据才能标为 E4；否则继续保留 E1/E2。

## 5. 核验记录

- 2026-12-17：从 Qualcomm 公开文档集 80-N3040-23（Hexagon LLVM Tools 23.0）建立；未安装 Hexagon 工具链，未在真机/模拟器运行。
