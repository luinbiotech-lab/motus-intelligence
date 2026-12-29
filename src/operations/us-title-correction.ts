/**
 * Correction of an already published US article whose headline ends in a move that prints as 0.0% (12/29: '…엔비디아
 * 0.0% 상승'). The same post is republished in place: the stock tail is replaced by the largest index move from the
 * article's own stored history, or dropped when the index phrase already names it. Any other title returns null.
 */
import type {USMarketDailyViewModel} from '../intelligence/daily-masters.js';
import {usIndexFocus} from './market-deep-collect.js';

const INDEX_NAMES:Record<string,string>={sp500:'S&P 500',nasdaq:'나스닥','dow-jones':'다우'};

export function correctUSTitle(view:USMarketDailyViewModel):{view:USMarketDailyViewModel;titleBefore:string;titleAfter:string}|null {
  const head=view.title.match(/^(.*뉴욕증시 마감, .*(3대 지수 (?:상승|하락|혼조).*))…[^…]+ 0\.0% (?:상승|하락)$/);
  if(!head)return null;
  const changes=(view.marketHistory?.series??[]).filter(item=>INDEX_NAMES[item.key]).map(item=>({name:INDEX_NAMES[item.key]!,value:item.latestChangePct}));
  const focus=usIndexFocus(changes,head[2]!),title=focus?`${head[1]}…${focus}`:head[1]!;
  return {view:{...view,title},titleBefore:view.title,titleAfter:title};
}
