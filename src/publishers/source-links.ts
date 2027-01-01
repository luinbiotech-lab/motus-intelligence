/**
 * Reader-facing source links (Clark order #196, indexing, 2026-12-24).
 *
 * Measured on the 24 press articles of 12/15–12/24 (ops-data published-unit.json): Korea and US articles carried
 * 30–36 links, and 11–14 of them were raw data endpoints (Yahoo chart/spark/trending JSON, m.stock.naver.com/api,
 * api.stock.naver.com, Treasury XML, FRED CSV). A reader who opens one gets JSON, CSV or XML. The data is still
 * collected from those endpoints; only what the article links changes:
 *  - an endpoint with an exact human page for the same series links that page (Yahoo quote history, FRED series,
 *    Treasury yield-curve text view; the Yahoo history and Treasury TextView forms are the ones the code already used);
 *  - any other raw endpoint is printed as plain-text attribution with no link (provenance stays on the page);
 *  - every other URL (articles, broker PDFs, official pages) is linked as before.
 */
const YAHOO_API=/^query[12]\.finance\.yahoo\.com$/i;
const NAVER_API=(host:string,path:string)=>/^api\.stock\.naver\.com$/i.test(host)||(/^m\.stock\.naver\.com$/i.test(host)&&/^\/api\//i.test(path));
const TREASURY_VIEW='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView';

/** The URL the article links for a source, or null when the source is shown as plain text (raw data endpoint). */
export function readerSourceUrl(url:string):string|null {
  let parsed:URL;try{parsed=new URL(url)}catch{return url}
  const host=parsed.hostname,path=parsed.pathname;
  if(YAHOO_API.test(host)){
    const symbol=path.match(/^\/v8\/finance\/chart\/([^/]+)\/?$/)?.[1];
    return symbol&&/^[A-Za-z0-9.%^=_-]+$/.test(symbol)?`https://finance.yahoo.com/quote/${symbol}/history/`:null;
  }
  if(NAVER_API(host,path))return null;
  if(/^fred\.stlouisfed\.org$/i.test(host)&&/^\/graph\/fredgraph\.csv$/i.test(path)){
    const id=parsed.searchParams.get('id');
    return id&&/^[A-Z0-9]+$/.test(id)?`https://fred.stlouisfed.org/series/${id}`:null;
  }
  if(/^home\.treasury\.gov$/i.test(host)&&/\/interest-rates\/(?:pages\/xml|daily-treasury-rates\.csv)/i.test(path)){
    const month=parsed.searchParams.get('field_tdr_date_value_month')??path.match(/\/all\/(\d{6})$/)?.[1]??null;
    if(month&&/^\d{6}$/.test(month))return `${TREASURY_VIEW}?field_tdr_date_value_month=${month}&type=daily_treasury_yield_curve`;
    const year=parsed.searchParams.get('field_tdr_date_value');
    if(year&&/^\d{4}$/.test(year))return `${TREASURY_VIEW}?type=daily_treasury_yield_curve&field_tdr_date_value=${year}`;
    return null;
  }
  if(/^cdn\.cboe\.com$/i.test(host)&&/\/VIX_History\.csv$/i.test(path))return 'https://www.cboe.com/tradable-products/vix';
  if(/\.(?:json|csv|xml)$/i.test(path))return null;
  return url;
}

/**
 * Link budget (Clark order #196, 2026-12-26). Published daily posts carried about 30 anchors (24–33 measured on the
 * 12/22–12/25 korea/us/ai units, 22–26 on the 12/07 and 12/14 weekly outlooks); top-ranking comparable pages carry
 * 5–8. A post body now carries at most MAX_BODY_ANCHORS anchors. Every source stays listed by name; only the anchor
 * is dropped:
 *  - one source link per domain (per-row quote pages such as eight Yahoo Finance stock histories, or several broker
 *    PDFs on stock.pstatic.net, keep one link; the other entries are plain-text attribution);
 *  - a source repeated inside a paragraph ('[리포트 원문]') is not linked again; the source list names it;
 *  - entries beyond the budget are plain text.
 */
export const MAX_BODY_ANCHORS=10;
export const countAnchors=(html:string)=>(html.match(/<a\s/gi)??[]).length;
/** The host a link counts against (www. ignored), or '' when the URL does not parse. */
export function linkDomain(url:string):string {try{return new URL(url).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}}
/**
 * Which entries keep their anchor: the first entry of each domain, in list order, until the budget is spent. An
 * entry whose href is null (raw endpoint with no reader page) never takes a link. Returns the kept indexes.
 */
export function pickLinkedSources<T>(items:readonly T[],href:(item:T)=>string|null,budget:number):Set<number> {
  const kept=new Set<number>(),domains=new Set<string>();
  items.forEach((item,index)=>{
    if(kept.size>=budget)return;
    const url=href(item);if(!url)return;
    const domain=linkDomain(url)||url;if(domains.has(domain))return;
    domains.add(domain);kept.add(index);
  });
  return kept;
}
