import { AppError } from './errors';
export function getConfig() {
  const unavailable = () => new AppError(503, 'Autenticación no configurada', 'AUTH_UNAVAILABLE');
  const required = (key: string) => { const value = process.env[key]; if (!value || value.trim() !== value) throw unavailable(); return value; };
  const projectId = required('FIREBASE_AUTH_PROJECT_ID');
  // Optional: a dedicated Firebase project needs no tenant. When set, it must be a real tenant id.
  const rawTenant = process.env.FIREBASE_AUTH_TENANT_ID ?? '';
  if (rawTenant && (rawTenant.trim() !== rawTenant || !/^[A-Za-z0-9_-]{1,128}$/.test(rawTenant) || rawTenant === 'default')) throw unavailable();
  const tenantId: string | undefined = rawTenant || undefined;
  const apiKey = required('FIREBASE_WEB_API_KEY');
  const sessionSecret = required('SESSION_SECRET');
  if (!/^[A-Za-z0-9_-]{43}$/.test(sessionSecret) || Buffer.from(sessionSecret,'base64url').length !== 32 || Buffer.from(sessionSecret,'base64url').toString('base64url') !== sessionSecret) throw unavailable();
  const origin = (key:string, local:boolean, override?:string) => {
    const raw = override ?? required(key);
    try {
      const url = new URL(raw);
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || (url.protocol !== 'https:' && !(local && ['development','test'].includes(process.env.NODE_ENV || '') && url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw unavailable();
      if (raw !== url.origin && raw !== url.origin + '/') throw unavailable();
      return url.origin;
    } catch { throw unavailable(); }
  };
  // Direct reference is intentional: Next replaces this public value at build
  // time; process.env[key] would keep the inherited production runtime value.
  const apiUrl=origin('RITNAVE_API_URL',false,process.env.RITNAVE_API_URL);
  const preview=(process.env.RITNAVE_BUILD_CONTEXT || process.env.CONTEXT)==='deploy-preview';
  let appOrigin:string;
  if(preview){
    // Never let an inherited production value reach auth, job or connector proxies.
    if(apiUrl!=='https://ritnave-api-dev-3snjl7fo5a-ew.a.run.app')throw unavailable();
    const preview=process.env.RITNAVE_PREVIEW_ORIGIN || required('DEPLOY_PRIME_URL');
    if(!/^https:\/\/deploy-preview-[0-9]+--ritnave\.netlify\.app$/.test(preview))throw unavailable();
    appOrigin=origin('APP_ORIGIN',false,preview);
  }else appOrigin=origin('APP_ORIGIN',true);
  return { projectId, tenantId, apiKey, sessionSecret, appOrigin, apiUrl };
}
