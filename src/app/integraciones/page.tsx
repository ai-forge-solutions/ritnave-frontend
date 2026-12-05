import type { Metadata } from 'next';
import { Integrations } from '@/components/integrations';
import { getConfig } from '@/lib/config';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Integraciones · Ritnave',robots:{index:false,follow:false}};
export default function IntegrationsPage(){
 let endpoint:string|null=null;try{endpoint=getConfig().apiUrl+'/mcp';}catch{/* Show an honest configuration error, never an invented endpoint. */}
 return <Integrations endpoint={endpoint}/>;
}
