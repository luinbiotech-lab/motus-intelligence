// GitHub Models 무료 추론이 Actions 기본 토큰으로 되는지, 한국어 요약 품질·한도 머리글을 본다. 게시하지 않는다.
const SRC = `Google said it will let K-12 school administrators choose a version of Search without AI features such as AI Overviews, AI Mode, or Google Lens. Google said it would bring similar controls to parents in the months ahead. The changes follow an agreement with the FTC, under which Google agreed to pay $1 billion over rolling out Gemini to users under 13 without parental consent. In November Google had said AI and Search were deeply integrated and could not be separated.`;
const tries = [['https://models.github.ai/inference/chat/completions', 'openai/gpt-4o-mini'], ['https://models.github.ai/orgs/luinbiotech-lab/inference/chat/completions', 'openai/gpt-4o-mini'], ['https://models.inference.ai.azure.com/chat/completions', 'gpt-4o-mini'], ['https://models.github.ai/inference/chat/completions', 'openai/gpt-4.1']];
const cat = await fetch('https://models.github.ai/catalog/models', { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' } });
console.log('CATALOG', cat.status, cat.headers.get('content-type'), (await cat.text()).slice(0, 300).replace(/\n/g, ' '));
for (const [url, model] of tries) {
  const t0 = Date.now();
  const r = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json', accept: 'application/vnd.github+json' },
    body: JSON.stringify({ model, temperature: 0.2, max_tokens: 500, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: '너는 한국어 뉴스 편집자다. 주어진 영어 원문에 있는 사실만 쓴다. 원문에 없는 숫자·이름·평가는 쓰지 않는다. JSON으로만 답한다: {"kind":"정책|새 기술|사건|써 볼 것|기타","title_ko":"30자 안팎 제목","summary_ko":["문장1","문장2","문장3"]}' },
      { role: 'user', content: SRC } ] }),
  });
  const lim = ['x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests', 'x-ratelimit-limit-tokens', 'retry-after'].map((h) => `${h}=${r.headers.get(h)}`).join(' ');
  const text = await r.text();
  console.log(`URL ${url} ct=${r.headers.get('content-type')} len=${text.length}`);
  console.log(`MODEL ${model} HTTP ${r.status} ${Date.now() - t0}ms ${lim}`);
  try { console.log('OUT', JSON.parse(text).choices[0].message.content); } catch { console.log('BODY', text.slice(0, 400)); }
}
