export {
  createAttachmentUploads,
  type AttachmentUpload,
  type AttachmentUploader,
  type AttachmentUploads
} from './attachmentUploads.svelte.js';
export {
  default as InteractiveRenderer,
  type InteractiveRendererProps
} from './interactive/renderer/InteractiveRenderer.svelte';
export {
  default as InteractiveLoading,
  type InteractiveLoadingProps
} from './interactive/renderer/InteractiveLoading.svelte';
export { default as ChatComposer, type ChatComposerProps } from './ChatComposer.svelte';
export { default as CodeResult, type CodeResultProps } from './CodeResult.svelte';
export { default as SourceList, type SourceItem, type SourceListProps } from './SourceList.svelte';
export { default as Dictation, type DictationProps, type DictationStatus } from './Dictation.svelte';
export { default as VoiceMode, type VoiceModeProps, type VoiceModeStatus } from './VoiceMode.svelte';
export { xingLingStates, type XingLingState } from './internal/avatarControls.js';
export { default as XingLingPicker, type XingLingPickerProps } from './XingLingPicker.svelte';
export {
  default as ThinkingLevel,
  thinkingLevels,
  type ReasoningLevel,
  type ThinkingLevelProps
} from './ThinkingLevel.svelte';
export {
  default as XingLingAvatar,
  xingLingMotifs,
  xingLingTones,
  type XingLingTone,
  type XingLingMotif,
  type XingLingAvatarProps
} from './XingLingAvatar.svelte';
export { playText, streamSpeeds, type TextPlaybackOptions } from './playText.js';
export * from './task.js';
export { default as TaskPlan, type TaskPlanProps } from './TaskPlan.svelte';
export { default as ChoiceRequest, type ChoiceRequestProps } from './ChoiceRequest.svelte';
export {
  default as ActionRequest,
  type ActionRequestProps,
  type ActionState
} from './ActionRequest.svelte';
export { default as ToolCall, type ToolCallProps, type ToolCallStatus } from './ToolCall.svelte';
export {
  default as PermissionRequest,
  type PermissionRequestProps,
  type PermissionStatus,
  type PermissionDecision
} from './PermissionRequest.svelte';
export {
  default as StreamingMessage,
  type StreamingMessageProps,
  streamEffects,
  type StreamEffect,
  type StreamStatus
} from './StreamingMessage.svelte';
export {
  default as AgentActivity,
  type AgentActivityProps,
  type AgentPhase
} from './AgentActivity.svelte';

export { default as BorderBeamDemo, type BorderBeamDemoProps } from './showcase/BorderBeamDemo.svelte';
export { default as BorderBeam } from './BorderBeam.svelte';
export type * from './engines/border-beam/types.js';
export { sizePresets, sizeThemePresets, themeColors } from './engines/border-beam/styles.js';
export { DITHER_PRESETS as ditherPresets } from './engines/border-beam/dither/presets.js';
export type { DitherPreset, DitherMood, DitherOptions } from './engines/border-beam/dither/presets.js';

export {
  default as ThinkingOrbLabel,
  type ThinkingOrbLabelProps
} from './showcase/ThinkingOrbLabel.svelte';
export { default as ThinkingOrb } from './ThinkingOrb.svelte';
export type * from './engines/thinking-orbs/types.js';
export { resolvePreset as resolveOrbPreset, STATE_TO_MODE } from './engines/thinking-orbs/presets.js';
export { MODE_FRAMES } from './engines/thinking-orbs/engine/registry.js';
export type { GravityOptions, CursorSprite } from './engines/thinking-orbs/gravity.js';
export type { ModeFrame, ModeOpts, OrbFrame } from './engines/thinking-orbs/engine/index.js';

import LiquidRoot from './Liquid.svelte';
import LiquidItem from './LiquidItem.svelte';
export const Liquid = /* @__PURE__ */ Object.assign(LiquidRoot, { Item: LiquidItem });
export { LiquidItem };
export type { LiquidControlProps } from './liquid/surface.svelte.js';
export { default as LiquidMenu, type LiquidMenuProps } from './liquid/LiquidMenu.svelte';
export { default as LiquidSlider, type LiquidSliderProps } from './liquid/LiquidSlider.svelte';
export { default as LiquidCard, type LiquidCardProps } from './liquid/LiquidCard.svelte';
export { default as LiquidImages, type LiquidImagesProps } from './liquid/LiquidImages.svelte';
export type { LiquidProps } from './Liquid.svelte';
export type * from './engines/liquid-gooey/item.js';
export { IMAGE_MELT_DEFAULTS, type ImageMeltOptions } from './engines/liquid-gooey/imageMelt.js';
export {
  EVOLVE_DEFAULTS,
  MOVE_DEFAULTS,
  type EvolveOptions,
  type MoveOptions
} from './engines/liquid-gooey/observer.js';
export type { Transition, TransitionPreset, SpringConfig } from './engines/liquid-gooey/spring.js';
export type { CornerRadii } from './engines/liquid-gooey/geometry.js';

