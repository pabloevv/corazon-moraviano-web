import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { ArrowDownRight, ArrowLeft, ArrowRight, CalendarDays, ChevronDown, Clock3, ExternalLink, Instagram, MapPin, Menu, Phone, Shirt, Trophy, X } from 'lucide-react';
import { formatDate, isHttpUrl, useContent, type Category, type Event, type Match, type Article, type PublicActivity, type SocialPost, usePublicCalendar } from '../lib/content';
import { addDays, costaRicaDay, displayDay, displayTime } from '../lib/calendar';
import { activityStatus, activityType, agendaCategories, publicAgenda } from '../lib/publicSchedule';
import { getSocialPostUrl, socialCoverSources, socialFormatLabel } from '../lib/social';

const LOGO_COLOR = '/images/logo.png';
const LOGO_BLACK = '/images/logo-black.png';
const LOGO_WHITE = '/images/logo-white.png';
const CR = 'Moravia, Costa Rica';
const NAV = [['/', 'Inicio'], ['/nosotros', 'Nosotros'], ['/cuerpo-tecnico', 'Cuerpo técnico'], ['/categorias', 'Categorías'], ['/fechas', 'Fechas'], ['/partidos', 'Partidos'], ['/eventos', 'Eventos'], ['/noticias', 'Noticias'], ['/contacto', 'Contacto']];

function Meta({ title, description }: { title: string; description: string }) {
  const location = useLocation();
  useEffect(() => {
    document.title = `${title} | Corazón Moraviano`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', `${title} | Corazón Moraviano`);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]') ?? document.createElement('link');
    canonical.rel = 'canonical'; canonical.href = `${(import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '')}${location.pathname}`;
    if (!canonical.parentElement) document.head.appendChild(canonical);
    const ogImage = document.querySelector<HTMLMetaElement>('meta[property="og:image"]') ?? document.createElement('meta');
    ogImage.setAttribute('property', 'og:image');
    ogImage.content = `${(import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '')}/images/logo.png`;
    if (!ogImage.parentElement) document.head.appendChild(ogImage);
  }, [title, description, location.pathname]);
  return null;
}

function Button({ to, children, tone = 'primary', external = false, icon = true }: { to: string; children: ReactNode; tone?: 'primary'|'outline'|'light'|'plain'; external?: boolean; icon?: boolean }) {
  const cls = `button button--${tone}`;
  return external ? <a className={cls} href={to} target="_blank" rel="noopener noreferrer">{children}{icon && <ArrowRight size={18} aria-hidden />}</a> : <Link className={cls} to={to}>{children}{icon && <ArrowRight size={18} aria-hidden />}</Link>;
}

function Heading({ eyebrow, title, action, light = false }: { eyebrow: string; title: string; action?: ReactNode; light?: boolean }) {
  return <div className={`section-heading ${light ? 'section-heading--light' : ''}`}><div><p className="eyebrow"><span className="eyebrow-line" />{eyebrow}</p><h2>{title}</h2></div>{action && <div className="heading-action">{action}</div>}</div>;
}

function Empty({ children, action, error = false }: { children: ReactNode; action?: ReactNode; error?: boolean }) {
  const { refresh } = useContent();
  return <div className="empty-state"><span className="empty-mark">{error ? '!' : '○'}</span><p>{children}</p>{error ? <button className="text-link" type="button" onClick={refresh}>Intentar de nuevo <ArrowRight size={16}/></button> : action}</div>;
}

function CollectionState({ loading, error, emptyText, children }: { loading: boolean; error: boolean; emptyText: string; children: ReactNode }) {
  if (loading) return <div className="loading-block" role="status" aria-label="Cargando información"><span/><span/><span/></div>;
  if (error) return <Empty error>Por ahora no podemos cargar esta información.</Empty>;
  return children || <Empty>{emptyText}</Empty>;
}

function Header() {
  const { settings } = useContent();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => { document.body.classList.toggle('menu-open', open); return () => document.body.classList.remove('menu-open'); }, [open]);
  return <header className="site-header">
    <div className="header-top"><div className="container header-top__inner"><span>ASOCIACIÓN DEPORTIVA DE VOLEIBOL</span><span>{CR}</span></div></div>
    <div className="container header-main">
      <Link className="brand" to="/" aria-label="Corazón Moraviano — Inicio"><img src={LOGO_BLACK} alt="" width="58" height="58"/><span>CORAZÓN <strong>MORAVIANO</strong></span></Link>
      <nav className="nav-desktop" aria-label="Navegación principal">{NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
      <div className="header-actions"><NavLink className="header-cta" to="/inscripciones">Inscripciones <ArrowRight size={17}/></NavLink><button className="menu-button" type="button" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setOpen(v => !v)}>{open ? <X/> : <Menu/>}</button></div>
    </div>
    <nav className={`nav-mobile ${open ? 'nav-mobile--open' : ''}`} id="mobile-nav" aria-label="Navegación móvil">{NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}<ArrowRight size={17}/></NavLink>)}<NavLink className="nav-mobile__cta" to="/inscripciones">Inscripciones <ArrowRight size={17}/></NavLink>{isHttpUrl(settings.whatsapp_url) && <a href={settings.whatsapp_url!} target="_blank" rel="noopener noreferrer">Escribinos por WhatsApp <ExternalLink size={17}/></a>}</nav>
  </header>;
}

function Footer() {
  const { categories, settings } = useContent();
  const phone = settings.phone?.replace(/[^+\d]/g, '') || '+50688975052';
  return <footer className="site-footer" itemScope itemType="https://schema.org/SportsOrganization"><meta itemProp="name" content="AD Voleibol Corazón Moraviano"/><meta itemProp="sport" content="Volleyball"/><meta itemProp="areaServed" content="Moravia, Costa Rica"/><div className="container footer-grid"><div className="footer-brand"><Link to="/"><img itemProp="logo" src={LOGO_WHITE} alt="Logo de Corazón Moraviano" width="92" height="92"/></Link><strong>CORAZÓN<br/>MORAVIANO</strong><p>Voleibol es nuestra pasión.<br/>{CR}</p></div><div><h3>Explorá</h3>{NAV.slice(1, 8).map(([to,label]) => <Link key={to} to={to}>{label}</Link>)}</div><div><h3>El club</h3><Link to="/inscripciones">Inscripciones</Link><Link to="/contacto">Contacto</Link>{categories.items.slice(0, 3).map(cat => <Link key={cat.id} to={`/categorias/${cat.slug}`}>{cat.name}</Link>)}</div><div><h3>Hablemos</h3><a itemProp="telephone" href={`tel:${phone}`}>{settings.phone}</a>{isHttpUrl(settings.whatsapp_url) && <a href={settings.whatsapp_url!} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>}{isHttpUrl(settings.instagram_url) && <a itemProp="sameAs" href={settings.instagram_url!} target="_blank" rel="noopener noreferrer">Instagram ↗</a>}<span>Moravia, San José, Costa Rica</span></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} AD Voleibol Corazón Moraviano.</span><span>Pasión, respeto y compromiso.</span></div></footer>;
}

