import { describe, expect, it } from 'vitest';
import { sections } from './config';
import { fromCostaRicaInput, initialValues, serializeValues, toCostaRicaInput, validateValues } from './form';

describe('admin content integrity', () => {
  it('keeps Costa Rican civil time on UTC conversion', () => {
    const time = '2026-09-20T08:00';
    expect(fromCostaRicaInput(time)).toBe('2026-09-20T14:00:00.000Z');
    expect(toCostaRicaInput(fromCostaRicaInput(time))).toBe(time);
  });
  it('requires paired match scores before publishing a final result', () => {
    const section = sections.find(item => item.key === 'matches')!;
    const values = { ...initialValues(section), opponent_name: 'Equipo rival', match_date: '2026-09-20T08:00', status: 'finished', our_score: '3', opponent_score: '' };
    expect(validateValues(section, values).opponent_score).toBeTruthy();
    values.opponent_score = '0';
    expect(validateValues(section, values).opponent_score).toBeUndefined();
    expect(serializeValues(section, values).match_date).toBe('2026-09-20T14:00:00.000Z');
  });
  it('rejects event ending before it starts', () => {
    const section = sections.find(item => item.key === 'events')!;
    const values = { ...initialValues(section), title: 'Actividad real', slug: 'actividad-real', start_date: '2026-09-20T12:00', end_date: '2026-09-20T11:59' };
    expect(validateValues(section, values).end_date).toBeTruthy();
  });
  it('accepts only a current HTTPS registration form with a valid date window', () => {
    const section = sections.find(item => item.key === 'registration_forms')!;
    const values = { ...initialValues(section), title: 'Inscripción U15', form_url: 'https://docs.google.com/forms/d/e/1FAIpQLSc7UqUXyKLNDdnB4-upx0iv2uQNEx6h2VBcSyTGCi4tOszvbw/viewform', opens_at: '2026-10-01T08:00', closes_at: '2026-09-30T08:00' };
    expect(validateValues(section, values).form_url).toBeTruthy();
    expect(validateValues(section, values).closes_at).toBeTruthy();
    values.form_url = 'https://example.com/formulario-vigente';
    values.closes_at = '2026-10-30T08:00';
    expect(validateValues(section, values)).toEqual({});
    expect(serializeValues(section, values).opens_at).toBe('2026-10-01T14:00:00.000Z');
  });
});
