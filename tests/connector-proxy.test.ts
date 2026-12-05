import { describe, it, expect, vi } from 'vitest';
import { makeConnectorProxy } from '../src/lib/connector-proxy';
const config=()=>({apiUrl:'https://api.example',appOrigin:'https://web.example'});
const session=async()=>({user:{id:'alice',email:'alice@example.com'},idToken:'VERIFIED_ALICE',cookie:'refreshed'});
const req=(path:string,method='GET',origin:string|null='https://web.example')=>new Request('https://internal.netlify/api/connectors/'+path,{method,headers:{...(origin?{Origin:origin}:{}),...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(method==='POST'?{body:new URLSearchParams({account:'alice@example.com'})}:{})});
describe('remote OAuth bridge',()=>{
 it('rejects forged and missing Origin on mutations even behind a rewritten host',async()=>{
  const upstream=vi.fn();const proxy=makeConnectorProxy({config,session,fetch:upstream});
  for(const origin of ['https://evil.example','https://internal.netlify',null])expect((await proxy(req('requests/opaque/approve','POST',origin),['requests','opaque','approve'])).status).toBe(403);
  expect(upstream).not.toHaveBeenCalled();
 });
 it('uses the verified owner token only when revoking, never caller credentials or owner parameters',async()=>{
  const upstream=vi.fn<typeof fetch>(async()=>new Response(null,{status:204}));const proxy=makeConnectorProxy({config,session,fetch:upstream});
  const request=new Request('https://internal.netlify/api/connectors/connections/abc',{method:'DELETE',headers:{Origin:config().appOrigin,Authorization:'Bearer BOB','X-Owner':'bob'}});
  const response=await proxy(request,['connections','abc']);expect(response.status).toBe(204);expect(response.headers.get('set-cookie')).toBe('refreshed');
  expect(upstream.mock.calls[0][0]).toBe('https://api.example/oauth/connections/abc');
  const init=upstream.mock.calls[0][1] as RequestInit;expect(new Headers(init.headers).get('Authorization')).toBe('Bearer VERIFIED_ALICE');expect(new Headers(init.headers).get('X-Owner')).toBeNull();expect(init.body).toBeUndefined();
 });
 it('redirects unauthenticated consent submissions to login preserving the request on configured origin',async()=>{
  const upstream=vi.fn();const proxy=makeConnectorProxy({config,session:async()=>{throw Object.assign(new Error(),{status:401});},fetch:upstream});
  const response=await proxy(req('requests/opaque/approve','POST'),['requests','opaque','approve']);
  expect(response.status).toBe(303);expect(response.headers.get('location')).toBe('https://web.example/login?next=%2Fconectar%2Fclaude%3Frequest_id%3Dopaque');expect(upstream).not.toHaveBeenCalled();
 });
 it('approves and denies by browser redirect only to trusted callbacks, keeping refreshed cookies',async()=>{
  for(const action of ['approve','deny']){
   const upstream=vi.fn(async()=>Response.json({redirect_url:'https://claude.ai/api/mcp/auth_callback?state=x&code=y'}));
   const proxy=makeConnectorProxy({config,session,fetch:upstream});const response=await proxy(req('requests/opaque/'+action,'POST'),['requests','opaque',action]);
   expect(response.status).toBe(303);expect(response.headers.get('location')).toBe('https://claude.ai/api/mcp/auth_callback?state=x&code=y');expect(response.headers.get('set-cookie')).toBe('refreshed');expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  }
  const proxy=makeConnectorProxy({config,session,fetch:async()=>Response.json({redirect_url:'https://evil.example'})});
  expect((await proxy(req('requests/opaque/approve','POST'),['requests','opaque','approve'])).status).toBe(502);
 });
 it('returns only validated request details and verified account; rejects unknown routes and query owner',async()=>{
  const proxy=makeConnectorProxy({config,session,fetch:async()=>Response.json({client_name:'Claude',scopes:['jobs:read'],expires_at:'2030-01-01T00:00:00Z',secret:'no'})});
  const response=await proxy(req('requests/opaque'),['requests','opaque']);expect(await response.json()).toEqual({client_name:'Claude',scopes:['jobs:read'],expires_at:'2030-01-01T00:00:00Z',account:'alice@example.com'});
  expect((await proxy(req('requests/../approve','POST'),['requests','..','approve'])).status).toBe(404);
  expect((await proxy(new Request('https://web.example/api/connectors/connections?owner=bob'),['connections'])).status).toBe(400);
 });
 it('does not approve under a different account than the one shown at consent',async()=>{
  const upstream=vi.fn(async()=>Response.json({redirect_url:'https://claude.ai/api/mcp/auth_callback?code=x'}));const proxy=makeConnectorProxy({config,session,fetch:upstream});
  const request=new Request('https://web.example/api/connectors/requests/opaque/approve',{method:'POST',headers:{Origin:'https://web.example'},body:new URLSearchParams({account:'bob@example.com'})});
  expect((await proxy(request,['requests','opaque','approve'])).status).toBe(409);expect(upstream).not.toHaveBeenCalled();
 });
 it('rejects missing, duplicated, non-form and oversized consent assertions before upstream',async()=>{
  const upstream=vi.fn();const proxy=makeConnectorProxy({config,session,fetch:upstream});
  for(const body of [undefined,new URLSearchParams(),new URLSearchParams([['account','alice@example.com'],['account','alice@example.com']]),new URLSearchParams({account:'x'.repeat(1025)}),'{}']){
   const request=new Request('https://web.example/api/connectors/requests/opaque/approve',{method:'POST',headers:{Origin:'https://web.example'},body});
   expect((await proxy(request,['requests','opaque','approve'])).status).toBe(400);
  }
  expect(upstream).not.toHaveBeenCalled();
 });
 it('projects only connection display fields and rejects malformed lists',async()=>{
  const row={id:'grant',client_name:'Claude',scopes:['jobs:read'],created_at:'2026-01-01T00:00:00Z',expires_at:'2030-01-01T00:00:00Z'};
  const good=makeConnectorProxy({config,session,fetch:async()=>Response.json({connections:[{...row,refresh_token:'secret',owner:'private'}]})});
  const response=await good(req('connections'),['connections']);expect(await response.json()).toEqual({connections:[row]});expect(response.headers.get('cache-control')).toContain('no-store');
  for(const data of [{connections:null},{connections:[{...row,id:'../escape'}]},{connections:[{...row,expires_at:'bad date'}]}]){
   const proxy=makeConnectorProxy({config,session,fetch:async()=>Response.json(data)});expect((await proxy(req('connections'),['connections'])).status).toBe(502);
  }
 });
 it('explains expired and consumed consent to native browser forms instead of displaying JSON',async()=>{
  for(const [status,copy] of [[410,'Esta solicitud ha caducado'],[409,'La solicitud ya se utilizó']] as const){
   const proxy=makeConnectorProxy({config,session,fetch:async()=>new Response('private upstream body',{status})});
   const request=req('requests/opaque/approve','POST');request.headers.set('Accept','text/html,application/xhtml+xml');
   const response=await proxy(request,['requests','opaque','approve']);
   expect(response.status).toBe(status);expect(response.headers.get('content-type')).toContain('text/html');
   const body=await response.text();expect(body).toContain(copy);expect(body).toContain('desde Claude');expect(body).not.toContain('private upstream body');
   expect(response.headers.get('cache-control')).toContain('no-store');expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  }
 });
 it('keeps actionable expiration messages in JSON for consent detail fetches',async()=>{
  const proxy=makeConnectorProxy({config,session,fetch:async()=>new Response(null,{status:410})});
  const response=await proxy(req('requests/opaque'),['requests','opaque']);
  expect(response.status).toBe(410);expect((await response.json()).error).toContain('Esta solicitud ha caducado');
 });
 it('explains throttling and forwards only bounded numeric retry-after values',async()=>{
  for(const retry of ['37','-1','malicious-header']){
   const proxy=makeConnectorProxy({config,session,fetch:async()=>new Response('private',{status:429,headers:{'Retry-After':retry}})});
   const response=await proxy(req('requests/opaque'),['requests','opaque']);
   expect(response.status).toBe(429);expect((await response.json()).error).toContain('Demasiadas solicitudes');
   expect(response.headers.get('retry-after')).toBe(retry==='37'?'37':null);
  }
 });
 it('fails honestly on upstream errors and never leaks response bodies or tokens',async()=>{
  const proxy=makeConnectorProxy({config,session,fetch:async()=>new Response('secret token',{status:503})});const response=await proxy(req('connections'),['connections']);expect(response.status).toBe(503);expect(await response.text()).not.toContain('secret token');
 });
});
