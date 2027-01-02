"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");

// 1. Verify charts/options.js registry (27 charts: 3 basic + 8 progress + 8 trend + 8 breakdown)
const optCode = fs.readFileSync(path.join(root, "charts/options.js"), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(optCode, sandbox);
const chartOpts = sandbox.window.PptCharts;
const allKeys = Object.keys(chartOpts);
assert.strictEqual(allKeys.length, 27, `Expected 27 charts, got ${allKeys.length}`);

const groupCounts = { basic: 0, progress: 0, trend: 0, breakdown: 0 };
allKeys.forEach((k) => {
  const g = chartOpts[k].group;
  assert.ok(g in groupCounts, `Invalid group '${g}' on chart '${k}'`);
  groupCounts[g] += 1;
});
assert.deepStrictEqual(groupCounts, { basic: 3, progress: 8, trend: 8, breakdown: 8 });
console.log("[PASS] charts/options.js verified: 27 charts (basic:3, progress:8, trend:8, breakdown:8; +2 table layouts = 29).");

// 2. Load samples & engine
const Samples = require(path.join(root, "charts/svg-chart-samples.js"));
const Engine = require(path.join(root, "charts/svg-chart-engine.js"));

const reportKeys = allKeys.filter((k) => chartOpts[k].group !== "basic");
assert.strictEqual(reportKeys.length, 24, `Expected 24 report charts, got ${reportKeys.length}`);

function assertValidSvg(svg, label) {
  assert.ok(typeof svg === "string" && svg.startsWith("<svg "), `${label}: does not start with <svg`);
  assert.ok(svg.endsWith("</svg>"), `${label}: does not end with </svg>`);
  assert.ok(/viewBox="0 0 1200 675"/.test(svg), `${label}: invalid 16:9 viewBox`);
  assert.ok(!/\bNaN\b/.test(svg), `${label}: contains NaN`);
  assert.ok(!/\bundefined\b/.test(svg), `${label}: contains undefined`);
  assert.ok(!/\bInfinity\b/.test(svg), `${label}: contains Infinity`);
  assert.ok(!/<foreignObject/i.test(svg), `${label}: contains forbidden <foreignObject>`);
}

// 3. Test all 24 default samples + semantic assertions
reportKeys.forEach((type) => {
  const sample = Samples.getDefaultText(type);
  assert.ok(sample && sample.trim().length > 0, `Empty default sample for ${type}`);
  const res = Engine.render(type, sample, { fontSize: 13, colorTheme: "blue", computedAccent: "#2563eb" });
  assertValidSvg(res.svg, `${type} default`);

  if (type === "semiGauge") {
    assert.ok(res.svg.includes("<polygon"), "semiGauge must render needle polygon");
    assert.ok(res.svg.includes("84"), "semiGauge must show current value");
  } else if (type === "bulletChart") {
    assert.ok(res.svg.includes("<polygon"), "bulletChart sample has previous year -> must render triangle marker");
    assert.ok(res.svg.includes("목표"), "bulletChart must include 목표 legend");
  } else if (type === "concentricRings") {
    assert.ok(res.svg.includes("112.0%"), "concentricRings must render >100% achievement");
  } else if (type === "stepChart") {
    assert.ok(res.svg.includes("stroke-dasharray"), "stepChart must render target staircase line");
  } else if (type === "milestoneBar") {
    assert.ok(res.svg.includes("3월 12일") && res.svg.includes("8월 04일"), "milestoneBar must show milestone dates");
  } else if (type === "batteryChart") {
    assert.ok(res.svg.indexOf("영업 1팀") < res.svg.indexOf("해외 사업"), "batteryChart must sort descending");
  } else if (type === "waffleChart") {
    assert.strictEqual((res.svg.match(/<rect /g) || []).length >= 100, true, "waffleChart must render 100 cells");
  } else if (type === "thermometerChart") {
    assert.ok(res.svg.includes("32억원") && res.svg.includes("남은 금액"), "thermometerChart must display remaining 32억원");
  } else if (type === "line") {
    assert.ok(res.svg.includes("추세 전환"), "line must highlight inflection segment");
  } else if (type === "area") {
    assert.ok(res.svg.includes("격차") && res.svg.includes("stroke-dasharray"), "area must show divergence dashed line and gap");
  } else if (type === "divergingBar") {
    assert.ok(res.svg.includes("+24") && res.svg.includes("-26"), "divergingBar must compute exact positive/negative deviations");
  } else if (type === "groupedBar") {
    assert.ok(res.svg.includes("작년") && res.svg.includes("올해"), "groupedBar must show series legend");
  } else if (type === "slopeChart") {
    assert.ok(res.svg.includes("#dc2626"), "slopeChart must highlight declining items in red");
  } else if (type === "dumbbellChart") {
    assert.ok(res.svg.includes("+11") && res.svg.includes("-14"), "dumbbellChart must show right-side delta");
  } else if (type === "scatterPlot") {
    assert.ok(res.svg.includes("이상치"), "scatterPlot must highlight outlier point");
  } else if (type === "funnelChart") {
    assert.ok(res.svg.includes("최대 이탈"), "funnelChart must highlight largest drop-off stage");
  } else if (type === "donut") {
    assert.ok(res.svg.includes("240억원") && res.svg.includes("45.0%"), "donut must show center total and right breakdown table");
  } else if (type === "stacked100Bar") {
    assert.ok(res.svg.includes("100%") && res.svg.includes("62%"), "stacked100Bar must normalize bars to 100%");
  } else if (type === "smallMultiples") {
    assert.strictEqual((res.svg.match(/<polyline /g) || []).length, 4, "smallMultiples must render 4 mini panels");
  } else if (type === "butterflyChart") {
    assert.ok(res.svg.includes("작년") && res.svg.includes("올해"), "butterflyChart must show symmetric left/right headers");
  } else if (type === "pictogramChart") {
    assert.ok(res.svg.includes("stroke-dasharray"), "pictogramChart must render dashed outline icons for shortfall");
  } else if (type === "paretoChart") {
    assert.ok(res.svg.includes("80%") && res.svg.includes("<polyline"), "paretoChart must render cumulative % line and 80% threshold");
  } else if (type === "histogramChart") {
    assert.ok(res.svg.includes("20~30초"), "histogramChart must render contiguous bins");
  } else if (type === "waterfallChart") {
    assert.ok(res.svg.includes("128억원") && res.svg.includes("-20억원"), "waterfallChart must render bridge steps and total");
  }

  console.log(`[PASS] ${type} (${res.svg.length} bytes)`);
});

// 4. Strict Data Integrity (No Fabricated Values!)
const bulletNoPrev = Engine.render("bulletChart", "매출 | 80 | 100", { fontSize: 13 });
assert.ok(!bulletNoPrev.svg.includes("<polygon"), "bulletChart without previous value must NOT fabricate triangle marker");
assert.ok(!bulletNoPrev.svg.includes("이전 실적"), "bulletChart without previous value must NOT show 이전 실적 legend");

const waffleNoScenario = Engine.render("waffleChart", "실적: 55\n목표: 100\n단위: %", { fontSize: 13 });
assert.ok(!waffleNoScenario.svg.includes("가정 시나리오"), "waffleChart without 가정 must NOT fabricate scenario cells");

const thermoExact = Engine.render("thermometerChart", "실적: 40\n목표: 100\n단위: 억", { fontSize: 13 });
assert.ok(thermoExact.svg.includes("60억"), "thermometerChart must calculate exact remaining 60억 from 40/100");

// Histogram raw numeric auto-binning test
const histRaw = Engine.render("histogramChart", "값: 5, 8, 12, 14, 15, 19, 22, 23, 24, 28, 35, 42", { fontSize: 13 });
assertValidSvg(histRaw.svg, "histogramChart raw auto-bin");

console.log("[PASS] Zero-hallucination data integrity & auto-binning checks passed.");

// 5. Empty fallback, extreme font sizes (10, 22), themes
const themes = ["theme", "blue", "slate", "emerald", "indigo", "amber", "rose", "teal", "custom"];
reportKeys.forEach((type) => {
  assertValidSvg(Engine.render(type, "  \n ").svg, `${type} empty`);
  assertValidSvg(Engine.render(type, Samples.getDefaultText(type), { fontSize: 10, colorTheme: "slate" }).svg, `${type} fs=10`);
  assertValidSvg(Engine.render(type, Samples.getDefaultText(type), { fontSize: 22, colorTheme: "rose" }).svg, `${type} fs=22`);
  themes.forEach((t) => {
    assertValidSvg(Engine.render(type, Samples.getDefaultText(type), { fontSize: 13, colorTheme: t, customColor: "#0f766e", computedAccent: "#7c3aed" }).svg, `${type} theme=${t}`);
  });
});
console.log("[PASS] All 24 report charts passed empty fallback, fontSize 10/22, and 9 theme checks.");

// 6. Legacy chart -> report text conversion
const converted = Samples.fromLegacyChartToReportText("donut", [{ label: "A", value: 30 }, { label: "B", value: 70 }], "비중");
assert.ok(converted.includes("A | 30") && converted.includes("B | 70"), "fromLegacyChartToReportText failed");
console.log("[PASS] Legacy chart conversion check passed.");

console.log("\nALL 24 REPORT CHART VERIFICATION CHECKS PASSED SUCCESSFULLY.");
