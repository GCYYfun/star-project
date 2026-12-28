import type { UIDeclaration } from '#lib/interactive/protocol/index.js';
import type { Topic, InteractivePreset } from './catalog.js';

// The fields shown here are checked against the package's frame schema.
export const declarations = {
  slider: {
    fields: 'id, label, min, max, step, initial, unit?',
    hint: '滑块。初值和上限都要落在从下限开始的步长网格上。',
    preset: 'minutes'
  },
  metric: { fields: 'label, value, unit?', hint: '读数。用数值表达式跟随滑块变化。', preset: 'area' },
  plot: {
    fields: 'label, domain, range, value',
    hint: '曲线。横轴和纵轴各用两个递增端点表示范围。',
    preset: 'visual'
  },
  bars: {
    fields: 'label, items, unit?',
    hint: '条形比较。自 aui/2 起可传入 2 到 12 个同单位的标签与数值。',
    preset: 'bars'
  },
  image: { fields: 'dataRef, alt', hint: '图片。资源不可用时显示替代文字。', preset: 'pictures' },
  intervals: {
    fields: 'dataRef, label, id?',
    hint: '时段。提供 id 后可以改选，省略时只读。',
    preset: 'schedule'
  },
  detail: {
    fields: 'selection, label',
    hint: '详情。按当前选中的时段显示宿主提供的草稿。',
    preset: 'schedule'
  }
} satisfies Record<UIDeclaration['type'], { fields: string; hint: string; preset: InteractivePreset }>;

type Chapter = {
  intro: string;
  demo: string;
  terms: [string, string][];
  note: string;
};

