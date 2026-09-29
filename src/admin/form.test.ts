import { describe, expect, it } from 'vitest';
import { sections } from './config';
import { fromCostaRicaInput, initialValues, serializeValues, toCostaRicaInput, validateImage, validateValues } from './form';

describe('admin content integrity', () => {
  const matchSection = sections.find(item => item.key === 'matches')!;
  const match = (extra: Record<string,string> = {}) => ({...initialValues(matchSection),opponent_name:'Codea B',match_date:'2026-10-03T09:00',...extra});
  it('rejects nonexistent civil dates and round trips leap days independently of device timezone', () => {
    expect(() => fromCostaRicaInput('2026-02-30T09:00')).toThrow();
    expect(toCostaRicaInput(fromCostaRicaInput('2028-02-29T23:59'))).toBe('2028-02-29T23:59');
  });
  it('allows scoreless scheduled home and away matches, with mutually exclusive venues', () => {
    const values = match({home_or_away:'away',external_venue_id:'external',venue_id:'club'});
    expect(validateValues(matchSection,values)).toEqual({});
    expect(serializeValues(matchSection,values)).toMatchObject({external_venue_id:'external',venue_id:null,our_score:null,opponent_score:null});
    expect(serializeValues(matchSection,{...values,home_or_away:'home'})).toMatchObject({external_venue_id:null,venue_id:'club'});
  });
  it('rejects ties, impossible set totals, and results on a scheduled match', () => {
    for (const extra of [{status:'finished',our_score:'3',opponent_score:'3'},{status:'finished',our_score:'2',opponent_score:'0'},{status:'scheduled',our_score:'0',opponent_score:'0'},{status:'live',our_score:'3',opponent_score:'1'}]) expect(Object.keys(validateValues(matchSection,match(extra))).length).toBeGreaterThan(0);
    expect(validateValues(matchSection,match({status:'finished',best_of:'3',our_score:'2',opponent_score:'1'}))).toEqual({});
  });
  it('validates complete set points including deciding set and score agreement', () => {
    const values = match({status:'finished',best_of:'3',our_score:'2',opponent_score:'1',set_scores:JSON.stringify([{ours:25,theirs:20},{ours:24,theirs:26},{ours:15,theirs:13}])});
    expect(validateValues(matchSection,values)).toEqual({});
    expect(validateValues(matchSection,{...values,set_scores:JSON.stringify([{ours:25,theirs:24}])}).set_scores).toBeTruthy();
    expect(validateValues(matchSection,{...values,opponent_score:'0'}).set_scores).toBeTruthy();
  });
  it('rejects mislabeled, empty and oversized image uploads', async () => {
    await expect(validateImage(new File(['text'],'image.png',{type:'image/png'}))).rejects.toThrow();
    await expect(validateImage(new File([],'image.webp',{type:'image/webp'}))).rejects.toThrow();
    await expect(validateImage(new File([new Uint8Array(5*1024*1024+1)],'image.jpg',{type:'image/jpeg'}))).rejects.toThrow();
    await expect(validateImage(new File([new Uint8Array([137,80,78,71,13,10,26,10])],'image.png',{type:'image/png'}))).resolves.toBe('png');
  });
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
