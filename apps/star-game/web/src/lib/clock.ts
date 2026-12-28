/** Shared projection clock for harbor, scene and movement receipts. Local time
 * supplies only elapsed milliseconds. It cannot set the island's wall clock. */
export class SceneClock {
  private value = 0;
  private sample = 0;
  private running = false;
  private now: () => number;

  constructor(now = () => performance.now()) {
    this.now = now;
  }

  time() {
    return this.value + (this.running ? Math.max(0, this.now() - this.sample) : 0);
  }

  observe(stamp: number) {
    if (stamp <= this.time()) return;
    this.value = stamp;
    this.sample = this.now();
  }

  connect(online: boolean) {
    if (online === this.running) return;
    this.value = this.time();
    this.sample = this.now();
    this.running = online;
  }
}
