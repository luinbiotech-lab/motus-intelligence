# MOTUS 색인 에이전트 2026-12-29

- 판정: **FLAT** (기준선 2026-12-24 대비 공통 URL 색인 변화 0)
- 참고: 7일 조회 변화 -40(판정에 쓰지 않음)
- 재발행 글(수정 효과): 71편 중 재발행 뒤 크롤 5, 색인 0
- 바꾼 글 vs 안 바꾼 글: 바꾼 글 71편(측정 70) 색인 0·수정 뒤 크롤 6 / 안 바꾼 글 15편(측정 15) 색인 1·수정 뒤 크롤 1 (바꾼 글에 수정 뒤 새로 발행된 글 포함)
- 국내증시 겹침 시험(2026-12-28~, 발행 7~14일): NOT_TESTED(NO_POSTS_OLD_ENOUGH)
- 원인별: INDEXED 2, STALE_REDIRECT_VERDICT 28, CRAWLED_NOT_INDEXED 44, UNKNOWN_TO_GOOGLE 4, DISCOVERED_NOT_CRAWLED 8, NOT_MEASURED 1

## 원인별 조치
- INDEXED: 유지
- STALE_REDIRECT_VERDICT: 12/11 이전 옛 판정: 재크롤 대기(재발행되면 lastmod로 Bing 재제출)
- CRAWLED_NOT_INDEXED: 품질 판정: 기사 방에 본문 보강 대상(반복 문장·얇은 본문·링크 과다) 전달, 재발행되면 Bing 자동 재제출
- UNKNOWN_TO_GOOGLE: 사이트맵 반영 대기: 사이트맵 다운로드 시각 확인
- DISCOVERED_NOT_CRAWLED: 크롤 수요 부족: 내부 링크·외부 링크(네이버 요약) 우선, Bing은 자동 제출됨
- NOT_MEASURED: 다음 실행에서 측정

## 기준선 2026-12-24 대비
| 지표 | 2026-12-24 | 2026-12-29 | 변화 |
|---|---|---|---|
| views7d | 226 | 186 | -40 |
| views30d | 1261 | 1159 | -102 |
| sampleInspected | 57 | 57 | 0 |
| sampleIndexed | 2 | 2 | 0 |
| sampleCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":12,"크롤링됨 - 현재 색인이 생성되지 않음":38,"발견됨 - 현재 색인이 생성되지 않음":5} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5,"크롤링됨 - 현재 색인이 생성되지 않음":44,"Google에는 아직 알려지지 않은 URL입니다.":2,"발견됨 - 현재 색인이 생성되지 않음":4} | - |
| fixedInspected | 7 | 7 | 0 |
| fixedIndexed | 2 | 2 | 0 |
| fixedCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5} | - |
| recrawledSinceFix | 데이터 미연결 | 8 | - |
| republished | 데이터 미연결 | {"count":71,"crawledAfterRepublish":5,"indexed":0} | - |
| scWindow | 2026-12-16~2026-12-24 (last data 2026-12-20) | 2026-12-21~2026-12-29 (last data 2026-12-25) | - |
| scClicksWindow | 0 | 0 | 0 |
| scImpressionsWindow | 1 | 2 | +1 |
| bingCrawlDate | 2026-12-23 | 2026-12-28 | - |
| bingInIndex | 20 | 23 | +3 |
| bingImpressions7d | 0 | 0 | 0 |
| bingClicks7d | 0 | 0 | 0 |
| naverMeasured | 20 | 20 | 0 |
| naverWebFound | 0 | 0 | 0 |
| naverBlogFound | 1 | 3 | +2 |
| specNaverWebFound | 0 | 0 | 0 |
| aiNaverWebFound | 0 | 0 | 0 |
| commonUrls | 50 | 50 | 0 |
| commonIndexed | 2 | 2 | 0 |

## 전날 2026-12-28 대비
| 지표 | 2026-12-28 | 2026-12-29 | 변화 |
|---|---|---|---|
| views7d | 197 | 186 | -11 |
| views30d | 1154 | 1159 | +5 |
| sampleInspected | 57 | 57 | 0 |
| sampleIndexed | 2 | 2 | 0 |
| sampleCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":5,"Google에는 아직 알려지지 않은 URL입니다.":2,"HTTP 500: {\n  \"error\": {\n    \"code\": 500,\n    \"message\": \"Internal error encountered.\",\n    \"status\": \"INTERNAL\"\n  }\n}\n":1,"크롤링됨 - 현재 색인이 생성되지 않음":40,"SKIPPED_TIME_BUDGET":3} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5,"크롤링됨 - 현재 색인이 생성되지 않음":44,"Google에는 아직 알려지지 않은 URL입니다.":2,"발견됨 - 현재 색인이 생성되지 않음":4} | - |
| fixedInspected | 7 | 7 | 0 |
| fixedIndexed | 2 | 2 | 0 |
| fixedCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":1} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5} | - |
| recrawledSinceFix | 4 | 8 | +4 |
| republished | {"count":65,"crawledAfterRepublish":1,"indexed":0} | {"count":71,"crawledAfterRepublish":5,"indexed":0} | - |
| scWindow | 2026-12-20~2026-12-28 (last data 2026-12-25) | 2026-12-21~2026-12-29 (last data 2026-12-25) | - |
| scClicksWindow | 0 | 0 | 0 |
| scImpressionsWindow | 3 | 2 | -1 |
| bingCrawlDate | 2026-12-27 | 2026-12-28 | - |
| bingInIndex | 23 | 23 | 0 |
| bingImpressions7d | 0 | 0 | 0 |
| bingClicks7d | 0 | 0 | 0 |
| naverMeasured | 20 | 20 | 0 |
| naverWebFound | 0 | 0 | 0 |
| naverBlogFound | 2 | 3 | +1 |
| specNaverWebFound | 0 | 0 | 0 |
| aiNaverWebFound | 0 | 0 | 0 |
| commonUrls | 53 | 53 | 0 |
| commonIndexed | 2 | 2 | 0 |
