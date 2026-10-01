import type { ReactNode } from 'react';

export type GuideStep = { id: string; title: string; description: string; actions: string[]; fields?: string[]; route?: string; target?: string; active?: boolean; content?: ReactNode };
export type SectionGuide = { id: string; title: string; description: string; actions: string[]; active?: boolean };
export const availableGuideSteps = (steps: Array<GuideStep | undefined>): GuideStep[] => steps.filter((step): step is GuideStep => !!step && step.active !== false);
export const walkthroughKey = (userId: string) => `moravia:admin-walkthrough:v1:${userId}`;
export function hasSeenWalkthrough(userId: string): boolean {
  try { return localStorage.getItem(walkthroughKey(userId)) === 'seen'; } catch { return false; }
}
export function rememberWalkthrough(userId: string) {
  try { localStorage.setItem(walkthroughKey(userId), 'seen'); } catch { /* Account metadata also stores completion. */ }
}
export function shouldOfferWalkthrough(userId: string, metadata: Record<string, unknown>, wasSeen = hasSeenWalkthrough): boolean {
  return metadata.admin_walkthrough_v1 !== true && !wasSeen(userId);
}
