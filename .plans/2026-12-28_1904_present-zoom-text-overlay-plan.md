# 발표 모드 실시간 마우스 확대(`Z`) · 고가시성 텍스트 입력(`T`) · 단축키 안내 업데이트 계획서

- **생성 일시**: 2026-12-28 19:04 (KST)
- **대상 프로젝트**: `local_ppt_2`
- **상태**: 계획 수립 완료 (사용자 검토 및 `/apply` 승인 대기 — 소스 코드 미수정)

---

## 1. 요구사항 요약

1. **실시간 마우스 확대 (`Z` + `Ctrl + 마우스휠`)**
   - 적용 범위: **전체 화면 창**(`F` / 전체 화면 버튼) 및 **발표(이중 창)**(`?mode=present`) 모두 동일 지원
   - 단축키 `Z`를 누르면 현재 마우스 커서 위치를 기준으로 화면을 실시간 확대/해제(토글)
   - 확대 상태에서 마우스를 움직이면 확대 중심이 마우스를 따라 실시간으로 부드럽게 추적
   - `Ctrl + 마우스휠`로 확대 배율을 실시간 조절(확대/축소)

2. **마우스 위치 실시간 텍스트 입력창 (`T`)**
   - 적용 범위: **전체 화면 창** 및 **발표(이중 창)** 모두 동일 지원
   - 단축키 `T`를 누르면 현재 마우스 위치에 텍스트 입력창이 즉시 열리고 포커스되어 바로 타이핑 가능
   - **교실 뒤에서도 선명하게 보이는 가시성**: 큰 글자 크기(`--stage-scale` 연동 대형 폰트), 매우 굵은 서체(`font-weight: 900`), 어떤 테마 배경 위에서도 선명한 고대비 카드/배경 스타일
   - **자동 사라짐**: 다음(또는 이전) 슬라이드로 이동하거나 발표를 종료하면 생성된 텍스트 창이 모두 자동으로 사라짐

3. **도움말 & 단축키 안내 업데이트**
   - 왼쪽 패널 하단 `도움말 & 단축키 안내` (`#helpSection` 내 `.shortcut-guide-box`)에 `Z`, `Ctrl + 마우스휠`, `T` (및 `Esc` 동작) 설명 추가

---

## 2. 기존 코드 분석 및 핵심 주의사항 (Pitfalls)

코드베이스(`index.html`, `app.js`, `style.css`) 분석 결과, 구현 시 반드시 해결해야 하는 핵심 구조적 포인트는 다음과 같습니다.

1. **이중 창 CSS의 `transform: none !important` 충돌 (`style.css:2734`)**
   - `body.is-present-mode #presentationStage`에 `transform: none !important;`가 고정되어 있어, 확대 모드 전용 클래스(`.is-present-zoom`)에 더 높은 명시도로 `transform: scale(...) !important; transform-origin: ... !important;`를 선언해야 이중 창에서도 정상 확대됨.

2. **확대 중 `getBoundingClientRect()` 좌표 피드백 루프 방지**
   - `#presentationStage` 자체에 `transform: scale(S)`가 적용되면 `stage.getBoundingClientRect()`가 확대된 크기를 반환해 마우스 좌표 계산이 떨리는 현상이 발생할 수 있음.
   - 전체 화면과 이중 창 모두 `#presentationStage`가 화면 중앙에 `16:9`로 고정 배치(`width: min(100vw, 100vh * 16/9)`)되므로, `window.innerWidth` / `window.innerHeight`에서 **비확대 기준 스테이지 영역(`baseRect`)을 직접 산출**하여 마우스 상대 좌표(`0~1`)를 계산하면 떨림 없이 100% 안정적으로 추적 가능.

3. **발표 모드 `keydown` 핸들러의 텍스트 입력 충돌 (`app.js:12125`, `app.js:12841`)**
   - 현재 `document.addEventListener("keydown")`와 `isPresentMode`의 `window.addEventListener("keydown")`가 **입력 필드 여부(`isEditingText`)를 검사하기 전에** `Space`, 방향키, `PageUp/Down`, `Escape`를 가로채어 슬라이드를 넘기거나 창을 닫음.
   - `T` 텍스트 입력창에 포커스가 있을 때는 이 발표 단축키가 개입하지 않도록 **최상단 가드**를 추가해야 띄어쓰기/방향키 편집이 안전하게 동작함.

