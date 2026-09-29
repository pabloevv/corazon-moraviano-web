import { test, expect } from 'vitest';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { resolve } from 'node:path';

import { detectTable, normalizeRaster, type Rect } from './table';
import { recognizeSchedule } from './recognize';

test('actual Moravia weekly image: OCR, merged cells and all fifteen activities',async()=>{
  const {data,info}=await sharp(resolve('src/lib/ocr/fixtures/weekly-2026-09-28.jpg')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const raster={width:info.width,height:info.height,data};
  const layout=detectTable(raster);
  expect(layout.rows.length-1).toBe(15);
  const normalized=normalizeRaster(raster);
  const crop=async(rect:Rect)=>sharp(Buffer.from(normalized.data),{raw:{width:info.width,height:info.height,channels:4}}).extract({left:rect.x+3,top:rect.y+3,width:rect.width-6,height:rect.height-6}).resize((rect.width-6)*2,(rect.height-6)*2).extend({top:12,bottom:12,left:12,right:12,background:'white'}).png().toBuffer();
  const worker=await createWorker('spa',1,{langPath:resolve('node_modules/@tesseract.js-data/spa/4.0.0'),cacheMethod:'none',logger:()=>{}});
  try {
    const result=await recognizeSchedule(worker,layout,crop,raster,()=>{});

    expect(result.week_start).toBe('2026-09-28');expect(result.week_end).toBe('2026-10-04');
    expect(result.entries).toHaveLength(15);
    expect(result.entries.map(e=>e.date)).toEqual([...Array(3).fill('2026-09-29'),...Array(2).fill('2026-10-02'),...Array(9).fill('2026-10-03'),'2026-10-04']);
    expect(result.entries[0]).toMatchObject({category:'U15 Femenino',call_time:'17:15',start_time:'17:20',end_time:'18:50',type:'TRAINING'});
    expect(result.entries[0].coaches.join(' ')).toMatch(/Dayron Porras.*Jorge Aguilar/);
    expect(result.entries[3]).toMatchObject({start_time:'18:00',end_time:'20:00',type:'TRAINING'});
    expect(result.entries[4]).toMatchObject({start_time:'19:00',end_time:'20:50',type:'TRAINING'});
    expect(result.entries[5]).toMatchObject({category:'U15 Femenino',call_time:'08:00',start_time:null,opponent_name:null,type:'NEEDS_REVIEW'});
    expect(result.entries[5].venue).toMatch(/CTP.*Cañas.*Alajuela/);
    expect(result.entries[14]).toMatchObject({date:'2026-10-04',call_time:'09:00',start_time:null,type:'NEEDS_REVIEW'});
    expect(result.entries[8]).toMatchObject({start_time:'08:30',end_time:'11:30'});
    expect(JSON.stringify(result).length).toBeLessThan(262144);
    expect(result.entries.filter(e=>e.type==='TRAINING')).toHaveLength(13);
    expect(result.ocr.cells.some(c=>c.lastRow>c.firstRow&&c.column===0)).toBe(true);
    // Scaled copies still use detected geometry, never fixture coordinates.
    const scaled=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).resize({width:1200}).raw().toBuffer({resolveWithObject:true});
    expect(detectTable({width:scaled.info.width,height:scaled.info.height,data:scaled.data}).rows.length-1).toBe(15);
  }finally{await worker.terminate()}
},180000);
