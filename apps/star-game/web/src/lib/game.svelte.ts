import { PlayerSession, type Meeting } from './player-session';
import { secondsUntilReady } from './resources';
import type { Frame, Realm } from './realm/engine';
import { World, built, distance, type Pack, type Point, type Verb } from './world.svelte';

export type Tab = '地点' | '共建' | '居民' | '船讯' | '发现';
export class Game {
  world = new World();
  pack = $state.raw<Pack | null>(null);
  discoveries = $state.raw<Record<string, string>>({});
  link = new PlayerSession(
    this.world,
    (pack, found) => {
      this.pack = pack;
      this.discoveries = found;
    },
    (visit) => this.arrived(visit)
  );
  frame = $state.raw<Frame>({ time: 0, labels: [], direction: 0, overview: false });
  selection = $state('');
  chat = $state('');
  tab = $state<Tab>();
  hint = $state('');
  busy = $state(false);
  joining = $state(false);
  renderError = $state(false);
  rendered = $state(false);
  realm?: Realm;
  active = $derived(!!this.link.name && this.link.connected && this.rendered);
  ready = $derived(this.active && !this.tab && !this.chat && !this.link.direct.current && !this.busy);
  participant = $derived(this.link.nearby.actor(this.selection));
  residents = $derived(this.link.contacts.filter((c) => c.id !== 'assistant'));
  contact = $derived(this.residents.find((c) => c.id === this.chat));
  selectedSite = $derived(this.world.site(this.selection));
  selectedActor = $derived(this.world.person(this.selection));
  gatheringWait = $derived(
    this.selectedSite?.material && this.world.scene
      ? secondsUntilReady(this.world.scene, this.selection, this.frame.time)
      : 0
  );
  remaining = $derived.by(() => {
    const here = this.frame.point,
      there = this.world.point(this.selection, this.frame.time);
    if (!here || !there) return Infinity;
    return distance(here, there);
  });
  near = $derived(this.remaining <= (this.selectedSite ? this.selectedSite.radius + 1.9 : 4.4));
  nearest = $derived.by(() => {
    const here = this.frame.point,
      data = this.world.scene;
    if (!here || !data) return '';
    const options = [
      ...this.link.nearby.others
        .filter((p) => p.actions.includes('nearby'))
        .map((p) => ({
          id: p.actor_id,
          point: this.world.point(p.actor_id, this.frame.time),
          range: 4.4
        })),
      ...this.residents.map((c) => ({
        id: c.id,
        point: this.world.point(c.id, this.frame.time),
        range: 4.4
      })),
      ...data.sites.map((s) => ({ id: s.id, point: s.point, range: s.radius + 1.9 }))
    ];
    return (
      options
        .filter((o) => o.point && distance(o.point, here) <= o.range)
        .sort((a, b) => distance(a.point!, here) - distance(b.point!, here))[0]?.id ?? ''
    );
  });

  private hintTimer?: ReturnType<typeof setTimeout>;
  private visit?: { trip: number; ticket: string };
  private endTimer?: ReturnType<typeof setTimeout>;
  private trip = 0;
  private disposed = false;
  private steering = false;
  private queued?: Point | null;
  private lastInput = 0;

  async start(canvas: HTMLCanvasElement) {
    this.link.start();
    try {
      const { start } = await import('./realm/engine');
      if (this.disposed) return;
      this.realm = start(canvas, {
        world: this.world,
        me: () => this.link.nearby.view?.self_actor_id ?? this.link.id,
        active: () => this.ready,
        dialogue: () => this.chat || this.link.nearby.active?.actor_id || '',
        selected: () => this.selection,
        frame: (frame) => {
          this.frame = frame;
          this.rendered = true;
        },
        move: (p) => this.steer(p),
        aim: (t) => void this.go(t),
        interact: () => this.interact(),
        panel: () => (this.tab = '地点'),
        fail: () => (this.renderError = true)
      });
    } catch (error) {
      this.renderError = true;
      console.error('Star Game renderer', error);
    }
  }

  close() {
    this.disposed = true;
    this.trip++;
    this.link.stop();
    this.realm?.dispose();
    clearTimeout(this.hintTimer);
    clearTimeout(this.endTimer);
  }

