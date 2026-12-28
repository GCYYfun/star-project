import { RefreshQueue } from './refresh';
import { Direct, type ACProfile } from './direct.svelte';
import { Connection, type Admission, type Signal } from '@star/swp';

export type {
  Decision as ContactDecision,
  DirectContact,
  Message as DirectMessage
} from './direct.svelte';
export { Direct } from './direct.svelte';

export type Contact = {
  id: string;
  name: string;
  title: string;
  bio: string;
  activity: string;
  met: boolean;
  linked: boolean;
  enabled: boolean;
};
export type Line = {
  id: string;
  contact: string;
  text: string;
  time: number;
  mine: boolean;
  source: 'game' | 'link' | 'system';
};

export type PrivateNote = { id: string; text: string; saved: number };
export type Notebook = { entries: PrivateNote[]; capacity: number };
export type Forecast = {
  time: number;
  goal: string;
  done: number;
  total: number;
  following: string[];
  continued: boolean;
};
export type Decision = {
  time: number;
  goal: string;
  action: string;
  alternatives: string[];
  source: string;
  confidence: number | null;
  status: string;
  result: string;
};
export type Proposal = {
  id: string;
  resident: string;
  site: string;
  name: string;
  materials: string;
  expires: number;
  status: 'pending' | 'approved';
};
type Proposals = { enabled: string[]; proposal: Proposal | null };

export type Journey = {
  id: string;
  guide: string;
  stage: 'invited' | 'travelling' | 'waiting';
  site: string | null;
  destination: string | null;
  deadline: number;
};
export type Commitment = { contact: string; site: string; name: string };
export type Work = { site: string; name: string; remaining: string; completed: boolean };
export type Activity = {
  updated: number;
  decisions: Record<string, Decision[]>;
  residents: Record<string, string>;
  works: Work[];
};
export type Profile = {
  activity: Activity;
  older: Record<string, string | null>;
  commitments: Commitment[];
  id: string;
  name: string;
  x: number;
  contacts: Contact[];
  lines: Line[];
  pending: string[];
  model: string;
  decision_model: string | null;
};

/** Both surfaces use the same private timeline. The browser never chooses the owner. */
export class Session {
  readonly direct = new Direct();
  ac = $state.raw<ACProfile>();
  connected = $state(false);
  error = $state('');
  id = $state('');
  name = $state('');
  model = $state('');
  decisionModel = $state('');
  x = $state(0.5);
  contacts = $state.raw<Contact[]>([]);
  lines = $state.raw<Line[]>([]);
  pending = $state.raw<string[]>([]);

  decisions = $state.raw<Record<string, Decision[]>>({});
  forecasts = $state.raw<Record<string, Forecast[]>>({});
  private requested = new Map<string, number>();
  journey = $state.raw<Journey | null>(null);
  invitations = $state.raw<string[]>([]);
  proposal = $state.raw<Proposal | null>(null);
  private expiry?: ReturnType<typeof setTimeout>;
  commitments = $state.raw<Commitment[]>([]);
  works = $state.raw<Work[]>([]);
  older = $state.raw<Record<string, string | null>>({});
  loading = $state('');
  private activity?: Activity;

  private peer?: Connection;

  private stopped = false;
  private retry?: ReturnType<typeof setTimeout>;
  private refresh?: RefreshQueue;
  private devices?: BroadcastChannel;
  constructor(
    private readonly channel: 'link' | 'game',
    private readonly onEvent?: (event: Signal) => void
  ) {}