export function PublicLayout() {
  const { settings } = useContent();
  const location = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [location.pathname]);
  return <><a className="skip-link" href="#contenido">Ir al contenido</a><Header/><main id="contenido"><Outlet/></main><Footer/>{isHttpUrl(settings.whatsapp_url) && <a className="floating-contact" href={settings.whatsapp_url!} target="_blank" rel="noopener noreferrer" aria-label="Escribir a Corazón Moraviano por WhatsApp"><span>¿Hablamos?</span><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden><path d="M20.52 3.48A11.88 11.88 0 0 0 12.06 0C5.47 0 .11 5.36.1 11.95c0 2.1.55 4.16 1.6 5.98L0 24l6.22-1.63a11.94 11.94 0 0 0 5.84 1.49h.01c6.58 0 11.93-5.36 11.93-11.95 0-3.19-1.24-6.19-3.48-8.43ZM12.07 21.8a9.9 9.9 0 0 1-5.05-1.39l-.36-.21-3.75.98 1-3.65-.24-.38a9.91 9.91 0 0 1-1.52-5.2 9.93 9.93 0 0 1 9.92-9.91 9.83 9.83 0 0 1 7.01 2.9 9.85 9.85 0 0 1 2.9 7.01c0 5.47-4.44 9.85-9.91 9.85Zm5.44-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.46-.15-.66.15-.2.3-.77.97-.94 1.17-.17.2-.34.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.8-1.49-1.78-1.66-2.08-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.59-.48-.51-.66-.52h-.56c-.2 0-.52.07-.79.37s-1.04 1.02-1.04 2.48 1.07 2.87 1.22 3.07c.15.2 2.11 3.22 5.11 4.52.72.31 1.29.5 1.73.64.73.23 1.39.2 1.91.12.58-.09 1.76-.72 2.01-1.42.25-.7.25-1.3.18-1.42-.07-.13-.27-.2-.57-.35Z"/></svg></a>}</>;
}

function IntroHero() {
  const { settings } = useContent();
  return <section className="hero"><div className="container hero__grid"><div className="hero__copy"><p className="hero__kicker"><span/> AD VOLEIBOL · MORAVIA, COSTA RICA</p><h1>EL VOLEIBOL<br/>SE VIVE <em>CON<br/>CORAZÓN.</em></h1><p>Respeto, dedicación, responsabilidad y compromiso en cada punto.</p><div className="hero__actions"><Button to="/inscripciones" tone="light">Formá parte</Button><Button to="/categorias" tone="outline">Conocé las categorías</Button></div><div className="hero__scroll"><ArrowDownRight size={19}/> Descubrí el club</div></div><div className={`hero__art ${settings.hero_image ? 'hero__art--photo' : ''}`}>{settings.hero_image && isHttpUrl(settings.hero_image) ? <img className="hero__photo" src={settings.hero_image} alt={settings.hero_image_alt || 'Actividad de Corazón Moraviano'} fetchPriority="high"/> : <img className="hero__emblem" src={LOGO_COLOR} alt="Emblema oficial de Corazón Moraviano" fetchPriority="high"/>}<span className="hero__art-word" aria-hidden>ADVCM</span></div></div><div className="hero__ticker"><div className="container"><span className="hero__ticker-mark">ADVCM</span><span className="hero__ticker-label">VOLEIBOL CON IDENTIDAD MORAVIANA</span><span className="hero__ticker-mark" aria-hidden="true">ADVCM</span><span className="hero__ticker-label" aria-hidden="true">VOLEIBOL CON IDENTIDAD MORAVIANA</span></div></div></section>;
}

function MatchCard({ match, featured = false }: { match: Match; featured?: boolean }) {
  const { categories, venues, externalVenues } = useContent();
  const category = categories.items.find(x => x.id === match.category_id);
  const venue = match.external_venue_id ? externalVenues.items.find(x => x.id === match.external_venue_id) : venues.items.find(x => x.id === match.venue_id);
  const finished = match.status === 'finished';
  return <article className={`match-card ${featured ? 'match-card--featured' : ''}`}><div className="match-card__top"><span>{category?.name || 'Voleibol'}</span><span>{match.competition || (finished ? 'Resultado' : 'Próximo partido')}</span></div><div className="match-card__body"><div className="match-card__team"><img src={LOGO_BLACK} alt=""/><strong>Corazón<br/>Moraviano</strong></div><div className="match-card__center">{finished && match.our_score !== null && match.opponent_score !== null ? <strong className="match-card__score">{match.our_score}<span>:</span>{match.opponent_score}</strong> : <><span className="match-card__vs">VS</span><strong>{formatDate(match.match_date, true)}</strong></>}</div><div className="match-card__team">{match.opponent_logo && isHttpUrl(match.opponent_logo) ? <img src={match.opponent_logo} alt="" loading="lazy"/> : <span className="opponent-mark" aria-hidden>{match.opponent_name.slice(0, 1)}</span>}<strong>{match.opponent_name}</strong></div></div><div className="match-card__bottom"><span><MapPin size={16}/>{venue?.name || 'Sede por confirmar'}</span><span>{activityStatus[match.status]}</span></div>{venue?.address && <p className="match-card__address">{venue.address}</p>}{isHttpUrl(venue?.google_maps_url) && <a href={venue!.google_maps_url!} target="_blank" rel="noopener noreferrer" className="match-card__link">Cómo llegar <ExternalLink size={15}/></a>}{isHttpUrl(match.stream_url) && <a href={match.stream_url!} target="_blank" rel="noopener noreferrer" className="match-card__link">Ver transmisión <ExternalLink size={15}/></a>}</article>;
}

function RegistrationBand({ compact = false }: { compact?: boolean }) {
  const { registrationForms } = useContent();
  const open = registrationForms.items.length > 0;
  return <section className={`join-band ${compact ? 'join-band--compact' : ''}`}><div className="container join-band__inner"><div><p className="eyebrow"><span className="eyebrow-line"/> SUMATE AL CLUB</p><h2>Tu próximo punto<br/><em>empieza acá.</em></h2><p>{open ? 'Conocé el proceso para integrarte a Corazón Moraviano.' : 'Consultá disponibilidad y proceso de ingreso con el equipo.'}</p></div><Button to="/inscripciones" tone="light">{open ? 'Inscribirme' : 'Consultar inscripción'}</Button></div></section>;
}

