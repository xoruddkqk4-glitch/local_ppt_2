# 전체 기능 검증 결과 및 수정 계획서

- **작성 일시**: 2027-01-02 18:00 (KST)
- **대상 프로젝트**: `local_ppt_2`
- **대상 코드 기준**: HEAD `0af162c` + 커밋하지 않은 작업 트리(SVG 차트·다이어그램 엔진 추가, `app.js` +1080줄)
- **상태**: `/apply all` 적용 완료 (2027-01-02 18:06 KST 승인). 적용 결과는 §8 참조. 커밋하지 않음.

---

## 0. 수행한 검증

| 구분 | 방법 | 결과 |
|---|---|---|
| 구문 검사 | `node --check` 대상: `app.js`, `server.js`, `ai-intake.js`, `charts/*`, `diagrams/*`, `designs/options.js`, `layouts/options.js`, `templates/schema.js` | 모두 통과 |
| SVG 차트 회귀 | `node scratch/verify_report_charts.js` | 24종 모두 PASS |
| SVG 다이어그램 회귀 | `node scratch/verify_svg_diagrams.js` | 8종 모두 PASS. 단, flowchart 렌더 폭이 **1601px**, swimlane이 **1274px**로 기준 1200px을 넘음(§3-L 참조) |
| 서버 런타임 | 임시 포트 8799에서 `server.js`를 띄운 뒤 HTTP 요청을 보내 확인(종료 완료) | **잘못된 URL 요청 한 번에 서버 프로세스가 죽음**(재현됨), `/.git/config` 노출, `/api/generate`는 헤더 없이 호출 가능 |
| 정적 코드 리뷰 | `app.js`를 전후반으로 나눠 리뷰(1–7600, 7600–15101), 미커밋 SVG 작업 리뷰, `server.js`·`ai-intake.js` 직접 리뷰 | 아래 결과 참조. 주요 항목은 코드를 다시 열어 직접 확인함 |
| 문제없음 확인 | 최상위 함수 중복 선언 0건, 참조 DOM id 누락 0건(죽은 핸들러 제외), 엔진 전역 이름과 로드 순서 정상, `restore_appjs_block.js` 복원 후 남은 중복 블록 없음, SVG 엔진 텍스트 이스케이프 정상 | — |

> [!NOTE]
> 브라우저 시각 검증은 `AGENTS.md` Rule 1에 따라 하지 않았습니다. UI 동작에 관한 항목은 코드를 분석해 얻은 결과이며, **(추정)** 표시가 있는 항목은 실제로 재현하지 않았습니다.

---

## 1. 심각도 요약

| 우선순위 | 건수 | 대표 항목 |
|---|---|---|
| **P0 (즉시)** | 6 | 서버 크래시, 발표 중 슬라이드 삭제 단축키, 클릭 한 번에 두 단계 진행, AI 슬라이드에 샘플 데이터 노출, txt 불러오기 XSS |
| **P1 (중요)** | 12 | 서버 본문 처리, html-card 스크립트 누적, 클립보드, 표, 서식 보존 |
| **P2 (개선)** | 15+ | 리소스 누수, 안내 문구, 차트 파서, 죽은 코드 |

---

## 2. P0 — 즉시 수정

