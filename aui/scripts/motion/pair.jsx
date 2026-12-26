// Loaded in separate pages so global drivers, pointer listeners and GPU state
// cannot cross between the baseline and the port. Both receive identical inputs.
import React, { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { mount, tick } from 'svelte';
import Pair from './Pair.svelte';
import { ThinkingOrb } from '@original/thinking-orbs/src/index.ts';
import { BotAvatar } from '@original/bot-avatars/src/index.ts';
import { VoiceOrb, VoiceRing } from '@original/voice-ring/src/index.ts';
import { BorderBeam } from '@original/border-beam/src/index.ts';
import { PhoneExample, ChatExample } from '@home/voice.tsx';
import { RecordingPill, demoGetter } from '@home/examples/voice-mocks.tsx';
import {
  ChatInputMock,
  MockChatInput,
  MockSearchBar,
  MockIconButton
} from '@home/examples/beam-mocks.tsx';
import { RingExamples } from '@home/voice-ring.tsx';
import { Status } from '@home/orbs.tsx';
import { Team } from '@home/avatars.tsx';
import { BotChat, BotRoster } from '@home/examples/avatars-mocks.tsx';
import { WaveVariant } from '@home/distortion-waves/Components.tsx';
import {
  MorphDemo,
  MoveDemo,
  BendDemo,
  MeltDemo,
  GOOEY_EXAMPLE_DEFAULTS as gooey
} from '@home/studio/gooey.tsx';
import { Liquid } from '@original/liquid-gooey/src/index.ts';
import { VoiceBeam } from '@original/voice-glow/src/index.ts';
import { WaveController as LocalController } from '../../src/lib/engines/distortion-waves/controller.ts';
import {
  DistortionWave,
  WaveController as ReferenceController
} from '@original/distortion-waves/src/index.ts';
import { loadImage as warmOriginal } from '@original/img-fx/src/engine/reveal.ts';
import { loadImage as warmPort } from '../../src/lib/engines/img-fx/engine/reveal.ts';
import { ImageGeneration } from '@original/img-fx/src/index.ts';
import { StageV2 } from '@home/metal.tsx';
import { MetalExamplesV2 } from '@home/examples/metal-examples-v2.tsx';
import {
  MetalFx,
  MetalText,
  MetalBadge,
  useMetalBend,
  setCursorLightConfig
} from '@original/metal-fx/src/index.ts';

const reference = {
  ThinkingOrb,
  BotAvatar,
  VoiceOrb,
  VoiceRing,
  BorderBeam,
  Liquid,
  VoiceBeam,
  DistortionWave,
  ImageGeneration,
  MetalFx,
  MetalText,
  MetalBadge
};
window.React = React;

function BentMetal({ bend, ...props }) {
  const root = React.useRef(null);
  useMetalBend(root);
  return <MetalFx {...props} ref={root} />;
}
// The mock exposes onClose and closed to hosts. Exercise those props
// together so the real input, icon swap and liquid merge stay in place.
function VoiceControls({ look, theme = 'dark' }) {
  const [closed, setClosed] = React.useState(false);
  return (
    <div className="voice-fit">
      <VoiceBeam
        type="default"
        scale={1}
        look={look}
        level={demoGetter}
        paused={closed}
        theme={theme}
        pixelMagnet={0}
      >
        <ChatInputMock listening={!closed} closed={closed} onClose={() => setClosed((v) => !v)} />
      </VoiceBeam>
    </div>
  );
}
function sample(kind, config, ref) {
  const Component = kind === 'MetalFx' && config.bend ? BentMetal : reference[kind];
  if (kind === 'MetalFxDemo') {
    if (['circle', 'text'].includes(config.variant))
      return (
        <StageV2
          type={config.variant}
          paused={config.paused ?? false}
          disableGlow={config.glow === false}
          disableReflection={config.reflection === false}
        />
      );
    return <MetalExamplesV2 strength={0.9} />;
  }
  if (kind === 'VoiceBeamDemo') {
    if (config.interactive) return <VoiceControls look={config.look} theme={config.theme} />;
    if (config.type === 'mobile') return <PhoneExample />;
    if (config.type === 'pill')
      return (
        <VoiceBeam type="pill" theme={config.theme ?? 'dark'} level={demoGetter} pixelMagnet={0}>
          <RecordingPill running paused={false} resetKey={0} />
        </VoiceBeam>
      );
    if (config.look === 'dither') return <ChatExample />;
    return (
      <div className="voice-fit">
        <VoiceBeam type="default" theme={config.theme ?? 'dark'} level={demoGetter} pixelMagnet={0}>
          <ChatInputMock listening />
        </VoiceBeam>
      </div>
    );
  }
  if (kind === 'VoiceRingDemo') return <RingExamples />;
  if (kind === 'ThinkingOrbLabel') return <Status which={config.state} />;
  if (kind === 'BotAvatarDemo')
    return config.variant === 'chat' ? (
      <BotChat />
    ) : config.variant === 'roster' ? (
      <BotRoster />
    ) : (
      <Team />
    );
  if (kind === 'BorderBeamDemo') {
    const { card, size, ...props } = config;
    if (props.style)
      props.style = Object.fromEntries(props.style.split(';').map((value) => value.split(':')));
    // beam.tsx keeps the three-line playground card private.
    return (
      <BorderBeam
        {...props}
        size={size}
        theme="dark"
        borderRadius={!card && size === 'line' ? 20 : undefined}
      >
        {card ? (
          <div className="beam-card">
            <div className="beam-card-line beam-card-line--title" />
            <div className="beam-card-line" />
            <div className="beam-card-line beam-card-line--short" />
          </div>
        ) : size === 'sm' ? (
          <MockIconButton />
        ) : size === 'line' ? (
          <MockSearchBar />
        ) : (
          <MockChatInput />
        )}
      </BorderBeam>
    );
  }
  if (kind === 'DistortionWaveDemo') {
    const which = { vertical: 'send', horizontal: 'toast', center: 'credits', diagonal: 'doc' }[
      config.type
    ];
    return <WaveVariant which={which} playing={config.autoPlay} lean={false} />;
  }
  if (kind === 'LiquidMenu')
    return <MorphDemo group={gooey.group} knobs={gooey.morph} theme={config.theme} />;
  if (kind === 'LiquidSlider')
    return <MoveDemo group={gooey.group} knobs={gooey.move} theme={config.theme} />;
  if (kind === 'LiquidCard')
    return <BendDemo group={gooey.group} knobs={gooey.bend} theme={config.theme} />;
  if (kind === 'LiquidImages') return <MeltDemo melt={config.melt} />;
  if (kind === 'Liquid') {
    const { items, ...props } = config;
    return (
      <Liquid {...props} className="pool">
        {items.map((item, index) => (
          <Liquid.Item key={index} {...item.params}>
            {item.image ? (
              <img src={item.image} className="blob" alt="" style={{ transform: item.transform }} />
            ) : (
              <button className="blob" style={{ transform: item.transform }} aria-label="blob" />
            )}
          </Liquid.Item>
        ))}
      </Liquid>
    );
  }
  if (kind === 'DistortionWave')
    return (
      <DistortionWave ref={ref} {...config} revealedContent={<button className="host blue">To</button>}>
        <button className="host">From</button>
      </DistortionWave>
    );
  if (kind === 'ImageGeneration')
    return (
      <Component {...config} ref={ref}>
        <div className="host transparent" />
      </Component>
    );
  if (['BorderBeam', 'VoiceBeam', 'MetalFx'].includes(kind))
    return (
      <Component {...config}>
        <button className={kind === 'MetalFx' ? 'host transparent' : 'host'}>Sample</button>
      </Component>
    );
  if (['MetalText', 'MetalBadge'].includes(kind)) return <Component {...config}>Metal</Component>;
  return <Component {...config} />;
}

// A local deterministic image pool exercises the real loader and cross-fades.
async function picture(second) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 196;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 320, 196);
  const colors = second ? ['#fe9960', '#fd3f30', '#45061b'] : ['#6ce0de', '#334fad', '#261635'];
  colors.forEach((color, index) => gradient.addColorStop(index / 2, color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 320, 196);
  ctx.fillStyle = '#ffffffa0';
  ctx.beginPath();
  ctx.arc(second ? 90 : 210, 96, 70, 0, Math.PI * 2);
  ctx.fill();
  const image = new Image();
  image.src = canvas.toDataURL();
  await image.decode();
  return image.src;
}

