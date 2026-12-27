#!/usr/bin/env node
// 발행 전 다듬기 검사기 (MOTUS·Spec Insight·AI 브리핑 공용, 2026-12-26)
// 사용: node polish-guard.mjs <원본.html|txt> <다듬은.html|txt> [--names 이름1,이름2] [--json]
// 결과: PASS면 exit 0, FAIL이면 exit 1. FAIL이면 다듬은 글을 버리고 원본을 발행한다.
// 검사: 숫자(단위 포함)·날짜·따옴표 인용·「」 제목·링크 주소·영문/숫자 섞인 고유명사·표/강조/제목 칸 글자·지정 이름이
//       원본과 개수까지 같은지, 원본에 없는 숫자·인용·링크가 생기지 않았는지, 없는 경험담·취재 표현이 새로 생기지 않았는지,
//       AI 작성 표시가 지워지지 않았는지.
import {readFileSync} from 'node:fs';
const args=process.argv.slice(2);const files=args.filter(a=>!a.startsWith('--')&&args[args.indexOf(a)-1]!=='--names');
const givenNames=(args.includes('--names')?args[args.indexOf('--names')+1]:'').split(',').map(s=>s.trim()).filter(Boolean);
// 검증 방 지적(12/26): --names가 없어도 원본에서 이름 후보를 자동으로 뽑는다 — '·'·쉼표 나열 항목, 매체명(… 보도), 수치 앞 종목명(…이 1.88%).
function autoNames(text){const out=new Set();
  for(const m of text.matchAll(/[가-힣A-Za-z0-9]{2,}(?:[·,]\s?[가-힣A-Za-z0-9]{2,}){2,}/g))for(const w of m[0].split(/[·,]\s?/))if(/[가-힣]/.test(w)&&w.length>=2)out.add(w.replace(/(?:은|는|이|가|과|와|을|를|도|의)$/,''));
  for(const m of text.matchAll(/([가-힣A-Za-z0-9]{2,}) 보도/g))if(!/(?:은|는|이|가|을|를|의|에서|로)$/.test(m[1]))out.add(m[1]);
  for(const m of text.matchAll(/([가-힣A-Za-z]{2,})(?:이|가) [+\-−]?\d/g))if(!/^(?:종목|지수|금리|환율|응답자|기업)$/.test(m[1]))out.add(m[1]);
  return [...out].filter(w=>w.length>=2&&!/^(?:제품|기업|회사|응답자|시험|보도|이날|같은)$/.test(w));}
