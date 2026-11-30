/**
 * MO-33 (2026-11-30): per-publisher funnel for the AI article's official candidates.
 * The 11/23 and 11/30 Monday HOLDs (single-publisher → diversity gate) could not be traced from the run log:
 * feed items removed during screening left no record, and SYNTHESIS_NULL did not say which rule failed.
 * This summary is logged next to AI_CANDIDATES. It is diagnostics only and never changes a gate or selection.
 */
export type AIScreeningReason='OFF_DOMAIN'|'ALREADY_PUBLISHED'|'DUPLICATE_LINK'|'DUPLICATE_TITLE'|'NOT_NEWS_LIKE'|'NOT_AI_HEADLINE'|'OUTSIDE_WINDOW';
export interface AIScreeningDrop {publisher:string;reason:AIScreeningReason}
export interface AIScreeningPublisherRow {publisher:string;pool:number;kept:number;fetched:number;events:number;dropped:Partial<Record<AIScreeningReason,number>>}
export interface AIScreeningSummary {publishers:AIScreeningPublisherRow[];eventPublishers:number;fetchedNotEvent:number;emptyAfterScreening:string[]}

export function summarizeAIScreening(input:{pool:string[];drops:AIScreeningDrop[];kept:string[];fetched:string[];events:string[]}):AIScreeningSummary {
  const rows=new Map<string,AIScreeningPublisherRow>();
  const row=(publisher:string)=>{let value=rows.get(publisher);if(!value){value={publisher,pool:0,kept:0,fetched:0,events:0,dropped:{}};rows.set(publisher,value)}return value};
  for(const publisher of input.pool)row(publisher).pool++;
  for(const drop of input.drops){const value=row(drop.publisher);value.dropped[drop.reason]=(value.dropped[drop.reason]??0)+1}
  for(const publisher of input.kept)row(publisher).kept++;
  for(const publisher of input.fetched)row(publisher).fetched++;
  for(const publisher of input.events)row(publisher).events++;
  const publishers=[...rows.values()];
  return {
    publishers,
    eventPublishers:publishers.filter(value=>value.events>0).length,
    fetchedNotEvent:publishers.reduce((sum,value)=>sum+value.fetched-value.events,0),
    // A feed that answered but had nothing left after screening: the supply side of a diversity HOLD.
    emptyAfterScreening:publishers.filter(value=>value.pool>0&&value.kept===0).map(value=>value.publisher)
  };
}
