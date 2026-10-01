import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react'
import { displayDay, displayTime } from '../lib/calendar'
import type { ReviewedScheduleEntry } from '../lib/scheduleImport'
import { revealWalkthroughTarget } from './walkthroughScroll'

export type ReviewRow = ReviewedScheduleEntry & { selected: boolean; decision: 'insert' | 'keep' | 'update' | 'skip'; sourceRow: number | null }
export type SourceEvidence = { width: number; height: number; cells: { x: number; y: number; width: number; height: number; firstRow: number; lastRow: number }[] }
type Result = { status: 'complete' | 'review' | 'invalid'; errors: string[]; warnings: string[] }
type Props = {
  showOriginal?: boolean;
  fieldPrefix?: string;
  children?: ReactNode;
  rows: ReviewRow[]; editing: number | null; preview: string; evidence: SourceEvidence | null; busy: boolean;
  categories: { id: string; name: string }[]; validation: (row: ReviewRow) => Result;
  onSelect: (index: number) => void; onToggle: (index: number, checked: boolean) => void;
  onAdd: () => void; onRemove: (index: number) => void; onSplit: (index: number) => void; onMerge: (from: number, into: number) => void;
}
const labels = { TRAINING: 'Entrenamiento', MATCH: 'Partido', OTHER: 'Otra actividad', NEEDS_REVIEW: 'Tipo pendiente' }
type ReviewIssue = { field: string; message: string }
export function scheduleReviewIssues(row: ReviewRow, result: Result): ReviewIssue[] {
  const issues: ReviewIssue[] = []
  if (!row.category_id) issues.push({ field: 'import-category', message: 'Elegí una categoría registrada; el nombre detectado aún no está vinculado.' })
  if (!row.date) issues.push({ field: 'import-date', message: 'Completá la fecha de la actividad.' })
  if (!row.start_time) issues.push({ field: 'import-start_time', message: 'Indicá la hora de inicio. La convocatoria es una hora distinta.' })
  if (!row.venue_id && !row.external_venue_id) issues.push({ field: 'import-venue', message: row.venue ? 'Vinculá la sede detectada o registrala como sede externa.' : 'Elegí una sede o registrá una sede externa.' })
  if (!row.title.trim()) issues.push({ field: 'import-title', message: 'Escribí un título para esta actividad.' })
  if (row.type === 'NEEDS_REVIEW') issues.push({ field: 'import-type', message: 'Confirmá si es entrenamiento, partido u otra actividad.' })
  if (row.type === 'MATCH' && !row.opponent_name?.trim()) issues.push({ field: 'import-opponent_name', message: 'Ingresá el rival. Si todavía no hay rival, elegí Otra actividad.' })
  for (const message of result.errors) {
    const field = /categoría/i.test(message) ? 'import-category' : /fecha/i.test(message) ? 'import-date' : /rival/i.test(message) ? 'import-opponent_name' : /convocatoria/i.test(message) ? 'import-call_time' : /final|fin:/i.test(message) ? 'import-end_time' : /hora|inicio/i.test(message) ? 'import-start_time' : /título/i.test(message) ? 'import-title' : 'import-type'
    if (!issues.some(issue => issue.field === field)) issues.push({ field, message })
  }
  return issues
}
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

