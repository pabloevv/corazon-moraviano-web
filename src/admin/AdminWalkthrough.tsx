import { useEffect, useState } from 'react';
import { availableGuideSteps, type GuideStep } from './walkthrough';
import WalkthroughBubble from './WalkthroughBubble';

export default function AdminWalkthrough({ steps: source, onClose, onOpenSection }: { steps: Array<GuideStep | undefined>; onClose: () => void; onOpenSection?: (route: string) => void }) {
  const steps = availableGuideSteps(source);
  const [currentId, setCurrentId] = useState(steps[0]?.id);
  const index = Math.max(0, steps.findIndex(step => step.id === currentId));
  const step = steps[index];
  useEffect(() => { if (step?.route) onOpenSection?.(step.route); }, [step?.id, step?.route, onOpenSection]);
  if (!step) return null;
  return <WalkthroughBubble id={step.id} target={step.target || '[data-admin-tour="help"]'} title={step.title} description={step.description} index={index} total={steps.length} onClose={onClose} onPrevious={index > 0 ? () => setCurrentId(steps[index - 1].id) : undefined} onNext={() => index === steps.length - 1 ? onClose() : setCurrentId(steps[index + 1].id)} nextLabel={index === steps.length - 1 ? 'Terminar' : 'Siguiente'}>
    {step.fields?.length ? <details className="walkthrough-bubble__fields"><summary>Qué podés agregar</summary><p>{step.fields.join(' · ')}</p></details> : null}
    {step.actions[0] && <p className="walkthrough-bubble__tip">{step.actions[0]}</p>}
    {step.content}
  </WalkthroughBubble>;
}
