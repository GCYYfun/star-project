export type Payload = Record<string, unknown>;
export type Envelope = {
  id: string;
  sender: string;
  recipient: string;
  timestamp?: number;
  type: 'system' | 'capability' | 'message';
  payload: { type: string; content: Payload };
};
export type EventContract = {
  name: string;
  revision: string;
  description: string;
  direction: 'accepts' | 'emits';
  schema?: Payload;
};
export type ToolContract = {
  name: string;
  revision: string;
  description: string;
  input_schema: Payload;
  output_schema?: Payload;
  update?: { mode: 'snapshot' | 'delta'; schema?: Payload };
};
export type Signal = {
  id: string;
  sender: string;
  name: string;
  revision: string;
  data: Payload;
  refs: string[];
};
export type Admission = {
  identity: string;
  ticket: string;
  capabilityWatch?: boolean;
  visible?: (peer: string, spec: ToolContract | EventContract) => boolean;
  onWatchError?: (peer: string, error: unknown) => void;
  accepts: EventContract[];
  router?: string;
  emits?: EventContract[];
  tools?: ToolBinding[];
};
export type Outcome = {
  outcome_id: string;
  status: 'accepted' | 'running' | 'completed' | 'rejected' | 'cancelled' | 'failed';
  refs: [string];
  sequence: number;
  data: Payload;
};
export type Receiver = (event: Signal) => void | Promise<void>;

export type Action = {
  readonly id: string;
  readonly sender: string;
  readonly recipient: string;
  readonly intent: string;
  readonly signal: AbortSignal;
  accepted(text: string): void;
  running(data: Payload): void;
};
export type ToolBinding = {
  spec: ToolContract;
  handle(action: Action, params: Payload): Payload | Promise<Payload>;
};
export type Catalog = { tools: ToolContract[]; events: EventContract[] };
export type CapabilityView = Catalog & { watch_id: string; version: number };
export type CapabilityDelta = {
  watch_id: string;
  base_version: number;
  version: number;
  added: Catalog;
  removed: {
    tools: Pick<ToolContract, 'name' | 'revision'>[];
    events: Pick<EventContract, 'name' | 'revision' | 'direction'>[];
  };
};
export type ChangeHandler = (peer: string, view: CapabilityView, delta: CapabilityDelta | null) => void;
