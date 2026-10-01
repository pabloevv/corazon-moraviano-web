import { recurringDays } from './calendar';
import type { CalendarCategory, PublicActivity, Schedule, Venue } from './content';

export function agendaCategories(active: CalendarCategory[], labels: CalendarCategory[]): CalendarCategory[] {
  return [...new Map([...active, ...labels].map(category => [category.id, category])).values()];
}

/** Legacy weekly schedules remain readable; dated corrections take precedence. */
export function publicAgenda(activities: PublicActivity[], schedules: Schedule[], venues: Venue[], from: string, to: string): PublicActivity[] {
  const recurring = schedules.filter(schedule => schedule.is_active).flatMap(schedule => {
    const venue = venues.find(item => item.id === schedule.venue_id);
    return recurringDays(from, to, schedule.weekday).filter(day => !activities.some(activity => activity.activity_type === 'training'
      && activity.activity_date === day && activity.category_id === schedule.category_id
      && activity.start_time?.slice(0, 5) === schedule.start_time.slice(0, 5)
      && activity.venue_name === (venue?.name ?? null)))
      .map(day => ({
        id: `weekly-${schedule.id}-${day}`, source: 'training' as const, activity_type: 'training' as const,
        title: 'Entrenamiento semanal', category_id: schedule.category_id, activity_date: day,
        start_time: schedule.start_time, end_time: schedule.end_time, status: 'scheduled',
        venue_name: venue?.name ?? null, venue_address: venue?.address ?? null, google_maps_url: venue?.google_maps_url ?? null,
        court: null, opponent_name: null, uniform: null,
      }));
  });
  return [...activities, ...recurring].sort((a, b) => a.activity_date.localeCompare(b.activity_date)
    || (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') || a.title.localeCompare(b.title, 'es'));
}

export const activityStatus: Record<string, string> = {
  scheduled: 'Programado', live: 'En curso', finished: 'Finalizado', postponed: 'Pospuesto', cancelled: 'Cancelado',
};
export const activityType: Record<string, string> = { training: 'Entrenamiento', match: 'Partido', other: 'Actividad' };
