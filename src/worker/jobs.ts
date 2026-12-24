import { buildCatalog } from '../domain/catalog.ts';
import { buildDemo } from '../domain/demo.ts';
import { generatePlan, type PlanRequest, type PlanResult } from '../domain/planner.ts';
import { findSavings, type SavingIdea } from '../domain/savings.ts';
import type { AppData } from '../domain/types.ts';

export type Job =
  | { type: 'plan'; data: AppData; today: string; request: PlanRequest }
  | { type: 'savings'; data: AppData; today: string }
  | { type: 'demo'; today: string };

export interface Answers { plan: PlanResult; savings: SavingIdea[]; demo: AppData }

export function answerJob(job: Job): Answers[Job['type']] {
  if (job.type === 'plan') return generatePlan(job.data, buildCatalog(job.data), job.today, job.request);
  if (job.type === 'savings') return findSavings(job.data, buildCatalog(job.data), job.today);
  return buildDemo(job.today);
}