  start() {
    this.stopped = false;
    this.devices = new BroadcastChannel('star-devices');
    this.devices.onmessage = () => location.reload();
    void this.open();
    document.addEventListener('visibilitychange', this.show);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.expiry);
    this.devices?.close();
    document.removeEventListener('visibilitychange', this.show);
    clearTimeout(this.retry);
    this.peer?.close();
    this.peer = undefined;
    this.disconnect();
  }

  private show = () => {
    if (!document.hidden && this.connected) {
      void this.sync().catch(() => this.peer?.close());
      void this.direct.refresh();
    }
  };

  protected onProfile(_data: Profile, _overview: Record<string, unknown>) {}

  /** Restore any surface-specific read model after a fresh admission. */
  protected async onConnect(_connection: Connection) {}
  protected onDisconnect() {}

  protected async sync() {
    await this.refresh?.request();
  }

  private async read(peer: Connection) {
    if (peer !== this.peer || this.stopped) return;
    const response = await peer.call('inbox', 'link.overview', '1', '读取会话和约定', {});
    if (this.stopped || peer !== this.peer) return;
    if (response.status !== 'completed') throw new Error('overview_unavailable');
    const {
      profile: data,
      journey,
      invitations
    } = response.data as {
      profile: Profile;
      journey: Journey | null;
      invitations: Proposals;
    };
    if (this.id && this.id !== data.id) {
      location.reload();
      return;
    }
    this.id = data.id;
    this.name = data.name;
    this.x = data.x;
    this.applyActivity(data.activity, data.contacts);
    // Merge overlapping windows. A reconnect after a long absence starts a new
    // window, so a gap is never represented as a continuous message sequence.
    const lines: Line[] = [];
    const cursors = { ...data.older };
    for (const contact of data.contacts) {
      const fresh = data.lines.filter((line) => line.contact === contact.id);
      const old = this.lines.filter((line) => line.contact === contact.id);
      const shared = old.findIndex((line) => line.id === fresh[0]?.id);
      if (shared >= 0) {
        lines.push(...old.slice(0, shared));
        cursors[contact.id] = this.older[contact.id];
      }
      lines.push(...fresh);
    }
    this.older = cursors;
    this.lines = lines.sort((a, b) => a.time - b.time);
    this.pending = data.pending;
    this.model = data.model;
    this.decisionModel = data.decision_model ?? '';
    this.commitments = data.commitments;
    this.journey = journey;
    this.invitations = invitations.enabled;
    this.proposal = invitations.proposal;
    clearTimeout(this.expiry);
    if (this.proposal) {
      // The server rechecks expiry. Local time can only hide stale controls.
      this.expiry = setTimeout(
        () => (this.proposal = null),
        Math.max(0, this.proposal.expires - Date.now())
      );
    }
    this.onProfile(data, response.data);
  }

  private applyActivity(update: Activity, contacts: Contact[]) {
    if (!this.activity || this.activity.updated <= update.updated) this.activity = update;
    const current = this.activity;
    this.decisions = current.decisions;
    this.works = current.works;
    this.contacts = contacts.map((c) => ({ ...c, activity: current.residents[c.id] ?? c.activity }));
  }

  /** Forecasts are optional. A missed public read must never interrupt a private chat. */
  async refreshPlans(contact: string) {
    const last = this.decisions[contact]?.[0]?.time;
    const peer = this.peer;
    if (!this.connected || !peer || last === undefined || last === this.requested.get(contact)) return;
    this.requested.set(contact, last);
    try {
      const response = await peer.call(contact, 'resident.journal', '1', '查看当前计划', {});
      if (peer !== this.peer || this.requested.get(contact) !== last || response.status !== 'completed')
        return;
      this.forecasts = { ...this.forecasts, [contact]: response.data.forecasts as Forecast[] };
    } catch {
      if (peer === this.peer && this.requested.get(contact) === last) this.requested.delete(contact);
    }
  }

  async earlier(contact: string) {
    const before = this.older[contact];
    if (!before || this.loading) return;
    this.loading = contact;
    try {
      const page = await this.action('inbox', 'link.history.v1', { contact, before });
      if (!page || this.older[contact] !== before) return;
      this.lines = [...(page.lines as Line[]), ...this.lines];
      this.older = { ...this.older, [contact]: page.older as string | null };
    } finally {
      this.loading = '';
    }
  }

  private disconnect = () => {
    this.onDisconnect();
    this.direct.disconnect();
    this.connected = false;
    this.refresh = undefined;
    this.peer = undefined;
    clearTimeout(this.retry);
    if (!this.stopped) this.retry = setTimeout(() => void this.open(), 1500);
  };

  private async open() {
    try {
      // Serialize the first cookie assignment when both surfaces open together.
      const issue = async () => {
        const response = await fetch('/api/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channel: this.channel,
            scene: this.channel === 'game',
            activity: true
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) throw new Error();
        return (await response.json()) as Admission & { ac?: ACProfile };
      };
      const ticket = navigator.locks
        ? await navigator.locks.request('star-session', issue)
        : await issue();
      if (this.stopped) return;
      const url = new URL('/swp', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const connection = await Connection.connect(url.href, ticket, this.receive, this.disconnect);
      if (this.stopped) return connection.close();
      this.activity = undefined;
      this.requested.clear();
      this.forecasts = {};
      this.peer = connection;
      this.ac = ticket.ac?.profile === '1' ? ticket.ac : undefined;
      this.refresh = new RefreshQueue(() => this.read(connection));
      await Promise.all([
        this.sync(),
        this.onConnect(connection),
        this.ac && this.direct.connect(connection)
      ]);
      if (this.peer !== connection) return;
      this.connected = true;
      this.error = '';
    } catch {
      this.error = '连接暂时中断，正在重新连接…';
      if (this.peer) this.peer.close();
      else this.disconnect();
    }
  }

  private receive = async (event: Signal) => {
    if (event.sender !== 'inbox' || event.revision !== '1') return this.onEvent?.(event);
    if (event.name === 'link.activity') this.applyActivity(event.data as Activity, this.contacts);
    if (event.name === 'link.changed') await Promise.all([this.sync(), this.direct.refresh()]);
  };

  protected async action(target: string, kind: string, data: Record<string, unknown>) {
    if (!this.peer || !this.connected) {
      this.error = '连接尚未就绪，请稍后再试。';
      return;
    }
    const [name, revision] = kind.split(/\.v(?=\d+$)/);
    this.error = '';
    try {
      const result = await this.peer.call(target, name, revision, name, data);
      if (result.status === 'completed') return result.data;
      this.error = String(result.data.text ?? '操作未完成。');
    } catch {
      this.error = '操作未确认，请检查连接。';
    }
  }

  protected async command(target: string, kind: string, data: Record<string, unknown>) {
    if (!(await this.action(target, kind, data))) return false;
    try {
      await this.sync();
      return true;
    } catch {
      this.error = '操作已完成，正在重新同步。';
      this.peer?.close();
      return false;
    }
  }

  async issueCode(): Promise<string> {
    try {
      const response = await fetch('/api/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      if (!response.ok) throw new Error();
      this.error = '';
      return (await response.json()).code;
    } catch {
      this.error = '无法生成配对码，请重试。';
      return '';
    }
  }

  async pair(code: string): Promise<boolean> {
    try {
      const response = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() })
      });
      if (!response.ok) {
        this.error = response.status === 429 ? '尝试过多，请稍后再试。' : '配对码无效或已失效。';
        return false;
      }
      this.devices?.postMessage('reload');
      location.reload();
      return true;
    } catch {
      this.error = '连接失败，请稍后再试。';
      return false;
    }
  }

  async notes(contact: string) {
    return (await this.action('inbox', 'link.notes.v1', { contact })) as Notebook | undefined;
  }
  async remember(contact: string, text: string) {
    return !!(await this.action('inbox', 'link.remember.v1', { contact, text }));
  }
  async forget(contact: string, note: string) {
    return !!(await this.action('inbox', 'link.forget.v1', { contact, note_id: note }));
  }
  suggestions(id: string, enabled: boolean) {
    return this.command(id, 'resident.suggestions.v1', { enabled });
  }
  async review(offer: Proposal, accept: boolean) {
    const ok = await this.command(offer.resident, 'resident.review.v1', {
      invitation: offer.id,
      accept
    });
    if (!ok && this.connected) await this.sync().catch(() => this.peer?.close());
    return ok;
  }

  explore(id: string) {
    return this.command(id, 'resident.explore.v1', {});
  }
  withdraw(trip: Journey) {
    return this.command(trip.guide, 'resident.withdraw.v1', { journey: trip.id });
  }
  cooperate(id: string, site: string) {
    return this.command(id, 'resident.help.v1', { site });
  }
  meet(id: string) {
    return this.command(id, 'link.meet.v1', {});
  }
  add(id: string) {
    return this.command(id, 'link.contact.v1', { linked: true });
  }
  remove(id: string) {
    return this.command(id, 'link.contact.v1', { linked: false });
  }
  permission(contact: string, enabled: boolean) {
    return this.command(contact, 'link.permission.v1', { enabled });
  }
  send(id: string, text: string, optIn = false) {
    return this.command(id, 'link.say.v1', { text: text.trim(), opt_in: optIn });
  }
}
