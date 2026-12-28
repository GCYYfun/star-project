# Star Agent

**目标**　在没有用户输入时，角色会根据新情况自行选择可执行动作，等待权威回执，再改变下一轮选择。对话和承诺各自排队，慢模型不能停住世界时钟。

| 边界 | 输入 | 产物 |
| --- | --- | --- |
| Profile | 身份、偏好、工具许可、调用预算 | 行为范围和资源上限 |
| Perception | 经 SWP 读取的角色视野，角色自己的任务与记忆 | 需求强度、可选行动及预期收益 |
| Policy | 当前感知、偏好、近期回执 | 候选排序与目标。模型只可选择已授权项 |
| Runtime | 独立唤醒、打断、决策、动作日志 | 带稳定编号的 SWP Action，已确认或未知结果 |
| Feedback | 世界的完成、拒绝、失败与取消 | 新经验、冷却及下一轮选择 |
| Agenda | 持久化的时钟、私聊与协作任务 | 每条任务队列有序，不同队列可并发 |

## 决策边界

1. 从世界和自己的记忆形成目标，不把用户文字直接当成可执行工具。能量、资源和位置变化都会改变可选行动。
2. 模型只接收有限候选的描述和已授权观察。紧急事项、候选唯一、低置信、超时、预算耗尽分别记录来源。预算按角色持久化，重启不重置。
3. 事件可打断正在等待的判断。动作出发前写入稳定编号。断线恢复只在工具声明的窗口内以原内容重投，超出窗口等待核实。
4. 成功记录真实效果。失败影响下一轮优先级。调试提供事实、候选、选择来源和结果，不输出隐式推理、凭据或私聊内容。

## 验收

通用运行时在无星港依赖的第二个环境里验证选择、打断、权限、费用上限、断线和重启。星港再验证两个 AC 无玩家时的差异行为、真实世界回执、合作、跨端记忆及权限撤销。

## 把自己的角色接进网络

用 `Profile.load(path)` 读取 TOML 或 JSON。身份必须与 SWP 会话相同，允许的工具按目标、名字、版本逐项列出。最小接线只需 SQLite、`Model`、`Profile` 和感知函数。

```python
from star_agent import Agent, Invocation, Observation, Opportunity, Sample


async def observe(peer, signal):
    task = Opportunity(
        key="measure",
        label="读取湾口水位",
        gains={"sample": 1},
        call=Invocation(
            peer="station", name="station.inspect", revision="2", params={"point": "bay"}
        ),
    )
    return Sample(
        Observation(summary="检查水位", needs={"sample": 1}, options=(task,)),
        after=60,
    )


async def run(db, profile, model, peer):
    resident = Agent(db, profile, model, observe)
    await resident.run(peer)
```

上例的目标名是 `sample`。完整的网络、角色定义、中断和恢复可见[独立水位站验收](../../tests/test_standalone_agent.py)。真实业务从 `peer` 读取现场，根据反馈构造多个候选。外部事件用 `wake(key, Wake(...))` 唤醒。用 `recent()` 核对选择来源、行动和结果。

- [运行约定](DESIGN.md)涵盖短期规划、反馈、持久化和失败处理。通用层不认识潮生岛、旅人或工程。
- `ReadTools` 把指定只读操作作为函数提供给模型，`Approvals` 管理需要人确认的写入。应用与世界仍须检查执行当下的授权。
- `uv run --frozen python -m star_benchmarks.suites.fieldwork --minutes 1440` 用模拟时钟复查一整天的策略和世界变化。该实验不走公网，不代表持续 24 小时的网络压测。
