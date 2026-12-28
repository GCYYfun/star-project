import type { Connection } from '@star/swp';
import type { Direct } from '@star/contacts';
import type { World, Route } from './world.svelte';

type Policy = 'default' | 'mute' | 'decline';
export type Participant = {
  actor_id: string;
  name: string;
  appearance: 'resident' | 'traveler' | 'player';
  actions: ('approach' | 'invite' | 'nearby' | 'filter')[];
  policy: Policy;
};
type Visit = {
  actor_id: string;
  ticket: string;
  route: Route;
  state: 'travelling' | 'arrived' | 'missed' | 'cancelled';
};
type Scene = {
  self_actor_id: string;
  version: number;
  actors: Participant[];
  visit: Visit | null;
};
type Reference = { conversation_id: string; revision: number };
type Conversation = Reference & {
  actor_id: string;
  mode: 'nearby' | 'pair';
  state: 'open' | 'pending' | 'active' | 'declined' | 'left' | 'expired';
  incoming: boolean;
  encounter_id: string | null;
  expires_at: number;
};
export type Heard = Reference & {
  text: string;
  actor_id: string;
  position: number;
  expires_at: number;
};

function reference(value: Reference) {
  return { conversation_id: value.conversation_id, revision: value.revision };
}

class Denied extends Error {}
async function call<T>(peer: Connection, name: string, args: Record<string, unknown> = {}) {
  const answer = await peer.call('world', name, '1', name, args);
  if (answer.status === 'rejected') throw new Denied(String(answer.data.text));
  if (answer.status !== 'completed') throw new Error('unconfirmed');
  return answer.data as T;
}

/** Only a server-confirmed encounter can open a thread. Nearby events never enter Inbox. */
export class Nearby {
  view = $state.raw<Scene>();
  heard = $state.raw<Heard[]>([]);
  conversations = $state.raw<Conversation[]>([]);
  active = $state.raw<Conversation>();
  writing = $state(false);
  busy = $state(false);
  error = $state('');
  others = $derived(
    this.view?.actors.filter(
      (a) => a.actor_id !== this.view?.self_actor_id && a.appearance !== 'resident'
    ) ?? []
  );
  pending = $derived(
    this.conversations.find((c) => c.state === 'pending' && c.incoming) ??
      this.conversations.find((c) => c.state === 'pending')
  );
  private peer?: Connection;
  private timer?: ReturnType<typeof setTimeout>;
  private opening?: string;
  private reading = false;
  private invalidated = false;

  constructor(
    private world: World,
    private inbox: Direct
  ) {}

  actor(id: string) {
    return this.others.find((p) => p.actor_id === id);
  }

  label(person: Participant) {
    const duplicate = this.view?.actors.some(
      (p) => p.name === person.name && p.actor_id !== person.actor_id
    );
    return duplicate ? person.name + ' · ' + person.actor_id.slice(-5) : person.name;
  }

  connect(peer: Connection) {
    this.peer = peer;
    this.refresh();
  }

  disconnect() {
    this.peer = undefined;
    clearTimeout(this.timer);
    this.reading = this.writing = this.invalidated = false;
    this.view = this.active = this.opening = undefined;
    this.held.clear();
    this.conversations = [];
    this.heard = [];
    this.error = '';
    void this.inbox.select('');
  }

  hear(heard: Heard) {
    const now = this.world.time();
    if (heard.expires_at <= now || this.heard.some((v) => v.position === heard.position)) return;
    this.heard = [...this.heard.filter((v) => v.expires_at > now), heard]
      .sort((a, b) => a.position - b.position)
      .slice(-30);
    if (!this.view?.actors.some((p) => p.actor_id === heard.actor_id)) this.refresh();
  }

  refresh() {
    if (!this.peer) return;
    if (this.reading) this.invalidated = true;
    else void this.read(this.peer);
  }