### P0-1. 잘못된 URL 요청 하나로 서버 프로세스가 종료됨 (재현 완료)
- **위치**: [server.js:410](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/server.js#L410)
- **재현**: `GET /%E0%A4%A` → `URIError: URI malformed` → 처리되지 않은 예외로 `node` 프로세스 종료 → 편집 중인 브라우저에서 저장과 열기가 모두 실패합니다.
- **수정**: `decodeURIComponent`를 `try/catch`로 감싸고 실패하면 `400`을 반환합니다. 추가로 `http.createServer` 콜백 전체에 방어용 `try/catch`를 둡니다.

### P0-2. 전체 화면·발표 모드에서 편집 단축키가 그대로 동작함 (슬라이드 삭제 위험)
- **위치**: [app.js:14187](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L14187) 근처 keydown. 발표 블록이 끝난 뒤 14356(A / Shift+A), 14389–14424(Backspace/Delete → `deleteSelectedPages`), 14463/14486(Ctrl+Z/X/V, M, Tab)으로 이어집니다.
- **영향**: 썸네일을 여러 장 선택한 상태에서 `F`로 전체 화면에 들어간 뒤 Backspace를 누르면 **슬라이드가 삭제**됩니다. Shift+A를 누르면 현재 페이지의 애니메이션이 모두 지워집니다.
- **수정**:
  1. `if (isPresentMode || isFullscreen) { ... }` 블록 끝에서 무조건 `return`합니다. 타이머 Shift/Ctrl+Arrow 처리는 그 블록 안으로 옮깁니다.
  2. 전체 화면에 들어갈 때(`fullscreenchange`) `state.selectedPageIndices`를 현재 페이지 하나로 초기화합니다.
  3. `window` paste 리스너([app.js:13715](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L13715))에 `isPresentationOrFullscreenActive()` 가드를 추가합니다.

### P0-3. 이중 창 발표에서 빈 배경을 클릭하면 두 단계씩 넘어감 (코드 확인 완료)
- **위치**: [app.js:13432](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L13432)(버블 단계 리스너)와 [app.js:13515](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L13515)(캡처 단계 리스너, `isPresentMode` 포함)가 둘 다 `navigateFullscreenNext()`를 호출합니다.
- **원인**: `event.target === stage`이면 캡처 리스너의 `stopPropagation()`이 같은 노드에 걸린 버블 리스너를 막지 못합니다. 그래서 애니메이션 단계를 건너뛰고, 돋보기(`Z`)를 고정하려는 클릭은 두 번 토글되어 무효가 됩니다.
- **수정**: 13432 리스너를 삭제하고 13515 하나로 통합합니다. 같은 이유로 실행되지 않는 present 전용 `window` keydown(13406)도 정리합니다.

### P0-4. AI로 만든 차트·새 다이어그램 슬라이드에 사용자 데이터 대신 **샘플 수치**가 표시됨 (미커밋 작업에서 생긴 회귀)
- **위치**: [app.js:14627-14653](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L14627-L14653) `createAiObjectPage`
- **원인**: `buildObjectTemplate`가 `line`/`area`/`donut` 등을 `report-chart`(샘플 `rawText`)로 만듭니다. 그런데 AI 데이터는 `type === "chart"` 객체에만 넣기 때문에 해당 객체를 찾지 못해 버려집니다. flowchart, gantt, sankey 같은 새 다이어그램도 `svg-diagram` 샘플이 그대로 남습니다.
- **영향**: 서버 프롬프트가 이미 허용하는 `line`/`area`가 곧바로 영향을 받습니다. 없는 숫자가 사용자의 실제 데이터처럼 보이므로 신뢰성에 심각한 문제입니다.
- **수정**:
  - `report-chart`가 있으면 `rc.rawText = PptReportChartSamples.fromLegacyChartToReportText(variant, chartData, title)`을 넣습니다. 변환기가 지원하지 않는 종류는 기존 차트(`chartLegacyMode`)로 되돌리거나 개조식 페이지로 대체합니다.
  - `svg-diagram`이면 `rawText = PptSvgDiagramSamples.fromBlocksToDiagramText(variant, items.map(t => ({ text: t })), title)`을 넣습니다.

### P0-5. 불러온 txt 파일의 HTML·스크립트가 그대로 실행됨 (XSS → 로컬 파일 덮어쓰기 가능)
- **위치**: [app.js:6573](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L6573)(`htmlContent`, 이후 `<script>`를 다시 실행), [6720](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L6720)(`object.html`), [7622](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L7622)(`cellHtml`), 6484–6526(도형 SVG의 `fill`/`stroke` 속성 보간), 10915(토스트에 파일명 보간)
- **원인**: `sanitizePagesData`([app.js:10175](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L10175))는 좌표만 정규화하고 HTML은 걸러내지 않습니다. 실행된 스크립트는 같은 출처에서 돌기 때문에 `/api/fs/save-direct`로 허용된 경로의 파일을 덮어쓸 수 있습니다.
- **수정**:
  1. `sanitizeRichHtml()`을 도입합니다. 허용 태그(b, i, u, s, span, br, div, p, font, sub, sup)와 허용 속성(style, color만)을 화이트리스트로 정하고 `on*` 속성과 `javascript:`를 제거합니다. 불러올 때와 렌더할 때 모두 적용합니다.
  2. html-card(`htmlContent`)는 불러올 때 "이 파일에 스크립트가 있습니다. 실행할까요?" 확인을 받거나 `<iframe sandbox="allow-scripts">`로 격리합니다. 기존 동작과 호환해야 하므로 **사용자가 정책을 결정해야 합니다**(§6).
  3. 색상 값은 `normalizeColor`로 검증합니다. 토스트 메시지에는 `escapeHtml()`을 적용합니다.

### P0-6. `/api/generate`에 출처 검증이 없음 (CSRF)
- **위치**: [server.js:404](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/server.js#L404)
- **확인**: `Content-Type: text/plain`으로 보낸 헤더 없는 요청이 검증 단계까지 도달했습니다. 다른 웹사이트가 로컬 서버를 AI 프록시로 쓸 수 있습니다.
- **수정**: `isTrustedLocalClient(req)` 가드를 추가하고, [ai-intake.js:941](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/ai-intake.js#L941)의 fetch에 `"X-Local-Ppt-Client": "1"` 헤더를 추가합니다.

---

## 3. P1 — 중요 수정

### 서버 · AI
- **P1-A. `/api/generate` 본문 처리 결함** ([server.js:404](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/server.js#L404))
  - `raw += chunk` 방식이라 UTF-8 한글이 청크 경계에서 깨질 수 있습니다.
  - 130,000자를 넘으면 `req.destroy()`만 하고 **응답을 보내지 않습니다**. 줄바꿈이 많은 120,000자 입력은 JSON 이스케이프 때문에 한도를 넘을 수 있어 클라이언트가 "Failed to fetch"로 끝납니다.
  - → 이미 있는 `readJsonBody(req, 1MB)`를 재사용하고 `413` 응답을 명시합니다.
- **P1-B. 외부 AI 호출에 타임아웃이 없음** → `fetch(..., { signal: AbortSignal.timeout(180000) })`를 추가하고, 타임아웃 시 안내 문구를 보여 줍니다.
- **P1-C. 서버 프롬프트의 허용 variant 목록이 옛 버전임** ([server.js:254-298](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/server.js#L254-L298), "33 templates")
  - 지금 목록은 diagram 12종, chart 5종입니다. `app.js`의 `AI_OBJECT_VARIANTS`와 `ai-intake.js:773/777`에 있는 새 diagram 7종과 chart 22종이 빠져 있습니다.
  - **P0-4를 고친 뒤에** 목록을 맞추고, 차트별 데이터 형식(목표/실적 등)을 출력 규약에 추가합니다.
- **P1-D. 정적 파일 노출** (재현 완료: `/.git/config`, `/AGENTS.md`가 200 응답)
  - → `.git`, `.agents`, `.antigravity`, `.plans`, `scratch`, `*.md` 경로를 차단합니다(`403`).
  - 같은 변경에서 MIME 타입에 `.ttf`(font/ttf), `.woff2`, `.png`, `.jpg`, `.svg`(image/svg+xml), `.json`을 추가합니다.

### app.js — 편집 · 발표
- **P1-E. html-card 스크립트 패치가 전역에 누적됨** ([app.js:6591-6660](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L6591-L6660))
  - `document.addEventListener`와 `window.addEventListener`를 덮어쓴 뒤 복원하지 않아, `renderStage`가 돌 때마다 래퍼가 한 겹씩 쌓입니다.
  - blur 시 `wrapper.innerHTML`을 저장할 때 패치된 스크립트가 txt에 들어가 중첩됩니다.
  - → `try/finally`로 원래 함수를 복원합니다. 원본 스크립트는 `data-orig-script`에 보관했다가 직렬화할 때 되돌립니다. 카드별로 한 번만 실행되도록 가드를 둡니다.
- **P1-F. 이중 창에서 전체 화면을 해제하면 발표 레이아웃이 깨짐** ([app.js:13466-13500](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L13466-L13500))
  - 해제 분기가 `is-fullscreen` 클래스를 지우고, `fullscreenAnimStep = 0`, `snapshot()`을 실행합니다.
  - → `isPresentMode`이면 클래스 제거, 단계 초기화, `snapshot`을 건너뜁니다.
- **P1-G. 공유 클립보드 문제** ([app.js:13776-13830](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L13776-L13830), 13939)
  - localStorage 쿼터를 넘어 저장에 실패하면 **이전 복사본**이 붙여넣어집니다. → catch에서 `removeItem`을 호출합니다.
  - `readFromSharedClipboard`가 `"pages"` 타입을 거부해 여러 슬라이드를 붙여넣는 기능이 작동하지 않습니다. → 허용 목록과 storage 리스너에 `"pages"`를 추가합니다.
- **P1-H. 단일 페이지 삭제 시 현재 인덱스를 보정하지 않음** (코드 확인 완료, [app.js:5350-5352](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L5350-L5352))
  - 현재 페이지보다 앞 페이지를 지우면 다른 페이지가 선택됩니다. → `if (index < currentPageIndex) currentPageIndex--` 후 범위를 clamp합니다.
- **P1-I. 사용자가 지정한 테두리·글자 크기가 레이아웃 전환 때마다 사라짐** (코드 확인 완료)
  - `isCustomBorderColor/Width/Style`, `isCustomFontSize`를 읽는 곳만 있고([app.js:1946-1948](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L1946-L1948), 2268–2271) **설정하는 코드가 0건**입니다.
  - → 서식 적용 함수(9132 근처)에서 해당 플래그를 설정합니다.
- **P1-J. 개조식·마인드맵으로 전환하면 `animIn`/`animOut`/`animType`이 사라짐** (2278, 2473–2475) → 애니메이션 필드도 함께 복사합니다.
- **P1-K. 표 관련**
  - 행·열을 삭제해도 `cellHtml`과 `userEditedCells`가 남아, 다시 추가하면 옛 서식이 살아납니다(3875–3956). → 같은 루프에서 해당 키도 삭제합니다.
  - 표 레이아웃 전환 시 `cells`만 옮기고 `cellHtml`, `cellStyles`, `mergedCells`, `colWidths`는 옮기지 않습니다(2563). → 스냅샷에 포함합니다.
- **P1-L. SVG 렌더링 안정성** (미커밋 작업)
  - `get*RenderResult`([app.js:3449](file:///c:/Users/user/Desktop/codex_cli/.projects/local_ppt_2/app.js#L3449), 3685)에 try/catch가 없어 렌더 예외 하나로 `renderStage` 전체가 중단됩니다. → 실패하면 "렌더 오류" SVG를 표시합니다.
  - pictogram의 `target`에 상한이 없어 큰 수를 입력하면 탭이 멈춥니다. → 100으로 제한하고 `unitVal`로 축척합니다.
  - flowchart와 swimlane의 렌더 폭이 1200px을 넘습니다(검증 스크립트 출력). → viewBox 축소 맞춤이 적용되는지 확인하고 보정합니다.
  - 파싱에 실패하면 경고 없이 샘플 수치로 렌더합니다(`withFallback`). → `__fallback` 표시와 UI 경고를 추가합니다.

---

## 4. P2 — 개선 · 정리

| # | 위치 | 내용 | 조치 |
|---|---|---|---|
| 1 | app.js:5965 | 타이머 `setInterval`을 해제하지 않음 | 실행 중인 타이머가 없으면 `clearInterval` |
| 2 | app.js:6130 | 타이머 종료음마다 `AudioContext`를 새로 만들고 닫지 않음 | 하나를 재사용 |
| 3 | app.js:13341 | 발표 창에서 타이머를 조작할 때마다 편집 창에 `snapshot()`이 쌓임 | 스냅샷 제거 |
| 4 | app.js:14427 | Esc를 누르면 입력 중에도 선택이 해제되고 다시 렌더됨 | `isEditingText` 가드 |
| 5 | app.js:12406/12439/12456 | 같은 애니메이션 순번을 가진 개체 중 하나만 해제해도 뒤 번호가 모두 당겨짐 | 해당 번호를 쓰는 개체가 남아 있지 않을 때만 재정렬 |
| 6 | app.js:13375 | `window.opener.state`는 항상 undefined(`const`)라 실행되지 않는 코드. URL의 page 값도 범위 검사가 없음 | 분기 제거, page 값 clamp |
| 7 | app.js:1065 | BGM 볼륨 슬라이더를 드래그하는 도중 `innerHTML`로 다시 그려져 드래그가 끊김 | 아이콘만 갱신 |
| 8 | app.js:6722/6745 | `object.text`가 없으면 `split`에서 TypeError가 나 렌더 전체가 중단됨 | `String(object.text ?? "")` |
| 9 | app.js:2518 | 넘친 블록을 `text`에만 붙여서 `html`이 있으면 보이지 않음 | `html` 삭제 또는 동기화 |
| 10 | app.js:10364 | 불러온 직후 첫 Undo가 아무 변화 없음. Redo 없음 | 불러온 뒤 `snapshot()` 제거(Redo는 별도 과제) |
| 11 | app.js:10298/10203 | 불러오기 시 `customColorSlots`, `selectedCell(s)`, `isAnimMode`가 초기화되지 않음 | 초기화 추가 |
| 12 | 포인터 리스너 여러 곳 (9418, 9479, 13627, 7849, 7332) | `pointercancel`을 처리하지 않음 | `pointerup`과 같은 핸들러 연결 |
| 13 | app.js:2395 / 4618 | 마인드맵 항목 추가 시 더 깊은 레벨을 초기화하지 않음. 삭제 시 레이아웃을 다시 계산하지 않음 | 루프와 `layoutMindmapTree` 추가 |
| 14 | ai-intake.js:939/953 | 안내 문구에 포트 `8765`가 하드코딩됨(현재는 8765–8785 자동 탐색) | `location.origin`이나 "실행 중인 서버 주소"로 표현 |
| 15 | app.js:14890 | 다이어그램 테마 선택자가 차트 색상 버튼까지 잡음 | `:not(.chart-theme-swatch)` |
| 16 | app.js:5187 | 썸네일에 `svg-diagram`/`report-chart` 분기가 없어 빈 박스로 나옴 | 축소 SVG 또는 아이콘 표시 |
| 17 | app.js:3512/3749 등 | `exportPngFile`, `exitFullscreen()` 등에 `.catch`가 없음 | catch 후 토스트 |
| 18 | svg-chart-samples.js:305 | `parseNum`이 "1.2억"을 1.2로 처리하는 등 단위 배율이 사라짐 | 배율을 곱하거나 파싱 거부 |
| 19 | svg-chart-engine.js:1284 | `Math.max(range, 1)` 때문에 범위가 1보다 작은 데이터가 눌려 보임. 값이 모두 음수면 폭포 차트 축이 틀어짐 | 분모를 `|| 1`로 바꾸고 부호에 따라 여유값 적용 |
| 20 | app.js 곳곳 | index.html에 없는 id를 참조하는 죽은 핸들러(`#timerModeSelect`, `#undoButton`, `#pageCanvas`, `#designSelect`, `#resetPaletteButton` 등) | 제거 |
| 21 | app.js:4456 | SVG 페이지에서 "+ 항목 추가"를 누르면 객체가 겹칠 수 있음 **(추정)** | SVG 페이지에서는 `canAddItem`이 false를 반환하게 함 |

---

## 5. 작업 순서 제안

```mermaid
flowchart LR
  A["1단계: server.js 안정화 (P0-1, P0-6, P1-A, P1-B, P1-D)"] --> B["2단계: 발표 모드 입력 (P0-2, P0-3, P1-F)"]
  B --> C["3단계: AI 데이터 회귀 (P0-4, P1-C)"]
  C --> D["4단계: XSS 정화 (P0-5, P1-E)"]
  D --> E["5단계: 편집 정합성 (P1-G~L)"]
  E --> F["6단계: P2 정리"]
```

- 1–3단계는 변경 범위가 작고 위험이 낮습니다. **한 번의 `/apply`로 묶어서 처리하는 것을 권장합니다.**
- 4단계(XSS)는 기존 txt 파일의 html-card 스크립트와 호환되는지에 영향을 줍니다. §6의 결정을 받은 뒤 진행합니다.

## 6. 사용자 결정이 필요한 사항

1. **html-card 스크립트 정책**: (a) 불러올 때 실행 여부를 확인받기 / (b) `iframe sandbox`로 격리 / (c) 현재처럼 그대로 실행(정화는 `html`/`cellHtml`에만 적용)
2. **미커밋 SVG 작업**: P0-4와 P1-L을 먼저 고친 뒤 커밋할지, 지금 상태로 먼저 커밋할지
3. **Redo 기능**: 이번에 구현할지, 별도 과제로 미룰지

## 7. 수정 후 검증 계획 (터미널 한정)

- 수정한 모든 JS 파일에 `node --check` 실행
- `node scratch/verify_report_charts.js`, `node scratch/verify_svg_diagrams.js` 재실행
- 임시 포트로 서버를 띄운 뒤 다음을 확인하고 종료
  - `GET /%E0%A4%A` → `400` 응답, 서버는 계속 살아 있음
  - `GET /.git/config` → `403`
  - 헤더 없는 `POST /api/generate` → `403`
  - 본문이 한도를 넘으면 `413`
- 새 스크립트 `scratch/verify_ai_object_page.js` 작성: `createAiObjectPage`에 `line`/`flowchart` 입력을 넣었을 때 `rawText`에 AI 데이터가 반영되는지 확인(샘플 문자열이 없어야 함)
- 새 스크립트 `scratch/verify_sanitize.js` 작성: `<img onerror>`, `<script>`, `javascript:`가 제거되는지 확인
- 발표 모드 클릭·단축키처럼 UI로만 확인할 수 있는 항목은 사용자가 HMR로 직접 확인하거나, 필요하면 `/scratchpad`로 요청

---

## 8. 적용 결과 (`/apply all`, 2027-01-02)

### 사용자 결정 반영
1. **html-card 스크립트**: 파일을 불러올 때 실행 여부를 묻고, "이 파일 항상 신뢰"를 고르면 그 파일을 기억합니다. 신뢰 기준은 **파일 경로와 스크립트 서명(해시)이 모두 일치**하는 것입니다. 스크립트 내용이 바뀌면 다시 묻습니다.
2. **P0-4 샘플 데이터 문제**를 먼저 고쳤습니다. SVG 작업은 아직 커밋하지 않았습니다.
3. **Redo**를 구현했습니다.
   - 단축키: `Ctrl+Y`, `Ctrl+Shift+Z`
   - 플로팅 툴바에 실행 취소·다시 실행 버튼을 추가했습니다.

### 파일별 변경
| 파일 | 내용 |
|---|---|
| `server.js` | 잘못된 URL에 `400` 응답(서버가 죽지 않음), 요청 핸들러 전체에 예외 방어, `.git`·`.agents`·`.plans`·`scratch`·`*.md`·`server.js` 정적 노출 차단, MIME 타입 확장(font/image/json), `/api/generate` 출처 검증·UTF-8 안전 본문 처리·`413` 응답·180초 타임아웃, AI 프롬프트 variant 목록 갱신(33종 → 41종, 변환 가능한 종류만 허용) |
| `ai-intake.js` | `X-Local-Ppt-Client` 헤더 추가, 포트 8765 하드코딩 안내 문구 제거 |
| `html-safety.js` (신규) | 리치 텍스트 허용 목록 정화, 색상 검증, 활성 콘텐츠 감지·무력화, 신뢰 파일 저장소, 실행 확인 대화상자(키보드 포커스 트랩, Esc는 실행 안 함) |
| `app.js` | P0-2·P0-3·P0-4·P0-5, P1-E~L, P2 1~9·11~13·15~19·21, Redo |
| `charts/svg-chart-samples.js` | 변환 가능한 차트 확장(funnel·pareto·histogram·battery), `canConvertLegacyChart` 추가, 해석 실패 표시(`__fallback`), 유니코드 마이너스·전각 숫자 정규화, 히스토그램 소수 구간 |
| `charts/svg-chart-engine.js` | 해석 실패 경고 배너, 픽토그램 아이콘 한 줄 최대 30개로 자동 축척, 축 범위 보정(1 미만 소수·모두 음수인 데이터) |
| `diagrams/svg-engine.js` | 해석 실패 경고 배너 |
| `index.html` / `style.css` | `html-safety.js` 로드, 실행 취소·다시 실행 버튼과 단축키 안내, 확인 대화상자·차단 배지 스타일, 캐시 버전 갱신 |

### 미적용 및 참고 사항
- **P2-20 죽은 핸들러 정리**: 모두 `?.`로 보호되어 있어 오류가 나지 않으므로 그대로 두었습니다. `#undoButton`은 이번에 실제 버튼을 추가해 연결했습니다.
- **flowchart·swimlane 폭 초과(1601px, 1274px)**: SVG `viewBox`와 CSS `width/height: 100%` 조합으로 비율을 유지한 채 축소 표시됩니다. 잘림 문제가 아니라 설계 의도로 판단해 수정하지 않았습니다.
- **html-card 스크립트 재실행**: 렌더할 때마다 스크립트가 다시 실행되는 구조는 그대로입니다. 전역 패치는 복원하고 원본 스크립트는 보존하도록 고쳤습니다. 카드 스크립트가 직접 만든 `setInterval`이 쌓이는 문제는 카드 작성 방식에 달려 있어 범위 밖으로 두었습니다.
- **기존 저장 파일**: 예전 버전에서 이미 패치 코드가 중첩되어 저장된 `htmlContent`는 자동으로 복구하지 않습니다.

### 검증 결과 (터미널)
- `node --check`: `app.js`, `server.js`, `ai-intake.js`, `html-safety.js`, `charts/*`, `diagrams/*` 모두 통과
- `scratch/verify_report_charts.js`: 24종 PASS
- `scratch/verify_svg_diagrams.js`: 8종 PASS
- `scratch/verify_fixall.js` (신규): A~F 6개 항목 PASS
  - A. AI → SVG 변환 시 원본 데이터 반영, 변환 불가 시 레거시 템플릿으로 대체
  - B. 활성 콘텐츠 감지·서명·색상 검증·신뢰 기억
  - C. 해석 실패 경고
  - D. 픽토그램 대량 목표값
  - E. 히스토그램 소수 구간
  - F. 축 범위
- 서버 런타임 확인(임시 포트 8799, 테스트 후 종료)

  | 요청 | 결과 |
  |---|---|
  | `GET /%E0%A4%A` | `400`, 서버 유지 |
  | `/.git/config`, `/AGENTS.md`, `/scratch/*`, `/server.js` | `403` |
  | 폰트 파일 | `200 font/ttf` |
  | 헤더 없는 `/api/generate` 또는 외부 Origin | `403` |
  | 본문 약 1.2MB | `413` |
  | `/api/fs/status` | `200` |

> [!NOTE]
> 확인 대화상자, 발표 모드 클릭·단축키, Redo 버튼처럼 UI로만 확인할 수 있는 항목은 Rule 1에 따라 브라우저로 검증하지 않았습니다. HMR로 확인하시거나, 필요하면 `/scratchpad`로 요청해 주세요.
