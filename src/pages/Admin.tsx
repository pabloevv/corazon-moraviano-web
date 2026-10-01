import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { ArrowLeft, ArrowRight, CircleHelp, ExternalLink, FilePlus2, LoaderCircle, LogOut, Menu, Pencil, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { clearAdminUiState, readAdminUiState, writeAdminUiState } from '../lib/adminUiState';
import { useContent } from '../lib/content';
import { describeError } from '../admin/form';
import { sections, weekdays, type Row, type Section } from '../admin/config';
import Access, { accessGuide } from '../admin/Access';
import Editor from '../admin/Editor';
import Schedule, { scheduleGuide } from '../admin/Schedule';
import Walkthrough from '../admin/AdminWalkthrough';
import { availableGuideSteps, rememberWalkthrough, shouldOfferWalkthrough, type GuideStep, type SectionGuide } from '../admin/walkthrough';
import { ConfirmDialog, StatusBadge } from '../admin/components';
import '../admin.css';

type Status = 'loading'|'signed-out'|'pending'|'ready'|'config-missing'|'error';
type EditorSession = { route: string; sectionKey: string; rowId: string | null };

// These sections share this page/editor. Their guide data lives beside the page;
// field labels come from the current editor schema so new fields stay in sync.
export const adminSectionGuides: Record<string, SectionGuide> = {
  registration_forms: { id: 'registration_forms', title: 'Inscripciones', description: 'Agregá formularios de inscripción con enlaces HTTPS, instrucciones, categoría opcional y período de apertura.', actions: ['Elegí Crear formulario y completá título, enlace e indicaciones.', 'Indicá categoría si corresponde; dejala vacía para un formulario general.', 'Definí apertura y cierre si lo necesitás, activá su visibilidad y guardá.', 'Revisá Inscripciones en el sitio: solo aparecen formularios visibles dentro de su período.'] },
  staff_members: { id: 'staff_members', title: 'Cuerpo técnico', description: 'Presentá al equipo: nombre, función, experiencia, títulos, biografía y fotografía.', actions: ['Creá un integrante y completá nombre y función.', 'Agregá experiencia, certificaciones y una fotografía legible.', 'Ordená los perfiles, activá su visibilidad y guardá.', 'Comprobá el perfil en Cuerpo técnico.'] },
  categories: { id: 'categories', title: 'Categorías', description: 'Registrá equipos y programas, con edades, rama, entrenador, descripción y portada.', actions: ['Creá la categoría con nombre y dirección corta única, por ejemplo u15-femenino.', 'Completá edades, rama, entrenador, resumen y descripción.', 'Agregá portada, definí orden y visibilidad; luego guardá.', 'Usá esta categoría para vincular entrenamientos, partidos e inscripciones. Ocultarla del directorio no elimina sus actividades publicadas.'] },
  venues: { id: 'venues', title: 'Sedes', description: 'Agregá gimnasios del club con dirección, enlace de Google Maps e indicaciones.', actions: ['Creá la sede con un nombre claro y su dirección.', 'Pegá el enlace a Google Maps y agregá indicaciones.', 'Activá su visibilidad y guardá para reutilizarla en el calendario.', 'Las instalaciones externas se pueden registrar desde Partidos o la revisión de un horario.'] },
  matches: { id: 'matches', title: 'Partidos', description: 'Registrá rivales, competición, categoría, fecha, sede, condición y resultados por sets.', actions: ['Creá un partido e indicá rival, fecha y hora de Costa Rica.', 'Vinculá categoría y una sede del club o instalación externa; elegí local, visitante o neutral.', 'Elegí estado y formato. Para partidos programados, dejá marcadores vacíos; al finalizar, ingresá sets y puntos coherentes.', 'Guardá y comprobá Partidos y Fechas. Los partidos guardados se publican con el flujo actual del club.'] },
  events: { id: 'events', title: 'Eventos', description: 'Anunciá actividades del club con fechas, descripción, portada, sede y enlaces.', actions: ['Creá el evento con título y dirección corta única.', 'Completá inicio, finalización, sede, resumen y descripción.', 'Agregá enlaces de inscripción o información; activá Destacar evento si corresponde.', 'Activá Publicar en el sitio y guardá. Revisá Eventos y Fechas; sin publicar queda como borrador.'] },
  news: { id: 'news', title: 'Noticias', description: 'Publicá historias, anuncios y novedades con contenido, tema, fecha y portada.', actions: ['Creá la noticia con título, dirección corta única, resumen y contenido.', 'Agregá portada, tema y fecha de publicación.', 'Elegí si querés destacarla y activá Publicar en el sitio.', 'Guardá y revisá Noticias en el sitio: también incluye las publicaciones de redes sociales.'] },
  social_posts: { id: 'social_posts', title: 'Redes sociales', description: 'Publicá novedades desde redes sociales con su enlace original y una portada autorizada. En el sitio aparecen junto a las noticias.', actions: ['Creá la publicación, elegí plataforma y pegá el enlace original.', 'Agregá texto, portada propia o autorizada, formato y fecha.', 'Definí el orden para publicaciones con la misma fecha. Activá Visible en el sitio y guardá.', 'Revisá el enlace y la portada. Las publicaciones se agregan manualmente; no se descargan automáticamente de redes sociales.'] },
  sponsors: { id: 'sponsors', title: 'Patrocinadores', description: 'Mostrá aliados del club con nombre, logotipo, sitio web y tipo de alianza.', actions: ['Creá el patrocinador e indicá nombre y tipo de alianza.', 'Agregá el logotipo y el enlace de su sitio web.', 'Definí orden, activá visibilidad y guardá.', 'Revisá que el logotipo y enlace se vean correctamente en el sitio.'] },
  site_settings: { id: 'site_settings', title: 'Configuración', description: 'Actualizá la identidad y contactos generales del club.', actions: ['Elegí Editar en la configuración existente.', 'Actualizá teléfono, WhatsApp e Instagram; comprobá los enlaces.', 'Agregá imagen principal y su descripción accesible, información del club, misión y visión.', 'Guardá y revisá inicio y contacto. Esta sección administra un único registro.'] },
};

export function buildAdminGuideSteps(currentSections: Section[], guides = adminSectionGuides): GuideStep[] {
  return availableGuideSteps(currentSections.filter(section => section.active !== false).map(section => {
    const guide = section.key === 'training_schedules' ? scheduleGuide : guides[section.key];
    if (!guide) return undefined;
    return { ...guide, target: `[data-admin-tour="nav-${section.key}"]`, route: `/admin/${section.key === 'training_schedules' ? 'fechas' : section.key}`, fields: section.key === 'training_schedules' ? ['Categoría', 'Fecha', 'Inicio y finalización', 'Sede y cancha', 'Tipo y estado', 'Uniforme público', 'Coordinación privada'] : section.fields.map(field => field.label) };
  }));
}

function valueLabel(row: Row, section: Section, relations: Record<string, Row[]>): string {
  if (section.key === 'training_schedules') return `${relations.categories?.find(c => c.id === row.category_id)?.name || 'Categoría'} · ${weekdays[Number(row.weekday)] || ''} ${String(row.start_time || '').slice(0,5)}`;
  return String(row[section.titleField] || 'Sin título');
}

export default function Admin() {
  const routeParams = useParams();
  const sectionSlug = routeParams.section ?? routeParams['*']?.split('/')[0];
  const isSchedule = sectionSlug === 'fechas' || sectionSlug === 'training_schedules';
  const navigate = useNavigate();
  const navigateWalkthrough = useCallback((route: string) => { setSidebar(false); navigate(route); }, [navigate]);
  const { refresh: refreshPublic } = useContent();
  const [status, setStatus] = useState<Status>(supabase ? 'loading' : 'config-missing');
  const [session, setSession] = useState<Session | null>(null);
  const statusRef = useRef(status);
  const sessionRef = useRef(session);
  statusRef.current = status;
  sessionRef.current = session;
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [registerMode, setRegisterMode] = useState(false); const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState(''); const [authLoading, setAuthLoading] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const section = useMemo(() => sections.find(s => s.key === sectionSlug) || sections[0], [sectionSlug]);
  const [rows, setRows] = useState<Row[]>([]); const [relations, setRelations] = useState<Record<string, Row[]>>({});
  const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState(''); const [editing, setEditing] = useState<{sectionKey:string;row?:Row} | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(0), [total, setTotal] = useState(0);
  const loadVersion = useRef(0);
  const [deleting, setDeleting] = useState<Row | null>(null); const [busyDelete, setBusyDelete] = useState(false); const [flash, setFlash] = useState('');
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const tutorialUser = useRef<string | null>(null);
  const guideSteps: GuideStep[] = availableGuideSteps([
    { id: 'welcome', title: 'Bienvenido al panel', description: 'Vamos a visitar cada sección del panel. El puntero y el recuadro te muestran dónde mirar. Podés volver a abrir esta guía desde Ayuda.', actions: ['Elegí una sección en el menú del panel.', 'Creá un registro o usá Editar para actualizar uno existente. Los campos con asterisco son obligatorios.', 'Revisá datos y visibilidad antes de guardar. Eliminar requiere confirmación y no se puede deshacer desde el panel.', 'Usá Ver sitio para comprobar cómo quedó la información pública.'] },
    ...buildAdminGuideSteps(sections).map(step => step.id === 'training_schedules' ? { ...step, content: <button type="button" className="admin-btn admin-btn--primary" onClick={() => { finishWalkthrough(); navigate('/admin/fechas?tutorial=horario'); }}>Ver tutorial de importación <ArrowRight size={16}/></button> } : step),
    accessGuide.active !== false ? { ...accessGuide, target: '[data-admin-tour="nav-access"]', route: '/admin/access' } : undefined,
    { id: 'finish', title: 'Listo para empezar', description: 'Comprobá la información publicada después de cada cambio. El recorrido y la guía de importación siguen disponibles cuando los necesités.', actions: ['Abrí la sección que vas a actualizar.', 'Para preparar una agenda desde una imagen, entrá a Fechas → Importar horario → Recorrer la importación paso a paso.', 'Si faltan datos, completalos contra el original; no inventés horarios, categorías ni rivales.', 'Volvé a la ayuda de la barra superior para repasar estas instrucciones.'] },
  ]);
  function finishWalkthrough() {
    setWalkthroughOpen(false);
    if (!session) return;
    rememberWalkthrough(session.user.id);
    if (!session.user.user_metadata.admin_walkthrough_v1) void supabase?.auth.updateUser({ data: { admin_walkthrough_v1: true } });
  }
  useEffect(() => {
    const userId = session?.user.id;
    if (status !== 'ready' || !userId || tutorialUser.current === userId) return;
    // Restored editors/imports take precedence; show onboarding after they close.
    if (editing || readAdminUiState(userId, 'editor') || readAdminUiState(userId, 'schedule')) return;
    tutorialUser.current = userId;
    if (shouldOfferWalkthrough(userId, session.user.user_metadata)) setWalkthroughOpen(true);
  }, [status, session, editing, sectionSlug]);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase; let active = true;
    const verify = async (current: Session | null) => {
      if (!active) return;
      setSession(current);
      if (!current) { setStatus('signed-out'); return; }
      // Supabase refreshes auth tokens when a background tab regains focus.
      // Keep the admin tree mounted for same-user refreshes so open dialogs survive.
      const keepReady = statusRef.current === 'ready' && sessionRef.current?.user.id === current.user.id;
      if (!keepReady) setStatus('loading');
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
      const version = ++loadVersion.current;
      const [current, cats, venues, external] = await Promise.all([
        isSchedule ? Promise.resolve({data:[],error:null,count:0}) : client.from(section.key).select('*', {count:'exact'}).order(section.order, { ascending: section.ascending ?? false }).order('id').range(page * 50, page * 50 + 49),
        client.from('categories').select('id,name').order('name'),
        client.from('venues').select('id,name,address,google_maps_url').order('name'),
        client.from('external_venues').select('id,name,address,google_maps_url').order('name').limit(500),
      ]);
      if (version !== loadVersion.current) return;
      if (current.error) throw current.error;
      if (cats.error || venues.error || external.error) throw cats.error || venues.error || external.error;
      setRows((current.data || []) as Row[]);
      setTotal(current.count || 0);
      setRelations({ categories: (cats.data || []) as Row[], venues: (venues.data || []) as Row[], external_venues:(external.data || []) as Row[] });
    } catch (error) { setLoadError(describeError(error)); } finally { setLoading(false); }
  }, [section, sectionSlug, status, isSchedule, page]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setPage(0); setEditing(null); setDeleting(null); setSearch(''); setSidebar(false);
    const userId = sessionRef.current?.user.id;
    if (userId && readAdminUiState<EditorSession>(userId, 'editor')?.route !== (sectionSlug || '')) clearAdminUiState(userId, 'editor');
  }, [sectionSlug]);
  useEffect(() => {
    const userId = session?.user.id;
    if (status !== 'ready' || !userId || editing) return;
    const saved = readAdminUiState<EditorSession>(userId, 'editor');
    if (!saved || saved.route !== (sectionSlug || '') || !sections.some(item => item.key === saved.sectionKey)) return;
    let active = true;
    if (!saved.rowId) setEditing({ sectionKey: saved.sectionKey });
    else void supabase!.from(saved.sectionKey).select('*').eq('id', saved.rowId).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) clearAdminUiState(userId, 'editor');
      else setEditing({ sectionKey: saved.sectionKey, row: data as Row });
    });
    return () => { active = false; };
  }, [status, session?.user.id, sectionSlug, editing]);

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
  const signOut = async () => { if (!supabase) return; if (session) { clearAdminUiState(session.user.id, 'editor'); clearAdminUiState(session.user.id, 'schedule'); } await supabase.auth.signOut(); setStatus('signed-out'); setRows([]); };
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
  const openEditor = (sectionKey: string, row?: Row) => {
    if (session) writeAdminUiState<EditorSession>(session.user.id, 'editor', { route: sectionSlug || '', sectionKey, rowId: row?.id || null });
    setEditing({sectionKey,row});
  };
  const closeEditor = () => { if (session) clearAdminUiState(session.user.id, 'editor'); setEditing(null); };
  const saved = () => { closeEditor(); setFlash('Cambios guardados.'); setRevision(r => r + 1); void load(); refreshPublic(); };
  const editSection = editing ? sections.find(s => s.key === editing.sectionKey) : undefined;
  return <div className="admin-app">
    <aside className={"admin-sidebar " + (sidebar ? "admin-sidebar--open" : "")}><Link to="/" className="admin-logo"><img src="/images/logo-white.png" alt=""/> CORAZÓN<br/>MORAVIANO</Link><p className="admin-sidebar__label">GESTIÓN DEL CLUB</p><nav aria-label="Administración">{sections.map(s => <button type="button" data-admin-tour={`nav-${s.key}`} key={s.key} className={(s.key === 'training_schedules' ? isSchedule : !isSchedule && sectionSlug !== 'access' && s.key === section.key) ? 'active' : ''} onClick={() => navigate('/admin/' + (s.key === 'training_schedules' ? 'fechas' : s.key))}>{s.label}<ArrowRight size={15}/></button>)}<button data-admin-tour="nav-access" type="button" className={sectionSlug === 'access' ? 'active' : ''} onClick={() => navigate('/admin/access')}>Administradores<ArrowRight size={15}/></button></nav><div className="admin-sidebar__foot"><a href="/" target="_blank" rel="noopener noreferrer">Ver sitio <ExternalLink size={16}/></a><button type="button" onClick={() => void signOut()}><LogOut size={16}/> Salir</button></div></aside>
    {sidebar && <button className="admin-overlay" type="button" aria-label="Cerrar menú" onClick={() => setSidebar(false)}/>}
    <div className="admin-workspace"><div className="admin-topbar"><button className="admin-icon admin-toggle" type="button" aria-label="Abrir menú" onClick={() => setSidebar(true)}><Menu/></button><span>Panel del club</span><button type="button" className="admin-btn admin-btn--ghost admin-help-button" data-admin-tour="help" aria-label="Abrir guía del panel" title="Guía del panel" onClick={() => setWalkthroughOpen(true)}><CircleHelp size={19}/><span>Ayuda</span></button><span className="admin-topbar__user">{session?.user.email}</span></div><main className="admin-main">
      {flash && <div className="admin-flash" role="status">{flash}<button type="button" aria-label="Cerrar mensaje" onClick={() => setFlash('')}><X size={15}/></button></div>}
      {sectionSlug === 'access' ? <Access currentUserId={session!.user.id}/> : isSchedule ? <>{loadError && <p className="admin-notice" role="alert">{loadError}</p>}<Schedule userId={session!.user.id} relations={relations} onEdit={openEditor} onRefresh={refreshPublic} revision={revision}/></> : <>
        <div data-admin-tour={`section-${section.key}`} className="admin-page-head"><div><p className="admin-kicker">ADVCM / ADMINISTRACIÓN</p><h1>{section.label}</h1><p>{section.description}</p></div>{!section.singleton && <button className="admin-btn admin-btn--primary" type="button" onClick={() => openEditor(section.key)}><FilePlus2 size={17}/> Crear {section.singular}</button>}</div>
        <div className="admin-list"><div className="admin-list__top"><h2>Registros <span>{total}</span></h2>{!section.singleton && <label className="admin-search"><Search size={17}/><input type="search" aria-label="Buscar en esta página" placeholder="Buscar en esta página" value={search} onChange={e => setSearch(e.target.value)}/></label>}</div>
          {loadError ? <div className="admin-empty"><p>{loadError}</p><button className="admin-btn admin-btn--ghost" type="button" onClick={() => void load()}>Reintentar</button></div> : loading ? <div className="admin-empty" role="status"><LoaderCircle className="spin"/> Cargando registros…</div> : shown.length ? <div className="admin-rows">{shown.map(row => <div className="admin-row" key={row.id}><div className="admin-row__main"><strong>{valueLabel(row,section,relations)}</strong>{section.visibility ? <StatusBadge visible={Boolean(row[section.visibility])}/> : <span>{section.singleton ? 'Configuración general' : ''}</span>}</div><div className="admin-row__actions"><button type="button" onClick={() => openEditor(section.key,row)}><Pencil size={15}/> Editar</button>{!section.singleton && <button type="button" className="danger" onClick={() => setDeleting(row)}><Trash2 size={15}/> Eliminar</button>}</div></div>)}</div> : <div className="admin-empty"><p>{search ? 'No hay coincidencias en esta página.' : 'Todavía no hay registros en esta sección.'}</p>{!search && !section.singleton && <button className="admin-btn admin-btn--ghost" type="button" onClick={() => openEditor(section.key)}>Crear primero <ArrowRight size={15}/></button>}</div>}
        </div>{total > 50 && <nav className="admin-pagination" aria-label="Páginas de registros"><button type="button" className="admin-btn admin-btn--ghost" disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}><ArrowLeft size={16}/>Anterior</button><span>Página {page + 1} de {Math.ceil(total / 50)}</span><button type="button" className="admin-btn admin-btn--ghost" disabled={(page + 1) * 50 >= total || loading} onClick={() => setPage(p => p + 1)}>Siguiente<ArrowRight size={16}/></button></nav>}
      </>}
    </main></div>
    {editing && editSection && <Editor key={editing.sectionKey + (editing.row?.id || 'new')} section={editSection} row={editing.row} relations={relations} onCancel={closeEditor} onSaved={saved}/>}
    {deleting && <ConfirmDialog title={'¿Eliminar ' + section.singular + '?'} message={'Se eliminará “' + valueLabel(deleting,section,relations) + '”. Esta acción no se puede deshacer desde este panel.'} onConfirm={() => void remove()} onCancel={() => setDeleting(null)} busy={busyDelete}/>}
    {walkthroughOpen && <Walkthrough steps={guideSteps} onClose={finishWalkthrough} onOpenSection={navigateWalkthrough}/>}
  </div>;
}
