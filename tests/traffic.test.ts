import test from 'node:test';
import assert from 'node:assert/strict';
import {articleKeywordFallbacks,articleKeywords,contentFeatures,fillEmptyDatalabSeries} from '../src/operations/traffic.js';

test('article keywords: the market phrase plus the headline head without figures', () => {
  assert.deepEqual(articleKeywords('코스피 3.59% 급락해 5,648…검색 1위 삼성전자 3.1% 하락',['국내증시']),['코스피 마감','코스피']);
  assert.deepEqual(articleKeywords('뉴욕증시 3대 지수 혼조…오라클 5.8% 급등',['미국증시']),['뉴욕증시 마감','뉴욕증시 지수 혼조']);
  assert.equal(articleKeywords('엔비디아가 공개한 도시 운영에 적용되는 AI 에이전트',['AI 인텔리전스'])[0],'AI 뉴스');
});

test('DataLab fallbacks: shorter headline heads, never the primary keywords (MOT-045, MO-7)', () => {
  const title='AMD 8.8% 급락…증권가가 짚은 AI 투자 쟁점';
  assert.deepEqual(articleKeywords(title,['AI 인텔리전스']),['AI 뉴스','AMD 급락']);
  assert.deepEqual(articleKeywordFallbacks(title,['AI 인텔리전스']),['AMD','AMD 주가']);
  // Index headlines have no company word to fall back to; the market phrase is already primary.
  assert.deepEqual(articleKeywordFallbacks('코스피 3.59% 급락해 5,648…검색 1위 삼성전자 3.1% 하락',['국내증시']),[]);
  assert.deepEqual(articleKeywordFallbacks('주간 증시 전망(11/16~11/20)｜엔비디아 실적 주목',['주간 증시']),['주간 증시','증시 전망']);
});

test('empty DataLab series is retried with the next fallback and the empty keyword names its replacement (MO-7)', async () => {
  const calls:string[][]=[];
  const out=await fillEmptyDatalabSeries([{keyword:'AI 뉴스',series:[['2026-11-16',100]]},{keyword:'AMD 급락',series:[]}],['AMD','AMD 주가'],async keywords=>{calls.push(keywords);return [{keyword:'AMD',series:[['2026-11-16',42]]},{keyword:'AMD 주가',series:[]}]});
  assert.deepEqual(calls,[['AMD','AMD 주가']]);
  assert.deepEqual(out,[{keyword:'AI 뉴스',series:[['2026-11-16',100]]},{keyword:'AMD 급락',series:[],emptyFallback:'AMD'},{keyword:'AMD',series:[['2026-11-16',42]],fallbackFor:'AMD 급락'}]);
  // Nothing empty → no extra request.
  const full=await fillEmptyDatalabSeries([{keyword:'코스피',series:[['2026-11-16',1]]}],['x'],async()=>{throw new Error('must not query')});
  assert.deepEqual(full,[{keyword:'코스피',series:[['2026-11-16',1]]}]);
  // Fallbacks also empty, or none left → the empty keyword says so (null) instead of silently vanishing.
  assert.deepEqual(await fillEmptyDatalabSeries([{keyword:'AMD 급락',series:[]}],['AMD'],async()=>[{keyword:'AMD',series:[]}]),[{keyword:'AMD 급락',series:[],emptyFallback:null}]);
  assert.deepEqual(await fillEmptyDatalabSeries([{keyword:'AMD 급락',series:[]}],[],async()=>{throw new Error('must not query')}),[{keyword:'AMD 급락',series:[],emptyFallback:null}]);
});

test('content features count text, images, charts, headings, tables and links', () => {
  const f=contentFeatures('<h2>제목</h2><p>본문 &amp; 내용</p><img src="a"><svg></svg><table></table><a href="x">링크</a><script>x()</script>');
  assert.deepEqual(f,{textLength:'제목 본문 내용 링크'.length,imageCount:1,chartCount:1,headingCount:1,tableCount:1,linkCount:1});
});

