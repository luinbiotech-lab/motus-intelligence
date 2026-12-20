import test from 'node:test';
import assert from 'node:assert/strict';
import { parseYoutubeFeed, parseSubscribers, sumBlogs, weeklyReport } from './liv-ledger.mjs';
import { readFileSync } from 'node:fs';

test('유튜브 피드 조회수 읽기', () => {
  const xml = '<feed><entry><yt:videoId>a</yt:videoId><published>2026-12-16T10:00:00+00:00</published><media:statistics views="130"/></entry><entry><yt:videoId>b</yt:videoId><published>2026-12-01T10:00:00+00:00</published><media:statistics views="7"/></entry></feed>';
  assert.deepEqual(parseYoutubeFeed(xml).map((v) => v.views), [130, 7]);
});
test('구독자 표시 읽기(한국어·영어·없음)', () => {
  assert.equal(parseSubscribers('"subscriberCountText":{"simpleText":"구독자 12명"}'), 12);
  assert.equal(parseSubscribers('"subscriberCountText":{"simpleText":"구독자 1.2천명"}'), 1200);
  assert.equal(parseSubscribers('"content":"1.5K subscribers"'), 1500);
  assert.equal(parseSubscribers('<html>nothing</html>'), null);
});
test('블로그 합계: 못 읽은 값은 빼고, 전부 없으면 null', () => {
  assert.equal(sumBlogs({ list: [{ pageviews_7d: 10 }, { pageviews_7d: null }, { pageviews_7d: 5 }] }), 15);
  assert.equal(sumBlogs({ list: [{ pageviews_7d: null }] }), null);
});
test('주간 보고: 미확인 표시와 project 줄', () => {
  const agent = JSON.parse(readFileSync(new URL('../liv/agent.json', import.meta.url)));
  const r = { date: '2026-12-21', youtube: { subscribers: null, views_new_7d: 300 }, blogs: { list: [{ name: 'MOTUS', pageviews_7d: 70, posts: 100 }] }, blog_pageviews_7d: 70, telegram: { members: 2 }, ai_site: { articles: 500 } };
  const md = weeklyReport([r], agent);
  assert.match(md, /^project=LUIN-PUBLISH/);
  assert.match(md, /유튜브 구독자 \| 미확인/);
  assert.match(md, /블로그 7일 조회\(합계\) \| 70 \| 70 \| 700 \| 10%/);
});
