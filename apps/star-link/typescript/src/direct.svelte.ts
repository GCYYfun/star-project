import type { Connection } from '@star/swp';
import { RefreshQueue } from './refresh';

export type ACProfile = { profile: '1'; world: boolean; residents: boolean };
export type Decision = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock';
type Thread = {
  thread_id: string;
  revision: number;
  state: 'temporary' | 'pending' | 'linked' | 'removed' | 'blocked';
};
export type DirectContact = Thread & {
  name: string;
  agent: boolean;
  online: boolean;
  actions: (Decision | 'history' | 'grant' | 'send' | 'reply')[];
  latest: number;
  unread: number;
  proactive: boolean;
};
type Saved = { message_id: string; position: number; committed_at: number };
export type Message = Saved & {
  thread_id: string;
  author_id: 'self' | 'other';
  text: string;
  reply_to: string | null;
};
type Page = { items: Message[]; before: number | null };
type Contacts = { items: DirectContact[]; next_cursor: string | null };
type Submission = { thread_id: string; send_id: string; text: string; revision: number };

class Refusal extends Error {}

function reference(item: Thread) {
  return { thread_id: item.thread_id, revision: item.revision };
}

async function invoke<T>(peer: Connection, op: string, params: Record<string, unknown>): Promise<T> {
  const answer = await peer.call('inbox', op, '1', op, params);
  if (answer.status === 'rejected') throw new Refusal(String(answer.data.text));
  if (answer.status !== 'completed') throw new Error('unconfirmed');
  return answer.data as T;
}

function explain(error: unknown) {
  if (error instanceof Refusal) {
    if (error.message === 'invalid_text') return '请去掉空白或不可显示的字符。';
    if (error.message === 'stale_revision') return '联系状态已变化，请查看最新会话。';
    return '这次交谈已结束，重新相遇后可以再次邀请。';
  }
  return '暂时无法确认结果，请刷新会话。';
}

/** A thread belongs to Inbox. Neither surface receives the other party's address. */
export class Direct {
  contacts = $state.raw<DirectContact[]>([]);
  messages = $state.raw<Message[]>([]);
  selected = $state('');
  current = $derived(this.contacts.find((item) => item.thread_id === this.selected));
  before = $state<number | null>(null);
  error = $state('');
  busy = $state(false);
  ready = $state(false);
  private peer?: Connection;
  private queue?: RefreshQueue;
  private timer?: ReturnType<typeof setInterval>;
  private loaded?: Thread;
  private pending = new Map<string, Submission>();

