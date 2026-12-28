# Benchmarks

独立的 uv 工作区成员。生产项目不依赖评测代码。在仓库根目录执行以下命令。

| 评测 | 执行方式 |
|---|---|
| [居民长期行为](src/star_benchmarks/suites/fieldwork.py) | `uv run --frozen python -m star_benchmarks.suites.fieldwork --minutes 1440` |
| [SWP 动作吞吐与延迟](src/star_benchmarks/suites/transport.py) | `uv run --frozen python -m star_benchmarks.suites.transport --count 1000 --concurrency 8` |

第一项在内存中推进世界时钟，观察采集、补给、休息和重复巡查。第二项通过[回环适配器](src/star_benchmarks/adapters/loopback.py)运行 WS 与两种 QUIC 编码，逐条核对回执，再计算吞吐量和分位延迟。两项均不需要模型密钥。

新评测场景放在 `src/star_benchmarks/suites/`，外部评测和协议适配放在 `src/star_benchmarks/adapters/`。结果默认输出到终端，本地报告可放进忽略目录 `benchmarks/results/`。
