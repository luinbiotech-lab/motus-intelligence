const {chromium,devices}=require('playwright');(async()=>{const b=await chromium.launch();
const c=await b.newContext({...devices['iPhone 13'],locale:'ko-KR'});const p=await c.newPage();
const r=require('./r.json');const kr=(r.kr||[])[0];
const targets=[];if(kr)targets.push(['motus',kr.url+'?m=1']);
const n=(r.naver_news||[,[]])[1].find(u=>u.includes('yna.co.kr'))||(r.naver_news||[,[]])[1][0];if(n)targets.push(['news',n]);
for(const [k,u] of targets){try{await p.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(4000);
await p.screenshot({path:k+'-top.png'});await p.screenshot({path:k+'-full.png',fullPage:true});}catch(e){console.log(k,e.message)}}
await b.close()})();
