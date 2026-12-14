/**
 * Daily report output mode (2026-12-13, indexing fix: fewer thin/duplicate blog posts).
 * config/daily-report.json {"blogPost": false} = the report is a PDF on Google Drive plus a Telegram notice only; no new
 * Blogger post. Existing report posts and the '리포트' hub stay. A missing or unreadable file keeps the earlier behaviour
 * (blog post), so the switch only changes output when it is explicitly set.
 */
export const DAILY_REPORT_DONE_EVENTS=['PUBLISHED','SKIPPED_EXISTING','PDF_ONLY'] as const;
export function dailyReportBlogPost(configText:string|null):boolean{
  if(!configText)return true;
  try{const parsed=JSON.parse(configText) as {blogPost?:unknown};return parsed.blogPost!==false}catch{return true}
}
/** The ledger entry that closes a date: a later run of the same date skips (no second PDF, post or notice). */
export function reportDoneEntry<T extends {event:string}>(prior:T[]):T|undefined{
  return prior.find(item=>(DAILY_REPORT_DONE_EVENTS as readonly string[]).includes(item.event));
}
