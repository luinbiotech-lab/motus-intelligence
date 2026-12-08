// Owner request 2026-12-08 (blog promotion): announce each newly published MOTUS article in the
// owner's public Telegram channel. Runs only in the production run that published the article
// (MOTUS_JUST_PUBLISHED), posts title + link only (numbers stay those of the published title),
// and does nothing when TELEGRAM_BOT_TOKEN / TELEGRAM_CHANNEL are not configured.
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
const LABEL={korea:'국내 증시 마감',us:'미국 증시 마감',ai:'AI 산업'};
export function buildMessage({category,title,url}){
 if(typeof title!=='string'||!title.trim())throw Object.assign(Error('NO_TITLE'),{code:'NO_TITLE'});
 if(typeof url!=='string'||!/^https:\/\/motusnova\.blogspot\.com\/\S+$/.test(url))throw Object.assign(Error('BAD_URL'),{code:'BAD_URL'});
 return `[${LABEL[category]??'MOTUS'}] ${title.trim()}\n${url}`;
}
export function readArticle(dir,category){
 const unit=JSON.parse(readFileSync(`${dir}/published-unit.json`,'utf8'));
 const ap=JSON.parse(readFileSync(`${dir}/auto-publish.json`,'utf8'));
 if(ap.state!=='PUBLISHED')return null;
 return {category,title:unit.title,url:ap.publicPostUrl};
}
export async function announce({token,channel,text,fetch=globalThis.fetch}){
 const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({chat_id:channel,text,disable_notification:false}),signal:AbortSignal.timeout(15000)});
 const body=await r.json().catch(()=>({}));
 if(!r.ok||body.ok!==true)throw Object.assign(Error(`TELEGRAM_${r.status}`),{code:`TELEGRAM_${r.status}`,description:String(body.description??'').slice(0,200)});
 return body.result?.message_id??null;
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir,category]=process.argv.slice(2);
 const token=process.env.TELEGRAM_BOT_TOKEN,channel=process.env.TELEGRAM_CHANNEL;
 if(!token||!channel){console.log('telegram: NOT_CONFIGURED (TELEGRAM_BOT_TOKEN/TELEGRAM_CHANNEL); skipped');process.exit(0);}
 const record=`${dir}/telegram-announce.json`;
 if(existsSync(record)){console.log('telegram: already announced; skipped');process.exit(0);}
 try{
  const article=readArticle(dir,category);
  if(!article){console.log('telegram: not PUBLISHED; skipped');process.exit(0);}
  const messageId=await announce({token,channel,text:buildMessage(article)});
  writeFileSync(record,JSON.stringify({state:'SENT',channel,messageId,url:article.url,at:new Date().toISOString()},null,1)+'\n');
  console.log(`telegram: SENT message ${messageId}`);
 }catch(e){console.log(`::warning title=Telegram announce failed::${e.code??'ERROR'} ${e.description??''}`);process.exit(0);}
}
