import type { NextConfig } from 'next';
const config: NextConfig = {
  // Netlify's CONTEXT/DEPLOY_PRIME_URL and TOML env are build-only. Pin only
  // public routing for previews; never include Firebase keys/session secrets.
  env: process.env.CONTEXT === 'deploy-preview' ? {
    RITNAVE_BUILD_CONTEXT: 'deploy-preview',
    RITNAVE_PREVIEW_ORIGIN: process.env.DEPLOY_PRIME_URL ?? '',
    RITNAVE_API_URL: 'https://ritnave-api-dev-3snjl7fo5a-ew.a.run.app',
  } : {},
 output: 'standalone', poweredByHeader: false, allowedDevOrigins: ['127.0.0.1', 'localhost'],
 async headers(){return ['/conectar/:path*','/integraciones'].map(source=>({source,headers:[
  {key:'X-Frame-Options',value:'DENY'},
  {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*"},
  // Keep Origin on native same-origin POSTs; never send the opaque request
  // URL as a Referer to an external callback.
  {key:'Referrer-Policy',value:'same-origin'},
  {key:'X-Content-Type-Options',value:'nosniff'},
 ]}));},
};
export default config;
