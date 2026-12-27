import Lightbulb from '@lucide/svelte/icons/lightbulb';
import ChartBar from '@lucide/svelte/icons/chart-bar';
import ChartSpline from '@lucide/svelte/icons/chart-spline';
import Image from '@lucide/svelte/icons/image';
import CalendarClock from '@lucide/svelte/icons/calendar-clock';

// These suggestions fill the draft only. The model decides how to answer.
export const liveSuggestions = [
  {
    label: '为什么会有晚霞？',
    icon: Lightbulb,
    color: 'light-dark(#986007, #f0c476)',
    text: '用一句话告诉我，为什么傍晚的云会变红？'
  },
  {
    label: '比较三天的客流',
    icon: ChartBar,
    color: 'light-dark(#2866bd, #8bbcff)',
    text: '一家小店周五、周六、周日分别来了 36、92、68 位客人。哪天最忙？三天差多少？'
  },
  {
    label: '探索波形',
    icon: ChartSpline,
    color: 'light-dark(#7643bc, #bb9aff)',
    text: '频率和振幅分别怎么影响正弦波？我想自己试几组数。'
  },
  {
    label: '挑一张配图',
    icon: Image,
    color: 'light-dark(#15734b, #75d6a7)',
    text: '我在写一篇夜行手记，比较一下现有的两张风景插画，哪张更适合当封面？'
  },
  {
    label: '选评审时间',
    icon: CalendarClock,
    color: 'light-dark(#9f503f, #f2a795)',
    text: '想在下周和 Alex 评审设计稿，用示例空档让我先选个时间，看看对应的邀请草稿。'
  }
] as const;
