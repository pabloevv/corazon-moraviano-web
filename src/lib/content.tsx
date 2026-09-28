import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type Category = { id: string; name: string; slug: string; short_description: string | null; description: string | null; age_range: string | null; division: string | null; coach: string | null; cover_image: string | null; display_order: number; is_active: boolean };
export type Venue = { id: string; name: string; address: string | null; google_maps_url: string | null; notes: string | null; is_active: boolean };
export type Schedule = { id: string; category_id: string; venue_id: string | null; weekday: number; start_time: string; end_time: string; notes: string | null; is_active: boolean };
export type Match = { id: string; category_id: string | null; venue_id: string | null; opponent_name: string; opponent_logo: string | null; competition: string | null; match_date: string; home_or_away: 'home'|'away'; our_score: number | null; opponent_score: number | null; status: 'scheduled'|'live'|'finished'|'postponed'|'cancelled'; stream_url: string | null; external_url: string | null; notes: string | null; is_published: boolean };
export type Event = { id: string; title: string; slug: string; short_description: string | null; description: string | null; cover_image: string | null; start_date: string; end_date: string | null; venue_id: string | null; registration_url: string | null; external_url: string | null; is_featured: boolean; is_published: boolean };
export type Article = { id: string; title: string; slug: string; excerpt: string | null; content: string; cover_image: string | null; category: string | null; published_at: string | null; is_featured: boolean; is_published: boolean };
export type SocialPost = { id: string; platform: string; post_url: string; media_url: string | null; thumbnail_url: string | null; caption: string | null; media_type: string; published_at: string | null; is_visible: boolean };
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
  categories: Collection<Category>; venues: Collection<Venue>; schedules: Collection<Schedule>;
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
    const query = async <T,>(table: string, setter: (value: Collection<T>) => void, order: string, ascending = true) => {
      const request = client.from(table).select('*').order(order, { ascending }).limit(100);
      const { data, error } = await (table === 'matches' ? request.gte('match_date', new Date(Date.now() - 120 * 86400000).toISOString()) : request);
      if (active) setter({ items: (data ?? []) as T[], loading: false, error: !!error });
    };
    void Promise.allSettled([
      query<Category>('categories', setCategories, 'display_order'),
      query<Venue>('venues', setVenues, 'name'),
      query<Schedule>('training_schedules', setSchedules, 'weekday'),
      query<Match>('matches', setMatches, 'match_date', false),
      query<Event>('events', setEvents, 'start_date'),
      query<Article>('news', setNews, 'published_at', false),
      query<SocialPost>('social_posts', setSocial, 'published_at', false),
      query<Sponsor>('sponsors', setSponsors, 'display_order'),
      query<StaffMember>('staff_members', setStaff, 'display_order'),
      query<RegistrationForm>('registration_forms', setRegistrationForms, 'display_order'),
      (async () => { const { data } = await client.from('site_settings').select('*').limit(1).maybeSingle(); if (active && data) setSettings({ ...defaultSettings, ...data }); })(),
    ]);
    return () => { active = false; };
  }, [revision]);
  const value = useMemo<Content>(() => ({ categories, venues, schedules, matches, events, news, social, sponsors, staff, registrationForms, settings, refresh: () => setRevision(v => v + 1) }), [categories, venues, schedules, matches, events, news, social, sponsors, staff, registrationForms, settings]);
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export function useContent(): Content {
  const context = useContext(ContentContext);
  if (!context) throw new Error('ContentProvider missing');
  return context;
}

export const isHttpUrl = (value?: string | null) => Boolean(value && /^https?:\/\//i.test(value));
export const formatDate = (value: string, withTime = false) => new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', day: 'numeric', month: 'long', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(new Date(value));
