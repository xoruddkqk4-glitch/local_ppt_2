"use strict";
/*
 * 2027-01-02 전체 수정(fix-all) 검증 스크립트
 *  A. AI 슬라이드 → SVG 다이어그램/리포트 차트 변환 시 샘플 데이터 미노출 (P0-4)
 *  B. html-safety.js 비DOM 기능 (활성 콘텐츠 감지, 색상 검증, 신뢰 기억)
 *  C. 해석 실패 시 예시 데이터 경고 배너 (P1-L)
 *  D. 픽토그램 대량 목표값 렌더 상한 (P1-L)
 *  E. 히스토그램 소수 데이터 구간 분할 (P2)
 *  F. 축 범위 보정 (P2)
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const ChartSamples = require(path.join(root, "charts/svg-chart-samples.js"));
const DiagramSamples = require(path.join(root, "diagrams/svg-samples.js"));

// 엔진은 window 전역에 의존하므로 브라우저처럼 전역을 구성해 로드한다.
global.window = global.window || {};
window.PptSvgDiagramSamples = DiagramSamples;
window.PptReportChartSamples = ChartSamples;
const DiagramEngine = require(path.join(root, "diagrams/svg-engine.js"));
window.PptSvgDiagramEngine = DiagramEngine;
const ChartEngine = require(path.join(root, "charts/svg-chart-engine.js"));

// ---------------- A. AI 변환 ----------------
const appSrc = fs.readFileSync(path.join(root, "app.js"), "utf8");
function extract(startMarker, endMarker) {
  const s = appSrc.indexOf(startMarker);
  const e = appSrc.indexOf(endMarker, s);
  assert.ok(s >= 0 && e > s, `app.js에서 블록을 찾지 못함: ${startMarker}`);
  return appSrc.slice(s, e);
}
const constantsSrc = extract("const SVG_DIAGRAM_VARIANTS", "let activeChartTab");
const resolverSrc = extract("const AI_SVG_DIAGRAM_FALLBACK", "function createAiObjectPage(");
const sandbox = { window: { PptSvgDiagramSamples: DiagramSamples, PptReportChartSamples: ChartSamples } };
vm.runInNewContext(`${constantsSrc}\n${resolverSrc}\nthis.resolve = resolveAiSvgObjectText;`, sandbox);
const resolve = sandbox.resolve;

const lineData = [{ label: "1월", value: 12 }, { label: "2월", value: 18 }, { label: "3월", value: 25 }];
{
  const page = { variant: "line" };
  const r = resolve(page, "chart", [], lineData, "월별 방문자 추이");
  assert.ok(r && r.type === "report-chart", "line → report-chart 변환 실패");
  assert.ok(r.rawText.includes("1월 | 12") && r.rawText.includes("3월 | 25"), "line 원본 데이터 누락");
  assert.ok(!r.rawText.includes(ChartSamples.getDefaultText("line").split("\n")[0]), "line에 샘플 제목이 섞임");
}
{
  const page = { variant: "funnelChart" };
  const r = resolve(page, "chart", [], [{ label: "방문", value: 1000 }, { label: "문의", value: 300 }], "전환 퍼널");
  assert.ok(r && r.rawText.includes("방문 | 1000"), "funnelChart 변환 실패");
}
{
  const page = { variant: "semiGauge" };
  const r = resolve(page, "chart", [], lineData, "게이지");
  assert.strictEqual(r, null, "semiGauge는 변환 불가 → null");
  assert.strictEqual(page.variant, "column", "변환 불가 차트는 기본 막대(column)로 대체되어야 함");
}
{
  const page = { variant: "donut" };
  const r = resolve(page, "chart", [], [], "빈 데이터");
  assert.strictEqual(r, null, "데이터 없는 donut은 샘플 대신 레거시로 대체");
  assert.strictEqual(page.chartLegacyMode, true, "donut 레거시 모드 전환 실패");
}
{
  const page = { variant: "flowchart" };
  const r = resolve(page, "diagram", ["요청 접수", "검토", "승인", "배포"], [], "배포 절차");
  assert.ok(r && r.type === "svg-diagram" && r.rawText.includes("[시작] 요청 접수") && r.rawText.includes("[끝] 배포"), "flowchart 변환 실패");
}
{
  const page = { variant: "gantt" };
  const r = resolve(page, "diagram", ["기획", "개발", "테스트"], [], "일정");
  assert.strictEqual(r, null, "gantt는 변환기 없음 → null");
  assert.strictEqual(page.variant, "timeline", "gantt는 timeline으로 대체되어야 함");
}
{
  const page = { variant: "quadrant" };
  const r = resolve(page, "diagram", ["A", "B"], [], "매트릭스");
  assert.strictEqual(r, null, "항목 2개 quadrant는 변환 불가");
  assert.strictEqual(page.quadrantLegacyMode, true, "quadrant 레거시 모드 전환 실패");
}
console.log("[PASS] A. AI 슬라이드 SVG 변환: 원본 데이터 반영 / 변환 불가 시 샘플 대신 레거시 템플릿 대체");

// ---------------- B. html-safety (비DOM) ----------------
const store = new Map();
const safetySandbox = {
  window: {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    }
  }
};
safetySandbox.globalThis = safetySandbox;
vm.runInNewContext(fs.readFileSync(path.join(root, "html-safety.js"), "utf8"), safetySandbox);
const Safety = safetySandbox.window.LpptHtmlSafety;
assert.ok(Safety, "LpptHtmlSafety 전역 미노출");
const evilHtml = '<div>안녕<img src=x onerror="alert(1)"><script>fetch("/api/fs/save-direct")</script><a href="javascript:alert(2)">x</a></div>';
const frags = Safety.findActiveFragments(evilHtml);
assert.ok(frags.length >= 3, `활성 콘텐츠 감지 부족: ${frags.length}`);
assert.strictEqual(Safety.findActiveFragments("<b>굵게</b><span style=\"color:red\">빨강</span>").length, 0, "일반 서식을 활성 콘텐츠로 오탐");
const pages = [{ objects: [{ type: "html-card", htmlContent: evilHtml }, { type: "text", html: "<b>x</b>" }] }];
const info = Safety.collectActiveContent(pages);
assert.ok(info.count >= 3 && info.cardCount === 1 && info.signature, "collectActiveContent 결과 이상");
const info2 = Safety.collectActiveContent([{ objects: [{ type: "html-card", htmlContent: evilHtml.replace("alert(1)", "alert(9)") }] }]);
assert.notStrictEqual(info.signature, info2.signature, "스크립트가 바뀌면 서명도 바뀌어야 함");
// 비DOM 환경 정화는 태그를 모두 제거하고 이스케이프해야 한다
const plain = Safety.sanitizeRichHtml('<img src=x onerror="alert(1)">텍스트<b>굵게</b>');
assert.ok(!/[<>]/.test(plain) && plain.includes("텍스트"), "비DOM 정화 결과에 태그가 남음");
// 색상 검증
assert.strictEqual(Safety.safeColor("#1d4ed8", "#000"), "#1d4ed8");
assert.strictEqual(Safety.safeColor("rgba(0, 0, 0, .5)", "#000"), "rgba(0, 0, 0, .5)");
assert.strictEqual(Safety.safeColor("red", "#000"), "red");
assert.strictEqual(Safety.safeColor('red" onload="alert(1)', "#000"), "#000", "속성 주입 색상이 통과함");
assert.strictEqual(Safety.safeColor("url(javascript:alert(1))", "#000"), "#000");
// 신뢰 기억: 경로 + 서명이 모두 같아야 신뢰
const key = "C:\\Users\\user\\Desktop\\deck.txt";
assert.strictEqual(Safety.isTrusted(key, info.signature), false);
Safety.rememberTrust(key, info.signature);
assert.strictEqual(Safety.isTrusted(key, info.signature), true, "신뢰 기억 실패");
assert.strictEqual(Safety.isTrusted("c:/users/user/desktop/deck.txt", info.signature), true, "경로 표기 차이(대소문자/슬래시) 정규화 실패");
assert.strictEqual(Safety.isTrusted(key, info2.signature), false, "스크립트가 바뀐 파일을 신뢰함");
Safety.forgetTrust(key);
assert.strictEqual(Safety.isTrusted(key, info.signature), false, "신뢰 해제 실패");
console.log("[PASS] B. html-safety: 활성 콘텐츠 감지 / 서명 / 색상 검증 / 신뢰 파일 기억");

// ---------------- C. 해석 실패 경고 ----------------
{
  const bad = ChartEngine.render("donut", "제목: 잘못된 입력\n숫자가 없는 줄\n또 다른 줄", {});
  assert.ok(bad.warnings && bad.warnings.length === 1 && bad.svg.includes("예시 데이터"), "리포트 차트 해석 실패 경고 누락");
  const empty = ChartEngine.render("donut", "", {});
  assert.ok(!empty.warnings.length && !empty.svg.includes("예시 데이터를 표시 중"), "빈 입력(기본 예시)에 경고가 붙음");
  const good = ChartEngine.render("donut", "A | 30\nB | 70", {});
  assert.ok(!good.warnings.length, "정상 입력에 경고가 붙음");
  const dBad = DiagramEngine.render("treemap", "숫자 없는 항목\n또 다른 항목", {});
  assert.ok(dBad.warnings.length === 1 && dBad.svg.includes("예시 데이터"), "다이어그램 해석 실패 경고 누락");
  const dEmpty = DiagramEngine.render("treemap", "", {});
  assert.ok(!dEmpty.warnings.length, "빈 다이어그램 입력에 경고가 붙음");
}
console.log("[PASS] C. 해석 실패 시 예시 데이터 경고 배너 (빈 입력/정상 입력은 경고 없음)");

// ---------------- D. 픽토그램 상한 ----------------
{
  const t0 = Date.now();
  const res = ChartEngine.render("pictogramChart", "아이콘: 사람\n단위값: 1\n서울 | 5000000 | 10000000\n부산 | 3 | 6", {});
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 1000, `픽토그램 렌더가 너무 느림: ${elapsed}ms`);
  assert.ok(res.svg.length < 400000, `픽토그램 SVG가 비정상적으로 큼: ${res.svg.length}`);
  assert.ok(res.svg.includes("5000000 / 10000000"), "실제 수치 라벨 누락");
}
console.log("[PASS] D. 픽토그램 목표값 1,000만에도 즉시 렌더(한 줄 최대 30개 아이콘, 실제 수치 라벨 유지)");

// ---------------- E. 히스토그램 소수 구간 ----------------
{
  const parsed = ChartSamples.parsers.histogramChart("값: 0.1, 0.15, 0.2, 0.42, 0.55, 0.61, 0.8, 0.95, 0.33");
  const nonEmpty = parsed.bins.filter((b) => b.count > 0).length;
  assert.ok(nonEmpty >= 3, `소수 데이터가 한 구간에 몰림 (${nonEmpty}개 구간만 사용)`);
  assert.ok(parsed.bins.every((b) => !/\d{7,}/.test(b.label)), "구간 라벨에 부동소수 오차가 노출됨");
  const intParsed = ChartSamples.parsers.histogramChart("값: 3, 8, 12, 17, 22, 29, 31, 45, 52");
  assert.ok(intParsed.bins.every((b) => /^-?\d+~-?\d+$/.test(b.label)), "정수 데이터 구간 라벨이 바뀜");
}
console.log("[PASS] E. 히스토그램 소수 데이터 구간 분할 / 정수 데이터 기존 동작 유지");

// ---------------- F. 축 범위 ----------------
{
  const res = ChartEngine.render("waterfallChart", "기초 | -10 | 시작\n손실 | -5 | 감소\n기말 | -15 | 합계", {});
  assert.ok(res.svg.includes("<svg") && !/NaN|Infinity/.test(res.svg), "음수 폭포 차트 렌더 이상");
  const small = ChartEngine.render("line", "1월 | 0.12\n2월 | 0.18\n3월 | 0.25", {});
  assert.ok(!/NaN|Infinity/.test(small.svg), "소수 꺾은선 렌더 이상");
}
console.log("[PASS] F. 음수 전용 폭포 차트 / 1 미만 소수 꺾은선 렌더 정상 (NaN/Infinity 없음)");

console.log("\nALL FIX-ALL VERIFICATION CHECKS PASSED SUCCESSFULLY.");
