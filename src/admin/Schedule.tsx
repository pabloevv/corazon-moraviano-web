import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Download, List, LoaderCircle, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { clearAdminUiState, readAdminUiState, writeAdminUiState } from '../lib/adminUiState'
import { calendarDays, costaRicaDay, displayDay, displayTime, recurringDays, shiftCalendar } from '../lib/calendar'
import { describeError, toCostaRicaInput } from './form'
import { isScheduleDate } from '../lib/scheduleImport'
import type { Row } from './config'
import { AdminModal, ConfirmDialog, DateTimePicker, SearchableSelect, TimePicker } from './components'
import ScheduleImport from './ScheduleImport'
import './schedule.css'
import type { SectionGuide } from './walkthrough'
import WalkthroughBubble from './WalkthroughBubble'
export const scheduleGuide: SectionGuide = {
  id: 'training_schedules', title: 'Fechas', active: true,
  description: 'Organizá entrenamientos, partidos y otras actividades. Consultá el calendario por mes, semana o lista, con filtros de categoría y sede.',
  actions: ['Registrá primero las categorías y sedes que necesitás.', 'Usá Crear actividad para agregar una fecha concreta, o administrá los horarios semanales para repetir entrenamientos.', 'Completá categoría, fecha, inicio, finalización y sede. Separá convocatoria de inicio; convocatoria, entrenadores y observaciones de coordinación son privados.', 'Para cargar una tabla semanal, elegí Importar horario y abrí su tutorial con ejemplos ampliados.', 'Guardá y revisá Fechas en el sitio. Las actividades y partidos guardados desde el calendario se publican; el uniforme es público. Compará el mismo período y filtros.'],
}
export const scheduleImportEntryGuide = { active: true, title: 'Primero, abrí la importación', instruction: 'Pulsá Importar horario, el botón marcado. La guía seguirá dentro de la ventana que se abre y te acompañará mientras cargás tu imagen.' }
import { clearFormDraft, formDraftKey, isStaleFormDraft, readFormDraft, writeFormDraft } from '../lib/formDrafts'

type Activity = { key: string; table: string; row: Row; type: 'training' | 'match' | 'other'; title: string; date: string; start: string | null; end: string | null; category: string; venue: string; venueKey: string; recurring: boolean; private: Row | undefined }
type ScheduleData = { matches: Row[]; events: Row[]; activities: Row[]; recurring: Row[]; details: Row[]; external: Row[] }
type ScheduleUiState = { kind: 'create' | 'selected' | 'activity' | 'import'; day: string; view: 'month' | 'week' | 'list'; key?: string; rowId?: string; jobId?: string }
const emptyData: ScheduleData = { matches: [], events: [], activities: [], recurring: [], details: [], external: [] }
const labels = { training: 'Entrenamiento', match: 'Partido', other: 'Actividad' }
const statuses: Record<string, string> = { scheduled: 'Programado', live: 'En curso', finished: 'Finalizado', postponed: 'Pospuesto', cancelled: 'Cancelado' }
const text = (value: unknown) => value == null ? '' : String(value)
const nullable = (value: string) => value.trim() || null

