// behavior.ts — pure B8-1-E utility scoring for autonomous action candidates.
// No DOM/three.js dependency: the runtime supplies distance and the shared quest EvalContext.

import type { ActionDef, AssetDef, BehaviorData } from './data';
import { evaluate, type EvalContext } from './quests';
import { expectationOf, type Foresight } from './foresight';

export interface BehaviorScoreContext {
  behavior: BehaviorData;
  eval: EvalContext;
  distance: number;
  /** With it, an action also counts for what it leads to: heating an arepa for eating one. */
  foresight?: Foresight;
}

export interface BehaviorCandidate<T = unknown> {
  asset: AssetDef;
  action: ActionDef;
  distance: number;
  value?: T;
}

export interface ScoredBehaviorCandidate<T = unknown> {
  candidate: BehaviorCandidate<T>;
  score: number;
}

function finite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Locked formula: weighted need deficits × this action's EFFECTIVE gain rates (raw needGains
 * scaled by the candidate asset's needMultipliers via the shared effectiveNeedGain helper, so the
 * scorer ranks a luxury sofa above a bad one exactly as the sim tick will reward it), minus
 * distance, plus matching condition-gated rule bonuses. personalityAffinity scales the rule term.
 * The multiplied asset is the candidate's own asset: for seat-target assets (sofa/bed/chair) the
 * sit/sleep action targets the asset itself, which is also the perched seat, so scorer and sim
 * tick credit the very same asset's multipliers. With `foresight`, the gains of what the action
 * leads to are in it too (game/foresight.ts). */
export function scoreCandidate(asset: AssetDef, action: ActionDef, ctx: BehaviorScoreContext): number {
  const needScale = finite(ctx.behavior.weights?.needDeficit);
  const urgency = finite(ctx.behavior.weights?.urgency);
  const distanceScale = finite(ctx.behavior.weights?.distance);
  const affinityScale = finite(ctx.behavior.weights?.personalityAffinity);
  let needUtility = 0;

  for (const [needId, gain] of Object.entries(expectationOf(action, asset, ctx.foresight).gains)) {
    const current = ctx.eval.needs[needId];
    if (!Number.isFinite(current)) continue;
    const deficit = Math.max(0, 100 - current);
    const needWeight = finite(ctx.behavior.needWeights?.[needId], 1);
    // An empty need shouts; one that is merely down a bit does not.
    needUtility += deficit * (1 + urgency * (deficit / 100) ** 3) * needWeight * gain;
  }

  let ruleBonus = 0;
  for (const rule of ctx.behavior.rules ?? []) {
    if (rule.enabled === false) continue;
    if (rule.action && rule.action !== action.id) continue;
    if (rule.assetId && rule.assetId !== asset.id) continue;
    if (rule.assetCategory && rule.assetCategory !== asset.category) continue;
    if (rule.conditions && !evaluate(rule.conditions, ctx.eval)) continue;
    ruleBonus += finite(rule.scoreBonus);
  }

  return needScale * needUtility
    - distanceScale * Math.max(0, finite(ctx.distance))
    + affinityScale * ruleBonus;
}

/** Stable first-wins ties preserve placed-object/action ordering. A score must be strictly above
 * decisionThreshold; equal-to-threshold intentionally produces no autonomous decision. */
export function pickBest<T>(
  candidates: readonly BehaviorCandidate<T>[],
  ctx: Omit<BehaviorScoreContext, 'distance'>,
): ScoredBehaviorCandidate<T> | null {
  let best: ScoredBehaviorCandidate<T> | null = null;
  for (const candidate of candidates) {
    const score = scoreCandidate(candidate.asset, candidate.action, { ...ctx, distance: candidate.distance });
    if (!best || score > best.score) best = { candidate, score };
  }
  const threshold = finite(ctx.behavior.decisionThreshold);
  return best && best.score > threshold ? best : null;
}
