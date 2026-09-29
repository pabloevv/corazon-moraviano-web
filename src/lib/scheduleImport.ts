/** Runtime validation shared by OCR, editable review and persistence. */
export type ExtractedScheduleEntry = {
  type: 'TRAINING' | 'MATCH' | 'OTHER' | 'NEEDS_REVIEW';
  category: string | null; date: string | null; call_time: string | null;
  start_time: string | null; end_time: string | null; venue: string | null;
  court: string | null; coaches: string[]; notes: string | null;
  uniform: string | null; competition: string | null; opponent_name: string | null;
  confidence: number | null;
};
export type ExtractedSchedule = {
  week_start: string | null; week_end: string | null;
  entries: ExtractedScheduleEntry[]; warnings: string[];
};
export type ReviewedScheduleEntry = ExtractedScheduleEntry & {
  category_id: string | null; venue_id: string | null; external_venue_id: string | null;
  title: string; home_or_away: 'home' | 'away' | 'neutral';
  action: 'insert' | 'update' | 'skip'; target_id: string | null;
};
export type DuplicateCandidate = { id: string; entity: 'matches' | 'sports_activities'; title: string; date: string; start_time: string | null; venue_name: string | null };
export type DuplicatePreview = { index: number; candidates: DuplicateCandidate[] };
export const MAX_SCHEDULE_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_SCHEDULE_ENTRIES = 100;
export const SCHEDULE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const isScheduleDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
export const isScheduleTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const normalizeScheduleName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Exact normalized names/explicit aliases only: combined age groups must never be guessed. */
export function matchScheduleCategory(name: string | null, categories: { id: string; name: string }[], aliases: { alias: string; category_id: string }[] = []): string | null {
  if (!name) return null;
  const key = normalizeScheduleName(name);
  const ids = new Set([...categories.filter(c => normalizeScheduleName(c.name) === key).map(c => c.id), ...aliases.filter(a => normalizeScheduleName(a.alias) === key).map(a => a.category_id)]);
  return ids.size === 1 ? [...ids][0] : null;
}

export function validateScheduleEntry(entry: ExtractedScheduleEntry, categoryId?: string | null): { status: 'complete' | 'review' | 'invalid'; errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  if (!entry.date) warnings.push('Falta la fecha.');
  else if (!isScheduleDate(entry.date)) errors.push('Fecha inválida.');
  for (const [label, time] of [['Convocatoria', entry.call_time], ['Inicio', entry.start_time], ['Fin', entry.end_time]]) if (time && !isScheduleTime(time)) errors.push(`${label}: hora inválida.`);
  if (entry.start_time && entry.end_time && entry.end_time <= entry.start_time) errors.push('La hora final debe ser posterior al inicio.');
  if (entry.call_time && entry.start_time && entry.call_time > entry.start_time) errors.push('La convocatoria no puede ser posterior al inicio.');
  if (entry.type === 'NEEDS_REVIEW') warnings.push('Confirme el tipo de actividad.');
  if (!entry.category || categoryId === null) warnings.push('Confirme la categoría.');
  if (!entry.start_time) warnings.push('Inicio pendiente de confirmación; convocatoria conservada por separado.');
  if (!entry.venue) warnings.push('Confirme la sede.');
  if (entry.type === 'TRAINING' && !entry.end_time) warnings.push('Finalización pendiente de confirmación.');
  if (entry.confidence !== null && entry.confidence < .85) warnings.push('OCR con baja confianza: cotejá cada campo con el original.');
  if (entry.type === 'MATCH' && !entry.opponent_name) errors.push('Un partido necesita equipo rival.');
  if (entry.type === 'MATCH' && !entry.start_time) errors.push('Un partido necesita hora de inicio.');
  return { status: errors.length ? 'invalid' : warnings.length ? 'review' : 'complete', errors, warnings };
}

export function parseScheduleExtraction(value: unknown): ExtractedSchedule {
  if (!value || typeof value !== 'object') throw new Error('La respuesta del servicio no contiene un horario.');
  const object = value as Record<string, unknown>;
  if (!Array.isArray(object.entries) || !object.entries.length || object.entries.length > MAX_SCHEDULE_ENTRIES) throw new Error('El horario debe contener entre 1 y 100 actividades.');
  for (const field of ['week_start', 'week_end']) if (object[field] !== null && !isScheduleDate(object[field])) throw new Error('La semana extraída contiene fechas inválidas.');
  if (object.week_start && object.week_end && String(object.week_end) < String(object.week_start)) throw new Error('El rango de fechas está invertido.');
  if (!Array.isArray(object.warnings) || object.warnings.length > 30 || object.warnings.some(x => typeof x !== 'string' || x.length > 1000)) throw new Error('Advertencias inválidas.');
  const entries = object.entries.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`Fila ${index + 1}: estructura inválida.`);
    const entry = item as Record<string, unknown>;
    if (!['TRAINING', 'MATCH', 'OTHER', 'NEEDS_REVIEW'].includes(String(entry.type))) throw new Error(`Fila ${index + 1}: tipo inválido.`);
    for (const field of ['category', 'date', 'call_time', 'start_time', 'end_time', 'venue', 'court', 'notes', 'uniform', 'competition', 'opponent_name']) {
      if (entry[field] !== null && (typeof entry[field] !== 'string' || String(entry[field]).length > (field === 'notes' ? 3000 : 250))) throw new Error(`Fila ${index + 1}: ${field} inválido.`);
    }
    if (!Array.isArray(entry.coaches) || entry.coaches.length > 15 || entry.coaches.some(x => typeof x !== 'string' || x.length > 160)) throw new Error(`Fila ${index + 1}: entrenadores inválidos.`);
    if (entry.confidence !== null && (typeof entry.confidence !== 'number' || !Number.isFinite(entry.confidence) || entry.confidence < 0 || entry.confidence > 1)) throw new Error(`Fila ${index + 1}: confianza inválida.`);
    if (entry.date !== null && !isScheduleDate(entry.date)) throw new Error(`Fila ${index + 1}: fecha inválida.`);
    for (const field of ['call_time', 'start_time', 'end_time']) if (entry[field] !== null && !isScheduleTime(entry[field])) throw new Error(`Fila ${index + 1}: hora inválida.`);
    return entry as ExtractedScheduleEntry;
  });
  return { week_start: object.week_start as string | null, week_end: object.week_end as string | null, entries, warnings: object.warnings as string[] };
}
