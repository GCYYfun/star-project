import type { AgentMessage, AgentTask, ReasoningLevel, XingLingState } from '#lib';
export const personalAgentId = 'personal';
export type Reply = {
  text: string;
  code?: string;
  image?: { src: string; alt: string };
};

let sequence = 0;

export function newAnswer(conversationId: string, reasoning: ReasoningLevel): AgentMessage {
  return {
    id: 'M' + ++sequence,
    role: 'assistant',
    agentId: personalAgentId,
    conversationId,
    createdAt: Date.now(),
    parts: [
      {
        type: 'activity',
        label: { quick: '正在准备回复…', standard: '正在思考…', deep: '正在深入思考…' }[reasoning]
      }
    ]
  };
}

export function currentTask(message: AgentMessage): AgentTask | undefined {
  return message.parts.find((part) => part.type === 'task')?.task;
}

// Derive activity from live parts. No independent reply flag can declare a running tool finished.
export function isPending(message: AgentMessage) {
  return message.parts.some((part) => {
    switch (part.type) {
      case 'permission':
      case 'activity':
        return true;
      case 'text':
        return part.status === 'streaming';
      case 'tool':
        return part.tool.status === 'running';
      case 'task':
        return !['completed', 'failed', 'cancelled', 'unknown'].includes(part.task.status);
      default:
        return false;
    }
  });
}

export type CaptureMode = 'text' | 'note' | 'dictation' | 'voice';
export const preparationMs: Record<ReasoningLevel, number> = { quick: 120, standard: 460, deep: 1200 };

export type Turn = {
  live?: { receipts: number; firstContentMs?: number; failure?: string };
  visual?: import('#lib/interactive/runtime/index.js').InteractiveRuntime;
  voice?: boolean;
  text: string;
  reasoning: ReasoningLevel;
  files: readonly File[];
  answer: AgentMessage;
  checking?: boolean;
  delayedDelivery?: boolean;
  file?: import('./review.js').ReviewFile;
  alternate?: boolean;
};

// A completed task may still be streaming its summary. Only active parts
// contribute a pose, so a past tool result never masks the current reply.
export function replyState({ answer, checking }: Turn): XingLingState {
  if (checking) return 'tool';
  for (const part of answer.parts) {
    switch (part.type) {
      case 'permission':
      case 'choice':
      case 'action':
        return 'waiting';
      case 'activity':
        return 'thinking';
      case 'tool':
        if (part.tool.status === 'running') return 'tool';
        break;
      case 'text':
        if (part.status === 'streaming') return 'streaming';
        break;
      case 'task': {
        const { status, tools } = part.task;
        if (status === 'waiting_input' || status === 'waiting_approval') return 'waiting';
        if (status === 'submitted') return 'tool';
        if (status === 'running')
          return tools.some((tool) => tool.status === 'running') ? 'tool' : 'thinking';
        if (status === 'queued') return 'thinking';
      }
    }
  }
  return 'default';
}

export type Conversation = {
  id: string;
  draft: string;
  files: File[];
  reasoning: ReasoningLevel;
  turns: Turn[];
};

export function conversation(): Conversation {
  return { id: 'C' + ++sequence, draft: '', files: [], reasoning: 'standard', turns: [] };
}

export function title(chat: Conversation) {
  const first = chat.turns[0];
  const text = first?.text.trim() ?? chat.draft.trim();
  if (text) return text;
  const files = first?.files ?? chat.files;
  if (files.length > 1) return files[0].name + ' 等 ' + files.length + ' 个附件';
  if (files.length) {
    const file = files[0];
    if (file.type.startsWith('image/')) return '图片消息';
    if (file.type.startsWith('audio/')) return '语音消息';
    return file.name;
  }
  return '新对话';
}

