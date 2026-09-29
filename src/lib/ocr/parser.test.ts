import {expect,test} from 'vitest';
import {parseTimes,parseWeek} from './parser';
test('explicit OCR time glyph rules preserve AM/PM and do not infer absent times',()=>{
  expect(parseTimes('5:20pm a 6:s0pm')).toEqual(['17:20','18:50']);
  expect(parseTimes('7:00am a 8:30arm')).toEqual(['07:00','08:30']);
  expect(parseTimes('8:30ama 11:30am')).toEqual(['08:30','11:30']);
  expect(parseTimes('8:00')).toEqual([]);
  expect(parseTimes('13:00pm')).toEqual([]);
});
test('week year comes from image, including explicit new-year span',()=>{
  expect(parseWeek('Del 28 Setiembre al 04 Octubre, 2026')).toEqual(['2026-09-28','2026-10-04']);
  expect(parseWeek('Del 28 Diciembre al 03 Enero, 2027')).toEqual(['2026-12-28','2027-01-03']);
  expect(parseWeek('Del 28 Setiembre al 04 Octubre')).toEqual([null,null]);
});
