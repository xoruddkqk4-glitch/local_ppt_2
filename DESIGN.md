# DESIGN.md — Local PPT 2 디자인 시스템 규격

## 1. 핵심 설계 원칙: 에디터 크롬 vs 슬라이드 캔버스 분리
- **에디터 크롬(UI 셸)**: 바우하우스 스튜디오 기반의 고대비·기능 중심 인터페이스로, `--ui-*` 토큰을 사용해 일관된 가독성과 조작성을 보장한다.
- **슬라이드 캔버스(`#presentationStage`, `.thumb-slide-frame`)**: 사용자가 선택한 44종 디자인 테마의 고유 성격(`--ink`, `--paper`, `--content-accent`, `--surface-*`, 테마 전용 텍스처)을 독립적으로 표현한다. 에디터 크롬 리팩토링 시 슬라이드 테마 전용 규칙은 침범하지 않는다.

## Colors
### 에디터 UI 색상 토큰 (`:root`)
| 토큰 | 값 | 용도 |
| :--- | :--- | :--- |
| `--ui-surface` | `#ffffff` | 기본 입력/카드 표면 |
| `--ui-surface-subtle` | `#f8fafc` | 보조 컨트롤 박스 배경 |
| `--ui-border` | `#cbd5e1` | 보조 테두리·구분선 |
| `--ui-border-strong` | `#151515` | 바우하우스 주요 프레임·버튼 테두리 |
| `--ui-text` | `#0f172a` | 기본 UI 텍스트 (흰 배경 대비 >15:1) |
| `--ui-text-muted` | `#475569` | 보조 설명·힌트 텍스트 (흰 배경 대비 >7:1) |
| `--ui-accent` | `#2563eb` | 강조 테두리·아이콘 |
| `--ui-accent-strong` | `#1d4ed8` | 흰 글자가 올라가는 강조 버튼/배지 (WCAG AA ≥4.5:1 보장) |
| `--ui-focus` | `#1d4ed8` | 키보드 `:focus-visible` 포커스 링 |

## Typography
### 타이포그래피 스케일
- **기본 서체**: `Pretendard, system-ui, sans-serif` (코드/경로 표시는 monospace)
- **기능 UI 텍스트 최소 하한**: **`12px`** (버튼, 입력 라벨, 셀렉트, 메타 배지 포함; 장식 `kbd` 배지 등 예외만 10.5px 이상)
- **본문/가이드 텍스트**: `13px ~ 14px` (줄간격 `1.45 ~ 1.6`)
- **패널 섹션 제목 (`h2`)**: `16px ~ 17px` (Bold 900)
- **모달 히어로 제목 (`h1`)**: `clamp(28px, 4vw, 49px)` (페이지 내 유일한 `<h1>`은 `#aiIntakeTitle`)

## Components
### 곡률 체계 (3단계 + Pill)
| 토큰 | 값 | 적용 대상 |
| :--- | :--- | :--- |
| `--radius-sm` | `4px` | 버튼, 입력 필드, 작은 스워치, 배지 |
| `--radius-md` | `8px` | 패널 보조 카드, 배너, 모달 내부 그룹 박스 |
| `--radius-lg` | `12px` | 주요 모달 내부 컨테이너·카드 |
| `--radius-pill` | `999px` | 상태 칩·카운트 배지 |

## 5. 접근성 & 인터랙션 규격
- **명도 대비**: WCAG 2.1 AA 기준 준수 (일반 텍스트 ≥4.5:1, 큰 텍스트/UI 경계 ≥3:1). 흰 글자가 쓰이는 파랑 배경은 `#7199e6` 대신 `--ui-accent-strong` (`#1d4ed8`) 사용.
- **포커스 가시성**: 모든 인터랙티브 요소(`button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])`)는 `:focus-visible` 시 `2px solid var(--ui-focus)` 및 `outline-offset: 2px` 표시.
- **터치/클릭 타깃**: 색상 스워치 최소 `24×24px`, 헤더 액션 버튼 높이 `30px` 이상.
- **모션 원칙**:
  - `transition: all` 금지 — 실제 변경 속성(`background-color`, `border-color`, `color`, `transform`, `box-shadow`)만 명시.
  - 바운스/탄성 이징(`cubic-bezier(0.34, 1.56, 0.64, 1)`) 대신 지수 감속 `--ease-out-quint: cubic-bezier(0.22, 1, 0.36, 1)` 사용.
  - `@media (prefers-reduced-motion: reduce)`에서 모든 애니메이션/트랜지션을 즉시 완료 처리.
- **반응형 브레이크포인트**:
  - `> 1200px`: 기본 2패널 스튜디오 (`370px` 인스펙터 + 캔버스)
  - `<= 1200px`: 헤더 서브타이틀 숨김, 인스펙터 `310px` 축소
  - `<= 960px`: 상단/하단 스택 레이아웃 전환 및 문서 스크롤 허용 (`min-width: 980px` 고정 해제)
  - `<= 850px` / `<= 760px`: 모달 내부 2열 → 1열 전환