if(files.length<2){console.error('usage: polish-guard.mjs <before> <after> [--names a,b] [--json]');process.exit(3)}
const raw=[readFileSync(files[0],'utf8'),readFileSync(files[1],'utf8')];
const strip=h=>h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const cells=h=>[...h.matchAll(/<(td|th|b|strong|h[1-6]|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>strip(m[2])).filter(t=>t&&t.length<=60);
const hrefs=h=>[...h.matchAll(/href="([^"]+)"/gi)].map(m=>m[1]);
const all=(re,t)=>[...t.matchAll(re)].map(m=>m[0].replace(/\s+/g,''));
function facts(h){const t=strip(h);return{
  number:all(/[+\-−▲▼]?\d[\d,]*(?:\.\d+)?\s*(?:%p|%|bp|원|달러|억원|조원|만원|천원|억|조|만|개|명|건|배|년|월|일|시|분|초|위|종|편|점|kg|g|mm|cm|m|W|kW|L|ml|인치|GB|TB)?/g,t),
  quote:all(/"[^"]{2,300}"|“[^”]{2,300}”|「[^」]{1,200}」|'[^']{2,120}'/g,t),
  latin:all(/\b[A-Za-z][A-Za-z0-9.&\-]*[A-Za-z0-9]\b/g,t),
  link:hrefs(h),
  cell:cells(h),
  name:names.flatMap(n=>t.split(n).length>1?Array(t.split(n).length-1).fill(n):[]),
  text:t};}
const names=[...new Set([...givenNames,...autoNames(strip(raw[0]))])];
const [b,a]=raw.map(facts);
const count=xs=>xs.reduce((m,x)=>m.set(x,(m.get(x)||0)+1),new Map());
const problems=[];const factsMode=args.includes('--facts');// --facts: 새로 쓰기 모드. 개수 대신 '있고 없음'만 대조한다.
for(const k of ['number','quote','latin','link','cell','name']){const cb=count(b[k]),ca=count(a[k]);
  if(factsMode){if(k==='cell')continue;for(const x of cb.keys())if(!ca.has(x))problems.push(`${k} 빠짐: "${x}"`);for(const x of ca.keys())if(!cb.has(x))problems.push(`${k} 새로 생김: "${x}"`);continue}
  for(const [x,n] of cb)if((ca.get(x)||0)!==n)problems.push(`${k} 달라짐: "${x}" 원본 ${n}회 → 다듬은 글 ${ca.get(x)||0}회`);
  for(const [x,n] of ca)if(!cb.has(x))problems.push(`${k} 새로 생김: "${x}" ${n}회`);}
const fake=/직접 (?:써|사용해|입어|먹어|가 ?)\s?보[니았]|써 보니|사용해 보니|제가 |저는 |필자|기자가 |취재(?:한|해|진)|현장에서 만난|인터뷰(?:에서|한)|관계자는 말했다/g;
for(const m of new Set(a.text.match(fake)||[]))if(!(b.text.match(fake)||[]).includes(m))problems.push(`없던 경험·취재 표현 생김: "${m}"`);
const ai=/AI(?:가| 기반| 자동)? ?(?:작성|생성|요약|정리)|인공지능(?:이|으로)? ?(?:작성|생성)|자동 (?:작성|생성)/g;
for(const m of new Set(b.text.match(ai)||[]))if(!(a.text.match(ai)||[]).includes(m))problems.push(`AI 작성 표시 지워짐: "${m}"`);
// 검증 방 지적(12/26): 출처·확신·수량·조건 표현과 내용어 유지율도 대조한다.
const classes={
  source:/따르면|보도|밝|전했|전한|발표/g,
  interp:/풀이된다|해석된다|보인다|읽힌다|로 보면/g,
  modal:/수 있|수도 있|어렵|가능성|예상|전망|추정|예측|단정/g,
  quantity:/얼마나|무엇|모두|일부|대부분|이상|이하|넘게|넘는|뿐|가장|처음|전부|최대|최소/g,
  necessary:/(?:돼야|해야|어야|아야|여야|되어야)(?=[ .])/g,
  negation:/않|없|못|아니/g};
const groupTotal=new Set(['interp']);
for(const [k,re] of Object.entries(classes)){const xb=b.text.match(re)||[],xa=a.text.match(re)||[];
  if(factsMode){if(k==='quantity'||k==='necessary'){for(const x of new Set(xa))if(!xb.includes(x))problems.push(`${k} 새로 생김: "${x}"`)}if(k==='source'){for(const x of new Set(xb))if(!xa.includes(x))problems.push(`source 빠짐: "${x}"`)}if(k==='interp'&&xa.length<xb.length)problems.push(`해석 표시 줄어듦: ${xb.length} → ${xa.length}`);if(k==='negation'&&xa.length!==xb.length)problems.push(`부정 표현 개수 달라짐: ${xb.length} → ${xa.length}`);if(k==='modal'&&xa.length<xb.length)problems.push(`불확실 표시 줄어듦: ${xb.length} → ${xa.length}`);continue}
  if(groupTotal.has(k)){if(xb.length!==xa.length)problems.push(`${k} 개수 달라짐: ${xb.length} → ${xa.length}`);continue}
  const cb=count(xb),ca=count(xa);for(const x of new Set([...cb.keys(),...ca.keys()]))if((cb.get(x)||0)!==(ca.get(x)||0))problems.push(`${k} 달라짐: "${x}" ${cb.get(x)||0} → ${ca.get(x)||0}`);}
const stems=t=>new Set((t.match(/[가-힣]{2,}/g)||[]).map(w=>w.slice(0,2)));
const sb=stems(b.text),sa=stems(a.text),kept=[...sb].filter(x=>sa.has(x)).length/Math.max(1,sb.size);
if(!factsMode&&kept<0.85)problems.push(`내용어 유지율 낮음: ${kept.toFixed(2)} (<0.85) — 빠진 구절 확인 필요`);
const ratio=1-lcsRatio(b.text,a.text);
function lcsRatio(x,y){const s=x.split(/(?<=[.!?다요])\s+/),t=new Set(y.split(/(?<=[.!?다요])\s+/));return s.filter(z=>t.has(z)).length/Math.max(1,s.length)}
const verdict=problems.length?'FAIL':'PASS';
const out={verdict,problems,sentencesTouched:Number(ratio.toFixed(2)),contentKept:Number(kept.toFixed(2)),counts:Object.fromEntries(['number','quote','latin','link','cell','name'].map(k=>[k,b[k].length]))};
if(args.includes('--json'))console.log(JSON.stringify(out,null,1));else{console.log(`${verdict} (바뀐 문장 비율 ${out.sentencesTouched}, 내용어 유지 ${out.contentKept}, 대조 항목 ${JSON.stringify(out.counts)})`);problems.slice(0,30).forEach(p=>console.log(' - '+p));}
if(args.includes("--debug-names"))console.error(names.join("|"));
process.exit(problems.length?1:0);