4. **전체 화면(`stage.requestFullscreen()`) DOM 계층 제한 및 `renderStage()` 초기화**
   - 전체 화면 진입 시 `#presentationStage` 자체가 `document.fullscreenElement`가 되므로, 확대 HUD 배지와 `T` 텍스트 입력 레이어는 반드시 **`#presentationStage` 내부**에 렌더링되어야 전체 화면에서도 보임.
   - 또한 `renderStage()`(`app.js:5005`)는 `stage.innerHTML = ""`를 수행하므로, 이중 창에서 실시간 편집 동기화(`SYNC_STATE`)로 동일 슬라이드가 재렌더링되더라도 활성 텍스트 입력창과 확대 HUD가 유지되도록 `renderStage()` 끝부분(기존 `renderPresentBgmOverlay()` 직후)에 재부착/동기화 훅을 배치해야 함.

5. **한글 IME 키 입력 대응**
   - 기존 단축키(`A/ㅁ`, `F/ㄹ`, `M/ㅡ`)와 동일하게 한글 입력 상태에서도 즉시 작동하도록 `event.code === "KeyZ"`(`z`, `ㅋ`, `keyCode 90`) 및 `event.code === "KeyT"`(`t`, `ㅅ`, `keyCode 84`)를 함께 감지함.

6. **클릭 시 슬라이드 자동 넘김 방지 (`app.js:12138`, `app.js:12178`)**
   - 발표 중 스테이지 클릭은 `navigateFullscreenNext()`를 호출함. 두 개의 클릭 리스너 모두 `.present-text-layer`, `.present-text-note`, `.present-zoom-hud` 영역 클릭 및 텍스트 입력창 포커스 해제(blur) 직후 클릭은 슬라이드 넘김에서 제외해야 함.

---

## 3. 상세 구현 설계

### 3.1. 기능 1 — 실시간 마우스 확대 (`Z` + `Ctrl + 마우스휠`)

- **방식 선정**: **전체 스테이지 마우스 중심 실시간 확대 (ZoomIt / Keynote 방식)** 권장
  - **선정 이유**: 교실 뒷자리 학생까지 확대된 내용을 화면 가득 선명하게 볼 수 있으며, DOM 복제 방식과 달리 실행 중인 타이머·SVG 차트·HTML 커스텀 슬라이드·애니메이션·`T` 텍스트 메모가 60fps 원본 벡터 해상도로 깨짐 없이 연동됨.
  - *(참고: 화면 전체가 아닌 원형/사각형 부분 돋보기 렌즈 방식을 원하시면 반영 전 말씀해 주시면 전환 가능합니다.)*

- **상태 구조 (`app.js`)**:
  ```js
  const presentZoomState = {
    active: false,
    scale: 2.0,          // 기본 2.0배 (세션 내 마지막 조절 배율 기억)
    minScale: 1.2,
    maxScale: 4.5,
    step: 0.2,
    originX: 0.5,        // 0.0 ~ 1.0 (비확대 스테이지 기준)
    originY: 0.5,
    lastClientX: null,
    lastClientY: null
  };
  ```

- **동작 상세**:
  1. **마우스 위치 상시 추적**: 발표/전체 화면 활성 시 `pointermove` / `mousemove`로 `lastClientX`, `lastClientY`를 기록. 확대 활성 중이면 즉시 `originX`, `originY`를 갱신하여 CSS 변수(`--present-zoom-origin-x`, `--present-zoom-origin-y`) 반영.
  2. **`Z` 단축키 토글**:
     - 조건: `isPresentationOrFullscreenActive() && !isEditingText && !modifier && !event.altKey`
     - 켜기: `presentZoomState.active = true`, 마지막 마우스 좌표(없으면 중앙 `50%, 50%`)로 확대 시작, `stage.classList.add("is-present-zoom")`.
     - 끄기: `presentZoomState.active = false`, `stage.classList.remove("is-present-zoom")` 및 CSS 변수 초기화.
  3. **`Ctrl + 마우스휠` 배율 조절**:
     - `window.addEventListener("wheel", handler, { passive: false })` 등록.
     - `isPresentationOrFullscreenActive() && presentZoomState.active && (event.ctrlKey || event.metaKey)`일 때 `event.preventDefault()`로 브라우저 기본 페이지 확대 차단.
     - 휠 위로(`deltaY < 0`): `+0.2` (최대 `4.5x`), 휠 아래로(`deltaY > 0`): `-0.2` (최소 `1.2x`). 소수점 1자리 반올림.
  4. **확대 상태 HUD 배지 (역스케일 고정)**:
     - `#presentationStage` 내부에 `#presentZoomHud` 배치 (예: `🔍 2.0× · Ctrl+휠 조절 · Z/Esc 해제`).
     - 스테이지가 `S`배 확대되어도 화면 우상단에 항상 `1:1` 크기로 고정되도록 역변환 공식 적용:
       - `u = ox + (0.98 - ox) / S`, `v = oy + (0.03 - oy) / S`
       - `transform: translate(-100%, 0) scale(1 / S)`
  5. **자동 해제 시점**:
     - `Z` 재입력, `Esc` 입력(텍스트 입력 중이 아닐 때 최우선 해제), 슬라이드 이동 시, 전체 화면 종료 시 자동 해제.

