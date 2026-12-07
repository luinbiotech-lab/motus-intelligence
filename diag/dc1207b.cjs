const {chromium,devices}=require('playwright');const fs=require('fs');(async()=>{const b=await chromium.launch();
const targets=[['motus','https://motusnova.blogspot.com/2026/11/3-70.html'],['spec','https://spec-insight.blogspot.com/2026/10/2026-4.html']];const out={};
for(const ua of ['mobile','desktop']){
 const c=await b.newContext(ua==='mobile'?{...devices['Pixel 5'],userAgent:'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'}:{});
 for(const [k,u] of targets){const p=await c.newPage();const nav=[];p.on('framenavigated',f=>{if(f===p.mainFrame())nav.push(f.url())});
  const resp=[];p.on('response',r=>{if(r.request().isNavigationRequest())resp.push([r.status(),r.url(),r.headers()['location']||null])});
  try{await p.goto(u,{waitUntil:'networkidle',timeout:45000});await p.waitForTimeout(4000)}catch(e){nav.push('ERR '+e.message.slice(0,100))}
  const html=await p.content().catch(()=>'');
  const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).filter(s=>/location|replaceState|pushState|m=1/.test(s)).map(s=>s.slice(0,600));
  out[k+'-'+ua]={finalUrl:p.url(),nav,resp,canonical:(html.match(/<link[^>]*rel=['"]canonical['"][^>]*>/i)||[null])[0],robots:(html.match(/<meta[^>]*name=['"]robots['"][^>]*>/gi)||[]),scripts};
  fs.writeFileSync(k+'-'+ua+'.html',html);await p.close()}
 await c.close()}
fs.writeFileSync('loc.json',JSON.stringify(out,null,1));await b.close()})();
