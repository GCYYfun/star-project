import { pulseStyle, diagonalSource, diagonalStyle, type Settings, type Slug } from './catalog.js';

function example(names: string, markup: string, setup = '') {
  return `<script lang="ts">
  import { ${names} } from 'aui';${setup ? '\n  ' + setup : ''}
</script>

${markup}`;
}

export function exampleFor(slug: Slug, s: Settings): string {
  switch (slug) {
    case 'border-beam': {
      if (s.beamScene !== 'input') {
        const card = s.beamScene === 'card';
        return example(
          'BorderBeamDemo',
          `<BorderBeamDemo size="${s.size}" look="${s.look}" colorVariant="${s.color}"
  strength={${s.strength}} duration={${s.duration}}${s.size === 'pulse-outside' ? `\n  style="${pulseStyle}"` : ''}${card ? ' card {active}' : ''} />${card ? "\n<button onclick={() => active = !active}>{active ? '关闭边光' : '开启边光'}</button>" : ''}`,
          card ? 'let active = $state(false);' : ''
        );
      }
      const host =
        s.size === 'sm'
          ? '<button style="padding: 14px 28px; border-radius: 32px">生成</button>'
          : s.size === 'line'
            ? '<input placeholder="Search" style="padding: 16px; border-radius: 32px" />'
            : '<textarea placeholder="Build anything…" style="padding: 18px; border-radius: 22px"></textarea>';
      return example(
        'BorderBeam',
        `<BorderBeam size="${s.size}" look="${s.look}" colorVariant="${s.color}"
  strength={${s.strength}} duration={${s.duration}}${s.size === 'pulse-outside' ? `\n  style="${pulseStyle}"` : ''}>
  ${host}
</BorderBeam>`
      );
    }
    case 'thinking-orbs':
      if (s.orbLabel)
        return example(
          'ThinkingOrbLabel',
          `<ThinkingOrbLabel state="${s.orb}" dots={${s.dots}} speed={${s.speed}} gravity={${s.gravity}} />`
        );
      return example(
        'ThinkingOrb',
        `<ThinkingOrb state="${s.orb}" size={${s.orbSize}}
  dots={${s.dots}} speed={${s.speed}} gravity={${s.gravity}} />`
      );
    case 'gooey': {
      const surface = `blur={${s.blur}} contrast={${s.contrast}}`;
      if (s.effect === 'morph')
        return example(
          'LiquidMenu',
          `<LiquidMenu ${surface} onPick={(index) => selected = labels[index]} />
<p>{selected}</p>`,
          "const labels = ['文件', '图片', '文件夹'];\n  let selected = $state('');"
        );
      if (s.effect === 'move')
        return example(
          'LiquidSlider',
          `<LiquidSlider ${surface} bind:value />
<output>{Math.round(value)}%</output>`,
          'let value = $state(84 / 188 * 100);'
        );
      if (s.effect === 'bend')
        return example(
          'LiquidCard',
          `<LiquidCard ${surface} title="Gooey Project" detail="45 files" />`
        );
      return example(
        'LiquidImages',
        `<LiquidImages images={['/images/melt-a.jpg', '/images/melt-b.jpg']} alt={['红花与眼睛', '霓虹灯下的人像']}
  melt={{ blur: ${s.meltBlur}, contrast: ${s.meltContrast} }} />`
      );
    }
    case 'voice':
      return example(
        'VoiceBeamDemo',
        `<VoiceBeamDemo type="${s.voice}" look="${s.look}" theme="auto"
  colorVariant="${s.color}" processing={${s.processing}}
  level={${s.level}} strength={${s.strength}} />`
      );
    case 'voice-ring': {
      if (s.ringGroup) return example('VoiceRingDemo', `<VoiceRingDemo level={${s.level}} />`);
      const tag = ['ring', 'mono'].includes(s.ring) ? 'VoiceRing' : 'VoiceOrb';
      return example(
        tag + ', voiceDemoLevel',
        `<${tag} type="${s.ring}" state="${s.status}" size={240}
  level={() => ${s.level} * voiceDemoLevel(performance.now()/1000)}${s.emotion ? ' emotion="' + s.emotion + '"' : ''}${s.angle ? ' direction={' + s.angle + ' / 90}' : ''}${s.hoverRing ? ' hoverBend' : ''} />`
      );
    }
    case 'distortion-waves':
      if (s.waveScene === 'showcase')
        return example(
          'DistortionWaveDemo',
          `<DistortionWaveDemo type="${s.wave}" palette="${s.palette}"
  scale={${s.scale}} autoPlay={${s.loopWave || s.wave === 'horizontal'}} />`
        );
      return example(
        'DistortionWave',
        `<DistortionWave type="${s.wave === 'diagonal' ? 'center' : s.wave}" palette="${s.palette}" scale={${s.scale}}${s.wave === 'diagonal' ? `\n  source={${JSON.stringify(diagonalSource)}}\n  waveStyle={${JSON.stringify(diagonalStyle)}}` : ''}
  {revealed} cornerRadius={26} style="width: 300px; border-radius: 26px">
  <button onclick={() => revealed = true}>确认发送</button>
  {#snippet revealedContent()}
    <button onclick={() => revealed = false}>再发一次</button>
  {/snippet}
</DistortionWave>

<style>
  button { width: 100%; height: 180px; border-radius: 26px; border: 0; cursor: pointer }
</style>`,
        'let revealed = $state(false);'
      );
    case 'bot-avatars':
      if (s.avatarSeries === 'xingling')
        return example(
          'XingLingAvatar',
          `<XingLingAvatar tone="${s.tone}" motif="${s.motif}"
  size={${s.xingLingSize}} state="${s.xingLingState}" speed={${s.speed}} />`
        );
      if (s.avatarScene !== 'single')
        return example('BotAvatarDemo', `<BotAvatarDemo variant="${s.avatarScene}" />`);
      return example(
        'BotAvatar',
        `<BotAvatar type="${s.avatar}" state="${s.pose}" size={${s.avatarSize}}
  shading="${s.shading}" face="${s.face}" speed={${s.speed}}
  hat="${s.hat}" glasses="${s.glasses}" headphones={${s.headphones}} bowTie={${s.bowTie}} />`
      );
    case 'liquid-metal': {
      const attrs = `preset="${s.material}" strength={${s.strength}}`;
      if (s.metal !== 'button') {
        const button = s.metal === 'circle' || s.metal === 'composer';
        const extras =
          s.metal === 'badge'
            ? ''
            : `\n  reflection={${s.reflection}} glow={${s.glow}}${button ? ' bend={' + s.bend + '} bind:value' : ''}`;
        return example(
          'MetalFxDemo',
          `<MetalFxDemo variant="${s.metal}" ${attrs}${extras} />`,
          button ? "let value=$state('');" : ''
        );
      }
      return example(
        'MetalFx',
        `<MetalFx variant="button" ${attrs} bend={${s.bend}} innerShadow disableGlow={${!s.glow}}>
  <button style="width:178px;height:58px;border-radius:44px" aria-pressed={selected}
    onclick={() => selected = !selected}>{selected ? 'Selected' : 'Generate'}</button>
</MetalFx>`,
        'let selected=$state(false);'
      );
    }
    case 'image-generation':
      return example(
        'ImageGeneration',
        `<ImageGeneration preset="${s.image}" pixelScale={${s.scale}} strength={${s.strength}} cardBg="#1b1b1b"
  ${s.scene === 'reference' ? `theme="dark" images={['/images/gen-1.jpg','/images/gen-2.jpg','/images/gen-3.jpg']} alt="示例图片"` : `images="/${s.scene}.svg" alt="${s.scene === 'mountains' ? '雪山上的月光' : '夕阳下的沙丘'}"`}
  ${s.autoReveal ? 'autoReveal' : 'bind:this={image} onCycle={e => phase=e.phase}'} borderRadius={20}>
  <div style="width: 280px; height: 280px"></div>
</ImageGeneration>${
          s.autoReveal
            ? ''
            : `
<button onclick={() => image?.isImageActive() ? image.triggerHide() : image?.triggerReveal({hold:"manual"})}>显示或隐藏</button>
<button disabled={phase!=='visible' && phase!=='reveal'}
  onclick={() => image?.triggerRegenerate({durationMs:3000})}>重新生成</button>`
        }`,
        s.autoReveal ? '' : "let image=$state<ImageGeneration>();\n  let phase=$state('idle');"
      );
    case 'magnetic-ui':
      if (s.showcase) return example('MagneticUIDemo', '<MagneticUIDemo />');
      return example(
        'MagneticUI',
        `<MagneticUI polarity="${s.polarity}" angle={${s.angle}}
  x={${s.x}} y={${s.y}} strength={${s.strength}} />`
      );
    case 'voice-position':
      if (s.showcase) return example('VoicePositionDemo', '<VoicePositionDemo />');
      return example(
        'VoicePosition',
        `<VoicePosition angle={${s.angle}} distance={${s.distance}} level={${s.level}} />`
      );
    case 'mood-recognition':
      if (s.showcase) return example('MoodRecognitionDemo', '<MoodRecognitionDemo />');
      return example(
        'MoodRecognition',
        `<MoodRecognition mood="${s.mood}" score={${s.score}}
  x={${s.x}} y={${s.y}} />`
      );
  }
}

