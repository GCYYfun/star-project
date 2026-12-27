<script lang="ts">
  import { xingLingMotifs, type XingLingMotif } from '#lib';

  let { motif }: { motif?: XingLingMotif } = $props();

  const ornaments = {
    plain: '只保留四瓣轮廓和双眼，小尺寸也能看清视线。',
    halo: '一圈微微倾斜的光浮在头顶，随呼吸轻轻起伏。',
    quantum: '三组光点沿轮廓外侧绕行，点状尾迹勾出各自的轨道。',
    entangled: '两道轨迹在身前交叉，绕到背后时隐去，形成环抱感。',
    superposition: '两层半透明的轮廓向两侧错开再靠拢，中央的双眼始终清晰。'
  } satisfies Record<XingLingMotif, string>;
</script>

<section class={['design', { summary: motif !== undefined }]} id="design">
  {#if motif}
    <h2>星灵系列 <span lang="en">XingLingAvatar</span></h2>
    <p>
      星灵把四角星的尖端收成圆润的四瓣。清透的亮边和脚下的柔影让它看起来浮在空中。脸上只留一双白色竖眼，目光会跟着指针移动。
    </p>
    <p class="detail" aria-live="polite" aria-atomic="true">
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
        光环、量子、纠缠和叠加分别用悬浮的光圈、绕行的光点、交叉的轨迹和错开的轮廓表现。它们围绕身体运动，给双眼留出空间。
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