  connect(peer: Connection) {
    this.disconnect();
    this.peer = peer;
    this.queue = new RefreshQueue(() => this.read(peer));
    this.timer = setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, 3000);
    return this.refresh();
  }

  disconnect() {
    this.peer = undefined;
    clearInterval(this.timer);
    this.queue = undefined;
    this.loaded = undefined;
    this.messages = [];
    this.contacts = [];
    this.before = null;
    this.ready = false;
  }

  async refresh() {
    const peer = this.peer;
    if (!peer) return;
    try {
      await this.queue?.request();
    } catch (error) {
      if (peer === this.peer) this.error = explain(error);
    }
  }

  private async read(peer: Connection) {
    if (this.peer !== peer) return;
    const contacts: DirectContact[] = [];
    let cursor: string | null = null;
    do {
      const page: Contacts = await invoke<Contacts>(peer, 'contact.list', { cursor });
      contacts.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor && this.peer === peer);
    if (this.peer !== peer) return;
    this.contacts = contacts;
    this.ready = true;
    const current = this.current;
    if (!current || !current.actions.includes('history')) {
      this.messages = [];
      this.before = null;
      this.loaded = undefined;
      return;
    }
    const id = current.thread_id;
    if (
      this.loaded?.thread_id !== id ||
      current.revision !== this.loaded.revision ||
      current.latest !== (this.messages.at(-1)?.position ?? 0)
    ) {
      const page = await invoke<Page>(peer, 'dm.history', reference(current));
      if (this.peer !== peer || this.selected !== id) return;
      const overlap = this.messages.findIndex((m) => m.message_id === page.items[0]?.message_id);
      if (overlap >= 0 && this.loaded?.revision === current.revision) {
        this.messages = [...this.messages.slice(0, overlap), ...page.items];
      } else {
        this.before = page.before;
        this.messages = page.items;
      }
      this.loaded = current;
    }
  }

  async select(id: string) {
    if (id !== this.selected) {
      this.messages = [];
      this.loaded = undefined;
      this.before = null;
      this.selected = id;
      this.error = '';
    }
    if (id) await this.refresh();
  }

  async markRead(item: DirectContact, position: number) {
    const peer = this.peer;
    if (!peer || !item.unread || !position || item.thread_id !== this.selected) return;
    try {
      await invoke(peer, 'dm.read', { ...reference(item), position });
    } catch {
      // Read status never changes message ownership or grants.
    }
  }

  async earlier() {
    const current = this.current,
      peer = this.peer,
      before = this.before;
    if (!peer || !current || !before || this.busy) return;
    this.busy = true;
    try {
      const page = await invoke<Page>(peer, 'dm.history', { ...reference(current), before });
      if (
        peer !== this.peer ||
        this.selected !== current.thread_id ||
        this.current?.revision !== current.revision ||
        before !== this.before
      )
        return;
      this.messages = [...page.items, ...this.messages];
      this.before = page.before;
    } catch (error) {
      this.error = explain(error);
    } finally {
      this.busy = false;
    }
  }

  async open(encounter: string) {
    const peer = this.peer;
    if (!peer) return false;
    try {
      const item = await invoke<Thread>(peer, 'dm.open', { encounter_id: encounter });
      if (this.peer !== peer) return false;
      await this.select(item.thread_id);
      return !!this.current;
    } catch (error) {
      if (this.peer === peer) this.error = explain(error);
      return false;
    }
  }

  async change(decision: Decision | 'grant') {
    const current = this.current,
      peer = this.peer;
    if (!current || !peer || this.busy || !current.actions.includes(decision)) return;
    this.busy = true;
    this.error = '';
    try {
      if (decision === 'grant') {
        await invoke(peer, 'contact.grant', {
          ...reference(current),
          scope: 'proactive',
          enabled: !current.proactive
        });
      } else {
        await invoke(peer, 'contact.set', { ...reference(current), decision });
      }
    } catch (error) {
      if (peer === this.peer) this.error = explain(error);
    } finally {
      await this.refresh();
      this.busy = false;
    }
  }

  async send(text: string) {
    const current = this.current,
      peer = this.peer;
    if (!peer || !text.trim() || !current?.actions.includes('send') || this.busy) return false;
    this.busy = true;
    this.error = '';
    const id = current.thread_id;
    const pending = this.pending.get(id);
    let submission = pending;
    try {
      if (pending) {
        const result = await invoke<{ receipt: Saved | null }>(peer, 'dm.lookup', {
          thread_id: id,
          send_id: pending.send_id
        });
        if (result.receipt) {
          this.pending.delete(id);
          if (text === pending.text) return true;
          submission = undefined;
        }
      }
      if (!submission || submission.text !== text || submission.revision !== current.revision) {
        submission = { ...reference(current), text, send_id: crypto.randomUUID() };
      }
      if (this.peer !== peer || this.selected !== id) return false;
      this.pending.set(id, submission);
      await invoke<Saved>(peer, 'dm.append', submission);
      this.pending.delete(id);
      return true;
    } catch (error) {
      if (error instanceof Refusal) this.pending.delete(id);
      if (this.peer === peer)
        this.error =
          error instanceof Refusal ? explain(error) : '发送结果待确认。再次发送会先核对原消息。';
      return false;
    } finally {
      await this.refresh();
      this.busy = false;
    }
  }
}
