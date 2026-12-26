// 30 frames per second of browser time. Times here are raw frame numbers.
// The pointer path drives both browser pages before it is drawn on the video.
const shot = (name, title, caption, duration, extra = {}) => ({
  name,
  title,
  caption,
  duration,
  ...extra
});
const press = (frame) => [frame, { down: true }];
const lift = (frame) => [frame, { up: true }];

export const reel = [
  shot('BorderBeamDemo-example-md', 'Border beam', '柔光沿提示卡片的圆角边缘移动', 90, { zoom: 1.1 }),
  shot('ThinkingOrbLabel-solving', 'Thinking orbs', '粒子持续变形，文字从左向右扫光', 90, {
    zoom: 1.52
  }),
  shot('LiquidMenu-actions', 'Gooey', '展开菜单，选择图片，再次展开并收回', 108, {
    zoom: 1.37,
    path: [
      [0, 170, 237],
      [11, 230, 210],
      [30, 230, 210],
      [45, 230, 146],
      [52, 230, 146],
      [67, 230, 210]
    ],
    cues: [press(12), lift(15), press(46), lift(49), press(68), lift(71), press(84), lift(87)]
  }),
  shot('LiquidSlider-scrub', 'Gooey', '向两端拖动滑块，观察尾迹与松手后的收缩', 84, {
    zoom: 1.38,
    path: [
      [0, 172, 220],
      [10, 220, 182],
      [14, 220, 182],
      [25, 329, 185],
      [31, 329, 185],
      [46, 123, 174],
      [60, 245, 182],
      [68, 245, 182],
      [81, 277, 220]
    ],
    cues: [press(12), lift(63)]
  }),
  shot('LiquidCard-drag', 'Gooey', '拖动文件卡片，松手后回弹', 96, {
    path: [
      [0, 180, 212],
      [9, 230, 180],
      [12, 230, 180],
      [30, 353, 262],
      [49, 163, 95],
      [59, 100, 141],
      [69, 100, 141],
      [86, 63, 248]
    ],
    cues: [press(10), lift(61)]
  }),
  shot('LiquidImages-drag', 'Gooey', '拖动一张照片贴近另一张，再拉开', 99, {
    path: [
      [0, 117, 243],
      [9, 178, 180],
      [12, 178, 180],
      [32, 250, 190],
      [45, 250, 190],
      [65, 121, 154],
      [75, 121, 154],
      [92, 66, 72]
    ],
    cues: [press(10), lift(70)]
  }),
  shot(
    'VoiceBeamDemo-actions-dither',
    'Voice',
    '语音按钮合并与展开，输入框中的光带随之暂停和恢复',
    114,
    {
      path: [
        [0, 322, 232],
        [20, 385, 201],
        [76, 385, 201],
        [95, 422, 149]
      ],
      cues: [press(30), lift(34), press(64), lift(68)]
    }
  ),
  shot('VoiceBeamDemo-phone', 'Voice', '同一段模拟音量驱动光带和逐词出现的文字', 135),
  shot('VoiceRing-ring', 'Voice ring', '从聆听到处理和说话，声环随音量和方向变化', 135, {
    cues: [
      [10, { props: { level: 0.92, state: 'listening' } }],
      [30, { props: { level: 0.26, emotion: 'positive' } }],
      [53, { props: { level: 0, state: 'processing' } }],
      [84, { props: { level: 0.76, state: 'speaking', direction: -0.5 } }],
      [107, { props: { direction: 0.8 } }]
    ]
  }),
  shot(
    'DistortionWaveDemo-vertical',
    'Distortion waves',
    '按下 Confirm，波纹扫过按钮并切换到完成状态',
    114,
    {
      path: [
        [0, 145, 370],
        [16, 230, 429],
        [30, 230, 429],
        [58, 387, 372]
      ],
      cues: [press(18), lift(22)]
    }
  ),
  shot('BotAvatarDemo-team', 'Bot avatars', '指针在头像间移动，依次触发工作状态', 117, {
    path: [
      [0, 24, 195],
      [10, 82, 106],
      [28, 82, 106],
      [45, 225, 110],
      [61, 225, 110],
      [74, 375, 115],
      [86, 375, 115],
      [101, 230, 249],
      [113, 158, 308]
    ]
  }),
  shot('BotAvatarDemo-chat', 'Bot avatars', '思考结束后逐词显示回复，提问气泡保持原位', 126, {
    preroll: 864
  }),
  shot('MetalFxDemo-circle', 'Liquid Metal', '指针经过发送按钮，金属边缘弯曲并反射到相邻搜索框', 105, {
    zoom: 1.4,
    path: [
      [0, 211, 233],
      [22, 309, 181],
      [38, 321, 168],
      [48, 342, 181],
      [65, 327, 194],
      [80, 302, 180],
      [101, 203, 213]
    ],
    cues: [press(52), lift(56)]
  }),
  shot(
    'ImageGeneration-gallery-pixels-organic',
    'Image generation',
    '加载中的有机像素逐渐显露图像',
    129,
    {
      cues: [[21, { method: 'triggerReveal', options: { hold: 'manual' } }]]
    }
  )
];

export function inputAt(shot, frame) {
  const event = shot.cues?.find(([at]) => at === frame)?.[1] ?? {};
  if (!shot.path) return event;
  let [last, ...next] = shot.path;
  for (const end of next) {
    if (end[0] >= frame) {
      const t = (frame - last[0]) / (end[0] - last[0]);
      const s = t * t * (3 - 2 * t);
      return { ...event, pointer: [last[1] + (end[1] - last[1]) * s, last[2] + (end[2] - last[2]) * s] };
    }
    last = end;
  }
  return { ...event, pointer: last.slice(1) };
}
