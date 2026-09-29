import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react'
import { displayDay, displayTime } from '../lib/calendar'
import type { ReviewedScheduleEntry } from '../lib/scheduleImport'

export type ReviewRow = ReviewedScheduleEntry & { selected: boolean; decision: 'insert' | 'keep' | 'update' | 'skip'; sourceRow: number | null }
export type SourceEvidence = { width: number; height: number; cells: { x: number; y: number; width: number; height: number; firstRow: number; lastRow: number }[] }
type Result = { status: 'complete' | 'review' | 'invalid'; errors: string[]; warnings: string[] }
type Props = {
  children?: ReactNode;
  rows: ReviewRow[]; editing: number | null; preview: string; evidence: SourceEvidence | null; busy: boolean;
  categories: { id: string; name: string }[]; validation: (row: ReviewRow) => Result;
  onSelect: (index: number) => void; onToggle: (index: number, checked: boolean) => void;
  onAdd: () => void; onRemove: (index: number) => void; onSplit: (index: number) => void; onMerge: (from: number, into: number) => void;
}
const labels = { TRAINING: 'Entrenamiento', MATCH: 'Partido', OTHER: 'Otra actividad', NEEDS_REVIEW: 'Tipo pendiente' }
const colors = ['#e5a3ed', '#ba9bf4', '#4adbd2', '#54b9ec', '#88cf67', '#f4d76d', '#f4a9a9']
const colorFor = (value: string) => {
  const name = value.toLocaleLowerCase('es')
  if (name.includes('u13') && name.includes('femenino')) return '#f4e96b'
  if (name.includes('u15') && name.includes('femenino')) return '#e5a3ed'
  if (name.includes('u17') && name.includes('femenino')) return '#ba9bf4'
  if (name.includes('u19') && name.includes('femenino')) return '#ea79e8'
  if (name.includes('selección') && name.includes('femenino')) return '#4adbd2'
  if (name.includes('u15') && name.includes('masculino')) return '#43d88e'
  if (name.includes('masculino')) return '#54b9ec'
  return colors[[...value].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % colors.length]
}

