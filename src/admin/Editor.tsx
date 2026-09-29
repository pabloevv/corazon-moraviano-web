import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { describeError, initialValues, makeSlug, serializeValues, validUrl, validateValues, type FormErrors, type FormValues } from './form';
import type { Field, Row, Section } from './config';
import { AdminModal, ConfirmDialog, DateTimePicker, SearchableSelect, TimePicker } from './components';
import ImageUploader from './ImageUploader';
import { clearFormDraft, formDraftKey, isStaleFormDraft, readFormDraft, writeFormDraft } from '../lib/formDrafts';

function fieldGroup(field: Field, section: Section) {
  if (section.key === 'matches') {
    if (['match_date','end_time','court','venue_id','external_venue_id'].includes(field.key)) return 'Programación y ubicación';
    if (['best_of','our_score','opponent_score','set_scores'].includes(field.key)) return 'Resultados';
    if (field.key === 'is_published') return 'Publicación';
    if (['stream_url','external_url','notes'].includes(field.key)) return 'Información adicional y publicación';
    return 'Información del partido';
  }
  if (['is_active','is_published','is_visible','is_featured','display_order','published_at'].includes(field.key)) return 'Publicación';
  if (['datetime','time'].includes(field.type || '') || ['venue_id','weekday'].includes(field.key)) return 'Fechas y ubicación';
  if (field.type === 'image') return 'Imagen';
  return 'Información';
}
const emptyVenue = { name:'', address:'', province:'', canton:'', google_maps_url:'' };

