import { createWorker } from 'tesseract.js';
import { detectTable, normalizeRaster, type Raster, type Rect } from './table';
import { recognizeSchedule } from './recognize';
export type Corners = [[number,number],[number,number],[number,number],[number,number]];

/** Four corners in source percentages; bilinear resampling rectifies mild photographed-page distortion. */
function rectify(source:Raster,corners:Corners):Raster {
  const points=corners.map(([x,y])=>[x*source.width/100,y*source.height/100]);
  const [a,b,c,d]=points;
  const cross=(p:number[],q:number[],r:number[])=>(q[0]-p[0])*(r[1]-q[1])-(q[1]-p[1])*(r[0]-q[0]);
  if(points.some(p=>p.some((v,i)=>v<0||v> (i?source.height:source.width)))||points.some((p,i)=>cross(p,points[(i+1)%4],points[(i+2)%4])<=0))throw new Error('Las esquinas deben formar un cuadrilátero: superior izquierda, superior derecha, inferior derecha, inferior izquierda.');
  const distance=(p:number[],q:number[])=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  const width=Math.round(Math.max(distance(a,b),distance(d,c))),height=Math.round(Math.max(distance(a,d),distance(b,c)));
  // Projective homography from unit square to the selected quadrilateral.
  const dx1=b[0]-c[0],dx2=d[0]-c[0],dx3=a[0]-b[0]+c[0]-d[0];
  const dy1=b[1]-c[1],dy2=d[1]-c[1],dy3=a[1]-b[1]+c[1]-d[1];
  const det=dx1*dy2-dx2*dy1;
  const g=det?(dx3*dy2-dx2*dy3)/det:0,h=det?(dx1*dy3-dx3*dy1)/det:0;
  const aa=b[0]-a[0]+g*b[0],bb=d[0]-a[0]+h*d[0],dd=b[1]-a[1]+g*b[1],ee=d[1]-a[1]+h*d[1];
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const u=x/(width-1),v=y/(height-1),den=g*u+h*v+1;
    const sx=Math.max(0,Math.min(source.width-1,(aa*u+bb*v+a[0])/den)),sy=Math.max(0,Math.min(source.height-1,(dd*u+ee*v+a[1])/den));
    const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
    for(let k=0;k<3;k++)data[(y*width+x)*4+k]=[0,1].reduce((sum,j)=>sum+[0,1].reduce((s,i)=>s+source.data[(Math.min(source.height-1,iy+j)*source.width+Math.min(source.width-1,ix+i))*4+k]*(i?fx:1-fx)*(j?fy:1-fy),0),0);
    data[(y*width+x)*4+3]=255;
  }
  return {width,height,data};
}
export async function extractSchedule(file:File,progress:(message:string)=>void,signal:AbortSignal,corners?:Corners) {
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width<800||bitmap.height<400)throw new Error('Resolución insuficiente. Usá una imagen de al menos 800 × 400 píxeles.');
    if(bitmap.width*bitmap.height>20_000_000)throw new Error('Imagen demasiado grande. Reducila a un máximo de 20 megapíxeles.');
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,2400/bitmap.width);canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
    const context=canvas.getContext('2d',{willReadFrequently:true})!;context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let raster:Raster=context.getImageData(0,0,canvas.width,canvas.height);
    if(corners)raster=rectify(raster,corners);
    progress('Detectando columnas y celdas combinadas…');
    const layout=detectTable(raster);
    raster=normalizeRaster(raster);canvas.width=raster.width;canvas.height=raster.height;
    context.putImageData(new ImageData(new Uint8ClampedArray(raster.data),raster.width,raster.height),0,0);
    const crop=async(rect:Rect)=>{
      const inset=3,out=document.createElement('canvas');
      out.width=Math.round((rect.width-2*inset)*2)+24;out.height=Math.round((rect.height-2*inset)*2)+24;
      const ctx=out.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);
      ctx.drawImage(canvas,rect.x+inset,rect.y+inset,rect.width-2*inset,rect.height-2*inset,12,12,out.width-24,out.height-24);
      return out;
    };
    signal.throwIfAborted();progress('Cargando OCR local (primera vez: descarga de recursos)…');
    const base=new URL(`${import.meta.env.BASE_URL}ocr/v1/`,location.href).href;
    const worker=await createWorker('spa',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,workerBlobURL:false,logger:()=>{}});
    const cancel=()=>{void worker.terminate()};signal.addEventListener('abort',cancel,{once:true});
    try {signal.throwIfAborted();return await recognizeSchedule(worker,layout,crop,raster,progress,signal)}
    finally {signal.removeEventListener('abort',cancel);await worker.terminate()}
  } finally {bitmap.close()}
}
