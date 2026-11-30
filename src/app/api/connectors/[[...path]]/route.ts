import { requireSession } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { makeConnectorProxy } from '@/lib/connector-proxy';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const proxy=makeConnectorProxy({session:requireSession,config:getConfig,fetch:(input,init)=>fetch(input,init)});
type Context={params:Promise<{path?:string[]}>};
export async function GET(request:Request,context:Context){return proxy(request,(await context.params).path??[]);}
export async function POST(request:Request,context:Context){return proxy(request,(await context.params).path??[]);}
export async function DELETE(request:Request,context:Context){return proxy(request,(await context.params).path??[]);}
