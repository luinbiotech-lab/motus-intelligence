// Promotion KPI (owner plan 2026-12-08, judged 2027-01-08: Telegram channel 50 subscribers): record the public
// channel's member count once a day next to the traffic input. Read-only (getChatMemberCount); never prints the token.
import {writeFileSync,mkdirSync} from 'node:fs';
export async function memberCount({token,channel,fetch=globalThis.fetch}){
 const r=await fetch(`https://api.telegram.org/bot${token}/getChatMemberCount?chat_id=${encodeURIComponent(channel)}`,{signal:AbortSignal.timeout(15000)});
 const body=await r.json().catch(()=>({}));
 if(!r.ok||body.ok!==true||!Number.isInteger(body.result))throw Object.assign(Error(`TELEGRAM_${r.status}`),{code:`TELEGRAM_${r.status}`,description:String(body.description??'').slice(0,200)});
 return body.result;
}
export function record({channel,count,at=new Date().toISOString()}){
 // Telegram counts the channel owner and the announcing bot (admin) as members; subscribers = members - 2.
 return {state:'MEASURED',channel,memberCount:count,subscribers:Math.max(0,count-2),note:'ESTIMATE: subscribers = memberCount - owner - announcing bot (assumes both are counted; check once against the Telegram app)',at};
}
if(import.meta.url===`file://${process.argv[1]}`){
 const dir=process.argv[2];mkdirSync(dir,{recursive:true});const out=`${dir}/telegram-channel.json`;
 const token=process.env.TELEGRAM_BOT_TOKEN,channel=process.env.TELEGRAM_CHANNEL;
 if(!token||!channel){writeFileSync(out,JSON.stringify({state:'NOT_CONFIGURED',at:new Date().toISOString()},null,1)+'\n');console.log('telegram members: NOT_CONFIGURED');process.exit(0);}
 try{const count=await memberCount({token,channel});const rec=record({channel,count});writeFileSync(out,JSON.stringify(rec,null,1)+'\n');console.log(`telegram members: ${count} (subscribers ${rec.subscribers})`);}
 catch(e){writeFileSync(out,JSON.stringify({state:'FAILED',channel,error:String(e.code??e.name??'ERROR'),at:new Date().toISOString()},null,1)+'\n');console.log(`::warning title=Telegram member count failed::${e.code??'ERROR'} ${e.description??''}`);}
}
