/**
 * MOT-121(12/27): 증권사 인용이 말한 그날 등락(“앤트로픽이 10% 넘게 급등”)이 같은 거래일 수집 시세(ANT +2.97%)와
 * 어긋나면 그 문장을 쓰지 않는다. '회사 이름 → N% → 오르내림' 순서로 분명히 적은 것만 대조한다. 주간·연초·장중·시간 외처럼
 * 기간이 다른 말, 전망·실적 수치가 있는 문장은 대조하지 않는다(놓칠 수는 있어도 맞는 인용을 지우지 않는 쪽).
 */
export interface KnownMove {name:string;changePct:number}

const OTHER_WINDOW=/전일|전날|어제|한때|출발|대만|가권|주간|이번 ?주|지난 ?주|한 ?주|이달|지난 ?달|이번 ?달|월간|올해|연초|연간|분기|시간 ?외|프리 ?마켓|애프터 ?마켓|장 ?중|장 ?초|최근|누적|이틀|거래일|이후|52주|상장|공모|목표|전망|예상|전년|매출|영업이익|순이익|점유율|지분/;
// '상승할 수', '하락하면', '하락하지 않았다', '상승 여력': said of a move that did not happen. '급등하면서' did happen.
const NOT_REALIZED=/^\s*(?:할|될|한다면|하면(?!서)|하지|지 ?않|하더라도|해야|시(?:\s|에|$)|때|경우|가능|여력|여지|압력)/;
// A digest heading naming a longer period decides it for its bullets; a date or '간밤' in a heading does not.
const PERIOD_HEADING=/주간|월간|연간|분기|올해|이번 ?주|지난 ?주|한 ?주|이달|지난 ?달|이번 ?달/;

export function otherWindow(heading:string):boolean {return PERIOD_HEADING.test(heading)}

const UP=/^(?:급등|상승|올랐|오른|뛰|폭등|강세)/;

const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

/** The first claim in the text that the collected move contradicts, or null. */
export function contradictedMove(text:string,moves:KnownMove[],session:string|null=null):string|null {
  // A sentence dated to another day than the session (or the Korean morning after it) is about another close.
  const days=session?[0,1].map(add=>new Date(Date.parse(`${session}T00:00:00Z`)+add*86400000).getUTCDate()):null;
  for(const sentence of text.split(/(?<=[.!?])(?<!\d\.(?=\d))\s+|…|\n/)){
    if(OTHER_WINDOW.test(sentence))continue;
    const dated=sentence.match(/(?<![\d월])(\d{1,2})일(?![간 ]*(?:만|연속))/);
    if(days&&dated&&!days.includes(Number(dated[1])))continue;
    for(const move of moves){
      // Nothing between the name and the figure may be another subject: no comma, other figure or second company.
      const claim=new RegExp(`(?<![가-힣A-Za-z])${escape(move.name)}(?:\\([A-Z.]+\\))?(?:은|는|이|가|도)?\\s*(?:주가(?:는|가)?\\s*)?([+-]?\\d+(?:\\.\\d+)?)%\\s*(넘게|이상|가까이|가량|안팎)?\\s*(급등|급락|상승|하락|올랐|오른|내렸|내린|뛰|폭등|폭락|강세|약세)`);
      const match=sentence.match(claim);if(!match)continue;
      // A joint figure ('엔비디아와 메타가 4% 상승') is not this company's alone.
      // Joint only when a listed company sits right before the separator ('엔비디아, 메타 10% 급등'). A clause comma
      // ('강화됐지만, 앤트로픽이') or '엔비디아 4% 상승, 메타 10% 급등' is not a joint figure.
      const before=sentence.slice(0,match.index),joint=moves.some(other=>new RegExp(`${escape(other.name)}(?:\\([A-Z.]+\\))?(?:와|과|\\s*[·,])\\s*$`).test(before));
      if(joint||NOT_REALIZED.test(sentence.slice(match.index!+match[0].length)))continue;
      const size=Math.abs(Number(match[1])),up=UP.test(match[3]!),actual=move.changePct;
      const wrongWay=Math.abs(actual)>0.5&&(actual>0)!==up;
      const wrongSize=match[2]==='넘게'||match[2]==='이상'?Math.abs(actual)<size-1:Math.abs(Math.abs(actual)-size)>2;
      if(wrongWay||wrongSize)return match[0];
    }
  }
  return null;
}
