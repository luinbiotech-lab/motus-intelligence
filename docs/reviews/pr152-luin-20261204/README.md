# PR #152 루인 DISAGREE 7396428494 회귀 증거 (2026-12-04)

같은 네 행을 기사·통합 글(데일리 리포트)·PDF 세 출력에 넣고 각 행의 기준이 그대로 유지되는지 확인한다.

| 종목 | 입력 | 기대 표기 |
|---|---|---|
| SK하이닉스 | KRX_REGULAR_CLOSE | 15시 30분 정규장 종가 |
| 삼성전기 | observedAt 17:10 | 넥스트레이드 포함 17시 10분 시세 |
| 삼성전자 | observedAt 17:12 | 넥스트레이드 포함 17시 12분 시세 |
| 현대차 | 시각 없음 | 넥스트레이드 포함 시세, 관측 시각 미확인 |

- 출력: `four-rows-article.html`, `four-rows-daily-report-post.html`, `four-rows-pdf.html`
- 자동 검사: `tests/stock-records.test.ts`의 네 행 회귀 테스트(기사·차트 캡션·통합 글 표·PDF). 발행 시각은 관측 시각으로 쓰지 않는다.
- 결과: `TZ=UTC`, `TZ=Asia/Seoul` 모두 816/816 PASS.
