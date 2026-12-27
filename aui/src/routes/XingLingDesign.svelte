<script lang="ts">
  import { xingLingMotifs, xingLingStates, type XingLingMotif, type XingLingState } from '#lib';

  let { motif, state = 'default' }: { motif?: XingLingMotif; state?: XingLingState } = $props();
  const actions = {
    default: '目光会跟着指针移动，点击星灵，它会轻轻跃起。',
    working: '星灵连续轻跳，落下时身体稍稍压扁，再弹回原形。',
    sleeping: '双眼合拢，呼吸放慢，头会偶尔轻轻一点。',
    thinking: '星灵抬眼望向右上方，三颗光点依次亮起。',
    tool: '视线聚焦，光点加速绕行。工具结束后，星灵随回复进度切换动作。',
    waiting: '星灵歪头等你确认，额角亮起两道短光，配饰放慢。',
    listening: '两侧的声波向内收拢，星灵侧头聆听。',
    speaking: '两侧音柱交替起伏，星灵跟着说话的节奏轻轻伸展。',
    streaming: '视线沿着文字移动，右侧依次划出三条短线。'
  } satisfies Record<XingLingState, string>;
  const label = $derived(xingLingStates.find(([id]) => id === state)?.[1]);

  const ornaments = {
    plain: '只保留四瓣轮廓和双眼，小尺寸也能看清视线。',
    halo: '两颗光点沿倾斜的光环绕过身体，从背后回到身前。',
    quantum: '三束微光绕着星灵聚散，身后的光点逐颗淡去。',
    entangled: '两颗光点沿交叉的轨道反向穿行，时而相遇，时而隐入身后。',
    superposition: '两层半透明的轮廓向两侧错开再靠拢，中央的双眼始终清晰。'
  } satisfies Record<XingLingMotif, string>;
</script>

<section class={['design', { summary: motif !== undefined }]} id="design">
  {#if motif}
    <h2>星灵系列 <span lang="en">XingLingAvatar</span></h2>
    <p>星灵把四角星的尖端收成圆润的四瓣，清透的亮边和脚下的柔影让它浮在空中。</p>
    <p class="detail" aria-live="polite" aria-atomic="true">
      <strong>{label}</strong>{actions[state]}<br />
      <strong>{xingLingMotifs[motif]}</strong>{ornaments[motif]}
    </p>
  {:else}
    <h2>形象设计</h2>
    <dl>
      <dt>轮廓</dt>
      <dd>把四角星的四个尖端磨圆，在相邻两瓣之间留出浅浅的凹口。即使缩到 32 px，仍能认出星形。</dd>
      <dt>光影</dt>
      <dd>
        高光沿外缘走，颜色从中心向边缘变浅，像一颗透光的玻璃星。身体与椭圆投影之间留出空隙，强化悬浮感。
      </dd>
      <dt>表情</dt>
      <dd>
        脸上只留两枚白色竖眼。指针移动时视线跟随，点击时轻跳，休息时双眼合拢。切换状态时保留同一张脸。
      </dd>
      <dt>配饰</dt>
      <dd>
        光环上的两颗光点沿身体前后绕行。量子只留下光点的尾迹，纠缠让两条轨道交叉，叠加用两层透明轮廓表现分合。切换状态时，光点从原位置继续移动。
      </dd>
      <dt>任务</dt>
      <dd>
        在<a href="/chat?demo=meeting">
          安排会议
        </a>中，星灵先抬眼思考，查找资料时光弧加速，等你选时间或确认邀请时歪头停驻。生成文字时视线左右移动。
      </dd>
      <dt>语音</dt>
      <dd>
        打开<a href="/chat?demo=voice">
          语音对话
        </a>并选择“语音示例”。聆听时声波向内收拢，说话时音柱向两侧展开。动作表示对话阶段，不读取麦克风音量。
      </dd>
    </dl>
  {/if}
</section>

<style>
  .design {
    margin-top: 32px;
    font-size: 14px;
    line-height: 1.78;
    color: var(--label);
  }
  .summary {
    margin-top: 22px;
  }
  h2,
  dt,
  strong {
    color: var(--text);
  }
  h2 {
    display: flex;
    gap: 10px;
    align-items: baseline;
    flex-wrap: wrap;
    font-size: 20px;
    line-height: 1.4;
    font-weight: 580;
  }
  .summary h2 {
    font-size: 17px;
  }
  span {
    color: var(--muted);
    font-size: 13px;
    font-weight: 450;
  }
  p {
    margin: 8px 0 0;
  }
  a {
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .detail {
    color: var(--muted);
    font-size: 13px;
  }
  strong,
  dt {
    font-weight: 540;
  }
  strong {
    margin-right: 10px;
  }
  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 12px 24px;
    margin: 16px 0 0;
    max-width: 72ch;
    font-size: 15px;
  }
  dd {
    margin: 0;
  }
  @media (max-width: 540px) {
    dl {
      gap: 12px;
      font-size: 14px;
    }
  }
</style>
