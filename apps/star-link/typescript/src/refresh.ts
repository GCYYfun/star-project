/** Serialize reads for one connection. An invalidation arriving during a
 * read must wait for the next read, never the one already in flight. */
export class RefreshQueue {
  private read: () => Promise<void>;
  private tail: Promise<void> = Promise.resolve();
  private next?: Promise<void>;

  constructor(read: () => Promise<void>) {
    this.read = read;
  }

  request(): Promise<void> {
    if (this.next) return this.next;
    const run = () => {
      this.next = undefined;
      return this.read();
    };
    this.next = this.tail.then(run, run);
    this.tail = this.next;
    return this.next;
  }
}
