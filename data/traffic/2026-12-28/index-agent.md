# MOTUS 색인 에이전트 2026-12-28

- 판정: **FLAT** (기준선 2026-12-24 대비 공통 URL 색인 변화 0)
- 참고: 7일 조회 변화 -29(판정에 쓰지 않음)
- 재발행 글(수정 효과): 65편 중 재발행 뒤 크롤 1, 색인 0
- 바꾼 글 vs 안 바꾼 글: 바꾼 글 65편(측정 61) 색인 0·수정 뒤 크롤 2 / 안 바꾼 글 18편(측정 18) 색인 1·수정 뒤 크롤 1 (바꾼 글에 수정 뒤 새로 발행된 글 포함)
- 국내증시 겹침 시험(2026-12-28~, 발행 7~14일): NOT_TESTED(NO_POSTS_OLD_ENOUGH)
- 원인별: INDEXED 2, STALE_REDIRECT_VERDICT 25, DISCOVERED_NOT_CRAWLED 10, UNKNOWN_TO_GOOGLE 3, INSPECTION_ERROR 1, CRAWLED_NOT_INDEXED 40, NOT_MEASURED 3

## 원인별 조치
- INDEXED: 유지
- STALE_REDIRECT_VERDICT: 12/11 이전 옛 판정: 재크롤 대기(재발행되면 lastmod로 Bing 재제출)
- DISCOVERED_NOT_CRAWLED: 크롤 수요 부족: 내부 링크·외부 링크(네이버 요약) 우선, Bing은 자동 제출됨
- UNKNOWN_TO_GOOGLE: 사이트맵 반영 대기: 사이트맵 다운로드 시각 확인
- INSPECTION_ERROR: 검사 오류: 다음 실행 재시도
- CRAWLED_NOT_INDEXED: 품질 판정: 기사 방에 본문 보강 대상(반복 문장·얇은 본문·링크 과다) 전달, 재발행되면 Bing 자동 재제출
- NOT_MEASURED: 다음 실행에서 측정

## 기준선 2026-12-24 대비
| 지표 | 2026-12-24 | 2026-12-28 | 변화 |
|---|---|---|---|
| views7d | 226 | 197 | -29 |
| views30d | 1261 | 1154 | -107 |
| sampleInspected | 57 | 57 | 0 |
| sampleIndexed | 2 | 2 | 0 |
| sampleCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":12,"크롤링됨 - 현재 색인이 생성되지 않음":38,"발견됨 - 현재 색인이 생성되지 않음":5} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":5,"Google에는 아직 알려지지 않은 URL입니다.":2,"HTTP 500: {\n  \"error\": {\n    \"code\": 500,\n    \"message\": \"Internal error encountered.\",\n    \"status\": \"INTERNAL\"\n  }\n}\n":1,"크롤링됨 - 현재 색인이 생성되지 않음":40,"SKIPPED_TIME_BUDGET":3} | - |
| fixedInspected | 7 | 7 | 0 |
| fixedIndexed | 2 | 2 | 0 |
| fixedCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":1} | - |
| recrawledSinceFix | 데이터 미연결 | 4 | - |
| republished | 데이터 미연결 | {"count":65,"crawledAfterRepublish":1,"indexed":0} | - |
| scWindow | 2026-12-16~2026-12-24 (last data 2026-12-20) | 2026-12-20~2026-12-28 (last data 2026-12-25) | - |
| scClicksWindow | 0 | 0 | 0 |
| scImpressionsWindow | 1 | 3 | +2 |
| bingCrawlDate | 2026-12-23 | 2026-12-27 | - |
| bingInIndex | 20 | 23 | +3 |
| bingImpressions7d | 0 | 0 | 0 |
| bingClicks7d | 0 | 0 | 0 |
| naverMeasured | 20 | 20 | 0 |
| naverWebFound | 0 | 0 | 0 |
| naverBlogFound | 1 | 2 | +1 |
| specNaverWebFound | 0 | 0 | 0 |
| aiNaverWebFound | 0 | 0 | 0 |
| commonUrls | 50 | 50 | 0 |
| commonIndexed | 2 | 2 | 0 |

## 전날 2026-12-27 대비
| 지표 | 2026-12-27 | 2026-12-28 | 변화 |
|---|---|---|---|
| views7d | 205 | 197 | -8 |
| views30d | 1182 | 1154 | -28 |
| sampleInspected | 57 | 57 | 0 |
| sampleIndexed | 2 | 2 | 0 |
| sampleCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":9,"발견됨 - 현재 색인이 생성되지 않음":5,"크롤링됨 - 현재 색인이 생성되지 않음":40,"Google에는 아직 알려지지 않은 URL입니다.":1} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":5,"Google에는 아직 알려지지 않은 URL입니다.":2,"HTTP 500: {\n  \"error\": {\n    \"code\": 500,\n    \"message\": \"Internal error encountered.\",\n    \"status\": \"INTERNAL\"\n  }\n}\n":1,"크롤링됨 - 현재 색인이 생성되지 않음":40,"SKIPPED_TIME_BUDGET":3} | - |
| fixedInspected | 7 | 7 | 0 |
| fixedIndexed | 2 | 2 | 0 |
| fixedCoverage | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":5} | {"제출되고 색인이 생성되었습니다.":2,"리디렉션 오류":4,"발견됨 - 현재 색인이 생성되지 않음":1} | - |
| recrawledSinceFix | 4 | 4 | 0 |
| republished | {"count":56,"crawledAfterRepublish":1,"indexed":0} | {"count":65,"crawledAfterRepublish":1,"indexed":0} | - |
| scWindow | 2026-12-19~2026-12-27 (last data 2026-12-25) | 2026-12-20~2026-12-28 (last data 2026-12-25) | - |
| scClicksWindow | 0 | 0 | 0 |
| scImpressionsWindow | 3 | 3 | 0 |
| bingCrawlDate | 2026-12-26 | 2026-12-27 | - |
| bingInIndex | 23 | 23 | 0 |
| bingImpressions7d | 0 | 0 | 0 |
| bingClicks7d | 0 | 0 | 0 |
| naverMeasured | 20 | 20 | 0 |
| naverWebFound | 0 | 0 | 0 |
| naverBlogFound | 2 | 2 | 0 |
| specNaverWebFound | 0 | 0 | 0 |
| aiNaverWebFound | 0 | 0 | 0 |
| commonUrls | 52 | 52 | 0 |
| commonIndexed | 2 | 2 | 0 |