---

### 3.2. 기능 2 — 마우스 위치 고가시성 텍스트 입력창 (`T`)

- **상태 구조 (`app.js`)**:
  ```js
  const presentTextState = {
    pageIndex: null,
    notes: [],           // [{ id, xPct, yPct, text, theme: "dark"|"yellow"|"light", fontSize: 44 }]
    activeNoteId: null,
    suppressNextStageClickUntil: 0
  };
  ```

- **동작 상세**:
  1. **`T` 단축키로 마우스 위치에 생성**:
     - 조건: `isPresentationOrFullscreenActive() && !isEditingText && !modifier && !event.altKey`
     - `event.preventDefault(); event.stopPropagation();` 호출로 입력창에 `t`가 찍히지 않도록 방지.
     - 마지막 마우스 좌표(`lastClientX`, `lastClientY`)를 스테이지 `%` 좌표(`xPct`, `yPct`)로 변환:
       - 만약 확대(`presentZoomState.active`) 상태에서 `T`를 누르면 역변환(`localU = ox + (screenU - ox) / S`)을 적용해 확대된 화면의 정확한 마우스 지점에 생성.
     - 화면 우측/하단 잘림 방지를 위해 초기 좌표 안전 클램프(`xPct: 3~76%`, `yPct: 4~82%`).
     - 새 노트 생성 후 즉시 자동 포커스(`textarea.focus()`). 같은 슬라이드에서 `T`를 다른 위치에서 다시 누르면 추가 메모 생성 가능.
  2. **교실 뒷자리 고가시성 타이포그래피 & 디자인 (`style.css`)**:
     - 글자 크기: 기본 `calc(44px * var(--stage-scale, 1))` (1920×1080 풀스크린 기준 **약 70px** 대형 크기)
     - 굵기 및 가독성: `font-weight: 900`, `line-height: 1.25`, `letter-spacing: -0.02em`, `Pretendard` 적용
     - 기본 고대비 스킨(`dark`): 짙은 남색 반투명 배경 `rgba(15, 23, 42, 0.92)` + 순백색 텍스트 `#ffffff` + 선명한 노란색 테두리 `3px solid #facc15` + 강한 그림자 `0 12px 32px rgba(0,0,0,0.45)`
     - 입력 중/호버 시 상단 미니 툴바 제공(입력 방해 최소화, 포커스 해제 시 자동 숨김):
       - 드래그 이동 핸들(`⠿`)
       - 글자 크기 빠르게 키우기/줄이기(`A-` / `A+`, 기준 `28px ~ 84px`)
       - 고대비 색상 프리셋 전환(⬛ 어두운 배경+흰글씨 / 🟨 노란 배경+검정글씨 / ⬜ 흰 배경+검정글씨)
       - 개별 삭제 버튼(`✕`)
     - 자동 크기 확장: CSS `display: grid` + `data-replicated-value` 미러 기법으로 입력 글자 수와 줄바꿈에 맞춰 가로·세로가 자연스럽게 확장됨 (`<textarea>` 기반으로 한글 IME 안정성 100% 보장).
  3. **편집 완료 및 키보드 동작**:
     - 입력 중 `Enter`: 줄바꿈 / `Ctrl+Enter` 또는 `Esc`: 입력 완료(포커스 해제).
     - 포커스 해제 시 내용이 비어 있으면(`trim() === ""`) 해당 빈 입력창을 자동 제거.
     - 입력창 바깥 클릭 시: 포커스 해제만 수행하고 `suppressNextStageClickUntil`로 해당 클릭이 슬라이드를 넘기지 않도록 방지.
     - 이미 입력 완료된 텍스트 박스를 다시 클릭하면 재편집 가능(슬라이드 넘김 차단).
  4. **슬라이드 이동 / 발표 종료 시 자동 사라짐**:
     - `clearPresentTextNotes()` 호출 지점:
       - `navigateFullscreenPage()` (다음/이전 슬라이드 이동 시)
       - `syncChannel.onmessage`의 `SET_PAGE` 및 `SYNC_STATE`에서 `state.currentPageIndex` 변경 감지 시
       - `fullscreenchange` 이벤트에서 전체 화면 종료 시
       - 이중 창 `beforeunload` / `pagehide` 시
     - **동일 슬라이드 내 애니메이션 스텝 진행**(`fullscreenAnimStep`만 증가) 시에는 유지되고, **다른 슬라이드로 넘어갈 때** 즉시 사라짐.