export default function ScheduleComparison({ children, rows, editing, preview, evidence, busy, categories, validation, onSelect, onToggle, onAdd, onRemove, onSplit, onMerge, fieldPrefix = 'import', showOriginal = false }: Props) {
  const statusPrefix = useId()
  const originalDetails = useRef<HTMLDetailsElement>(null)
  useEffect(() => { if (showOriginal && originalDetails.current) originalDetails.current.open = true }, [showOriginal])
  const [zoom, setZoom] = useState(1)
  const [mergeFrom, setMergeFrom] = useState<number | null>(null)
  const [filter, setFilter] = useState<'all' | 'missing' | 'ready'>('all')
  const [search, setSearch] = useState('')
  const [focusField, setFocusField] = useState<string | null>(null)
  const issues = rows.map(row => scheduleReviewIssues(row, validation(row)))
  const missing = rows.map((_, index) => index).filter(index => issues[index].length > 0 && rows[index].selected)
  const readyCount = rows.filter((row, index) => row.selected && !issues[index].length).length
  const nextMissing = missing.find(index => index > (editing ?? -1)) ?? missing.find(index => index !== editing)
  useEffect(() => {
    if (!focusField) return
    const field = document.getElementById(focusField)
    field?.focus({ preventScroll: true })
    if (field) revealWalkthroughTarget(field)
    setFocusField(null)
  }, [editing, focusField])
  const jumpToIssue = (index: number, field: string) => { onSelect(index); setFocusField(field.replace(/^import-/, `${fieldPrefix}-`)) }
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
  return <div className="schedule-import-review schedule-review-workspace">
    <div className="schedule-review-toolbar">
      <div><h3>Revisá el horario</h3><p>Rojo: falta información. Elegí una fila o saltá al siguiente pendiente.</p></div>
      <div className="schedule-review-progress" aria-live="polite"><strong>{readyCount} listas</strong><span>{missing.length} seleccionadas con pendientes</span></div>
      <div className="schedule-review-filters" role="group" aria-label="Filtrar actividades">
        {([['all', 'Todas'], ['missing', 'Con pendientes'], ['ready', 'Sin pendientes']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
      <input type="search" aria-label="Buscar actividad por categoría o sede" placeholder="Buscar categoría, sede o título…" value={search} onChange={event => setSearch(event.target.value)}/>
      <button type="button" className="admin-btn admin-btn--primary" disabled={busy || nextMissing === undefined} onClick={() => nextMissing !== undefined && onSelect(nextMissing)}>Siguiente pendiente <ArrowRight size={15}/></button>
    </div>
    <aside data-import-tour="compare" className="schedule-original" ref={frame}>
      <details ref={originalDetails} className="schedule-source-toggle"><summary>Ver imagen original · fila {editing === null ? 'sin seleccionar' : editing + 1}</summary>
      <div className="schedule-compare-head"><h3>Imagen original</h3><div className="schedule-image-tools"><button type="button" aria-label="Reducir zoom" disabled={zoom <= 1} onClick={() => setZoom(value => Math.max(1, value - .5))}><Minus size={15}/></button><span>{Math.round(zoom * 100)}%</span><button type="button" aria-label="Ampliar zoom" disabled={zoom >= 4} onClick={() => setZoom(value => Math.min(4, value + .5))}><Plus size={15}/></button><button type="button" aria-label="Restablecer zoom" onClick={reset}><RotateCcw size={15}/></button><button type="button" aria-label="Pantalla completa" onClick={() => void frame.current?.requestFullscreen()}><Maximize2 size={15}/></button></div></div>
      <div className="schedule-image-viewport" ref={viewport} onPointerDown={panStart} onPointerMove={panMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <div className="schedule-image-stage" ref={stage} style={{ width: `${zoom * 100}%` }}><img src={preview} alt="Horario original para verificar la extracción" draggable={false}/>{region && <div className="schedule-image-highlight" style={{ left: region.left, top: region.top, width: region.width, height: region.height }} aria-hidden="true"/>}</div>
      </div>
      <p>{region ? 'Fila original resaltada. Arrastrá para desplazar la imagen ampliada.' : 'Compará cada dato con la imagen. Si no hay coordenadas OCR, buscá la fila manualmente.'}</p>
      </details>
    </aside>
    <section data-import-tour="activities" className="schedule-review-records" aria-label="Horario generado">
      <div className="schedule-compare-head"><div><h3>Actividades</h3><small>Seleccioná una fila para corregirla al lado.</small></div><button type="button" className="admin-btn admin-btn--ghost" disabled={busy || rows.length >= 100} onClick={onAdd}><Plus size={15}/> Agregar</button></div>
      <div className="schedule-generated">
        {grouped.map(([day, indices]) => {
          const visible = indices.filter(index => {
            const row = rows[index]
            const text = `${row.category || ''} ${categories.find(category => category.id === row.category_id)?.name || ''} ${row.venue || ''} ${row.title}`.toLocaleLowerCase('es')
            return (filter === 'all' || (filter === 'missing' ? issues[index].length > 0 : issues[index].length === 0)) && text.includes(search.toLocaleLowerCase('es').trim())
          })
          if (!visible.length) return null
          return <section className="schedule-generated-day" key={day}><h4>{day === 'Sin fecha' ? day : displayDay(day, true)}</h4>{visible.map(index => {
            const row = rows[index], pending = issues[index], result = validation(row)
            const label = categories.find(category => category.id === row.category_id)?.name || row.category || 'Categoría pendiente'
            return <article key={index} className={`schedule-compact-row ${pending.length ? 'has-missing' : 'is-ready'} ${editing === index ? 'is-selected' : ''} ${!row.selected ? 'is-skipped' : ''}`} style={{ borderLeftColor: colorFor(label) }}>
              <div className="schedule-compact-row__main">
                <input type="checkbox" className={pending.length ? 'schedule-check--missing' : ''} checked={row.selected} disabled={busy} aria-label={`Incluir fila ${index + 1}: ${label}`} aria-describedby={`${statusPrefix}-review-status-${index}`} onChange={event => onToggle(index, event.target.checked)}/>
                <button type="button" className="schedule-row-open" aria-pressed={editing === index} disabled={busy} onClick={() => onSelect(index)}><strong>{index + 1}. {label}</strong><span>{row.start_time ? displayTime(row.start_time) : 'Inicio pendiente'}{row.end_time ? ` – ${displayTime(row.end_time)}` : ''} · {labels[row.type]}</span><small>{row.venue || 'Sede pendiente'}{row.court ? ` · ${row.court}` : ''}</small></button>
                {pending.length ? <AlertCircle size={18} aria-label="Información incompleta"/> : <CheckCircle2 size={18} aria-label="Datos completos"/>}
              </div>
              <div id={`${statusPrefix}-review-status-${index}`} className="schedule-row-status">{pending.length ? `${pending.length} ${pending.length === 1 ? 'dato' : 'datos'} por completar` : result.warnings.length ? 'Datos completos · cotejá las advertencias con la imagen' : 'Datos completos'}{!row.selected && ' · No se incluirá'}</div>
              {pending.length > 0 && <ul className="schedule-row-issues">{pending.map(issue => <li key={issue.field}><button type="button" disabled={busy} onClick={() => jumpToIssue(index, issue.field)}>{issue.message}</button></li>)}</ul>}
              <details className="schedule-row-more"><summary>Detalles y opciones</summary><dl><div><dt>Uniforme</dt><dd>{row.uniform || 'Sin indicar'}</dd></div><div><dt>Convocatoria</dt><dd>{row.call_time ? displayTime(row.call_time) : 'Sin indicar'}</dd></div><div><dt>Entrenadores</dt><dd>{row.coaches.join(', ') || 'Sin indicar'}</dd></div><div><dt>Observaciones</dt><dd>{row.notes || 'Sin observaciones'}</dd></div></dl><div className="schedule-generated-card__actions"><button type="button" onClick={() => onSplit(index)} disabled={busy || rows.length >= 100}>Dividir</button><button type="button" onClick={() => setMergeFrom(mergeFrom === index ? null : index)} disabled={busy || rows.length < 2}>{mergeFrom === index ? 'Cancelar combinación' : 'Combinar'}</button>{mergeFrom !== null && mergeFrom !== index && <button type="button" onClick={() => { onMerge(mergeFrom, index); setMergeFrom(null) }} disabled={busy}>Unir aquí</button>}<button type="button" onClick={() => onRemove(index)} disabled={busy || rows.length < 2}>Quitar</button></div></details>
            </article>
          })}</section>
        })}
        {rows.every((row, index) => (filter === 'missing' && !issues[index].length) || (filter === 'ready' && issues[index].length > 0) || !`${row.category || ''} ${categories.find(category => category.id === row.category_id)?.name || ''} ${row.venue || ''} ${row.title}`.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es').trim())) && <p className="schedule-review-empty">No hay actividades con este filtro. Probá “Todas” o borrá la búsqueda.</p>}

      </div>
    </section>
    <section className="schedule-review-editor-panel" aria-label="Corregir actividad">
      <div className="schedule-editor-navigation" data-walkthrough-scroll-header><strong>{editing === null ? 'Elegí una actividad' : `Actividad ${editing + 1} de ${rows.length}`}</strong><div><button type="button" disabled={busy || editing === null || editing === 0} onClick={() => editing !== null && onSelect(editing - 1)}>Anterior</button><button type="button" disabled={busy || editing === null || editing >= rows.length - 1} onClick={() => editing !== null && onSelect(editing + 1)}>Siguiente →</button></div></div>
      {editing !== null && issues[editing]?.length > 0 && <div className="schedule-editor-checklist"><strong>Para completar esta actividad</strong><ul>{issues[editing].map(issue => <li key={issue.field}><button type="button" disabled={busy} onClick={() => jumpToIssue(editing, issue.field)}>{issue.message}</button></li>)}</ul><small>Los cambios se conservan como borrador. El rojo indica datos pendientes, no si la fila está seleccionada.</small></div>}
      {children}
      {editing === null && <p className="schedule-review-empty">Elegí una fila de la lista para ver sus campos. Tocá cualquier indicación roja para ir directo al dato que falta.</p>}
    </section>
  </div>
}
