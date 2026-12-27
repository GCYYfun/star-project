import { onDestroy, untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';

export type AttachmentUpload =
  | { status: 'uploading'; progress: number }
  | { status: 'complete' }
  | { status: 'cancelled' }
  | { status: 'failed'; error: unknown };

export type AttachmentUploader = (
  file: File,
  context: {
    signal: AbortSignal;
    attempt: number;
    /** Fraction transferred, between 0 and 1. Resolve only after acceptance. */
    report: (fraction: number) => void;
  }
) => Promise<void>;

export type AttachmentUploads = {
  get: (file: File) => AttachmentUpload | undefined;
  cancel: (file: File) => void;
  retry: (file: File) => void;
};

type Job = {
  controller: AbortController;
  attempt: number;
  state: AttachmentUpload;
};

/** Call at component initialization. Observe draft files only, never sent history.
 * Keep this owner mounted if previews are replaced during a conversation switch. */
export function createAttachmentUploads(
  files: () => readonly File[],
  upload: AttachmentUploader
): AttachmentUploads {
  const jobs = new SvelteMap<File, Job>();

  async function start(file: File, attempt: number) {
    const job = $state<Job>({
      controller: new AbortController(),
      attempt,
      state: { status: 'uploading', progress: 0 }
    });
    jobs.set(file, job);
    // A transport can still deliver progress or a receipt after abort.
    const current = () =>
      jobs.get(file) === job && job.state.status === 'uploading' ? job.state : undefined;
    try {
      await upload(file, {
        attempt,
        signal: job.controller.signal,
        report(fraction) {
          const transfer = current();
          if (!transfer || !Number.isFinite(fraction)) return;
          transfer.progress = Math.max(transfer.progress, Math.min(fraction, 1));
        }
      });
      if (current()) job.state = { status: 'complete' };
    } catch (error) {
      if (current()) job.state = { status: 'failed', error };
    }
  }
  function release(file: File, job: Job) {
    jobs.delete(file);
    if (job.state.status === 'uploading') job.controller.abort();
  }

  $effect(() => {
    const wanted = new Set(files());
    // A progress update must never restart another file's transfer.
    untrack(() => {
      for (const [file, job] of jobs) if (!wanted.has(file)) release(file, job);
      for (const file of wanted) if (!jobs.has(file)) void start(file, 1);
    });
  });
  onDestroy(() => {
    for (const [file, job] of jobs) release(file, job);
  });

  return {
    get: (file) => jobs.get(file)?.state,
    cancel(file) {
      const job = jobs.get(file);
      if (job?.state.status !== 'uploading') return;
      job.state = { status: 'cancelled' };
      job.controller.abort();
    },
    retry(file) {
      const job = jobs.get(file);
      if (job && (job.state.status === 'failed' || job.state.status === 'cancelled'))
        void start(file, job.attempt + 1);
    }
  };
}