export default function Editor({ section, row, relations, onSaved, onCancel }: { section: Section; row?: Row; relations: Record<string,Row[]>; onSaved: () => void; onCancel: () => void }) {
  const [values, setValues] = useState<FormValues>(() => initialValues(section, row));
  const original = useRef(JSON.stringify(initialValues(section,row)));
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingImage, setPendingImage] = useState(false);
  const [notice, setNotice] = useState('');
  const [discard, setDiscard] = useState(false);
  const [newVenue, setNewVenue] = useState(false);
  const [external, setExternal] = useState(emptyVenue);
  const blankPrivate = {call_time:'',coaches:'',notes:'',uniform:''};
  const [privateInfo,setPrivateInfo] = useState(blankPrivate);
  const privateOriginal = useRef(JSON.stringify(blankPrivate));
  const [privateLoading,setPrivateLoading] = useState(section.key === 'matches' && Boolean(row));
  const [privateError,setPrivateError] = useState(false);
  const draftKey = useRef(formDraftKey(section.key, section.key, row?.id || 'new')).current;
  const draftReady = useRef(false);
  const [draftStatus, setDraftStatus] = useState('');
  useEffect(() => {
    if (section.key !== 'matches' || !row || !supabase) { setPrivateLoading(false); return; }
    let active = true;
    void supabase.from('activity_private_details').select('call_time,coaches,notes,uniform').eq('match_id',row.id).maybeSingle().then(({data,error}) => {
      if (!active) return;
      if (error) { setNotice(describeError(error)); setPrivateError(true); }
      else if (data) { const next = {call_time:String(data.call_time || '').slice(0,5),coaches:(data.coaches || []).join(', '),notes:data.notes || '',uniform:data.uniform || ''}; setPrivateInfo(next); privateOriginal.current = JSON.stringify(next); }
      setPrivateLoading(false);
    });
    return () => { active = false; };
  }, [section.key,row]);
  useEffect(() => {
    if (privateLoading || draftReady.current) return;
    draftReady.current = true;
    const draft = readFormDraft<{ values: FormValues; privateInfo: typeof blankPrivate; newVenue: boolean; external: typeof emptyVenue }>(draftKey);
    if (!draft) return;
    if (isStaleFormDraft(draft.baseUpdatedAt, typeof row?.updated_at === 'string' ? row.updated_at : null)) {
      clearFormDraft(draftKey); setNotice('El registro cambió en el servidor; se conservó la versión más reciente.'); return;
    }
    setValues(draft.value.values); setPrivateInfo(draft.value.privateInfo || blankPrivate);
    setNewVenue(Boolean(draft.value.newVenue)); setExternal(draft.value.external || emptyVenue);
    setDraftStatus('Borrador guardado');
  }, [draftKey, privateLoading, row]);
  const uploads = useRef<string[]>([]);
  const dirty = JSON.stringify(values) !== original.current || JSON.stringify(privateInfo) !== privateOriginal.current || newVenue || pendingImage;
  const latestDraft = useRef({ values, privateInfo, newVenue, external, baseUpdatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null, dirty });
  latestDraft.current = { values, privateInfo, newVenue, external, baseUpdatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null, dirty };
  useEffect(() => () => {
    const latest = latestDraft.current;
    if (draftReady.current && latest.dirty) writeFormDraft(draftKey, { values: latest.values, privateInfo: latest.privateInfo, newVenue: latest.newVenue, external: latest.external }, latest.baseUpdatedAt);
  }, []);
  const busy = saving || uploading || privateLoading;
  useEffect(() => {
    if (!draftReady.current || !dirty || saving) return;
    setDraftStatus('Guardando borrador…');
    const timer = window.setTimeout(() => {
      const ok = writeFormDraft(draftKey, { values, privateInfo, newVenue, external }, typeof row?.updated_at === 'string' ? row.updated_at : null);
      setDraftStatus(ok ? 'Borrador guardado' : 'No se pudo guardar el borrador local');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draftKey, values, privateInfo, newVenue, external, dirty, saving, row]);
  useEffect(() => { const unload = (e: BeforeUnloadEvent) => { if (dirty || busy) e.preventDefault(); }; window.addEventListener('beforeunload',unload); return () => window.removeEventListener('beforeunload',unload); }, [dirty,busy]);
  const onPending = useCallback((value: boolean) => setPendingImage(value), []);
  const change = (key: string, value: string | boolean) => {
    setValues(previous => {
      const next = { ...previous, [key]:value };
      if ((key === 'name' || key === 'title') && section.fields.some(f => f.key === 'slug') && (!previous.slug || previous.slug === makeSlug(String(previous[key] || '')))) next.slug = makeSlug(String(value));
      return next;
    });
    setErrors(previous => { const next = { ...previous }; delete next[key]; return next; });
  };
  const cleanup = async (saved: boolean) => {
    if (!supabase) return;
    const unused = uploads.current.filter(path => !saved || !Object.values(values).some(value => typeof value === 'string' && value.endsWith(path)));
    if (unused.length) { const { error } = await supabase.storage.from('club-media').remove(unused); if (error) throw error; }
    uploads.current = [];
  };
  const cancel = async () => {
    setDiscard(false); setSaving(true);
    try { await cleanup(false); clearFormDraft(draftKey); onCancel(); }
    catch (e) { setNotice(`No se pudieron retirar las imágenes nuevas: ${describeError(e)}. Reintentá cancelar.`); }
    finally { setSaving(false); }
  };
  const requestClose = () => { if (busy) return; if (dirty || uploads.current.length || readFormDraft(draftKey)) setDiscard(true); else onCancel(); };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase || busy || pendingImage || privateError) return;
    const found = validateValues(section,values);
    if (section.key === 'matches' && newVenue && values.home_or_away !== 'home') {
      if (external.name.trim().length < 2) found.external_venue_id = 'Ingresá el nombre de la instalación externa.';
      if (external.google_maps_url && !validUrl(external.google_maps_url)) found.external_venue_id = 'Revisá el enlace de ubicación.';
    }
    if (section.key === 'matches' && privateInfo.call_time && privateInfo.call_time > String(values.match_date).slice(11)) found.match_date = 'La convocatoria no puede ser posterior al inicio.';
    setErrors(found);
    if (Object.keys(found).length) { setNotice('Revisá los campos marcados.'); requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return; }
    setSaving(true); setNotice('');
    try {
      const payload = serializeValues(section,values);
      if (section.key === 'matches') {
        const { error } = await supabase.rpc('save_match_with_venue',{ p_id:row?.id || null, p_match:payload, p_external_venue:newVenue && values.home_or_away !== 'home' ? external : null, p_private:{...privateInfo,call_time:privateInfo.call_time || null,coaches:privateInfo.coaches.split(',').map(name => name.trim()).filter(Boolean)} });
        if (error) throw error;
      } else {
        const request = row ? supabase.from(section.key).update(payload).eq('id',row.id) : supabase.from(section.key).insert(payload);
        const { error } = await request.select('id').single(); if (error) throw error;
      }
      // Old referenced images are never removed; only this editor's unused uploads.
      try { await cleanup(true); } catch { /* Saved data is authoritative; retrying save would duplicate it. */ }
      clearFormDraft(draftKey);
      onSaved();
    } catch (e) { setNotice(describeError(e)); }
    finally { setSaving(false); }
  };
  const renderField = (field: Field) => {
    const raw = values[field.key], value = typeof raw === 'boolean' ? '' : String(raw ?? '');
    const common = { id:`field-${field.key}`, name:field.key, 'aria-invalid':Boolean(errors[field.key]), 'aria-describedby':errors[field.key] ? `error-${field.key}` : undefined };
    if (field.type === 'boolean') return <label className="admin-check"><input type="checkbox" checked={Boolean(raw)} onChange={e => change(field.key,e.target.checked)}/><span>{field.label}</span></label>;
    if (field.type === 'textarea') return <textarea {...common} rows={field.key === 'content' ? 9 : 3} value={value} onChange={e => change(field.key,e.target.value)}/>;
    if (field.type === 'datetime') return <DateTimePicker id={common.id} value={value} onChange={v => change(field.key,v)} invalid={common['aria-invalid']} required={field.required}/>;
    if (field.type === 'time') return <TimePicker id={common.id} value={value} onChange={v => change(field.key,v)} invalid={common['aria-invalid']} required={field.required}/>;
    if (field.type === 'image') return <ImageUploader value={value} onChange={v => change(field.key,v)} sectionKey={section.key} kind={field.key === 'photo_url' ? 'portrait' : ['opponent_logo','logo'].includes(field.key) ? 'crest' : 'cover'} onUploaded={path => uploads.current.push(path)} onBusy={setUploading} onPending={onPending}/>;
    if (field.type === 'select') return <select {...common} value={value} onChange={e => change(field.key,e.target.value)}>{field.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
    if (field.type === 'relation') {
      const venue = (relations[field.relation!] || []).find(r => r.id === value);
      return <><SearchableSelect id={common.id} value={value} onChange={v => { change(field.key,v); if (field.key === 'external_venue_id') setNewVenue(false); }} invalid={common['aria-invalid']} required={field.required} options={(relations[field.relation!] || []).map(r => ({value:r.id,label:String(r.name)}))}/>{venue && ['venue_id','external_venue_id'].includes(field.key) && <small>{String(venue.address || 'Sin dirección registrada')}{venue.google_maps_url && validUrl(String(venue.google_maps_url)) ? <> · <a href={String(venue.google_maps_url)} target="_blank" rel="noreferrer">Ver ubicación</a></> : null}</small>}{field.key === 'external_venue_id' && <><button type="button" className="admin-btn admin-btn--ghost" onClick={() => { setNewVenue(!newVenue); change('external_venue_id',''); }}><Plus size={16}/>{newVenue ? 'Elegir instalación existente' : 'Nueva instalación externa'}</button>{newVenue && <div className="admin-external-venue">{Object.entries({name:'Nombre de la instalación *',address:'Dirección',province:'Provincia',canton:'Cantón',google_maps_url:'Enlace de Google Maps'}).map(([key,label]) => <label key={key}>{label}<input type={key === 'google_maps_url' ? 'url' : 'text'} value={external[key as keyof typeof external]} onChange={e => setExternal({...external,[key]:e.target.value})}/></label>)}<small>Se guardará junto al partido. Quedará disponible como instalación externa.</small></div>}</>}</>;
    }
    if (field.type === 'sets') {
      const sets: {ours:number | null;theirs:number | null}[] = JSON.parse(value || '[]');
      const update = (next: typeof sets) => { change(field.key,JSON.stringify(next)); if (next.length && next.every(s => s.ours !== null && s.theirs !== null && s.ours !== s.theirs)) { change('our_score',String(next.filter(s => Number(s.ours) > Number(s.theirs)).length)); change('opponent_score',String(next.filter(s => Number(s.ours) < Number(s.theirs)).length)); } };
      return <div className="admin-sets">{sets.map((set,i) => <div key={i}><span>Set {i+1}</span>{(['ours','theirs'] as const).map(team => <input key={team} type="number" min="0" max="99" aria-label={`Set ${i+1}, ${team === 'ours' ? 'Corazón Moraviano' : 'rival'}`} value={set[team] ?? ''} onChange={e => update(sets.map((s,j) => j === i ? {...s,[team]:e.target.value === '' ? null : Number(e.target.value)} : s))}/>)}<button type="button" className="admin-icon" aria-label={`Quitar set ${i+1}`} onClick={() => update(sets.filter((_,j) => j !== i))}><Trash2 size={15}/></button></div>)}<button type="button" className="admin-btn admin-btn--ghost" disabled={sets.length >= Number(values.best_of || 5)} onClick={() => update([...sets,{ours:null,theirs:null}])}><Plus size={14}/> Agregar set</button></div>;
    }
    return <input {...common} type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'} min={field.min} max={field.max} value={value} onChange={e => change(field.key,e.target.value)}/>;
  };
  const visible = section.fields.filter(f => section.key !== 'matches' || (f.key !== 'venue_id' || values.home_or_away === 'home') && (f.key !== 'external_venue_id' || values.home_or_away !== 'home'));
  const groups = [...new Set(visible.map(f => fieldGroup(f,section)))];
  return <><AdminModal title={`${row ? 'Editar' : 'Crear'} ${section.singular}`} wide onClose={requestClose} busy={busy}><form onSubmit={e => void save(e)} noValidate><fieldset className="admin-form-body" disabled={busy}>{groups.map(group => <details className="admin-form-section" key={group} open={visible.some(field => fieldGroup(field,section) === group && errors[field.key]) || !["Resultados","Información adicional y publicación"].includes(group) || (group === "Resultados" && ["live","finished"].includes(String(values.status)))}><summary>{group}</summary>{section.key === 'matches' && group === 'Resultados' && <p>Programado, pospuesto o cancelado: dejá los marcadores vacíos.</p>}<div className="admin-field-grid">{visible.filter(f => fieldGroup(f,section) === group).map(field => <div key={field.key} className={`admin-field ${['textarea','image','sets'].includes(field.type || '') ? 'admin-field--wide' : ''}`}><label htmlFor={`field-${field.key}`}>{field.type !== 'boolean' && <>{field.label}{field.required && <b> *</b>}</>}</label>{renderField(field)}{field.help && <small>{field.help}</small>}{errors[field.key] && <small className="admin-field__error" id={`error-${field.key}`}>{errors[field.key]}</small>}</div>)}</div></details>)}</fieldset>{section.key === 'matches' && <details className="admin-form-section"><summary>Coordinación (uniforme público al publicar)</summary><div className="admin-field-grid"><div className="admin-field"><label htmlFor="match-call">Convocatoria</label><TimePicker id="match-call" value={privateInfo.call_time} onChange={value => setPrivateInfo({...privateInfo,call_time:value})}/></div>{(['coaches','uniform','notes'] as const).map(key => <div className="admin-field" key={key}><label htmlFor={'private-' + key}>{{coaches:'Entrenadores (separados por coma)',uniform:'Uniforme · público al publicar',notes:'Observaciones privadas'}[key]}</label><textarea id={'private-' + key} value={privateInfo[key]} maxLength={key === 'notes' ? 3000 : key === 'uniform' ? 250 : 2500} onChange={e => setPrivateInfo({...privateInfo,[key]:e.target.value})} disabled={busy}/></div>)}</div></details>}{notice && <p className="admin-notice" role="alert">{notice}</p>}{pendingImage && <p className="admin-notice">Aplicá «Usar imagen» o descartá el archivo antes de guardar.</p>}<div className="admin-form-actions admin-form-actions--sticky"><span>{draftStatus || (dirty ? 'Cambios sin guardar' : 'Sin cambios pendientes')}</span><button className="admin-btn admin-btn--ghost" type="button" disabled={busy} onClick={requestClose}>Cancelar</button><button className="admin-btn admin-btn--primary" type="submit" disabled={busy || pendingImage || privateError}>{busy ? <LoaderCircle className="spin" size={17}/> : <Check size={17}/>} {saving ? 'Guardando…' : 'Guardar cambios'}</button></div></form></AdminModal>{discard && <ConfirmDialog title="¿Descartar cambios?" message="Los cambios sin guardar y las imágenes nuevas de este formulario se descartarán." onCancel={() => setDiscard(false)} onConfirm={() => void cancel()} busy={busy}/>}</>;
}
