// Shared navigation policy. Never accept arbitrary destinations from query strings.
export function safeNext(value: string | null): string {
 if(!value || /[\\\s#%]/.test(value))return '/estudio';
 try {
  const url=new URL(value,'https://ritnave.invalid');
  if(!value.startsWith('/')||value.startsWith('//')||url.origin!=='https://ritnave.invalid')return '/estudio';
  if(['/estudio','/integraciones'].includes(url.pathname)&&!url.search)return value;
  if(url.pathname==='/conectar/claude'&&/^[A-Za-z0-9_-]{1,256}$/.test(url.searchParams.get('request_id')||'')&&[...url.searchParams.keys()].length===1)return value;
 }catch{/* Invalid URL. */}
 return '/estudio';
}
export function safeCallback(value: unknown): string | null {
 if(typeof value!=='string'||/[\s\\]/.test(value))return null;
 try {
  const url=new URL(value);
  if(url.username||url.password||url.hash)return null;
  // Compare the raw registered base too: URL parsing must not normalize a
  // different authority/path into an allowed callback (ports, dot segments).
  const base=value.split('?')[0];
  const web=['https://claude.ai/api/mcp/auth_callback','https://claude.com/api/mcp/auth_callback'].includes(base);
  const loopback=/^http:\/\/(localhost|127\.0\.0\.1):([0-9]{1,5})\/callback$/.exec(base);
  const local=!!loopback&&Number(loopback[2])>=1&&Number(loopback[2])<=65535;
  return web||local?value:null;
 }catch{return null;}
}
