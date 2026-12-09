import { useEffect, useRef, useState } from 'react';
import type { Hunt } from '@/core/hunt';
import { budgetGuard, buildPlan, type BudgetGuard, type SalePlan, type SalePlanSpec } from '@/core/plan';
import { analyze, type RatingThresholds } from '@/core/rating';
import type { CartItem, OptimizerInput } from '@/core/types';

export type ComputeTask =
  | { task: 'analyze'; input: OptimizerInput; wishlist: CartItem[]; thresholds: RatingThresholds; addItemMaxRatio: number }
  | {
      task: 'plan';
      spec: SalePlanSpec;
      base: Omit<OptimizerInput, 'items'>;
      /** Items the plan can pick from (cart + wishlist). */
      knownItems: CartItem[];
      /** Current cart, checked by the budget guard. */
      cart: CartItem[];
      hunts: Hunt[];
      thresholds: RatingThresholds;
    };

export type ComputeRequest = ComputeTask & { id: number };

export interface ComputeResponse {
  id: number;
  result?: unknown;
  error?: string;
  ms: number;
}

export interface PlanResult {
  plan: SalePlan;
  guard: BudgetGuard;
}

export interface ComputeState<T> {
  result?: T;
  /** A newer request is being computed; `result` may be stale. */
  pending: boolean;
  error?: string;
  ms?: number;
}

const DEBOUNCE_MS = 250;

function createWorker(): Worker | undefined {
  try {
    return new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return undefined; // fall back to the UI thread
  }
}

function runInline(task: ComputeTask): unknown {
  if (task.task === 'analyze') return analyze(task.input, task.wishlist, task.thresholds, task.addItemMaxRatio);
  return {
    plan: buildPlan(task.spec, task.base, task.knownItems, task.hunts, task.thresholds),
    guard: budgetGuard({ ...task.base, items: task.cart }, task.knownItems.filter((i) => task.spec.itemIds.includes(i.id)), task.spec.budget),
  } satisfies PlanResult;
}

/**
 * Debounced computation in a Web Worker. A request arriving while the worker is still busy terminates it
 * and starts a fresh one, so typing never queues up stale searches. Pass a memoised request: a new
 * object starts a new computation.
 */
export function useCompute<T>(task: ComputeTask | undefined): ComputeState<T> {
  const [state, setState] = useState<ComputeState<T>>({ pending: false });
  const worker = useRef<Worker | undefined>(undefined);
  const busy = useRef(false);
  const lastId = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    if (!task) {
      lastId.current++; // drop the answer of a computation still running
      setState({ pending: false });
      return;
    }
    setState((s) => (s.pending ? s : { ...s, pending: true }));
    const timer = setTimeout(() => {
      const id = ++lastId.current;
      if (busy.current) {
        worker.current?.terminate();
        worker.current = undefined;
      }
      worker.current ??= createWorker();
      const w = worker.current;
      if (!w) {
        const started = performance.now();
        setState({ result: runInline(task) as T, pending: false, ms: performance.now() - started });
        return;
      }
      busy.current = true;
      w.onmessage = (e: MessageEvent<ComputeResponse>) => {
        if (e.data.id !== lastId.current) return;
        busy.current = false;
        setState((s) => ({ result: (e.data.result as T | undefined) ?? s.result, error: e.data.error, pending: false, ms: e.data.ms }));
      };
      w.onerror = (e) => {
        busy.current = false;
        setState((s) => ({ ...s, pending: false, error: e.message || 'Lỗi khi tính' }));
      };
      w.postMessage({ ...task, id } satisfies ComputeRequest);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [task]);

  return state;
}
