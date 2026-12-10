const {chromium,devices}=require('playwright');(async()=>{const b=await chromium.launch();
const c=await b.newContext({...devices['iPhone 13'],locale:'ko-KR'});const p=await c.newPage();
const u='https://motusnova.blogspot.com/2026/12/12-10-3-31-78.html';const info={};
try{await p.goto(u+'?m=1',{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(5000);
await p.screenshot({path:'m-top.png'});
info.comment=await p.evaluate(()=>{const q=s=>[...document.querySelectorAll(s)].map(e=>e.outerHTML.slice(0,300));return {comments:q('#comments,.comments,[id*=comment]').slice(0,3),share:q('.share-button,.sharing,[class*=share]').slice(0,5),follow:q('[class*=follow],[class*=subscribe],[id*=Follow],[id*=Subscribe]').slice(0,5)}});
const el=await p.$('#comments,.comments');if(el){await el.scrollIntoViewIfNeeded();await p.waitForTimeout(1500);await p.screenshot({path:'m-comments.png'})}
const sh=await p.$('.share-button,.sharing,[class*=share]');if(sh){await sh.scrollIntoViewIfNeeded();await p.waitForTimeout(800);await p.screenshot({path:'m-share.png'});try{await sh.click({timeout:3000});await p.waitForTimeout(1200);await p.screenshot({path:'m-share-open.png'})}catch(e){info.shareClick=e.message.slice(0,120)}}
}catch(e){info.error=e.message}
require('fs').writeFileSync('shot.json',JSON.stringify(info,null,1));await b.close()})();
;(async()=>{const {chromium,devices}=require('playwright');const fs=require('fs');const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 13'],locale:'ko-KR'});const p=await c.newPage();
let r={};try{r=JSON.parse(fs.readFileSync('r.json','utf8'))}catch{}const u=(r.news||[])[0];if(u){try{await p.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(4000);await p.screenshot({path:'news-top.png'})}catch(e){}}
try{await p.goto('https://motusnova.blogspot.com/2026/12/12-10-3-31-78.html?m=1',{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(4000);await p.screenshot({path:'motus-full.png',fullPage:true})}catch(e){}
await b.close()})();
;(async()=>{const {chromium,devices}=require('playwright');const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 13'],locale:'ko-KR'});const p=await c.newPage();
for(const [n,u] of [['yna-m','https://m.yna.co.kr/economy/index'],['motus-home','https://motusnova.blogspot.com/?m=1']]){try{await p.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(4000);await p.screenshot({path:n+'.png'})}catch(e){}}
await b.close()})();