export {
  default as VoiceBeamDemo,
  type VoiceBeamDemoProps
} from './showcase/voice/VoiceBeamDemo.svelte';
export { default as VoiceBeam } from './VoiceBeam.svelte';
export type * from './engines/voice-glow/types.js';
export type * from './engines/voice-glow/look.js';
export { voicePalettes } from './engines/voice-glow/styles.js';
export {
  voiceDefaults,
  voiceTypePresets,
  resolveVoiceDefaults,
  resolveVoiceStyle
} from './engines/voice-glow/presets.js';
export { default as VoiceRingDemo, type VoiceRingDemoProps } from './showcase/VoiceRingDemo.svelte';
export { default as VoiceRing, type VoiceRingProps, type VoiceRingType } from './VoiceRing.svelte';
export { default as VoiceOrb } from './VoiceOrb.svelte';
export type { VoiceOrbProps, VoiceOrbState } from './engines/voice-ring/types.js';
export { VOICE_ORB_TYPES, type VoiceOrbType } from './engines/voice-ring/engine/registry.js';
export {
  ACCENT_COLORS,
  EMOTION_COLORS,
  type VoiceOrbAccent,
  type VoiceOrbEmotion
} from './engines/voice-ring/emotion.js';
export { VoiceFollower } from './engines/voice-ring/voice.js';
export {
  getAudioContext,
  acquireAnalyser,
  isAudioSupported,
  type AnalyserLease
} from './engines/voice-ring/audio.js';

export { default as DistortionWave, type DistortionWaveProps } from './DistortionWave.svelte';
export {
  default as DistortionWaveDemo,
  type DistortionWaveDemoProps
} from './showcase/wave/DistortionWaveDemo.svelte';
export { WaveController } from './engines/distortion-waves/controller.js';
export type * from './engines/distortion-waves/controller.js';
export {
  PALETTES,
  LIGHT_PALETTES,
  type Palette,
  type PaletteName,
  type WaveStyle,
  type WaveType
} from './engines/distortion-waves/model.js';
export type { CaptureFunction, CaptureRequest, Snapshot } from './engines/distortion-waves/capture.js';

export { default as BotAvatarDemo, type BotAvatarDemoProps } from './showcase/BotAvatarDemo.svelte';
export { default as BotAvatar } from './BotAvatar.svelte';
export { xingLingBot } from './xingLingBot.js';
export type * from './engines/bot-avatars/types.js';
export {
  botAvatarPresets,
  botAvatarTypes,
  botAvatarFaces,
  botAvatarPalette,
  botAvatarStates
} from './engines/bot-avatars/presets.js';
export { SHAPE_PATHS as botAvatarShapes } from './engines/bot-avatars/shapes.js';
export {
  Sim as BotAvatarSim,
  restPose,
  JUMP_DEFAULTS as botAvatarJumpDefaults
} from './engines/bot-avatars/engine.js';

export { default as MetalFxDemo, type MetalFxDemoProps } from './showcase/MetalFxDemo.svelte';
export { default as MetalFx } from './MetalFx.svelte';
export {
  default as MetalText,
  METAL_TEXT_DEFAULTS,
  type TextInnerShadow,
  type MetalTextProps
} from './MetalText.svelte';
export {
  default as MetalBadge,
  METAL_BADGE_DEFAULTS,
  type MetalBadgeCore,
  type MetalBadgeProps
} from './MetalBadge.svelte';
export type * from './engines/metal-fx/types.js';
export { isMetalFxSupported, type MaskFn } from './engines/metal-fx/engine/renderer/core.js';
export { attachMetalBend } from './engines/metal-fx/bend.js';
export { attachMetalTextReflection } from './engines/metal-fx/textReflection.js';
export { BEND_DEFAULTS, type BendConfig } from './engines/metal-fx/engine/bend/config.js';

export { default as ImageGeneration } from './ImageGeneration.svelte';
export type * from './engines/img-fx/types.js';
export { PRESETS as imagePresets } from './engines/img-fx/presets/index.js';

export { default as MagneticUI, type MagneticUIProps } from './MagneticUI.svelte';
export { default as VoicePosition, type VoicePositionProps } from './VoicePosition.svelte';
export {
  default as MoodRecognition,
  type MoodRecognitionProps,
  type Mood
} from './MoodRecognition.svelte';
export { default as MagneticUIDemo } from './showcase/MagneticUIDemo.svelte';
export { default as VoicePositionDemo } from './showcase/VoicePositionDemo.svelte';
export { default as MoodRecognitionDemo } from './showcase/MoodRecognitionDemo.svelte';
export { demoLevel as voiceDemoLevel } from './showcase/speech.js';
export type { ShowcaseProps } from './showcase/ModelStage.svelte';