test('market titles carry 마감 and the exact close, no calendar date (owner 2026-11-05, #97)', async () => {
  const {koreaTitleHead}=await import('../src/operations/market-deep-collect.js');
  const {evaluateEditorialQuality,titleContainsCalendarDate}=await import('../src/production/editorial-quality.js');
  assert.equal(koreaTitleHead(-3.59,5648.79),'코스피 마감, 3.59% 급락 5,648.79');
  assert.equal(koreaTitleHead(0.62,5683.1),'코스피 마감, 0.62% 상승 5,683.10');
  assert.equal(koreaTitleHead(null,5683.1),null);
  // '하락…하락' is avoided: the index takes the verb form when the focus repeats the word (#100 review).
  assert.equal(koreaTitleHead(-1.236,5937,'검색 1위 삼성전자 4.8% 하락'),'코스피 마감, 1.24% 내려 5,937.00');
  assert.equal(koreaTitleHead(-1.236,5937,'검색 1위 삼성전자 4.8% 상승'),'코스피 마감, 1.24% 하락 5,937.00');
  for(const title of ['코스피 마감, 3.59% 급락 5,648.79…검색 1위 삼성전자 3.1% 하락','뉴욕증시 마감, 3대 지수 혼조…오라클 5.8% 급등']){
    assert.equal(titleContainsCalendarDate(title),false,title);
    const html='<article style="max-width:100%;overflow-x:hidden"><p>검증된 시장 사실을 충분한 문장으로 설명하고 배경과 맥락을 함께 제시한다. 독자는 원문을 열지 않아도 핵심 흐름을 이해할 수 있다.</p><p>두 번째 문단에서는 움직임의 의미와 산업 연결을 구체적으로 정리하고 과장된 인과관계를 피한다. 숫자는 검증된 값만 쓴다.</p><p>마지막 문단에서는 다음 거래일에 확인할 변수를 제시하고 검증된 출처만 연결한다. 투자 권유가 아니다.</p></article>';
    const reasons=evaluateEditorialQuality(title,html).reasons.filter(reason=>/title/.test(reason));
    assert.deepEqual(reasons,[],title);
  }
});

test('articles link recent MOTUS posts (internal links for indexing), only blog URLs, never as sources', async () => {
  const {relatedPosts}=await import('../src/publishers/editorial-article.js');
  const html=relatedPosts([{title:'코스피 마감, 0.62% 상승 5,683.10',url:'https://motusnova.blogspot.com/2026/11/a.html',label:'국내증시',published:'2026-11-05'},{title:'외부 글',url:'https://example.com/x',label:'',published:''},{title:'핵심 내용 정리',url:'https://motusnova.blogspot.com/2026/11/b.html',label:'',published:''}]);
  assert.match(html,/data-section="related-posts"/);
  assert.match(html,/href="https:\/\/motusnova\.blogspot\.com\/2026\/11\/a\.html"/);
  assert.doesNotMatch(html,/example\.com|핵심 내용/);
  assert.equal(relatedPosts([]),'');assert.equal(relatedPosts(undefined),'');
  // A risky title drops that post only, never the article (#100 review).
  const risky=['링크 https://x.example 포함','MANUAL_VERIFIED 상태','researchId 노출','sample marker 글'].map((title,index)=>({title,url:`https://motusnova.blogspot.com/2026/11/r${index}.html`,label:'',published:''}));
  assert.equal(relatedPosts(risky),'');
  assert.match(relatedPosts([...risky,{title:'S&P 500 상승',url:'https://motusnova.blogspot.com/2026/11/ok.html',label:'미국증시',published:'2026-11-05'}]),/ok\.html/);
});

test('US title names the biggest index move when all three agree (owner 2026-11-07, #97 P2)', async () => {
  const {usIndexPhrase}=await import('../src/operations/market-deep-collect.js');
  assert.equal(usIndexPhrase([{name:'S&P 500',value:-3.1},{name:'나스닥',value:-5.52},{name:'다우',value:-1.9}]),'3대 지수 하락·나스닥 5.5% 급락');
  assert.equal(usIndexPhrase([{name:'S&P 500',value:1.52},{name:'나스닥',value:2.41},{name:'다우',value:0.84}]),'3대 지수 상승·나스닥 2.4% 상승');
  assert.equal(usIndexPhrase([{name:'S&P 500',value:0.3},{name:'나스닥',value:0.6},{name:'다우',value:0.1}]),'3대 지수 상승');
  assert.equal(usIndexPhrase([{name:'S&P 500',value:0.3},{name:'나스닥',value:-0.6},{name:'다우',value:0.1}]),'3대 지수 혼조');
  assert.equal(usIndexPhrase([{name:'',value:-2},{name:'',value:-3},{name:'',value:-1}]),'3대 지수 하락');
});

