import { useCallback, useEffect, useState } from 'react';
import { Check, LoaderCircle, RefreshCw, ShieldCheck, ShieldX } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { describeError } from './form';
import { ConfirmDialog } from './components';
import type { SectionGuide } from './walkthrough';
export const accessGuide: SectionGuide = {
  id: 'access', title: 'Administradores', active: true,
  description: 'Administrá las solicitudes de acceso al panel. Solo las cuentas aprobadas pueden gestionar el club.',
  actions: ['La persona crea su cuenta, confirma su correo e ingresa para solicitar acceso.', 'Revisá el correo de la solicitud y aprobá únicamente a quienes deban administrar el club.', 'La persona aprobada puede ingresar al panel. Usá Actualizar para consultar solicitudes recientes.', 'Para retirar un acceso, usá la acción correspondiente y confirmá. No podés retirarte tu propio acceso; la cuenta propietaria está protegida.'],
};

type Request = { user_id: string; email: string; requested_at: string; approved_at: string | null };

export default function Access({ currentUserId }: { currentUserId: string }) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<Request | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError('');
    const { data, error } = await supabase.from('admin_requests').select('user_id,email,requested_at,approved_at').order('requested_at', { ascending: false }).limit(200);
    if (error) setError(describeError(error)); else setRequests((data || []) as Request[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const changeAccess = async (request: Request) => {
    if (!supabase || request.user_id === currentUserId) return;
    setBusy(request.user_id); setError(''); setMessage('');
    const { error } = await supabase.rpc(request.approved_at ? 'revoke_admin_access' : 'approve_admin_request', { target_user_id: request.user_id });
    if (error) setError(describeError(error));
    else { setConfirmRevoke(null); setMessage(request.approved_at ? 'Acceso retirado.' : 'Cuenta aprobada. Ya puede ingresar al panel.'); await load(); }
    setBusy(null);
  };

  return <>
    <div data-admin-tour="section-access" className="admin-page-head"><div><p className="admin-kicker">ADVCM / SEGURIDAD</p><h1>Administradores</h1><p>Revisá solicitudes de cuentas con correo confirmado. Solo otra cuenta administradora puede aprobarlas.</p></div><button className="admin-btn admin-btn--ghost" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16}/> Actualizar</button></div>
    {error && <p className="admin-notice" role="alert">{error}</p>}{message && <p className="admin-flash" role="status">{message}</p>}
    <div className="admin-list"><div className="admin-list__top"><h2>Solicitudes <span>{requests.filter(request => !request.approved_at).length} pendientes</span></h2></div>
      {loading ? <div className="admin-empty" role="status"><LoaderCircle className="spin"/> Cargando cuentas…</div> : requests.length ? <div className="admin-rows">{requests.map(request => <div className="admin-row" key={request.user_id}><div className="admin-row__main"><strong>{request.email}</strong><span>{request.approved_at ? 'Administrador' : 'Pendiente de aprobación'} · Solicitud {new Date(request.requested_at).toLocaleDateString('es-CR')}</span></div><div className="admin-row__actions">{request.user_id !== currentUserId && <button type="button" className={request.approved_at ? 'danger' : ''} onClick={() => request.approved_at ? setConfirmRevoke(request) : void changeAccess(request)} disabled={busy !== null}>{request.approved_at ? <><ShieldX size={15}/> Quitar acceso</> : <><ShieldCheck size={15}/> Aprobar</>}</button>}{request.user_id === currentUserId && <span><Check size={15}/> Tu cuenta</span>}</div></div>)}</div> : <div className="admin-empty"><p>No hay solicitudes todavía. La persona debe crear cuenta en /admin y confirmar su correo.</p></div>}
    </div>
    {confirmRevoke && <ConfirmDialog title="¿Quitar acceso?" message={confirmRevoke.email + ' dejará de poder administrar el sitio. Podés aprobar la cuenta nuevamente después.'} onConfirm={() => void changeAccess(confirmRevoke)} onCancel={() => setConfirmRevoke(null)} busy={busy !== null}/>}
  </>;
}