function categoryGroup(category: Category): 'female' | 'male' | 'other' {
  const label = `${category.division || ''} ${category.name}`.toLocaleLowerCase('es');
  if (label.includes('femenin')) return 'female';
  if (label.includes('masculin')) return 'male';
  return 'other';
}

function categoryTone(category: Category, categories: Category[]): number {
  const group = categoryGroup(category);
  if (group !== 'female' && group !== 'male') return 0;
  const order = categories.filter(item => categoryGroup(item) === group).findIndex(item => item.id === category.id);
  return (Math.max(order, 0) % 4) + 1;
}

function CategoryCard({ category, index, categories }: { category: Category; index: number; categories: Category[] }) {
  const group = categoryGroup(category);
  const tone = categoryTone(category, categories);
  return <Link className={`category-card ${tone ? `category-card--${group} category-card--${group}-${tone}` : ''}`} to={`/categorias/${category.slug}`}><span className="category-card__number">{String(index + 1).padStart(2, '0')}</span>{category.cover_image && isHttpUrl(category.cover_image) ? <img src={category.cover_image} alt={`Categoría ${category.name}`} loading="lazy"/> : <div className="category-card__graphic" aria-hidden><img src={LOGO_WHITE} alt=""/></div>}<div className="category-card__content"><span>{category.division || 'Voleibol'}</span><h3>{category.name}</h3><span className="category-card__arrow"><ArrowRight size={21}/></span></div></Link>;
}

function EventCard({ event }: { event: Event }) {
  const { venues } = useContent(); const venue = venues.items.find(v => v.id === event.venue_id);
  return <Link className="event-card" to={`/eventos/${event.slug}`}><div className="event-card__date"><strong>{new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', day: '2-digit' }).format(new Date(event.start_date))}</strong><span>{new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', month: 'short' }).format(new Date(event.start_date)).toUpperCase()}</span></div><div><p className="event-card__meta">{venue?.name || 'Sede por confirmar'}</p><h3>{event.title}</h3><p>{event.short_description}</p></div><ArrowRight size={24}/></Link>;
}

function NewsCard({ article }: { article: Article }) {
  return <Link className="news-card" to={`/noticias/${article.slug}`}><div className="news-card__image">{article.cover_image && isHttpUrl(article.cover_image) ? <img src={article.cover_image} alt="" loading="lazy"/> : <img src={LOGO_WHITE} alt="" loading="lazy"/>}</div><div className="news-card__content"><p className="news-card__meta">{article.category || 'Noticias'} <span>·</span> {article.published_at ? formatDate(article.published_at) : ''}</p><h3>{article.title}</h3><p>{article.excerpt}</p><span className="text-link">Leer noticia <ArrowRight size={17}/></span></div></Link>;
}

function SocialCard({ post }: { post: SocialPost }) {
  const covers = socialCoverSources(post);
  const [failed, setFailed] = useState<string[]>([]);
  const cover = covers.find(url => !failed.includes(url));
  const href = getSocialPostUrl(post.platform, post.post_url);
  if (!href) return null;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="social-card" aria-label={`${post.caption || 'Publicación del club'} · Abrir en ${post.platform}`}>
    <div className="social-card__media">{cover ? <img src={cover} alt={post.caption || 'Publicación del club'} loading="lazy" decoding="async" onError={() => setFailed(urls => [...urls, cover])}/> : <div className="social-card__blank"><Instagram size={42}/><span>Ver en {post.platform}</span></div>}<span className="social-card__format">{socialFormatLabel(post.media_type)}</span></div>
    <div className="social-card__copy"><div className="social-card__meta"><span>{post.platform}</span>{post.published_at && <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>}</div><p>{post.caption || 'Una nueva historia del club.'}</p><span className="social-card__original">Ver publicación original <ExternalLink size={15}/></span></div>
  </a>;
}

function SocialFeed() {
  const { social, settings } = useContent();
  return <section className="section social-section"><div className="container"><Heading eyebrow="EN COMUNIDAD" title="Seguinos de cerca." action={isHttpUrl(settings.instagram_url) && <a className="text-link" href={settings.instagram_url!} target="_blank" rel="noopener noreferrer">Instagram <ExternalLink size={17}/></a>}/>
    {social.loading ? <div className="loading-block" role="status" aria-label="Cargando publicaciones"><span/><span/><span/></div> : social.items.length ? <><p className="social-feed__intro">Una selección de nuestras publicaciones. Descubrí cada historia en su red original.</p><div className="social-grid">{social.items.slice(0, 8).map(post => <SocialCard key={post.id} post={post}/>)}</div></> : <div className="social-empty"><Instagram size={32}/><p>{social.error ? 'Las publicaciones no están disponibles ahora. Podés seguir las novedades en nuestro perfil.' : 'La actividad más reciente está en nuestro Instagram oficial.'}</p>{isHttpUrl(settings.instagram_url) && <a href={settings.instagram_url!} target="_blank" rel="noopener noreferrer" className="text-link">Ir al perfil <ExternalLink size={17}/></a>}</div>}
  </div></section>;
}

function alternateCategories(items: Category[]): Category[] {
  const female: Category[] = [], male: Category[] = [], other: Category[] = [];
  for (const category of items) {
    const group = categoryGroup(category);
    if (group === 'female') female.push(category);
    else if (group === 'male') male.push(category);
    else other.push(category);
  }
  const alternating: Category[] = [];
  while (female.length || male.length) {
    if (female.length) alternating.push(female.shift()!);
    if (male.length) alternating.push(male.shift()!);
  }
  return [...alternating, ...other];
}

