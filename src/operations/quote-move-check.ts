/**
 * MOT-121(12/27): 증권사 인용이 말한 그날 등락(“앤트로픽이 10% 넘게 급등”)이 같은 거래일 수집 시세(ANT +2.97%)와
 * 어긋나면 그 문장을 쓰지 않는다. '회사 이름 → N% → 오르내림' 순서로 분명히 적은 것만 대조한다. 주간·연초·장중·시간 외처럼
 * 기간이 다른 말, 전망·실적 수치가 있는 문장은 대조하지 않는다(놓칠 수는 있어도 맞는 인용을 지우지 않는 쪽).
 */
export interface KnownMove {name:string;changePct:number}

const OTHER_WINDOW=/전일|전날|간밤|어제|한때|출발|\d{1,2}일 |대만|가권|주간|이번 ?주|지난 ?주|한 ?주|이달|지난 ?달|이번 ?달|월간|올해|연초|연간|분기|시간 ?외|프리 ?마켓|애프터 ?마켓|장 ?중|장 ?초|최근|누적|이틀|거래일|이후|52주|상장|공모|목표|전망|예상|전년|매출|영업이익|순이익|점유율|지분/;
// '상승할 수', '하락하면', '하락하지 않았다', '상승 여력': said of a move that did not happen.
const NOT_REALIZED=/^\s*(?:할|될|한다|하면|하지|지 ?않|했다가|한 ?뒤|하더라도|해야|시(?:\s|에|$)|때|경우|가능|여력|여지|압력)/;

/** True when the text speaks of a period other than the session (a digest heading decides this for its bullets). */
export function otherWindow(text:string):boolean {return OTHER_WINDOW.test(text)}

const UP=/^(?:급등|상승|올랐|오른|뛰|폭등|강세)/;

const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

/** The first claim in the text that the collected move contradicts, or null. */
export function contradictedMove(text:string,moves:KnownMove[]):string|null {
  for(const sentence of text.split(/(?<=[.!?])(?<!\d\.(?=\d))\s+|…|\n/)){
    if(OTHER_WINDOW.test(sentence))continue;
    for(const move of moves){
      // Nothing between the name and the figure may be another subject: no comma, other figure or second company.
      const claim=new RegExp(`(?<![가-힣A-Za-z])${escape(move.name)}(?:\\([A-Z.]+\\))?(?:은|는|이|가|도)?\\s*(?:주가(?:는|가)?\\s*)?([+-]?\\d+(?:\\.\\d+)?)%\\s*(넘게|이상|가까이|가량|안팎)?\\s*(급등|급락|상승|하락|올랐|오른|내렸|내린|뛰|폭등|폭락|강세|약세)`);
      const match=sentence.match(claim);if(!match)continue;
      // A joint figure ('엔비디아와 메타가 4% 상승') is not this company's alone.
      if(/(?:[가-힣A-Za-z](?:와|과)|[·,])\s*$/.test(sentence.slice(0,match.index))||NOT_REALIZED.test(sentence.slice(match.index!+match[0].length)))continue;
      const size=Math.abs(Number(match[1])),up=UP.test(match[3]!),actual=move.changePct;
      const wrongWay=Math.abs(actual)>0.5&&(actual>0)!==up;
      const wrongSize=match[2]==='넘게'||match[2]==='이상'?Math.abs(actual)<size-1:Math.abs(Math.abs(actual)-size)>2;
      if(wrongWay||wrongSize)return match[0];
    }
  }
  return null;
}
