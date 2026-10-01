import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, LoaderCircle, X } from 'lucide-react';
import { fromCostaRicaInput, toCostaRicaInput } from './form';

export function AdminModal({ title, onClose, children, wide = false, busy = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    const header = dialog.querySelector<HTMLElement>('.admin-modal__head')!;
    const measureHeader = () => dialog.style.setProperty('--admin-modal-header-height', `${header.getBoundingClientRect().height}px`);
    const resize = new ResizeObserver(measureHeader);
    measureHeader(); resize.observe(header);
    return () => { resize.disconnect(); dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className={`admin-modal ${wide ? 'admin-modal--wide' : ''}`} aria-labelledby={titleId} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <header className="admin-modal__head" data-walkthrough-scroll-header><div><p className="admin-kicker">CORAZÓN MORAVIANO / ADMINISTRACIÓN</p><h2 id={titleId}>{title}</h2></div><button type="button" className="admin-icon" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={20}/></button></header>
    <div className="admin-modal__body">{children}</div>
  </dialog>;
}

export function ConfirmDialog({ title, message, onConfirm, onCancel, busy = false }: { title: string; message: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  return <AdminModal title={title} onClose={onCancel} busy={busy}><p>{message}</p><div className="admin-form-actions"><button type="button" className="admin-btn admin-btn--ghost" disabled={busy} onClick={onCancel}>Cancelar</button><button type="button" className="admin-btn admin-btn--danger" disabled={busy} onClick={onConfirm}>{busy ? 'Procesando…' : 'Confirmar'}</button></div></AdminModal>;
}

export function LoadingState({ children = 'Cargando…' }: { children?: ReactNode }) { return <div className="admin-empty" role="status"><LoaderCircle className="spin" size={20}/>{children}</div>; }
export function EmptyState({ children }: { children: ReactNode }) { return <div className="admin-empty">{children}</div>; }
export function StatusBadge({ visible, children }: { visible: boolean; children?: ReactNode }) { return <span className={`admin-badge ${visible ? 'admin-badge--visible' : ''}`}>{children || (visible ? 'Visible' : 'Borrador')}</span>; }

type PickerProps = { id?: string; value: string; onChange: (value: string) => void; required?: boolean; invalid?: boolean };
export function TimePicker({ id, value, onChange, required, invalid }: PickerProps) {
  const valid = /^([01]\d|2[0-3]):[0-5]\d/.test(value);
  const hour = valid ? Number(value.slice(0, 2)) : null;
  const minute = valid ? value.slice(3, 5) : '';
  const [pendingHour, setPendingHour] = useState('');
  const [pendingMinute, setPendingMinute] = useState('');
  const [pendingPeriod, setPendingPeriod] = useState('AM');
  const h = hour === null ? pendingHour : String(hour % 12 || 12);
  const m = valid ? minute : pendingMinute;
  const period = hour === null ? pendingPeriod : hour >= 12 ? 'PM' : 'AM';
  const change = (nextH: string, nextM: string, nextP: string) => {
    setPendingHour(nextH); setPendingMinute(nextM); setPendingPeriod(nextP);
    if (nextH && nextM) onChange(`${String(Number(nextH) % 12 + (nextP === 'PM' ? 12 : 0)).padStart(2, '0')}:${nextM}`);
    else onChange('');
  };
  return <div className="admin-time" role="group" aria-label="Hora en Costa Rica"><select id={id} aria-label="Hora" aria-invalid={invalid} required={required} value={h} onChange={e => change(e.target.value, m || '00', period)}><option value="">Hora</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select><span>:</span><select aria-label="Minutos" aria-invalid={invalid} value={m} onChange={e => change(h, e.target.value, period)}><option value="">Min.</option>{Array.from({ length: 60 }, (_, i) => <option key={i} value={String(i).padStart(2, '0')}>{String(i).padStart(2, '0')}</option>)}</select><select aria-label="AM o PM" value={period} onChange={e => change(h, m, e.target.value)}><option>AM</option><option>PM</option></select>{(value || h || m) && <button type="button" className="admin-icon" aria-label="Borrar hora" onClick={() => { setPendingHour(''); setPendingMinute(''); onChange(''); }}><X size={14}/></button>}</div>;
}

const pad = (n: number) => String(n).padStart(2, '0');
const months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
function dateText(value: string) { return /^\d{4}-\d{2}-\d{2}/.test(value) ? `${value.slice(8,10)}/${value.slice(5,7)}/${value.slice(0,4)}` : value.split('T')[0]; }

export function DateTimePicker({ id, value, onChange, required, invalid, dateOnly = false }: PickerProps & { dateOnly?: boolean }) {
  const today = toCostaRicaInput(new Date().toISOString()).slice(0, 10);
  const initialDate = /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : today;
  const [month, setMonth] = useState(initialDate.slice(0,7));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(dateText(value));
  const calendarId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const time = value.includes('T') ? value.split('T')[1] : '';
  useEffect(() => { setDraft(dateText(value)); }, [value]);
  const year = Number(month.slice(0,4)), mon = Number(month.slice(5,7));
  const offset = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const move = (amount: number) => { const date = new Date(Date.UTC(year, mon - 1 + amount, 1)); setMonth(date.toISOString().slice(0,7)); };
  const selectDate = (day: string) => { onChange(dateOnly ? day : `${day}T${time || '09:00'}`); setOpen(false); trigger.current?.focus(); };
  let preview = '';
  try { if (value && !dateOnly) { const iso = fromCostaRicaInput(value); if (iso) preview = new Intl.DateTimeFormat('es-CR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Costa_Rica', hour12: true }).format(new Date(iso)); } } catch { /* Invalid typed input is surfaced by the form. */ }
  return <div className="admin-date-picker"><div className="admin-date-input"><input id={id} inputMode="numeric" placeholder="DD/MM/AAAA" aria-label="Fecha, día mes año" aria-invalid={invalid} required={required} value={draft} onChange={e => { const raw = e.target.value; setDraft(raw); const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw); const date = match ? `${match[3]}-${match[2]}-${match[1]}` : raw; onChange(!date ? '' : dateOnly ? date : `${date}T${time || '09:00'}`); }}/><button ref={trigger} type="button" className="admin-icon" aria-label="Abrir calendario" aria-expanded={open} aria-controls={calendarId} onClick={() => { setOpen(!open); setMonth(initialDate.slice(0,7)); }}><CalendarDays size={19}/></button></div>
    {open && <div className="admin-calendar-picker" id={calendarId} role="group" aria-label="Calendario" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>
      <div className="admin-calendar-picker__nav"><button type="button" className="admin-icon" aria-label="Mes anterior" onClick={() => move(-1)}><ChevronLeft size={16}/></button><select aria-label="Mes" value={mon} onChange={e => setMonth(`${year}-${pad(Number(e.target.value))}`)}>{months.map((m,i) => <option key={m} value={i+1}>{m}</option>)}</select><select aria-label="Año" value={year} onChange={e => setMonth(`${e.target.value}-${pad(mon)}`)}>{Array.from({length:301},(_,i) => <option key={1900+i} value={1900+i}>{1900+i}</option>)}</select><button type="button" className="admin-icon" aria-label="Mes siguiente" onClick={() => move(1)}><ChevronRight size={16}/></button></div>
      <div className="admin-calendar-picker__days">{['L','M','M','J','V','S','D'].map((d,i) => <span aria-hidden="true" key={i}>{d}</span>)}{Array.from({length:offset},(_,i) => <span key={`blank-${i}`}/>)}{Array.from({length:count},(_,i) => { const date = `${month}-${pad(i+1)}`; return <button type="button" key={date} className={date === value.slice(0,10) ? 'selected' : date === today ? 'today' : ''} aria-label={`${i+1} de ${months[mon-1]} de ${year}`} aria-pressed={date === value.slice(0,10)} onClick={() => selectDate(date)} onKeyDown={e => { const delta = ({ ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7 } as Record<string,number>)[e.key]; if (delta) { e.preventDefault(); const buttons = e.currentTarget.parentElement?.querySelectorAll('button'); buttons?.[Math.max(0,Math.min(count-1,i+delta))]?.focus(); } }}>{i+1}</button>; })}</div><button type="button" className="admin-btn admin-btn--ghost" onClick={() => selectDate(today)}>Hoy</button>
    </div>}
    {!dateOnly && <TimePicker value={time} onChange={t => onChange(`${/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0,10) : ''}T${t}`)} invalid={invalid}/>}
    {preview && <small className="admin-date-preview">{preview} · Costa Rica</small>}
  </div>;
}

export function SearchableSelect({ id, value, onChange, options, placeholder = 'Sin asignar', required, invalid }: PickerProps & { options: {value: string;label: string}[]; placeholder?: string }) {
  const [search, setSearch] = useState('');
  const list = options.filter(o => o.value === value || o.label.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')));
  const selectedLabel = options.find(option => option.value === value)?.label;
  return <div className="admin-relation">{options.length > 7 && <input type="search" aria-label="Filtrar opciones" placeholder="Buscar…" value={search} onChange={e => setSearch(e.target.value)}/>}<select id={id} aria-invalid={invalid} value={value} required={required} onChange={e => onChange(e.target.value)}><option value="">{placeholder}</option>{list.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>{selectedLabel && <small className="admin-relation__selection" aria-hidden="true">{selectedLabel}</small>}</div>;
}