// Examples stay in the preview page. No message or media is sent to a model.
export function exampleReply({ text, files, alternate }: Turn): Reply {
  if (files.length) {
    const images = files.filter((file) => file.type.startsWith('image/')).length;
    const audio = files.filter((file) => file.type.startsWith('audio/')).length;
    const other = files.length - images - audio;
    const summary = [
      images && images + ' 张图片',
      audio && audio + ' 段音频',
      other && other + ' 个文件'
    ]
      .filter(Boolean)
      .join('、');
    return { text: summary + '已加入对话。这里仅模拟上传，文件保留在当前页面。' };
  }
  if (/图片|配图|插画|照片/.test(text)) {
    return alternate
      ? {
          text: '另一种构图是把月亮放在山脊上方，给标题留一片深蓝色的天空。',
          image: { src: '/mountains.svg', alt: '月光下的雪山' }
        }
      : {
          text: '试试暖橙色的沙丘和落日。让沙丘的曲线引导视线，画面上方留白，适合排两行短标题。',
          image: { src: '/dunes.svg', alt: '夕阳下的沙丘' }
        };
  }
  if (/AUI.*哪些组件|介绍.*AUI/i.test(text)) {
    return {
      text: alternate
        ? '点「图片灵感」可以看到 ImageGeneration 的显影效果。你也可以在组件库里试试边框流光和液态菜单。'
        : '这页里会眨眼的助手是 XingLingAvatar，输入框下方的光带是 VoiceBeam，等回复时转动的粒子球是 ThinkingOrb。想看代码的话，可以问我怎么切换头像状态。'
    };
  }
  if (/代码|Svelte|组件|切换头像|AUI/i.test(text)) {
    return alternate
      ? {
          text: '如果只需要一个小巧的等待提示，可以把粒子球放在文字旁边。',
          code: '<script>\n  import { ThinkingOrb } from \'aui\';\n</script>\n\n<ThinkingOrb state="working" size={20} />'
        }
      : {
          text: '把当前阶段传给 XingLingAvatar 的 state。点一下可以在思考和待机之间切换，调用工具时用 tool，等待确认时用 waiting。',
          code: "<script>\n  import { XingLingAvatar } from 'aui';\n  let busy = $state(false);\n</script>\n\n<button onclick={() => busy = !busy}>\n  <XingLingAvatar motif='halo' state={busy ? 'thinking' : 'default'} />\n</button>"
        };
  }
  if (/野餐|邀请函/.test(text)) {
    return {
      text: alternate
        ? '周六，一起去公园等一场日落吧。带上你喜欢的零食，我带野餐垫和一壶热茶。下午四点，老地方见。'
        : '这个周六，借我一个下午吧。\n\n四点在公园南门见，一起去湖边野餐。你带一本最近喜欢的书，我带咖啡和三明治。等太阳落山，我们再慢慢走回去。'
    };
  }
  if (/播客/.test(text)) {
    return {
      text: alternate
        ? '再试试更短的名字。\n\n「折页」适合聊书和日常。\n「沿途」适合边走边录的节目。\n「微光」适合睡前听的故事。'
        : '我想到三个适合生活播客的名字。\n\n「下楼走走」像朋友发来的语音邀请。\n「窗边两把椅子」适合两个人慢慢聊。\n「星期八电台」给自己多留一天，专门聊喜欢的小事。'
    };
  }
  if (/^(你好|嗨|在吗|hi\b|hello\b)/i.test(text.trim())) {
    return {
      text: alternate
        ? '嗨！你可以让我给生活播客起个名字，或者挑一张旅行手记的配图。'
        : '你好！我是你的 AUI 助手。想看看会动的头像是怎么做的？可以问我「怎么用 Svelte 切换头像状态？」'
    };
  }
  const characters = Array.from(text.trim());
  const topic = characters.slice(0, 32).join('') + (characters.length > 32 ? '…' : '');

  return {
    text: alternate
      ? '换个角度想，如果要向朋友介绍「' + topic + '」，你会从哪个小故事讲起？'
      : '我们可以从「' + topic + '」聊起。你最想先弄清楚哪一点？也可以试试问我「AUI 有哪些组件？」'
  };
}
