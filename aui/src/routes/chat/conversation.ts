import type { AgentPhase, ToolCallStatus } from '#lib';

export const assistants = {
  clover: { name: '通用助手', color: '#46bfff', greeting: '今天想聊点什么？' },
  star: { name: '创意助手', color: '#ffcb55', greeting: '一起找点灵感吧！' },
  ghost: { name: '编程助手', color: '#ba99ff', greeting: '今天想写点什么代码？' }
} as const;

export type Assistant = keyof typeof assistants;
export const assistantTypes = Object.keys(assistants) as Assistant[];

export type Reply = {
  text: string;
  code?: string;
  image?: { src: string; alt: string };
};

export type Call = {
  kind: 'calendar' | 'search';
  name: string;
  input: string;
  status: ToolCallStatus;
  output?: string;
  matches?: { name: string; label: string; slug: string }[];
  error?: string;
};

export type Answer = Reply & {
  phase: AgentPhase;
  live?: { receipts: number; failure?: string };
  call?: Call;
};

export function isPending(answer: Answer) {
  return ['thinking', 'searching', 'waiting', 'executing', 'streaming'].includes(answer.phase);
}

export type Turn = {
  visual?: import('#lib/answer/index.js').AnswerRuntime;
  text: string;
  assistant: Assistant;
  attachment?: Blob;
  answer: Answer;
  alternate?: boolean;
};

export type Conversation = {
  draft: string;
  attachment?: Blob;
  assistant: Assistant;
  turns: Turn[];
};

export function conversation(): Conversation {
  return { draft: '', assistant: 'clover', turns: [] };
}

export function title(chat: Conversation) {
  const first = chat.turns[0];
  const text = first?.text.trim() || chat.draft.trim();
  if (text) return text;
  const media = first?.attachment ?? chat.attachment;
  if (media) return media.type.startsWith('image/') ? '图片消息' : '语音消息';
  return '新对话';
}

// The offline runner is separate from live.ts. No examples or media go to the model.
export function exampleReply({ text, assistant, attachment, alternate }: Turn): Reply {
  if (attachment) {
    return {
      text: attachment.type.startsWith('image/')
        ? '图片已放进对话。它只在本页显示，你可以再写一句话，说说画面里最吸引你的地方。'
        : '语音已放进对话。点击播放就能重听，这里不会转写或上传录音。'
    };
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
        : '这页里会眨眼的助手是 BotAvatar，输入框下方的光带是 VoiceBeam，等回复时转动的粒子球是 ThinkingOrb。想看代码的话，可以问我怎么切换头像状态。'
    };
  }
  if (/代码|Svelte|组件|切换头像|AUI/i.test(text)) {
    return alternate
      ? {
          text: '如果只需要一个小巧的等待提示，可以把粒子球放在文字旁边。',
          code: '<script>\n  import { ThinkingOrb } from \'aui\';\n</script>\n\n<ThinkingOrb state="working" size={20} />'
        }
      : {
          text: '用 AUI 的 BotAvatar 就能让头像在等待回复时动起来。点一下按钮，切换工作和待机状态。',
          code: "<script>\n  import { BotAvatar } from 'aui';\n  let busy = $state(false);\n</script>\n\n<button onclick={() => busy = !busy}>\n  <BotAvatar state={busy ? 'working' : 'default'} />\n</button>"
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
        : '你好！我是 AUI 的' +
          assistants[assistant].name +
          '。想看看会动的头像是怎么做的？可以问我「怎么用 Svelte 切换头像状态？」'
    };
  }
  const characters = Array.from(text.trim());
  const topic = characters.slice(0, 32).join('') + (characters.length > 32 ? '…' : '');
  const ideas = {
    clover: '你最想先弄清楚哪一点？也可以试试问我「AUI 有哪些组件？」',
    star: '把它当作一期播客的主题，你会邀请谁来聊？试试让我给播客想几个名字。',
    ghost: '想做一个交互示例吗？试试让我写一个会切换状态的 Svelte 头像组件。'
  };
  return {
    text: alternate
      ? '换个角度想，如果要向朋友介绍「' + topic + '」，你会从哪个小故事讲起？'
      : '我们可以从「' + topic + '」聊起。' + ideas[assistant]
  };
}
