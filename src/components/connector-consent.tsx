'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
type Details={account:string;client_name:string;scopes:string[];expires_at:string};
const permissions:Record<string,string>={'jobs:read':'Consultar tus trabajos y descargar sus pistas.','jobs:write':'Enviar audio y crear trabajos de separación (puede consumir recursos).'};
export function ConnectorConsent({requestId}:{requestId:string|null}) {
 const router=useRouter();const [details,setDetails]=useState<Details|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [expired,setExpired]=useState(false);
 useEffect(()=>{
  if(!requestId)return;
  const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
  fetch('/api/connectors/requests/'+requestId,{cache:'no-store',signal:c.signal}).then(async r=>{
   if(r.status===401){router.replace('/login?next='+encodeURIComponent('/conectar/claude?request_id='+requestId));return;}
   const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudo consultar la solicitud.');
   setDetails(d);const remaining=Date.parse(d.expires_at)-Date.now();setExpired(remaining<=0);if(remaining>0)timer=setTimeout(()=>setExpired(true),Math.min(remaining,2147483647));
  }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'No se pudo consultar la solicitud.');});
  return()=>{c.abort();clearTimeout(timer);};
 },[requestId,router]);
 const known=details&&details.scopes.length>0&&details.scopes.every(s=>Object.hasOwn(permissions,s));
 return <main className="auth card connector"><p className="eyebrow">CONEXIÓN REMOTA MCP</p><h1>Autoriza la conexión</h1><p>Comprueba la cuenta y los permisos antes de continuar. El nombre del cliente lo declara la aplicación; no verifica su identidad.</p>
 {!requestId?<p role="alert">Solicitud no válida. Inicia la conexión desde Claude.</p>:error?<p role="alert" className="notice error">{error}</p>:!details?<p role="status">Consultando solicitud…</p>:<>
 <h2>{details.client_name}</h2><p>Cuenta de Ritnave: <strong>{details.account}</strong></p><p>Esta es tu cuenta de Ritnave, no tu correo de Claude. La conexión conserva esta identidad aunque cambies de sesión en la web.</p>
 <ul>{details.scopes.map(s=><li key={s}><code>{s}</code><p>{Object.hasOwn(permissions,s)?permissions[s]:'Permiso desconocido: no se puede autorizar.'}</p></li>)}</ul>
 <p>Caduca: {new Date(details.expires_at).toLocaleString('es')}</p>{expired&&<p role="alert">Esta solicitud ha caducado. Inicia de nuevo la conexión desde Claude.</p>}
 {!known&&<p role="alert">La solicitud contiene permisos no compatibles.</p>}
 <form method="post" action={'/api/connectors/requests/'+requestId+'/approve'} onSubmit={e=>{if(busy){e.preventDefault();return;}setBusy(true);}}>
 <input type="hidden" name="account" value={details.account}/>
 <button className="primary" disabled={busy||expired||!known}>Autorizar acceso</button>{' '}
 <button className="secondary" formAction={'/api/connectors/requests/'+requestId+'/deny'} disabled={busy||expired}>Denegar</button>
 </form><p className="small">Puedes revocar el acceso en Integraciones. Autorizar no envía audio ni inicia trabajos por sí solo.</p></>}
 <div className="auth-links"><Link href="/integraciones">Integraciones</Link><Link href="/estudio">Volver al estudio</Link></div></main>;
}
