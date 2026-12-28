import type { Connection } from '@star/swp';
import { Session, type Profile } from '@star/contacts';
import { Nearby, type Heard } from './encounters.svelte';
import type { World, Snapshot, Scene, Point, Pack, Verb, Route } from './world.svelte';

export type Meeting = {
  resident: string;
  ticket: string;
  status: 'travelling' | 'met' | 'missed';
};
type GameProfile = Profile & { pack: Pack | null; discoveries: Record<string, string> };

export class PlayerSession extends Session {
  meeting?: Meeting;
  readonly nearby: Nearby;
  private scenePeer?: Connection;
  constructor(
    private readonly world: World,
    private readonly profile: (pack: Pack | null, discoveries: Record<string, string>) => void,
    private readonly arrival: (meeting: Meeting) => void
  ) {
    super('game', (event) => {
      if (event.sender !== 'world' || event.revision !== '1') return;
      if (event.name === 'harbor.snapshot') world.harbor(event.data as Snapshot);
      if (event.name === 'world.scene') world.island(event.data as Scene);
      if (event.name === 'talk.heard') this.nearby.hear(event.data as Heard);
    });
    this.nearby = new Nearby(world, this.direct);
  }

  protected async onConnect(connection: Connection) {
    // Event delivery may race the first subscription or a browser reload.
    // The scene's server clock keeps a late reply from rewinding a newer event.
    const scene = await connection.call('world', 'world.look', '1', '读取当前岛屿', {});
    if (scene.status !== 'completed') throw new Error('scene_unavailable');
    this.world.island(scene.data as Scene);
    if (this.ac?.world) {
      this.scenePeer = connection;
      if (this.name) this.nearby.connect(connection);
    }
  }

  protected onDisconnect() {
    this.scenePeer = undefined;
    this.nearby.disconnect();
  }

  protected onProfile(data: Profile, overview: Record<string, unknown>) {
    const { pack, discoveries } = data as GameProfile;
    this.profile(pack, discoveries);
    if (data.name && this.scenePeer && !this.nearby.view) this.nearby.connect(this.scenePeer);
    this.meeting = (overview.meeting as Meeting | null) ?? undefined;
    if (this.meeting) this.arrival(this.meeting);
  }
  join(name: string) {
    return this.command('world', 'world.join.v1', { name: name.trim() });
  }
  async approach(resident: string) {
    const result = await this.action('world', 'world.approach.v1', { resident });
    if (!result) return;
    const route = result.route as Route;
    this.world.clock.observe(route.start);
    return { route, ticket: String(result.ticket) };
  }

  async checkMeeting() {
    try {
      await this.sync();
    } catch {
      this.error = '暂时无法确认见面，请稍后再试。';
    }
  }

  async walk(destination: Point | { target: string } | { stop: true } | { heading: Point }) {
    const response = await this.action('world', 'world.walk.v1', destination);
    const route = response?.route as Route | undefined;
    if (route) this.world.clock.observe(route.start);
    return route;
  }
  async use(site: string, verb: Verb) {
    const result = await this.action('world', 'world.use.v1', { site, verb });
    if (!result) return;
    try {
      await this.sync();
    } catch {
      this.error = '动作已完成，等待同步背包。';
    }
    return String(result.text);
  }
  light(companion: string, notify = false) {
    return this.command('world', 'harbor.lantern.v1', { companion, notify });
  }
  watch() {
    return this.command('keeper', 'harbor.reminder.v1', {});
  }
}
