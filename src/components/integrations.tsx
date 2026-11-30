'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Connection } from '@/lib/connector-proxy';
export function Integrations({endpoint}:{endpoint:string|null}){
 const router=useRouter();const [connections,setConnections]=useState<Connection[]|null>(null);const [error,setError]=useState('');const [status,setStatus]=useState('');const [confirm,setConfirm]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const load=useCallback(async(signal?:AbortSignal)=>{
  const r=await fetch('/api/connectors/connections',{cache:'no-store',signal});
  if(r.status===401){router.replace('/login?next='+encodeURIComponent('/integraciones'));return;}
  const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudieron consultar las conexiones.');
  if(!Array.isArray(d.connections))throw new Error('Respuesta de conexiones no válida.');
  setConnections(d.connections);
 },[router]);
 useEffect(()=>{const c=new AbortController();Promise.resolve().then(()=>load(c.signal)).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'No se pudieron consultar las conexiones.');});return()=>c.abort();},[load]);
 async function revoke(id:string){setBusy(true);setError('');setStatus('');try{
  const r=await fetch('/api/connectors/connections/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});
  if(r.status===401){router.replace('/login?next='+encodeURIComponent('/integraciones'));return;}
  if(r.status!==204){const d=await r.json().catch(()=>({}));throw new Error(d.error||'No se pudo revocar el acceso.');}
  setConfirm(null);setStatus('Acceso revocado.');setConnections(null);await load();
 }catch(e){setError(e instanceof Error?e.message:'No se pudo revocar el acceso.');}finally{setBusy(false);}}
 async function copy(){try{if(endpoint){await navigator.clipboard.writeText(endpoint);setStatus('URL copiada');}}catch{setStatus('No se pudo copiar. Selecciona y copia la URL manualmente.');}}
 return <><header className="header container"><Link className="brand" href="/">ritnave<span>·</span></Link><nav aria-label="Principal"><Link href="/estudio">Estudio</Link><Link href="/login?next=%2Fintegraciones">Cambiar cuenta</Link></nav></header><main className="container studio connector"><p className="eyebrow">INTEGRACIONES</p><h1>Conecta tu audio con Claude</h1><section className="card"><h2>Añade el conector remoto</h2>
 <p>Esto no instala una extensión ni añade automáticamente herramientas a Claude. La disponibilidad de conectores depende de tu plan y de las políticas de tu organización.</p>
 {endpoint?<><label>URL remota MCP<input aria-label="URL remota MCP" readOnly value={endpoint} onFocus={e=>e.target.select()}/></label><button className="secondary" onClick={copy}>Copiar URL</button></>:<p role="alert">El servicio MCP no está configurado. No hay una URL disponible.</p>}
 <ol><li>Abre la configuración de Claude y busca Conectores.</li><li>Añade un conector personalizado con esta URL remota MCP.</li><li>Conecta e inicia sesión con tu cuenta de Ritnave; revisa y autoriza los permisos.</li></ol>
 <p>Tu cuenta de Ritnave identifica los trabajos y permisos, no tu correo de Claude. Claude puede pedir confirmación adicional para usar herramientas. No compartas contraseñas ni tokens en el chat.</p></section>
 <section className="card" style={{marginTop:24}}><h2>Conexiones autorizadas</h2><p>Solo se muestran las conexiones de la cuenta actual de Ritnave. Revocar impide el acceso futuro; no elimina los trabajos ya creados.</p>
 {error&&<p role="alert" className="notice error">{error}</p>}{status&&<p role="status">{status}</p>}
 {!error&&connections===null&&<p role="status">Consultando conexiones…</p>}{!error&&connections?.length===0&&<p>No tienes conexiones autorizadas.</p>}
 {connections?.map(c=><article className="connector-connection" key={c.id}><h3>{c.client_name}</h3><p>Permisos: {c.scopes.join(', ')}</p><p>Autorizada: {new Date(c.created_at).toLocaleString('es')} · Caduca: {new Date(c.expires_at).toLocaleString('es')}</p>
 {confirm===c.id?<div role="group" aria-label="Confirmar revocación"><p>¿Revocar el acceso a {c.client_name}?</p><button className="primary" disabled={busy} onClick={()=>void revoke(c.id)}>Confirmar revocación</button>{' '}<button className="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Cancelar</button></div>:<button className="secondary" disabled={busy} onClick={()=>setConfirm(c.id)}>Revocar acceso a {c.client_name}</button>}</article>)}
 {error&&<button className="secondary" disabled={busy} onClick={()=>{setError('');setConnections(null);void load().catch(e=>setError(e instanceof Error?e.message:'No se pudieron consultar las conexiones.'));}}>Volver a consultar</button>}
 </section></main></>;
}
