/**
 * 발행 뒤 근거가 확인되지 않은 것으로 드러난 증권사 인용을, 같은 글을 다시 렌더할 때 뺀다(motus:rerender).
 * 새 글의 수집에는 쓰지 않는다. 한 항목은 글 한 편(분야·날짜)의 문단 한 종류만 가리킨다.
 *
 * - 2026-12-24 AI: 유안타증권 시황 인용 '앤트로픽이 10% 넘게 급등'. 같은 거래일(미국 12/23) 우리 수집 시세는
 *   ANT 152.91달러, +2.97%라 맞지 않는다. 원문 PDF는 대조하지 못했다(NOT TESTED).
 */
import type {AIIntelligenceDailyViewModel} from '../intelligence/daily-masters.js';

const RETRACTED=[{date:'2026-12-24',phrase:'앤트로픽이 10% 넘게 급등'}];

/** The view without the retracted quotes for this date, and the removed texts. A section left empty is dropped. */
export function removeRetractedQuotes(input:AIIntelligenceDailyViewModel,date:string):{view:AIIntelligenceDailyViewModel;removed:string[]} {
  const phrases=RETRACTED.filter(item=>item.date===date).map(item=>item.phrase),removed:string[]=[];
  if(!phrases.length||!input.deepSections)return {view:input,removed};
  const view=structuredClone(input);
  view.deepSections=view.deepSections!.map(section=>({...section,paragraphs:section.paragraphs.filter(paragraph=>{
    const hit=phrases.some(phrase=>paragraph.text.includes(phrase));if(hit)removed.push(paragraph.text);return !hit;
  })})).filter(section=>section.paragraphs.length||section.records?.length||section.bars?.length||section.intraday?.length||section.image);
  return {view,removed};
}
