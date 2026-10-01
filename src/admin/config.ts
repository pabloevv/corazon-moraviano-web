export type Row = Record<string, unknown> & { id: string }
export type FieldType = 'text' | 'textarea' | 'url' | 'image' | 'number' | 'boolean' | 'datetime' | 'time' | 'select' | 'relation' | 'sets'
export type Field = {
  key: string
  label: string
  type?: FieldType
  required?: boolean
  help?: string
  options?: { value: string; label: string }[]
  relation?: 'categories' | 'venues' | 'external_venues'
  default?: string | boolean | number
  min?: number
  max?: number
}
export type Section = {
  active?: boolean
  key: string
  label: string
  singular: string
  description: string
  titleField: string
  searchFields: string[]
  order: string
  ascending?: boolean
  visibility?: string
  singleton?: boolean
  fields: Field[]
}
const text = (key: string, label: string, required = false): Field => ({ key, label, required })
const long = (key: string, label: string, required = false): Field => ({ key, label, required, type: 'textarea' })
const url = (key: string, label: string): Field => ({ key, label, type: 'url' })
const img = (key: string, label: string): Field => ({ key, label, type: 'image' })
const bool = (key: string, label: string, value = false): Field => ({ key, label, type: 'boolean', default: value })
const date = (key: string, label: string, required = false): Field => ({ key, label, type: 'datetime', required })
const relation = (key: string, label: string, table: 'categories' | 'venues' | 'external_venues', required = false): Field => ({ key, label, type: 'relation', relation: table, required })
const select = (key: string, label: string, values: [string, string][], value?: string): Field => ({ key, label, type: 'select', required: true, options: values.map(([value, label]) => ({ value, label })), default: value ?? values[0][0] })
const slug: Field = { key: 'slug', label: 'Dirección corta (slug)', required: true, help: 'Solo letras minúsculas, números y guiones. Debe ser única.' }
const order: Field = { key: 'display_order', label: 'Orden de aparición', type: 'number', default: 0, min: 0 }
const active = () => bool('is_active', 'Visible en el sitio', true)
const published = () => bool('is_published', 'Publicar en el sitio')
export const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const sections: Section[] = [
  { key: 'registration_forms', label: 'Inscripciones', singular: 'formulario', description: 'Formularios vigentes. Solo los visibles dentro de sus fechas aparecen en el sitio.', titleField: 'title', searchFields: ['title', 'description'], order: 'display_order', ascending: true, visibility: 'is_active', fields: [text('title', 'Título', true), { ...url('form_url', 'Enlace HTTPS del formulario'), required: true }, relation('category_id', 'Categoría (opcional)', 'categories'), long('description', 'Indicaciones para inscribirse'), date('opens_at', 'Abrir desde (opcional)'), date('closes_at', 'Cerrar al llegar esta fecha (opcional)'), order, active()] },
  { key: 'staff_members', label: 'Cuerpo técnico', singular: 'integrante', description: 'Personas que forman al equipo, funciones, experiencia y títulos.', titleField: 'name', searchFields: ['name', 'role', 'experience', 'qualifications'], order: 'display_order', ascending: true, visibility: 'is_active', fields: [text('name', 'Nombre', true), text('role', 'Cargo o función', true), long('experience', 'Experiencia'), long('qualifications', 'Títulos y certificaciones'), long('bio', 'Presentación'), img('photo_url', 'Fotografía'), order, active()] },
  { key: 'categories', label: 'Categorías', singular: 'categoría', description: 'Equipos, edades y programas del club.', titleField: 'name', searchFields: ['name', 'description'], order: 'display_order', ascending: true, visibility: 'is_active', fields: [text('name', 'Nombre', true), slug, text('short_description', 'Resumen'), long('description', 'Descripción'), text('age_range', 'Rango de edad'), text('division', 'Rama / división'), text('coach', 'Entrenador/a'), img('cover_image', 'Imagen de portada'), order, active()] },
  { key: 'training_schedules', label: 'Fechas', singular: 'entrenamiento semanal', description: 'Calendario deportivo, horarios recurrentes e importaciones revisadas.', titleField: 'category_id', searchFields: ['notes'], order: 'weekday', ascending: true, visibility: 'is_active', fields: [relation('category_id', 'Categoría', 'categories', true), relation('venue_id', 'Sede', 'venues'), select('weekday', 'Día', weekdays.map((day, i) => [String(i), day]), '1'), { key: 'start_time', label: 'Hora de inicio', type: 'time', required: true }, { key: 'end_time', label: 'Hora de finalización', type: 'time', required: true }, long('notes', 'Indicaciones públicas'), active()] },
  { key: 'venues', label: 'Sedes', singular: 'sede', description: 'Gimnasios, direcciones e indicaciones para llegar.', titleField: 'name', searchFields: ['name', 'address'], order: 'name', ascending: true, visibility: 'is_active', fields: [text('name', 'Nombre', true), long('address', 'Dirección'), url('google_maps_url', 'Enlace a Google Maps'), long('notes', 'Indicaciones / notas'), active()] },
  { key: 'matches', label: 'Partidos', singular: 'partido', description: 'Partidos y resultados, conectados con el calendario de Fechas.', titleField: 'opponent_name', searchFields: ['opponent_name', 'competition'], order: 'match_date', visibility: 'is_published', fields: [text('opponent_name', 'Equipo rival', true), img('opponent_logo', 'Escudo del rival'), relation('category_id', 'Categoría', 'categories'), text('competition', 'Competición'), select('home_or_away', 'Condición', [['home', 'Local'], ['away', 'Visitante'], ['neutral', 'Neutral']]), select('status', 'Estado', [['scheduled', 'Programado'], ['live', 'En curso'], ['finished', 'Finalizado'], ['postponed', 'Pospuesto'], ['cancelled', 'Cancelado']]), date('match_date', 'Fecha y hora', true), { key: 'end_time', label: 'Hora de finalización (opcional)', type: 'time' }, text('court', 'Cancha (opcional)'), relation('venue_id', 'Sede del club', 'venues'), relation('external_venue_id', 'Instalación externa', 'external_venues'), select('best_of', 'Formato del partido', [['5', 'Al mejor de 5 sets'], ['3', 'Al mejor de 3 sets']], '5'), { key: 'our_score', label: 'Sets: Corazón Moraviano', type: 'number', min: 0, max: 3 }, { key: 'opponent_score', label: 'Sets: rival', type: 'number', min: 0, max: 3 }, { key: 'set_scores', label: 'Puntos por set (opcional)', type: 'sets', help: 'Anotá solo sets terminados. El marcador debe coincidir con los sets ganados.' }, url('stream_url', 'Enlace a transmisión'), url('external_url', 'Enlace con más información'), long('notes', 'Nota pública'), published()] },
  { key: 'events', label: 'Eventos', singular: 'evento', description: 'Actividades, encuentros e inscripciones.', titleField: 'title', searchFields: ['title', 'short_description'], order: 'start_date', visibility: 'is_published', fields: [text('title', 'Título', true), slug, text('short_description', 'Resumen'), long('description', 'Descripción'), img('cover_image', 'Imagen de portada'), date('start_date', 'Inicio', true), date('end_date', 'Finalización'), relation('venue_id', 'Sede', 'venues'), url('registration_url', 'Enlace de inscripción'), url('external_url', 'Enlace con más información'), bool('is_featured', 'Destacar evento'), published()] },
  { key: 'news', label: 'Noticias', singular: 'noticia', description: 'Historias y novedades del club. En el sitio se muestran junto a las publicaciones de redes sociales.', titleField: 'title', searchFields: ['title', 'excerpt', 'content'], order: 'published_at', visibility: 'is_published', fields: [text('title', 'Título', true), slug, long('excerpt', 'Resumen'), long('content', 'Contenido', true), img('cover_image', 'Imagen de portada'), text('category', 'Tema / categoría'), date('published_at', 'Fecha de publicación', true), bool('is_featured', 'Destacar noticia'), published()] },
  { key: 'social_posts', label: 'Redes sociales', singular: 'publicación', description: 'Agregá enlaces y portadas autorizadas. Se muestran en Noticias; el orden se usa cuando coinciden las fechas.', titleField: 'caption', searchFields: ['caption', 'platform'], order: 'display_order', ascending: true, visibility: 'is_visible', fields: [select('platform', 'Plataforma', [['Instagram', 'Instagram'], ['Facebook', 'Facebook'], ['YouTube', 'YouTube']]), { ...url('post_url', 'Enlace de la publicación original'), required: true }, img('thumbnail_url', 'Portada propia o autorizada'), long('caption', 'Texto de la publicación', true), select('media_type', 'Formato', [['image', 'Fotografía'], ['video', 'Reel / video'], ['carousel', 'Carrusel']]), date('published_at', 'Fecha de publicación', true), order, bool('is_visible', 'Visible en el sitio')] },
  { key: 'sponsors', label: 'Patrocinadores', singular: 'patrocinador', description: 'Aliados que apoyan al voleibol moraviano.', titleField: 'name', searchFields: ['name', 'category'], order: 'display_order', ascending: true, visibility: 'is_active', fields: [text('name', 'Nombre', true), img('logo', 'Logotipo'), url('website_url', 'Sitio web'), text('category', 'Tipo de alianza'), order, active()] },
  { key: 'site_settings', label: 'Configuración', singular: 'configuración', description: 'Identidad, contactos y enlaces generales del sitio.', titleField: 'name', searchFields: [], order: 'created_at', singleton: true, fields: [text('name', 'Nombre del club', true), text('phone', 'Teléfono'), url('whatsapp_url', 'Enlace a WhatsApp'), url('instagram_url', 'Enlace a Instagram'), img('hero_image', 'Imagen principal'), text('hero_image_alt', 'Descripción accesible de la imagen'), long('about_text', 'Sobre el club'), long('mission', 'Misión'), long('vision', 'Visión')] },
]
