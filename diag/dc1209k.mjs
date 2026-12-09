import fs from 'node:fs';
const out=[];
for(let i=0;i<4;i++){const t=Date.now();try{const r=await fetch('https://rc.kbsec.com/today/index.able',{headers:{accept:'text/html','user-agent':'MOTUS-ResearchCollector/1.0'},signal:AbortSignal.timeout(12000)});const b=await r.text();out.push({i,status:r.status,ms:Date.now()-t,len:b.length,core:b.includes('<h2>KB Core View</h2>')})}catch(e){out.push({i,ms:Date.now()-t,name:e.name,msg:String(e.message).slice(0,120),cause:String(e.cause?.code??e.cause?.message??'').slice(0,120)})}}
fs.writeFileSync('sector.json',JSON.stringify(out,null,1));