function HomeCategories() {
  const { categories } = useContent();
  const items = useMemo(() => alternateCategories(categories.items), [categories.items]);
  const viewport = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(2);
  const [step, setStep] = useState(0);
  const [moving, setMoving] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [pointerHeld, setPointerHeld] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const gesture = useRef<{ pointerId: number; startX: number; startY: number; lastX: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  const count = items.length;
  const cloneCount = count > 1 ? 3 : 0;
  const active = count ? ((position - cloneCount) % count + count) % count : 0;
  const slides = count > 1
    ? [
        ...Array.from({ length: cloneCount }, (_, index) => items[(count - cloneCount + index % count + count) % count]),
        ...items,
        ...Array.from({ length: cloneCount }, (_, index) => items[index % count]),
      ]
    : items;

  useLayoutEffect(() => {
    if (!viewport.current || count < 2) return;
    const node = viewport.current;
    const measure = () => {
      const visible = window.matchMedia('(max-width: 700px)').matches ? 1 : 2;
      setStep((node.clientWidth + 16) / visible);
      setMoving(false);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [count]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    update(); preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => { setPosition(cloneCount); setMoving(false); }, [items, cloneCount]);

  const move = useCallback((direction: number) => {
    if (count < 2 || !step || moving) return;
    if (reducedMotion) {
      setPosition(current => {
        const next = current + direction;
        return next < cloneCount ? next + count : next >= count + cloneCount ? next - count : next;
      });
      return;
    }
    setMoving(true);
    setPosition(current => current + direction);
  }, [count, cloneCount, step, moving, reducedMotion]);
  useEffect(() => {
    if (pointerHeld || reducedMotion || count < 2 || !step || moving) return;
    const timer = window.setInterval(() => { if (!document.hidden) move(1); }, 1250);
    return () => window.clearInterval(timer);
  }, [pointerHeld, reducedMotion, count, step, moving, move]);
  const finish = () => {
    setMoving(false);
    setPosition(current => current < cloneCount ? current + count : current >= count + cloneCount ? current - count : current);
  };

  const beginGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (moving || count < 2 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, dragging: false };
    setPointerHeld(true);
  };
  const updateGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.lastX = event.clientX;
    const distance = event.clientX - current.startX;
    if (!current.dragging) {
      if (Math.abs(distance) < 8) return;
      if (Math.abs(event.clientY - current.startY) > Math.abs(distance)) { gesture.current = null; setPointerHeld(false); return; }
      current.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const limit = step * .8;
    setDragOffset(Math.sign(distance) * (Math.abs(distance) > limit ? limit + (Math.abs(distance) - limit) * .2 : Math.abs(distance)));
  };
  const endGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) { setPointerHeld(false); return; }
    gesture.current = null;
    setPointerHeld(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!current.dragging) return;
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 120);
    const distance = current.lastX - current.startX;
    setDragOffset(0);
    if (cancelled || Math.abs(distance) < Math.min(60, step * .15)) {
      if (Math.abs(distance) > 2) setMoving(true);
      return;
    }
    move(distance < 0 ? 1 : -1);
  };

  return <section className="section categories-section">
    <div className="container">
      <Heading eyebrow="NUESTRAS CATEGORÍAS" title="Un lugar en la cancha para vos." action={<Link className="text-link" to="/categorias">Ver todas <ArrowRight size={17}/></Link>}/>
      <CollectionState loading={categories.loading} error={categories.error} emptyText="Pronto publicaremos las categorías disponibles.">
        {count ? <div className={`category-carousel ${count === 1 ? 'category-carousel--single' : ''}`} role="region" aria-roledescription="carrusel" aria-label="Categorías del club">
          <div className="category-carousel__toolbar"><span>Deslizá para explorar</span><span className="category-carousel__count">{String(active + 1).padStart(2, '0')} <span>/</span> {String(count).padStart(2, '0')}</span></div>
          <div className={`category-carousel__viewport ${dragOffset ? 'category-carousel__viewport--dragging' : ''}`}
            ref={viewport} role="group" tabIndex={count > 1 ? 0 : undefined}
            aria-label="Deslizá o usá las flechas del teclado para recorrer las categorías"
            onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); } }}
            onPointerDown={beginGesture} onPointerMove={updateGesture}
            onPointerUp={event => endGesture(event)} onPointerCancel={event => endGesture(event, true)}
            onDragStart={event => event.preventDefault()}
            onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
            <div className={`category-carousel__track ${moving && !reducedMotion ? 'category-carousel__track--moving' : ''}`}
              style={{ transform: `translate3d(${-position * step + dragOffset}px, 0, 0)` }}
              onTransitionEnd={event => { if (event.target === event.currentTarget && event.propertyName === 'transform') finish(); }}>
              {slides.map((category, index) => {
                const clone = count > 1 && (index < cloneCount || index >= count + cloneCount);
                return <div className="category-carousel__slide" key={`${category.id}-${index}`} aria-hidden={clone} inert={clone}>
                  <CategoryCard category={category} index={items.findIndex(item => item.id === category.id)} categories={categories.items}/>
                </div>;
              })}
            </div>
          </div>
        </div> : null}
      </CollectionState>
    </div>
  </section>;
}
export function Home() {
  const { matches, events, news, sponsors, settings } = useContent();
  const now = Date.now();
  const next = matches.items.filter(m => m.status === 'scheduled' && new Date(m.match_date).getTime() >= now).sort((a,b) => +new Date(a.match_date) - +new Date(b.match_date))[0];
  const results = matches.items.filter(m => m.status === 'finished').sort((a,b) => +new Date(b.match_date) - +new Date(a.match_date)).slice(0, 3);
  const upcoming = events.items.filter(e => new Date(e.start_date).getTime() >= now).sort((a,b) => +new Date(a.start_date) - +new Date(b.start_date)).slice(0, 3);
  return <><Meta title="Inicio" description="Corazón Moraviano: voleibol, formación y comunidad en Moravia, Costa Rica. Consultá categorías, partidos e inscripciones."/><IntroHero/>
    <section className="section next-section"><div className="container next-grid"><div className="next-intro"><p className="eyebrow"><span className="eyebrow-line"/> EN LA CANCHA</p><h2>El próximo<br/>desafío.</h2><p>Viví cada partido con Corazón Moraviano.</p><Link className="text-link" to="/partidos">Ver calendario <ArrowRight size={17}/></Link></div><CollectionState loading={matches.loading} error={matches.error} emptyText="Pronto anunciaremos nuestros próximos partidos.">{next ? <MatchCard match={next} featured/> : null}</CollectionState></div></section>
    <RegistrationBand/><HomeCategories/>
    <section className="section events-section"><div className="container"><Heading eyebrow="AGENDA" title="Lo que viene." action={<Link className="text-link" to="/eventos">Todos los eventos <ArrowRight size={17}/></Link>}/><CollectionState loading={events.loading} error={events.error} emptyText="Nuevos eventos próximamente.">{upcoming.length ? <div className="event-list">{upcoming.map(e => <EventCard key={e.id} event={e}/>)}</div> : null}</CollectionState></div></section>
    <section className="section results-section"><div className="container"><Heading eyebrow="ÚLTIMOS MARCADORES" title="Resultados recientes." light action={<Link className="text-link text-link--light" to="/partidos">Ver todos <ArrowRight size={17}/></Link>}/><CollectionState loading={matches.loading} error={matches.error} emptyText="Los resultados aparecerán cuando finalice un partido.">{results.length ? <div className="result-grid">{results.map(m => <MatchCard key={m.id} match={m}/>)}</div> : null}</CollectionState></div></section>
    <section className="section about-section"><div className="container about-grid"><div className="about-emblem"><span>ADVCM · MORAVIA</span><img src={LOGO_COLOR} alt="Logo de AD Voleibol Corazón Moraviano" loading="lazy"/></div><div><p className="eyebrow"><span className="eyebrow-line"/> QUIÉNES SOMOS</p><h2>Una pasión que nos une.</h2><p>{settings.about_text || 'El voleibol es nuestra pasión. La vivimos con respeto, dedicación, responsabilidad y compromiso.'}</p><Button to="/nosotros" tone="primary">Conocé el club</Button></div></div></section>
    <section className="section news-section"><div className="container"><Heading eyebrow="ACTUALIDAD" title="Noticias del club." action={<Link className="text-link" to="/noticias">Todas las noticias <ArrowRight size={17}/></Link>}/><CollectionState loading={news.loading} error={news.error} emptyText="Muy pronto tendremos nuevas noticias.">{news.items.length ? <div className="news-grid">{news.items.slice(0, 3).map(n => <NewsCard key={n.id} article={n}/>)}</div> : null}</CollectionState></div></section>
    <SocialFeed/>
    {sponsors.items.length > 0 && <section className="section sponsor-section"><div className="container"><Heading eyebrow="ALIADOS" title="Nos acompañan."/><div className="sponsor-list">{sponsors.items.map(s => <div key={s.id}>{s.website_url && isHttpUrl(s.website_url) ? <a href={s.website_url} target="_blank" rel="noopener noreferrer">{s.logo && <img src={s.logo} alt="" loading="lazy"/>}{s.name}</a> : <span>{s.logo && <img src={s.logo} alt="" loading="lazy"/>}{s.name}</span>}</div>)}</div></div></section>}
    <section className="contact-strip"><div className="container contact-strip__inner"><div><span>¿TENÉS ALGUNA CONSULTA?</span><h2>Estamos para escucharte.</h2></div><Button to="/contacto" tone="light">Contactanos</Button></div></section>
  </>;
}

