import { PSM, type Worker, type ImageLike } from 'tesseract.js';
import { weeklyTemplate, type Layout, type Rect } from './table';
import { parseWeeklyLayout, type RecognizedCell, type OCREvidence } from './parser';

/** The crop adapter keeps exactly the same geometry/parser in browser and image regression tests. */
export async function recognizeSchedule(worker: Worker, layout: Layout, crop:(rect:Rect)=>Promise<ImageLike>, dimensions:{width:number;height:number}, progress:(message:string)=>void, signal?:AbortSignal) {
  await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,user_defined_dpi:'300'});
  signal?.throwIfAborted();
  progress('Leyendo semana y leyenda…');
  const header=await worker.recognize(await crop(layout.header));
  const cells:RecognizedCell[]=[];
  for(const cell of layout.cells) {
    signal?.throwIfAborted();
    progress(`Leyendo celdas: ${cells.length+1}/${layout.cells.length}…`);
    const {data}=await worker.recognize(await crop(cell));
    cells.push({...cell,text:data.text.trim(),confidence:Math.max(0,Math.min(100,data.confidence))});
  }
  const extraction=parseWeeklyLayout(layout,header.data.text,cells);
  const evidence:OCREvidence={template:weeklyTemplate.id,width:dimensions.width,height:dimensions.height,header:{rect:layout.header,text:header.data.text},cells};
  return {...extraction,ocr:evidence};
}