test('market-close titles lead with the session date; the gate allows only that date (owner 2026-11-07, #97)', async () => {
  const {sessionDatePrefix}=await import('../src/operations/market-deep-collect.js');
  const {evaluateEditorialQuality,titleContainsCalendarDate,SESSION_DATE_PREFIX}=await import('../src/production/editorial-quality.js');
  assert.equal(sessionDatePrefix('2026-11-06'),'11월 6일 ');assert.equal(sessionDatePrefix('bad'),'');
  for(const title of ['11월 6일 코스피 마감, 5.28% 급락해 5,383.80…검색 1위 삼성전자 7.6% 급락','11월 5일 뉴욕증시 마감, 3대 지수 하락·나스닥 5.5% 급락…AMD 17% 급락']){
    assert.match(title,SESSION_DATE_PREFIX);assert.equal(titleContainsCalendarDate(title.replace(SESSION_DATE_PREFIX,'')),false,title);
    const result=evaluateEditorialQuality(title,'<article><p>'+'코스피와 뉴욕증시 흐름을 정리했다. '.repeat(40)+'</p></article>');
    assert.ok(!result.reasons.includes('calendar date exposed in title'),title);
  }
  for(const title of ['AI 투자 11월 6일 핵심','11월 6일 AI 뉴스, 엔비디아 상승','코스피 마감 11월 6일, 급락']){
    assert.ok(evaluateEditorialQuality(title,'<article><p>'+'코스피와 뉴욕증시 흐름을 정리했다. '.repeat(40)+'</p></article>').reasons.includes('calendar date exposed in title'),title);
  }
});

test('SmartEditor headings are quotation components and large-font paragraphs (MOT-037)', async () => {
  const {headingCount,contentFeatures}=await import('../src/operations/traffic.js');
  const naver='<div class="se-component se-text"><p class="se-text-paragraph"><span class="se-fs-fs24">1. 코스피 급락</span></p><p class="se-text-paragraph"><span class="se-fs-fs15">본문</span></p></div>'
    +'<div class="se-component se-quotation"><blockquote>2. 반도체</blockquote></div><div class="se-component se-text"><p class="se-text-paragraph"><span class="se-fs-fs30">3. 전망</span><span class="se-fs-fs30">!</span></p></div>';
  assert.equal(headingCount(naver),3);
  assert.equal(contentFeatures('<article><h2>a</h2><h3>b</h3><p>c</p></article>').headingCount,2);
  assert.equal(headingCount('<div class="se-component se-text"><p class="se-text-paragraph"><span class="se-fs-fs16">x</span></p></div>'),0);
});

test('search console page key merges ?m=1, http and fragments (MOT-050)', async () => {
  const {normalizeBlogUrl}=await import('../src/operations/traffic.js');
  const key='https://motusnova.blogspot.com/2026/11/a.html';
  for(const url of [key,key+'?m=1','http://MotusNova.blogspot.com/2026/11/a.html?m=1#x'])assert.equal(normalizeBlogUrl(url),key);
  assert.equal(normalizeBlogUrl('not a url?m=1'),'not a url');
});

test('search console pages keep every page row as per-page totals (MOT-050, MO-5)', async () => {
  const {searchConsolePages}=await import('../src/operations/traffic.js');
  const a='https://motusnova.blogspot.com/2026/11/a.html',b='https://motusnova.blogspot.com/2026/11/b.html';
  const pages=searchConsolePages([
    {keys:[a,'2026-11-18'],clicks:1,impressions:10,position:4},
    {keys:[a+'?m=1','2026-11-19'],clicks:0,impressions:30,position:8},
    {keys:[b,'2026-11-19'],clicks:2,impressions:5,position:2},
    {keys:['https://motusnova.blogspot.com/','2026-11-19'],clicks:0,impressions:0},
    {keys:[]},
  ]);
  assert.equal(pages.length,3);
  assert.deepEqual(pages[0],{page:a,clicks:1,impressions:40,ctr:1/40,position:7,dates:['2026-11-18','2026-11-19'],variants:[a,a+'?m=1']});
  assert.equal(pages[1]?.page,b);
  assert.equal(pages[2]?.ctr,null);assert.equal(pages[2]?.position,null);
  assert.equal(searchConsolePages([{keys:[a,'d'],impressions:1},{keys:[b,'d'],impressions:2}],1)[0]?.page,b);
});

