import { answerJob, type Job } from './jobs.ts';

// Runs the heavy planning away from the page, so buttons and scrolling never freeze.
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage(message: unknown): void };
scope.onmessage = ({ data: { id, job } }) => {
  try {
    scope.postMessage({ id, result: answerJob(job) });
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
