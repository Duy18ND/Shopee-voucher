// Runs optimizer-heavy work off the UI thread: 8 shops × 12 vouchers can take ~1 s, and analyze()
// re-runs the optimizer once per used voucher and per wishlist item.

import { analyze } from '@/core/rating';
import { budgetGuard, buildPlan } from '@/core/plan';
import type { ComputeRequest, ComputeResponse } from './compute';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ComputeRequest>) => void) | null;
  postMessage: (message: ComputeResponse) => void;
};

function run(req: ComputeRequest): unknown {
  switch (req.task) {
    case 'analyze':
      return analyze(req.input, req.wishlist, req.thresholds, req.addItemMaxRatio);
    case 'plan':
      return {
        plan: buildPlan(req.spec, req.base, req.knownItems, req.hunts, req.thresholds),
        guard: budgetGuard({ ...req.base, items: req.cart }, req.knownItems.filter((i) => req.spec.itemIds.includes(i.id)), req.spec.budget),
      };
  }
}

scope.onmessage = (e) => {
  const started = performance.now();
  try {
    scope.postMessage({ id: e.data.id, result: run(e.data), ms: performance.now() - started });
  } catch (error) {
    scope.postMessage({ id: e.data.id, error: String(error), ms: performance.now() - started });
  }
};
