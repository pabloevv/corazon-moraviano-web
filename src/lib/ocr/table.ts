export type Raster = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export type Rect = { x: number; y: number; width: number; height: number };
export type Cell = Rect & { id: string; column: number; firstRow: number; lastRow: number };
export type Layout = { rails: number[]; rows: number[]; cells: Cell[]; header: Rect };
export const weeklyTemplate = {
  id: 'moravia-weekly-v1',
  columns: ['date', 'call', 'time', 'venue', 'category', 'notes', 'coaches', 'uniform'],
  anchorColumn: 4, minimumRailHeight: .48,
} as const;

function groups(values: number[], gap = 2) {
  const result: number[][] = [];
  for (const value of values) {
    if (!result.length || value - result[result.length - 1].at(-1)! > gap) result.push([]);
    result[result.length - 1].push(value);
  }
  return result.map(group => Math.round((group[0] + group.at(-1)!) / 2));
}
export function detectTable(image: Raster, template = weeklyTemplate): Layout {
  const { width: w, height: h, data } = image;
  const dark = (x: number, y: number) => Math.max(data[(y*w+x)*4], data[(y*w+x)*4+1], data[(y*w+x)*4+2]) < 175;
  const rails = groups(Array.from({ length: w }, (_, x) => x).filter(x => {
    let count = 0; for (let y = 0; y < h; y++) if (dark(x,y)) count++;
    return count > h * template.minimumRailHeight;
  }));
  if (rails.length !== template.columns.length + 1) throw new Error('No se reconocen las 8 columnas del horario semanal. Usá una captura completa y recta de la tabla; podés corregir la perspectiva antes de analizar.');
  const boundaries = rails.slice(0,-1).map((left, i) => {
    const right = rails[i+1], inset = Math.max(3, Math.round((right-left)*.02));
    return groups(Array.from({ length: h }, (_, y) => y).filter(y => {
      let count = 0; for(let x=left+inset;x<right-inset;x++) if(dark(x,y)) count++;
      return count / (right-left-2*inset) > .76;
    }));
  });
  // The legend has unrelated horizontal rules. Only common rules across every column define the table header.
  const common = boundaries[0].filter(y => boundaries.every(column => column.some(v => Math.abs(v-y)<=3)));
  if(common.length < 3) throw new Error('No se detectaron los bordes de la tabla. Mejorá contraste o corregí la perspectiva.');
  const headerIndex = common.findIndex((y,i) => common[i+1]-y > 12 && common[i+1]-y < h*.09);
  if(headerIndex<0) throw new Error("No se detectó el encabezado de la tabla.");
  const top = common[headerIndex], headerBottom = common[headerIndex+1];
  const rows = boundaries[template.anchorColumn].filter(y => y >= headerBottom-2);
  if(rows.length < 2 || rows.length > 101) throw new Error('No se pudieron separar las filas de categorías.');
  const cells: Cell[] = [];
  boundaries.forEach((cuts, column) => {
    const valid = cuts.filter(y => y >= headerBottom-2);
    for(let i=0;i<valid.length-1;i++) {
      const y=valid[i], bottom=valid[i+1];
      const included=rows.slice(0,-1).map((r,index)=>({index,mid:(r+rows[index+1])/2})).filter(r=>r.mid>y&&r.mid<bottom);
      if(!included.length) continue;
      cells.push({id:`${column}:${i}`, column, x:rails[column], y, width:rails[column+1]-rails[column],height:bottom-y, firstRow:included[0].index,lastRow:included.at(-1)!.index});
    }
  });
  if (cells.some(c=>c.height<10) || rows.slice(0,-1).some((_,r)=>boundaries.some((__,col)=>!cells.some(c=>c.column===col&&c.firstRow<=r&&c.lastRow>=r)))) throw new Error('Celdas incompletas: revisá recorte y bordes de la imagen.');
  return { rails, rows, cells, header:{x:rails[0],y:0,width:rails.at(-1)!-rails[0],height:top} };
}

/** Remove colored backgrounds without erasing black text; used by both browser and real-image tests. */
export function normalizeRaster(image: Raster): Raster {
  const data = new Uint8ClampedArray(image.data.length);
  for(let i=0;i<data.length;i+=4) {
    const max=Math.max(image.data[i],image.data[i+1],image.data[i+2]);
    const gray=Math.max(0,Math.min(255,(max-70)*255/130));
    data[i]=data[i+1]=data[i+2]=gray;data[i+3]=255;
  }
  return {width:image.width,height:image.height,data};
}

