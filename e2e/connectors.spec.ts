import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
const callbackServer=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<h1>Local callback fixture</h1>');});
let callbackBase='';
test.beforeAll(async()=>{await new Promise<void>(resolve=>callbackServer.listen(0,'127.0.0.1',resolve));const address=callbackServer.address();if(!address||typeof address==='string')throw new Error('Missing fixture address');callbackBase='http://127.0.0.1:'+address.port+'/callback';});
test.afterAll(async()=>{await new Promise<void>((resolve,reject)=>callbackServer.close(e=>e?reject(e):resolve()));});
test.describe('remote MCP UI — mocked API, not live OAuth',()=>{
 test('integrations is honest, copyable, mobile friendly and revokes real listed connection',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  let revoked=false;
  await page.route('**/api/connectors/connections',r=>r.fulfill({json:{connections:revoked?[]:[{id:'connection1',client_name:'Claude',scopes:['jobs:read'],created_at:'2026-01-01T00:00:00Z',expires_at:'2030-01-01T00:00:00Z'}]}}));
  await page.route('**/api/connectors/connections/connection1',r=>{revoked=true;return r.fulfill({status:204});});
  await page.setViewportSize({width:375,height:812});await page.goto('/integraciones');
  await expect(page.getByRole('heading',{name:'Conecta tu audio con Claude'})).toBeVisible();
  await expect(page.getByLabel('URL remota MCP')).toHaveValue('https://api.example/mcp');
  await page.getByRole('button',{name:'Copiar URL'}).click();await expect(page.getByRole('status').filter({hasText:'URL copiada'})).toBeVisible();
  await expect(page.getByText(/no instala/i)).toBeVisible();
  await page.getByRole('button',{name:'Revocar acceso a Claude'}).click();await page.getByRole('button',{name:'Confirmar revocación'}).click();
  await expect(page.getByText('No tienes conexiones autorizadas.')).toBeVisible();expect(revoked).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test('unauthenticated consent preserves next and login resumes consent instead of studio',async({page})=>{
  let loggedIn=false;
  await page.route('**/api/connectors/requests/opaque',r=>r.fulfill(loggedIn?{json:{account:'ana@example.com',client_name:'Claude',scopes:['jobs:read'],expires_at:'2030-01-01T00:00:00Z'}}:{status:401,json:{error:'Entra'}}));
  await page.route('**/api/auth/login',r=>{loggedIn=true;return r.fulfill({json:{user:{email:'ana@example.com'}}});});
  await page.goto('/conectar/claude?request_id=opaque');await expect(page).toHaveURL(/login\?next=/);
  await page.getByLabel('Correo electrónico').fill('ana@example.com');await page.getByLabel('Contraseña',{exact:true}).fill('long-password');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page).toHaveURL('/conectar/claude?request_id=opaque');await expect(page.getByText('ana@example.com',{exact:true})).toBeVisible();
  await expect(page.getByText('jobs:read',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Autorizar acceso'})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Denegar'})).toBeEnabled();
  await expect(page.locator('form')).toHaveAttribute('action','/api/connectors/requests/opaque/approve');
 });
 test('unknown permissions and expired requests cannot be approved; upstream errors are not empty connections',async({page})=>{
  await page.route('**/api/connectors/requests/opaque',r=>r.fulfill({json:{account:'ana@example.com',client_name:'Unknown client',scopes:['admin:all'],expires_at:'2030-01-01T00:00:00Z'}}));
  await page.goto('/conectar/claude?request_id=opaque');await expect(page.getByRole('button',{name:'Autorizar acceso'})).toBeDisabled();await expect(page.getByText('admin:all',{exact:true})).toBeVisible();
  await page.route('**/api/connectors/connections',r=>r.fulfill({status:503,json:{error:'Servicio no disponible'}}));await page.goto('/integraciones');await expect(page.getByRole('alert').filter({hasText:'Servicio no disponible'})).toBeVisible();await expect(page.getByText('No tienes conexiones autorizadas.')).toHaveCount(0);
 });
 test('real route boundary blocks CSRF, requires a session and prevents framing',async({request})=>{
  const origin=new URL(test.info().project.use.baseURL!).origin;
  const origins:Record<string,string>[]=[{},{Origin:'https://attacker.example'},{Origin:origin,'Sec-Fetch-Site':'cross-site'}];
  for(const headers of origins){
   const response=await request.post('/api/connectors/requests/opaque/approve',{headers});expect(response.status()).toBe(403);expect(response.headers()['cache-control']).toContain('no-store');
  }
  const listing=await request.get('/api/connectors/connections');expect(listing.status()).toBe(401);
  const consent=await request.get('/conectar/claude?request_id=opaque');expect(consent.headers()['x-frame-options']).toBe('DENY');expect(consent.headers()['content-security-policy']).toContain("frame-ancestors 'none'");expect(consent.headers()['referrer-policy']).toBe('same-origin');
 });
 test('navigation exposes integrations from public header',async({page})=>{
  await page.goto('/login');await expect(page.getByRole('navigation',{name:'Principal'}).getByRole('link',{name:'Integraciones'})).toHaveAttribute('href','/integraciones');
 });
 test('native consent POST approves and denies without fetch redirect interception',async({page})=>{
  for(const action of ['approve','deny']){
   await page.route('**/api/connectors/requests/native',r=>r.fulfill({json:{account:'ana@example.com',client_name:'Claude',scopes:['jobs:read','jobs:write'],expires_at:'2030-01-01T00:00:00Z'}}));
   let origin:string|undefined;let method='';
   const callback=callbackBase+'?'+(action==='approve'?'code=opaque&state=state1':'error=access_denied&state=state1');
   await page.route('**/api/connectors/requests/native/'+action,r=>{origin=r.request().headers().origin;method=r.request().method();expect(new URLSearchParams(r.request().postData()!).get('account')).toBe('ana@example.com');return r.fulfill({status:303,headers:{location:callback}});});
   await page.goto('/conectar/claude?request_id=native');await page.getByRole('button',{name:action==='approve'?'Autorizar acceso':'Denegar',exact:true}).click();
   await expect(page).toHaveURL(callback);expect(method).toBe('POST');expect(origin).toBe(new URL(test.info().project.use.baseURL!).origin);
  }
 });
 test('expired and used server requests show recovery guidance, never generic configuration errors',async({page})=>{
  for(const [status,message] of [[410,'Esta solicitud ha caducado. Inicia de nuevo la conexión desde Claude.'],[409,'La solicitud ya se utilizó. Inicia de nuevo la conexión desde Claude.']] as const){
   await page.route('**/api/connectors/requests/servererror',r=>r.fulfill({status,json:{error:message}}));
   await page.goto('/conectar/claude?request_id=servererror');
   await expect(page.getByRole('alert').filter({hasText:message})).toHaveText(message);
   await expect(page.getByRole('button',{name:'Autorizar acceso'})).toHaveCount(0);
   await expect(page.getByRole('link',{name:'Integraciones',exact:true}).last()).toBeVisible();
  }
 });
 test('native form errors from the real route render a readable recovery document',async({page})=>{
  await page.goto('/conectar/claude');
  await page.evaluate(()=>{
   const form=document.createElement('form');form.method='post';form.action='/api/connectors/invalid';document.body.appendChild(form);form.submit();
  });
  await expect(page).toHaveURL(/\/api\/connectors\/invalid$/);
  await expect(page.getByRole('heading',{name:'No se pudo completar la conexión'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Volver a Integraciones'})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('La solicitud no existe');
 });
 test('expiry, invalid query and revoke failures are honest',async({page})=>{
  await page.route('**/api/connectors/requests/expired',r=>r.fulfill({json:{account:'ana@example.com',client_name:'Claude',scopes:['jobs:read'],expires_at:'2000-01-01T00:00:00Z'}}));
  await page.goto('/conectar/claude?request_id=expired');await expect(page.getByRole('button',{name:'Autorizar acceso'})).toBeDisabled();await expect(page.getByText(/Esta solicitud ha caducado/)).toBeVisible();
  let fetched=false;await page.route('**/api/connectors/requests/**',r=>{fetched=true;return r.fulfill({status:500});});
  await page.goto('/conectar/claude?request_id=valid&owner=bob');await expect(page.getByText(/Solicitud no válida/)).toBeVisible();expect(fetched).toBe(false);
  await page.route('**/api/connectors/connections',r=>r.fulfill({json:{connections:[{id:'conn',client_name:'Claude',scopes:['jobs:read'],created_at:'2026-01-01',expires_at:'2030-01-01'}]}}));
  await page.route('**/api/connectors/connections/conn',r=>r.fulfill({status:503,json:{error:'No se pudo revocar'}}));
  await page.goto('/integraciones');await page.getByRole('button',{name:'Revocar acceso a Claude'}).click();await page.getByRole('button',{name:'Confirmar revocación'}).click();
  await expect(page.getByRole('alert').filter({hasText:'No se pudo revocar'})).toBeVisible();await expect(page.getByText('Acceso revocado.')).toHaveCount(0);await expect(page.getByText('No tienes conexiones autorizadas.')).toHaveCount(0);
 });
});
