"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");

// 1. Verify diagrams/options.js has exactly 19 entries (12 existing + 7 new)
const optCode = fs.readFileSync(path.join(root, "diagrams/options.js"), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(optCode, sandbox);
const options = sandbox.window.PptDiagrams;
const keys = Object.keys(options);
assert.strictEqual(keys.length, 19, `Expected 19 diagram options, got ${keys.length}: ${keys.join(", ")}`);

const requiredExisting = ["process", "timeline", "pyramid", "cycle", "chain", "ribbonArrow", "funnel", "venn", "target", "connectedCircles", "quadrant", "vs"];
const requiredNew = ["flowchart", "mindmapSvg", "swimlane", "gantt", "fishbone", "treemap", "sankey"];
[...requiredExisting, ...requiredNew].forEach((k) => {
  assert.ok(options[k], `Missing diagram option key: ${k}`);
});
console.log("[PASS] diagrams/options.js has 19 entries (12 preserved + 7 new).");

// 2. Load samples & engine
const Samples = require(path.join(root, "diagrams/svg-samples.js"));
const Engine = require(path.join(root, "diagrams/svg-engine.js"));

const svgTypes = ["flowchart", "mindmapSvg", "swimlane", "gantt", "quadrant", "fishbone", "treemap", "sankey"];
const themes = ["theme", "blue", "slate", "emerald", "indigo", "amber", "rose", "teal", "custom"];

function assertValidSvg(svg, label) {
  assert.ok(typeof svg === "string" && svg.startsWith("<svg "), `${label}: does not start with <svg`);
  assert.ok(svg.endsWith("</svg>"), `${label}: does not end with </svg>`);
  assert.ok(/viewBox="0 0 \d+(\.\d+)? \d+(\.\d+)?"/.test(svg), `${label}: invalid viewBox`);
  assert.ok(!/\bNaN\b/.test(svg), `${label}: contains NaN`);
  assert.ok(!/\bundefined\b/.test(svg), `${label}: contains undefined`);
  assert.ok(!/\bInfinity\b/.test(svg), `${label}: contains Infinity`);
  assert.ok(!/<foreignObject/i.test(svg), `${label}: must not contain <foreignObject>`);
}

// 3. Test default samples + semantic assertions
svgTypes.forEach((type) => {
  const sample = Samples.getDefaultText(type);
  assert.ok(sample && sample.trim().length > 0, `Empty default sample for ${type}`);
  const res = Engine.render(type, sample, { fontSize: 13, colorTheme: "blue", computedAccent: "#2563eb" });
  assertValidSvg(res.svg, `${type} default`);

  if (type === "flowchart") {
    assert.ok(res.svg.includes("<polygon"), "flowchart should include decision diamond <polygon>");
    assert.ok(res.svg.includes("<marker"), "flowchart should include arrow <marker>");
    assert.ok(res.svg.includes("예") && res.svg.includes("아니오"), "flowchart should include 예/아니오 branch labels");
    assert.ok(/rx="2[5-9]|rx="[3-9]\d/.test(res.svg), "flowchart should include rounded pill start/end shapes");
  } else if (type === "mindmapSvg") {
    assert.ok(res.svg.includes("신제품 출시 전략"), "mindmapSvg should include center topic");
    assert.ok((res.svg.match(/<path /g) || []).length >= 10, "mindmapSvg should include branch & leaf Bezier paths");
  } else if (type === "swimlane") {
    assert.ok(res.svg.includes("영업팀") && res.svg.includes("물류팀"), "swimlane should include lane headers");
    assert.ok(res.svg.includes("<marker"), "swimlane should include arrow markers");
  } else if (type === "gantt") {
    assert.ok(res.svg.includes("stroke-dasharray"), "gantt should include dashed today line");
    assert.ok(res.svg.includes("오늘"), "gantt should include 오늘 badge");
    assert.ok(res.svg.includes("주차"), "gantt should include week headers");
  } else if (type === "quadrant") {
    ["지금 하기", "계획하기", "맡기기", "버리기"].forEach((q) => {
      assert.ok(res.svg.includes(q), `quadrant should include '${q}'`);
    });
    assert.ok((res.svg.match(/<circle /g) || []).length >= 8, "quadrant should include plotted dots");
  } else if (type === "fishbone") {
    assert.ok(res.svg.includes("고객 이탈률 증가"), "fishbone should include problem head text");
    assert.ok(res.svg.includes("제품 품질") && res.svg.includes("온보딩"), "fishbone should include major categories");
    assert.ok(res.svg.includes("<marker"), "fishbone should include spine arrow head");
  } else if (type === "treemap") {
    assert.ok(res.svg.includes("%"), "treemap should display percentage labels");
    const fills = new Set((res.svg.match(/fill="#[0-9a-f]{6}"/gi) || []));
    assert.ok(fills.size >= 4, "treemap should render varied monochrome fill shades");
  } else if (type === "sankey") {
    assert.ok(res.svg.includes("억원"), "sankey should display monetary unit");
    assert.ok(res.svg.includes("제품 매출") && res.svg.includes("순이익"), "sankey should display node names");
    assert.ok((res.svg.match(/<path /g) || []).length >= 6, "sankey should render proportional flow ribbons");
  }

  console.log(`[PASS] ${type} default render (${res.width}x${res.height}, ${res.svg.length} bytes)`);
});

// 4. Test empty input, extreme font sizes (10, 22), all monochrome themes, and long Korean text
const longInputs = {
  flowchart: "[시작] 매우 긴 고객 문의 접수 및 초기 보안 검토 절차\n-> <판단> 매우 복잡한 기술적 장애 및 긴급 복구 대상 여부 확인?\n--예--> (작업) 전담 시니어 엔지니어 긴급 배정 및 원인 로그 심층 분석\n--아니오--> [끝] 표준 안내 템플릿 발송 및 고객 만족도 설문 조사 완료",
  mindmapSvg: "매우 긴 핵심 전략 프로젝트 제목 테스트입니다\n- 첫 번째 매우 긴 대주제 가지 이름\n  - 매우 길게 작성된 첫 번째 세부 실행 항목입니다\n  - 매우 길게 작성된 두 번째 세부 실행 항목입니다\n- 두 번째 전략 방향성\n  - 핵심 성과 지표 모니터링 체계 구축",
  swimlane: "[아주 긴 이름의 고객 지원 부서] 고객의 복잡한 요구사항을 꼼꼼하게 접수하고 문서화 -> [프로덕트 디자인 및 엔지니어링 팀] 상세 설계 검토 및 구현 가능성 평가 -> [품질 보증 및 배포 운영팀] 자동화 테스트 실행",
  gantt: "초장기 대규모 전사 ERP 시스템 마이그레이션 기획 및 요구사항 전수 조사 | 2026-01-05 | 2026-03-10 | 45%\n차세대 클라우드 네이티브 인프라 설계 및 보안 아키텍처 승인 | 2026-02-01 | 2026-04-20 | 10%",
  quadrant: "매우 긴 이름의 긴급하고 중요한 장애 대응 및 고객 커뮤니케이션 작업 | 92 | 95\n매우 긴 이름의 중장기 성장 전략 및 인재 육성 로드맵 수립 | 18 | 88\n사소한 반복 회의록 취합 정리 | 75 | 20\n우선순위가 낮은 참고 자료 아카이빙 | 10 | 10",
  fishbone: "문제: 대규모 엔터프라이즈 고객의 분기별 구독 해지 및 이탈률 급증 현상\n- 제품 성능 및 안정성: 피크 시간대 응답 지연 발생, 모바일 환경 레이아웃 깨짐 현상\n- 가격 및 계약 구조: 경쟁 솔루션 대비 과도한 초기 도입 비용 부담",
  treemap: "매우 긴 이름의 글로벌 클라우드 컴퓨팅 및 분산 데이터베이스 인프라 비용 | 60\n인공지능 모델 학습 및 추론 GPU 클러스터 운영비 | 25\n소규모 기타 항목 | 2\n매우 작은 예비 항목 | 1",
  sankey: "단위: 백만원\n엔터프라이즈 연간 라이선스 계약 수익 -> 통합 전사 영업 매출 총계 | 500\n중소기업 월간 구독형 서비스 수익 -> 통합 전사 영업 매출 총계 | 300\n통합 전사 영업 매출 총계 -> 차세대 제품 연구개발 투자비 | 450\n통합 전사 영업 매출 총계 -> 글로벌 영업 및 마케팅 비용 | 350"
};

svgTypes.forEach((type) => {
  // Empty input fallback
  const emptyRes = Engine.render(type, "   \n  ", { fontSize: 13, colorTheme: "theme" });
  assertValidSvg(emptyRes.svg, `${type} empty fallback`);

  // Font sizes 10 & 22 + long Korean strings
  [10, 22].forEach((fsVal) => {
    const res = Engine.render(type, longInputs[type], { fontSize: fsVal, colorTheme: "emerald" });
    assertValidSvg(res.svg, `${type} long fs=${fsVal}`);
  });

  // All themes
  themes.forEach((themeKey) => {
    const res = Engine.render(type, Samples.getDefaultText(type), {
      fontSize: 13,
      colorTheme: themeKey,
      customColor: "#7c3aed",
      computedAccent: "#0f766e"
    });
    assertValidSvg(res.svg, `${type} theme=${themeKey}`);
  });
});
console.log("[PASS] All 8 diagrams passed empty fallback, long Korean wrapping, fontSize 10/22, and 9 theme checks.");

// 5. Verify fromBlocksToDiagramText helper
const sampleBlocks = [{ text: "계획 수립" }, { text: "프로토타입 제작" }, { text: "사용자 테스트" }, { text: "정식 출시" }];
const fcText = Samples.fromBlocksToDiagramText("flowchart", sampleBlocks, "진행 절차");
assert.ok(fcText.includes("[시작]") && fcText.includes("[끝]"), "fromBlocksToDiagramText flowchart failed");
const mmText = Samples.fromBlocksToDiagramText("mindmapSvg", sampleBlocks, "핵심 주제");
assert.ok(mmText.includes("핵심 주제") && mmText.includes("계획 수립"), "fromBlocksToDiagramText mindmapSvg failed");
console.log("[PASS] fromBlocksToDiagramText conversion checks passed.");

console.log("\nALL SVG DIAGRAM VERIFICATION CHECKS PASSED SUCCESSFULLY.");
