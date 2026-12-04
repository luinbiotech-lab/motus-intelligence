const {chromium,devices}=require('playwright');(async()=>{const b=await chromium.launch();
const c=await b.newContext({...devices['iPhone 13'],locale:'ko-KR'});const p=await c.newPage();
const u='https://motusnova.blogspot.com/2026/12/12-4-501-524155-1-58.html';
try{await p.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(5000);
const info=await p.evaluate(()=>{const q=s=>!!document.querySelector(s);return {url:location.href,comments:q('#comments'),numc:(document.querySelector('#comments')||{}).getAttribute?.('data-num-comments'),iframe:q('#comments iframe, iframe#comment-editor'),commentLink:q('.comment-link'),share:q('.byline.post-share-buttons, .share-button, .sharing'),feedLink:[...document.querySelectorAll('a')].filter(a=>/feeds\/posts/.test(a.href)).map(a=>a.textContent.trim()).slice(0,3),follow:q('.FollowByEmail, .Followers')}});
require('fs').writeFileSync('kr-elems.json',JSON.stringify(info,null,1));
await p.screenshot({path:'kr-top.png'});
const el=await p.$('#comments');if(el){await el.scrollIntoViewIfNeeded();await p.waitForTimeout(2000);await p.screenshot({path:'kr-comments.png'});}
const sh=await p.$('.share-button, .byline.post-share-buttons');if(sh){await sh.click().catch(()=>{});await p.waitForTimeout(1500);await p.screenshot({path:'kr-share.png'});}
}catch(e){require('fs').writeFileSync('kr-err.txt',e.message)}
await b.close()})();
