import type { ProxyDeps } from './proxy';
import { safeCallback } from './connector-safety';
const opaque=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(v);
export type Connection={id:string;client_name:string;scopes:string[];created_at:string;expires_at:string};
function detail(value:unknown):value is {client_name:string;scopes:string[];expires_at:string} {
 if(!value||typeof value!=='object')return false;
 const d=value as Record<string,unknown>;
 return typeof d.client_name==='string'&&d.client_name.length>0&&d.client_name.length<=200&&Array.isArray(d.scopes)&&d.scopes.length<=30&&d.scopes.every(s=>typeof s==='string'&&s.length<=100)&&typeof d.expires_at==='string'&&Number.isFinite(Date.parse(d.expires_at));
}
export function makeConnectorProxy(deps:ProxyDeps) {
 return async(request:Request,path:string[]):Promise<Response>=>{
  let cookie:string|undefined;
  const headers=()=>new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})});
  const fail=(status:number,retryAfter?:string|null)=>{
   const message=({400:'Solicitud no válida.',401:'Entra en tu cuenta para continuar.',403:'Origen o permiso no permitido.',404:'La solicitud no existe o ya no está disponible.',409:'La solicitud ya se utilizó o la cuenta ha cambiado. Inicia de nuevo la conexión desde Claude.',410:'Esta solicitud ha caducado. Inicia de nuevo la conexión desde Claude.',429:'Demasiadas solicitudes. Espera antes de volver a intentarlo.'} as Record<number,string>)[status]||'No se pudo completar la conexión. Reintenta; si persiste, comprueba la configuración del servicio.';
   const h=headers();h.set('Vary','Accept');
   if(status===429&&retryAfter&&/^\d{1,5}$/.test(retryAfter)&&Number(retryAfter)>0)h.set('Retry-After',retryAfter);
   // Native forms need a readable recovery page, while detail fetches keep JSON.
   // Only fixed application copy is interpolated, never upstream bodies or input.
   if(request.method==='POST'&&request.headers.get('accept')?.includes('text/html')){
    h.set('Content-Type','text/html; charset=utf-8');h.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");h.set('X-Frame-Options','DENY');
    return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Conexión no completada · Ritnave</title><main><h1>No se pudo completar la conexión</h1><p role="alert">'+message+'</p><p><a href="/integraciones">Volver a Integraciones</a></p></main></html>',{status,headers:h});
   }
   return Response.json({error:message},{status,headers:h});
  };
  try {
   const config=deps.config();
   if(request.method!=='GET'&&(request.headers.get('origin')!==config.appOrigin||request.headers.get('sec-fetch-site')==='cross-site'))return fail(403);
   if(new URL(request.url).search)return fail(400);
   const consent=path.length===3&&path[0]==='requests'&&opaque(path[1])&&['approve','deny'].includes(path[2])&&request.method==='POST';
   const details=path.length===2&&path[0]==='requests'&&opaque(path[1])&&request.method==='GET';
   const list=path.length===1&&path[0]==='connections'&&request.method==='GET';
   const revoke=path.length===2&&path[0]==='connections'&&opaque(path[1])&&request.method==='DELETE';
   if(!consent&&!details&&!list&&!revoke)return fail(404);
   let session:Awaited<ReturnType<ProxyDeps['session']>>;
   try{session=await deps.session(request);cookie=session.cookie;}catch(error){
    if(consent&&typeof error==='object'&&error!==null&&'status'in error&&error.status===401){
     const h=headers();h.set('Location',config.appOrigin+'/login?next='+encodeURIComponent('/conectar/claude?request_id='+path[1]));return new Response(null,{status:303,headers:h});
    }throw error;
   }
   if(consent){
    if(request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||!request.body)return fail(400);
    const reader=request.body.getReader();let text='';let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return fail(400);}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
    const fields=new URLSearchParams(text);
    if([...fields.keys()].length!==1||!fields.has('account'))return fail(400);
    // Freshly verified cookie remains the only authority. This assertion only
    // prevents a different signed-in account being used than the one displayed.
    if(fields.get('account')!==session.user.email)return fail(409);
   }
   const upstream=await deps.fetch(config.apiUrl+'/oauth/'+path.join('/'),{method:request.method,headers:{Authorization:'Bearer '+session.idToken},cache:'no-store',redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(20000)])});
   if(!upstream.ok)return fail([400,401,403,404,409,410,429].includes(upstream.status)?upstream.status:503,upstream.headers.get('retry-after'));
   if(revoke){if(upstream.status!==204)return fail(502);return new Response(null,{status:204,headers:headers()});}
   const data=await upstream.json();
   if(consent){const callback=safeCallback(data.redirect_url);if(!callback)return fail(502);const h=headers();h.set('Location',callback);return new Response(null,{status:303,headers:h});}
   if(details){if(!detail(data))return fail(502);return Response.json({client_name:data.client_name,scopes:data.scopes,expires_at:data.expires_at,account:session.user.email},{headers:headers()});}
   if(!Array.isArray(data.connections)||!data.connections.every((c:unknown)=>detail(c)&&'id'in c&&opaque(c.id)&&'created_at'in c&&typeof c.created_at==='string'&&Number.isFinite(Date.parse(c.created_at))))return fail(502);
   return Response.json({connections:data.connections.map((c:Connection)=>({id:c.id,client_name:c.client_name,scopes:c.scopes,created_at:c.created_at,expires_at:c.expires_at}))},{headers:headers()});
  }catch(error){return fail(typeof error==='object'&&error!==null&&'status'in error&&[401,403].includes(Number(error.status))?Number(error.status):503);}
 };
}