export const chapters: Record<Topic, Chapter> = {
  start: {
    intro:
      '模型根据问题选择纯文字、预制组件或交互程序，也可以在一条回答中混合使用。应用决定可用的协议版本、数据和渲染方式。',
    demo: '预制组件 · 频率与波形',
    terms: [
      [
        'createInteractiveStream(answerId, resources?, version?)',
        '为一轮回答创建编译器与运行时。默认使用 aui/1。只处理本轮助手的回答正文。'
      ],
      ['push(delta)', '只传入本次新增的字符串。返回 false 表示本次没有交付新帧，例如一条声明尚未写完。'],
      [
        'finish(status?)',
        '在正常结束时调用一次，最后一条完整声明可以没有换行。取消用 stopped，失败用 error。'
      ],
      ['runtime', '把同一个实例交给渲染器和需要读取状态的组件。再次生成时换用新的 ID 和实例。']
    ],
    note: '只显示普通文字时可以直接使用 StreamingMessage。组件本身不发起模型请求。以下示例使用本地数据，实际接入时由应用决定本轮的版本、资源和权限。'
  },
  protocol: {
    intro:
      '一轮回答固定使用一个版本。下面的分段绘图使用 aui/4。先调节半径，再接收下一段，观察新读数如何沿用已有选择。',
    demo: '分段绘图',
    terms: [
      [
        'answerId',
        '由应用为本轮分配。首字符为 ASCII 字母或数字，全长不超过 128 个字符，重试时换新 ID。'
      ],
      ['version', '提供方与接收方使用相同的版本常量。版本不匹配时整帧拒收。'],
      ['revision', '从 1 连续递增。帧只追加新内容，重复、缺号或越序不修改当前状态。'],
      ['status', 'streaming 期间可操作。complete 保留交互，stopped 与 error 保留当前画面并冻结输入。'],
      [
        'blocks',
        '按顺序追加的 UIBlock 数组。终帧也可能包含新块，仍须交给运行时接收。可用 hasUIContent 判断是否有可展示内容。'
      ]
    ],
    note: '模型声明必须在行首使用 @ui 和一个空格，后接单行 JSON。围栏代码保持字面量。程序只在 @end 或 aui/4 的 @show 处分段交付。隔离环境不可用时，其他内容仍可阅读。'
  },
  prompt: {
    intro:
      '选择这一轮允许使用的能力，查看实际交给模型的编写说明。启用交互程序后，模型仍可使用预制组件，也可以只用文字回答。',
    demo: '模型可用的能力',
    terms: [
      [
        'createInteractivePrompt(resources?, version?)',
        '返回编写说明字符串。默认采用 aui/1，使用新修订时显式传入版本。'
      ],
      [
        'createChatInstructions(context?, version?)',
        '为 Chat 合并宿主的 instructions、资源目录与编写说明。默认采用 aui/2。将用户提问和历史单独交给模型。'
      ],
      ['UIResources.images', '键对应宿主认可的站内根路径或 HTTPS 图片地址。指令使用 dataRef 引用键名。'],
      ['UIResources.intervals', '宿主提供同一时区的候选时段及详情，开始与结束以当地零点起的分钟数表示。']
    ],
    note: '资源名不会替代授权检查。由提供方核对可见范围，接收方再绑定本轮可用的具体数据。缺少资源时视图保留文字说明。'
  },
  compiler: {
    intro:
      '声明可以从任意字符处分片。先修改印刷份数，再接收计算式的后半段。总页数会按修改后的份数计算。',
    demo: '分片到达',
    terms: [
      [
        'new StreamingCompiler(answerId, version?)',
        '每轮创建一个实例。版本默认 aui/1。不要将已有前缀、用户输入或工具输出重复传入。'
      ],
      ['push(delta)', '返回 UIFrame 或 null。只在形成更新时产生帧。LF 和 CRLF 都能结束一条声明。'],
      [
        'finish(status?, tail?)',
        '交付终帧，可同时提供最后一段正文。停止或出错时保留已接收的内容，未完成的声明不会生效。'
      ],
      ['notice', '无效、未完成或超过限制的内容可以产生局部提示。已经接受的内容仍可阅读。']
    ],
    note: '同一份正文逐段编译与一次性编译的最终展示一致。没有网络传输需求时，可直接用 createInteractiveStream 连接编译器和运行时。'
  },
  runtime: {
    intro: '每个回答持有自己的运行时。先改选时段，查看邀请草稿，再停止接收。停止后保留文字和当前选择。',
    demo: '选择与中止',
    terms: [
      [
        'new InteractiveRuntime(answerId, resources?, version?)',
        '绑定本轮身份、资源和协议版本。跨视图返回同一轮时保留这个实例。'
      ],
      [
        'receive(frame)',
        '校验版本、序号、引用与累计预算。整帧接受返回 true，拒收返回 false。由宿主决定补传或中断。'
      ],
      [
        'input(id, value)',
        '接受合法且变化的控件值，返回包含 answerId、revision、id、value 的事件，否则返回 null。本地输入不增加网络帧号。'
      ],
      [
        'snapshot.items / snapshot.text',
        '分别读取当前展示项和文字投影。复制时读取此刻的 text，包含改选后的详情与读数。'
      ],
      [
        'subscribe(run)',
        '立即读取 UISnapshot，后续在帧、输入或程序摘要改变时接收更新。返回取消订阅函数。'
      ],
      ['interrupt(reason?)', '传入 stopped 或 error。保持现有内容，拒绝迟到的帧和后续输入。']
    ],
    note: '示例只在本地更新草稿。发出邀请或执行工具需要宿主单独请求确认、检查授权并取得执行结果。'
  },
  state: {
    intro:
      '把运行时的只读状态交给另一个组件。下方摘要来自同一轮中的计算结果，调节人数就能看到它同步更新。',
    demo: '共享一个读数',
    terms: [
      ['runtime.state', '只暴露 snapshot 和 subscribe。只读视图无权接收帧或修改控件。'],
      [
        'createStateAdapter(state, select, equals?)',
        '选择所需数据。默认用 Object.is 比较，选择器返回对象时可以自定义比较函数。等值时保持原引用。'
      ],
      [
        'subscribe(run)',
        '订阅时立即收到当前值，之后只在所选值变化时通知。返回取消订阅函数，Svelte 的 $ 订阅会在卸载时清理。'
      ],
      ['getSnapshot()', '主动读取当前值。取消订阅只停止通知，仍然可以读取最新状态。']
    ],
    note: '向运行时提交输入时仍需通过 input 校验。保存或恢复用户选择时按身份和会话隔离，不依赖重新播放帧恢复本地输入。'
  },
  swp: {
    intro:
      '通过 Star World Protocol（SWP）传递回答时，提供方把新增文字编成帧，接收方按动作 ID 处理回执。点击接收，查看正文和库存变化。',
    demo: '本地回执',
    terms: [
      [
        'createInteractiveTool(generate, resourcesFor?)',
        '创建 assistant.answer 修订 1 的工具定义。生成函数接收问题、编写说明、身份、回答 ID 和取消信号。'
      ],
      [
        'createChatTool(generate, contextFor?, version?)',
        '按双方选定的 Chat 修订创建工具，默认使用 aui/2。问题、历史与宿主指令分开提供。'
      ],
      [
        'streamFrames(action, source, version?)',
        '消费同步或异步文本增量，通过 action.running 交付进度，返回最终帧。取消时停止上游。'
      ],
      [
        'receiveOutcome(runtime, outcome)',
        '校验 refs 及回执与帧的状态。running 和 completed 分别携带增量与终帧，取消会停止，拒绝或失败会中断。'
      ],
      [
        'createChatHistory(turns)',
        '宿主只传入本会话中当前可见的轮次。函数从已完成的回答中提取最多四对文字历史，优先保留选择与结果。'
      ]
    ],
    note: '示例直接传递数据，省略真实连接。生产宿主负责连接认证、业务授权和异常处理。回执被拒收时应处理缺帧或中断，不能把预览结果当作业务执行成功。'
  }
};