  tell(message: string) {
    clearTimeout(this.hintTimer);
    this.hint = message;
    this.hintTimer = setTimeout(() => (this.hint = ''), 4700);
  }
  async join(name: string) {
    if (!this.link.connected || !this.rendered || this.joining) return;
    this.joining = true;
    try {
      await this.link.join(name);
    } finally {
      this.joining = false;
    }
  }
  map() {
    this.tab = undefined;
    this.selection = '';
    this.realm?.view.map(!this.frame.overview);
  }
  async go(target: string | Point) {
    if (!this.active || this.busy) return;
    this.tab = undefined;
    if (typeof target === 'string' && this.world.site(target)?.north) {
      const bridge = this.world.scene?.projects.bridge;
      if (bridge && !built(bridge)) {
        this.tell('先修好北湾栈桥，才能抵达北岸。');
        this.tab = '共建';
        return;
      }
    }
    const key = ++this.trip;
    clearTimeout(this.endTimer);
    this.selection = typeof target === 'string' ? target : '';
    this.realm?.view.map(false);
    this.visit = undefined;
    this.link.nearby.writing = false;
    const participant = this.participant;
    if (participant) {
      if (!participant.actions.includes('approach')) {
        this.tell('暂时无法与这位旅人互动。');
        this.selection = '';
      } else if (!(await this.link.nearby.approach(participant)) && key === this.trip) {
        this.selection = '';
      }
      return;
    }
    const contact = this.residents.find((c) => c.id === target);
    if (!contact) {
      const route = await this.link.walk(typeof target === 'string' ? { target } : target);
      if (!route && key === this.trip) this.selection = '';
      return;
    }
    const visit = await this.link.approach(contact.id);
    if (key !== this.trip) return;
    if (!visit) {
      this.selection = '';
      return;
    }
    this.visit = { trip: key, ticket: visit.ticket };
    // Private events and the acknowledgment may arrive in either order.
    if (this.link.meeting) this.arrived(this.link.meeting);
    if (!this.visit) return;
    // A missed event only justifies another read. The timer cannot admit a meeting.
    this.endTimer = setTimeout(
      () => {
        if (key === this.trip && !this.disposed) void this.link.checkMeeting();
      },
      Math.max(0, visit.route.end - this.world.time()) + 1800
    );
  }

  private arrived(meeting: Meeting) {
    if (
      !this.visit ||
      this.visit.trip !== this.trip ||
      this.visit.ticket !== meeting.ticket ||
      meeting.status === 'travelling' ||
      this.disposed
    )
      return;
    this.visit = undefined;
    clearTimeout(this.endTimer);
    this.selection = '';
    if (meeting.status === 'met') {
      this.chat = meeting.resident;
      this.tab = undefined;
    } else {
      this.tell('你们错过了，重新选择同伴就能再出发。');
    }
  }

  interact() {
    if (!this.ready) return;
    if (!this.selection && this.nearest) void this.go(this.nearest);
    else if (this.participant?.actions.includes('filter')) this.link.nearby.writing = true;
    else if (this.selectedSite && this.near) {
      const site = this.selectedSite;
      if (site.material) void this.use('gather');
      else if (site.discovery) void this.use('inspect');
      else if (site.blueprint) this.tab = '共建';
      else void this.use('rest');
    }
  }

  async use(verb: Verb) {
    if (!this.ready || !this.selectedSite || !this.near) return;
    if (verb === 'gather' && this.gatheringWait > 0) return;
    this.busy = true;
    try {
      const message = await this.link.use(this.selectedSite.id, verb);
      if (message) this.tell(message);
    } finally {
      this.busy = false;
    }
  }

  dismiss() {
    this.trip++;
    this.link.nearby.close();
    this.chat = '';
    this.selection = '';
    this.tab = undefined;
    this.link.error = '';
  }

  /** Coalesce joystick samples while the previous command is in flight. Never lose key-up. */
  private steer(direction: Point | null) {
    if (direction) {
      ++this.trip;
      this.selection = '';
    }
    this.queued = direction;
    if (!this.steering) void this.flush();
  }
  private async flush() {
    this.steering = true;
    try {
      while (this.queued !== undefined && !this.disposed) {
        const direction = this.queued;
        this.queued = undefined;
        if (direction) {
          this.lastInput = performance.now();
          await this.link.walk({ heading: direction });
        } else {
          const key = this.trip;
          const delay = 90 - (performance.now() - this.lastInput);
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
          if (!this.disposed && key === this.trip) await this.link.walk({ stop: true });
        }
      }
    } finally {
      this.steering = false;
    }
  }
}
