# fixtures

// 문서 기반 가정 — 실제 응답으로 교체 필요 (phase0 E2~E7)

공식 문서에서 확인한 것은 엔드포인트, 요청 파라미터, (국중도) 출력 필드명 목록뿐이다. 예시 응답 JSON은 문서에 없어서 아래처럼 만들었다.

- `data4library-*.json`: 정보나루 문서 페이지에는 응답 필드가 없다. 구조(`response.docs[].doc`, `response.detail[].book`, `response.items[].item`, `bookname`, `authors`, `class_no`, `bookImageURL`, `word`, `weight`)는 작업 지시서와 기억에 기반한 가정이다. 값은 전부 가상.
- `nl-*.json`: 국중도 문서의 출력 필드명(TITLE, AUTHOR, EA_ISBN, KDC, PAGE, PUBLISH_PREDATE, TITLE_URL 등)은 공식. 최상위 `docs[]` 배열은 가정.
- 키는 어디에도 없다. 도메인 `example.com`은 가상 주소.
- `nl-error.json`: 국중도 오류 응답 형태(RESULT/ERR_CODE/ERR_MESSAGE)는 가정. 실제 오류 응답으로 교체 필요 (E6~E7).

## real-* (실제 응답)
- 언제: 2026-12-22. 무엇: 정보나루 `srchBooks`(`title`/`author`)와 국중도 ISBN 서지를 실제로 호출해 저장한 응답 8개 (제목 『주와 연』 / 12월 신간 『기울어진 저택의 범죄』 / 저자 천명관 / 0건 × 두 곳).
- 키 제거: 정보나루가 되돌려 주는 `response.request`의 `authKey`는 지웠다. 두 키 값이 어느 파일에도 없음을 확인했다.
- 새 `find` 모드 테스트는 `real-*`를 쓴다. 위 `data4library-*`·`nl-*` 가정 fixture는 기존 모드 테스트용으로 남겨 둔다.
