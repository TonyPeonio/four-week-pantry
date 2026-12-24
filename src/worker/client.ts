import { answerJob, type Answers, type Job } from './jobs.ts';

let worker: Worker | null | undefined;
let nextId = 1;
const open = new Map<number, { job: Job; resolve: (value: never) => void; reject: (error: Error) => void }>();

function start(): Worker | null {
  try {
    const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const waiting = open.get(data.id);
      open.delete(data.id);
      if (data.error !== undefined) waiting?.reject(new Error(data.error));
      else waiting?.resolve(data.result as never);
    };
    // If the worker cannot run at all, do the work on the page instead.
    w.onerror = () => {
      worker = null;
      const jobs = [...open.values()];
      open.clear();
      for (const { job, resolve, reject } of jobs) onPage(job).then(resolve as (v: unknown) => void, reject);
    };
    return w;
  } catch {
    return null;
  }
}

const onPage = (job: Job) =>
  new Promise<unknown>((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(answerJob(job));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }, 30);
  });

export function runJob<J extends Job>(job: J): Promise<Answers[J['type']]> {
  if (worker === undefined) worker = start();
  if (!worker) return onPage(job) as Promise<Answers[J['type']]>;
  const id = nextId++;
  return new Promise((resolve, reject) => {
    open.set(id, { job, resolve: resolve as (value: never) => void, reject });
    worker!.postMessage({ id, job });
  });
}