function PageHeader({ eyebrow, title, summary, tone, toneIndex }: { eyebrow: string; title: string; summary?: string; tone?: 'female' | 'male' | 'other'; toneIndex?: number }) { return <div className={`page-hero ${tone === 'female' ? `page-hero--female page-hero--female-${toneIndex || 1}` : tone === 'male' ? `page-hero--male page-hero--male-${toneIndex || 1}` : ''}`}><div className="container"><p className="eyebrow"><span className="eyebrow-line"/>{eyebrow}</p><h1>{title}</h1>{summary && <p>{summary}</p>}</div><span aria-hidden className="page-hero__word">ADVCM</span></div>; }

export function About() {
  const { settings } = useContent();
  return <><Meta title="Nosotros" description="Conocé AD Voleibol Corazón Moraviano: una comunidad deportiva de Moravia, Costa Rica."/><PageHeader eyebrow="NUESTRO CLUB" title="Voleibol con identidad moraviana."/><section className="section"><div className="container about-page-grid"><div className="about-page-logo"><img src={LOGO_WHITE} alt="Logo de Corazón Moraviano"/></div><div className="rich-copy"><p className="eyebrow"><span className="eyebrow-line"/> AD VOLEIBOL CORAZÓN MORAVIANO</p><h2>Vivimos cada punto con pasión.</h2><p>{settings.about_text || 'Voleibol es nuestra pasión. La vivimos con respeto, dedicación, responsabilidad y compromiso.'}</p><p>Desde Moravia, Costa Rica, abrimos espacios para vivir este deporte en equipo. Conocé nuestras categorías y escribinos para saber cómo participar.</p><Button to="/categorias">Explorar categorías</Button></div></div></section><section className="section values-section"><div className="container"><Heading eyebrow="ASÍ NOS MOVEMOS" title="Dentro y fuera de la cancha."/><div className="values-grid">{['Respeto', 'Dedicación', 'Responsabilidad', 'Compromiso'].map((v,i) => <div key={v}><span>{String(i+1).padStart(2,'0')}</span><h3>{v}</h3></div>)}</div></div></section>{(settings.mission || settings.vision) && <section className="section"><div className="container values-grid">{settings.mission && <div><h2>Misión</h2><p>{settings.mission}</p></div>}{settings.vision && <div><h2>Visión</h2><p>{settings.vision}</p></div>}</div></section>}<RegistrationBand compact/></>;
}

