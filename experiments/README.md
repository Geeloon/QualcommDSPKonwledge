# 实验记录

这里放可复现的 HVX 实验：基线对比、指令组合、L2FETCH/VTCM 行为、调优尝试和负结果。**目前为空的自然状态**：v0.1 公开资料基线没有安装 Hexagon 工具链，也没有任何真机数据，因此没有伪造的实验。

## 如何新增

1. 复制 [templates/experiment-record.md](../templates/experiment-record.md)，命名为 `EXP-YYYYMMDD-NN-<slug>.md`。
2. 先写问题、假设、可证伪判据，再跑测量（预先登记可减少事后挑结果）。
3. 在 `target-profiles/` 建/链接目标档案；执行 [checklists/benchmark-protocol.md](../checklists/benchmark-protocol.md)。
4. 保存原始日志/脚本/构建信息，并在记录中给出路径。
5. 成功后把可复用经验抽成 pattern；失败/坑进 issue；验证出的设备能力写回目标档案。

## 证据规则

- 只有带环境、版本、flags、输入与可复现测量的目标机数据才是 **E4 本地实测**。
- 模拟器的行为也需注明是模拟器；不要冒充真机实测。
- 没跑成、没变快、或结果互相矛盾也必须记录。

## 索引

| 实验 ID | 问题 | 状态 | 结论 | 日期 |
|---|---|---|---|---|
| _尚无_ | | | | |
