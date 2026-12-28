# 模型与服务边界

**目标**　用户代码只依赖能力与值对象。相同模型可通过多个厂商协议访问，一个网关也能同时服务多个模型。

| 层 | 责任 | 验收 |
|---|---|---|
| 语言模型 | `Model` 统一消费增量文本，收集用量，关闭上游流 | 批量与流式输出一致。中断时关闭资源，部分结果不会冒充成功 |
| 决策模型 | `DecisionModel` 冻结有限候选，验证返回的标识与置信度 | 聊天内容无法追加动作。拒绝或超时留给 Agent 处理 |
| 厂商适配 | Provider 负责鉴权、输入映射、结束信号和用量 | 替换厂商无需修改调用方。HTTP 会话由宿主持有 |
| 装配 | `Registry` 绑定语言与决策能力。只读 `ModelCatalog` 将公开名称映射到固定上游 | 外部调用只能选择管理员发布的名字。推理前即可拒绝未发布的模型 |
| 网关 | 识别 HTTP 格式，规范化请求，选择目录项，按原格式返回 | 查询列表不消耗模型额度。输入格式与上游厂商可以任意配对 |

同一实例的 `default` 指向目录指定的默认语言模型。决策请求单独访问默认项绑定的决策能力。对直接传入单个 `Model` 的嵌入式服务，保留由宿主管理模型名的行为。部署配置只记录凭据的环境变量名。

## 函数调用

**目标**　相同的函数声明可在 SDK 与网关间往返。上层只处理带编号、已验证的调用建议，不处理厂商的字符串分片。SDK 不加载或执行函数。

1. `Function` 描述对象参数 Schema。一次请求可选自动、禁止、至少一次或指定函数。`Call` 保留编号、名称和对象参数。多次调用可并行提出，下一轮用 `ToolResult` 逐个对应，编号不可丢失或复用。
2. Provider 把各自的增量协议收敛成文本、用量和完整调用。Model 在流正常收尾后核对名称、参数、数量和选择约束。未完成的流不得产生可执行建议。文本接口拒绝带函数的请求。
3. 兼容网关保持调用编号，按来访者的格式投递结果。先发送文本增量，校验完毕后再发送完整的函数调用事件。客户端仍需基于自己的有效授权、最新状态与动作编号决定是否执行。
4. 先验证通用值对象和恶意或中断的响应，再让不同 SDK 经过真实 HTTP 往返网关，核对流式与普通结果、并行编号和第二轮输入。厂商专有的服务端工具和隐藏状态不跨平台模拟。

协议参考 [OpenAI 函数调用](https://developers.openai.com/api/docs/guides/function-calling/)、[Anthropic 工具回传](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)、[Anthropic 增量事件](https://platform.claude.com/docs/en/build-with-claude/streaming) 与 [Gemini 内容](https://ai.google.dev/api/generate-content)。

## 第三方 HTTP 客户端验收

检验网关时，接入方分别使用 [OpenAI Python](https://github.com/openai/openai-python)、[Anthropic Python](https://github.com/anthropics/anthropic-sdk-python) 和 [Google Gen AI Python](https://github.com/googleapis/python-genai)。客户端独立进程只知道回环端口、临时入口令牌和模型别名。用这些 SDK 自己的类型、流读取器和函数历史回传。验证结果必须到达下一轮模型输入。上游固定为本机测试 Provider，单独区分客户端兼容性和真实供应商推理。