window.stage = async ({ kind, props, original }) => {
  const target = document.querySelector('main');
  const ref = createRef();
  let demoController;
  if (kind === 'DistortionWaveDemo') {
    // The reference wrapper keeps its wave private. Observe the exported
    // controller on update without changing what it sees or when it runs.
    const prototype = (original ? ReferenceController : LocalController).prototype;
    const update = prototype.update;
    prototype.update = function (options) {
      demoController = this;
      return update.call(this, options);
    };
    window.warmDemo = async () => {
      await Promise.all([...document.images].map((img) => img.decode()));
      // Keep asynchronous DOM rasterisation out of the playback timeline.
      const ready = () =>
        [demoController?.debug.content, demoController?.debug.revealed].every(
          (slot) => slot?.ready && !slot.busy && !slot.stale
        );
      for (let i = 0; i < 24 && !ready(); i++) {
        await window.present();
        if (demoController) await demoController.prepare();
      }
      if (!ready()) throw Error('wave surfaces did not become ready');
    };
  }
  if (original && kind === 'MetalFxDemo') setCursorLightConfig({ cursor: false });
  const root = original && createRoot(target);
  const events = [];
  const levels = [];
  const pictures =
    kind === 'ImageGeneration' && props.images
      ? props.images
      : await Promise.all([picture(false), picture(true)]);
  if (kind === 'ImageGeneration') await Promise.all(pictures.map(original ? warmOriginal : warmPort));
  const record = (...values) => events.push([performance.now(), ...values]);
  const gooeyControl = /^Liquid.+/.test(kind);
  const controlSelector = ['pm-btn', 'sl-thumb', 'dgc-card', 'mp-card']
    .flatMap((c) => ['.' + c, '.aui-' + c])
    .join(',');
  const items = () => [...target.querySelectorAll(controlSelector)];
  function hitOf(node) {
    if (kind === 'BotAvatarDemo')
      return node
        ?.closest('.ex-avatars-seat,.mock-bots-row')
        ?.querySelector('.ex-avatars-name,.mock-bots-name')
        ?.textContent.trim();
    if (gooeyControl) return items().indexOf(node?.closest(controlSelector));
    // innerText forces layout during click. A measurement between :active
    // and the component's press handler can interrupt the CSS transition.
    return node?.closest('button')?.textContent?.trim();
  }
  target.addEventListener('click', (e) => record('click', hitOf(e.target) ?? 'outside'), {
    capture: true
  });
  const config = { ...props };
  if (['VoiceBeam', 'BorderBeam', 'BorderBeamDemo'].includes(kind))
    Object.assign(config, {
      onActivate: () => record('active'),
      onDeactivate: () => record('inactive')
    });
  if (['VoiceBeam', 'VoiceOrb', 'VoiceRing'].includes(kind))
    config.onLevel = (v) => levels.push([performance.now(), Math.round(v * 1e6) / 1e6]);
  if (kind === 'DistortionWave') config.onFinish = (visible) => record('finish', visible);
  if (kind === 'ImageGeneration')
    Object.assign(config, {
      images: pictures,
      onCycle: (e) => record(e.phase, pictures.indexOf(e.src))
    });
  let instance,
    draws = 0,
    seed = 239;
  Math.random = () => {
    draws++;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function render() {
    const native = { ...config };
    if (kind === 'Liquid')
      native.items = config.items.map(({ x = 0, y = 0, scale = 1, ...rest }, i) => {
        const effect = rest.effect;
        const observed = (effect && effect !== 'morph') || rest.observe || rest.dissolve != null;
        return {
          params: observed ? rest : { ...rest, x, y, scale },
          image: effect === 'melt' ? pictures[i] : null,
          transform: observed ? 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')' : undefined
        };
      });
    if (original) flushSync(() => root.render(sample(kind, native, ref)));
    else if (!instance) instance = mount(Pair, { target, props: { kind, initial: native } });
    else instance.patch(native);
  }
  window.change = async (update) => {
    Object.assign(config, update);
    render();
    await tick();
  };
  window.call = async ([method, options]) => {
    const api = original ? ref.current : instance.handle();
    const promise = api[method](options);
    if (promise?.then) promise.then(() => record(method));
    await tick();
  };
  window.read = () => {
    const api = original ? ref.current : instance?.handle();
    const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const wave = (demoController ?? api?.controller ?? api?.getController?.())?.debug;
    const surface = target.querySelector('.metal-fx-root') ?? target.querySelector('canvas');
    return {
      now: performance.now(),
      draws,
      demo:
        kind === 'DistortionWaveDemo'
          ? {
              button: target.querySelector('.wc-cta,.aui-wc-cta')?.innerText.trim(),
              document: target.querySelector('.wc-doc-heading,.aui-wc-doc-heading')?.textContent,
              source: wave?.source,
              halo: [...target.querySelectorAll('[data-beam]')].map((el) =>
                ['--pulse-glow-sx', '--pulse-glow-sy'].map((c) =>
                  getComputedStyle(el).getPropertyValue(c).trim()
                )
              ),
              badges: [...target.querySelectorAll('canvas[data-dw-live]')].map((el) => [
                el.width,
                el.height
              ]),
              from: target.querySelector('.wc-view,.aui-wc-view,.wc-toast-view,.aui-wc-toast-view')
                ?.parentElement.inert,
              to: target.querySelectorAll('.wc-view,.aui-wc-view,.wc-toast-view,.aui-wc-toast-view')[1]
                ?.parentElement.inert
            }
          : kind === 'MetalFxDemo'
            ? {
                field: target.querySelector('.metal-search input,.mx-chat-input')?.value ?? '',
                mirrors: [...target.querySelectorAll('[data-metal-fx-reflection]')]
                  .filter((el) => el.getClientRects().length > 0)
                  .map((el) => [
                    el.style.maskImage.includes('url('),
                    el.querySelectorAll('canvas').length
                  ]),
                buttons: [...target.querySelectorAll('button')]
                  .filter((el) => el.getClientRects().length > 0)
                  .map((el) => {
                    const r = el.getBoundingClientRect();
                    return [r.x, r.y, r.width, r.height];
                  })
              }
            : kind === 'VoiceBeamDemo'
              ? {
                  controls: [...target.querySelectorAll('.mock-goo-host')].map((el) => [
                    el.hasAttribute('data-closed'),
                    el.hasAttribute('data-goo'),
                    getComputedStyle(el.querySelector('[data-goo-part="mic"]')).transform
                  ]),
                  field: target.querySelector('.mock-vchat-input')?.value,
                  time: target.querySelector('.mock-pill-time')?.textContent,
                  layers: [...target.querySelectorAll('.mock-phone-text')].map((el) =>
                    el.hasAttribute('data-hidden')
                  ),
                  words: [...target.querySelectorAll('.mock-word')].map((el) => {
                    const box = el.getBoundingClientRect();
                    return [el.textContent, box.left, box.top];
                  })
                }
              : kind === 'BotAvatarDemo'
                ? {
                    faces: [...target.querySelectorAll('canvas')].map((el) => el.dataset.state),
                    words: target.querySelectorAll('.t-stream-w.is-in').length,
                    activity: target.querySelector('.t-shimmer')?.textContent
                  }
                : kind === 'ThinkingOrbLabel'
                  ? {
                      label: target.querySelector('.t-shimmer')?.textContent,
                      side: target.querySelector('canvas').width
                    }
                  : undefined,
      events,
      levels,
      hit: hitOf(hit),
      opacity: surface ? getComputedStyle(surface).opacity : undefined,
      animations: document
        .getAnimations()
        .map((a) => [a.transitionProperty ?? a.animationName, a.currentTime]),
      wave: wave && [wave.progress, wave.running, wave.mode, wave.webgl],
      active: api?.isImageActive?.(),
      canvases: [...target.querySelectorAll('canvas')].map((el) => [el.width, el.height]),
      blobs: (gooeyControl ? items() : [...target.querySelectorAll('.blob')]).map((el) => {
        const r = el.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map((x) => Math.round(x * 100) / 100);
      })
    };
  };
  render();
  await tick();
};
