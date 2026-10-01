import { useEffect, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import './walkthrough.css';
import WalkthroughBubble from './WalkthroughBubble';

export type ImportTourStep = { id: string; title: string; instruction: string; stage: 'upload' | 'review' | 'done'; target: string; gate?: 'file' | 'analysis' | 'row' | 'category' | 'venue' | 'time' | 'save'; active?: boolean };
export function canAdvanceImportTour(gate: ImportTourStep['gate'], state: { hasFile: boolean; hasRow: boolean; included: boolean; category: boolean; venue: boolean; time: boolean; stage: ImportTourStep['stage']; busy: boolean }) {
  if (state.busy) return false;
  if (gate === 'file') return state.hasFile;
  if (gate === 'analysis') return state.stage === 'review';
  if (gate === 'save') return state.stage === 'done';
  if (gate === 'row') return state.hasRow;
  if (gate === 'category') return state.hasRow && (!state.included || state.category);
  if (gate === 'venue') return state.hasRow && (!state.included || state.venue);
  if (gate === 'time') return state.hasRow && (!state.included || state.time);
  return true;
}

export default function ImportWalkthrough({ steps: source, stage, enabled, onEnable, onClose, onStep, state, targetOverride, instructionOverride, offset = 0 }: { steps: ImportTourStep[]; stage: ImportTourStep['stage']; enabled: boolean; onEnable: () => void; onClose: () => void; onStep: (id: string) => void; state: Parameters<typeof canAdvanceImportTour>[1]; targetOverride?: string; instructionOverride?: string; offset?: number }) {
  const steps = source.filter(step => step.active !== false);
  const [id, setId] = useState(steps.find(step => step.stage === stage)?.id);
  const index = Math.max(0, steps.findIndex(step => step.id === id));
  const step = steps[index];
  useEffect(() => {
    if (enabled && !steps.some(item => item.id === id && item.stage === stage)) setId(steps.find(item => item.stage === stage)?.id);
  }, [enabled, stage, id, source]);
  useEffect(() => { if (enabled && step?.stage === stage) onStep(step.id); }, [enabled, step?.id, stage, onStep]);
  if (!steps.length) return null;
  if (!enabled) return <div className="import-tour-launch"><button type="button" className="admin-btn admin-btn--ghost" onClick={() => { setId(steps.find(item => item.stage === stage)?.id); onEnable(); }}><CircleHelp size={18}/>Recorrer la importación paso a paso</button></div>;
  if (!step || step.stage !== stage) return null;
  const previous = steps[index - 1], next = steps[index + 1];
  const waitingForAction = step.gate === 'analysis' || step.gate === 'save';
  return <WalkthroughBubble id={step.id} target={'[data-import-tour="' + (targetOverride || step.target) + '"]'} title={step.title} description={instructionOverride || step.instruction} index={index + offset} total={steps.length + offset} onClose={onClose} onPrevious={previous?.stage === stage && !state.busy ? () => setId(previous.id) : undefined} onNext={waitingForAction ? undefined : () => !next || next.stage !== stage ? onClose() : setId(next.id)} disabled={!canAdvanceImportTour(step.gate, state)} nextLabel={!next ? 'Terminar' : 'Siguiente'} waiting={waitingForAction ? state.busy ? 'Esperá a que termine…' : 'Pulsá el botón marcado.' : undefined}/>;
}