export const notes: Record<Slug, string> = {
  'border-beam': '边光自动读取第一个子元素的圆角。容器大小变化时，光带会跟着调整。',
  'thinking-orbs': '三档尺寸各有独立的粒子数和点径。用 state 对接任务进度。',
  gooey:
    '展开菜单、拖动滑块和卡片，或将两张图片拖到一起。可用方向键调整位置。自己组合时使用 Liquid 和 LiquidItem。',
  voice:
    '默认用模拟音量演示。实际接入时可用 stream 传入音频流，或直接用 level 传入 0 到 1 的值。处理中扫光由 AUI 通过 motion 实现。',
  'voice-ring': '聆听和说话时响应音量与方向，空闲和处理中会自动收拢。情绪颜色来自传入的数值。',
  'distortion-waves':
    '纵向从确认按钮出发，中心扩散从徽章出发，横向提示自动循环，斜向从文档左上角出发。选择「语音消息」查看如何将 revealed 绑定到应用状态。',
  'bot-avatars': '在头像周围移动指针，或点击头像让它跳起来。使用 seed 固定不同实例的动作节奏。',
  'liquid-metal':
    '可为按钮、文字和徽章使用不同的材质。按钮和圆形支持指针形变。缺少 WebGL 2 时保留原始内容。',
  'image-generation': '把示例中的图片路径替换为自己的资源。组件负责加载反馈和显影，图片由应用提供。',
  'magnetic-ui':
    '按住鼠标、触屏拖动或使用方向键，松开后控件回弹。调整参数可切换到手动模式，x 和 y 的范围是 0 到 1。',
  'voice-position':
    '模拟声源按预设路线移动。调整参数可切换到手动模式，正前方为 0°，左侧为负，右侧为正，距离按米传入。',
  'mood-recognition':
    '按预设轨迹演示结账过程，不采集或分析真实用户行为。调整参数可手动指定情绪、分值和位置。'
};
