import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, X, ZoomIn } from 'lucide-react';
import './walkthrough.css';

export type ImportGuideStep = { id: string; title: string; description: string; actions: string[]; active?: boolean; focus?: { x: number; y: number; width: number; height: number } };
export type ImportGuide = { active?: boolean; image: string; width: number; height: number; steps: ImportGuideStep[] };

export default function ScheduleImportTutorial({ guide, initialOpen = false, openForTour }: { guide?: ImportGuide; initialOpen?: boolean; openForTour?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [stepId, setStepId] = useState(guide?.steps[0]?.id);
  const [wholeImage, setWholeImage] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (openForTour !== undefined) setOpen(openForTour); }, [openForTour]);
  if (!guide || guide.active === false || !guide.image) return null;
  const steps = guide.steps.filter(step => step && step.active !== false);
  if (!steps.length) return null;
  const index = Math.max(0, steps.findIndex(step => step.id === stepId));
  const step = steps[index];
  const focus = wholeImage || !step.focus ? { x: 0, y: 0, width: guide.width, height: guide.height } : step.focus;
  const move = (id: string) => { setStepId(id); setWholeImage(false); requestAnimationFrame(() => heading.current?.focus()); };
  return <section className="import-guide" data-import-tour="format" aria-label="Tutorial para importar horarios">
    <div className="import-guide__intro"><div><h3><CircleHelp size={18} aria-hidden/> Formato de la imagen de horario</h3><p>Referencia real con zoom en columnas, categorías, fechas y horas.</p></div><button type="button" className="admin-btn admin-btn--ghost" aria-expanded={open} aria-controls="import-guide-body" onClick={() => setOpen(!open)}>{open ? <X size={16}/> : <CircleHelp size={16}/>} {open ? 'Cerrar referencia' : 'Ver formato de imagen'}</button></div>
    {open && <div id="import-guide-body"><nav className="import-guide__tabs" aria-label="Pasos del tutorial de horarios">{steps.map((item, i) => <button key={item.id} type="button" aria-current={index === i ? 'step' : undefined} onClick={() => move(item.id)}>{i + 1}. {item.title}</button>)}</nav>
      <section className="import-guide__step"><p className="admin-kicker">PASO {index + 1} DE {steps.length}</p><h4 tabIndex={-1} ref={heading}>{step.title}</h4><p>{step.description}</p><ol>{step.actions.map(action => <li key={action}>{action}</li>)}</ol>
        {<><button type="button" className="admin-btn admin-btn--ghost" aria-pressed={wholeImage} onClick={() => setWholeImage(!wholeImage)}><ZoomIn size={16}/>{wholeImage ? 'Ampliar detalle' : 'Ver imagen completa'}</button>
          <div className="import-guide__focus" style={{ aspectRatio: `${focus.width} / ${focus.height}`, maxWidth: 420 * focus.width / focus.height }}><img src={guide.image} alt={`Horario semanal de referencia. Detalle: ${step.title}.`} style={{ width: `${guide.width / focus.width * 100}%`, left: `${-focus.x / focus.width * 100}%`, top: `${-focus.y / focus.height * 100}%` }}/></div>
          <p className="import-guide__caption">Referencia: semana del 28 de septiembre al 04 de octubre de 2026. La ampliación solo muestra un detalle: al importar, conservá la imagen completa.</p>
          {step.focus && !wholeImage && <div className="import-guide__overview" aria-label="Ubicación del detalle en la imagen completa"><img src={guide.image} alt="Horario completo con la zona ampliada marcada en naranja"/><span style={{ left: `${focus.x / guide.width * 100}%`, top: `${focus.y / guide.height * 100}%`, width: `${focus.width / guide.width * 100}%`, height: `${focus.height / guide.height * 100}%` }}/></div>}
        </>}
        <div className="walkthrough-footer"><span>Podés consultar esta guía en cualquier momento.</span><div><button type="button" className="admin-btn admin-btn--ghost" disabled={index === 0} onClick={() => move(steps[index - 1].id)}><ArrowLeft size={16}/>Anterior</button><button type="button" className="admin-btn admin-btn--primary" onClick={() => index === steps.length - 1 ? setOpen(false) : move(steps[index + 1].id)}>{index === steps.length - 1 ? 'Cerrar referencia' : 'Siguiente'}<ArrowRight size={16}/></button></div></div>
      </section>
    </div>}
  </section>;
}
