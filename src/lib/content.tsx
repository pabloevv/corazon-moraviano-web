import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { visibleSocialPosts } from './social';

export type Category = { id: string; name: string; slug: string; short_description: string | null; description: string | null; age_range: string | null; division: string | null; coach: string | null; cover_image: string | null; display_order: number; is_active: boolean };
export type CalendarCategory = Pick<Category, 'id' | 'name'>;
export type Venue = { id: string; name: string; address: string | null; google_maps_url: string | null; notes: string | null; is_active: boolean };
export type ExternalVenue = { id: string; name: string; address: string | null; province: string | null; canton: string | null; google_maps_url: string | null };
export type Schedule = { id: string; category_id: string; venue_id: string | null; weekday: number; start_time: string; end_time: string; notes: string | null; is_active: boolean };
export type Match = { id: string; category_id: string | null; venue_id: string | null; external_venue_id?: string | null; opponent_name: string; opponent_logo: string | null; competition: string | null; match_date: string; home_or_away: 'home'|'away'|'neutral'; our_score: number | null; opponent_score: number | null; status: 'scheduled'|'live'|'finished'|'postponed'|'cancelled'; stream_url: string | null; external_url: string | null; is_published: boolean };
export type Event = { id: string; title: string; slug: string; short_description: string | null; description: string | null; cover_image: string | null; start_date: string; end_date: string | null; venue_id: string | null; registration_url: string | null; external_url: string | null; is_featured: boolean; is_published: boolean };
export type Article = { id: string; title: string; slug: string; excerpt: string | null; content: string; cover_image: string | null; category: string | null; published_at: string | null; is_featured: boolean; is_published: boolean };
export type SocialPost = { id: string; platform: string; post_url: string; media_url: string | null; thumbnail_url: string | null; caption: string | null; media_type: string; published_at: string | null; display_order: number; is_visible: boolean };
export type PublicActivity = { id: string; source: 'training'|'match'|'activity'|'event'; activity_type: 'training'|'match'|'other'; title: string; category_id: string | null; activity_date: string; start_time: string | null; end_time: string | null; status: string; venue_name: string | null; venue_address: string | null; google_maps_url: string | null; court: string | null; opponent_name: string | null; uniform: string | null };
export type Sponsor = { id: string; name: string; logo: string | null; website_url: string | null; category: string | null; display_order: number; is_active: boolean };
export type StaffMember = { id: string; name: string; role: string; experience: string | null; qualifications: string | null; bio: string | null; photo_url: string | null; display_order: number; is_active: boolean };
export type RegistrationForm = { id: string; title: string; form_url: string; category_id: string | null; description: string | null; opens_at: string | null; closes_at: string | null; display_order: number; is_active: boolean };
export type SiteSettings = { name: string; phone: string | null; whatsapp_url: string | null; instagram_url: string | null; registration_url: string | null; registration_open: boolean; hero_image: string | null; hero_image_alt: string | null; about_text: string | null; mission: string | null; vision: string | null };

