/** Keep one submitted GPU frame in flight on a constrained device. Input and
 * network projections can advance without blocking on a queue of stale draws. */
export class FramePacing {
  private gl: WebGL2RenderingContext;
  private prior: WebGLSync | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  ready() {
    if (!this.prior) return true;
    const gl = this.gl;
    const status = gl.clientWaitSync(this.prior, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return false;
    this.release();
    return true;
  }

  submitted() {
    this.prior = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    // requestAnimationFrame presents the frame. Never synchronously finish it.
  }

  release() {
    if (this.prior) this.gl.deleteSync(this.prior);
    this.prior = null;
  }
}
