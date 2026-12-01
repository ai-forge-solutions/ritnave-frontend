import {afterEach,describe,expect,it,vi} from 'vitest';
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules();});
describe('Netlify deploy preview build isolation',()=>{
 it('pins only public development routing into the server bundle, independent of production runtime env',async()=>{
  vi.stubEnv('CONTEXT','deploy-preview');vi.stubEnv('DEPLOY_PRIME_URL','https://deploy-preview-4--ritnave.netlify.app');vi.resetModules();
  const {default:config}=await import('../next.config');
  expect(config.env).toEqual({RITNAVE_BUILD_CONTEXT:'deploy-preview',RITNAVE_PREVIEW_ORIGIN:'https://deploy-preview-4--ritnave.netlify.app',RITNAVE_API_URL:'https://ritnave-api-dev-3snjl7fo5a-ew.a.run.app'});
 });
 it('does not replace production routing or embed any secrets',async()=>{
  vi.stubEnv('CONTEXT','production');vi.resetModules();
  const {default:config}=await import('../next.config');
  expect(config.env).toEqual({});
 });
});
