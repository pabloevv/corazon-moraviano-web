import { describe, expect, it } from 'vitest';
import { agendaCategories, publicAgenda } from './publicSchedule';
import type { PublicActivity, Schedule } from './content';

describe('public sports agenda', () => {
  it('resolves hidden category labels and includes them in filters without duplicating active categories', () => {
    const categories = agendaCategories([{ id: 'u15', name: 'U15 Femenino' }], [
      { id: 'u15', name: 'U15 Femenino' },
      { id: 'pre-f', name: 'Pre-Selección Femenina ADVCM' },
      { id: 'pre-m', name: 'Pre-Selección Masculina ADVCM' },
    ]);
    expect(categories).toHaveLength(3);
    expect(categories.find(category => category.id === 'pre-f')?.name).toBe('Pre-Selección Femenina ADVCM');
    expect(categories.find(category => category.id === 'pre-m')?.name).toBe('Pre-Selección Masculina ADVCM');
  });
  const schedule: Schedule = { id: 'weekly', category_id: 'u15', venue_id: null, weekday: 2, start_time: '17:20:00', end_time: '18:50:00', notes: null, is_active: true };
  const activity: PublicActivity = { id: 'dated', source: 'training', activity_type: 'training', title: 'Entrenamiento', category_id: 'u15', activity_date: '2026-09-29', start_time: '17:20:00', end_time: '18:50:00', status: 'cancelled', venue_name: null, venue_address: null, google_maps_url: null, court: null, opponent_name: null, uniform: null };
  it('preserves weekly schedules without duplicating dated changes or hiding cancellations', () => {
    const rows = publicAgenda([activity], [schedule], [], '2026-09-28', '2026-10-06');
    expect(rows.map(row => row.id)).toEqual(['dated', 'weekly-weekly-2026-10-06']);
    expect(rows[0].status).toBe('cancelled');
  });
  it('does not expose inactive recurring schedules, and retains unconfirmed start times', () => {
    const pending = { ...activity, id: 'pending', activity_type: 'other' as const, start_time: null, end_time: null };
    const rows = publicAgenda([pending], [{ ...schedule, is_active: false }], [], '2026-09-28', '2026-10-04');
    expect(rows).toEqual([pending]);
    expect(rows[0].start_time).toBeNull();
  });
  it('keeps simultaneous activities for different categories', () => {
    const second = { ...activity, id: 'u17-activity', category_id: 'u17', title: 'Entrenamiento U17' };
    const rows = publicAgenda([activity, second], [schedule, { ...schedule, id: 'u19-weekly', category_id: 'u19' }], [], '2026-09-29', '2026-09-29');
    expect(rows.map(row => row.id).sort()).toEqual(['dated', 'u17-activity', 'weekly-u19-weekly-2026-09-29']);
    expect(rows.every(row => row.start_time === '17:20:00')).toBe(true);
  });
});