---

### 3.3. 기능 3 — 왼쪽 패널 `도움말 & 단축키 안내` 문구 추가 (`index.html`)

- 위치: `index.html` `#helpSection` 내부 `.shortcut-guide-box` 하단 (기존 `⏱️ 타이머 개체 선택 / 발표 진행 중 단축키` 블록 아래)
- 추가 내용:
  - 구분선(`<hr>`) 및 소제목 **`🖥️ 발표 모드 (전체 화면 / 이중 창) 단축키`** 추가
  - 항목 리스트:
    - **`Z`**: 마우스 위치 실시간 확대 켜기 / 끄기
    - **`Ctrl+마우스휠`**: 확대 상태 배율 조절 (확대 / 축소)
    - **`T`**: 마우스 위치에 발표용 큰 텍스트 입력창 열기 (슬라이드 이동 시 자동 사라짐)
    - **`Esc`**: 텍스트 입력 완료 / 확대 해제 / 발표 종료

---

### 3.4. `Esc` 키 우선순위 정리 (전체 화면 & 발표 이중 창)

발표 중 `Esc`를 눌렀을 때 의도치 않게 발표가 바로 종료되지 않도록 아래 우선순위로 단계적 처리합니다.

1. **`T` 텍스트 입력창 편집 중** → 텍스트 입력 완료(포커스 해제, 빈 창이면 삭제)
2. **확대 모드(`Z`) 활성 중** → 확대 해제(`1.0×` 복귀)
3. **그 외 일반 발표 상태** → 기존과 동일하게 전체 화면 종료(`document.exitFullscreen()`) 또는 이중 창 닫기(`window.close()`)

---

## 4. 수정 대상 파일 및 범위 요약

| 파일 | 변경 예정 내용 |
|---|---|
| `index.html` | `#helpSection` 내 `.shortcut-guide-box`에 `🖥️ 발표 모드 (전체 화면 / 이중 창) 단축키` 섹션(`Z`, `Ctrl+마우스휠`, `T`, `Esc`) 추가 |
| `app.js` | ① 마우스 좌표 추적 및 `presentZoomState` 제어(`Z` 토글, `Ctrl+휠` 배율 조절, 역스케일 HUD 렌더링)<br>② `presentTextState` 제어(`T` 마우스 위치 입력창 생성, 드래그/크기/색상 프리셋, `renderStage()` 보존 훅, 슬라이드 이동/종료 시 자동 초기화)<br>③ `keydown`(문서/이중창) 입력 중 가드 및 `Esc` 우선순위 분기<br>④ 스테이지 클릭 리스너 2곳에 `.present-text-layer`, `.present-zoom-hud` 예외 처리 |
| `style.css` | ① `#presentationStage.is-present-zoom` (전체 화면 & `body.is-present-mode` 포함) 확대 스타일 및 `#presentZoomHud` 스타일<br>② `.present-text-layer`, `.present-text-note`, `.present-text-input` 고가시성 대형 타이포그래피·테마 프리셋·미니 툴바 스타일 |

---

## 5. 구현 후 검증 계획

1. **터미널 정적 구문 검사**:
   - `node --check app.js` 실행하여 구문 오류 없음 확인
2. **사용자 수동 확인 항목 (전체 화면 `F` & 발표 이중 창 `🖥️`)**:
   - 마우스를 특정 텍스트/도표 위에 올리고 `Z` 입력 → 해당 영역 즉시 확대 및 마우스 이동 시 부드러운 실시간 추적 확인
   - 확대 중 `Ctrl + 마우스휠` 위/아래 스크롤 → 브라우저 전체 UI 확대 없이 슬라이드 확대 배율만 `1.2× ~ 4.5×`로 조절되는지 확인
   - `Z` 재입력 또는 `Esc` → 발표 창 종료 없이 확대만 깔끔히 해제되는지 확인
   - 마우스 위치에서 `T` 입력 → 해당 위치에 교실 뒤에서도 선명한 대형 굵은 텍스트 입력창이 즉시 포커스되어 한글/영문/스페이스/방향키/줄바꿈 입력이 슬라이드 넘김 없이 동작하는지 확인
   - 다음 슬라이드로 이동(방향키/스페이스/클릭) → 입력했던 텍스트 창이 자동으로 함께 사라지는지 확인
   - 왼쪽 패널 하단 `도움말 & 단축키 안내`에 `Z`, `Ctrl+마우스휠`, `T` 안내가 정상 표시되는지 확인
