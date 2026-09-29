import { describe, expect, it } from 'vitest';
import { isScheduleDate, matchScheduleCategory, parseScheduleExtraction, validateScheduleEntry, type ExtractedScheduleEntry } from './scheduleImport';

const row = (overrides: Partial<ExtractedScheduleEntry> = {}): ExtractedScheduleEntry => ({ type: 'TRAINING', category: 'U15 Femenino', date: '2026-09-29', call_time: '17:15', start_time: '17:20', end_time: '18:50', venue: 'Colegio María Inmaculada', court: 'Gimnasio', coaches: ['Dayron Porras', 'Jorge Aguilar'], notes: 'Entrenamiento', uniform: 'Camiseta Clara', competition: null, opponent_name: null, confidence: 0.98, ...overrides });

// Human transcription of all 15 activity rows in the supplied weekly image.
// This exercises validation/relationships; it does NOT claim an actual OCR run (covered in ocr/actual-image.test.ts).
const weeklyReference = [
  row(),
  row({ category: 'Pre-Selección Femenina ADVCM', call_time: '18:05', start_time: '18:05', end_time: '19:45', court: 'Cancha Techada #1', coaches: ['Jose Enrique Pavón', 'Jorge Aguilar'] }),
  row({ category: 'Pre-Selección Masculina ADVCM', call_time: '18:05', start_time: '18:05', end_time: '19:45', court: 'Cancha Techada #2', coaches: ['Jose Enrique Pavón', 'Jorge Aguilar'] }),
  row({ date: '2026-10-02', category: 'Pre-Selección Femenina ADVCM', call_time: '17:45', start_time: '18:00', end_time: '20:00', coaches: ['Jose Enrique Pavón', 'Jorge Aguilar', 'Emanuel Vega'] }),
  row({ date: '2026-10-02', category: 'Pre-Selección Masculina ADVCM', call_time: '18:30', start_time: '19:00', end_time: '20:50', coaches: ['Jose Enrique Pavón', 'Jorge Aguilar', 'Emanuel Vega'] }),
  row({ type: 'NEEDS_REVIEW', date: '2026-10-03', call_time: '08:00', start_time: null, end_time: null, venue: 'CTP Invu Las Cañas, Alajuela', court: null, coaches: ['Jorge Aguilar'], notes: 'Camp. Nac. II Fase', competition: 'Camp. Nac. II Fase' }),
  ...['U17 Femenino', 'U22-U19 Femenino'].map(category => row({ category, date: '2026-10-03', call_time: '06:55', start_time: '07:00', end_time: '08:30', coaches: ['Emanuel Vega'], uniform: 'Camiseta Oscura' })),
  row({ category: 'U13 Femenino', date: '2026-10-03', call_time: '08:15', start_time: '08:30', end_time: '11:30', coaches: ['Rubén Rodríguez'], uniform: 'Camiseta Oscura' }),
  row({ category: 'U19 Femenino + Refuerzos Camp. Nac. 17/10', date: '2026-10-03', call_time: null, start_time: '08:30', end_time: '10:00', court: 'CMI Cancha #1', coaches: ['Emanuel Vega'], uniform: 'Camiseta Oscura' }),
  row({ category: 'U15 Masculino', date: '2026-10-03', call_time: '07:55', start_time: '08:00', end_time: '09:30', court: 'CMI Cancha #2', coaches: ['Dayron Porras'], uniform: 'Camiseta Oscura' }),
  ...['U19-U17 Masculino', 'U22 Masculino', 'Segunda División Masculino (Liga de Ascenso)'].map(category => row({ category, date: '2026-10-03', call_time: '09:15', start_time: '09:30', end_time: '11:30', court: 'Cancha Techada #1 y #2', coaches: ['Dayron Porras'], uniform: 'Camiseta Oscura' })),
  row({ type: 'NEEDS_REVIEW', category: 'U17 Femenino', date: '2026-10-04', call_time: '09:00', start_time: null, end_time: null, venue: 'Voleibol Caribe', court: null, coaches: ['Jose Enrique Pavón', 'Jorge Aguilar'], notes: 'Camp. Nac. Reprog. 23/08', competition: 'Campeonato Nacional' }),
];

