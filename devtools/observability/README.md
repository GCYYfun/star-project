# Observability

可安装的 Python 骨架，预留[实时观测界面](web/README.md)。目前尚无独立看板或采集进程。

计划使用 [SWP 的观测通道](../../packages/star-world-protocol/spec/README.md)读取运行状态、事件和快照。观测工具仅消费授权数据，启动和停止由 [Launcher](../launcher/README.md) 负责。运行中的产品不导入本工具。

现有星港可通过 [readyz](http://127.0.0.1:8710/readyz) 检查服务就绪情况，通过 [api/runtime](http://127.0.0.1:8710/api/runtime) 查看模型和协议配置。