test('MO-37: a redirect to google.com/sorry is RATE_LIMITED (not measured), not a Blogger chain result', async()=>{
  const {chainMeasurement,isGoogleBotCheck}=await import('../src/operations/traffic.js');
  const start='https://motusnova.blogspot.com/2026/11/sample.html';
  // 11/26 shape: 302 to the bot-check page, which answers 429.
  assert.deepEqual(chainMeasurement([{status:302,location:'https://www.google.com/sorry/index?continue=https://motusnova.blogspot.com/2026/11/sample.html'}],start),{measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'});
  assert.deepEqual(chainMeasurement([{status:302,location:'https://www.google.com/sorry/index?continue=x'},{status:429,location:null}],start),{measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'});
  assert.equal(isGoogleBotCheck('https://www.google.co.kr/sorry/index?q=1'),true);
  assert.equal(isGoogleBotCheck('/sorry/index','https://www.google.com/search'),true);
});

test('MO-37: the normal Blogger chains stay MEASURED (desktop 200, smartphone 302 → ?m=1 → 200, ?m=1 503)', async()=>{
  const {chainMeasurement,isGoogleBotCheck}=await import('../src/operations/traffic.js');
  const start='https://motusnova.blogspot.com/2026/11/sample.html';
  assert.deepEqual(chainMeasurement([{status:200,location:null}],start),{measurement:'MEASURED'});
  assert.deepEqual(chainMeasurement([{status:302,location:start+'?m=1'},{status:200,location:null}],start),{measurement:'MEASURED'});
  // A Blogger 503 is a real answer from the blog, not a Google bot check: kept as measured (judged in the report).
  assert.deepEqual(chainMeasurement([{status:302,location:start+'?m=1'},{status:503,location:null}],start),{measurement:'MEASURED'});
  // A page whose own path is /sorry on the blog is not Google's bot check.
  assert.equal(isGoogleBotCheck('https://motusnova.blogspot.com/sorry/index'),false);
  assert.equal(isGoogleBotCheck(null),false);
});

test('MO-37: a 429 from the blog itself is RATE_LIMITED and the summary counts measured vs not measured', async()=>{
  const {chainMeasurement,chainSummary}=await import('../src/operations/traffic.js');
  assert.deepEqual(chainMeasurement([{status:429,location:null}],'https://motusnova.blogspot.com/'),{measurement:'RATE_LIMITED',reason:'HTTP_429'});
  assert.deepEqual(chainSummary([{measurement:'MEASURED'},{measurement:'RATE_LIMITED'},{measurement:'RATE_LIMITED'},{error:'timeout'}]),{total:4,measured:1,rateLimited:2,errors:1});
});

test('canonical is read in either attribute order (Blogger writes href first)', async () => {
  const {canonicalHref}=await import('../src/operations/traffic.js');
  assert.equal(canonicalHref(`<link href="https://motusnova.blogspot.com/2026/11/3-70.html" rel="canonical">`),'https://motusnova.blogspot.com/2026/11/3-70.html');
  assert.equal(canonicalHref(`<link rel='canonical' href='https://a.example/x'/>`),'https://a.example/x');
  assert.equal(canonicalHref(`<link rel="alternate" href="https://a.example/feed">`),null);
});

test('MO-86: AI headline keywords drop particles and the announcing verb (12/9·12/12·12/14·12/16 titles)', () => {
  const ai=['AI 인텔리전스'];
  assert.deepEqual(articleKeywords('메타가 공개한 신규 AI 제품·기능, 구글 움직임까지 읽기',ai),['AI 뉴스','메타 신규 AI']);
  assert.deepEqual(articleKeywords('구글의 Farm Bureau와의 AI 협력, AI 시장 구도를 바꿀까',ai),['AI 뉴스','구글 Farm Bureau']);
  assert.deepEqual(articleKeywords('오픈AI가 공개한 신규 AI 제품·기능, 실제 도입으로 이어질까',ai),['AI 뉴스','오픈AI 신규 AI']);
  assert.deepEqual(articleKeywords('아마존웹서비스(AWS)가 공개한 Amazon Bedrock 신규 기능, 엔비디아 움직임까지 읽기',ai),['AI 뉴스','아마존웹서비스 AWS Amazon']);
  assert.equal(articleKeywordFallbacks('메타가 공개한 신규 AI 제품·기능, 구글 움직임까지 읽기',ai).includes('메타 주가'),true);
});

test('MO-86: nouns that only end like a particle are kept, and market keywords are unchanged', () => {
  assert.deepEqual(articleKeywords('12월 16일 코스피 마감, 0.59% 올라 5,039.69…삼성전자 1.3% 상승',['국내증시']),['코스피 마감','코스피']);
  assert.deepEqual(articleKeywords('12월 15일 뉴욕증시 마감, 3대 지수 하락·다우 1.6% 하락…오라클 9.9% 급등',['미국증시']),['뉴욕증시 마감','뉴욕증시']);
  assert.deepEqual(articleKeywords('엔비디아 3.1% 하락…증권가가 짚은 AI 투자 쟁점',['AI 인텔리전스']),['AI 뉴스','엔비디아 하락']);
  assert.equal(articleKeywords('전문가 전망 엇갈린 디스플레이 업황',['AI 인텔리전스'])[1],'전문가 전망 엇갈린');
  assert.equal(articleKeywords('주가 효과 회의 정리',['AI 인텔리전스'])[1],'주가 효과 회의');
  assert.equal(articleKeywords('LG디스플레이 공급 확대',['AI 인텔리전스'])[1],'LG디스플레이 공급 확대');
});