export default function ScheduleComparison({ children, rows, editing, preview, evidence, busy, categories, validation, onSelect, onToggle, onAdd, onRemove, onSplit, onMerge }: Props) {
  const [zoom, setZoom] = useState(1)
  const [mergeFrom, setMergeFrom] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const selectedRow = editing === null ? null : rows[editing]
  const region = useMemo(() => {
    if (!evidence || !selectedRow || selectedRow.sourceRow === null || evidence.width <= 0 || evidence.height <= 0) return null
    const cells = evidence.cells.filter(cell => cell.firstRow <= selectedRow.sourceRow! && cell.lastRow >= selectedRow.sourceRow!)
    if (!cells.length) return null
    const left = Math.min(...cells.map(cell => cell.x)), top = Math.min(...cells.map(cell => cell.y))
    const right = Math.max(...cells.map(cell => cell.x + cell.width)), bottom = Math.max(...cells.map(cell => cell.y + cell.height))
    return { left: `${left / evidence.width * 100}%`, top: `${top / evidence.height * 100}%`, width: `${(right - left) / evidence.width * 100}%`, height: `${(bottom - top) / evidence.height * 100}%`, centerX: (left + right) / (2 * evidence.width), centerY: (top + bottom) / (2 * evidence.height) }
  }, [evidence, selectedRow])
  useEffect(() => {
    if (!region || !stage.current || !viewport.current) return
    const target = viewport.current
    target.scrollTo({ left: stage.current.clientWidth * region.centerX - target.clientWidth / 2, top: stage.current.clientHeight * region.centerY - target.clientHeight / 2, behavior: 'smooth' })
  }, [region, zoom])
  const grouped = useMemo(() => {
    const map = new Map<string, number[]>()
    rows.map((_, index) => index).sort((a, b) => `${rows[a].date || '9999'}${rows[a].start_time || '99'}`.localeCompare(`${rows[b].date || '9999'}${rows[b].start_time || '99'}`)).forEach(index => {
      const day = rows[index].date || 'Sin fecha'
      map.set(day, [...(map.get(day) || []), index])
    })
    return [...map]
  }, [rows])
  const panStart = (event: PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || !viewport.current) return
    drag.current = { x: event.clientX, y: event.clientY, left: viewport.current.scrollLeft, top: viewport.current.scrollTop }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const panMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !viewport.current) return
    viewport.current.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
    viewport.current.scrollTop = drag.current.top - (event.clientY - drag.current.y)
  }
  const reset = () => { setZoom(1); viewport.current?.scrollTo({ left: 0, top: 0 }) }
  return <div className="schedule-import-review">
    <aside className="schedule-original" ref={frame}>
      <div className="schedule-compare-head"><h3>Imagen original</h3><div className="schedule-image-tools"><button type="button" aria-label="Reducir zoom" disabled={zoom <= 1} onClick={() => setZoom(value => Math.max(1, value - .5))}><Minus size={15}/></button><span>{Math.round(zoom * 100)}%</span><button type="button" aria-label="Ampliar zoom" disabled={zoom >= 4} onClick={() => setZoom(value => Math.min(4, value + .5))}><Plus size={15}/></button><button type="button" aria-label="Restablecer zoom" onClick={reset}><RotateCcw size={15}/></button><button type="button" aria-label="Pantalla completa" onClick={() => void frame.current?.requestFullscreen()}><Maximize2 size={15}/></button></div></div>
      <div className="schedule-image-viewport" ref={viewport} onPointerDown={panStart} onPointerMove={panMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <div className="schedule-image-stage" ref={stage} style={{ width: `${zoom * 100}%` }}><img src={preview} alt="Horario original para verificar la extracción" draggable={false}/>{region && <div className="schedule-image-highlight" style={{ left: region.left, top: region.top, width: region.width, height: region.height }} aria-hidden="true"/>}</div>
      </div>
      <p>{region ? 'Fila original resaltada. Arrastrá para desplazar la imagen ampliada.' : 'Compará cada dato con la imagen. Si no hay coordenadas OCR, buscá la fila manualmente.'}</p>
    </aside>
    <section className="schedule-review-records" aria-label="Horario generado">
      <div className="schedule-compare-head"><div><h3>Horario generado</h3><small>Los cambios aparecen aquí antes de importar.</small></div><button type="button" className="admin-btn admin-btn--ghost" disabled={busy || rows.length >= 100} onClick={onAdd}><Plus size={15}/> Agregar actividad</button></div>
      <div className="schedule-generated">
        {grouped.map(([day, indices]) => <section className="schedule-generated-day" key={day}><h4>{day === 'Sin fecha' ? day : displayDay(day, true)}</h4>{indices.map(index => { const row = rows[index], result = validation(row), label = categories.find(category => category.id === row.category_id)?.name || row.category || 'Categoría pendiente'; return <article key={index} className={`schedule-generated-card schedule-generated-card--${result.status} ${editing === index ? 'is-selected' : ''} ${!row.selected ? 'is-skipped' : ''}`} style={{ borderLeftColor: colorFor(label) }}><div className="schedule-generated-card__top"><label><input type="checkbox" checked={row.selected} disabled={busy} onChange={event => onToggle(index, event.target.checked)}/>Importar</label><span className={`schedule-validation schedule-validation--${result.status}`}>{result.status === 'complete' ? 'Completo' : result.status === 'review' ? 'Revisar' : 'Corregir'}</span></div><strong>{label}</strong><p className="schedule-generated-card__type">{labels[row.type]} · {row.title || 'Sin título'}</p><dl><div><dt>Convocatoria</dt><dd>{row.call_time ? displayTime(row.call_time) : '—'}</dd></div><div><dt>Horario</dt><dd>{row.start_time ? displayTime(row.start_time) : 'Pendiente'}{row.end_time ? ` – ${displayTime(row.end_time)}` : ''}</dd></div><div><dt>Sede / cancha</dt><dd>{row.venue || 'Pendiente'}{row.court ? ` · ${row.court}` : ''}</dd></div><div><dt>Entrenadores</dt><dd>{row.coaches.join(', ') || '—'}</dd></div><div><dt>Observaciones</dt><dd>{row.notes || '—'}</dd></div><div><dt>Uniforme</dt><dd>{row.uniform || '—'}</dd></div>{row.competition && <div><dt>Competición</dt><dd>{row.competition}</dd></div>}{row.type === 'MATCH' && <div><dt>Rival</dt><dd>{row.opponent_name || 'Pendiente'}</dd></div>}</dl><div className="schedule-generated-card__actions"><button type="button" onClick={() => onSelect(index)} disabled={busy}>Editar</button><button type="button" onClick={() => onSplit(index)} disabled={busy || rows.length >= 100}>Dividir</button><button type="button" onClick={() => { setMergeFrom(index) }} disabled={busy || rows.length < 2}>{mergeFrom === index ? 'Elegí otra fila' : 'Combinar'}</button>{mergeFrom !== null && mergeFrom !== index && <button type="button" onClick={() => { onMerge(mergeFrom, index); setMergeFrom(null) }} disabled={busy}>Unir aquí</button>}<button type="button" onClick={() => onRemove(index)} disabled={busy || rows.length < 2}>Quitar</button></div></article> })}</section>)}
      </div>
      {children}
    </section>
  </div>
}