export function Staff() {
  const { staff } = useContent();
  return <><Meta title="Cuerpo técnico" description="Conocé a las personas que entrenan y acompañan a Corazón Moraviano, sus funciones y trayectoria."/><PageHeader eyebrow="QUIÉNES NOS FORMAN" title="Nuestro cuerpo técnico." summary="Las personas que acompañan el desarrollo de nuestros equipos."/><section className="section"><div className="container"><CollectionState loading={staff.loading} error={staff.error} emptyText="Pronto presentaremos a nuestro cuerpo técnico.">{staff.items.length ? <div className="staff-grid">{staff.items.map(person => <article className="staff-card" key={person.id}><div className="staff-card__portrait">{person.photo_url && isHttpUrl(person.photo_url) ? <img src={person.photo_url} alt={`Retrato de ${person.name}`} loading="lazy"/> : <span aria-hidden>{person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>}</div><div className="staff-card__content"><p className="eyebrow"><span className="eyebrow-line"/>{person.role}</p><h2>{person.name}</h2>{person.bio && <p className="staff-card__bio">{person.bio}</p>}{person.experience && <div className="staff-card__detail"><h3>Experiencia</h3><p>{person.experience}</p></div>}{person.qualifications && <div className="staff-card__detail"><h3>Títulos y certificaciones</h3><p>{person.qualifications}</p></div>}</div></article>)}</div> : null}</CollectionState></div></section></>;
}

export function Categories() { const { categories } = useContent(); return <><Meta title="Categorías" description="Explorá las categorías de voleibol de Corazón Moraviano y consultá entrenamientos e inscripción."/><PageHeader eyebrow="ENCONTRÁ TU EQUIPO" title="Nuestras categorías." summary="Conocé las ramas del club y consultá por espacios disponibles."/><section className="section"><div className="container"><CollectionState loading={categories.loading} error={categories.error} emptyText="Pronto publicaremos las categorías disponibles.">{categories.items.length ? <div className="category-grid category-grid--all">{categories.items.map((c,i) => <CategoryCard key={c.id} category={c} index={i} categories={categories.items}/>)}</div> : null}</CollectionState></div></section><RegistrationBand compact/></>; }

export function CategoryDetail() {
  const { slug } = useParams(); const { categories, schedules, matches, venues, registrationForms } = useContent();
  const category = categories.items.find(c => c.slug === slug);
  if (categories.loading) return <div className="container section"><div className="loading-block"><span/><span/><span/></div></div>;
  if (!category) return <NotFound/>;
  const relevant = schedules.items.filter(s => s.category_id === category.id);
  const next = matches.items.filter(m => m.category_id === category.id && m.status === 'scheduled' && +new Date(m.match_date) >= Date.now()).sort((a,b) => +new Date(a.match_date)-+new Date(b.match_date))[0];
  const days = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  return <><Meta title={category.name} description={`Categoría ${category.name} de Corazón Moraviano. Consultá entrenamientos y cómo sumarte.`}/><PageHeader eyebrow="NUESTRAS CATEGORÍAS" title={category.name} tone={categoryGroup(category)} toneIndex={categoryTone(category, categories.items)} summary={category.short_description || 'Voleibol en Corazón Moraviano.'}/><section className="section"><div className="container detail-grid"><div className="detail-main">{category.cover_image && isHttpUrl(category.cover_image) && <img className="detail-cover" src={category.cover_image} alt={`Equipo ${category.name}`}/>}<h2>Sobre la categoría</h2><p>{category.description || 'Para conocer los requisitos y la disponibilidad de esta categoría, comunicate con el club.'}</p>{next && <><h2>Próximo partido</h2><MatchCard match={next}/></>}</div><aside className="detail-aside"><div className="info-panel"><h2>Ficha de categoría</h2>{category.division && <div><span>Rama</span><strong>{category.division}</strong></div>}{category.age_range && <div><span>Edades</span><strong>{category.age_range}</strong></div>}{category.coach && <div><span>Entrenador/a</span><strong>{category.coach}</strong></div>}<div><span>Entrenamientos</span>{relevant.length ? relevant.map(s => <strong key={s.id}>{days[s.weekday]} · {displayTime(s.start_time)}–{displayTime(s.end_time)}{venues.items.find(v => v.id === s.venue_id)?.name ? ` · ${venues.items.find(v => v.id === s.venue_id)?.name}` : ''}</strong>) : <strong>Horario por confirmar</strong>}</div><div className="info-panel__actions"><Button to="/inscripciones" tone="primary">{registrationForms.items.some(form => !form.category_id || form.category_id === category.id) ? 'Inscribirme' : 'Consultar ingreso'}</Button><Button to={`/fechas?categoria=${category.id}`} tone="plain">Ver fechas</Button><Button to="/contacto" tone="plain">Hacer una consulta</Button></div></div></aside></div></section></>;
}

function PublicActivityCard({ activity, categoryName }: { activity: PublicActivity; categoryName?: string }) {
  return <article className={`agenda-card agenda-card--${activity.activity_type}`}>
    <div className="agenda-card__heading"><span>{activityType[activity.activity_type]}</span><span className={`agenda-status agenda-status--${activity.status}`}>{activityStatus[activity.status] || 'Por confirmar'}</span></div>
    <h3>{activity.title}</h3>{(categoryName || activity.category_id || activity.activity_type === 'training') && <p className="agenda-card__category">{categoryName || 'Categoría por confirmar'}</p>}
    <p className="agenda-card__time"><Clock3 size={17} aria-hidden/>{displayTime(activity.start_time)}{activity.end_time ? ` – ${displayTime(activity.end_time)}` : ''}</p>
    <div className="agenda-card__venue"><MapPin size={17} aria-hidden/><div><strong>{activity.venue_name || 'Sede por confirmar'}</strong>{activity.court && <span>{activity.court}</span>}{activity.venue_address && <span>{activity.venue_address}</span>}</div></div>
    {activity.uniform && <p className="agenda-card__uniform"><Shirt size={17} aria-hidden/><span><strong>Uniforme:</strong> {activity.uniform}</span></p>}
    <div className="agenda-card__links">{isHttpUrl(activity.google_maps_url) && <a className="text-link" href={activity.google_maps_url!} target="_blank" rel="noopener noreferrer">Cómo llegar <ExternalLink size={15}/></a>}{activity.activity_type === 'match' && <Link className="text-link" to="/partidos">Ver partidos <ArrowRight size={15}/></Link>}</div>
  </article>;
}

export function Fechas() {
  const { categories, schedules, venues } = useContent();
  const location = useLocation();
  const today = costaRicaDay();
  const [category, setCategory] = useState(() => new URLSearchParams(location.search).get('categoria') || '');
  const [type, setType] = useState('');
  const [venue, setVenue] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 30));
  const validRange = to >= from && to <= addDays(from, 93);
  const calendar = usePublicCalendar(validRange ? from : today, validRange ? to : today);
  const categoryOptions = useMemo(() => agendaCategories(categories.items, calendar.categories), [categories.items, calendar.categories]);
  const activities = useMemo(() => validRange ? publicAgenda(calendar.items, schedules.items, venues.items, from, to) : [], [calendar.items, schedules.items, venues.items, from, to, validRange]);
  const venueOptions = [...new Set(activities.map(activity => activity.venue_name).filter((name): name is string => !!name))].sort((a,b) => a.localeCompare(b, 'es'));
  const filtered = activities.filter(activity => (!category || activity.category_id === category) && (!type || activity.activity_type === type) && (!venue || activity.venue_name === venue));
  const days = [...new Set(filtered.map(activity => activity.activity_date))];
  return <><Meta title="Fechas" description="Fechas de entrenamientos, partidos y actividades públicas de Corazón Moraviano. Horarios de Costa Rica y cómo llegar."/><PageHeader eyebrow="AGENDA MORAVIANA" title="Fechas." summary="Entrenamientos, partidos y actividades para acompañar al club."/>
    <section className="section"><div className="container">
      <div className="agenda-toolbar"><div><h2>Nos vemos en la cancha.</h2><p>Todas las horas corresponden a Costa Rica.</p></div><div className="filter-tabs" role="group" aria-label="Período de la agenda"><button type="button" onClick={() => { setFrom(today); setTo(addDays(today, 7)); }}>Próximos 7 días</button><button type="button" onClick={() => { setFrom(today); setTo(addDays(today, 30)); }}>Próximos 30 días</button></div></div>
      <div className="agenda-filters">
        <label>Categoría<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas</option>{categoryOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{category && <small className="filter-selection" aria-hidden="true">{categoryOptions.find(item => item.id === category)?.name}</small>}</label>
        <label>Actividad<select value={type} onChange={e => setType(e.target.value)}><option value="">Todas</option>{Object.entries(activityType).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Sede<select value={venue} onChange={e => setVenue(e.target.value)}><option value="">Todas</option>{venueOptions.map(name => <option key={name} value={name}>{name}</option>)}</select>{venue && <small className="filter-selection" aria-hidden="true">{venue}</small>}</label>
        <label>Desde<input type="date" value={from} onChange={e => setFrom(e.target.value || today)}/></label><label>Hasta<input type="date" value={to} onChange={e => setTo(e.target.value || addDays(from, 30))}/></label>
      </div>
      {!validRange ? <p className="agenda-notice" role="alert">Elegí una fecha final posterior o igual a la inicial, dentro de los próximos 3 meses.</p> : calendar.loading || schedules.loading ? <div className="loading-block" role="status" aria-label="Cargando fechas"><span/><span/><span/></div> : <>
        {(calendar.error || schedules.error) && <div className="agenda-notice" role="alert"><p>No pudimos cargar toda la agenda. Los horarios que ves pueden estar incompletos.</p><button type="button" className="text-link" onClick={calendar.retry}>Volver a cargar fechas <ArrowRight size={15}/></button></div>}
        {calendar.hasMore && <p className="agenda-notice">Mostramos las primeras 150 actividades. Elegí un período más corto para ver todas las fechas.</p>}
        <p className="agenda-count" role="status">{filtered.length} {filtered.length === 1 ? 'actividad' : 'actividades'} · {displayDay(from)} – {displayDay(to)}</p>
        {days.length ? <div className="agenda-days">{days.map(day => <section className="agenda-day" key={day}><h2><CalendarDays size={21} aria-hidden/><time dateTime={day}>{displayDay(day, true)}</time></h2><div className="agenda-day__cards">{filtered.filter(activity => activity.activity_date === day).map(activity => <PublicActivityCard key={`${activity.source}-${activity.id}`} activity={activity} categoryName={categoryOptions.find(item => item.id === activity.category_id)?.name}/>)}</div></section>)}</div> : <Empty>No hay actividades públicas para estos filtros. Probá con otras fechas o categorías.</Empty>}
      </>}
    </div></section>
  </>;
}

export function Matches() {
  const { matches, categories } = useContent(); const [filter, setFilter] = useState('todos'); const [category, setCategory] = useState(''); const [competition, setCompetition] = useState('');
  const competitions = [...new Set(matches.items.map(m => m.competition).filter((name): name is string => Boolean(name)))].sort((a,b) => a.localeCompare(b, 'es'));
  const current = matches.items.filter(m => (!category || m.category_id === category) && (!competition || m.competition === competition) && (filter === 'todos' || (filter === 'proximos' ? m.status !== 'finished' : m.status === 'finished'))).sort((a,b) => filter === 'resultados' ? +new Date(b.match_date)-+new Date(a.match_date) : +new Date(a.match_date)-+new Date(b.match_date));
  const upcoming = current.filter(m => m.status !== 'finished'); const finished = current.filter(m => m.status === 'finished');
  return <><Meta title="Partidos y resultados" description="Consultá el calendario de partidos y resultados de Corazón Moraviano."/><PageHeader eyebrow="EN LA CANCHA" title="Partidos y resultados." summary="Calendario y marcadores de nuestras categorías."/><section className="section"><div className="container"><div className="filters"><div className="filter-tabs" role="group" aria-label="Filtrar partidos">{[['todos','Todos'],['proximos','Próximos'],['resultados','Resultados']].map(([v,l]) => <button type="button" key={v} className={filter===v ? 'active' : ''} onClick={() => setFilter(v)} aria-pressed={filter===v}>{l}</button>)}</div><div className="filter-selects"><label className="select-label">Categoría <select value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas</option>{categories.items.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><ChevronDown size={16}/>{category && <small className="filter-selection" aria-hidden="true">{categories.items.find(item => item.id === category)?.name}</small>}</label>{competitions.length > 0 && <label className="select-label">Torneo <select value={competition} onChange={e => setCompetition(e.target.value)}><option value="">Todos</option>{competitions.map(name => <option key={name} value={name}>{name}</option>)}</select><ChevronDown size={16}/>{competition && <small className="filter-selection" aria-hidden="true">{competition}</small>}</label>}</div></div><CollectionState loading={matches.loading} error={matches.error} emptyText="Pronto anunciaremos nuestros partidos.">{matches.items.length ? <div className="match-sections">{filter !== 'resultados' && <div><h2>Próximos partidos</h2>{upcoming.length ? <div className="match-list">{upcoming.map(m => <MatchCard key={m.id} match={m}/>)}</div> : <Empty>Pronto anunciaremos nuestros próximos partidos.</Empty>}</div>}{filter !== 'proximos' && <div><h2>Resultados</h2>{finished.length ? <div className="match-list">{finished.map(m => <MatchCard key={m.id} match={m}/>)}</div> : <Empty>Los resultados aparecerán cuando finalice un partido.</Empty>}</div>}</div> : null}</CollectionState></div></section></>;
}

export function Events() { const { events } = useContent(); const ordered = useMemo(() => [...events.items].sort((a,b) => (new Date(a.start_date).getTime() < Date.now() ? 1 : 0) - (new Date(b.start_date).getTime() < Date.now() ? 1 : 0) || +new Date(a.start_date)-+new Date(b.start_date)), [events.items]); return <><Meta title="Eventos" description="Encuentros, actividades y eventos de Corazón Moraviano."/><PageHeader eyebrow="AGENDA MORAVIANA" title="Eventos." summary="Actividades que nos reúnen dentro y fuera de la cancha."/><section className="section"><div className="container"><CollectionState loading={events.loading} error={events.error} emptyText="Nuevos eventos próximamente.">{ordered.length ? <div className="event-list">{ordered.map(e => <EventCard key={e.id} event={e}/>)}</div> : null}</CollectionState></div></section></>; }

export function EventDetail() { const { slug } = useParams(); const { events, venues } = useContent(); if (events.loading) return <div className="page-loading">Cargando evento…</div>; const event = events.items.find(e => e.slug === slug); if (!event) return <NotFound/>; const venue = venues.items.find(v => v.id === event.venue_id); return <><Meta title={event.title} description={event.short_description || `Evento de Corazón Moraviano: ${event.title}`}/><PageHeader eyebrow="EVENTO DEL CLUB" title={event.title} summary={event.short_description || undefined}/><section className="section"><div className="container detail-grid"><article className="detail-main">{event.cover_image && isHttpUrl(event.cover_image) && <img className="detail-cover" src={event.cover_image} alt=""/>}<div className="rich-copy"><h2>Sobre el evento</h2><p className="prose-text">{event.description || 'Más información próximamente. Escribinos si tenés alguna consulta.'}</p></div></article><aside className="detail-aside"><div className="info-panel"><h2>Información</h2><div><span>Fecha</span><strong>{formatDate(event.start_date, true)}</strong></div>{event.end_date && <div><span>Hasta</span><strong>{formatDate(event.end_date, true)}</strong></div>}{venue && <div><span>Sede</span><strong>{venue.name}</strong>{venue.address && <small>{venue.address}</small>}</div>}<div className="info-panel__actions">{event.registration_url && isHttpUrl(event.registration_url) && <Button to={event.registration_url} external>Inscribirme</Button>}{venue?.google_maps_url && isHttpUrl(venue.google_maps_url) && <Button to={venue.google_maps_url} external tone="plain">Cómo llegar</Button>}{event.external_url && isHttpUrl(event.external_url) && <Button to={event.external_url} external tone="plain">Más información</Button>}</div></div></aside></div></section></>; }

export function News() { const { news } = useContent(); return <><Meta title="Noticias" description="Novedades y anuncios de Corazón Moraviano."/><PageHeader eyebrow="ACTUALIDAD" title="Noticias del club." summary="Historias y anuncios de nuestra comunidad."/><section className="section"><div className="container"><CollectionState loading={news.loading} error={news.error} emptyText="Muy pronto tendremos nuevas noticias.">{news.items.length ? <div className="news-grid">{news.items.map(n => <NewsCard key={n.id} article={n}/>)}</div> : null}</CollectionState></div></section></>; }

export function ArticleDetail() { const { slug } = useParams(); const { news } = useContent(); if (news.loading) return <div className="page-loading">Cargando noticia…</div>; const article = news.items.find(n => n.slug === slug); if (!article) return <NotFound/>; return <><Meta title={article.title} description={article.excerpt || article.title}/><PageHeader eyebrow={article.category || 'NOTICIAS'} title={article.title} summary={article.published_at ? formatDate(article.published_at) : undefined}/><section className="section"><article className="container article-body">{article.cover_image && isHttpUrl(article.cover_image) && <img className="article-cover" src={article.cover_image} alt=""/>}{article.excerpt && <p className="article-lead">{article.excerpt}</p>}<div className="prose-text">{article.content}</div><Link to="/noticias" className="text-link"><ArrowLeft size={17}/> Volver a noticias</Link></article></section></>; }

export function Registration() {
  const { settings, categories, registrationForms } = useContent();
  const forms = registrationForms.items.filter(form => form.form_url.startsWith('https://') && (!form.opens_at || new Date(form.opens_at).getTime() <= Date.now()) && (!form.closes_at || new Date(form.closes_at).getTime() > Date.now()));
  return <>
    <Meta title="Inscripciones" description="Encontrá formularios vigentes para sumarte a Corazón Moraviano."/>
    <PageHeader eyebrow="FORMÁ PARTE" title="Sumate a Corazón Moraviano." summary="Conocé nuestras categorías y encontrá tu lugar en la cancha."/>
    <section className="section"><div className="container registration-grid">
      <div><Heading eyebrow="CÓMO EMPEZAR" title="Tu camino al equipo."/><div className="steps">{[['01','Explorá las categorías','Revisá las ramas disponibles y elegí la que querés conocer.'],['02','Elegí tu formulario','Seleccioná el formulario vigente que corresponda a tu categoría.'],['03','Completá tu inscripción','Enviá tus datos y el equipo te indicará los próximos pasos.']].map(([num,title,desc]) => <div key={num}><span>{num}</span><div><h3>{title}</h3><p>{desc}</p></div></div>)}</div></div>
      <aside className="registration-panel"><img src={LOGO_WHITE} alt=""/><h2>{forms.length ? 'Formularios abiertos' : 'Consultá por un cupo'}</h2>
        {registrationForms.loading ? <p role="status">Cargando inscripciones…</p> : registrationForms.error ? <p role="alert">No se pudieron cargar los formularios. Escribinos para consultar.</p> : forms.length ? <div className="registration-form-list">{forms.map(form => <article className="registration-form" key={form.id}><h3>{form.title}</h3>{form.category_id && <span>{categories.items.find(category => category.id === form.category_id)?.name || 'Categoría del club'}</span>}{form.description && <p>{form.description}</p>}{form.closes_at && <small>Disponible hasta el {formatDate(form.closes_at, true)}</small>}<Button to={form.form_url} external tone="light">Abrir formulario</Button></article>)}</div> : <p>No hay formularios abiertos en este momento. Escribinos para conocer las próximas oportunidades.</p>}
        {settings.whatsapp_url && isHttpUrl(settings.whatsapp_url) && <Button to={settings.whatsapp_url} external tone={forms.length ? 'outline' : 'light'}>Consultar por WhatsApp</Button>}<small>El equipo confirmará requisitos, cupos y horarios actualizados.</small>
      </aside>
    </div></section>
  </>;
}

export function Contact() { const { settings } = useContent(); const phone = settings.phone?.replace(/[^+\d]/g, '') || '+50688975052'; return <><Meta title="Contacto" description="Contactá a Corazón Moraviano por teléfono o WhatsApp. Estamos en Moravia, Costa Rica."/><PageHeader eyebrow="HABLEMOS" title="Estamos para escucharte." summary="Escribinos para consultar sobre categorías, entrenamientos e inscripciones."/><section className="section"><div className="container contact-grid"><div className="contact-intro"><h2>El próximo paso empieza con una conversación.</h2><p>Contanos qué necesitás. Te ayudamos a encontrar información sobre el club y sus actividades.</p><div className="contact-logo"><img src={LOGO_BLACK} alt="Emblema de Corazón Moraviano"/></div></div><div className="contact-options"><a href={`tel:${phone}`}><Phone size={29}/><div><span>LLAMANOS</span><strong>{settings.phone || '+506 8897-5052'}</strong><small>Atención telefónica</small></div><ArrowRight/></a>{settings.whatsapp_url && isHttpUrl(settings.whatsapp_url) && <a href={settings.whatsapp_url} target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="29" height="29" fill="currentColor" aria-hidden><path d="M12 .1A11.9 11.9 0 0 0 1.7 18L0 24l6.2-1.6a11.9 11.9 0 1 0 5.8-22.3Zm0 21.7a9.9 9.9 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.7-.2-.4A9.9 9.9 0 1 1 12 21.8Zm5.4-7.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.8 1-1 1.2-.3.2-.6.1a8 8 0 0 1-2.4-1.5c-.9-.8-1.5-1.8-1.7-2.1-.1-.3 0-.4.2-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2.1-.4 0-.5l-.9-2.2c-.3-.6-.5-.5-.7-.5h-.5c-.2 0-.5.1-.8.4s-1 1-1 2.5 1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.3Z"/></svg><div><span>ESCRIBINOS</span><strong>WhatsApp</strong><small>Consultas sobre el club</small></div><ArrowRight/></a>}<Link to="/inscripciones"><CalendarDays size={29}/><div><span>FORMÁ PARTE</span><strong>Inscripciones</strong><small>Conocé el proceso</small></div><ArrowRight/></Link><div className="contact-location"><MapPin size={26}/><div><span>ESTAMOS EN</span><strong>Moravia, San José</strong><small>Costa Rica · sede exacta según actividad</small></div></div></div></div></section></>; }

export function NotFound() { return <><Meta title="Página no encontrada" description="La página solicitada no está disponible."/><section className="not-found container"><span>404</span><h1>Esta jugada no estaba en el plan.</h1><p>No encontramos la página que buscás.</p><Button to="/">Volver al inicio</Button></section></>; }
