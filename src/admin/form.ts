import type { Field, Row, Section } from './config'

export type FormValues = Record<string, string | boolean>
export type FormErrors = Record<string, string>
const CR_OFFSET_MS = 6 * 60 * 60 * 1000

/** HTML datetime-local values always represent Costa Rican civil time here. */
export function toCostaRicaInput(value: unknown): string {
  if (!value) return ''
  const time = new Date(String(value)).getTime()
  return Number.isFinite(time) ? new Date(time - CR_OFFSET_MS).toISOString().slice(0, 16) : ''
}

export function fromCostaRicaInput(value: string): string | null {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Fecha no válida.')
  const parsed = new Date(`${value}:00-06:00`)
  if (!Number.isFinite(parsed.getTime()) || toCostaRicaInput(parsed.toISOString()) !== value) throw new Error('Fecha no válida.')
  return parsed.toISOString()
}

export function makeSlug(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 160)
}

export function initialValues(section: Section, row?: Row): FormValues {
  return Object.fromEntries(section.fields.map(field => {
    const value = row?.[field.key] ?? field.default ?? (field.type === 'boolean' ? false : '')
    if (field.type === 'boolean') return [field.key, Boolean(value)]
    if (field.type === 'datetime') return [field.key, toCostaRicaInput(value || (field.key === 'published_at' ? new Date().toISOString() : ''))]
    if (field.type === 'time') return [field.key, String(value).slice(0, 5)]
    return [field.key, String(value)]
  }))
}

export function validUrl(value: string, image = false): boolean {
  if (image && /^\/(?!\/)[^\s]*$/.test(value)) return true
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password } catch { return false }
}

function fieldError(field: Field, value: string | boolean | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (field.required && !trimmed) return 'Este campo es obligatorio.'
  if (!trimmed || field.type === 'boolean') return null
  if (field.key === 'slug' && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed)) return 'Usá letras minúsculas, números y guiones entre palabras.'
  if ((field.type === 'url' || field.type === 'image') && !validUrl(trimmed, field.type === 'image')) return 'Ingresá un enlace válido con https://.'
  if (field.type === 'number') {
    const number = Number(trimmed)
    if (!Number.isSafeInteger(number) || (field.min !== undefined && number < field.min) || (field.max !== undefined && number > field.max)) return `Ingresá un número entero${field.min !== undefined ? ` desde ${field.min}` : ''}${field.max !== undefined ? ` hasta ${field.max}` : ''}.`
  }
  if (field.type === 'select' && !field.options?.some(option => option.value === trimmed)) return 'Elegí una opción válida.'
  if (field.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) return 'Ingresá una hora válida.'
  if (field.type === 'datetime') { try { fromCostaRicaInput(trimmed) } catch { return 'Ingresá una fecha y hora válidas.' } }
  return null
}

export function validateValues(section: Section, values: FormValues): FormErrors {
  const errors: FormErrors = {}
  for (const field of section.fields) { const error = fieldError(field, values[field.key]); if (error) errors[field.key] = error }
  if (section.key === 'training_schedules' && values.start_time && values.end_time && String(values.end_time) <= String(values.start_time)) errors.end_time = 'La finalización debe ser posterior al inicio.'
  if (section.key === 'events' && values.start_date && values.end_date && !errors.start_date && !errors.end_date && String(values.end_date) <= String(values.start_date)) errors.end_date = 'La finalización debe ser posterior al inicio.'
  if (section.key === 'matches') {
    const our = String(values.our_score ?? '').trim(), opponent = String(values.opponent_score ?? '').trim()
    if (Boolean(our) !== Boolean(opponent)) errors[our ? 'opponent_score' : 'our_score'] = 'Ingresá los sets de ambos equipos.'
    if (values.status === 'finished' && (!our || !opponent)) { if (!our) errors.our_score = 'Un partido finalizado necesita marcador.'; if (!opponent) errors.opponent_score = 'Un partido finalizado necesita marcador.' }
  }
  if (section.key === 'site_settings' && values.hero_image && !String(values.hero_image_alt ?? '').trim()) errors.hero_image_alt = 'Describí brevemente la imagen principal.'
  if (section.key === 'registration_forms') {
    const url = String(values.form_url || '').trim()
    if (url && (!validUrl(url) || !url.startsWith('https://'))) errors.form_url = 'Ingresá un enlace válido con https://.'
    if (url.includes('1FAIpQLSc7UqUXyKLNDdnB4-upx0iv2uQNEx6h2VBcSyTGCi4tOszvbw')) errors.form_url = 'Este formulario de 2025 ya cerró. Ingresá uno vigente.'
    if (values.opens_at && values.closes_at && !errors.opens_at && !errors.closes_at && String(values.closes_at) <= String(values.opens_at)) errors.closes_at = 'El cierre debe ser posterior a la apertura.'
  }
  return errors
}

export function serializeValues(section: Section, values: FormValues): Record<string, unknown> {
  return Object.fromEntries(section.fields.map(field => {
    const value = values[field.key]
    if (field.type === 'boolean') return [field.key, Boolean(value)]
    const trimmed = String(value ?? '').trim()
    if (field.type === 'datetime') return [field.key, fromCostaRicaInput(trimmed)]
    if (field.type === 'number' || field.key === 'weekday') return [field.key, trimmed === '' ? (field.default ?? null) : Number(trimmed)]
    return [field.key, trimmed || null]
  }))
}

export function describeError(error: unknown): string {
  const value = error as { code?: string; message?: string }
  if (value?.code === '23505') return 'Ya existe un registro con esa dirección corta o identificador. Cambialo e intentá de nuevo.'
  if (value?.code === '23503') return 'Este registro está relacionado con otros contenidos. Revisá sus vínculos antes de eliminarlo.'
  if (value?.code === '42501' || value?.message?.includes('row-level security')) return 'Tu cuenta no tiene permiso para esta operación. Verificá tu acceso con el responsable del sitio.'
  if (value?.message === 'Invalid login credentials') return 'Correo o contraseña incorrectos.'
  if (value?.message?.includes('Email not confirmed')) return 'Confirmá tu correo antes de ingresar.'
  if (value?.message?.includes('fetch') || value?.message?.includes('network')) return 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.'
  return value?.message || 'No se pudo completar la operación. Intentá de nuevo.'
}

export async function validateImage(file: File): Promise<string> {
  const allowed: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }
  const extension = allowed[file.type]
  if (!extension || !/\.(jpe?g|png|webp|avif)$/i.test(file.name)) throw new Error('Usá una imagen JPG, PNG, WebP o AVIF. No se permiten SVG.')
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('La imagen debe pesar entre 1 byte y 5 MB.')
  const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  const matches = extension === 'jpg' ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : extension === 'png' ? [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
    : extension === 'webp' ? ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
    : ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, 32))
  if (!matches) throw new Error('El contenido del archivo no coincide con un formato de imagen permitido.')
  return extension
}
