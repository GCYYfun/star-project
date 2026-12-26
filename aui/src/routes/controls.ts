import { botAvatarPresets, botAvatarTypes } from '#lib';
import type { Settings, Slug } from './catalog.js';

type Value = Settings[keyof Settings];
type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type Choice = {
  kind: 'choice';
  key: keyof Settings;
  label: string;
  items: readonly (readonly [Value, string, string?])[];
};
type Slider = {
  kind: 'slider';
  key: NumericKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
};
type Control = Choice | Slider;
function options<K extends keyof Settings>(
  key: K,
  label: string,
  items: readonly (readonly [Settings[K], string, string?])[]
): Choice {
  return { key, kind: 'choice', label, items };
}
function range(key: NumericKey, label: string, min = 0, max = 1, step = 0.01, unit = ''): Slider {
  return { key, kind: 'slider', label, min, max, step, unit };
}
const look = options('look', '外观', [
  ['glow', '柔光'],
  ['dither', '像素']
]);
const colors = options('color', '配色', [
  ['colorful', '彩色', 'conic-gradient(#ffc265,#ff90ad,#b199ee,#73ccf8,#81dc9a,#ffc265)'],
  ['mono', '单色', '#c1c1c1'],
  ['ocean', '海洋', '#79acff'],
  ['sunset', '落日', '#fb9069'],
  ['forest', '森林', '#64cc90'],
  ['candy', '糖果', '#ec82be'],
  ['ice', '冰蓝', '#91e0ee'],
  ['gold', '金色', '#e4c172']
]);
const speed = range('speed', '速度', 0.15, 2.5, 0.05, '×');
const strength = range('strength', '强度');
const level = range('level', '音量');
const position = [range('x', '水平位置'), range('y', '垂直位置')];
const presets = options('material', '材质', [
  ['chromatic', '彩色铬'],
  ['silver', '银'],
  ['gold', '金']
]);

