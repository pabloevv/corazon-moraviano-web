import { isScheduleDate, parseScheduleExtraction, type ExtractedSchedule, type ExtractedScheduleEntry } from '../scheduleImport';
import type { Cell, Layout, Rect } from './table';
export type RecognizedCell = Cell & { text: string; confidence: number };
export type OCREvidence = { template: string; width: number; height: number; header: { rect: Rect; text: string }; cells: RecognizedCell[] };
const clean = (text: string) => text.replace(/\s+/g,' ').trim();
const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export function parseWeek(text: string): [string|null,string|null] {
  const normalized = clean(text).toLowerCase().replace(/setiembre/g,'septiembre');
  const pairs = [...normalized.matchAll(/(\d{1,2})\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)/g)];
  const year = normalized.match(/\b(20\d{2})\b/)?.[1];
  if(pairs.length<2||!year) return [null,null];
  const startMonth=months.indexOf(pairs[0][2])+1,endMonth=months.indexOf(pairs[1][2])+1;
  const make=(day:string,month:number,y:number)=>`${y}-${String(month).padStart(2,'0')}-${day.padStart(2,'0')}`;
  const start=make(pairs[0][1],startMonth,Number(year)-(startMonth>endMonth?1:0)),end=make(pairs[1][1],endMonth,Number(year));
  return isScheduleDate(start)&&isScheduleDate(end)?[start,end]:[null,null];
}
export function parseTimes(text: string): string[] {
  const result: string[]=[];
  // Explicit glyph rules only inside a time token. Original OCR remains in cell evidence.
  const normalized=clean(text).toLowerCase().replace(/[.]/g,'').replace(/(\d{1,2}\s*[:;]\s*)([\dosil]{2})(\s*[ap]r?m)/g,(_,prefix,minutes,suffix)=>prefix+minutes.replace(/[osil]/g,(c:string)=>({o:'0',s:'5',i:'1',l:'1'})[c])+suffix.replace('rm','m'));
  for(const match of normalized.matchAll(/\b(\d{1,2})\s*[:;]\s*(\d{2})\s*([ap])\s*m(?=\s|a\s*\d|$)/g)) {
    const h=Number(match[1]),m=Number(match[2]);
    if(h>=1&&h<=12&&m<=59)result.push(`${String(h%12+(match[3]==='p'?12:0)).padStart(2,'0')}:${match[2]}`);
  }
  return result;
}
function rowDate(text:string,start:string|null,end:string|null) {
  const match=text.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if(!match||!start||!end)return null;
  const candidates=[...new Set([start.slice(0,4),end.slice(0,4)])].map(year=>`${year}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`).filter(date=>isScheduleDate(date)&&date>=start&&date<=end);
  return candidates.length===1?candidates[0]:null;
}
export function parseWeeklyLayout(layout: Layout, header: string, cells: RecognizedCell[]): ExtractedSchedule {
  const [week_start,week_end]=parseWeek(header);
  const warnings:string[]=[];
  if(!week_start) warnings.push('No se pudo leer el rango semanal. Completá las fechas contra la imagen.');
  const entries:ExtractedScheduleEntry[]=layout.rows.slice(0,-1).map((_,row)=>{
    const rowCells=Array.from({length:8},(__,column)=>cells.find(c=>c.column===column&&c.firstRow<=row&&c.lastRow>=row));
    const [day,call,time,venue,category,notes,coach,uniform]=rowCells.map(c=>clean(c?.text||''));
    let times=parseTimes(time);const date=rowDate(day,week_start,week_end);
    if((time.match(/[:;]/g)||[]).length>=2&&times.length<2){times=[];warnings.push(`Fila ${row+1}: rango horario ilegible; completá inicio y fin contra el original.`)}
    const training=/entrenamiento/i.test(notes), competition=/camp\.?|campeonato|torneo|reprog/i.test(notes);
    const normalizedVenue=venue.replace(/([$+£*])(?=\s*\d)/g,'#');
    const court=normalizedVenue.match(/(?:gimnasio|cancha(?:\s+techada)?\s*(?:#?\s*\d+(?:\s*y\s*#?\s*\d+)?)?)/i)?.[0]||null;
    // Category text remains authoritative. Only explicit OCR glyph normalization, never an invented group.
    const normalizedCategory=category.replace(/\bU[Il]([3579])\b/g,'U1$1').replace(/\bU1S\b/g,'U15');
    return {type:training?'TRAINING':'NEEDS_REVIEW',category:normalizedCategory||null,date,call_time:parseTimes(call)[0]||null,start_time:times[0]||null,end_time:times[1]||null,venue:normalizedVenue||null,court,
      coaches:coach.split(/\s+y\s+|,|(?=Prof\.)/i).map(s=>s.replace(/^Prof\.?\s*/i,'').trim()).filter(Boolean),notes:notes||null,uniform:uniform||null,competition:competition?notes:null,opponent_name:null,
      confidence:Math.min(...rowCells.filter(c=>c?.text.trim()).map(c=>c!.confidence))/100};
  });
  warnings.push('OCR local: compará categorías, horas y nombres con la imagen. Las competiciones sin rival o inicio requieren confirmación.');
  return parseScheduleExtraction({week_start,week_end,entries,warnings});
}
