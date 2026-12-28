import Sunset from '@lucide/svelte/icons/sunset';
import ChartBar from '@lucide/svelte/icons/chart-bar';
import ChartSpline from '@lucide/svelte/icons/chart-spline';
import Image from '@lucide/svelte/icons/image';
import CalendarClock from '@lucide/svelte/icons/calendar-clock';
import Send from '@lucide/svelte/icons/send';

// These suggestions fill the draft only. The model decides how to answer.
export const liveSuggestions = [
  {
    label: '傍晚的云为什么会变红？',
    icon: Sunset,
    text: '傍晚的云为什么会变红？用小朋友也能听懂的话解释一下。'
  },
  {
    label: '帮我写一封周末野餐邀请',
    icon: Send,
    text: '帮我写一封邀请朋友周六去公园野餐的短信，语气轻松一点。'
  },
  {
    label: '用一张能调节的图解释正弦波',
    icon: ChartSpline,
    text: '频率和振幅分别怎么影响正弦波？我想自己试几组数。'
  },
  {
    label: '比较小店三天的客流',
    icon: ChartBar,
    text: '一家小店周五、周六、周日分别来了 36、92、68 位客人。哪天最忙？三天差多少？'
  },
  {
    label: '给夜行手记挑一张封面',
    icon: Image,
    text: '我在写一篇夜行手记，比较一下现有的两张风景插画，哪张更适合当封面？'
  },
  {
    label: '选个时间，约同事评审设计稿',
    icon: CalendarClock,
    text: '想在下周和 Alex 评审设计稿，用示例空档让我先选个时间，看看对应的邀请草稿。'
  }
] as const;
