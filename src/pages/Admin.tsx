import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ExternalLink, FilePlus2, ImagePlus, LoaderCircle, LogOut, Menu, Pencil, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useContent } from '../lib/content';
import { describeError, initialValues, makeSlug, serializeValues, validateImage, validateValues, type FormErrors, type FormValues } from '../admin/form';
import { sections, weekdays, type Field, type Row, type Section } from '../admin/config';
import Access from '../admin/Access';
import '../admin.css';

type Status = 'loading'|'signed-out'|'pending'|'ready'|'config-missing'|'error';

function valueLabel(row: Row, section: Section, relations: Record<string, Row[]>): string {
  if (section.key === 'training_schedules') return `${relations.categories?.find(c => c.id === row.category_id)?.name || 'Categoría'} · ${weekdays[Number(row.weekday)] || ''} ${String(row.start_time || '').slice(0,5)}`;
  return String(row[section.titleField] || 'Sin título');
}

function FileUpload({ field, sectionKey, value, onChange, setNotice }: { field: Field; sectionKey: string; value: string; onChange: (v: string) => void; setNotice: (v: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file?: File) => {
    if (!file || !supabase) return;
    setUploading(true); setNotice('');
    try {
      const ext = await validateImage(file);
      const prefix: Record<string,string> = { categories: 'categories', staff_members: 'staff', news: 'news', events: 'events', matches: 'opponents', sponsors: 'sponsors', social_posts: 'social', site_settings: 'club' };
      const path = `${prefix[sectionKey] || 'club'}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from('club-media').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      onChange(supabase.storage.from('club-media').getPublicUrl(path).data.publicUrl);
      setNotice('Imagen cargada. Guardá el registro para publicarla.');
    } catch (error) { setNotice(describeError(error)); } finally { setUploading(false); }
  };
  return <div className="admin-image-field"><input type="url" value={value} onChange={e => onChange(e.target.value)} placeholder="https://..."/><label className="admin-upload"><ImagePlus size={17}/>{uploading ? 'Cargando…' : 'Subir imagen'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading} onChange={e => void upload(e.target.files?.[0])}/></label>{value && <img className="admin-image-preview" src={value} alt="Vista previa"/>}</div>;
}

function Editor({ section, row, relations, onSaved, onCancel }: { section: Section; row?: Row; relations: Record<string, Row[]>; onSaved: () => void; onCancel: () => void }) {
  const [values, setValues] = useState<FormValues>(() => initialValues(section, row));
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => { setValues(initialValues(section, row)); setErrors({}); setNotice(''); }, [section, row]);
  const change = (key: string, value: string | boolean) => {
    setValues(previous => {
      const next = { ...previous, [key]: value };
      if (key === 'name' || key === 'title') {
        if (section.fields.some(f => f.key === 'slug') && (!previous.slug || previous.slug === makeSlug(String(previous[key] || '')))) next.slug = makeSlug(String(value));
      }
      return next;
    });
    setErrors(previous => { const next = { ...previous }; delete next[key]; return next; });
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    const found = validateValues(section, values); setErrors(found);
    if (Object.keys(found).length) { setNotice('Revisá los campos marcados.'); return; }
    setSaving(true); setNotice('');
    try {
      const payload = serializeValues(section, values);
      const request = row ? supabase.from(section.key).update(payload).eq('id', row.id) : supabase.from(section.key).insert(payload);
      const { error } = await request.select('id').single();
      if (error) throw error;
      onSaved();
    } catch (error) { setNotice(describeError(error)); } finally { setSaving(false); }
  };
  const renderField = (field: Field) => {
    const raw = values[field.key]; const value = typeof raw === 'boolean' ? '' : String(raw ?? '');
    const common = { id: `field-${field.key}`, name: field.key, 'aria-invalid': Boolean(errors[field.key]), 'aria-describedby': errors[field.key] ? `error-${field.key}` : undefined };
    if (field.type === 'boolean') return <label className="admin-check"><input type="checkbox" checked={Boolean(raw)} onChange={e => change(field.key, e.target.checked)}/><span>{field.label}</span></label>;
    if (field.type === 'textarea') return <textarea {...common} rows={field.key === 'content' ? 10 : 4} value={value} onChange={e => change(field.key, e.target.value)}/>;
    if (field.type === 'image') return <FileUpload field={field} sectionKey={section.key} value={value} onChange={v => change(field.key, v)} setNotice={setNotice}/>;
    if (field.type === 'select') return <select {...common} value={value} onChange={e => change(field.key, e.target.value)}>{field.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
    if (field.type === 'relation') return <select {...common} value={value} onChange={e => change(field.key, e.target.value)}><option value="">{field.required ? 'Seleccioná una opción' : 'Sin asignar'}</option>{(relations[field.relation!] || []).map(r => <option key={r.id} value={r.id}>{String(r.name)}</option>)}</select>;
    return <input {...common} type={field.type === 'datetime' ? 'datetime-local' : field.type === 'time' ? 'time' : field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'} min={field.min} max={field.max} value={value} onChange={e => change(field.key, e.target.value)}/>;
  };
  return <div className="admin-editor"><div className="admin-editor__heading"><div><p className="admin-kicker">{row ? 'EDITAR CONTENIDO' : 'NUEVO CONTENIDO'}</p><h2>{row ? `Editar ${section.singular}` : `Nueva ${section.singular}`}</h2></div><button type="button" className="admin-icon" onClick={onCancel} aria-label="Cerrar editor"><X/></button></div><form onSubmit={e => void save(e)} noValidate><div className="admin-field-grid">{section.fields.map(field => <div key={field.key} className={`admin-field ${field.type === 'textarea' ? 'admin-field--wide' : ''}`}><label htmlFor={`field-${field.key}`}>{field.type !== 'boolean' ? <>{field.label}{field.required && <b aria-label="obligatorio"> *</b>}</> : null}</label>{renderField(field)}{field.help && <small>{field.help}</small>}{errors[field.key] && <small className="admin-field__error" id={`error-${field.key}`}>{errors[field.key]}</small>}</div>)}</div>{notice && <p className="admin-notice" role="status">{notice}</p>}<div className="admin-form-actions"><button className="admin-btn admin-btn--ghost" type="button" onClick={onCancel}>Cancelar</button><button className="admin-btn admin-btn--primary" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={17}/> : <Check size={17}/>} {saving ? 'Guardando…' : 'Guardar cambios'}</button></div></form></div>;
}

export default function Admin() {
  const routeParams = useParams();
  const sectionSlug = routeParams.section ?? routeParams['*']?.split('/')[0];
  const navigate = useNavigate();
  const { refresh: refreshPublic } = useContent();
  const [status, setStatus] = useState<Status>(supabase ? 'loading' : 'config-missing');
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [registerMode, setRegisterMode] = useState(false); const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState(''); const [authLoading, setAuthLoading] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const section = useMemo(() => sections.find(s => s.key === sectionSlug) || sections[0], [sectionSlug]);
  const [rows, setRows] = useState<Row[]>([]); const [relations, setRelations] = useState<Record<string, Row[]>>({});
  const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState(''); const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null); const [busyDelete, setBusyDelete] = useState(false); const [flash, setFlash] = useState('');

  useEffect(() => {
    if (!supabase) return;
    const client = supabase; let active = true;
    const verify = async (current: Session | null) => {
      if (!active) return;
      setSession(current);
      if (!current) { setStatus('signed-out'); return; }
      setStatus('loading');
      const { data, error } = await client.from('admin_users').select('user_id').eq('user_id', current.user.id).maybeSingle();
      if (error) { if (active) { setAuthError(describeError(error)); setStatus('error'); } return; }
      if (!data && current.user.email) {
        const { data: existing, error: requestError } = await client.from('admin_requests').select('user_id').eq('user_id', current.user.id).maybeSingle();
        if (requestError) { if (active) { setAuthError(describeError(requestError)); setStatus('error'); } return; }
        if (!existing) {
          const { error: insertError } = await client.from('admin_requests').insert({ user_id: current.user.id, email: current.user.email });
          if (insertError && insertError.code !== '23505') { if (active) { setAuthError(describeError(insertError)); setStatus('error'); } return; }
        }
      }
      if (active) setStatus(data ? 'ready' : 'pending');
    };
    void client.auth.getSession().then(({ data }) => verify(data.session));
    const { data } = client.auth.onAuthStateChange((_event, current) => { queueMicrotask(() => { void verify(current); }); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    document.title = 'Administración | Corazón Moraviano';
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]') ?? document.createElement('meta');
    robots.name = 'robots'; robots.content = 'noindex, nofollow';
    if (!robots.parentElement) document.head.appendChild(robots);
    return () => { robots.remove(); };
  }, []);

  const load = useCallback(async () => {
    if (!supabase || status !== 'ready' || sectionSlug === 'access') return;
    setLoading(true); setLoadError('');
    try {
      const client = supabase;
      const [current, cats, venues] = await Promise.all([
        client.from(section.key).select('*').order(section.order, { ascending: section.ascending ?? false }).limit(200),
        client.from('categories').select('id,name').order('name'),
        client.from('venues').select('id,name').order('name'),
      ]);
      if (current.error) throw current.error;
      setRows((current.data || []) as Row[]);
      setRelations({ categories: (cats.data || []) as Row[], venues: (venues.data || []) as Row[] });
    } catch (error) { setLoadError(describeError(error)); } finally { setLoading(false); }
  }, [section, sectionSlug, status]);
  useEffect(() => { void load(); setEditing(null); setDeleting(null); setSearch(''); setSidebar(false); }, [load]);

  const signIn = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    setAuthLoading(true); setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setAuthError(describeError(error));
    setAuthLoading(false);
  };
  const signUp = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    if (password.length < 12 || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/.test(password)) { setAuthError('Usá al menos 12 caracteres con minúscula, mayúscula, número y símbolo.'); return; }
    setAuthLoading(true); setAuthError(''); setAuthMessage('');
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}/admin` } });
    if (error) setAuthError(describeError(error));
    else if (!data.session) { setAuthMessage('Revisá tu correo para confirmar la cuenta. Luego ingresá aquí; otro administrador deberá aprobarte.'); setRegisterMode(false); setPassword(''); }
    else setAuthMessage('Cuenta creada. Esperá aprobación de otro administrador.');
    setAuthLoading(false);
  };
  const checkApproval = async () => {
    if (!supabase || !session) return;
    setAuthLoading(true);
    const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', session.user.id).maybeSingle();
    if (error) setAuthError(describeError(error)); else if (data) setStatus('ready'); else setAuthMessage('Tu cuenta sigue pendiente de aprobación.');
    setAuthLoading(false);
  };
  const signOut = async () => { if (!supabase) return; await supabase.auth.signOut(); setStatus('signed-out'); setRows([]); };
  const remove = async () => {
    if (!supabase || !deleting) return;
    setBusyDelete(true);
    const { error } = await supabase.from(section.key).delete().eq('id', deleting.id).select('id').single();
    if (error) setFlash(describeError(error)); else { setFlash('Registro eliminado.'); setDeleting(null); void load(); refreshPublic(); }
    setBusyDelete(false);
  };
  const shown = rows.filter(r => !search.trim() || section.searchFields.some(key => String(r[key] ?? '').toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es'))) || valueLabel(r, section, relations).toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')));

  if (status === 'config-missing') return <div className="admin-auth"><div className="admin-auth__card"><img src="/images/logo-black.png" alt=""/><h1>Administración</h1><p>Configurá Supabase para activar el panel. Seguí las instrucciones del README.</p><Link to="/">Volver al sitio <ArrowRight size={16}/></Link></div></div>;
  if (status === 'loading') return <div className="admin-loading" role="status"><LoaderCircle className="spin"/> Verificando acceso…</div>;
  if (status === 'error') return <div className="admin-auth"><div className="admin-auth__card"><h1>No se pudo verificar el acceso</h1><p>{authError || 'Revisá la conexión y la configuración de Supabase.'}</p><button className="admin-btn admin-btn--ghost" type="button" onClick={() => window.location.reload()}>Intentar de nuevo</button><Link to="/">Volver al sitio</Link></div></div>;
  if (status === 'signed-out') return <div className="admin-auth"><div className="admin-auth__card"><img src="/images/logo-black.png" alt=""/><p className="admin-kicker">CORAZÓN MORAVIANO</p><h1>{registerMode ? 'Solicitar acceso' : 'Administración'}</h1><p>{registerMode ? 'Creá una cuenta con correo y contraseña. Otro administrador deberá aprobarla.' : 'Ingresá con tu cuenta. Podés crear una nueva para solicitar acceso.'}</p><form onSubmit={e => void (registerMode ? signUp(e) : signIn(e))}><label>Correo electrónico<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}/></label><label>Contraseña<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} minLength={registerMode ? 12 : undefined} required value={password} onChange={e => setPassword(e.target.value)}/></label>{registerMode && <small>12 caracteres mínimo; incluí minúscula, mayúscula, número y símbolo.</small>}{authError && <p className="admin-notice" role="alert">{authError}</p>}{authMessage && <p className="admin-notice" role="status">{authMessage}</p>}<button className="admin-btn admin-btn--primary" type="submit" disabled={authLoading}>{authLoading ? 'Procesando…' : registerMode ? 'Crear cuenta' : 'Ingresar'} <ArrowRight size={17}/></button></form><button className="admin-auth__switch" type="button" onClick={() => { setRegisterMode(!registerMode); setAuthError(''); setAuthMessage(''); setPassword(''); }}>{registerMode ? 'Ya tengo cuenta · Ingresar' : 'Crear cuenta para solicitar acceso'}</button><Link to="/">← Volver al sitio</Link></div></div>;
  if (status === 'pending') return <div className="admin-auth"><div className="admin-auth__card"><h1>Solicitud pendiente</h1><p>La cuenta <strong>{session?.user.email}</strong> está registrada. Otro administrador debe aprobarla antes de entrar al panel.</p>{authError && <p className="admin-notice" role="alert">{authError}</p>}{authMessage && <p className="admin-notice" role="status">{authMessage}</p>}<button className="admin-btn admin-btn--primary" type="button" onClick={() => void checkApproval()} disabled={authLoading}>{authLoading ? 'Comprobando…' : 'Comprobar aprobación'}</button><button className="admin-btn admin-btn--ghost" type="button" onClick={() => void signOut()}>Cerrar sesión</button><Link to="/">Volver al sitio</Link></div></div>;
  return <div className="admin-app"><aside className={`admin-sidebar ${sidebar ? 'admin-sidebar--open' : ''}`}><Link to="/" className="admin-logo"><img src="/images/logo-white.png" alt=""/> CORAZÓN<br/>MORAVIANO</Link><p className="admin-sidebar__label">GESTIÓN DE CONTENIDO</p><nav aria-label="Administración">{sections.map(s => <button type="button" key={s.key} className={s.key===section.key ? 'active' : ''} onClick={() => navigate(`/admin/${s.key}`)}>{s.label}<ArrowRight size={15}/></button>)}<button type="button" className={sectionSlug === 'access' ? 'active' : ''} onClick={() => navigate('/admin/access')}>Administradores<ArrowRight size={15}/></button></nav><div className="admin-sidebar__foot"><a href="/" target="_blank" rel="noopener noreferrer">Ver sitio <ExternalLink size={16}/></a><button type="button" onClick={() => void signOut()}><LogOut size={16}/> Salir</button></div></aside>{sidebar && <button className="admin-overlay" type="button" aria-label="Cerrar menú" onClick={() => setSidebar(false)}/>}<div className="admin-workspace"><div className="admin-topbar"><button className="admin-icon admin-toggle" type="button" aria-label="Abrir menú" onClick={() => setSidebar(true)}><Menu/></button><span>Panel de contenido</span><span className="admin-topbar__user">{session?.user.email}</span></div><main className="admin-main">{sectionSlug === 'access' ? <Access currentUserId={session!.user.id}/> : <><div className="admin-page-head"><div><p className="admin-kicker">ADVCM / ADMINISTRACIÓN</p><h1>{section.label}</h1><p>{section.description}</p></div>{!section.singleton && <button className="admin-btn admin-btn--primary" type="button" onClick={() => setEditing('new')}><FilePlus2 size={17}/> Crear {section.singular}</button>}</div>{flash && <div className="admin-flash" role="status">{flash}<button type="button" aria-label="Cerrar mensaje" onClick={() => setFlash('')}><X size={15}/></button></div>}{editing && <Editor section={section} row={editing==='new' ? undefined : editing} relations={relations} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); setFlash('Cambios guardados.'); void load(); refreshPublic(); }}/>}<div className="admin-list"><div className="admin-list__top"><h2>Registros <span>{rows.length}</span></h2>{!section.singleton && <label className="admin-search"><Search size={17}/><input type="search" placeholder="Buscar contenido" value={search} onChange={e => setSearch(e.target.value)}/></label>}</div>{loadError ? <div className="admin-empty"><p>{loadError}</p><button className="admin-btn admin-btn--ghost" type="button" onClick={() => void load()}>Reintentar</button></div> : loading ? <div className="admin-empty" role="status"><LoaderCircle className="spin"/> Cargando registros…</div> : shown.length ? <div className="admin-rows">{shown.map(row => <div className="admin-row" key={row.id}><div className="admin-row__main"><strong>{valueLabel(row, section, relations)}</strong><span>{section.visibility ? (row[section.visibility] ? 'Visible' : 'Oculto') : section.singleton ? 'Configuración general' : (row.created_at ? `Creado ${new Date(String(row.created_at)).toLocaleDateString('es-CR')}` : '')}</span></div><div className="admin-row__actions"><button type="button" onClick={() => setEditing(row)}><Pencil size={15}/> Editar</button>{!section.singleton && <button type="button" className="danger" onClick={() => setDeleting(row)}><Trash2 size={15}/> Eliminar</button>}</div></div>)}</div> : <div className="admin-empty"><p>{search ? 'No hay coincidencias.' : 'Todavía no hay registros en esta sección.'}</p>{!search && !section.singleton && <button className="admin-btn admin-btn--ghost" type="button" onClick={() => setEditing('new')}>Crear primero <ArrowRight size={15}/></button>}</div>}</div><p className="admin-limit">Se muestran hasta 200 registros. Para grandes volúmenes, usá filtros o el panel de Supabase.</p></>}</main></div>{deleting && <div className="admin-dialog-backdrop" role="presentation"><div className="admin-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-desc"><p className="admin-kicker">CONFIRMAR ELIMINACIÓN</p><h2 id="delete-title">¿Eliminar {section.singular}?</h2><p id="delete-desc">Se eliminará “{valueLabel(deleting, section, relations)}”. Esta acción no se puede deshacer desde este panel.</p><div><button type="button" className="admin-btn admin-btn--ghost" onClick={() => setDeleting(null)} disabled={busyDelete}>Cancelar</button><button type="button" className="admin-btn admin-btn--danger" onClick={() => void remove()} disabled={busyDelete}>{busyDelete ? 'Eliminando…' : 'Eliminar'}</button></div></div></div>}</div>;
}
