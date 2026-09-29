import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Check, FileImage, LoaderCircle, Pencil, Trash2, Upload, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { displayDay, displayTime } from '../lib/calendar'
import { MAX_SCHEDULE_ENTRIES, MAX_SCHEDULE_IMAGE_BYTES, SCHEDULE_IMAGE_TYPES, matchScheduleCategory, normalizeScheduleName, parseScheduleExtraction, validateScheduleEntry, type DuplicatePreview, type ExtractedSchedule } from '../lib/scheduleImport'
import type { Corners } from '../lib/ocr/browser'
import type { Row } from './config'
import { describeError, validateImage, validUrl } from './form'
import { AdminModal, ConfirmDialog, DateTimePicker, SearchableSelect, TimePicker } from './components'
import { clearFormDraft, formDraftKey, readFormDraft, writeFormDraft } from '../lib/formDrafts'
import { clearPendingScheduleImage, readPendingScheduleImage, writePendingScheduleImage } from '../lib/pendingScheduleImage'
import ScheduleComparison, { type ReviewRow, type SourceEvidence } from './ScheduleComparison'

type Alias = { id: string; alias: string; category_id: string }
type ImportResult = { inserted: number; updated: number; skipped: number }
const typeLabels = { TRAINING: 'Entrenamiento', MATCH: 'Partido', OTHER: 'Otra actividad / competición', NEEDS_REVIEW: 'Requiere clasificación' }
const str = (value: unknown) => value == null ? '' : String(value)
const sourceEvidence = (value: unknown): SourceEvidence | null => {
  if (!value || typeof value !== 'object' || (value as { perspective_corrected?: boolean }).perspective_corrected) return null
  const evidence = (value as { ocr?: SourceEvidence }).ocr
  if (!evidence || !Number.isFinite(evidence.width) || !Number.isFinite(evidence.height) || !Array.isArray(evidence.cells)) return null
  return evidence
}

