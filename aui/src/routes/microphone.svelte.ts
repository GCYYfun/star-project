import { onDestroy } from 'svelte';
import { getAudioContext } from '#lib';

function release(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

// Only streams requested by this example are owned here. In particular,
// dismissing the page cannot cancel a browser permission prompt in flight.
export function createMicrophone() {
  let stream = $state.raw<MediaStream | null>(null);
  let stateName = $state<'idle' | 'waiting' | 'live' | 'failed'>('idle');
  let generation = 0;
  function stop() {
    generation++;
    release(stream);
    stream = null;
    stateName = 'idle';
  }
  async function start() {
    if (stateName === 'waiting' || stream) return;
    const ticket = ++generation;
    stateName = 'waiting';
    try {
      if (!getAudioContext()) throw new Error('Web Audio unavailable');
      const next = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      if (generation !== ticket) {
        release(next);
        return;
      }
      stream = next;
      stateName = 'live';
      for (const track of next.getAudioTracks())
        track.addEventListener(
          'ended',
          () => {
            if (generation === ticket) stop();
          },
          { once: true }
        );
    } catch {
      if (generation === ticket) stateName = 'failed';
    }
  }
  onDestroy(stop);
  return {
    get stream() {
      return stream;
    },
    get status() {
      return stateName;
    },
    start,
    stop
  };
}
