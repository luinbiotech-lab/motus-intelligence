// Temporary (order #354): top Naver blog posts for the 12/28 Korea article's keywords. Prints results only, never the key.
import {contentFeatures} from '../dist/src/operations/traffic.js';
const headers={'X-NCP-APIGW-API-KEY-ID':process.env.NAVER_SEARCH_CLIENT_ID?.trim(),'X-NCP-APIGW-API-KEY':process.env.NAVER_SEARCH_CLIENT_SECRET?.trim()};
for(const keyword of ['코스피 마감','12월 28일 코스피 마감']){
 const r=await fetch(`https://naverapihub.apigw.ntruss.com/search/v1/blog?query=${encodeURIComponent(keyword)}&display=10&sort=sim`,{headers,signal:AbortSignal.timeout(20000)});
 console.log(`== ${keyword} HTTP ${r.status}`);if(!r.ok)continue;
 const items=(await r.json()).items??[];
 for(const [i,item] of items.entries()){
  console.log(`#${i+1} ${item.postdate} ${String(item.title).replace(/<[^>]+>/g,'')} ${item.link}`);
  if(i>=3)continue;
  try{const page=await fetch(String(item.link).replace('://blog.naver.com','://m.blog.naver.com'),{headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'},signal:AbortSignal.timeout(15000)});
   const html=await page.text(),body=html.match(/<div class="se-main-container"[\s\S]*?(?=<div class="(?:post_footer|se-viewer-footer)|<\/body>)/)?.[0]??html;
   console.log('  features',JSON.stringify(contentFeatures(body)));
   console.log('  opening',body.replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim().slice(0,700));
  }catch(e){console.log('  page',e.name)}
 }
}