export function controls(slug: Slug, s: Settings): Control[] {
  switch (slug) {
    case 'border-beam':
      return [
        options('beamScene', '示例', [
          ['examples', '原版示例'],
          ['card', '演示卡片'],
          ['input', '可输入']
        ]),
        options('size', '形态', [
          ['md', '卡片'],
          ['sm', '按钮'],
          ['line', '底线'],
          ['pulse-inner', '内脉冲'],
          ['pulse-outside', '外脉冲']
        ]),
        look,
        colors,
        strength,
        range('duration', '周期', 0.6, 6, 0.01, 's')
      ];
    case 'thinking-orbs':
      return [
        options('orbLabel', '展示方式', [
          [false, '粒子球'],
          [true, '状态标签']
        ]),
        options('orb', '状态', [
          ['working', '工作'],
          ['searching', '搜索'],
          ['solving', '求解'],
          ['listening', '聆听'],
          ['connecting', '连接'],
          ['weaving', '编织'],
          ['composing', '撰写'],
          ['breathing', '呼吸'],
          ['shaping', '塑形']
        ]),
        options('gravity', '光标吸引', [
          [false, '关闭'],
          [true, '开启']
        ]),
        ...(s.orbLabel
          ? []
          : [
              options('orbSize', '预设尺寸', [
                [20, '20 px'],
                [32, '32 px'],
                [64, '64 px']
              ])
            ]),
        speed,
        range('dots', '粒子密度', 0.25, 2, 0.05, '×')
      ];
    case 'gooey':
      return [
        options('effect', '效果', [
          ['morph', '融合'],
          ['move', '移动'],
          ['bend', '弯曲'],
          ['melt', '图片融化']
        ]),
        range(s.effect === 'melt' ? 'meltBlur' : 'blur', '模糊半径', 0, 16, 0.5, 'px'),
        range(s.effect === 'melt' ? 'meltContrast' : 'contrast', '对比度', 4, 40, 1)
      ];
    case 'voice':
      return [
        options('voice', '容器', [
          ['default', '标准'],
          ['pill', '胶囊'],
          ['mobile', '移动端']
        ]),
        options('processing', '状态', [
          [false, '聆听'],
          [true, '处理中']
        ]),
        look,
        colors,
        level,
        strength
      ];
    case 'voice-ring': {
      const group = options('ringGroup', '展示方式', [
        [false, '单个'],
        [true, '状态对照']
      ]);
      if (s.ringGroup) return [group, level];
      return [
        group,
        options('ring', '形态', [
          ['ring', '彩环'],
          ['mono', '单色环'],
          ['orbit', '轨道'],
          ['sash', '飘带'],
          ['signal', '信号'],
          ['swell', '波涌'],
          ['pixel', '像素']
        ]),
        options('status', '状态', [
          ['idle', '空闲'],
          ['listening', '聆听'],
          ['speaking', '说话'],
          ['processing', '处理中']
        ]),
        options('emotion', '情绪着色', [
          [null, '默认'],
          ['calm', '平静'],
          ['positive', '积极'],
          ['negative', '消极']
        ]),
        level,
        range('angle', '声源方向', -90, 90, 1, '°'),
        options('hoverRing', '悬停弯曲', [
          [false, '关闭'],
          [true, '开启']
        ])
      ];
    }
    case 'distortion-waves':
      return [
        options('waveScene', '示例', [
          ['showcase', '原版场景'],
          ['message', '语音消息']
        ]),
        options('wave', '波纹方向', [
          ['vertical', '纵向'],
          ['horizontal', '横向'],
          ['center', '中心扩散'],
          ['diagonal', '斜向']
        ]),
        ...(s.waveScene === 'showcase' && s.wave !== 'horizontal'
          ? [
              options('loopWave', '触发方式', [
                [false, '点击按钮'],
                [true, '循环播放']
              ])
            ]
          : []),
        options('palette', '配色', [
          ['colorful', '彩色'],
          ['green', '绿色'],
          ['ocean', '海洋'],
          ['sunset', '落日'],
          ['mono', '单色']
        ]),
        range('scale', '波纹大小', 0.5, 1.8, 0.05, '×')
      ];
    case 'bot-avatars':
      return [
        options('avatarScene', '展示方式', [
          ['single', '单个'],
          ['team', '组合'],
          ['roster', '列表'],
          ['chat', '对话']
        ]),
        options('avatarSize', '头像尺寸', [
          [32, '32 px'],
          [64, '64 px'],
          [96, '96 px'],
          [144, '144 px']
        ]),
        options('pose', '状态', [
          ['default', '待机'],
          ['working', '工作'],
          ['sleeping', '睡眠']
        ]),
        options(
          'avatar',
          '造型',
          botAvatarTypes.map((t) => [t, botAvatarPresets[t].label, botAvatarPresets[t].color] as const)
        ),
        options('shading', '材质', [
          ['plastic', '塑料'],
          ['fabric', '绒毛'],
          ['flat', '平面'],
          ['smooth', '柔和'],
          ['crisp', '清晰']
        ]),
        options('face', '面部', [
          ['eyes', '眼睛'],
          ['mouth', '眼睛和嘴']
        ]),
        options('hat', '帽子', [
          ['none', '无'],
          ['beret', '贝雷帽'],
          ['beanie', '毛线帽'],
          ['party', '派对帽'],
          ['crown', '皇冠']
        ]),
        options('glasses', '眼镜', [
          ['none', '无'],
          ['round', '圆框'],
          ['square', '方框'],
          ['shades', '墨镜']
        ]),
        options('headphones', '耳机', [
          [false, '关'],
          [true, '开']
        ]),
        options('bowTie', '领结', [
          [false, '关'],
          [true, '开']
        ]),
        speed
      ];
    case 'liquid-metal':
      return [
        options('metal', '元素', [
          ['circle', '圆形'],
          ['text', '文字'],
          ['composer', '输入栏'],
          ['badge', '徽章'],
          ['button', '按钮']
        ]),
        presets,
        strength,
        ...(s.metal === 'circle' || s.metal === 'text' || s.metal === 'composer'
          ? [
              options('reflection', '邻近反射', [
                [true, '开启'],
                [false, '关闭']
              ])
            ]
          : []),
        ...(s.metal === 'badge'
          ? []
          : [
              options('glow', '辉光', [
                [true, '开启'],
                [false, '关闭']
              ])
            ]),
        ...(['button', 'circle', 'composer'].includes(s.metal)
          ? [
              options('bend', '悬停形变', [
                [true, '开启'],
                [false, '关闭']
              ])
            ]
          : [])
      ];
    case 'image-generation':
      return [
        options('image', '显影预设', [
          ['pixels-organic', '有机像素'],
          ['pixels-mechanic', '机械像素'],
          ['sweep-gradient', '渐变扫光']
        ]),
        options('autoReveal', '显影时机', [
          [true, '自动循环'],
          [false, '手动控制']
        ]),
        strength,
        options('scene', '目标图片', [
          ['reference', '原版图集'],
          ['mountains', '雪山'],
          ['dunes', '沙丘']
        ]),
        ...(s.image === 'sweep-gradient' ? [] : [range('scale', '像素大小', 0.45, 2, 0.05, '×')])
      ];
    case 'magnetic-ui':
      return [
        options('showcase', '演示方式', [
          [true, '拖动演示'],
          [false, '手动调参']
        ]),
        options('polarity', '朝左磁极', [
          ['north', '北极 N'],
          ['south', '南极 S']
        ]),
        ...position,
        range('angle', '角度', -180, 180, 1, '°'),
        strength
      ];
    case 'voice-position':
      return [
        options('showcase', '演示方式', [
          [true, '自动演示'],
          [false, '手动调参']
        ]),
        options('angle', '声源方向', [
          [-62, '左侧'],
          [0, '正前方'],
          [58, '右侧']
        ]),
        range('distance', '距离', 0.1, 1.1, 0.05, 'm'),
        level
      ];
    case 'mood-recognition':
      return [
        options('showcase', '演示方式', [
          [true, '自动演示'],
          [false, '手动调参']
        ]),
        options('mood', '情绪状态', [
          ['neutral', '平静'],
          ['confused', '困惑'],
          ['lost', '迷失'],
          ['frustrated', '受挫'],
          ['away', '离开']
        ]),
        range('score', '分值'),
        ...position
      ];
  }
}
