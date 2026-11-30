import type { Metadata } from 'next';
import { ConnectorConsent } from '@/components/connector-consent';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Autoriza la conexión · Ritnave',referrer:'same-origin',robots:{index:false,follow:false}};
export default async function ConsentPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
 const params=await searchParams;const id=params.request_id;
 const valid=Object.keys(params).length===1&&typeof id==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(id);
 return <ConnectorConsent key={valid?id:'invalid'} requestId={valid?id:null}/>;
}