export default function Schedule({ userId, relations, onEdit, onRefresh, revision = 0 }: { userId: string; relations: Record<string, Row[]>; onEdit: (sectionKey: string, row?: Row) => void; onRefresh: () => void; revision?: number }) {
  const location = useLocation(), navigate = useNavigate()
  const restoredUi = useRef(readAdminUiState<ScheduleUiState>(userId, 'schedule')).current
  const [day, setDay] = useState(() => restoredUi && isScheduleDate(restoredUi.day) ? restoredUi.day : costaRicaDay())
  const [view, setView] = useState<'month' | 'week' | 'list'>(() => restoredUi && ['month','week','list'].includes(restoredUi.view) ? restoredUi.view : 'month')
  const [category, setCategory] = useState(''), [kind, setKind] = useState(''), [venue, setVenue] = useState('')
  const [data, setData] = useState<ScheduleData>(emptyData)
  const [loading, setLoading] = useState(true), [notice, setNotice] = useState('')
  const [resumeImportJobId, setResumeImportJobId] = useState(restoredUi?.kind === 'import' ? restoredUi.jobId : undefined)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [selected, setSelected] = useState<Activity | null>(null), [deleting, setDeleting] = useState<Activity | null>(null)
  const [busyDelete, setBusyDelete] = useState(false), [importing, setImporting] = useState(restoredUi?.kind === 'import'), [creating, setCreating] = useState(restoredUi?.kind === 'create')
  const [editor, setEditor] = useState<{ row?: Row; private?: Row } | null>(null)
  const [pendingUi, setPendingUi] = useState(restoredUi?.kind === 'selected' || restoredUi?.kind === 'activity' ? restoredUi : null)
  const [showRecurring, setShowRecurring] = useState(false), [sourceUrl, setSourceUrl] = useState('')
  const [guidedImport, setGuidedImport] = useState(false)
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    if (query.get('tutorial') !== 'horario') return
    setGuidedImport(true)
    query.delete('tutorial')
    navigate({ pathname: location.pathname, search: query.toString() }, { replace: true })
  }, [location.pathname, location.search, navigate])
  const days = useMemo(() => calendarDays(day, view), [day, view])
  const first = days[0], last = days[days.length - 1]
  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); setNotice('Configurá Supabase para administrar las fechas.'); return }
    const client = supabase
    setLoading(true); setNotice('')
    try {
      const results = await Promise.all([
        client.from('matches').select('*').gte('match_date', `${first}T00:00:00-06:00`).lte('match_date', `${last}T23:59:59-06:00`).order('match_date').limit(1000),
        client.from('events').select('*').gte('start_date', `${first}T00:00:00-06:00`).lte('start_date', `${last}T23:59:59-06:00`).order('start_date').limit(1000),
        client.from('sports_activities').select('*').gte('date', first).lte('date', last).order('date').limit(1000),
        client.from('training_schedules').select('*').order('weekday').limit(500),
        client.from('external_venues').select('*').order('name').limit(500),
      ])
      const error = results.find(result => result.error)?.error
      if (error) throw error
      const [matches, events, activities, recurring, external] = results.map(result => (result.data || []) as Row[])
      const detailRequests = []
      if (activities.length) detailRequests.push(client.from('activity_private_details').select('*').in('activity_id', activities.map(row => row.id)))
      if (matches.length) detailRequests.push(client.from('activity_private_details').select('*').in('match_id', matches.map(row => row.id)))
      const detailResults = await Promise.all(detailRequests)
      const detailError = detailResults.find(result => result.error)?.error
      if (detailError) throw detailError
      setData({ matches, events, activities, recurring, external, details: detailResults.flatMap(result => (result.data || []) as Row[]) })
      if (results.some(result => result.data?.length === 1000)) setNotice('El período contiene demasiadas actividades. Usá la vista semanal para ver todos los registros.')
    } catch (error) { setNotice(`No se pudo cargar Fechas. ${describeError(error)}`) } finally { setLoading(false); setHasLoaded(true) }
  }, [first, last, revision])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setSourceUrl('') }, [selected])
  const refreshed = () => { void load(); onRefresh() }
  const activities = useMemo<Activity[]>(() => {
    const venueInfo = (row: Row) => {
      const ext = data.external.find(item => item.id === row.external_venue_id)
      const internal = relations.venues?.find(item => item.id === row.venue_id)
      return { venue: text(internal?.name || ext?.name) || 'Sede por confirmar', venueKey: text(row.venue_id || row.external_venue_id) }
    }
    const items: Activity[] = []
    for (const row of data.matches) {
      const when = toCostaRicaInput(row.match_date)
      items.push({ key: `match-${row.id}`, table: 'matches', row, type: 'match', title: `vs. ${text(row.opponent_name)}`, date: when.slice(0, 10), start: when.slice(11), end: row.end_time ? text(row.end_time) : null, category: text(row.category_id), ...venueInfo(row), recurring: false, private: data.details.find(detail => detail.match_id === row.id) })
    }
    for (const row of data.events) {
      const when = toCostaRicaInput(row.start_date)
      items.push({ key: `event-${row.id}`, table: 'events', row, type: 'other', title: text(row.title), date: when.slice(0, 10), start: when.slice(11), end: row.end_date ? toCostaRicaInput(row.end_date).slice(11) : null, category: '', ...venueInfo(row), recurring: false, private: undefined })
    }
    for (const row of data.activities) items.push({ key: `activity-${row.id}`, table: 'sports_activities', row, type: row.type === 'training' ? 'training' : 'other', title: text(row.title) || (row.type === 'training' ? 'Entrenamiento' : 'Actividad'), date: text(row.date), start: row.start_time ? text(row.start_time) : null, end: row.end_time ? text(row.end_time) : null, category: text(row.category_id), ...venueInfo(row), recurring: false, private: data.details.find(detail => detail.activity_id === row.id) })
    for (const row of data.recurring.filter(item => item.is_active)) {
      for (const date of recurringDays(first, last, Number(row.weekday))) {
        if(items.some(item=>!item.recurring && item.type==='training' && item.date===date && item.category===text(row.category_id) && item.start?.slice(0,5)===text(row.start_time).slice(0,5) && item.venueKey===text(row.venue_id))) continue
        items.push({ key: `recurring-${row.id}-${date}`, table: 'training_schedules', row, type: 'training', title: 'Entrenamiento semanal', date, start: text(row.start_time), end: text(row.end_time), category: text(row.category_id), ...venueInfo(row), recurring: true, private: undefined })
      }
    }
    return items.sort((a, b) => `${a.date}${a.start || '99'}`.localeCompare(`${b.date}${b.start || '99'}`))
  }, [data, relations, first, last])
  const filtered = activities.filter(item => (!category || item.category === category) && (!kind || item.type === kind) && (!venue || item.venueKey === venue))
  useEffect(() => {
    if (!pendingUi || loading) return
    const item = activities.find(candidate => pendingUi.kind === 'selected' ? candidate.key === pendingUi.key : candidate.table === 'sports_activities' && candidate.row.id === pendingUi.rowId)
    if (item) {
      if (pendingUi.kind === 'selected') setSelected(item)
      else setEditor({ row: item.row, private: item.private })
    } else if (pendingUi.kind === 'activity' && !pendingUi.rowId) setEditor({})
    else clearAdminUiState(userId, 'schedule')
    setPendingUi(null)
  }, [activities, loading, pendingUi, userId])
  const remember = (next: Omit<ScheduleUiState, 'day' | 'view'>) => writeAdminUiState(userId, 'schedule', { ...next, day, view })
  const closeScheduleModal = () => { clearAdminUiState(userId, 'schedule'); setSelected(null); setEditor(null); setImporting(false); setGuidedImport(false); setCreating(false); setResumeImportJobId(undefined) }
  const openActivity = (item?: { row?: Row; private?: Row }) => { remember({ kind: 'activity', rowId: item?.row?.id }); setEditor(item || {}) }
  const categoryName = (id: string) => text(relations.categories?.find(row => row.id === id)?.name) || 'Sin categoría'
  const remove = async () => {
    if (!deleting || !supabase) return
    setBusyDelete(true)
    try {
      const { error } = await supabase.from(deleting.table).delete().eq('id', deleting.row.id).select('id').single()
      if (error) throw error
      setDeleting(null); closeScheduleModal(); refreshed()
    } catch (error) { setNotice(describeError(error)); setDeleting(null) } finally { setBusyDelete(false) }
  }
  const showSource = async (id: unknown) => {
    if (!supabase || !id) return
    try {
      const { data: source, error } = await supabase.from('schedule_imports').select('storage_path').eq('id', String(id)).single()
      if (error) throw error
      const result = await supabase.storage.from('schedule-sources').createSignedUrl(source.storage_path, 600)
      if (result.error) throw result.error
      setSourceUrl(result.data.signedUrl)
    } catch (error) { setNotice(describeError(error)) }
  }
  const edit = (item: Activity) => { setSelected(null); if (item.table === 'sports_activities') openActivity({ row: item.row, private: item.private }); else { clearAdminUiState(userId, 'schedule'); onEdit(item.table, item.row) } }
  const card = (item: Activity, compact = false) => <button key={item.key} type="button" className={`schedule-card schedule-card--${item.type} ${compact ? 'schedule-card--compact' : ''}`} onClick={() => { remember({ kind: 'selected', key: item.key }); setSelected(item) }}><span className="schedule-card__time">{displayTime(item.start)}{item.end && <span className="schedule-card__end"> – {displayTime(item.end)}</span>}</span><strong>{item.title}</strong><span>{categoryName(item.category)}</span><span className="schedule-card__venue">{item.venue}</span><small>{item.recurring ? 'Semanal' : item.private?.source_import_id ? 'Importado · ' : ''}{!item.recurring && (item.row.is_published ? 'Público' : 'Borrador')}</small></button>
  return <section className="schedule" aria-label="Fechas">
    {guidedImport && !importing && scheduleImportEntryGuide.active && <WalkthroughBubble id="open-import" target='[data-import-tour="open"]' title={scheduleImportEntryGuide.title} description={scheduleImportEntryGuide.instruction} index={0} total={11} onClose={() => setGuidedImport(false)} waiting="Pulsá el botón marcado para comenzar."/>}
    <div data-admin-tour="section-training_schedules" className="admin-page-head"><div><p className="admin-kicker">PLANIFICACIÓN DEPORTIVA</p><h1>Fechas</h1><p>Entrenamientos, partidos y actividades. Hora de Costa Rica.</p></div><div className="schedule-actions"><button className="admin-btn admin-btn--ghost" onClick={() => { remember({ kind: 'create' }); setCreating(true) }}><Plus size={16}/>Crear actividad</button><button data-import-tour="open" className="admin-btn admin-btn--primary" onClick={() => { remember({ kind: 'import' }); setResumeImportJobId(undefined); setImporting(true) }}><Download size={16}/>Importar horario</button></div></div>
    {notice && <p className="admin-notice" role="status">{notice}<button className="admin-icon" aria-label="Reintentar carga" onClick={() => void load()}><RefreshCw size={16}/></button></p>}
    <div className="schedule-filters"><label>Categoría<SearchableSelect value={category} onChange={setCategory} options={(relations.categories || []).map(row => ({ value: row.id, label: text(row.name) }))} placeholder="Todas las categorías"/></label><label>Actividad<select value={kind} onChange={event => setKind(event.target.value)}><option value="">Todos los tipos</option><option value="training">Entrenamientos</option><option value="match">Partidos</option><option value="other">Otras actividades</option></select></label><label>Sede<SearchableSelect value={venue} onChange={setVenue} options={[...(relations.venues || []), ...data.external].map(row => ({ value: row.id, label: text(row.name) }))} placeholder="Todas las sedes"/></label><div className="admin-field"><label htmlFor="calendar-date">Ir a fecha</label><DateTimePicker id="calendar-date" value={day} onChange={value => isScheduleDate(value) && setDay(value)} dateOnly/></div></div>
    <div className="schedule-toolbar"><div className="schedule-navigation"><button className="admin-icon" aria-label="Período anterior" onClick={() => setDay(shiftCalendar(day, -1, view))}><ChevronLeft size={18}/></button><button className="admin-btn admin-btn--ghost" onClick={() => setDay(costaRicaDay())}>Hoy</button><button className="admin-icon" aria-label="Período siguiente" onClick={() => setDay(shiftCalendar(day, 1, view))}><ChevronRight size={18}/></button><strong>{view === 'week' ? `${displayDay(first)} – ${displayDay(last)}` : new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${day}T12:00:00Z`))}</strong></div><div className="schedule-views" aria-label="Vista del calendario">{([['month', 'Mes'], ['week', 'Semana'], ['list', 'Lista']] as const).map(([key, name]) => <button key={key} className={view === key ? 'active' : ''} aria-pressed={view === key} onClick={() => setView(key)}>{key === 'list' ? <List size={15}/> : <CalendarDays size={15}/>} {name}</button>)}</div></div>
    <div className="schedule-legend"><span className="training">Entrenamiento</span><span className="match">Partido</span><span className="other">Actividad</span><small>{filtered.length} actividades · Los horarios semanales se conservan.</small></div>
    {loading ? <p className="schedule-loading" role="status"><LoaderCircle className="spin"/> Cargando fechas…</p> : view === 'list' ? <div className="schedule-list">{filtered.length ? days.filter(date => filtered.some(item => item.date === date)).map(date => <section key={date}><h2>{displayDay(date, true)}</h2><div>{filtered.filter(item => item.date === date).map(item => card(item))}</div></section>) : <p className="admin-empty">No hay actividades para estos filtros.</p>}</div> : <div className="schedule-grid-scroll"><div className={`schedule-grid schedule-grid--${view}`}>{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(name => <div className="schedule-weekday" key={name}>{name}</div>)}{days.map(date => <section className={`schedule-day ${date === costaRicaDay() ? 'is-today' : ''} ${date.slice(0, 7) !== day.slice(0, 7) && view === 'month' ? 'is-outside' : ''}`} key={date} aria-label={displayDay(date, true)}><header><time dateTime={date}>{Number(date.slice(8))}</time><span className="schedule-day__label">{displayDay(date, true)}</span><span className="schedule-day__short-date">{view === 'week' ? displayDay(date).slice(0, 5) : ''}</span></header>{filtered.filter(item => item.date === date).map(item => card(item, view === 'month'))}</section>)}</div></div>}
    <button className="schedule-recurring-toggle" onClick={() => setShowRecurring(value => !value)} aria-expanded={showRecurring}>{showRecurring ? 'Ocultar' : 'Administrar'} horarios semanales existentes ({data.recurring.length})</button>
    {showRecurring && <div className="admin-list"><div className="admin-list__top"><h2>Horarios semanales</h2><button className="admin-btn admin-btn--ghost" onClick={() => onEdit('training_schedules')}>Nuevo horario semanal</button></div>{data.recurring.map(row => <div className="admin-row" key={row.id}><div className="admin-row__main"><strong>{categoryName(text(row.category_id))}</strong><span>{['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][Number(row.weekday)]} · {displayTime(text(row.start_time))} · {row.is_active ? 'Activo' : 'Inactivo'}</span></div><button className="admin-btn admin-btn--ghost" onClick={() => onEdit('training_schedules', row)}>Editar</button></div>)}</div>}
    {creating && <AdminModal title="Crear actividad" onClose={closeScheduleModal}><div className="schedule-create-options"><button onClick={() => { setCreating(false); openActivity() }}>Entrenamiento o actividad con fecha</button><button onClick={() => { closeScheduleModal(); onEdit('matches') }}>Partido</button><button onClick={() => { closeScheduleModal(); onEdit('events') }}>Evento del club</button><button onClick={() => { closeScheduleModal(); onEdit('training_schedules') }}>Horario semanal recurrente</button></div></AdminModal>}
    {selected && <AdminModal title={selected.title} onClose={closeScheduleModal} wide><div className="schedule-detail"><p><span className={`schedule-badge schedule-badge--${selected.type}`}>{labels[selected.type]}</span> {selected.recurring ? 'Horario recurrente' : statuses[text(selected.row.status)] || 'Evento'} · {selected.row.is_published || selected.row.is_active ? 'Público' : 'Borrador'}</p><dl><div><dt>Fecha</dt><dd>{displayDay(selected.date, true)}</dd></div><div><dt>Categoría</dt><dd>{categoryName(selected.category)}</dd></div><div><dt>Horario</dt><dd>{displayTime(selected.start)}{selected.end ? ` – ${displayTime(selected.end)}` : ''}</dd></div><div><dt>Sede / cancha</dt><dd>{selected.venue} {text(selected.row.court)}</dd></div>{selected.private && <><div><dt>Convocatoria · privado</dt><dd>{selected.private.call_time ? displayTime(text(selected.private.call_time)) : 'Sin confirmar'}</dd></div><div><dt>Entrenadores · privado</dt><dd>{Array.isArray(selected.private.coaches) ? selected.private.coaches.join(', ') : 'Sin asignar'}</dd></div><div><dt>Uniforme · público al publicar</dt><dd>{text(selected.private.uniform) || 'Sin indicación'}</dd></div><div><dt>Observaciones · privado</dt><dd>{text(selected.private.notes) || 'Sin observaciones'}</dd></div></>}</dl>{selected.recurring && <p>Editar o eliminar este horario modifica todas sus repeticiones.</p>}{selected.private?.source_import_id != null && <button className="admin-btn admin-btn--ghost" onClick={() => void showSource(selected.private?.source_import_id)}>Ver horario original</button>}{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer"><img className="schedule-source" src={sourceUrl} alt="Horario original importado"/></a>}</div><div className="admin-form-actions"><button className="admin-btn admin-btn--danger" onClick={() => setDeleting(selected)}><Trash2 size={16}/>Eliminar</button><button className="admin-btn admin-btn--primary" onClick={() => edit(selected)}><Pencil size={16}/>Editar</button></div></AdminModal>}
    {deleting && <ConfirmDialog title="Eliminar actividad" message={deleting.recurring ? 'Se eliminará el horario semanal y todas sus repeticiones del calendario. Esta acción no se puede deshacer.' : 'Se eliminará esta actividad. Los partidos también dejarán de aparecer en Partidos. Esta acción no se puede deshacer.'} onConfirm={() => void remove()} onCancel={() => setDeleting(null)} busy={busyDelete}/>}
    {editor && <ActivityEditor row={editor.row} details={editor.private} day={day} relations={relations} external={data.external} onClose={closeScheduleModal} onSaved={() => { closeScheduleModal(); refreshed() }}/>}
    {importing && hasLoaded && relations.categories && <ScheduleImport startGuided={guidedImport} userId={userId} relations={relations} externalVenues={data.external} resumeJobId={resumeImportJobId} onJobChange={jobId => remember({ kind: 'import', jobId })} onClose={closeScheduleModal} onImported={refreshed}/>}
  </section>
}

function ActivityEditor({ row, details, day, relations, external, onClose, onSaved }: { row?: Row; details?: Row; day: string; relations: Record<string, Row[]>; external: Row[]; onClose: () => void; onSaved: () => void }) {
  const initial = { title: text(row?.title), type: text(row?.type) || 'training', category_id: text(row?.category_id), date: text(row?.date) || day, start_time: text(row?.start_time).slice(0, 5), end_time: text(row?.end_time).slice(0, 5), venue: text(row?.venue_id || row?.external_venue_id), court: text(row?.court), competition: text(row?.competition), status: text(row?.status) || 'scheduled', is_published: true, call_time: text(details?.call_time).slice(0, 5), coaches: Array.isArray(details?.coaches) ? details.coaches.join(', ') : '', notes: text(details?.notes), uniform: text(details?.uniform) }
  const [values, setValues] = useState(initial), [saving, setSaving] = useState(false), [error, setError] = useState(''), [discard, setDiscard] = useState(false)
  const initialJson = JSON.stringify(initial)
  const draftKey = formDraftKey('sports_activities', 'sports_activities', row?.id || 'new')
  const [draftReady, setDraftReady] = useState(false), [draftStatus, setDraftStatus] = useState('')
  const draftReadyRef = useRef(false)
  const latestDraft = useRef({ values, dirty: false, baseUpdatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null })
  latestDraft.current = { values, dirty: initialJson !== JSON.stringify(values), baseUpdatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null }
  useEffect(() => () => { const latest = latestDraft.current; if (draftReadyRef.current && latest.dirty) writeFormDraft(draftKey, latest.values, latest.baseUpdatedAt) }, [])
  useEffect(() => {
    const draft = readFormDraft<typeof initial>(draftKey)
    if (draft && isStaleFormDraft(draft.baseUpdatedAt, typeof row?.updated_at === 'string' ? row.updated_at : null)) { clearFormDraft(draftKey); setError('El registro cambió en el servidor; se conservó la versión más reciente.') }
    else if (draft) { setValues(draft.value); setDraftStatus('Borrador guardado') }
    draftReadyRef.current = true; setDraftReady(true)
  }, [draftKey, row])
  useEffect(() => {
    if (!draftReady || initialJson === JSON.stringify(values) || saving) return
    setDraftStatus('Guardando borrador…')
    const timer = window.setTimeout(() => setDraftStatus(writeFormDraft(draftKey, values, typeof row?.updated_at === 'string' ? row.updated_at : null) ? 'Borrador guardado' : 'No se pudo guardar el borrador local'), 650)
    return () => window.clearTimeout(timer)
  }, [draftKey, draftReady, initialJson, values, saving, row])
  const change = (key: string, value: string | boolean) => setValues(previous => ({ ...previous, [key]: value }))
  const close = () => JSON.stringify(initial) !== JSON.stringify(values) || Boolean(readFormDraft(draftKey)) ? setDiscard(true) : onClose()
  useEffect(() => { const prevent = (event: BeforeUnloadEvent) => { if (JSON.stringify(initial) !== JSON.stringify(values)) { event.preventDefault(); event.returnValue = '' } }; window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent) }, [values])
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase) return
    if (values.title.trim().length < 2 || !isScheduleDate(values.date) || !values.category_id) { setError('Completá título, categoría y una fecha válida.'); return }
    if (values.end_time && (!values.start_time || values.end_time <= values.start_time)) { setError('La finalización debe ser posterior al inicio.'); return }
    if (values.call_time && values.start_time && values.call_time > values.start_time) { setError('La convocatoria no puede ser posterior al inicio.'); return }
    setSaving(true); setError('')
    try {
      const { error: failure } = await supabase.rpc('save_sports_activity', { p_id: row?.id || null, p_activity: { title: values.title.trim(), type: values.type, category_id: values.category_id, date: values.date, start_time: nullable(values.start_time), end_time: nullable(values.end_time), venue_id: relations.venues?.some(item => item.id === values.venue) ? values.venue : null, external_venue_id: external.some(item => item.id === values.venue) ? values.venue : null, court: nullable(values.court), competition: nullable(values.competition), status: values.status, is_published: true }, p_private: { call_time: nullable(values.call_time), coaches: values.coaches.split(',').map(value => value.trim()).filter(Boolean), notes: nullable(values.notes), uniform: nullable(values.uniform) } })
      if (failure) throw failure
      clearFormDraft(draftKey); onSaved()
    } catch (failure) { setError(describeError(failure)) } finally { setSaving(false) }
  }
  return <><AdminModal title={row ? 'Editar actividad' : 'Nueva actividad'} onClose={close} busy={saving} wide><form onSubmit={event => void save(event)}><div className="admin-field-grid"><div className="admin-field"><label htmlFor="activity-title">Título *</label><input id="activity-title" value={values.title} onChange={event => change('title', event.target.value)} required maxLength={200}/></div><div className="admin-field"><label htmlFor="activity-type">Tipo</label><select id="activity-type" value={values.type} onChange={event => change('type', event.target.value)}><option value="training">Entrenamiento</option><option value="other">Competición / otra actividad</option></select></div><div className="admin-field"><label htmlFor="activity-category">Categoría *</label><SearchableSelect id="activity-category" value={values.category_id} onChange={value => change('category_id', value)} options={(relations.categories || []).map(item => ({ value: item.id, label: text(item.name) }))} required/></div><div className="admin-field"><label htmlFor="activity-date">Fecha *</label><DateTimePicker id="activity-date" value={values.date} onChange={value => change('date', value)} dateOnly required/></div>{(['start_time', 'end_time', 'call_time'] as const).map(key => <div className="admin-field" key={key}><label htmlFor={`activity-${key}`}>{key === 'start_time' ? 'Inicio (puede quedar por confirmar)' : key === 'end_time' ? 'Finalización' : 'Convocatoria · privado'}</label><TimePicker id={`activity-${key}`} value={values[key]} onChange={value => change(key, value)}/></div>)}<div className="admin-field"><label htmlFor="activity-venue">Sede</label><SearchableSelect id="activity-venue" value={values.venue} onChange={value => change('venue', value)} options={[...(relations.venues || []), ...external].map(item => ({ value: item.id, label: text(item.name) }))}/></div>{(['court', 'competition', 'coaches', 'uniform'] as const).map(key => <div className="admin-field" key={key}><label htmlFor={`activity-${key}`}>{({ court: 'Cancha', competition: 'Competición', coaches: 'Entrenadores (separados por coma) · privado', uniform: 'Uniforme · público' })[key]}</label><input id={`activity-${key}`} value={values[key]} onChange={event => change(key, event.target.value)} maxLength={1000}/></div>)}<div className="admin-field admin-field--wide"><label htmlFor="activity-notes">Observaciones · privado</label><textarea id="activity-notes" value={values.notes} onChange={event => change('notes', event.target.value)} maxLength={3000}/></div><div className="admin-field"><label htmlFor="activity-status">Estado</label><select id="activity-status" value={values.status} onChange={event => change('status', event.target.value)}>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>{error && <p className="admin-notice" role="alert">{error}</p>}<div className="admin-form-actions"><span>{draftStatus || (initialJson === JSON.stringify(values) ? 'Sin cambios pendientes' : 'Cambios sin guardar')}</span><button className="admin-btn admin-btn--ghost" type="button" onClick={close}>Cancelar</button><button className="admin-btn admin-btn--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar actividad'}</button></div></form></AdminModal>{discard && <ConfirmDialog title="Descartar cambios" message="Hay cambios sin guardar. ¿Querés descartarlos?" onConfirm={() => { clearFormDraft(draftKey); onClose() }} onCancel={() => setDiscard(false)}/>}</>
}