export const verifiedCategories: Category[] = [
  'U13 Femenino', 'U15 Femenino', 'U17 Femenino', 'U19 Femenino',
  'U15 Masculino', 'U17 Masculino', 'U19 Masculino', 'Liga de Ascenso',
].map((name, index) => ({ id: `preview-${index}`, name, slug: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-'), short_description: null, description: null, age_range: null, division: name.includes('Femenino') ? 'Femenino' : 'Masculino', coach: null, cover_image: null, display_order: index, is_active: true }));

export const defaultSettings: SiteSettings = {
  name: 'Corazón Moraviano', phone: '+506 8897-5052', whatsapp_url: 'https://wa.me/50688975052',
  instagram_url: 'https://www.instagram.com/advcorazonmoraviano/',
  registration_url: null,
  registration_open: false, hero_image: null, hero_image_alt: null,
  about_text: 'Somos AD Voleibol Corazón Moraviano. Vivimos el voleibol con respeto, dedicación, responsabilidad y compromiso.',
  mission: null, vision: null,
};

type Collection<T> = { items: T[]; loading: boolean; error: boolean };
type Content = {
  categories: Collection<Category>; venues: Collection<Venue>; externalVenues: Collection<ExternalVenue>; schedules: Collection<Schedule>;
  matches: Collection<Match>; events: Collection<Event>; news: Collection<Article>;
  social: Collection<SocialPost>; sponsors: Collection<Sponsor>; staff: Collection<StaffMember>; registrationForms: Collection<RegistrationForm>; settings: SiteSettings;
  refresh: () => void;
};
const empty = <T,>(): Collection<T> => ({ items: [], loading: !!supabase, error: false });
const ContentContext = createContext<Content | null>(null);

export function ContentProvider({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  const [categories, setCategories] = useState<Collection<Category>>(supabase ? empty : { items: verifiedCategories, loading: false, error: false });
  const [venues, setVenues] = useState<Collection<Venue>>(empty);
  const [externalVenues, setExternalVenues] = useState<Collection<ExternalVenue>>(empty);
  const [schedules, setSchedules] = useState<Collection<Schedule>>(empty);
  const [matches, setMatches] = useState<Collection<Match>>(empty);
  const [events, setEvents] = useState<Collection<Event>>(empty);
  const [news, setNews] = useState<Collection<Article>>(empty);
  const [social, setSocial] = useState<Collection<SocialPost>>(empty);
  const [sponsors, setSponsors] = useState<Collection<Sponsor>>(empty);
  const [staff, setStaff] = useState<Collection<StaffMember>>(empty);
  const [registrationForms, setRegistrationForms] = useState<Collection<RegistrationForm>>(empty);
  const [settings, setSettings] = useState<SiteSettings>(defaultSettings);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const client = supabase;
    // Explicit visibility matters even when an administrator visits the public site.
    // Select only public fields: private import details must never enter this context.
    const columns: Record<string, string> = {
      categories: 'id,name,slug,short_description,description,age_range,division,coach,cover_image,display_order,is_active',
      venues: 'id,name,address,google_maps_url,is_active',
      external_venues: 'id,name,address,province,canton,google_maps_url',
      training_schedules: 'id,category_id,venue_id,weekday,start_time,end_time,is_active',
      matches: 'id,category_id,venue_id,external_venue_id,opponent_name,opponent_logo,competition,match_date,home_or_away,our_score,opponent_score,status,stream_url,external_url,is_published',
      events: 'id,title,slug,short_description,description,cover_image,start_date,end_date,venue_id,registration_url,external_url,is_featured,is_published',
      news: 'id,title,slug,excerpt,content,cover_image,category,published_at,is_featured,is_published',
      social_posts: 'id,platform,post_url,media_url,thumbnail_url,caption,media_type,published_at,display_order,is_visible',
      sponsors: 'id,name,logo,website_url,category,display_order,is_active',
      staff_members: 'id,name,role,experience,qualifications,bio,photo_url,display_order,is_active',
      registration_forms: 'id,title,form_url,category_id,description,opens_at,closes_at,display_order,is_active',
    };
    const query = async <T,>(table: string, setter: (value: Collection<T>) => void, order: string, ascending = true) => {
      let request = client.from(table).select(columns[table]).order(order, { ascending }).limit(100);
      const visibility = table === 'social_posts' ? 'is_visible' : ['matches', 'events', 'news'].includes(table) ? 'is_published' : table === 'external_venues' ? null : 'is_active';
      if (visibility) request = request.eq(visibility, true);
      if (table === 'matches') request = request.gte('match_date', new Date(Date.now() - 120 * 86400000).toISOString());
      if (table === 'social_posts') request = request.order('published_at', { ascending: false });
      if (table === 'registration_forms') {
        const now = new Date().toISOString();
        request = request.or(`opens_at.is.null,opens_at.lte.${now}`).or(`closes_at.is.null,closes_at.gt.${now}`);
      }
      const { data, error } = await request;
      if (active) setter({ items: (data ?? []) as unknown as T[], loading: false, error: !!error });
    };
    void Promise.allSettled([
      query<Category>('categories', setCategories, 'display_order'),
      query<Venue>('venues', setVenues, 'name'),
      query<ExternalVenue>('external_venues', setExternalVenues, 'name'),
      query<Schedule>('training_schedules', setSchedules, 'weekday'),
      query<Match>('matches', setMatches, 'match_date', false),
      query<Event>('events', setEvents, 'start_date'),
      query<Article>('news', setNews, 'published_at', false),
      query<SocialPost>('social_posts', value => setSocial({ ...value, items: visibleSocialPosts(value.items) }), 'display_order'),
      query<Sponsor>('sponsors', setSponsors, 'display_order'),
      query<StaffMember>('staff_members', setStaff, 'display_order'),
      query<RegistrationForm>('registration_forms', setRegistrationForms, 'display_order'),
      (async () => { const { data } = await client.from('site_settings').select('name,phone,whatsapp_url,instagram_url,registration_url,registration_open,hero_image,hero_image_alt,about_text,mission,vision').limit(1).maybeSingle(); if (active && data) setSettings({ ...defaultSettings, ...data }); })(),
    ]);
    return () => { active = false; };
  }, [revision]);
  const value = useMemo<Content>(() => ({ categories, venues, externalVenues, schedules, matches, events, news, social, sponsors, staff, registrationForms, settings, refresh: () => setRevision(v => v + 1) }), [categories, venues, externalVenues, schedules, matches, events, news, social, sponsors, staff, registrationForms, settings]);
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export function useContent(): Content {
  const context = useContext(ContentContext);
  if (!context) throw new Error('ContentProvider missing');
  return context;
}

export const isHttpUrl = (value?: string | null) => Boolean(value && /^https?:\/\//i.test(value));
export const formatDate = (value: string, withTime = false) => new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', day: 'numeric', month: 'long', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}) }).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00-06:00` : value));

/** Lazy, date-bounded read; no polling and no private activity columns. */
export function usePublicCalendar(from: string, to: string) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Collection<PublicActivity> & { hasMore: boolean; categories: CalendarCategory[] }>({ ...empty<PublicActivity>(), hasMore: false, categories: [] });
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    setState({ items: [], loading: true, error: false, hasMore: false, categories: [] });
    void Promise.all([
      supabase.from('sports_calendar').select('id,source,activity_type,title,category_id,activity_date,start_time,end_time,status,venue_name,venue_address,google_maps_url,court,opponent_name,uniform')
        .gte('activity_date', from).lte('activity_date', to).order('activity_date').order('start_time', { nullsFirst: false }).limit(151),
      supabase.rpc('calendar_category_labels', { p_from: from, p_to: to }),
    ]).then(([calendar, labels]) => {
      if (active) setState({ items: (calendar.data ?? []).slice(0, 150) as PublicActivity[], loading: false, error: !!calendar.error || !!labels.error, hasMore: (calendar.data?.length ?? 0) > 150, categories: (labels.data ?? []) as CalendarCategory[] });
    });
    return () => { active = false; };
  }, [from, to, revision]);
  return { ...state, retry: () => setRevision(value => value + 1) };
}
