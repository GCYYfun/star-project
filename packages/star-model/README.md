# Star Model

一份请求可以交给不同语言模型。模型选择、连接管理和工具授权由上层决定。设计与协议依据见[设计约定](DESIGN.md)。

| 对象 | 责任 |
|---|---|
| `Provider.stream(Request)` | 对接上游，逐步返回文本或 `Chunk`，识别异常结束 |
| `Model` | 统一消费、释放资源、汇总 `Completion`，校验函数调用，报告用量与错误 |
| `DecisionProvider.decide(ChoiceRequest)` | 从有限标识中选一项，返回置信度和可选用量 |
| `Registry` / `ModelCatalog` | 前者绑定应用依赖，后者将网关公开名称映射到指定模型和上游目标 |

## 通过 Gateway 使用 Star API

`star_api` 把原生 HTTP 接口绑定成同一个 `Model`。调用方持有会话，配置网关的根地址、模型访问令牌和公开别名。

```python
from star_model import Request, star_api


async def ask(session, url, token):
    model = star_api(session, url, token=token, model="default")
    return await model.generate(Request.prompt("北岸现在能通行吗？"))
```

生成走 `/star/v1/generate`。部署提供决策能力时，显式传 `decisions=True` 再调用 `model.decide(...)`。`/star/v1/decide` 使用服务端默认决策模型。明文 HTTP 仅可用于回环地址。

## 写一个最小适配器

```python
from star_model import Chunk, Model, Request


class Local:
    async def stream(self, request: Request):
        yield Chunk(text="风向偏南")


async def forecast():
    result = await Model(Local()).complete(Request.prompt("今天风向如何？"))
    return result.text
```

`generate` 和 `stream` 用于纯文本，`complete` 和 `chunks` 保留结构化调用及用量。上游未报告用量时返回 `None`。观测回调不会收到提示词、回答和凭据。

## 绑定两种能力

```python
from star_model import ChoiceRequest, OpenAIDecisions, OpenAIResponses, Registry


async def choose(session, key):
    routes = Registry()
    routes.language("sol", OpenAIResponses(session, key))
    routes.decision("luna", OpenAIDecisions(session, key))
    model = routes.bind("sol", decision="luna")
    return await model.decide(
        ChoiceRequest(
            text="营火的储备快用完了",
            instructions="根据当前情况选择可执行行动",
            choices={"supply": "给营地补给", "rest": "留在原地休息"},
        )
    )
```

调用方负责创建并关闭 `aiohttp.ClientSession`。内置语言适配器覆盖 Responses、Chat Completions、Anthropic Messages、Gemini 和 Star。第三方 Responses 服务使用独立的 `ResponsesAPI` 适配器及凭据。

## 调用工具

`Request.tools` 声明 `Function` 的名字和参数 Schema。`Completion.calls` 仅包含完成、关联并通过验证的请求。宿主检查权限后，按每个 `call.id` 生成 `call.result(text)`，将 `completion.message` 与全组结果放进下一轮。模型层不执行函数。

[跨协议测试](../../apps/star-gateway/tests)覆盖文本、流式函数调用和结果回传。[只读工具示例](../../apps/star-game/worlds/harbor/star_harbor/survey.py)展示如何限制对端、工具名、版本和输出字段。多媒体、供应商托管工具和服务端会话延续不在当前契约中。
