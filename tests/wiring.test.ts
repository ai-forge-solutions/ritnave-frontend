import {beforeAll,beforeEach,afterEach,it,expect,vi} from 'vitest';
import {generateKeyPair,SignJWT,jwtVerify} from 'jose';
import {createHash} from 'node:crypto';
const seam=vi.hoisted(()=>({key:undefined as CryptoKey|undefined}));
vi.mock('jose',async original=>({...await original<typeof import('jose')>(),createRemoteJWKSet:()=>async()=>seam.key}));
import {POST as authPost,GET as authGet} from '../src/app/api/auth/[action]/route';
import {POST as jobsPost,GET as jobsGet} from '../src/app/api/jobs/[[...path]]/route';
import {GET as connectorsGet,POST as connectorsPost,DELETE as connectorsDelete} from '../src/app/api/connectors/[[...path]]/route';
import {createSession} from '../src/lib/session';
let privateKey:CryptoKey;let publicKey:CryptoKey;
beforeAll(async()=>{const keys=await generateKeyPair('RS256');privateKey=keys.privateKey;publicKey=keys.publicKey;seam.key=publicKey;});
beforeEach(()=>{vi.stubEnv('FIREBASE_AUTH_PROJECT_ID','ritnave-test');vi.stubEnv('FIREBASE_AUTH_TENANT_ID','isolated-tenant');vi.stubEnv('FIREBASE_WEB_API_KEY','public-test-key');vi.stubEnv('SESSION_SECRET',Buffer.alloc(32,13).toString('base64url'));vi.stubEnv('APP_ORIGIN','https://web.example');vi.stubEnv('RITNAVE_API_URL','https://private.run.app');});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
const authContext=(action:string)=>({params:Promise.resolve({action})});
const jobContext=(path:string[]=[])=>({params:Promise.resolve({path})});
function post(url:string,body:unknown,cookie?:string){return new Request('https://web.example'+url,{method:'POST',headers:{Origin:'https://web.example','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});}
it('runs real auth handlers, RSA verification, encrypted cookies and job route bridge across two isolated users (external services substituted)',async()=>{
 const jobs=new Map<string,string>();let observedOwner='';
 const token=async(uid:string)=>new SignJWT({email:uid+'@example.com',email_verified:true,firebase:{tenant:'isolated-tenant'}}).setSubject(uid).setAudience('ritnave-test').setIssuer('https://securetoken.google.com/ritnave-test').setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('5m').sign(privateKey);
 vi.stubGlobal('fetch',async(input:string|URL|Request,options?:RequestInit)=>{
  const url=String(input);
  if(url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword')){const body=JSON.parse(String(options?.body));expect(body.tenantId).toBe('isolated-tenant');const uid=body.email.startsWith('bob')?'bob':'alice';return Response.json({idToken:await token(uid),refreshToken:'controlled-refresh-token'});}
  expect(url.startsWith('https://private.run.app/jobs')).toBe(true);
  const h=new Headers(options?.headers);expect(h.get('X-Serverless-Authorization')).toBeNull();
  const verified=await jwtVerify(h.get('Authorization')!.slice(7),publicKey,{audience:'ritnave-test',issuer:'https://securetoken.google.com/ritnave-test'});const uid=verified.payload.sub!;observedOwner=uid;
  if(options?.method==='POST'){expect(JSON.parse(String(options.body))).toEqual({filename:'demo.wav'});const id=createHash('sha256').update(uid+h.get('Idempotency-Key')).digest('hex');jobs.set(id,uid);return Response.json({id,status:'succeeded',files:['vocals.wav','instrumental.wav','vocals.mp3','instrumental.mp3']},{status:202});}
  const id=new URL(url).pathname.split('/')[2];if(jobs.get(id)!==uid)return Response.json({error:'not found'},{status:404});
  if(url.includes('/files/'))return Response.json({url:'https://storage.googleapis.com/bucket/'+id+'/vocals.mp3?X-Goog-Signature=controlled',expires_in:600});
  return Response.json({id,status:'succeeded',files:[]});
 });
 const login=async(email:string)=>{const result=await authPost(post('/api/auth/login',{email,password:'test-password'}),authContext('login'));expect(result.status).toBe(200);const body=await result.json();expect(body).not.toHaveProperty('idToken');return result.headers.get('set-cookie')!.split(';')[0];};
 const alice=await login('alice@example.com');const bob=await login('bob@example.com');
 const upload=new Request('https://web.example/api/jobs',{method:'POST',headers:{Origin:'https://web.example',Cookie:alice,'Content-Type':'application/json','Idempotency-Key':'stable-test-key'},body:JSON.stringify({filename:'demo.wav'})});
 const admitted=await jobsPost(upload,jobContext());expect(admitted.status).toBe(202);const {id}=await admitted.json();expect(observedOwner).toBe('alice');
 const denied=await jobsGet(new Request('https://web.example/api/jobs/'+id,{headers:{Cookie:bob}}),jobContext([id]));expect(denied.status).toBe(404);
 const download=await jobsGet(new Request('https://web.example/api/jobs/'+id+'/files/vocals.mp3?download=1',{headers:{Cookie:alice}}),jobContext([id,'files','vocals.mp3']));expect(download.status).toBe(302);expect(download.headers.get('Location')).toBe('https://storage.googleapis.com/bucket/'+id+'/vocals.mp3?X-Goog-Signature=controlled');
 const logout=await authPost(post('/api/auth/logout',{},alice),authContext('logout'));expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
 const me=await authGet(new Request('https://web.example/api/auth/me'),authContext('me'));expect(await me.json()).toEqual({user:null});
});
it('wires connector routes through RSA-verified encrypted sessions for two owners and refreshed tokens',async()=>{
 const token=async(uid:string)=>new SignJWT({email:uid+'@example.com',email_verified:true,firebase:{tenant:'isolated-tenant'}}).setSubject(uid).setAudience('ritnave-test').setIssuer('https://securetoken.google.com/ritnave-test').setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('5m').sign(privateKey);
 const aliceToken=await token('alice');const bobToken=await token('bob');
 const cookie=async(uid:string,idToken:string,expired=false)=>(await createSession({user:{id:uid,email:uid+'@example.com'},idToken,refreshToken:'controlled-refresh',tokenExpiresAt:Math.floor(Date.now()/1000)+(expired?-1:300)})).split(';')[0];
 const alice=await cookie('alice',aliceToken);const bob=await cookie('bob',bobToken);const expired=await cookie('alice',aliceToken,true);
 const observed:string[]=[];
 vi.stubGlobal('fetch',async(input:string|URL|Request,options?:RequestInit)=>{
  const url=String(input);
  if(url.startsWith('https://securetoken.googleapis.com/'))return Response.json({id_token:aliceToken,refresh_token:'controlled-refreshed'});
  expect(url.startsWith('https://private.run.app/oauth/')).toBe(true);
  const h=new Headers(options?.headers);expect(h.get('Cookie')).toBeNull();expect(h.get('X-Owner')).toBeNull();
  const verified=await jwtVerify(h.get('Authorization')!.slice(7),publicKey,{audience:'ritnave-test',issuer:'https://securetoken.google.com/ritnave-test'});observed.push(verified.payload.sub!);
  expect(options?.redirect).toBe('error');expect(options?.cache).toBe('no-store');expect(options?.body).toBeUndefined();
  if(url.endsWith('/approve')||url.endsWith('/deny'))return Response.json({redirect_url:'https://claude.ai/api/mcp/auth_callback?state=kept&code=opaque'});
  if(options?.method==='DELETE')return new Response(null,{status:204});
  if(url.endsWith('/connections'))return Response.json({connections:[{id:'grant',client_name:'Claude',scopes:['jobs:read'],created_at:'2026-01-01T00:00:00Z',expires_at:'2030-01-01T00:00:00Z',owner:'must-not-leak'}]});
  return Response.json({client_name:'Claude',scopes:['jobs:read'],expires_at:'2030-01-01T00:00:00Z'});
 });
 const request=(path:string,c:string,method='GET')=>new Request('https://internal.example/api/connectors/'+path,{method,headers:{Origin:'https://web.example',Cookie:c,Authorization:'Bearer FORGED','X-Owner':'forged'},...(method==='POST'?{body:new URLSearchParams({account:'alice@example.com'})}:{})});
 const context=(path:string)=>({params:Promise.resolve({path:path.split('/')})});
 const details=await connectorsGet(request('requests/opaque',alice),context('requests/opaque'));expect(details.status).toBe(200);expect((await details.json()).account).toBe('alice@example.com');
 const listing=await connectorsGet(request('connections',bob),context('connections'));expect(listing.status).toBe(200);expect(JSON.stringify(await listing.json())).not.toContain('must-not-leak');
 for(const action of ['approve','deny']){const result=await connectorsPost(request('requests/opaque/'+action,expired,'POST'),context('requests/opaque/'+action));expect(result.status).toBe(303);expect(result.headers.get('location')).toBe('https://claude.ai/api/mcp/auth_callback?state=kept&code=opaque');expect(result.headers.get('set-cookie')).toContain('HttpOnly');}
 const revoked=await connectorsDelete(request('connections/grant',alice,'DELETE'),context('connections/grant'));expect(revoked.status).toBe(204);
 expect(observed).toEqual(['alice','bob','alice','alice','alice']);
});
