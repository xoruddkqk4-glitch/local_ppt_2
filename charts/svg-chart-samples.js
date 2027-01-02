(function (root) {
  "use strict";

  const CHART_GROUPS = [
    { id: "basic", label: "기본 (5)" },
    { id: "progress", label: "얼마나 했어 (8)" },
    { id: "trend", label: "언제부터·누가 (8)" },
    { id: "breakdown", label: "안을 쪼개 보면 (8)" }
  ];

  const DEFAULT_SAMPLES = {
    semiGauge: `제목: 연간 매출 목표 대비 84% 달성, 보통 구간 상단 진입
부제: 잔여 분기 16억원 추가 확보 시 목표 달성
단위: 억원
현재: 84
목표: 100
구간: 60 | 85 | 100`,

    bulletChart: `제목: 핵심 4대 지표 중 2개 목표 초과, 전환율은 개선 필요
부제: 굵은 막대 실적 · 세로선 목표 · 세모 마커 작년 실적
단위: %
매출 달성률 | 92 | 90 | 81 | 60,80,100
재구매율 | 78 | 75 | 68 | 50,70,100
신규 전환율 | 54 | 65 | 59 | 40,60,100
고객 만족도 | 88 | 85 | 84 | 60,80,100`,

    concentricRings: `제목: 사업부별 목표 달성률 동심원 비교 (100% 기준)
부제: 클라우드 부문 112% 초과 달성, 해외 부문 집중 관리
단위: %
클라우드 | 112 | 100
엔터프라이즈 | 89 | 100
구독 서비스 | 76 | 100
해외 사업 | 58 | 100`,

    stepChart: `제목: 3분기 누적 매출, 목표 계단 대비 +6억원 초과
부제: 월별 누적 실적 계단 막대와 목표 계단선 비교
단위: 억원
1월 | 12 | 14
2월 | 26 | 28
3월 | 45 | 42
4월 | 61 | 58
5월 | 79 | 74
6월 | 96 | 90`,

    milestoneBar: `제목: 누적 수주액 34.5억원 돌파, 40억원 목표까지 5.5억원 남음
부제: 10억 단위 돌파 시점과 구간별 속도 변화
단위: 억원
현재: 34.5
목표: 40
이정표: 10 | 3월 12일
이정표: 20 | 5월 28일
이정표: 30 | 8월 04일`,

    batteryChart: `제목: 팀별 목표 달성률 순위 — 영업 1팀 선두
부제: 높은 달성률 순서 자동 정렬 및 하단 핵심 메모
단위: %
영업 1팀 | 104 | 대형 계약 조기 체결
제품 기획 | 88 | 핵심 기능 일정 준수
마케팅 | 76 | 광고 효율 개선 진행
영업 2팀 | 62 | 신규 리드 보강 필요
해외 사업 | 48 | 파트너 계약 검토 중`,

    waffleChart: `제목: 올해 채용 목표 100명 중 72명 확보 (12명 최종 협의)
부제: 10×10 격자 기준 채움 확정 · 연색 가정 · 빈칸 부족분
단위: 명
실적: 72
목표: 100
가정: 12 | 최종 면접 합격 전환 가정`,

    thermometerChart: `제목: 분기 펀딩 목표 100억원 중 68억원 확정
부제: 남은 목표 금액 32억원 (달성률 68%)
단위: 억원
실적: 68
목표: 100
라벨: 확정 투자금`,

    line: `제목: 4월 개편 이후 월간 활성 사용자 상승세 가속
부제: 추세 급변 시점 이후 구간을 강조 색상으로 표시
단위: 만명
강조시점: 4월
1월 | 42
2월 | 45
3월 | 46
4월 | 58
5월 | 71
6월 | 86`,

    area: `제목: 4월부터 목표선 상회, 최종 격차 +18억원 확대
부제: 목표선과 갈라지는 시점에 세로 점선과 격차 표시
단위: 억원
목표: 70
1월 | 52
2월 | 58
3월 | 66
4월 | 76
5월 | 83
6월 | 88`,

    divergingBar: `제목: 서울·부산 목표 초과 달성, 대구·광주는 보완 필요
부제: 목표 기준선(0) 대비 초과(+) · 미달(−) 편차 비교
단위: 억원
서울 | 124 | 100
경기 | 96 | 100
부산 | 115 | 100
대구 | 82 | 100
인천 | 108 | 100
광주 | 74 | 100`,

    groupedBar: `제목: 전년 동기 대비 모든 분기 매출 성장세 유지
부제: 작년(회색)과 올해(강조색) 나란히 비교
단위: 억원
시리즈: 작년 | 올해
1분기 | 38 | 46
2분기 | 44 | 55
3분기 | 41 | 52
4분기 | 50 | 64`,

    slopeChart: `제목: 상반기→하반기 비교, 교육·금융 부문 하락 주의
부제: 하락 항목만 강조 색상으로 구분
단위: 점
시점: 상반기 | 하반기
커머스 | 68 | 82
제조 | 72 | 79
공공 | 65 | 70
금융 | 84 | 69
교육 | 76 | 61`,

    dumbbellChart: `제목: 5개 팀 중 3개 팀 목표 달성, CS팀 개선폭 최대 과제
부제: 목표(빈 점) ↔ 실적(찬 점) 연결 및 우측 차이 표기
단위: 점
영업팀 | 80 | 91
기획팀 | 85 | 88
개발팀 | 90 | 92
마케팅 | 78 | 70
CS팀 | 82 | 68`,

    scatterPlot: `제목: 미팅 횟수와 매출은 양의 상관, C사는 고효율 이상치
부제: 활동량(X) 대비 계약 매출(Y) 분포 및 이상치 강조
X축: 월간 미팅 수
Y축: 계약 매출 (억원)
A사 | 8 | 12
B사 | 14 | 19
C사 | 11 | 44 | 이상치
D사 | 19 | 26
E사 | 23 | 31
F사 | 27 | 35
G사 | 16 | 21
H사 | 21 | 28`,

    funnelChart: `제목: 견적→계약 단계 이탈률 52%로 가장 큼
부제: 단계별 잔존량과 전환율, 최대 이탈 구간 강조
단위: 건
방문 유입 | 1000
문의 접수 | 620
견적 발송 | 410
계약 체결 | 196
재계약 | 142`,

    donut: `제목: 총 매출 240억원 중 구독 서비스 비중 45% 최다
부제: 중앙 합계 및 우측 항목별 금액·비중 표
단위: 억원
구독 서비스 | 108
엔터프라이즈 | 72
컨설팅 | 38
교육·기타 | 22`,

    stacked100Bar: `제목: 온라인 채널 비중 42%→62%로 지속 확대
부제: 각 분기 전체를 100%로 통일해 내부 구성 변화 비교
구성: 온라인 | 오프라인 | 제휴
1분기 | 42 | 38 | 20
2분기 | 48 | 34 | 18
3분기 | 55 | 28 | 17
4분기 | 62 | 23 | 15`,

    smallMultiples: `제목: 동일 세로 눈금 기준, 클라우드 성장 폭 압도적
부제: 모든 소형 그래프의 Y축 범위를 통일해 공정 비교
단위: 억원
기간: 1분기 | 2분기 | 3분기 | 4분기
클라우드 | 18 | 26 | 35 | 48
솔루션 | 22 | 24 | 25 | 27
유지보수 | 15 | 16 | 16 | 17
컨설팅 | 10 | 12 | 9 | 14`,

    butterflyChart: `제목: 연령대별 고객 구성, 20·30대 유입 크게 확대
부제: 중앙 항목명 기준 좌측(작년) · 우측(올해) 대칭 비교
단위: 만명
시리즈: 작년 | 올해
20대 | 18 | 31
30대 | 29 | 42
40대 | 26 | 28
50대 | 17 | 19
60대+ | 10 | 9`,

    pictogramChart: `제목: 거점 확보 현황 — 수도권 100%, 지방 2곳 추가 필요
부제: 채운 아이콘 달성 · 점선 빈 아이콘 미달성분
아이콘: 건물
단위값: 1
수도권 | 6 | 6
충청권 | 4 | 5
영남권 | 5 | 6
호남권 | 2 | 4`,

    paretoChart: `제목: 상위 3개 원인이 전체 장애의 79.2% 차지
부제: 내림차순 막대 + 누적 비율(%) 꺾은선 (80% 기준선)
단위: 건
설정 오류 | 48
네트워크 지연 | 31
외부 API 장애 | 16
DB 용량 초과 | 12
권한 문제 | 8
기타 | 5`,

    histogramChart: `제목: 고객 응답 시간은 20~30초 구간에 가장 집중
부제: 막대 간격 0으로 연속 분포 표현
단위: 건
0~10초 | 4
10~20초 | 14
20~30초 | 29
30~40초 | 21
40~50초 | 9
50~60초 | 3`,

    waterfallChart: `제목: 기초 100억 → 순증 28억으로 기말 128억원 마감
부제: 증가분(위) · 감소분(아래) 계단 연결로 증감 원인 요약
단위: 억원
기초 매출 | 100 | 시작
신규 계약 | 42 | 증가
업셀링 | 18 | 증가
해지 손실 | -20 | 감소
할인 비용 | -12 | 감소
기말 매출 | 128 | 합계`
  };

  const SYNTAX_HINTS = {
    semiGauge: "현재: 숫자 / 목표: 숫자 / 구간: 미달 | 보통 | 달성 경계값",
    bulletChart: "항목 | 실적 | 목표 | 이전실적(선택) | 구간1,구간2,구간3(선택)",
    concentricRings: "항목 | 실적 | 목표 (100% 기준, 초과 달성 표현 가능)",
    stepChart: "기간 | 누적실적 | 누적목표 형식으로 순서대로 입력하세요.",
    milestoneBar: "현재: 숫자 / 목표: 숫자 / 이정표: 금액 | 달성일",
    batteryChart: "담당자 | 달성률(%) | 하단 메모(선택) — 높은 순 자동 정렬",
    waffleChart: "실적: 숫자 / 목표: 숫자 / 가정: 숫자 | 설명(선택)",
    thermometerChart: "실적: 숫자 / 목표: 숫자 / 라벨: 표시명(선택)",
    line: "강조시점: 기간(선택) / 기간 | 수치 (미지정 시 급변 지점 자동 탐지)",
    area: "목표: 숫자 / 기간 | 수치 (목표선 교차 지점과 격차 자동 표시)",
    divergingBar: "항목 | 실적 | 목표 (또는 항목 | 편차) — 기준선 위/아래 대비",
    groupedBar: "시리즈: 비교1 | 비교2 / 항목 | 값1 | 값2",
    slopeChart: "시점: 이전 | 현재 / 항목 | 이전값 | 현재값 (하락 항목 강조)",
    dumbbellChart: "항목 | 목표 | 실적 (달성 여부 및 우측 차이 자동 계산)",
    scatterPlot: "X축/Y축 헤더 / 이름 | X | Y | 이상치(선택)",
    funnelChart: "단계명 | 수치 (전환율·이탈률·최대 이탈 단계 자동 계산)",
    donut: "항목 | 금액 (중앙 합계와 우측 금액·비중 표 자동 생성)",
    stacked100Bar: "구성: 항목1 | 항목2 | 항목3 / 기간 | 값1 | 값2 | 값3",
    smallMultiples: "기간: Q1 | Q2 | Q3 | Q4 / 항목 | 값1 | 값2 | 값3 | 값4",
    butterflyChart: "시리즈: 이전 | 현재 / 항목 | 왼쪽값 | 오른쪽값",
    pictogramChart: "아이콘: 사람|건물|상자|별 / 항목 | 달성개수 | 목표개수",
    paretoChart: "원인 | 건수 (내림차순 정렬 및 누적 % 자동 계산)",
    histogramChart: "구간 | 빈도 또는 '값: 12, 18, 25...' 원시 수치 자동 비닝",
    waterfallChart: "항목 | 변동값 | 시작/증가/감소/합계(선택)"
  };

  function getDefaultText(type) {
    return DEFAULT_SAMPLES[type] || DEFAULT_SAMPLES.semiGauge;
  }

  function getSyntaxHint(type) {
    return SYNTAX_HINTS[type] || "";
  }

  function cleanLines(rawText) {
    return String(rawText || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#") && !l.startsWith("//"));
  }

  function parseMetaAndRows(rawText) {
    const lines = cleanLines(rawText);
    const meta = {};
    const rows = [];
    lines.forEach((line) => {
      const m = line.match(/^(제목|부제|단위|x축|y축|현재|목표|실적|구간|가정|이정표|라벨|강조시점|시리즈|시점|구성|기간|아이콘|단위값|값)\s*[:：]\s*(.+)$/i);
      if (m) {
        const key = m[1].toLowerCase();
        const val = m[2].trim();
        if (key === "이정표") {
          if (!meta.milestones) meta.milestones = [];
          meta.milestones.push(val);
        } else {
          meta[key] = val;
        }
      } else {
        rows.push(line);
      }
    });
    return {
      title: meta["제목"] || "",
      subtitle: meta["부제"] || "",
      unit: meta["단위"] || "",
      meta,
      rows
    };
  }

  function parseNum(v, fallback = NaN) {
    // 유니코드 마이너스(−)·전각 숫자/기호를 일반 문자로 정규화한다.
    // 억·만·천 같은 한국어 단위 접미사는 "단위:" 메타와 함께 쓰는 관례(예: 단위 억원, 값 34.5억)를 따르므로 배율 없이 제거한다.
    const normalized = String(v ?? "")
      .replace(/[\u2212\u2012\u2013\uFE63\uFF0D]/g, "-")
      .replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/\uFF0E/g, ".");
    const cleaned = normalized.replace(/[,%\s원명건점억만천]/g, "").trim();
    if (!cleaned) return fallback;
    const m = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (!m) return fallback;
    const n = parseFloat(m[0]);
    return Number.isFinite(n) ? n : fallback;
  }

  function splitCols(line) {
    return String(line || "").split(/[|\t]+/).map((s) => s.trim()).filter((s) => s !== "");
  }

  function withFallback(type, rawText, parserFn) {
    const parsed = parserFn(rawText);
    if (parsed && !parsed.__empty) return parsed;
    const fallback = parserFn(DEFAULT_SAMPLES[type]);
    // 사용자가 무언가 입력했는데 해석하지 못한 경우, 예시 데이터임을 화면에 경고할 수 있도록 표시한다.
    if (String(rawText ?? "").trim() && fallback && typeof fallback === "object") {
      fallback.__fallback = true;
    }
    return fallback;
  }

  // ---- 1. progress (8) ----
  function parseSemiGauge(rawText) {
    return withFallback("semiGauge", rawText, (txt) => {
      const { title, subtitle, unit, meta } = parseMetaAndRows(txt);
      const current = parseNum(meta["현재"]);
      const target = parseNum(meta["목표"]);
      if (!Number.isFinite(current) && !Number.isFinite(target)) return { __empty: true };
      const goal = Number.isFinite(target) && target > 0 ? target : 100;
      const val = Number.isFinite(current) ? Math.max(0, current) : 0;
      let zones = [goal * 0.6, goal * 0.85, goal];
      if (meta["구간"]) {
        const nums = meta["구간"].split(/[|,\/\s]+/).map((s) => parseNum(s)).filter(Number.isFinite).sort((a, b) => a - b);
        if (nums.length >= 2) {
          zones = nums.length === 2 ? [nums[0], nums[1], Math.max(goal, nums[1])] : [nums[0], nums[1], nums[2]];
        }
      }
      return { title, subtitle, unit, current: val, target: goal, zones };
    });
  }

  function parseBulletChart(rawText) {
    return withFallback("bulletChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const label = cols[0];
        const actual = parseNum(cols[1]);
        const target = parseNum(cols[2]);
        if (!Number.isFinite(actual) || !Number.isFinite(target)) return;
        const prev = cols.length >= 4 && cols[3] !== "" && cols[3] !== "-" ? parseNum(cols[3], null) : null;
        let ranges = null;
        if (cols.length >= 5 && cols[4]) {
          const rNums = cols[4].split(/[,\/]+/).map((s) => parseNum(s)).filter(Number.isFinite).sort((a, b) => a - b);
          if (rNums.length >= 3) ranges = rNums.slice(0, 3);
        }
        items.push({ label, actual, target, prev, ranges });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, items };
    });
  }

  function parseConcentricRings(rawText) {
    return withFallback("concentricRings", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const label = cols[0];
        const actual = parseNum(cols[1]);
        const target = cols.length >= 3 ? parseNum(cols[2], 100) : 100;
        if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) return;
        items.push({ label, actual, target, pct: (actual / target) * 100 });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, items: items.slice(0, 6) };
    });
  }

  function parseStepChart(rawText) {
    return withFallback("stepChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const label = cols[0];
        const actual = parseNum(cols[1]);
        const target = cols.length >= 3 ? parseNum(cols[2], null) : null;
        if (!Number.isFinite(actual)) return;
        items.push({ label, actual, target });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, items };
    });
  }

  function parseMilestoneBar(rawText) {
    return withFallback("milestoneBar", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const current = parseNum(meta["현재"]);
      const target = parseNum(meta["목표"]);
      const rawMs = [...(meta.milestones || []), ...rows];
      const milestones = [];
      rawMs.forEach((entry) => {
        const cols = splitCols(entry);
        if (cols.length < 1) return;
        const val = parseNum(cols[0]);
        if (!Number.isFinite(val)) return;
        milestones.push({ value: val, date: cols[1] || "" });
      });
      milestones.sort((a, b) => a.value - b.value);
      if (!Number.isFinite(current) && !milestones.length) return { __empty: true };
      const maxMs = milestones.length ? milestones[milestones.length - 1].value : 0;
      const goal = Number.isFinite(target) && target > 0 ? target : Math.max(current || 0, maxMs, 100);
      return {
        title,
        subtitle,
        unit,
        current: Number.isFinite(current) ? Math.max(0, current) : 0,
        target: goal,
        milestones
      };
    });
  }

  function parseBatteryChart(rawText) {
    return withFallback("batteryChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const label = cols[0];
        const v1 = parseNum(cols[1]);
        if (!Number.isFinite(v1)) return;
        let pct = v1;
        let memo = "";
        if (cols.length >= 3) {
          const maybeTarget = parseNum(cols[2]);
          if (Number.isFinite(maybeTarget) && cols.length >= 4) {
            pct = maybeTarget > 0 ? (v1 / maybeTarget) * 100 : 0;
            memo = cols[3] || "";
          } else if (/^\d/.test(cols[2]) && !/[가-힣]/.test(cols[2])) {
            pct = maybeTarget > 0 ? (v1 / maybeTarget) * 100 : 0;
          } else {
            memo = cols.slice(2).join(" ");
          }
        }
        items.push({ label, pct: Math.max(0, pct), memo });
      });
      if (!items.length) return { __empty: true };
      items.sort((a, b) => b.pct - a.pct);
      return { title, subtitle, unit, items: items.slice(0, 7) };
    });
  }

  function parseWaffleChart(rawText) {
    return withFallback("waffleChart", rawText, (txt) => {
      const { title, subtitle, unit, meta } = parseMetaAndRows(txt);
      const actual = parseNum(meta["실적"]);
      const target = parseNum(meta["목표"]);
      if (!Number.isFinite(actual)) return { __empty: true };
      const goal = Number.isFinite(target) && target > 0 ? target : 100;
      let scenario = 0;
      let scenarioLabel = "";
      if (meta["가정"]) {
        const cols = splitCols(meta["가정"]);
        const sVal = parseNum(cols[0]);
        if (Number.isFinite(sVal) && sVal > 0) {
          scenario = sVal;
          scenarioLabel = cols.slice(1).join(" ");
        }
      }
      const filledCells = Math.max(0, Math.min(100, Math.round((actual / goal) * 100)));
      const scenarioCells = scenario > 0
        ? Math.max(0, Math.min(100 - filledCells, Math.round((scenario / goal) * 100)))
        : 0;
      return {
        title,
        subtitle,
        unit,
        actual,
        target: goal,
        scenario,
        scenarioLabel,
        filledCells,
        scenarioCells,
        emptyCells: Math.max(0, 100 - filledCells - scenarioCells)
      };
    });
  }

  function parseThermometerChart(rawText) {
    return withFallback("thermometerChart", rawText, (txt) => {
      const { title, subtitle, unit, meta } = parseMetaAndRows(txt);
      const actual = parseNum(meta["실적"]);
      const target = parseNum(meta["목표"]);
      if (!Number.isFinite(actual) && !Number.isFinite(target)) return { __empty: true };
      const goal = Number.isFinite(target) && target > 0 ? target : Math.max(actual || 100, 100);
      const val = Number.isFinite(actual) ? Math.max(0, actual) : 0;
      return {
        title,
        subtitle,
        unit,
        actual: val,
        target: goal,
        remaining: Math.max(0, goal - val),
        label: meta["라벨"] || "확정 실적"
      };
    });
  }

  // ---- 2. trend (8) ----
  function parseLineChart(rawText) {
    return withFallback("line", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const points = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val)) return;
        points.push({ label: cols[0], value: val });
      });
      if (points.length < 2) return { __empty: true };

      let highlightIndex = -1;
      if (meta["강조시점"]) {
        highlightIndex = points.findIndex((p) => p.label === meta["강조시점"].trim());
      }
      // Deterministic max slope-change inflection detection if user didn't specify
      if (highlightIndex < 0 && points.length >= 3) {
        let maxJump = -Infinity;
        for (let i = 1; i < points.length - 1; i += 1) {
          const prevSlope = points[i].value - points[i - 1].value;
          const nextSlope = points[i + 1].value - points[i].value;
          const jump = Math.abs(nextSlope - prevSlope);
          if (jump > maxJump) {
            maxJump = jump;
            highlightIndex = i;
          }
        }
      }
      if (highlightIndex < 0) highlightIndex = Math.max(0, points.length - 2);
      return { title, subtitle, unit, points, highlightIndex };
    });
  }

  function parseAreaChart(rawText) {
    return withFallback("area", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const globalTarget = parseNum(meta["목표"], null);
      const points = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val)) return;
        const tVal = cols.length >= 3 ? parseNum(cols[2], globalTarget) : globalTarget;
        points.push({ label: cols[0], value: val, target: Number.isFinite(tVal) ? tVal : null });
      });
      if (points.length < 2) return { __empty: true };

      // Find exact divergence index where actual first crosses above/below target
      let divergeIndex = -1;
      const hasTarget = points.some((p) => Number.isFinite(p.target));
      if (hasTarget) {
        for (let i = 1; i < points.length; i += 1) {
          if (Number.isFinite(points[i - 1].target) && Number.isFinite(points[i].target)) {
            const dPrev = points[i - 1].value - points[i - 1].target;
            const dCurr = points[i].value - points[i].target;
            if ((dPrev < 0 && dCurr >= 0) || (dPrev >= 0 && dCurr < 0)) {
              divergeIndex = i;
              break;
            }
          }
        }
        if (divergeIndex < 0) {
          // Otherwise pick point with largest absolute gap
          let maxGap = -1;
          points.forEach((p, i) => {
            if (!Number.isFinite(p.target)) return;
            const g = Math.abs(p.value - p.target);
            if (g > maxGap) {
              maxGap = g;
              divergeIndex = i;
            }
          });
        }
      }
      return { title, subtitle, unit, points, globalTarget, divergeIndex };
    });
  }

  function parseDivergingBar(rawText) {
    return withFallback("divergingBar", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const globalTarget = parseNum(meta["목표"], null);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const label = cols[0];
        const v1 = parseNum(cols[1]);
        if (!Number.isFinite(v1)) return;
        if (cols.length >= 3) {
          const target = parseNum(cols[2]);
          if (Number.isFinite(target)) {
            items.push({ label, actual: v1, target, diff: v1 - target });
          }
        } else if (Number.isFinite(globalTarget)) {
          items.push({ label, actual: v1, target: globalTarget, diff: v1 - globalTarget });
        } else {
          items.push({ label, actual: v1, target: 0, diff: v1 });
        }
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, items };
    });
  }

  function parseGroupedBar(rawText) {
    return withFallback("groupedBar", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const seriesNames = meta["시리즈"] ? splitCols(meta["시리즈"]) : ["비교 1", "비교 2"];
      const items = [];
      let maxSeries = 0;
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const vals = cols.slice(1).map((c) => parseNum(c)).filter(Number.isFinite);
        if (vals.length < 2) return;
        maxSeries = Math.max(maxSeries, vals.length);
        items.push({ label: cols[0], values: vals.slice(0, 3) });
      });
      if (!items.length) return { __empty: true };
      const count = Math.min(3, maxSeries);
      while (seriesNames.length < count) seriesNames.push(`시리즈 ${seriesNames.length + 1}`);
      return { title, subtitle, unit, seriesNames: seriesNames.slice(0, count), items };
    });
  }

  function parseSlopeChart(rawText) {
    return withFallback("slopeChart", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const periods = meta["시점"] ? splitCols(meta["시점"]) : ["이전", "현재"];
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const prev = parseNum(cols[1]);
        const curr = parseNum(cols[2]);
        if (!Number.isFinite(prev) || !Number.isFinite(curr)) return;
        items.push({ label: cols[0], prev, curr, diff: curr - prev, dropped: curr < prev });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, leftLabel: periods[0] || "이전", rightLabel: periods[1] || "현재", items };
    });
  }

  function parseDumbbellChart(rawText) {
    return withFallback("dumbbellChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const target = parseNum(cols[1]);
        const actual = parseNum(cols[2]);
        if (!Number.isFinite(target) || !Number.isFinite(actual)) return;
        items.push({ label: cols[0], target, actual, diff: actual - target, achieved: actual >= target });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, items };
    });
  }

  function parseScatterPlot(rawText) {
    return withFallback("scatterPlot", rawText, (txt) => {
      const { title, subtitle, meta, rows } = parseMetaAndRows(txt);
      const xAxis = meta["x축"] || "X값";
      const yAxis = meta["y축"] || "Y값";
      const points = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const x = parseNum(cols[1]);
        const y = parseNum(cols[2]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const flag = cols.length >= 4 && /(이상치|강조|outlier|\*)/i.test(cols[3]);
        points.push({ label: cols[0], x, y, explicitOutlier: flag, outlier: flag });
      });
      if (points.length < 2) return { __empty: true };

      // Simple linear regression for trend line + residual-based outlier flag (only if none explicitly marked)
      const n = points.length;
      const meanX = points.reduce((s, p) => s + p.x, 0) / n;
      const meanY = points.reduce((s, p) => s + p.y, 0) / n;
      const sxx = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
      const slope = sxx > 0 ? points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / sxx : 0;
      const intercept = meanY - slope * meanX;

      const hasExplicit = points.some((p) => p.explicitOutlier);
      if (!hasExplicit && n >= 4) {
        const resids = points.map((p) => Math.abs(p.y - (slope * p.x + intercept)));
        const meanR = resids.reduce((s, r) => s + r, 0) / n;
        const stdR = Math.sqrt(resids.reduce((s, r) => s + (r - meanR) ** 2, 0) / n) || 0;
        if (stdR > 0) {
          points.forEach((p, idx) => {
            if ((resids[idx] - meanR) / stdR > 1.55) p.outlier = true;
          });
        }
      }
      return { title, subtitle, xAxis, yAxis, points, slope, intercept };
    });
  }

  function parseFunnelChart(rawText) {
    return withFallback("funnelChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const stages = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val) || val < 0) return;
        stages.push({ label: cols[0], value: val });
      });
      if (stages.length < 2) return { __empty: true };
      const firstVal = Math.max(stages[0].value, 1);
      let maxDropIdx = -1;
      let maxDropPct = -1;
      stages.forEach((st, i) => {
        st.retentionPct = (st.value / firstVal) * 100;
        if (i > 0) {
          const prev = Math.max(stages[i - 1].value, 1);
          st.convPct = (st.value / prev) * 100;
          st.dropCount = Math.max(0, stages[i - 1].value - st.value);
          st.dropPct = Math.max(0, 100 - st.convPct);
          if (st.dropPct > maxDropPct) {
            maxDropPct = st.dropPct;
            maxDropIdx = i;
          }
        } else {
          st.convPct = 100;
          st.dropCount = 0;
          st.dropPct = 0;
        }
      });
      return { title, subtitle, unit, stages, maxDropIdx };
    });
  }

  // ---- 3. breakdown (8) ----
  function parseDonutChart(rawText) {
    return withFallback("donut", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val) || val <= 0) return;
        items.push({ label: cols[0], value: val });
      });
      if (!items.length) return { __empty: true };
      const total = items.reduce((s, it) => s + it.value, 0) || 1;
      items.forEach((it) => { it.pct = (it.value / total) * 100; });
      return { title, subtitle, unit, items, total };
    });
  }

  function parseStacked100Bar(rawText) {
    return withFallback("stacked100Bar", rawText, (txt) => {
      const { title, subtitle, meta, rows } = parseMetaAndRows(txt);
      const seriesNames = meta["구성"] ? splitCols(meta["구성"]) : [];
      const bars = [];
      let maxSegs = 0;
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const vals = cols.slice(1).map((c) => Math.max(0, parseNum(c, 0)));
        const sum = vals.reduce((s, v) => s + v, 0);
        if (sum <= 0) return;
        maxSegs = Math.max(maxSegs, vals.length);
        bars.push({
          label: cols[0],
          values: vals,
          pcts: vals.map((v) => (v / sum) * 100)
        });
      });
      if (!bars.length) return { __empty: true };
      const segCount = Math.min(6, maxSegs);
      while (seriesNames.length < segCount) seriesNames.push(`항목 ${seriesNames.length + 1}`);
      return { title, subtitle, seriesNames: seriesNames.slice(0, segCount), bars };
    });
  }

  function parseSmallMultiples(rawText) {
    return withFallback("smallMultiples", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const periods = meta["기간"] ? splitCols(meta["기간"]) : [];
      const panels = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const vals = cols.slice(1).map((c) => parseNum(c)).filter(Number.isFinite);
        if (vals.length < 2) return;
        panels.push({ label: cols[0], values: vals });
      });
      if (!panels.length) return { __empty: true };
      const allVals = panels.flatMap((p) => p.values);
      const yMin = Math.min(0, Math.min(...allVals));
      const yMax = Math.max(...allVals, yMin + 1);
      return { title, subtitle, unit, periods, panels: panels.slice(0, 8), yMin, yMax };
    });
  }

  function parseButterflyChart(rawText) {
    return withFallback("butterflyChart", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      const series = meta["시리즈"] ? splitCols(meta["시리즈"]) : ["이전", "현재"];
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const left = parseNum(cols[1]);
        const right = parseNum(cols[2]);
        if (!Number.isFinite(left) || !Number.isFinite(right)) return;
        items.push({ label: cols[0], left: Math.max(0, left), right: Math.max(0, right), diff: right - left });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, unit, leftLabel: series[0] || "이전", rightLabel: series[1] || "현재", items };
    });
  }

  function parsePictogramChart(rawText) {
    return withFallback("pictogramChart", rawText, (txt) => {
      const { title, subtitle, meta, rows } = parseMetaAndRows(txt);
      const iconRaw = (meta["아이콘"] || "사람").trim();
      let icon = "person";
      if (/건물|빌딩|지점|building/i.test(iconRaw)) icon = "building";
      else if (/상자|박스|제품|box/i.test(iconRaw)) icon = "box";
      else if (/별|스타|star/i.test(iconRaw)) icon = "star";
      const unitVal = Math.max(0.01, parseNum(meta["단위값"], 1));
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 3) return;
        const actual = Math.max(0, Math.round(parseNum(cols[1], 0)));
        const target = Math.max(actual, Math.round(parseNum(cols[2], actual)));
        if (target <= 0) return;
        items.push({ label: cols[0], actual, target, shortfall: Math.max(0, target - actual) });
      });
      if (!items.length) return { __empty: true };
      return { title, subtitle, icon, unitVal, items: items.slice(0, 6) };
    });
  }

  function parseParetoChart(rawText) {
    return withFallback("paretoChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const items = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val) || val < 0) return;
        items.push({ label: cols[0], value: val });
      });
      if (!items.length) return { __empty: true };
      items.sort((a, b) => b.value - a.value);
      const total = items.reduce((s, it) => s + it.value, 0) || 1;
      let acc = 0;
      items.forEach((it) => {
        acc += it.value;
        it.pct = (it.value / total) * 100;
        it.cumPct = (acc / total) * 100;
      });
      return { title, subtitle, unit, items, total };
    });
  }

  function parseHistogramChart(rawText) {
    return withFallback("histogramChart", rawText, (txt) => {
      const { title, subtitle, unit, meta, rows } = parseMetaAndRows(txt);
      if (meta["값"]) {
        const rawVals = meta["값"].split(/[,\s|]+/).map((s) => parseNum(s)).filter(Number.isFinite);
        if (rawVals.length >= 3) {
          const min = Math.min(...rawVals);
          const max = Math.max(...rawVals);
          const binCount = Math.max(4, Math.min(8, Math.round(Math.sqrt(rawVals.length))));
          const range = max - min;
          // 값 범위가 구간 수보다 작은 소수 데이터(예: 0~1)는 정수 간격이면 한 구간에 몰리므로 소수 간격을 쓴다.
          const step = range >= binCount
            ? Math.ceil(range / binCount)
            : (range > 0 ? Number((range / binCount).toPrecision(2)) : 1);
          const fmtBin = (v) => Number(v.toFixed(6));
          const bins = Array.from({ length: binCount }, (_, i) => ({
            label: `${fmtBin(min + i * step)}~${fmtBin(min + (i + 1) * step)}`,
            count: 0
          }));
          rawVals.forEach((v) => {
            const idx = Math.min(binCount - 1, Math.max(0, Math.floor((v - min) / step)));
            bins[idx].count += 1;
          });
          return { title, subtitle, unit, bins };
        }
      }
      const bins = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const count = parseNum(cols[1]);
        if (!Number.isFinite(count) || count < 0) return;
        bins.push({ label: cols[0], count });
      });
      if (!bins.length) return { __empty: true };
      return { title, subtitle, unit, bins };
    });
  }

  function parseWaterfallChart(rawText) {
    return withFallback("waterfallChart", rawText, (txt) => {
      const { title, subtitle, unit, rows } = parseMetaAndRows(txt);
      const rawSteps = [];
      rows.forEach((line) => {
        const cols = splitCols(line);
        if (cols.length < 2) return;
        const val = parseNum(cols[1]);
        if (!Number.isFinite(val)) return;
        const kindRaw = (cols[2] || "").trim();
        let kind = "delta";
        if (/시작|기초|start|base/i.test(kindRaw)) kind = "start";
        else if (/합계|총합|기말|결과|total|end/i.test(kindRaw)) kind = "total";
        else if (/감소|하락|차감|loss|down/i.test(kindRaw)) kind = "down";
        else if (/증가|상승|추가|gain|up/i.test(kindRaw)) kind = "up";
        rawSteps.push({ label: cols[0], value: val, kind });
      });
      if (rawSteps.length < 2) return { __empty: true };

      const steps = [];
      let running = 0;
      rawSteps.forEach((s, idx) => {
        const isFirstStart = s.kind === "start" || (idx === 0 && s.kind === "delta");
        const isTotal = s.kind === "total";
        if (isFirstStart) {
          running = s.value;
          steps.push({ label: s.label, value: s.value, from: 0, to: s.value, kind: "start" });
        } else if (isTotal) {
          const finalVal = s.value !== 0 ? s.value : running;
          steps.push({ label: s.label, value: finalVal, from: 0, to: finalVal, kind: "total" });
        } else {
          const signedVal = s.kind === "down" ? -Math.abs(s.value) : (s.kind === "up" ? Math.abs(s.value) : s.value);
          const nextRun = running + signedVal;
          steps.push({
            label: s.label,
            value: signedVal,
            from: running,
            to: nextRun,
            kind: signedVal >= 0 ? "up" : "down"
          });
          running = nextRun;
        }
      });
      return { title, subtitle, unit, steps };
    });
  }

  // "항목 | 값" 한 줄 형식으로 그대로 변환할 수 있는 리포트 차트 종류
  const LABEL_VALUE_CONVERTIBLE = new Set(["donut", "line", "area", "funnelChart", "paretoChart", "histogramChart", "batteryChart"]);

  function canConvertLegacyChart(variant) {
    return LABEL_VALUE_CONVERTIBLE.has(variant);
  }

  function fromLegacyChartToReportText(variant, data, titleText) {
    if (!Array.isArray(data) || data.length === 0) return getDefaultText(variant);
    const title = String(titleText || "").replace(/\s+/g, " ").trim();
    const header = [];
    if (title) header.push(`제목: ${title}`);
    if (LABEL_VALUE_CONVERTIBLE.has(variant)) {
      const rows = data
        .map((d) => ({ label: String(d?.label ?? "").replace(/[|\r\n\t]+/g, " ").trim(), value: Number(d?.value) }))
        .filter((d) => d.label && Number.isFinite(d.value))
        .map((d) => `${d.label} | ${d.value}`);
      if (!rows.length) return getDefaultText(variant);
      return [...header, ...rows].join("\n");
    }
    return getDefaultText(variant);
  }

  const api = {
    CHART_GROUPS,
    DEFAULT_SAMPLES,
    SYNTAX_HINTS,
    getDefaultText,
    getSyntaxHint,
    fromLegacyChartToReportText,
    canConvertLegacyChart,
    parsers: {
      semiGauge: parseSemiGauge,
      bulletChart: parseBulletChart,
      concentricRings: parseConcentricRings,
      stepChart: parseStepChart,
      milestoneBar: parseMilestoneBar,
      batteryChart: parseBatteryChart,
      waffleChart: parseWaffleChart,
      thermometerChart: parseThermometerChart,
      line: parseLineChart,
      area: parseAreaChart,
      divergingBar: parseDivergingBar,
      groupedBar: parseGroupedBar,
      slopeChart: parseSlopeChart,
      dumbbellChart: parseDumbbellChart,
      scatterPlot: parseScatterPlot,
      funnelChart: parseFunnelChart,
      donut: parseDonutChart,
      stacked100Bar: parseStacked100Bar,
      smallMultiples: parseSmallMultiples,
      butterflyChart: parseButterflyChart,
      pictogramChart: parsePictogramChart,
      paretoChart: parseParetoChart,
      histogramChart: parseHistogramChart,
      waterfallChart: parseWaterfallChart
    }
  };

  if (typeof window !== "undefined") {
    window.PptReportChartSamples = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
