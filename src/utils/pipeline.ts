import { LeadStage } from '../types/erp';

const FORWARD_STAGES: LeadStage[] = [
  'NEW',
  'QUALIFIED',
  'SOLUTION',
  'SURVEY',
  'DEMO_SAMPLE',
  'QUOTING',
  'NEGOTIATION',
  'WON'
];

/** True when moving the opportunity to `target` is a forward step (never regresses WON/LOST/ON_HOLD). */
export function shouldAdvanceLeadStage(current: LeadStage, target: LeadStage): boolean {
  if (current === 'LOST' || current === 'ON_HOLD' || current === 'WON') return false;
  if (current === target) return false;
  const from = FORWARD_STAGES.indexOf(current);
  const to = FORWARD_STAGES.indexOf(target);
  if (from < 0 || to < 0) return false;
  return from < to;
}