  private async read(peer: Connection) {
    clearTimeout(this.timer);
    this.reading = true;
    try {
      const [scene, conversations] = await Promise.all([
        call<Scene>(peer, 'scene.read'),
        call<{ items: Conversation[] }>(peer, 'talk.state')
      ]);
      if (this.peer !== peer) return;
      this.view = scene;
      this.world.clock.observe(scene.version);
      this.heard = this.heard.filter(
        (v) =>
          v.expires_at > this.world.time() &&
          (v.actor_id === scene.self_actor_id || this.actor(v.actor_id)?.policy !== 'mute')
      );
      this.conversations = conversations.items.filter((c) => c.mode === 'pair');
      await this.reconcile(peer);
    } catch (error) {
      if (peer !== this.peer) return;
      if (error instanceof Denied) {
        this.view = undefined;
        this.heard = [];
        this.conversations = [];
      } else this.error = '附近状态暂时不可用。';
    } finally {
      if (this.peer === peer) {
        this.reading = false;
        const delay = this.invalidated ? 0 : document.hidden ? 4000 : 750;
        this.invalidated = false;
        this.timer = setTimeout(() => this.refresh(), delay);
      }
    }
  }

  // A late acceptance must not steal focus from another conversation or a new session.
  private held = new Set<string>();
  private async reconcile(peer: Connection) {
    const live = this.conversations.filter((c) => c.state === 'active' && c.encounter_id);
    for (const id of this.held) {
      if (!live.some((c) => c.conversation_id === id)) this.held.delete(id);
    }
    if (this.active) {
      if (!live.some((c) => this.active?.conversation_id === c.conversation_id)) {
        this.active = undefined;
        await this.inbox.refresh();
      }
      return;
    }
    const accepted = live.find((c) => !this.held.has(c.conversation_id));
    if (!accepted?.encounter_id || this.inbox.current) return;
    this.held.add(accepted.conversation_id);
    this.opening = accepted.conversation_id;
    const ok = await this.inbox.open(accepted.encounter_id);
    if (peer !== this.peer) return;
    if (this.opening !== accepted.conversation_id) {
      void this.inbox.select('');
      return;
    }
    this.opening = undefined;
    if (ok) {
      this.error = '';
      this.writing = false;
      this.active = accepted;
    } else this.error = this.inbox.error || '相遇已结束，请重新邀请。';
  }

  private async command(run: (peer: Connection) => Promise<void>) {
    const peer = this.peer;
    if (!peer || this.busy) return false;
    this.busy = true;
    this.error = '';
    try {
      await run(peer);
      return peer === this.peer;
    } catch (error) {
      if (peer === this.peer)
        this.error =
          error instanceof Denied ? '现场已变化，请走近后重试。' : '操作结果尚未确认，请查看附近状态。';
      return false;
    } finally {
      this.busy = false;
      if (peer === this.peer) this.refresh();
    }
  }

  approach(person: Participant) {
    return this.command(async (peer) => {
      const route = await call<Visit>(peer, 'scene.approach', { actor_id: person.actor_id });
      if (peer === this.peer) this.world.clock.observe(route.route.start);
    });
  }

  say(text: string) {
    return this.command(async (peer) => {
      const channel = await call<Conversation>(peer, 'talk.open', { mode: 'nearby' });
      await peer.emitEvent('world', 'talk.say', '1', { ...reference(channel), text });
    });
  }

  invite(person: Participant) {
    return this.command(async (peer) => {
      const room = await call<Conversation>(peer, 'talk.open', {
        mode: 'pair',
        actor_id: person.actor_id
      });
      // A previous open may have lost its reply. Explicitly trying again can
      // recover that accepted encounter without sending another invitation.
      if (this.peer === peer && room.state === 'active') this.held.delete(room.conversation_id);
    });
  }

  respond(conversation: Conversation, accept: boolean) {
    return this.command(async (peer) => {
      if (conversation.incoming) await call(peer, 'talk.decide', { ...reference(conversation), accept });
      else await call(peer, 'talk.leave', reference(conversation));
    });
  }

  filter(person: Participant, policy: Policy) {
    return this.command(async (peer) => {
      await call(peer, 'scene.filter', { actor_id: person.actor_id, policy });
    });
  }

  close() {
    this.writing = false;
    this.error = '';
    const current = this.active;
    this.active = undefined;
    this.opening = undefined;
    void this.inbox.select('');
    if (current)
      void this.command(async (peer) => {
        await call(peer, 'talk.leave', reference(current));
      });
  }
}
