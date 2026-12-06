/**
 * Pre-publish AI-tone gate (owner 11/22 and 12/2: articles must not read as machine-written; Clark OS daily check M4).
 * The list mirrors luin-intelligence-os docs/operations/daily-checklists.json `aiTonePhrases`, which the daily check
 * counts on the published page. A rendered article that still carries one of them is not published.
 * Others' words are not ours: link text (source titles) and text inside “…” quotation marks are skipped.
 */
export const AI_TONE_PHRASES=['관전 포인트','전망 아님','확인 대상','확인점','원인 미확인','MOTUS 해석','세션','작성 방법','알아보겠습니다','살펴보겠습니다','결론적으로','요약하자면','다음과 같습니다','주목할 만한','에 대해 정리','의 핵심은','이 글에서는','다음 확인:'] as const;

/** Visible text of our own writing: tags, links, scripts and quotations removed. */
export function ownVisibleText(html:string):string {
  return html.replace(/<(script|style|title|a)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/“[^”]*”/g,' ').replace(/\s+/g,' ');
}
export function aiTonePhrasesIn(html:string):string[] {
  const text=ownVisibleText(html);
  return AI_TONE_PHRASES.filter(phrase=>text.includes(phrase));
}
export function assertNoAiTone(html:string):void {
  const found=aiTonePhrasesIn(html);
  if(found.length)throw new Error(`AI_TONE: ${found.join(', ')}`);
}