describe('weekly schedule reference (28 September–4 October 2026)', () => {
  const extracted = parseScheduleExtraction({ week_start: '2026-09-28', week_end: '2026-10-04', entries: weeklyReference, warnings: [] });
  it('preserves all categories, grouped cells and 15 rows', () => {
    expect(extracted.entries).toHaveLength(15);
    expect(extracted.entries.filter(e => e.date === '2026-09-29')).toHaveLength(3);
    expect(extracted.entries.filter(e => e.date === '2026-10-02').map(e => e.start_time)).toEqual(['18:00', '19:00']);
    expect(extracted.entries.filter(e => e.date === '2026-10-03')).toHaveLength(9);
    expect(extracted.entries[0].coaches).toEqual(['Dayron Porras', 'Jorge Aguilar']);
    expect(extracted.entries[0].start_time).toBe('17:20');
  });
  it('never converts convocatoria into event start or invents opponents', () => {
    const competition = extracted.entries[5];
    expect(competition.call_time).toBe('08:00');
    expect(competition.start_time).toBeNull();
    expect(competition.opponent_name).toBeNull();
    expect(validateScheduleEntry(competition).status).toBe('review');
    expect(validateScheduleEntry({ ...competition, type: 'MATCH' }).status).toBe('invalid');
    expect(validateScheduleEntry({ ...competition, type: 'OTHER' }).status).toBe('review');
  });
  it('preserves reprogramming note without changing the actual date', () => {
    expect(extracted.entries[14].date).toBe('2026-10-04');
    expect(extracted.entries[14].notes).toContain('23/08');
  });
});

describe('defensive extraction validation', () => {
  it('preserves both opponents and shared call times from the two match reference images', () => {
    const matches = [row({type:'MATCH',date:'2026-10-03',call_time:'08:00',start_time:'09:00',end_time:null,opponent_name:'Codea B'}), row({type:'MATCH',date:'2026-10-03',call_time:'08:00',start_time:'10:00',end_time:null,opponent_name:'Academia T&D Cartago'}), row({type:'MATCH',category:'U17 Femenino',date:'2026-10-04',call_time:'09:00',start_time:'10:00',end_time:null,opponent_name:'Astuvoli Turrialba',notes:'Reprogramado del 23/08/2026'}), row({type:'MATCH',category:'U17 Femenino',date:'2026-10-04',call_time:'09:00',start_time:'12:00',end_time:null,opponent_name:'AMR2 Turrialba',notes:'Reprogramado del 23/08/2026'})];
    const result = parseScheduleExtraction({week_start:null,week_end:null,entries:matches,warnings:[]});
    expect(result.entries.map(item => item.start_time)).toEqual(['09:00','10:00','10:00','12:00']);
    expect(result.entries.every(item => validateScheduleEntry(item).status === 'complete')).toBe(true);
    expect(result.entries[3].date).toBe('2026-10-04');
  });
  it('rejects impossible dates, inverted ranges and invalid times', () => {
    expect(isScheduleDate('2026-02-30')).toBe(false);
    expect(isScheduleDate('2028-02-29')).toBe(true);
    expect(validateScheduleEntry(row({ start_time: '18:50', end_time: '17:20' })).status).toBe('invalid');
    expect(validateScheduleEntry(row({ call_time: '18:00' })).status).toBe('invalid');
    expect(validateScheduleEntry(row({ start_time: '25:00' })).status).toBe('invalid');
  });
  it('requires manual category resolution regardless of OCR confidence', () => {
    expect(validateScheduleEntry(row({ confidence: 1 }), null).status).toBe('review');
  });
  it('matches only unique exact names or explicit aliases', () => {
    const categories = [{ id: 'one', name: 'U15 Femenino' }, { id: 'two', name: 'U19 Femenino' }];
    expect(matchScheduleCategory('U-15 Femenino', categories)).toBe('one');
    expect(matchScheduleCategory('U22-U19 Femenino', categories)).toBeNull();
    expect(matchScheduleCategory('Juvenil F', categories, [{ alias: 'Juvenil F', category_id: 'two' }])).toBe('two');
    expect(matchScheduleCategory('U15 Femenino', categories, [{ alias: 'U15 Femenino', category_id: 'two' }])).toBeNull();
  });
  it('rejects untyped extraction output and oversized extraction', () => {
    const base = { week_start: null, week_end: null, entries: [row()], warnings: [] };
    expect(() => parseScheduleExtraction({ ...base, entries: [{ ...row(), coaches: 'trainer' }] })).toThrow();
    expect(() => parseScheduleExtraction({ ...base, entries: [{ ...row(), date: '2026-02-30' }] })).toThrow();
    expect(() => parseScheduleExtraction({ ...base, entries: Array.from({ length: 101 }, () => row()) })).toThrow();
    expect(() => parseScheduleExtraction({ ...base, entries: [] })).toThrow();
    expect(() => parseScheduleExtraction({ ...base, week_start: '2026-10-04', week_end: '2026-09-28' })).toThrow();
  });
});
