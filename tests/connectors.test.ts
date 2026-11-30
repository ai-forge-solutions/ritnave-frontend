import { describe, expect, it } from 'vitest';
import { safeNext, safeCallback } from '../src/lib/connector-safety';

describe('connector navigation boundaries',()=>{
 it('keeps consent across login but rejects external or ambiguous next paths',()=>{
  expect(safeNext('/conectar/claude?request_id=opaque')).toBe('/conectar/claude?request_id=opaque');
  for(const value of ['//evil.com','/\\evil.com','https://evil.com','/%2f%2fevil.com','/login\n','/api/auth/logout']) expect(safeNext(value)).toBe('/estudio');
  expect(safeNext('/integraciones')).toBe('/integraciones');
 });
 it('rejects callback spellings the backend does not register',()=>{
  for(const value of ['https://CLAUDE.ai/api/mcp/auth_callback?code=x','https://claude.ai:443/api/mcp/auth_callback?code=x','https://claude.ai/a/../api/mcp/auth_callback?code=x','http://127.1:5678/callback?code=x','http://localhost:0/callback?code=x']) expect(safeCallback(value)).toBeNull();
 });
 it('allows only exact Claude callbacks and explicit loopback callback ports',()=>{
  for(const url of ['https://claude.ai/api/mcp/auth_callback?code=abc&state=x','https://claude.com/api/mcp/auth_callback?error=access_denied','http://127.0.0.1:4567/callback?code=x','http://localhost:4567/callback?code=x'])expect(safeCallback(url)).toBe(url);
  for(const url of ['https://evil.com/callback','https://claude.ai.evil.com/api/mcp/auth_callback','https://claude.ai/api/mcp/auth_callback/','https://user@claude.ai/api/mcp/auth_callback','https://claude.ai:444/api/mcp/auth_callback','http://localhost/callback','http://127.0.0.2:4567/callback','http://localhost:4567/other','javascript:alert(1)'])expect(safeCallback(url)).toBeNull();
 });
});
