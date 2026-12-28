/** The wire vocabulary is independent of Svelte and the host task model. */
export const baseVersion = 'aui/1' as const;
export const chatVersion = 'aui/2' as const;
export const programVersion = 'aui/3' as const;
export const sceneVersion = 'aui/4' as const;
export type ChatUIVersion = typeof chatVersion | typeof programVersion | typeof sceneVersion;
export type UIVersion = typeof baseVersion | ChatUIVersion;
export function checkVersion(version: UIVersion): UIVersion {
  if (
    version !== baseVersion &&
    version !== chatVersion &&
    version !== programVersion &&
    version !== sceneVersion
  )
    throw new TypeError('Unsupported answer version');
  return version;
}
export type UIStatus = 'streaming' | 'complete' | 'stopped' | 'error';
export type UIExpression =
  | number
  | `$${string}`
  | readonly ['sin' | 'cos' | 'abs', UIExpression]
  | readonly ['+' | '-' | '*' | '/' | 'min' | 'max', UIExpression, UIExpression];

export type UISlider = {
  type: 'slider';
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit?: string;
};
export type UIPlot = {
  type: 'plot';
  label: string;
  domain: readonly [number, number];
  range: readonly [number, number];
  value: UIExpression;
};
export type UIBars = {
  type: 'bars';
  label: string;
  unit?: string;
  items: readonly { label: string; value: number }[];
};
export type UIDeclaration =
  | UISlider
  | UIPlot
  | UIBars
  | { type: 'metric'; label: string; value: UIExpression; unit?: string }
  | { type: 'image'; dataRef: string; alt: string }
  | { type: 'intervals'; dataRef: string; label: string; id?: string }
  | { type: 'detail'; selection: string; label: string };

export type UIProgram = { type: 'app'; label: string; source: string };
/** One complete contribution to the single drawing in an aui/4 answer. */
export type UIStage = {
  type: 'stage';
  label: string;
  index: number;
  source: string;
  caption?: string;
};
/** Local offsets make it possible to validate each prefix even for a batched frame. */
export type SceneStep = { end: number; caption?: string };
export type ProgramItem = UIProgram & {
  steps?: readonly SceneStep[];
  pending?: boolean;
  /** Snapshot only. The stream closed an unfinished drawing with a notice. */
  incomplete?: boolean;
  summary?: string;
};
type Building = { type: 'building'; label: string };

export type UIBlock =
  | Building
  | UIProgram
  | UIStage
  | { type: 'text'; text: string }
  | { type: 'notice'; reason: 'invalid' | 'limit' | 'incomplete' }
  | UIDeclaration;

export type UIFrame = {
  version: UIVersion;
  answerId: string;
  revision: number;
  status: UIStatus;
  blocks: readonly UIBlock[];
};

/** Local time in minutes from midnight. The host is responsible for timezone conversion. */
export type UISlot = {
  id: string;
  label: string;
  start: number;
  end: number;
  detail: string;
};
export type UIResources = {
  images?: Readonly<Record<string, string>>;
  intervals?: Readonly<Record<string, readonly UISlot[]>>;
};

export type UIInput = {
  answerId: string;
  revision: number;
  id: string;
  value: number | string;
};

export type UIItem =
  | Building
  | ProgramItem
  | { type: 'text'; text: string }
  | UIBars
  | { type: 'notice'; text: string }
  | (UISlider & { current: number })
  | { type: 'metric'; label: string; display: string }
  | (Omit<UIPlot, 'value'> & { samples: readonly (number | null)[] })
  | { type: 'image'; src?: string; alt: string }
  | {
      type: 'intervals';
      label: string;
      id?: string;
      current?: string;
      slots: readonly (Omit<UISlot, 'detail'> & { time: string })[];
    }
  | { type: 'detail'; label: string; text: string };

/** A frame or snapshot can consist entirely of spacing and local diagnostics. */
export function hasUIContent(items: readonly (UIItem | UIBlock)[]): boolean {
  return items.some(
    (item) =>
      item.type !== 'building' && item.type !== 'notice' && (item.type !== 'text' || item.text.trim())
  );
}

export type UISnapshot = {
  readonly answerId: string;
  readonly revision: number;
  readonly status: UIStatus;
  readonly items: readonly Readonly<UIItem>[];
  readonly text: string;
};

export const limits = {
  source: 32768,
  program: 16384,
  stages: 7,
  summary: 1024,
  declaration: 2048,
  declarations: 64,
  plots: 8,
  slots: 12,
  bars: 12
};

export function blockLimit(version: UIVersion) {
  const extra = version === sceneVersion ? 3 + 2 * limits.stages : version === programVersion ? 3 : 2;
  return 2 * limits.declarations + extra;
}

export function validAnswerId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(id);
}

export function validKey(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(id) &&
    !Object.hasOwn(Object.prototype, id)
  );
}

export function validText(value: unknown, length: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= length &&
    !/[\uD800-\uDFFF]/u.test(value)
  );
}

export function record(input: unknown): input is Record<string, unknown> {
  return (
    !!input &&
    typeof input === 'object' &&
    (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null)
  );
}

export function keys(input: Record<string, unknown>, allowed: string) {
  const names = allowed.split(' ');
  return Object.keys(input).every((k) => names.includes(k));
}

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
