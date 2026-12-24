# 조회 화면 (econboard.github.io, 시험용)

구글 시트를 브라우저에서 바로 읽어 보여주는 정적 화면입니다. 서버가 없습니다.

main 브랜치에 올리면 바로 https://econboard.github.io 에 게시됩니다.

- `sheet.js` 시트 읽기, `data.js` 자료 정리, `charts.js` 그래프, `views.js`와 `forecasts.js` 화면, `report.js` 인쇄용 리포트, `excel.js` 엑셀 파일, `app.js` 누르기와 화면 바꾸기
- 시트는 '링크가 있는 사용자는 볼 수 있음'이어야 합니다.
- 파일을 고치면 `views.js`의 `VERSION`, `UPDATED`와 `index.html`의 `v=` 숫자를 함께 올립니다.
- 다음 해의 기준금리 일정은 `rate_calendar.json`에 넣습니다.
