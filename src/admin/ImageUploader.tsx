import { useEffect, useId, useRef, useState } from 'react';
import { Crop, ImagePlus, LoaderCircle, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { describeError, validateImage } from './form';

export type ImageKind = 'crest' | 'portrait' | 'cover';
export default function ImageUploader({ value, onChange, sectionKey, kind = 'cover', onUploaded, onBusy, onPending }: { value: string; onChange: (value: string) => void; sectionKey: string; kind?: ImageKind; onUploaded: (path: string) => void; onBusy: (busy: boolean) => void; onPending: (pending: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ratio, setRatio] = useState('original');
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50), [y, setY] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [broken, setBroken] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploadId = useId();
  useEffect(() => { setBroken(false); }, [value]);
  useEffect(() => { onPending(Boolean(file)); }, [file, onPending]);
  useEffect(() => { if (!file) { setSource(''); return; } const url = URL.createObjectURL(file); setSource(url); return () => URL.revokeObjectURL(url); }, [file]);
  useEffect(() => {
    setImageReady(false);
    if (!source || !canvas.current) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active || !canvas.current) return;
      if (image.naturalWidth * image.naturalHeight > 40_000_000) { setError('Imagen demasiado grande. Usá una imagen de hasta 40 megapíxeles.'); setFile(null); return; }
      const aspect = ratio === 'original' ? image.width / image.height : Number(ratio);
      let width = Math.min(image.width, image.height * aspect) / zoom;
      const height = width / aspect;
      const sx = (image.width - width) * x / 100, sy = (image.height - height) * y / 100;
      const max = kind === 'crest' ? 800 : kind === 'portrait' ? 1080 : 1600;
      const scale = Math.min(1, max / Math.max(width, height));
      const target = canvas.current; target.width = Math.max(1, Math.round(width * scale)); target.height = Math.max(1, Math.round(height * scale));
      target.getContext('2d')?.drawImage(image, sx, sy, width, height, 0, 0, target.width, target.height);
      setImageReady(true);
    };
    image.onerror = () => { if (active) setError('No se pudo abrir la imagen.'); };
    image.src = source;
    return () => { active = false; };
  }, [source, ratio, zoom, x, y, kind]);
  const choose = async (selected?: File) => {
    if (!selected || busy) return;
    setError('');
    try { await validateImage(selected); setFile(selected); setRatio('original'); setZoom(1); setX(50); setY(50); }
    catch (e) { setError(describeError(e)); }
    if (input.current) input.current.value = '';
  };
  const upload = async () => {
    if (!canvas.current || !file || !supabase || busy || !imageReady) return;
    setBusy(true); onBusy(true); setError('');
    try {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.current!.toBlob(value => value ? resolve(value) : reject(new Error('No se pudo preparar la imagen.')), 'image/webp', 0.84));
      if (blob.size > 1024 * 1024) throw new Error('La imagen optimizada supera 1 MB. Recortá o elegí una imagen menor.');
      const prefixes: Record<string,string> = { matches:'opponents',staff_members:'staff',site_settings:'club',categories:'categories',events:'events',news:'news',sponsors:'sponsors',social_posts:'social' };
      const path = `${prefixes[sectionKey] || 'club'}/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage.from('club-media').upload(path, blob, { contentType:'image/webp', cacheControl:'31536000', upsert:false });
      if (error) throw error;
      onUploaded(path); onChange(supabase.storage.from('club-media').getPublicUrl(path).data.publicUrl); setFile(null);
    } catch (e) { setError(describeError(e)); }
    finally { setBusy(false); onBusy(false); }
  };
  return <div className={`admin-media admin-media--${kind} ${dragging ? 'admin-media--dragging' : ''}`} onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); void choose(e.dataTransfer.files[0]); }}>
    {file ? <div className="admin-media__edit"><canvas ref={canvas} aria-label="Vista previa del recorte"/><small>{file.name} · {(file.size / 1024).toFixed(0)} KB</small><label className="admin-media__adjust"><Crop size={14}/> Encuadre<select value={ratio} onChange={e => setRatio(e.target.value)} disabled={busy}><option value="original">Imagen completa</option><option value="1">Cuadrado</option><option value="0.8">Retrato 4:5</option><option value="1.7777777778">Portada 16:9</option></select></label><div className="admin-media__sliders"><label>Acercar<input type="range" min="1" max="3" step="0.05" value={zoom} onChange={e => setZoom(Number(e.target.value))} disabled={busy}/></label><label>Horizontal<input type="range" min="0" max="100" value={x} onChange={e => setX(Number(e.target.value))} disabled={busy}/></label><label>Vertical<input type="range" min="0" max="100" value={y} onChange={e => setY(Number(e.target.value))} disabled={busy}/></label></div><div className="admin-media__actions"><button type="button" className="admin-btn admin-btn--primary" disabled={busy || !imageReady} onClick={() => void upload()}>{busy ? <LoaderCircle className="spin" size={15}/> : <ImagePlus size={15}/>} Usar imagen</button><button type="button" className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => setFile(null)}>Descartar</button></div><small>Aplicá «Usar imagen» antes de guardar el formulario.</small></div> : <><div className="admin-media__preview">{value && !broken ? <img src={value} alt="Vista previa de la imagen" onError={() => setBroken(true)}/> : <><ImagePlus size={28}/><span>{broken ? 'No se pudo cargar la imagen' : 'Sin imagen'}</span></>}</div><div><strong>{value ? 'Reemplazar imagen' : 'Agregar imagen'}</strong><p>Arrastrá aquí o seleccioná un archivo.</p><button type="button" className="admin-btn admin-btn--ghost" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={15}/> Elegir imagen</button><input ref={input} id={uploadId} hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={e => void choose(e.target.files?.[0])}/>{value && <button type="button" className="admin-btn admin-btn--ghost" onClick={() => onChange('')}><Trash2 size={15}/> Quitar</button>}<small>JPG, PNG, WebP o AVIF · hasta 5 MB. Se optimiza a WebP, máximo 1 MB.</small></div></>}
    {error && <p className="admin-field__error" role="alert">{error}</p>}
  </div>;
}