export default function ScheduleImport({ userId, relations, externalVenues, resumeJobId, onJobChange, onClose, onImported }: { userId: string; relations: Record<string, Row[]>; externalVenues: Row[]; resumeJobId?: string; onJobChange?: (id: string) => void; onClose: () => void; onImported: () => void }) {
  const [step, setStep] = useState<'upload' | 'review' | 'done'>('upload')
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [storagePath, setStoragePath] = useState('')
  const [jobId, setJobId] = useState(''), [extraction, setExtraction] = useState<ExtractedSchedule | null>(null)
  const [evidence, setEvidence] = useState<SourceEvidence | null>(null)
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [external, setExternal] = useState(externalVenues), [aliases, setAliases] = useState<Alias[]>([]), [history, setHistory] = useState<Row[]>([])
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('')
  const [editing, setEditing] = useState<number | null>(null), [discard, setDiscard] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null), [addingVenue, setAddingVenue] = useState(false)
  const [venueDraft, setVenueDraft] = useState({ name: '', address: '', province: '', canton: '', google_maps_url: '' })
  const [aliasDraft, setAliasDraft] = useState(''), [aliasCategory, setAliasCategory] = useState(''), [showAliases, setShowAliases] = useState(false)
  const [removingAlias, setRemovingAlias] = useState<Alias | null>(null)
  const [deletingJob, setDeletingJob] = useState<Row | null>(null)
  const [draftState,setDraftState]=useState<'saved'|'saving'|'error'>('saved')
  const savedDraft=useRef('[]'),draftQueue=useRef(Promise.resolve()),draftEpoch=useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const localPreview = useRef('')
  const fileChosen = useRef(false)
  const latestImportDraft = useRef({ rows, jobId, step })
  latestImportDraft.current = { rows, jobId, step }
  const analysisController = useRef<AbortController | null>(null)
  const attemptedResume = useRef(false)
  const pendingExtraction = useRef<ExtractedSchedule | null>(null)
  const [correctPerspective,setCorrectPerspective] = useState(false)
  const [corners,setCorners] = useState<Corners>([[0,0],[100,0],[100,100],[0,100]])
  const categories = (relations.categories || []).map(row => ({ id: row.id, name: str(row.name) }))
  const internalVenues = relations.venues || []
  const categoryOptions = categories.map(row => ({ value: row.id, label: row.name }))
  const venueOptions = [...internalVenues.map(row => ({ value: `club:${row.id}`, label: `${str(row.name)} · club` })), ...external.map(row => ({ value: `external:${row.id}`, label: `${str(row.name)} · externa` }))]
  useEffect(() => {
    if (resumeJobId) return
    let active = true
    void readPendingScheduleImage(userId).then(pending => {
      if (!active || fileChosen.current || !pending || pending.size > MAX_SCHEDULE_IMAGE_BYTES || !SCHEDULE_IMAGE_TYPES.includes(pending.type)) return
      localPreview.current = URL.createObjectURL(pending)
      setPreview(localPreview.current); setFile(pending)
    }).catch(() => { /* IndexedDB can be disabled; the normal upload still works. */ })
    return () => { active = false }
  }, [resumeJobId, userId])
  useEffect(() => {
    if (!supabase) return
    void Promise.all([
      supabase.from('category_aliases').select('*').order('alias').limit(500),
      supabase.from('schedule_imports').select('id,storage_path,status,created_at').eq('status', 'review').order('created_at', { ascending: false }).limit(10),
    ]).then(([aliasResult, historyResult]) => {
      if (aliasResult.error || historyResult.error) setError(describeError(aliasResult.error || historyResult.error))
      else { setAliases((aliasResult.data || []) as Alias[]); setHistory((historyResult.data || []) as Row[]) }
    })
    return () => {
      analysisController.current?.abort()
      const draft = latestImportDraft.current
      if (draft.jobId && draft.rows.length && draft.step !== 'done') writeFormDraft(formDraftKey('schedule-import','schedule_imports',draft.jobId), draft.rows, null)
      if (localPreview.current) URL.revokeObjectURL(localPreview.current)
    }
  }, [])
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => { if (step !== 'done' && (draftState!=='saved'||busy)) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent)
  }, [draftState,busy,step])
  const close = () => step !== 'done' && ((file && !jobId) || draftState !== 'saved' || busy) ? setDiscard(true) : onClose()
  const chooseFile = async (chosen?: File) => {
    if (!chosen || busy) return
    setError('')
    try {
      if (!SCHEDULE_IMAGE_TYPES.includes(chosen.type)) throw new Error('Usá PNG, JPG o WebP. Para PDF, exportá la página como imagen.')
      if (chosen.size > MAX_SCHEDULE_IMAGE_BYTES) throw new Error('El horario debe pesar hasta 2 MB. Reducí el tamaño sin perder legibilidad.')
      await validateImage(chosen)
      fileChosen.current = true
      if (localPreview.current) URL.revokeObjectURL(localPreview.current)
      localPreview.current = URL.createObjectURL(chosen)
      setPreview(localPreview.current); setFile(chosen); setStoragePath(''); setJobId(''); setExtraction(null); setEvidence(null); setRows([]); setEditing(null); onJobChange?.('')
      try { await writePendingScheduleImage(userId, chosen) } catch { setMessage('La imagen no se pudo conservar en este navegador; mantené esta pestaña abierta hasta analizarla.') }
    } catch (failure) { setError(describeError(failure)) }
  }
  const drop = (event: DragEvent) => { event.preventDefault(); void chooseFile(event.dataTransfer.files[0]) }
  const startReview = (parsed: ExtractedSchedule, id: string, savedRows?: unknown, syncDraft = false, source?: unknown) => {
    setExtraction(parsed); setEvidence(sourceEvidence(source)); setJobId(id); if (id) onJobChange?.(id)
    const fresh: ReviewRow[]=parsed.entries.map((entry, sourceRow) => {
      const matches = [...internalVenues, ...external].filter(venue => entry.venue && normalizeScheduleName(str(venue.name)) === normalizeScheduleName(entry.venue))
      const venue = matches.length === 1 ? matches[0] : null
      return { ...entry, category_id: matchScheduleCategory(entry.category, categories, aliases), venue_id: venue && internalVenues.some(item => item.id === venue.id) ? venue.id : null, external_venue_id: venue && external.some(item => item.id === venue.id) ? venue.id : null, title: entry.type === 'TRAINING' ? 'Entrenamiento' : entry.competition || (entry.type === 'MATCH' ? `vs. ${entry.opponent_name || ''}` : 'Actividad deportiva'), home_or_away: 'neutral' as const, action: 'insert' as const, target_id: null, selected: true, decision: 'insert' as const, sourceRow }
    })
    const restored: ReviewRow[]=Array.isArray(savedRows) && savedRows.length > 0 && savedRows.length <= MAX_SCHEDULE_ENTRIES ? savedRows.map((saved,index)=>{
      if(!saved||typeof saved!=='object'||Array.isArray(saved))return fresh[Math.min(index,fresh.length-1)]
      const values=saved as Partial<ReviewRow>
      const sourceRow=Number.isInteger(values.sourceRow) && Number(values.sourceRow) >= 0 && Number(values.sourceRow) < fresh.length ? Number(values.sourceRow) : null
      const row=sourceRow === null ? fresh[Math.min(index,fresh.length-1)] : fresh[sourceRow]
      const homeOrAway = ['home','away','neutral'].includes(String(values.home_or_away)) ? values.home_or_away! : row.home_or_away
      const decision: ReviewRow['decision'] = ['insert','keep','update','skip'].includes(String(values.decision)) ? values.decision as ReviewRow['decision'] : row.decision
      return {...row,...values,sourceRow,home_or_away:homeOrAway,selected:values.selected!==false,decision}
    }):fresh
    setRows(restored);savedDraft.current=syncDraft?'[]':JSON.stringify(restored);setDraftState('saved')
    setStep('review'); setEditing(0)
  }
  const persistSource = async (extracted: ExtractedSchedule) => {
    if (!supabase) throw new Error('OCR completado localmente. Para guardar: configurá Supabase y aplicá las migraciones de Fechas y borradores. Esta vista previa no guarda datos.')
    if (!file) throw new Error('Seleccioná la imagen original nuevamente.')
    const client = supabase
    setMessage('Guardando imagen original privada y extracción…')
    let path = storagePath
    if (!path) {
      const { data: auth, error: authError } = await client.auth.getUser()
      if (authError || !auth.user) throw new Error('Tu sesión venció. Volvé a ingresar; la extracción sigue visible hasta cerrar esta ventana.')
      const extension = await validateImage(file)
      path = auth.user.id + '/' + crypto.randomUUID() + '.' + extension
      const { error: uploadError } = await client.storage.from('schedule-sources').upload(path, file, { contentType: file.type, upsert: false })
      if (uploadError) throw uploadError
      setStoragePath(path)
    }
    const { data, error: failure } = await client.rpc('register_schedule_extraction', { p_storage_path:path, p_extraction:extracted })
    if (failure) throw failure
    if (!data?.id) throw new Error('No se pudo registrar la extracción.')
    void clearPendingScheduleImage(userId).catch(() => {})
    setJobId(data.id); onJobChange?.(data.id)
  }
  const retrySource = async () => {
    if (!pendingExtraction.current || busy) return
    setBusy(true);setError('')
    try { await persistSource(pendingExtraction.current) }
    catch(failure){setError(describeError(failure))}
    finally{setBusy(false);setMessage('')}
  }
  const saveDraft=(draftRows=rows)=>{
    if(!supabase||!jobId){setError('Configurá Supabase y guardá la imagen antes de guardar el borrador.');return Promise.resolve(false)}
    const snapshot=JSON.stringify(draftRows)
    writeFormDraft(formDraftKey('schedule-import', 'schedule_imports', jobId), draftRows, null)
    if(snapshot===savedDraft.current)return Promise.resolve(true)
    const epoch=++draftEpoch.current;setDraftState('saving')
    const client=supabase
    const task=draftQueue.current.then(async()=>{
      const {error:failure}=await client.rpc('save_schedule_import_draft',{p_import_id:jobId,p_entries:draftRows})
      if(failure)throw failure
      savedDraft.current=snapshot
      if(epoch===draftEpoch.current)setDraftState('saved')
      return true
    }).catch(failure=>{if(epoch===draftEpoch.current){setDraftState('error');setError('Borrador no guardado. '+describeError(failure))}return false})
    draftQueue.current=task.then(()=>undefined)
    return task
  }
  useEffect(()=>{
    if(!jobId||!rows.length||step==='done'||step==='upload')return
    const snapshot=JSON.stringify(rows)
    if(snapshot===savedDraft.current){setDraftState('saved');return}
    setDraftState('saving')
    const timer=window.setTimeout(()=>{void saveDraft(rows)},700)
    return()=>window.clearTimeout(timer)
  },[rows,jobId,step])
  const process = async () => {
    if (!file || busy) return
    setBusy(true); setError(''); setMessage('Preparando OCR local…')
    const controller = new AbortController(); analysisController.current = controller
    try {
      const { extractSchedule } = await import('../lib/ocr/browser')
      const extracted = { ...await extractSchedule(file,setMessage,controller.signal,correctPerspective?corners:undefined), perspective_corrected: correctPerspective }
      controller.signal.throwIfAborted()
      analysisController.current=null
      pendingExtraction.current=extracted
      startReview(parseScheduleExtraction(extracted), '', undefined, false, extracted)
      await persistSource(extracted)
    } catch (failure) { setError(controller.signal.aborted ? 'Análisis cancelado. Podés volver a intentarlo.' : describeError(failure)) }
    finally { analysisController.current=null;setBusy(false);setMessage('') }
  }

  const resume = async (job: Row) => {
    if (!supabase) return
    setBusy(true); setError('')
    try {
      const { data, error: queryError } = await supabase.from('schedule_imports').select('id,storage_path,extraction,reviewed_entries,updated_at').eq('id', job.id).eq('status', 'review').single()
      if (queryError) throw queryError
      const signed = await supabase.storage.from('schedule-sources').createSignedUrl(data.storage_path, 3600)
      if (signed.error) throw signed.error
      const localDraft=readFormDraft<ReviewRow[]>(formDraftKey('schedule-import','schedule_imports',data.id))
      const serverRows=data.reviewed_entries
      const localIsNewer=Boolean(localDraft && localDraft.savedAt > Date.parse(str(data.updated_at)))
      const restoredRows=localIsNewer?localDraft?.value:serverRows||localDraft?.value
      setPreview(signed.data.signedUrl); setStoragePath(data.storage_path); startReview(parseScheduleExtraction(data.extraction), data.id, restoredRows, localIsNewer, data.extraction)
    } catch (failure) { setError(describeError(failure)) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!resumeJobId || attemptedResume.current) return
    attemptedResume.current = true
    void resume({ id: resumeJobId })
  }, [resumeJobId])
  const update = (index: number, values: Partial<ReviewRow>) => { setRows(previous => previous.map((row, i) => i === index ? { ...row, ...values, action: 'insert', target_id: null, decision: 'insert' } : row)); setStep('review') }
  const toggleRow = (index: number, selected: boolean) => { setRows(previous => previous.map((row, position) => position === index ? { ...row, selected } : row)); setStep('review') }
  const openReviewRow = (index: number) => {
    setStep('review'); setEditing(index)
    requestAnimationFrame(() => document.querySelector('.schedule-entry-editor')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const addRow = () => {
    if (rows.length >= MAX_SCHEDULE_ENTRIES) return
    const row: ReviewRow = { type:'NEEDS_REVIEW', category:null, date:null, call_time:null, start_time:null, end_time:null, venue:null, court:null, coaches:[], notes:null, uniform:null, competition:null, opponent_name:null, confidence:null, category_id:null, venue_id:null, external_venue_id:null, title:'', home_or_away:'neutral', action:'insert', target_id:null, selected:true, decision:'insert', sourceRow:null }
    setRows(previous => [...previous, row]); setEditing(rows.length); setStep('review')
  }
  const removeRow = (index: number) => {
    if (rows.length < 2) return
    setRows(previous => previous.filter((_, position) => position !== index)); setEditing(previous => previous === index ? null : previous !== null && previous > index ? previous - 1 : previous); setStep('review')
  }
  const splitRow = (index: number) => {
    if (rows.length >= MAX_SCHEDULE_ENTRIES) return
    const row = rows[index]
    const split: ReviewRow = { ...row, type:'NEEDS_REVIEW', title:'', call_time:null, start_time:null, end_time:null, coaches:[], notes:null, uniform:null, competition:null, opponent_name:null, selected:true, decision:'insert', action:'insert', target_id:null }
    setRows(previous => [...previous.slice(0,index+1),split,...previous.slice(index+1)]); setEditing(index+1); setStep('review')
  }
  const mergeRows = (from: number, into: number) => {
    if (from === into || !rows[from] || !rows[into]) return
    const source = rows[from], target = rows[into]
    const fields = ['type','date','category_id','start_time','end_time','venue_id','external_venue_id','court','competition','opponent_name','uniform'] as const
    const conflict = fields.find(key => source[key] != null && target[key] != null && source[key] !== '' && target[key] !== '' && source[key] !== target[key])
    if (conflict) { setError(`Las filas tienen valores distintos en ${conflict}. Corregí ese campo antes de combinarlas.`); return }
    const notes = [target.notes,source.notes].filter((value,index,array) => value && array.indexOf(value) === index).join('\n')
    if (notes.length > 3000) { setError('Las observaciones combinadas superan 3000 caracteres. Reducilas antes de unir.'); return }
    const merged: ReviewRow = { ...target, coaches:[...new Set([...target.coaches,...source.coaches])], notes:notes || null, selected:target.selected || source.selected, sourceRow:target.sourceRow === source.sourceRow ? target.sourceRow : null, action:'insert', target_id:null, decision:'insert' }
    for (const key of fields) if (merged[key] == null || merged[key] === '') (merged as unknown as Record<string, unknown>)[key] = source[key]
    setRows(previous => previous.map((row,index) => index === into ? merged : row).filter((_,index) => index !== from)); setEditing(into > from ? into - 1 : into); setError(''); setStep('review')
  }
  const validation = (row: ReviewRow) => {
    const valid = validateScheduleEntry(row, row.category_id)
    const errors = [...valid.errors]
    if (!row.date) errors.push('Completá la fecha.')
    if (!row.category_id && row.type === 'MATCH') errors.push('Un partido necesita una categoría existente.')
    if (!row.title.trim()) errors.push('Completá el título.')
    const status: 'invalid' | 'review' | 'complete' = valid.errors.length ? 'invalid' : errors.length || valid.warnings.length ? 'review' : 'complete'
    return { ...valid, errors, status }
  }
  const payload = (entryRows = rows) => entryRows.map(({ selected, decision, ...row }) => ({ ...row, action: !selected || decision === 'skip' || decision === 'keep' ? 'skip' : decision === 'update' ? 'update' : 'insert' }))
  const resolveDetectedVenues = async (entryRows: ReviewRow[]) => {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const known = [...internalVenues, ...external]
    const created = new Map<string, Row>()
    const resolved: ReviewRow[] = []
    for (const [index, row] of entryRows.entries()) {
      const name = row.venue?.trim() || ''
      if (!row.selected || row.venue_id || row.external_venue_id || !name) { resolved.push(row); continue }
      if (name.length > 160) throw new Error(`Fila ${index + 1}: la sede supera 160 caracteres. Acortá el nombre.`)
      const key = normalizeScheduleName(name)
      const matches = known.filter(venue => normalizeScheduleName(str(venue.name)) === key)
      if (matches.length === 1) {
        const venue = matches[0]
        resolved.push({ ...row, venue_id: internalVenues.some(item => item.id === venue.id) ? str(venue.id) : null, external_venue_id: external.some(item => item.id === venue.id) ? str(venue.id) : null, venue: str(venue.name) })
        continue
      }
      if (matches.length > 1) throw new Error(`Fila ${index + 1}: hay varias sedes llamadas “${name}”. Elegí una en Editar horario.`)
      let venue = created.get(key)
      if (!venue) {
        const { data, error: failure } = await supabase.from('external_venues').insert({ name }).select('*').single()
        if (failure) throw failure
        venue = data as Row
        created.set(key, venue)
        known.push(venue)
      }
      resolved.push({ ...row, venue_id: null, external_venue_id: str(venue.id), venue: str(venue.name) })
    }
    if (created.size) setExternal(previous => [...previous, ...created.values()])
    return resolved
  }
  const commit = async () => {
    if (!supabase || !jobId) { setError('La extracción todavía no está guardada. Guardá la fuente antes de importar.'); return }
    if (!rows.some(row => row.selected)) { setError('Seleccioná al menos una actividad.'); return }
    setBusy(true); setError('')
    try {
      const normalizedRows = rows.map(row => {
        const pendingMatch = row.type === 'MATCH' && (!row.opponent_name?.trim() || !row.start_time)
        const pendingType = row.type === 'NEEDS_REVIEW'
        const pendingCategory = !row.category_id
        const pendingEnd = !row.start_time && Boolean(row.end_time)
        if (!pendingMatch && !pendingType && !pendingEnd && !pendingCategory) return row
        const fallbackTitle = row.competition?.trim() || categories.find(category => category.id === row.category_id)?.name || 'Actividad deportiva'
        const notes = [row.notes?.trim(), pendingMatch || pendingType ? 'Tipo pendiente de confirmar en la imagen; guardado como actividad sin publicar.' : '', pendingCategory ? `Categoría pendiente de asignar (${row.category || 'no detectada'}); guardado como actividad sin publicar.` : '', pendingEnd ? `Hora final detectada (${row.end_time}); inicio pendiente.` : ''].filter((note, index, all) => Boolean(note) && all.indexOf(note) === index).join('\n').slice(0, 3000)
        return { ...row, type: pendingMatch || pendingType || pendingCategory ? 'OTHER' as const : row.type, title: pendingMatch || pendingCategory ? fallbackTitle : row.title.trim() || fallbackTitle, opponent_name: pendingMatch || pendingType || pendingCategory ? null : row.opponent_name, notes: notes || null, end_time: pendingEnd ? null : row.end_time }
      })
      const invalid = normalizedRows.findIndex(row => row.selected && validation(row).errors.length)
      if (invalid !== -1) { setRows(normalizedRows); setError(`Fila ${invalid + 1}: ${validation(normalizedRows[invalid]).errors.join(' ')}`); setEditing(invalid); return }
      const venueRows = await resolveDetectedVenues(normalizedRows)
      const preparedRows = venueRows.map(row => row.selected && !row.category_id ? { ...row, type:'OTHER' as const, opponent_name:null, title:row.title.trim() || row.competition?.trim() || 'Actividad deportiva', target_id:row.target_id || crypto.randomUUID(), notes:[row.notes?.trim(), `Categoría pendiente de asignar (${row.category || 'no detectada'}); guardado como actividad sin publicar.`].filter((note,index,all)=>Boolean(note)&&all.indexOf(note)===index).join('\n').slice(0,3000) } : row)
      const { data: preview, error: previewError } = await supabase.rpc('preview_schedule_import', { p_entries: payload(preparedRows.map(row => ({ ...row, decision:'insert' }))) })
      if (previewError) throw previewError
      const candidates = preview as DuplicatePreview[]
      const entries = preparedRows.map((row, index) => {
        const duplicate = Boolean(row.category_id && candidates.find(item => item.index === index)?.candidates.length)
        return { ...row, decision: !row.selected ? 'skip' as const : duplicate ? 'keep' as const : 'insert' as const, target_id:row.selected && !duplicate ? row.target_id || crypto.randomUUID() : null }
      })
      const toSave = entries.filter((row, index) => row.selected && !(row.category_id && candidates.find(item => item.index === index)?.candidates.length))
      const draftEntries = entries.map(row => ({ ...row, action:'skip' }))
      const { error: draftError } = await supabase.rpc('save_schedule_import_draft', { p_import_id:jobId, p_entries:draftEntries })
      if (draftError) throw draftError
      setRows(entries)
      for (const row of toSave) {
        const publishable = Boolean(row.category_id && row.start_time && (row.venue_id || row.external_venue_id))
        const privateDetails = { call_time:row.call_time, coaches:row.coaches, notes:row.notes, uniform:row.uniform }
        if (row.type === 'MATCH') {
          const { error: saveError } = await supabase.rpc('save_match_with_venue', { p_match:{ category_id:row.category_id, venue_id:row.venue_id, external_venue_id:row.external_venue_id, opponent_name:row.opponent_name, competition:row.competition, match_date:`${row.date}T${row.start_time}:00-06:00`, court:row.court, end_time:row.end_time, home_or_away:row.home_or_away, status:'scheduled', is_published:publishable, best_of:5, set_scores:[] }, p_id:row.target_id, p_external_venue:null, p_private:privateDetails })
          if (saveError) throw saveError
        } else {
          const { error: saveError } = await supabase.rpc('save_sports_activity', { p_activity:{ type:row.type === 'TRAINING' ? 'training' : 'other', title:row.title, category_id:row.category_id, date:row.date, start_time:row.start_time, end_time:row.end_time, venue_id:row.venue_id, external_venue_id:row.external_venue_id, court:row.court, competition:row.competition, status:'scheduled', is_published:publishable }, p_private:privateDetails, p_id:row.target_id })
          if (saveError) throw saveError
        }
      }
      const { error: failure } = await supabase.rpc('commit_schedule_import', { p_import_id: jobId, p_entries:payload(entries.map(row => ({ ...row, decision:'skip' }))) })
      if (failure) throw failure
      clearFormDraft(formDraftKey('schedule-import', 'schedule_imports', jobId))
      setRows(entries)
      const skipped = rows.length - toSave.length
      setResult({ inserted:toSave.length, updated:0, skipped }); setStep('done'); onImported()
    } catch (failure) { setError(describeError(failure)) } finally { setBusy(false) }
  }
  const discardReview = async () => {
    if (jobId && supabase) {
      setBusy(true)
      const { error: failure } = await supabase.rpc('clear_schedule_import_draft', { p_import_id: jobId })
      setBusy(false)
      if (failure) { setError(describeError(failure)); return }
      clearFormDraft(formDraftKey('schedule-import', 'schedule_imports', jobId))
    }
    void clearPendingScheduleImage(userId).catch(() => {})
    setDiscard(false); onClose()
  }
  const deleteJob = async () => {
    if (!supabase || !deletingJob) return
    const selectedJob = deletingJob
    setBusy(true); setError('')
    try {
      const { data: path, error: failure } = await supabase.rpc('delete_schedule_import_draft', { p_import_id: selectedJob.id })
      if (failure) throw failure
      if (typeof path !== 'string' || !path) throw new Error('No se recibió la ruta de la imagen privada.')
      clearFormDraft(formDraftKey('schedule-import', 'schedule_imports', selectedJob.id))
      setHistory(previous => previous.filter(item => item.id !== selectedJob.id))
      if (jobId === selectedJob.id) {
        latestImportDraft.current = { rows:[], jobId:'', step:'upload' }
        setRows([]); setExtraction(null); setEvidence(null); setJobId(''); setPreview(''); setFile(null); setStep('upload'); onJobChange?.('')
      }
      setDeletingJob(null)
      const removed = await supabase.storage.from('schedule-sources').remove([path])
      if (removed.error) setError('Borrador eliminado; no se pudo borrar su imagen privada. ' + describeError(removed.error))
    } catch (failure) { setError(describeError(failure)) } finally { setBusy(false) }
  }
  const saveAlias = async () => {
    if (!supabase || !aliasDraft.trim() || !aliasCategory) return
    setBusy(true); setError('')
    try {
      const { data, error: failure } = await supabase.from('category_aliases').upsert({ alias: aliasDraft.trim(), category_id: aliasCategory }, { onConflict: 'alias' }).select('*').single()
      if (failure) throw failure
      const next = [...aliases.filter(alias => alias.alias !== data.alias), data as Alias]
      setAliases(next); setRows(previous => previous.map(row => ({ ...row, category_id: row.category_id || matchScheduleCategory(row.category, categories, next) })))
      setAliasDraft(''); setAliasCategory(''); setMessage('Equivalencia guardada. Se aplicará a próximas importaciones.')
    } catch (failure) { setError(describeError(failure)) } finally { setBusy(false) }
  }
  const deleteAlias = async (alias: Alias) => {
    if (!supabase) return
    setBusy(true)
    const { error: failure } = await supabase.from('category_aliases').delete().eq('id', alias.id)
    if (failure) setError(describeError(failure)); else { setAliases(previous => previous.filter(item => item.id !== alias.id)); setRemovingAlias(null) }
    setBusy(false)
  }
  const saveVenue = async () => {
    if (!supabase || editing === null) return
    if (!venueDraft.name.trim()) { setError('Ingresá el nombre de la sede.'); return }
    if (venueDraft.google_maps_url && !validUrl(venueDraft.google_maps_url)) { setError('Ingresá un enlace válido para el mapa.'); return }
    setBusy(true); setError('')
    try {
      const { data, error: failure } = await supabase.from('external_venues').insert(Object.fromEntries(Object.entries(venueDraft).map(([key, value]) => [key, value.trim() || null]))).select('*').single()
      if (failure) throw failure
      setExternal(previous => [...previous, data as Row]); update(editing, { external_venue_id: data.id, venue_id: null, venue: data.name }); setAddingVenue(false)
    } catch (failure) { setError(describeError(failure)) } finally { setBusy(false) }
  }
  const selectedCount = rows.filter(row => row.selected).length
  const summary = { training:rows.filter(row => row.type === 'TRAINING').length, matches:rows.filter(row => row.type === 'MATCH').length, other:rows.filter(row => row.type === 'OTHER').length, review:rows.filter(row => row.selected && validation(row).status !== 'complete').length }
  const current = editing === null ? null : rows[editing]
  return <><AdminModal title="Importar horario" onClose={close} wide busy={busy}>
    <ol className="schedule-import-steps" aria-label="Pasos de importación"><li className={step === 'upload' ? 'active' : ''}>1. Imagen</li><li className={step === 'review' ? 'active' : ''}>2. Revisar</li><li className={step === 'done' ? 'active' : ''}>3. Resultado</li></ol>
    {error && <p className="admin-notice schedule-error" role="alert">{error}</p>}{message && <p className="admin-notice" role="status">{busy && <LoaderCircle className="spin" size={16}/>} {message}</p>}
    {step === 'upload' && <div className="schedule-import-upload"><div className="schedule-dropzone" onDragOver={event => event.preventDefault()} onDrop={drop}><FileImage size={38}/><h3>Arrastrá el horario aquí</h3><p>PNG, JPG o WebP · Hasta 2 MB · Imagen legible</p><button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => fileInput.current?.click()}>{file ? 'Reemplazar imagen' : 'Seleccionar imagen'}</button><input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => void chooseFile(event.target.files?.[0])}/>{file && <small>{file.name} · {(file.size / 1024).toFixed(0)} KB</small>}</div>{preview && <img className="schedule-upload-preview" src={preview} alt="Horario seleccionado"/>}<p className="schedule-helper">OCR local, sin IA generativa ni claves. Formato compatible: tabla semanal de 8 columnas. Revisá siempre el resultado. La imagen original queda privada. PDF: exportá la página como imagen.</p><details><summary>Corregir inclinación o perspectiva</summary><p>Indicá las cuatro esquinas de la página completa, incluyendo semana y leyenda. Coordenadas en porcentaje de la imagen; la corrección endereza la tabla sin alterar el original.</p><label className="admin-check"><input type="checkbox" checked={correctPerspective} disabled={busy} onChange={e=>setCorrectPerspective(e.target.checked)}/>Aplicar corrección</label>{correctPerspective && <div className="admin-field-grid">{corners.map((point,index)=><div className="admin-field" key={index}><label>{['Superior izquierda','Superior derecha','Inferior derecha','Inferior izquierda'][index]}</label>{point.map((value,axis)=><label key={axis}>{axis?'Y':'X'} %<input type="number" min="0" max="100" step="0.1" value={value} disabled={busy} onChange={e=>setCorners(previous=>previous.map((p,i)=>i===index?p.map((v,a)=>a===axis?Number(e.target.value):v):p) as Corners)}/></label>)}</div>)}</div>}</details>{busy && analysisController.current && <button className="admin-btn admin-btn--ghost" onClick={()=>analysisController.current?.abort()}>Cancelar análisis</button>}<div className="admin-form-actions"><button className="admin-btn admin-btn--ghost" onClick={close} disabled={busy}>Cancelar</button><button className="admin-btn admin-btn--primary" disabled={!file || busy} onClick={() => void process()}>{busy ? <LoaderCircle className="spin" size={17}/> : <Upload size={17}/>}Analizar horario</button>{rows.length > 0 && <button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => setStep('review')}>Continuar revisión</button>}</div>{history.length > 0 && <details className="schedule-import-history"><summary>Retomar una extracción pendiente ({history.length})</summary><p>Recupera la extracción original. Las correcciones sin confirmar deben revisarse de nuevo.</p>{history.map(job => <div className="schedule-import-history__item" key={job.id}><button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => void resume(job)}>Abrir {new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(str(job.created_at)))}</button><button type="button" className="admin-btn admin-btn--danger schedule-import-history__delete" aria-label={`Eliminar borrador del ${new Intl.DateTimeFormat('es-CR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(str(job.created_at)))}`} disabled={busy} onClick={() => setDeletingJob(job)}><Trash2 size={16}/></button></div>)}</details>}</div>}
    {step === 'review' && <>
      {!jobId && <p className="admin-notice">Extracción local sin guardar. Podés revisar y editar; importar requiere conexión a Supabase. {supabase && <button className="admin-btn admin-btn--ghost" disabled={busy} onClick={()=>void retrySource()}>Reintentar guardar fuente</button>}</p>}
      {extraction?.week_start && extraction.week_end && <p className="schedule-week-heading">Semana del {displayDay(extraction.week_start)} al {displayDay(extraction.week_end)}</p>}
      {extraction?.warnings.length ? <div className="schedule-warnings" role="status"><strong>Advertencias de extracción</strong><ul>{extraction.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div> : null}
      <ScheduleComparison rows={rows} editing={editing} preview={preview} evidence={evidence} busy={busy} categories={categories} validation={validation} onSelect={openReviewRow} onToggle={toggleRow} onAdd={addRow} onRemove={removeRow} onSplit={splitRow} onMerge={mergeRows}>
      <div className="schedule-review-details">
        {current && editing !== null && step === 'review' && <section className="schedule-entry-editor"><header><h3>Editar fila {editing + 1}</h3><button className="admin-icon" aria-label="Cerrar edición de fila" onClick={() => setEditing(null)}><X size={16}/></button></header><div className="admin-field-grid"><div className="admin-field"><label htmlFor="import-type">Tipo de actividad</label><select id="import-type" value={current.type} onChange={event => update(editing, { type: event.target.value as ReviewRow['type'] })}>{Object.entries(typeLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div><div className="admin-field"><label htmlFor="import-title">Título</label><input id="import-title" value={current.title} onChange={event => update(editing, { title: event.target.value })} maxLength={200}/></div><div className="admin-field"><label htmlFor="import-category">Categoría registrada</label><SearchableSelect id="import-category" value={current.category_id || ''} onChange={value => update(editing, { category_id: value || null, category: categories.find(item => item.id === value)?.name || current.category })} options={categoryOptions} required/><small>Detectada: {extraction?.entries[current.sourceRow ?? -1]?.category || 'No identificada'}</small><button type="button" className="schedule-text-button" onClick={() => { setAliasDraft(extraction?.entries[current.sourceRow ?? -1]?.category || ''); setAliasCategory(current.category_id || ''); setShowAliases(true) }}>Guardar equivalencia de categoría</button></div><div className="admin-field"><label htmlFor="import-date">Fecha</label><DateTimePicker id="import-date" value={current.date || ''} onChange={value => update(editing, { date: value || null })} dateOnly required/></div>{(['call_time', 'start_time', 'end_time'] as const).map(key => <div className="admin-field" key={key}><label htmlFor={`import-${key}`}>{({ call_time: 'Convocatoria · privado', start_time: 'Inicio', end_time: 'Finalización' })[key]}</label><TimePicker id={`import-${key}`} value={current[key] || ''} onChange={value => update(editing, { [key]: value || null })}/></div>)}<div className="admin-field"><label htmlFor="import-venue">Sede registrada</label><SearchableSelect id="import-venue" value={current.venue_id ? `club:${current.venue_id}` : current.external_venue_id ? `external:${current.external_venue_id}` : ''} options={venueOptions} onChange={value => { const [kind, id] = value.split(':'); const venue = [...internalVenues, ...external].find(item => item.id === id); update(editing, { venue_id: kind === 'club' ? id : null, external_venue_id: kind === 'external' ? id : null, venue: venue ? str(venue.name) : current.venue }) }}/><small>Detectada: {extraction?.entries[current.sourceRow ?? -1]?.venue || 'No identificada'}</small><button className="schedule-text-button" onClick={() => { setVenueDraft({ name: current.venue || '', address: '', province: '', canton: '', google_maps_url: '' }); setAddingVenue(true) }}>Registrar sede externa</button></div>{(['court', 'competition', 'opponent_name', 'uniform'] as const).map(key => <div className="admin-field" key={key}><label htmlFor={`import-${key}`}>{({ court: 'Cancha', competition: 'Competición', opponent_name: 'Equipo rival (si aplica)', uniform: 'Uniforme · público al publicar' })[key]}</label><input id={`import-${key}`} value={current[key] || ''} onChange={event => update(editing, { [key]: event.target.value || null })} maxLength={250}/></div>)}<div className="admin-field"><label htmlFor="import-coaches">Entrenadores · privado</label><input id="import-coaches" value={current.coaches.join(', ')} onChange={event => update(editing, { coaches: event.target.value.split(',').map(value => value.trimStart()) })}/><small>Separá nombres con comas.</small></div>{current.type === 'MATCH' && <div className="admin-field"><label htmlFor="import-condition">Condición</label><select id="import-condition" value={current.home_or_away} onChange={event => update(editing, { home_or_away: event.target.value as ReviewRow['home_or_away'] })}><option value="neutral">Sede neutral</option><option value="home">Local</option><option value="away">Visitante</option></select></div>}<div className="admin-field admin-field--wide"><label htmlFor="import-notes">Observaciones · privado</label><textarea id="import-notes" value={current.notes || ''} onChange={event => update(editing, { notes: event.target.value || null })} maxLength={3000}/></div></div>{[...validation(current).errors, ...validation(current).warnings].length > 0 && <ul className="schedule-warnings">{[...validation(current).errors, ...validation(current).warnings].map((warning, index) => <li key={index}>{warning}</li>)}</ul>}<p className="schedule-helper">Inicio ausente: se conserva pendiente. Una competición sin rival puede guardarse como otra actividad; no se inventa un partido.</p></section>}
      </div>
      </ScheduleComparison>
      {step === 'review' && <><button className="schedule-text-button" onClick={() => setShowAliases(!showAliases)} aria-expanded={showAliases}>Administrar equivalencias de categorías</button>{showAliases && <section className="schedule-aliases"><h3>Equivalencias</h3><p>Una variante de nombre apunta a una categoría existente. No se crean categorías automáticamente.</p><div className="admin-field-grid"><div className="admin-field"><label htmlFor="alias-name">Nombre alternativo</label><input id="alias-name" value={aliasDraft} onChange={event => setAliasDraft(event.target.value)} maxLength={250}/></div><div className="admin-field"><label htmlFor="alias-category">Categoría</label><SearchableSelect id="alias-category" value={aliasCategory} onChange={setAliasCategory} options={categoryOptions}/></div></div><button className="admin-btn admin-btn--ghost" disabled={busy || !aliasDraft.trim() || !aliasCategory} onClick={() => void saveAlias()}>Guardar equivalencia</button><ul>{aliases.map(alias => <li key={alias.id}>{alias.alias} → {categories.find(category => category.id === alias.category_id)?.name}<button className="admin-icon" aria-label={`Eliminar equivalencia ${alias.alias}`} disabled={busy} onClick={() => setRemovingAlias(alias)}><X size={13}/></button></li>)}</ul></section>}</>}
      <div className="schedule-review-summary" aria-label="Resumen de importación"><span>{rows.length} detectadas</span><span>{summary.training} entrenamientos</span><span>{summary.matches} partidos</span><span>{summary.other} otras</span><span>{summary.review} por revisar</span><span>{selectedCount} seleccionadas</span></div>
      <div className="admin-form-actions"><span aria-live="polite">{draftState === 'saved' ? (jobId && rows.length ? 'Borrador guardado' : '') : draftState === 'saving' ? 'Guardando borrador…' : 'Borrador local conservado; falta sincronizar'}</span><button className="admin-btn admin-btn--ghost" disabled={busy || !rows.length} onClick={() => { setStep('review'); setEditing(editing ?? 0) }}>Editar horario</button><button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => setStep('upload')}>Volver</button><button className="admin-btn admin-btn--ghost" disabled={busy} onClick={close}>Cerrar sin importar</button>{jobId && <button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => void saveDraft()}>Guardar borrador</button>}{jobId && <button className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => setDiscard(true)}>Descartar borrador</button>}<button className="admin-btn admin-btn--primary" disabled={busy || !selectedCount || !jobId} onClick={() => void commit()}>{busy ? 'Guardando…' : 'Guardar horario'}</button></div>
    </>}
    {step === 'done' && result && <div className="schedule-import-result"><Check size={42}/><h3>Horario importado</h3><p>{result.inserted} creadas · {result.updated} actualizadas · {result.skipped} omitidas</p><p>Actividades disponibles en Fechas. Partidos disponibles también en Partidos. Revisá y publicá cuando corresponda.</p><button className="admin-btn admin-btn--primary" onClick={onClose}>Volver a Fechas</button></div>}
  </AdminModal>{deletingJob && <ConfirmDialog title="Eliminar borrador" message="Se eliminarán permanentemente esta extracción, sus correcciones y la imagen privada. No se borrarán registros ya importados. ¿Continuar?" onConfirm={() => void deleteJob()} onCancel={() => setDeletingJob(null)} busy={busy}/>} {removingAlias && <ConfirmDialog title="Eliminar equivalencia" message={'Se eliminará la equivalencia “' + removingAlias.alias + '”. Los registros ya importados se conservan.'} onCancel={() => setRemovingAlias(null)} onConfirm={() => void deleteAlias(removingAlias)} busy={busy}/>} {discard && <ConfirmDialog title="Cerrar revisión" message={jobId ? 'Se borrarán las correcciones guardadas; la extracción e imagen originales seguirán disponibles para empezar de nuevo. ¿Descartar el borrador?' : 'Se descartarán la imagen seleccionada y las correcciones locales. ¿Querés continuar?'} onConfirm={() => void discardReview()} onCancel={() => setDiscard(false)} busy={busy}/>} {addingVenue && <AdminModal title="Registrar sede externa" onClose={() => setAddingVenue(false)} busy={busy}><p>Se guardará como sede externa reutilizable.</p><div className="admin-field-grid">{(Object.keys(venueDraft) as Array<keyof typeof venueDraft>).map(key => <div className="admin-field" key={key}><label htmlFor={`venue-${key}`}>{({ name: 'Nombre *', address: 'Dirección', province: 'Provincia', canton: 'Cantón', google_maps_url: 'Enlace a Google Maps' })[key]}</label><input id={`venue-${key}`} type={key === 'google_maps_url' ? 'url' : 'text'} value={venueDraft[key]} onChange={event => setVenueDraft(previous => ({ ...previous, [key]: event.target.value }))} maxLength={500}/></div>)}</div>{error && <p className="admin-notice" role="alert">{error}</p>}<div className="admin-form-actions"><button className="admin-btn admin-btn--ghost" onClick={() => setAddingVenue(false)} disabled={busy}>Cancelar</button><button className="admin-btn admin-btn--primary" onClick={() => void saveVenue()} disabled={busy}>Guardar sede externa</button></div></AdminModal>}</>
}
