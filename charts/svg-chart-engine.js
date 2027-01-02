(function (root) {
  "use strict";

  const Samples =
    (typeof window !== "undefined" && window.PptReportChartSamples) ||
    (typeof require === "function" ? require("./svg-chart-samples.js") : null);

  const DiagEngine =
    (typeof window !== "undefined" && window.PptSvgDiagramEngine) ||
    (typeof require === "function" ? require("../diagrams/svg-engine.js") : null);

  const FONT_FAMILY = "Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', -apple-system, sans-serif";
  const W = 1200;
  const H = 675;
  const RED = "#dc2626";
  const RED_SOFT = "#fee2e2";
  const AMBER = "#d97706";
  const AMBER_SOFT = "#fef3c7";
  const GRAY = "#94a3b8";
  const GRAY_LIGHT = "#cbd5e1";
  const GRAY_BG = "#f1f5f9";
  const GREEN = "#059669";

  let rcCounter = 0;
  const nextUid = (p) => `rc-${p}-${++rcCounter}`;
  const clamp = (min, v, max) => Math.max(min, Math.min(max, v));
  const round = (n, d = 2) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    const f = 10 ** d;
    return Math.round(v * f) / f;
  };
  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const fmt = (n, unit = "") => {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0";
    const s = Math.abs(v - Math.round(v)) < 0.05
      ? Math.round(v).toLocaleString("ko-KR")
      : v.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
    return unit ? `${s}${unit}` : s;
  };
  const fmtSigned = (n, unit = "") => `${n > 0 ? "+" : ""}${fmt(n, unit)}`;

  let activeChartPalette = null;
  const resolvePalette = (theme, customHex, computedAccent, themeContext = null) => {
    const p = DiagEngine.resolveMonochromePalette(theme, customHex, computedAccent, themeContext);
    const baseSeries = (theme === "theme" && Array.isArray(themeContext?.palette) && themeContext.palette.length >= 3)
      ? themeContext.palette
      : [p.base, p.mid, p.dark];
    p.series = [
      baseSeries[0],
      baseSeries[1],
      baseSeries[2],
      p.light,
      p.deep,
      p.tint2
    ];
    p.red = p.isDark ? "#f87171" : RED;
    p.redSoft = p.isDark ? "rgba(248, 113, 113, 0.22)" : RED_SOFT;
    p.amber = p.isDark ? "#fbbf24" : AMBER;
    p.amberSoft = p.isDark ? "rgba(251, 191, 36, 0.20)" : AMBER_SOFT;
    p.green = p.isDark ? "#34d399" : GREEN;
    p.gray = p.isDark ? "#94a3b8" : GRAY;
    p.grayLight = p.isDark ? "rgba(248, 250, 252, 0.26)" : GRAY_LIGHT;
    p.grayBg = p.isDark ? "rgba(255, 255, 255, 0.08)" : GRAY_BG;
    return p;
  };
  const estW = (str, fs, fw = 500) => DiagEngine.estimateTextWidth(str, fs, fw);
  const wrap = (str, maxW, fs, maxLines = 2, fw = 500) => DiagEngine.wrapText(str, maxW, fs, maxLines, fw);
  const contrast = (hex) => {
    const c = String(hex || "#2563eb").replace("#", "");
    const r = parseInt(c.slice(0, 2), 16) / 255;
    const g = parseInt(c.slice(2, 4), 16) / 255;
    const b = parseInt(c.slice(4, 6), 16) / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.56 ? "#0f172a" : "#ffffff";
  };

  // 음수 값도 축 밖으로 잘리지 않도록 부호에 맞춰 여유를 둔다.
  function padAxisMin(v) {
    return v < 0 ? v * 1.15 : v * 0.85;
  }
  function padAxisMax(v) {
    return v > 0 ? v * 1.12 : v * 0.88;
  }

  function textEl(x, y, str, opts = {}) {
    const fs = round(opts.fs ?? 13);
    const fill = opts.fill || activeChartPalette?.ink || "#0f172a";
    const fw = opts.fw ?? 600;
    const anchor = opts.anchor || "middle";
    const dy = opts.dy ?? fs * 0.35;
    const fam = opts.fontFamily || activeChartPalette?.bodyFont || FONT_FAMILY;
    return `<text x="${round(x)}" y="${round(y + dy)}" font-family="${esc(fam)}" font-size="${fs}" font-weight="${fw}" fill="${esc(fill)}" text-anchor="${anchor}">${esc(str)}</text>`;
  }

  function multiText(x, y, lines, opts = {}) {
    const fs = round(opts.fs ?? 13);
    const lh = round(opts.lh ?? fs * 1.26);
    const fill = opts.fill || activeChartPalette?.ink || "#0f172a";
    const fw = opts.fw ?? 600;
    const anchor = opts.anchor || "middle";
    const fam = opts.fontFamily || activeChartPalette?.bodyFont || FONT_FAMILY;
    const totalH = lines.length * lh;
    const firstY = y - totalH / 2 + lh / 2 + fs * 0.34;
    const tspans = lines.map((l, i) => `<tspan x="${round(x)}" y="${round(firstY + i * lh)}">${esc(l)}</tspan>`).join("");
    return `<text font-family="${esc(fam)}" font-size="${fs}" font-weight="${fw}" fill="${esc(fill)}" text-anchor="${anchor}">${tspans}</text>`;
  }

  function renderHeader(parsed, palette, baseFs) {
    const title = String(parsed.title || "").trim();
    const subtitle = String(parsed.subtitle || "").trim();
    if (!title && !subtitle) return { svg: "", topY: 36 };
    let svg = "";
    let y = 32;
    if (title) {
      const tfs = clamp(18, baseFs + 9, 28);
      const tLines = wrap(title, W - 96, tfs, 1, 800).lines;
      svg += textEl(48, y + tfs * 0.4, tLines[0], { fs: tfs, fw: 800, fill: palette.ink || "#0f172a", anchor: "start", dy: tfs * 0.3, fontFamily: palette.titleFont });
      y += tfs + 10;
    }
    if (subtitle) {
      const sfs = clamp(12, baseFs + 1, 17);
      const sLines = wrap(subtitle, W - 96, sfs, 1, 500).lines;
      svg += textEl(48, y + sfs * 0.35, sLines[0], { fs: sfs, fw: 500, fill: palette.muted || "#475569", anchor: "start", dy: sfs * 0.3 });
      y += sfs + 12;
    }
    svg += `<line x1="48" y1="${round(y)}" x2="${W - 48}" y2="${round(y)}" stroke="${palette.grid}" stroke-width="1.5"/>`;
    return { svg, topY: y + 20 };
  }

  function wrapSvg(body, defs = "") {
    const pal = activeChartPalette;
    const fam = pal?.bodyFont || FONT_FAMILY;
    const bgRect = !pal || (pal.bg && pal.bg !== "none")
      ? `<rect x="0" y="0" width="${W}" height="${H}" fill="${esc(pal?.bg || "#ffffff")}"/>`
      : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" style="font-family:${esc(fam)};display:block;">` +
      (defs ? `<defs>${defs}</defs>` : "") +
      bgRect +
      body + `</svg>`;
  }

  function niceTicks(minVal, maxVal, targetCount = 5) {
    let min = Number.isFinite(minVal) ? minVal : 0;
    let max = Number.isFinite(maxVal) ? maxVal : 100;
    if (max <= min) max = min + 10;
    const rawStep = (max - min) / Math.max(2, targetCount);
    const mag = 10 ** Math.floor(Math.log10(rawStep));
    const norm = rawStep / mag;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    const step = niceNorm * mag;
    const nMin = Math.floor(min / step) * step;
    const nMax = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = nMin; v <= nMax + step * 0.001; v += step) ticks.push(round(v, 4));
    return { min: nMin, max: nMax, step, ticks };
  }

  function arcPath(cx, cy, r, startDeg, endDeg) {
    const toRad = (deg) => ((deg - 90) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(toRad(startDeg));
    const y1 = cy + r * Math.sin(toRad(startDeg));
    const x2 = cx + r * Math.cos(toRad(endDeg));
    const y2 = cy + r * Math.sin(toRad(endDeg));
    const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
    const sweep = endDeg >= startDeg ? 1 : 0;
    return `M ${round(x1)} ${round(y1)} A ${round(r)} ${round(r)} 0 ${large} ${sweep} ${round(x2)} ${round(y2)}`;
  }

  function semiArcPath(cx, cy, r, p0, p1) {
    // p in [0, 1] maps from left (-90 deg) to right (+90 deg)
    return arcPath(cx, cy, r, -90 + p0 * 180, -90 + p1 * 180);
  }

  // ===== 1. 목표 달성·진행 현황 (8) =====
  function renderSemiGauge(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const cx = W / 2;
    const cy = H - 108;
    const r = Math.min(275, (cy - hdr.topY - 58));
    const maxVal = Math.max(d.target, d.zones[2] || d.target, d.current, 1);
    const z1 = clamp(0, d.zones[0] / maxVal, 1);
    const z2 = clamp(z1, d.zones[1] / maxVal, 1);
    const curP = clamp(0, d.current / maxVal, 1);
    const pct = d.target > 0 ? (d.current / d.target) * 100 : 0;

    let body = hdr.svg;
    const sw = 48;
    // Zones: 미달, 보통, 달성
    body += `<path d="${semiArcPath(cx, cy, r, 0, z1)}" fill="none" stroke="${p.redSoft}" stroke-width="${sw}"/>`;
    body += `<path d="${semiArcPath(cx, cy, r, z1, z2)}" fill="none" stroke="${p.amberSoft}" stroke-width="${sw}"/>`;
    body += `<path d="${semiArcPath(cx, cy, r, z2, 1)}" fill="none" stroke="${p.tint2}" stroke-width="${sw}"/>`;

    // Active progress thin outer ring
    body += `<path d="${semiArcPath(cx, cy, r, 0, curP)}" fill="none" stroke="${curP < z1 ? p.red : curP < z2 ? p.amber : p.base}" stroke-width="12" stroke-linecap="round"/>`;

    // Ticks at zone boundaries & 0 / 100
    [0, z1, z2, 1].forEach((pt, idx) => {
      const ang = ((-90 + pt * 180) - 90) * Math.PI / 180;
      const ix = cx + (r - sw / 2 - 4) * Math.cos(ang);
      const iy = cy + (r - sw / 2 - 4) * Math.sin(ang);
      const ox = cx + (r + sw / 2 + 6) * Math.cos(ang);
      const oy = cy + (r + sw / 2 + 6) * Math.sin(ang);
      const lx = cx + (r + sw / 2 + 28) * Math.cos(ang);
      const ly = cy + (r + sw / 2 + 28) * Math.sin(ang);
      body += `<line x1="${round(ix)}" y1="${round(iy)}" x2="${round(ox)}" y2="${round(oy)}" stroke="${p.muted}" stroke-width="2"/>`;
      const val = idx === 0 ? 0 : idx === 3 ? maxVal : d.zones[idx - 1];
      body += textEl(lx, ly, fmt(val, d.unit), { fs: clamp(11, fs - 0.5, 14), fw: 700, fill: p.muted });
    });

    // Needle
    const nAng = ((-90 + curP * 180) - 90) * Math.PI / 180;
    const tipX = cx + (r - 12) * Math.cos(nAng);
    const tipY = cy + (r - 12) * Math.sin(nAng);
    const perp = nAng + Math.PI / 2;
    const base1X = cx + 10 * Math.cos(perp);
    const base1Y = cy + 10 * Math.sin(perp);
    const base2X = cx - 10 * Math.cos(perp);
    const base2Y = cy - 10 * Math.sin(perp);
    body += `<polygon points="${round(tipX)},${round(tipY)} ${round(base1X)},${round(base1Y)} ${round(base2X)},${round(base2Y)}" fill="${p.ink}"/>`;
    body += `<circle cx="${cx}" cy="${cy}" r="18" fill="${p.ink}"/>`;
    body += `<circle cx="${cx}" cy="${cy}" r="7" fill="${p.isDark ? p.slideBg : '#ffffff'}"/>`;

    // Value readout inside center & status badge
    const statusText = curP < z1 ? "미달 구간" : curP < z2 ? "보통 구간" : "달성 구간";
    const statusBg = curP < z1 ? p.red : curP < z2 ? p.amber : p.base;
    body += textEl(cx, cy - r * 0.42, fmt(d.current, d.unit), { fs: clamp(36, fs * 3.1, 52), fw: 900, fill: p.deep });
    body += textEl(cx, cy - r * 0.24, `목표 ${fmt(d.target, d.unit)} 대비 ${pct.toFixed(1)}%`, { fs: clamp(14, fs + 2, 19), fw: 700, fill: p.muted });
    const bw = estW(statusText, 13, 800) + 28;
    body += `<rect x="${round(cx - bw / 2)}" y="${round(cy + 34)}" width="${round(bw)}" height="30" rx="15" fill="${statusBg}"/>`;
    body += textEl(cx, cy + 49, statusText, { fs: 13, fw: 800, fill: "#ffffff" });

    // Legend
    const legY = H - 30;
    const leg = [["미달", p.redSoft, p.red], ["보통", p.amberSoft, p.amber], ["달성", p.tint2, p.base]];
    let lx = cx - 150;
    leg.forEach(([lbl, bg, stroke]) => {
      body += `<rect x="${lx}" y="${legY - 8}" width="16" height="14" rx="3" fill="${bg}" stroke="${stroke}" stroke-width="1.5"/>`;
      body += textEl(lx + 24, legY, lbl, { fs: 12.5, fw: 700, fill: p.ink, anchor: "start" });
      lx += 108;
    });
    return wrapSvg(body);
  }

  function renderBulletChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 190;
    const padR = 170;
    const plotX = padL;
    const plotW = W - padL - padR;
    const rows = d.items;
    const availH = H - hdr.topY - 72;
    const rowH = clamp(54, availH / Math.max(rows.length, 1), 98);
    const startY = hdr.topY + 26;

    const maxVal = Math.max(
      ...rows.flatMap((r) => [r.actual, r.target, r.prev ?? 0, ...(r.ranges || [])]),
      1
    );
    const scale = niceTicks(0, maxVal, 5);
    const xOf = (v) => plotX + clamp(0, v / (scale.max > 0 ? scale.max : 1), 1) * plotW;

    let body = hdr.svg;
    // Legend
    let lgX = plotX;
    const lgY = hdr.topY + 4;
    body += `<rect x="${lgX}" y="${lgY - 6}" width="18" height="12" rx="2" fill="${p.base}"/>${textEl(lgX + 24, lgY, "실적", { fs: 11.5, fw: 700, anchor: "start", fill: p.ink })}`;
    lgX += 78;
    body += `<line x1="${lgX}" y1="${lgY - 8}" x2="${lgX}" y2="${lgY + 8}" stroke="${p.ink}" stroke-width="3.5"/>${textEl(lgX + 10, lgY, "목표", { fs: 11.5, fw: 700, anchor: "start", fill: p.ink })}`;
    if (rows.some((r) => r.prev !== null)) {
      lgX += 72;
      body += `<polygon points="${lgX},${lgY - 7} ${lgX + 7},${lgY + 5} ${lgX - 7},${lgY + 5}" fill="${p.red}"/>${textEl(lgX + 14, lgY, "이전 실적", { fs: 11.5, fw: 700, anchor: "start", fill: p.ink })}`;
    }

    rows.forEach((r, idx) => {
      const cy = startY + idx * rowH + rowH / 2;
      const bandH = clamp(28, rowH * 0.52, 46);
      const rBounds = r.ranges || [scale.max * 0.6, scale.max * 0.85, scale.max];

      body += textEl(plotX - 18, cy, wrap(r.label, padL - 36, fs + 0.5, 1, 700).lines[0], { fs: fs + 0.5, fw: 700, anchor: "end", fill: p.ink });

      // 3 qualitative range bands
      const bx1 = xOf(rBounds[0]);
      const bx2 = xOf(rBounds[1]);
      const bx3 = xOf(Math.max(rBounds[2], r.target));
      body += `<rect x="${plotX}" y="${round(cy - bandH / 2)}" width="${round(bx3 - plotX)}" height="${round(bandH)}" rx="4" fill="${p.grid}"/>`;
      body += `<rect x="${plotX}" y="${round(cy - bandH / 2)}" width="${round(bx2 - plotX)}" height="${round(bandH)}" rx="4" fill="#cbd5e1"/>`;
      body += `<rect x="${plotX}" y="${round(cy - bandH / 2)}" width="${round(bx1 - plotX)}" height="${round(bandH)}" rx="4" fill="#94a3b8" fill-opacity="0.55"/>`;

      // Actual bar
      const barH = bandH * 0.52;
      const aw = Math.max(4, xOf(r.actual) - plotX);
      const achieved = r.actual >= r.target;
      body += `<rect x="${plotX}" y="${round(cy - barH / 2)}" width="${round(aw)}" height="${round(barH)}" rx="3" fill="${achieved ? p.base : p.dark}"/>`;

      // Target vertical line
      const tx = xOf(r.target);
      body += `<line x1="${round(tx)}" y1="${round(cy - bandH / 2 - 5)}" x2="${round(tx)}" y2="${round(cy + bandH / 2 + 5)}" stroke="${p.ink}" stroke-width="3.8"/>`;

      // Previous period triangle marker (ONLY if user provided prev)
      if (r.prev !== null && Number.isFinite(r.prev)) {
        const px = xOf(r.prev);
        body += `<polygon points="${round(px)},${round(cy + bandH / 2 - 1)} ${round(px + 8)},${round(cy + bandH / 2 + 12)} ${round(px - 8)},${round(cy + bandH / 2 + 12)}" fill="${p.red}"/>`;
      }

      // Right-side summary
      const diff = r.actual - r.target;
      body += textEl(plotX + plotW + 18, cy - 8, `${fmt(r.actual, d.unit)} / ${fmt(r.target, d.unit)}`, { fs: clamp(11.5, fs, 15), fw: 800, anchor: "start", fill: p.ink });
      body += textEl(plotX + plotW + 18, cy + 12, diff >= 0 ? `달성 (${fmtSigned(diff, d.unit)})` : `미달 (${fmtSigned(diff, d.unit)})`, { fs: clamp(10.5, fs - 1, 13), fw: 700, anchor: "start", fill: diff >= 0 ? p.base : p.red });
    });

    // Bottom axis ticks
    const axisY = startY + rows.length * rowH + 14;
    scale.ticks.forEach((t) => {
      const tx = xOf(t);
      body += `<line x1="${round(tx)}" y1="${startY}" x2="${round(tx)}" y2="${round(axisY - 6)}" stroke="${p.grid}" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.6"/>`;
      body += textEl(tx, axisY + 10, fmt(t, d.unit), { fs: 11, fw: 600, fill: p.muted });
    });
    return wrapSvg(body);
  }

  function renderConcentricRings(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const items = d.items;
    const cx = 365;
    const cy = hdr.topY + (H - hdr.topY - 24) / 2;
    const maxR = Math.min(240, (H - hdr.topY - 72) / 2);
    const ringCount = items.length;
    const stride = Math.min(34, (maxR - 58) / Math.max(ringCount, 1));
    const sw = clamp(14, stride * 0.68, 24);

    let body = hdr.svg;
    items.forEach((it, idx) => {
      const r = maxR - idx * stride;
      const shade = p.getShade(0.88 - idx * (0.55 / Math.max(ringCount - 1, 1)));
      const clampedP = clamp(0, it.pct / 100, 1);
      body += `<circle cx="${cx}" cy="${cy}" r="${round(r)}" fill="none" stroke="${p.grayBg}" stroke-width="${round(sw)}"/>`;
      if (clampedP > 0) {
        const endDeg = clampedP >= 0.999 ? 359.8 : clampedP * 360;
        body += `<path d="${arcPath(cx, cy, r, 0, endDeg)}" fill="none" stroke="${shade}" stroke-width="${round(sw)}" stroke-linecap="round"/>`;
      }
      // Over-100% overlap ring indicator
      if (it.pct > 100) {
        const overDeg = Math.min(359, (it.pct - 100) * 3.6);
        body += `<path d="${arcPath(cx, cy, r, 0, overDeg)}" fill="none" stroke="${p.green}" stroke-width="${round(sw * 0.45)}" stroke-linecap="round"/>`;
      }
    });

    // Center label
    const avgPct = items.reduce((s, it) => s + it.pct, 0) / Math.max(items.length, 1);
    body += textEl(cx, cy - 8, `${avgPct.toFixed(0)}%`, { fs: clamp(22, fs * 2, 34), fw: 900, fill: p.deep });
    body += textEl(cx, cy + 16, "평균 달성률", { fs: 12, fw: 600, fill: p.muted });

    // Right legend table
    const tx = 685;
    const tw = W - tx - 56;
    const rowH = clamp(46, (H - hdr.topY - 96) / Math.max(items.length, 1), 66);
    const ty0 = cy - (items.length * rowH) / 2;

    body += textEl(tx + 28, ty0 - 18, "항목", { fs: 12, fw: 700, fill: p.muted, anchor: "start" });
    body += textEl(tx + tw - 110, ty0 - 18, "실적 / 목표", { fs: 12, fw: 700, fill: p.muted, anchor: "end" });
    body += textEl(tx + tw, ty0 - 18, "달성률", { fs: 12, fw: 700, fill: p.muted, anchor: "end" });
    body += `<line x1="${tx}" y1="${round(ty0 - 4)}" x2="${tx + tw}" y2="${round(ty0 - 4)}" stroke="${p.grayLight}" stroke-width="1.5"/>`;

    items.forEach((it, idx) => {
      const shade = p.getShade(0.88 - idx * (0.55 / Math.max(ringCount - 1, 1)));
      const ry = ty0 + idx * rowH + rowH / 2;
      body += `<circle cx="${tx + 10}" cy="${round(ry)}" r="7" fill="${shade}"/>`;
      body += textEl(tx + 28, ry, it.label, { fs: fs + 0.5, fw: 700, fill: p.ink, anchor: "start" });
      body += textEl(tx + tw - 110, ry, `${fmt(it.actual, d.unit)} / ${fmt(it.target, d.unit)}`, { fs: fs - 0.5, fw: 600, fill: p.muted, anchor: "end" });
      body += textEl(tx + tw, ry, `${it.pct.toFixed(1)}%${it.pct > 100 ? " ★" : ""}`, { fs: fs + 0.5, fw: 800, fill: it.pct >= 100 ? p.green : p.deep, anchor: "end" });
      if (idx < items.length - 1) {
        body += `<line x1="${tx}" y1="${round(ty0 + (idx + 1) * rowH)}" x2="${tx + tw}" y2="${round(ty0 + (idx + 1) * rowH)}" stroke="${p.grayBg}" stroke-width="1.2"/>`;
      }
    });
    return wrapSvg(body);
  }

  function renderStepChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 78;
    const padR = 64;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 26;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const items = d.items;
    const maxVal = Math.max(...items.flatMap((it) => [it.actual, it.target ?? 0]), 1);
    const scale = niceTicks(0, maxVal, 5);
    const yOf = (v) => plotY + plotH - clamp(0, v / (scale.max > 0 ? scale.max : 1), 1) * plotH;
    const colW = plotW / Math.max(items.length, 1);

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    // Build stepped bars & target staircase
    let targetPath = "";
    items.forEach((it, idx) => {
      const x1 = plotX + idx * colW;
      const x2 = x1 + colW;
      const ay = yOf(it.actual);
      const isShort = it.target !== null && it.actual < it.target;
      body += `<rect x="${round(x1 + 3)}" y="${round(ay)}" width="${round(colW - 6)}" height="${round(plotY + plotH - ay)}" fill="${isShort ? p.light : p.base}" stroke="${p.slideBg || '#ffffff'}" stroke-width="1.5"/>`;

      if (it.target !== null) {
        const ty = yOf(it.target);
        if (it.actual < it.target) {
          // shortfall highlight zone
          body += `<rect x="${round(x1 + 3)}" y="${round(ty)}" width="${round(colW - 6)}" height="${round(ay - ty)}" fill="${p.red}" fill-opacity="0.18"/>`;
        }
        targetPath += idx === 0 ? `M ${round(x1)} ${round(ty)} L ${round(x2)} ${round(ty)}` : ` L ${round(x1)} ${round(ty)} L ${round(x2)} ${round(ty)}`;
        const gap = it.actual - it.target;
        body += textEl((x1 + x2) / 2, Math.min(ay, ty) - 14, fmtSigned(gap, d.unit), { fs: clamp(10.5, fs - 1, 12.5), fw: 800, fill: gap >= 0 ? p.deep : p.red });
      } else {
        body += textEl((x1 + x2) / 2, ay - 12, fmt(it.actual, d.unit), { fs: clamp(11, fs - 0.5, 13), fw: 700, fill: p.deep });
      }

      body += textEl((x1 + x2) / 2, plotY + plotH + 22, it.label, { fs: clamp(11, fs - 0.5, 14), fw: 700, fill: p.ink });
    });

    if (targetPath) {
      body += `<path d="${targetPath}" fill="none" stroke="${p.ink}" stroke-width="3.2" stroke-dasharray="8 4"/>`;
    }

    // Legend
    body += `<rect x="${plotX}" y="${hdr.topY}" width="16" height="12" rx="2" fill="${p.base}"/>${textEl(plotX + 22, hdr.topY + 6, "누적 실적", { fs: 12, fw: 700, anchor: "start", fill: p.ink })}`;
    if (targetPath) {
      body += `<line x1="${plotX + 105}" y1="${hdr.topY + 6}" x2="${plotX + 132}" y2="${hdr.topY + 6}" stroke="${p.ink}" stroke-width="3" stroke-dasharray="6 3"/>${textEl(plotX + 138, hdr.topY + 6, "목표 계단", { fs: 12, fw: 700, anchor: "start", fill: p.ink })}`;
    }
    return wrapSvg(body);
  }

  function renderMilestoneBar(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padX = 74;
    const barW = W - padX * 2;
    const barH = 44;
    const barY = hdr.topY + (H - hdr.topY - barH) / 2 + 6;
    const maxVal = Math.max(d.target, d.current, 1);
    const xOf = (v) => padX + clamp(0, v / maxVal, 1) * barW;
    const pct = d.target > 0 ? (d.current / d.target) * 100 : 0;

    let body = hdr.svg;
    // Track & filled bar
    body += `<rect x="${padX}" y="${round(barY)}" width="${barW}" height="${barH}" rx="${barH / 2}" fill="${p.grayBg}" stroke="${p.grayLight}" stroke-width="1.5"/>`;
    const fw = Math.max(barH, xOf(d.current) - padX);
    body += `<rect x="${padX}" y="${round(barY)}" width="${round(Math.min(barW, fw))}" height="${barH}" rx="${barH / 2}" fill="${p.base}"/>`;

    // Start & End labels
    body += textEl(padX, barY + barH + 28, `0${d.unit}`, { fs: 12, fw: 700, fill: p.muted, anchor: "start" });
    body += textEl(padX + barW, barY + barH + 28, `목표 ${fmt(d.target, d.unit)}`, { fs: 13, fw: 800, fill: p.ink, anchor: "end" });

    // Current position pill above bar
    const curX = clamp(padX + 48, xOf(d.current), padX + barW - 48);
    const curText = `현재 ${fmt(d.current, d.unit)} (${pct.toFixed(1)}%)`;
    const curW = estW(curText, 13, 800) + 26;
    body += `<line x1="${round(xOf(d.current))}" y1="${round(barY - 56)}" x2="${round(xOf(d.current))}" y2="${round(barY + barH + 6)}" stroke="${p.deep}" stroke-width="3"/>`;
    body += `<rect x="${round(curX - curW / 2)}" y="${round(barY - 88)}" width="${round(curW)}" height="32" rx="16" fill="${p.deep}"/>`;
    body += textEl(curX, barY - 72, curText, { fs: 13, fw: 800, fill: "#ffffff" });

    // Milestones with flags alternating above/below
    d.milestones.forEach((ms, idx) => {
      const mx = xOf(ms.value);
      const reached = d.current >= ms.value;
      const above = idx % 2 === 0;
      const pinColor = reached ? p.dark : p.gray;
      const flagY = above ? barY - 38 : barY + barH + 38;
      body += `<line x1="${round(mx)}" y1="${round(above ? flagY : barY + barH)}" x2="${round(mx)}" y2="${round(above ? barY : flagY)}" stroke="${pinColor}" stroke-width="2.4"/>`;
      body += `<circle cx="${round(mx)}" cy="${round(barY + barH / 2)}" r="9" fill="${p.isDark ? p.slideBg : '#ffffff'}" stroke="${pinColor}" stroke-width="3.2"/>`;
      body += `<polygon points="${round(mx)},${round(flagY - 12)} ${round(mx + 16)},${round(flagY - 6)} ${round(mx)},${round(flagY)}" fill="${pinColor}"/>`;

      const lbl = `${fmt(ms.value, d.unit)}${ms.date ? ` · ${ms.date}` : ""}`;
      body += textEl(mx, above ? flagY - 22 : flagY + 20, lbl, { fs: clamp(11.5, fs - 0.5, 14), fw: 700, fill: reached ? p.deep : "#64748b" });
    });

    // Bottom remaining summary bar
    const rem = Math.max(0, d.target - d.current);
    body += textEl(W / 2, H - 56, rem > 0 ? `목표까지 남은 금액: ${fmt(rem, d.unit)}` : `목표 ${fmt(d.target, d.unit)} 달성 완료!`, { fs: fs + 2, fw: 800, fill: rem > 0 ? p.dark : p.green });
    return wrapSvg(body);
  }

  function renderBatteryChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const items = d.items;
    const count = items.length;
    const padX = 56;
    const gap = clamp(18, 120 / count, 38);
    const availW = W - padX * 2;
    const colW = (availW - gap * Math.max(0, count - 1)) / Math.max(count, 1);
    const batW = clamp(66, colW * 0.62, 118);
    const batTop = hdr.topY + 48;
    const batH = clamp(180, H - batTop - 150, 265);

    let body = hdr.svg;
    items.forEach((it, idx) => {
      const cx = padX + idx * (colW + gap) + colW / 2;
      const bx = cx - batW / 2;
      const fillPct = clamp(0, it.pct / 100, 1);
      const fillColor = it.pct >= 100 ? p.green : it.pct >= 75 ? p.base : it.pct >= 50 ? p.amber : p.red;

      // Rank badge
      body += textEl(cx, batTop - 22, `#${idx + 1}`, { fs: 12, fw: 800, fill: idx === 0 ? p.deep : "#64748b" });
      // Battery cap
      const capW = batW * 0.4;
      body += `<rect x="${round(cx - capW / 2)}" y="${round(batTop - 11)}" width="${round(capW)}" height="12" rx="3" fill="#475569"/>`;
      // Battery shell
      body += `<rect x="${round(bx)}" y="${round(batTop)}" width="${round(batW)}" height="${round(batH)}" rx="12" fill="${p.surface}" stroke="${p.muted}" stroke-width="3.2"/>`;
      // Charge fill
      const innerPad = 6;
      const maxFillH = batH - innerPad * 2;
      const fh = Math.max(8, maxFillH * fillPct);
      const fy = batTop + batH - innerPad - fh;
      body += `<rect x="${round(bx + innerPad)}" y="${round(fy)}" width="${round(batW - innerPad * 2)}" height="${round(fh)}" rx="7" fill="${fillColor}"/>`;

      // Percentage centered
      const pText = `${Math.round(it.pct)}%`;
      body += textEl(cx, batTop + batH / 2, pText, { fs: clamp(16, fs + 4, 24), fw: 900, fill: fillPct > 0.52 ? "#ffffff" : "#0f172a" });

      // Owner name + memo below
      body += textEl(cx, batTop + batH + 26, wrap(it.label, colW, fs + 1, 1, 800).lines[0], { fs: clamp(12, fs + 1, 16), fw: 800, fill: p.ink });
      if (it.memo) {
        const mLines = wrap(it.memo, colW + 8, clamp(10.5, fs - 1, 13), 2, 500).lines;
        body += multiText(cx, batTop + batH + 58, mLines, { fs: clamp(10.5, fs - 1, 13), fw: 500, fill: p.muted });
      }
    });
    return wrapSvg(body);
  }

  function renderWaffleChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const gridSize = Math.min(410, H - hdr.topY - 78);
    const cellGap = 6;
    const cellS = (gridSize - cellGap * 9) / 10;
    const gx0 = 96;
    const gy0 = hdr.topY + (H - hdr.topY - gridSize) / 2;

    let body = hdr.svg;
    for (let idx = 0; idx < 100; idx += 1) {
      const row = 9 - Math.floor(idx / 10); // fill bottom to top
      const col = idx % 10;
      const x = gx0 + col * (cellS + cellGap);
      const y = gy0 + row * (cellS + cellGap);
      if (idx < d.filledCells) {
        body += `<rect x="${round(x)}" y="${round(y)}" width="${round(cellS)}" height="${round(cellS)}" rx="5" fill="${p.base}"/>`;
      } else if (idx < d.filledCells + d.scenarioCells) {
        body += `<rect x="${round(x)}" y="${round(y)}" width="${round(cellS)}" height="${round(cellS)}" rx="5" fill="${p.light}" stroke="${p.base}" stroke-width="1.4" stroke-dasharray="3 2"/>`;
      } else {
        body += `<rect x="${round(x)}" y="${round(y)}" width="${round(cellS)}" height="${round(cellS)}" rx="5" fill="${p.surface}" stroke="${p.grayLight}" stroke-width="1.4"/>`;
      }
    }

    // Right KPI summary card
    const sx = gx0 + gridSize + 72;
    const sw = W - sx - 64;
    const sy = gy0 + 18;
    const pct = d.target > 0 ? (d.actual / d.target) * 100 : 0;

    body += `<rect x="${round(sx)}" y="${round(sy)}" width="${round(sw)}" height="${round(gridSize - 36)}" rx="14" fill="${p.surface}" stroke="${p.grid}" stroke-width="1.5"/>`;
    body += textEl(sx + 32, sy + 52, `${pct.toFixed(1)}%`, { fs: 52, fw: 900, fill: p.deep, anchor: "start" });
    body += textEl(sx + 32, sy + 92, `목표 ${fmt(d.target, d.unit)} 중 ${fmt(d.actual, d.unit)} 달성`, { fs: fs + 1.5, fw: 700, fill: p.ink, anchor: "start" });

    let ly = sy + 148;
    const rowItems = [
      ["확정 달성", `${fmt(d.actual, d.unit)} (${d.filledCells}칸)`, p.base, "none"]
    ];
    if (d.scenarioCells > 0) {
      rowItems.push([d.scenarioLabel || "가정 시나리오", `+${fmt(d.scenario, d.unit)} (${d.scenarioCells}칸)`, p.light, p.base]);
    }
    rowItems.push(["부족분 (빈칸)", `${fmt(Math.max(0, d.target - d.actual - d.scenario), d.unit)} (${d.emptyCells}칸)`, "#f8fafc", p.grayLight]);

    rowItems.forEach(([lbl, val, fill, stroke]) => {
      body += `<rect x="${sx + 32}" y="${ly - 10}" width="20" height="20" rx="4" fill="${fill}" stroke="${stroke === "none" ? fill : stroke}" stroke-width="1.6"/>`;
      body += textEl(sx + 64, ly, lbl, { fs: fs + 0.5, fw: 700, fill: p.ink, anchor: "start" });
      body += textEl(sx + sw - 32, ly, val, { fs: fs + 0.5, fw: 800, fill: p.deep, anchor: "end" });
      ly += 50;
    });
    return wrapSvg(body);
  }

  function renderThermometerChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const cx = 360;
    const tubeTop = hdr.topY + 46;
    const bulbR = 56;
    const bulbCy = H - 100;
    const tubeW = 68;
    const tubeBottom = bulbCy - 28;
    const tubeH = Math.max(120, tubeBottom - tubeTop);
    const pct = d.target > 0 ? clamp(0, d.actual / d.target, 1) : 0;
    const fillH = tubeH * pct;
    const fillTop = tubeBottom - fillH;

    let body = hdr.svg;
    // Scale ticks on left of tube
    for (let i = 0; i <= 4; i += 1) {
      const f = i / 4;
      const ty = tubeBottom - f * tubeH;
      body += `<line x1="${cx - tubeW / 2 - 22}" y1="${round(ty)}" x2="${cx - tubeW / 2 - 4}" y2="${round(ty)}" stroke="${i === 4 ? "#0f172a" : "#94a3b8"}" stroke-width="${i === 4 ? 2.5 : 1.5}"/>`;
      body += textEl(cx - tubeW / 2 - 32, ty, fmt(d.target * f, d.unit), { fs: 12.5, fw: i === 4 ? 800 : 600, fill: i === 4 ? "#0f172a" : "#64748b", anchor: "end" });
    }

    // Outer casing
    body += `<rect x="${cx - tubeW / 2}" y="${tubeTop}" width="${tubeW}" height="${tubeH + 34}" rx="${tubeW / 2}" fill="${p.grayBg}" stroke="${p.muted}" stroke-width="3.5"/>`;
    body += `<circle cx="${cx}" cy="${bulbCy}" r="${bulbR}" fill="${p.base}" stroke="${p.muted}" stroke-width="3.5"/>`;
    // Fill inside tube
    body += `<rect x="${cx - tubeW / 2 + 8}" y="${round(fillTop)}" width="${tubeW - 16}" height="${round(fillH + 40)}" rx="18" fill="${p.base}"/>`;
    body += `<circle cx="${cx}" cy="${bulbCy}" r="${bulbR - 8}" fill="${p.base}"/>`;
    // Highlight goal line at top
    body += `<line x1="${cx - tubeW / 2 - 10}" y1="${tubeTop}" x2="${cx + tubeW / 2 + 18}" y2="${tubeTop}" stroke="${p.ink}" stroke-width="3"/>`;
    body += textEl(cx + tubeW / 2 + 28, tubeTop, `목표 ${fmt(d.target, d.unit)}`, { fs: fs + 1, fw: 800, fill: p.ink, anchor: "start" });
    // Actual pct inside bulb
    body += textEl(cx, bulbCy, `${(pct * 100).toFixed(0)}%`, { fs: 24, fw: 900, fill: "#ffffff" });

    // Right KPI panel
    const px = 560;
    const pw = W - px - 72;
    const py = hdr.topY + 60;
    const cards = [
      { k: "목표 금액", v: fmt(d.target, d.unit), c: "#0f172a", bg: p.grayBg },
      { k: d.label || "확정 실적", v: fmt(d.actual, d.unit), c: p.deep, bg: p.tint1 },
      { k: "남은 금액", v: fmt(d.remaining, d.unit), c: d.remaining > 0 ? p.red : p.green, bg: d.remaining > 0 ? p.redSoft : "#dcfce7" }
    ];
    cards.forEach((c, idx) => {
      const cy = py + idx * 124;
      body += `<rect x="${px}" y="${cy}" width="${pw}" height="104" rx="14" fill="${c.bg}" stroke="${p.grayLight}" stroke-width="1"/>`;
      body += textEl(px + 28, cy + 32, c.k, { fs: fs + 0.5, fw: 700, fill: p.muted, anchor: "start" });
      body += textEl(px + 28, cy + 68, c.v, { fs: 32, fw: 900, fill: c.c, anchor: "start" });
    });
    return wrapSvg(body);
  }

  // ===== 2. 시계열 추이·대상 비교 (8) =====
  function renderLineChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 78;
    const padR = 58;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 34;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const pts = d.points;
    const scale = niceTicks(Math.min(0, ...pts.map((pt) => pt.value)), Math.max(0, ...pts.map((pt) => pt.value)) * 1.12, 5);
    const xOf = (i) => plotX + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
    const yOf = (v) => plotY + plotH - clamp(0, (v - scale.min) / ((scale.max - scale.min) || 1), 1) * plotH;

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    const hi = clamp(0, d.highlightIndex, pts.length - 1);
    // Highlighted region background
    const hx = xOf(hi);
    body += `<rect x="${round(hx)}" y="${plotY}" width="${round(plotX + plotW - hx)}" height="${plotH}" fill="${p.tint1}" opacity="0.65"/>`;
    body += `<line x1="${round(hx)}" y1="${plotY}" x2="${round(hx)}" y2="${plotY + plotH}" stroke="${p.base}" stroke-width="2" stroke-dasharray="6 4"/>`;
    const bText = `추세 전환 · ${pts[hi].label}`;
    const bw = estW(bText, 11.5, 800) + 20;
    body += `<rect x="${round(clamp(plotX, hx - bw / 2, plotX + plotW - bw))}" y="${plotY - 26}" width="${round(bw)}" height="24" rx="12" fill="${p.base}"/>`;
    body += textEl(clamp(plotX + bw / 2, hx, plotX + plotW - bw / 2), plotY - 14, bText, { fs: 11.5, fw: 800, fill: "#ffffff" });

    // Pre-inflection segment (neutral gray) & post-inflection segment (bold theme accent)
    if (hi > 0) {
      const pre = pts.slice(0, hi + 1).map((pt, i) => `${round(xOf(i))},${round(yOf(pt.value))}`).join(" ");
      body += `<polyline points="${pre}" fill="none" stroke="${p.gray}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    const post = pts.slice(hi).map((pt, i) => `${round(xOf(hi + i))},${round(yOf(pt.value))}`).join(" ");
    body += `<polyline points="${post}" fill="none" stroke="${p.base}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>`;

    pts.forEach((pt, i) => {
      const px = xOf(i);
      const py = yOf(pt.value);
      const active = i >= hi;
      body += `<circle cx="${round(px)}" cy="${round(py)}" r="${active ? 7 : 5.5}" fill="${p.isDark ? p.slideBg : '#ffffff'}" stroke="${active ? p.base : p.gray}" stroke-width="3"/>`;
      body += textEl(px, py - 18, fmt(pt.value, d.unit), { fs: clamp(11, fs - 0.5, 13.5), fw: active ? 800 : 600, fill: active ? p.deep : "#475569" });
      body += textEl(px, plotY + plotH + 24, pt.label, { fs: clamp(11, fs - 0.5, 14), fw: active ? 700 : 600, fill: p.ink });
    });
    return wrapSvg(body);
  }

  function renderAreaChart(d, p, fs) {
    const uid = nextUid("area");
    const hdr = renderHeader(d, p, fs);
    const padL = 78;
    const padR = 64;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 34;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const pts = d.points;
    const allV = [...pts.map((pt) => pt.value), ...pts.map((pt) => pt.target).filter(Number.isFinite)];
    const scale = niceTicks(Math.min(0, ...allV), Math.max(0, ...allV) * 1.12, 5);
    const xOf = (i) => plotX + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
    const yOf = (v) => plotY + plotH - clamp(0, (v - scale.min) / ((scale.max - scale.min) || 1), 1) * plotH;

    const defs = `<linearGradient id="${uid}-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.base}" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="${p.base}" stop-opacity="0.04"/>
    </linearGradient>`;
    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    const linePts = pts.map((pt, i) => `${round(xOf(i))},${round(yOf(pt.value))}`).join(" ");
    const polyPts = `${round(xOf(0))},${round(plotY + plotH)} ${linePts} ${round(xOf(pts.length - 1))},${round(plotY + plotH)}`;
    body += `<polygon points="${polyPts}" fill="url(#${uid}-grad)"/>`;
    body += `<polyline points="${linePts}" fill="none" stroke="${p.base}" stroke-width="3.8" stroke-linejoin="round"/>`;

    // Target line
    const hasTarget = pts.some((pt) => Number.isFinite(pt.target));
    if (hasTarget) {
      const tPts = pts.map((pt, i) => Number.isFinite(pt.target) ? `${round(xOf(i))},${round(yOf(pt.target))}` : null).filter(Boolean).join(" ");
      body += `<polyline points="${tPts}" fill="none" stroke="${p.ink}" stroke-width="2.4" stroke-dasharray="7 5"/>`;
      const lastT = pts[pts.length - 1].target;
      if (Number.isFinite(lastT)) {
        body += textEl(plotX + plotW + 6, yOf(lastT), `목표 ${fmt(lastT, d.unit)}`, { fs: 11, fw: 800, fill: p.ink, anchor: "start" });
      }
      if (d.divergeIndex >= 0) {
        const di = d.divergeIndex;
        const dx = xOf(di);
        const gap = pts[di].value - pts[di].target;
        body += `<line x1="${round(dx)}" y1="${plotY}" x2="${round(dx)}" y2="${plotY + plotH}" stroke="${gap >= 0 ? p.dark : p.red}" stroke-width="2.2" stroke-dasharray="5 4"/>`;
        const chip = `${pts[di].label} 격차 ${fmtSigned(gap, d.unit)}`;
        const cw = estW(chip, 11.5, 800) + 20;
        body += `<rect x="${round(clamp(plotX, dx - cw / 2, plotX + plotW - cw))}" y="${plotY - 26}" width="${round(cw)}" height="24" rx="12" fill="${gap >= 0 ? p.dark : p.red}"/>`;
        body += textEl(clamp(plotX + cw / 2, dx, plotX + plotW - cw / 2), plotY - 14, chip, { fs: 11.5, fw: 800, fill: "#ffffff" });
      }
    }

    pts.forEach((pt, i) => {
      const px = xOf(i);
      const py = yOf(pt.value);
      body += `<circle cx="${round(px)}" cy="${round(py)}" r="5.5" fill="${p.base}" stroke="${p.slideBg || '#ffffff'}" stroke-width="2"/>`;
      body += textEl(px, py - 15, fmt(pt.value, d.unit), { fs: 11.5, fw: 700, fill: p.deep });
      body += textEl(px, plotY + plotH + 24, pt.label, { fs: 12, fw: 700, fill: p.ink });
    });
    return wrapSvg(body, defs);
  }

  function renderDivergingBar(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 72;
    const padR = 54;
    const padB = 56;
    const plotX = padL;
    const plotY = hdr.topY + 26;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const items = d.items;
    const maxAbs = Math.max(...items.map((it) => Math.abs(it.diff)), 10);
    const scale = niceTicks(-maxAbs * 1.15, maxAbs * 1.15, 6);
    const yOf = (v) => plotY + plotH - ((v - scale.min) / ((scale.max - scale.min) || 1)) * plotH;
    const zeroY = yOf(0);
    const colW = plotW / Math.max(items.length, 1);
    const barW = clamp(28, colW * 0.56, 76);

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${t === 0 ? "#0f172a" : p.grid}" stroke-width="${t === 0 ? 2.4 : 1}"/>`;
      body += textEl(plotX - 12, y, fmtSigned(t, d.unit), { fs: 11, fw: t === 0 ? 800 : 600, fill: t === 0 ? "#0f172a" : "#64748b", anchor: "end" });
    });

    items.forEach((it, idx) => {
      const cx = plotX + idx * colW + colW / 2;
      const by = yOf(Math.max(0, it.diff));
      const bh = Math.max(3, Math.abs(yOf(it.diff) - zeroY));
      const pos = it.diff >= 0;
      body += `<rect x="${round(cx - barW / 2)}" y="${round(by)}" width="${round(barW)}" height="${round(bh)}" rx="5" fill="${pos ? p.base : p.red}"/>`;
      const ly = pos ? by - 14 : by + bh + 16;
      body += textEl(cx, ly, fmtSigned(it.diff, d.unit), { fs: clamp(11, fs - 0.5, 13.5), fw: 800, fill: pos ? p.deep : p.red });
      body += textEl(cx, plotY + plotH + 22, wrap(it.label, colW - 6, fs, 1, 700).lines[0], { fs: clamp(11.5, fs, 14), fw: 700, fill: p.ink });
    });
    return wrapSvg(body);
  }

  function renderGroupedBar(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 74;
    const padR = 48;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 42;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const sCount = d.seriesNames.length;
    const maxV = Math.max(...d.items.flatMap((it) => it.values), 1);
    const scale = niceTicks(0, maxV * 1.12, 5);
    const yOf = (v) => plotY + plotH - clamp(0, v / (scale.max > 0 ? scale.max : 1), 1) * plotH;
    const colors = sCount === 2 ? [p.gray, p.base] : [p.gray, p.light, p.base];

    let body = hdr.svg;
    // Legend
    let lgX = plotX;
    d.seriesNames.forEach((sn, si) => {
      body += `<rect x="${lgX}" y="${hdr.topY + 4}" width="16" height="12" rx="3" fill="${colors[si % colors.length]}"/>`;
      body += textEl(lgX + 22, hdr.topY + 10, sn, { fs: 12.5, fw: 700, fill: p.ink, anchor: "start" });
      lgX += estW(sn, 12.5, 700) + 48;
    });

    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    const catW = plotW / Math.max(d.items.length, 1);
    const innerGap = 6;
    const barW = clamp(16, (catW * 0.68 - innerGap * (sCount - 1)) / sCount, 54);

    d.items.forEach((it, idx) => {
      const grpW = barW * sCount + innerGap * (sCount - 1);
      const gx = plotX + idx * catW + (catW - grpW) / 2;
      it.values.forEach((val, si) => {
        const x = gx + si * (barW + innerGap);
        const y = yOf(val);
        body += `<rect x="${round(x)}" y="${round(y)}" width="${round(barW)}" height="${round(plotY + plotH - y)}" rx="4" fill="${colors[si % colors.length]}"/>`;
        body += textEl(x + barW / 2, y - 12, fmt(val, ""), { fs: clamp(10.5, fs - 1.5, 13), fw: 700, fill: si === sCount - 1 ? p.deep : "#475569" });
      });
      body += textEl(plotX + idx * catW + catW / 2, plotY + plotH + 24, it.label, { fs: clamp(11.5, fs, 14), fw: 700, fill: p.ink });
    });
    return wrapSvg(body);
  }

  function renderSlopeChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const lx = 360;
    const rx = W - 360;
    const topY = hdr.topY + 52;
    const botY = H - 56;
    const allV = d.items.flatMap((it) => [it.prev, it.curr]);
    const minV = Math.min(...allV);
    const maxV = Math.max(...allV);
    const pad = Math.max(2, (maxV - minV) * 0.14);
    const yOf = (v) => botY - ((v - (minV - pad)) / Math.max(maxV - minV + pad * 2, 1)) * (botY - topY);

    let body = hdr.svg;
    body += `<line x1="${lx}" y1="${topY - 12}" x2="${lx}" y2="${botY + 12}" stroke="${p.grayLight}" stroke-width="2.5"/>`;
    body += `<line x1="${rx}" y1="${topY - 12}" x2="${rx}" y2="${botY + 12}" stroke="${p.grayLight}" stroke-width="2.5"/>`;
    body += textEl(lx, topY - 30, d.leftLabel, { fs: fs + 2, fw: 800, fill: p.ink });
    body += textEl(rx, topY - 30, d.rightLabel, { fs: fs + 2, fw: 800, fill: p.ink });

    // Simple vertical collision resolution for left & right labels
    const spreadLabels = (arr) => {
      arr.sort((a, b) => a.y - b.y);
      const minGap = 24;
      for (let i = 1; i < arr.length; i += 1) {
        if (arr[i].y - arr[i - 1].y < minGap) arr[i].y = arr[i - 1].y + minGap;
      }
      return arr;
    };
    const leftLabels = spreadLabels(d.items.map((it, i) => ({ i, y: yOf(it.prev), it })));
    const rightLabels = spreadLabels(d.items.map((it, i) => ({ i, y: yOf(it.curr), it })));

    d.items.forEach((it) => {
      const y1 = yOf(it.prev);
      const y2 = yOf(it.curr);
      const color = it.dropped ? p.red : p.gray;
      body += `<line x1="${lx}" y1="${round(y1)}" x2="${rx}" y2="${round(y2)}" stroke="${color}" stroke-width="${it.dropped ? 4.2 : 2.5}" stroke-linecap="round"/>`;
      body += `<circle cx="${lx}" cy="${round(y1)}" r="${it.dropped ? 6.5 : 5}" fill="${color}"/>`;
      body += `<circle cx="${rx}" cy="${round(y2)}" r="${it.dropped ? 6.5 : 5}" fill="${color}"/>`;
    });

    leftLabels.forEach(({ y, it }) => {
      body += textEl(lx - 18, clamp(topY, y, botY), `${it.label}  ${fmt(it.prev, d.unit)}`, { fs: clamp(11.5, fs, 14), fw: it.dropped ? 800 : 600, fill: it.dropped ? p.red : "#475569", anchor: "end" });
    });
    rightLabels.forEach(({ y, it }) => {
      body += textEl(rx + 18, clamp(topY, y, botY), `${fmt(it.curr, d.unit)} (${fmtSigned(it.diff, d.unit)})`, { fs: clamp(11.5, fs, 14), fw: it.dropped ? 800 : 600, fill: it.dropped ? p.red : "#475569", anchor: "start" });
    });
    return wrapSvg(body);
  }

  function renderDumbbellChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 165;
    const padR = 140;
    const plotX = padL;
    const plotW = W - padL - padR;
    const startY = hdr.topY + 42;
    const rowH = clamp(50, (H - startY - 56) / Math.max(d.items.length, 1), 86);
    const allV = d.items.flatMap((it) => [it.target, it.actual]);
    const scale = niceTicks(Math.min(...allV) * 0.9, Math.max(...allV) * 1.06, 5);
    const xOf = (v) => plotX + clamp(0, (v - scale.min) / ((scale.max - scale.min) || 1), 1) * plotW;

    let body = hdr.svg;
    // Legend
    body += `<circle cx="${plotX + 8}" cy="${hdr.topY + 10}" r="7" fill="${p.isDark ? p.slideBg : '#ffffff'}" stroke="${p.muted}" stroke-width="2.5"/>${textEl(plotX + 22, hdr.topY + 10, "목표", { fs: 12, fw: 700, anchor: "start", fill: p.ink })}`;
    body += `<circle cx="${plotX + 88}" cy="${hdr.topY + 10}" r="7" fill="${p.base}"/>${textEl(plotX + 102, hdr.topY + 10, "실적 (달성)", { fs: 12, fw: 700, anchor: "start", fill: p.ink })}`;
    body += `<circle cx="${plotX + 206}" cy="${hdr.topY + 10}" r="7" fill="${p.red}"/>${textEl(plotX + 220, hdr.topY + 10, "실적 (미달)", { fs: 12, fw: 700, anchor: "start", fill: p.ink })}`;

    scale.ticks.forEach((t) => {
      const tx = xOf(t);
      body += `<line x1="${round(tx)}" y1="${startY}" x2="${round(tx)}" y2="${round(startY + d.items.length * rowH)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(tx, startY + d.items.length * rowH + 20, fmt(t, d.unit), { fs: 11, fw: 600, fill: p.muted });
    });

    d.items.forEach((it, idx) => {
      const cy = startY + idx * rowH + rowH / 2;
      const xt = xOf(it.target);
      const xa = xOf(it.actual);
      const color = it.achieved ? p.base : p.red;

      body += textEl(plotX - 18, cy, it.label, { fs: fs + 0.5, fw: 700, fill: p.ink, anchor: "end" });
      body += `<line x1="${plotX}" y1="${round(cy)}" x2="${plotX + plotW}" y2="${round(cy)}" stroke="${p.grayBg}" stroke-width="2"/>`;
      body += `<line x1="${round(xt)}" y1="${round(cy)}" x2="${round(xa)}" y2="${round(cy)}" stroke="${color}" stroke-width="6" stroke-linecap="round"/>`;
      body += `<circle cx="${round(xt)}" cy="${round(cy)}" r="9" fill="${p.isDark ? p.slideBg : '#ffffff'}" stroke="${p.muted}" stroke-width="3"/>`;
      body += `<circle cx="${round(xa)}" cy="${round(cy)}" r="9.5" fill="${color}" stroke="${p.slideBg || '#ffffff'}" stroke-width="2"/>`;
      body += textEl(plotX + plotW + 18, cy, fmtSigned(it.diff, d.unit), { fs: fs + 1, fw: 800, fill: color, anchor: "start" });
    });
    return wrapSvg(body);
  }

  function renderScatterPlot(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 88;
    const padR = 54;
    const padB = 72;
    const plotX = padL;
    const plotY = hdr.topY + 26;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const xs = niceTicks(Math.min(...d.points.map((pt) => pt.x)) * 0.85, Math.max(...d.points.map((pt) => pt.x)) * 1.1, 5);
    const ys = niceTicks(padAxisMin(Math.min(...d.points.map((pt) => pt.y))), padAxisMax(Math.max(...d.points.map((pt) => pt.y))), 5);
    const xOf = (v) => plotX + clamp(0, (v - xs.min) / Math.max(xs.max - xs.min, 1), 1) * plotW;
    const yOf = (v) => plotY + plotH - clamp(0, (v - ys.min) / Math.max(ys.max - ys.min, 1), 1) * plotH;

    let body = hdr.svg;
    xs.ticks.forEach((t) => {
      const tx = xOf(t);
      body += `<line x1="${round(tx)}" y1="${plotY}" x2="${round(tx)}" y2="${plotY + plotH}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(tx, plotY + plotH + 20, fmt(t), { fs: 11, fw: 600, fill: p.muted });
    });
    ys.ticks.forEach((t) => {
      const ty = yOf(t);
      body += `<line x1="${plotX}" y1="${round(ty)}" x2="${plotX + plotW}" y2="${round(ty)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, ty, fmt(t), { fs: 11, fw: 600, fill: p.muted, anchor: "end" });
    });
    body += `<rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" fill="none" stroke="${p.grayLight}" stroke-width="1.5"/>`;

    // Linear trend line
    const tx1 = xs.min;
    const tx2 = xs.max;
    const ty1 = d.slope * tx1 + d.intercept;
    const ty2 = d.slope * tx2 + d.intercept;
    body += `<line x1="${round(xOf(tx1))}" y1="${round(yOf(ty1))}" x2="${round(xOf(tx2))}" y2="${round(yOf(ty2))}" stroke="${p.mid}" stroke-width="2" stroke-dasharray="6 5"/>`;

    // Axis titles
    body += textEl(plotX + plotW / 2, H - 22, d.xAxis, { fs: fs + 1, fw: 800, fill: p.ink });
    body += `<text x="28" y="${round(plotY + plotH / 2)}" font-family="${esc(p.bodyFont || FONT_FAMILY)}" font-size="${round(fs + 1)}" font-weight="800" fill="${p.ink}" text-anchor="middle" transform="rotate(-90 28 ${round(plotY + plotH / 2)})">${esc(d.yAxis)}</text>`;

    // Points & labels
    d.points.forEach((pt) => {
      const px = xOf(pt.x);
      const py = yOf(pt.y);
      if (pt.outlier) {
        body += `<circle cx="${round(px)}" cy="${round(py)}" r="16" fill="${p.red}" fill-opacity="0.16"/>`;
        body += `<circle cx="${round(px)}" cy="${round(py)}" r="9" fill="${p.red}" stroke="${p.slideBg || '#ffffff'}" stroke-width="2.5"/>`;
        const tag = `${pt.label} (이상치)`;
        const tw = estW(tag, 12, 800) + 16;
        const lx = clamp(plotX + 6, px + 14, plotX + plotW - tw - 6);
        body += `<rect x="${round(lx)}" y="${round(py - 12)}" width="${round(tw)}" height="24" rx="12" fill="${p.red}"/>`;
        body += textEl(lx + tw / 2, py, tag, { fs: 11.5, fw: 800, fill: "#ffffff" });
      } else {
        body += `<circle cx="${round(px)}" cy="${round(py)}" r="7.5" fill="${p.base}" stroke="${p.slideBg || '#ffffff'}" stroke-width="2"/>`;
        body += textEl(px, py - 15, pt.label, { fs: 11, fw: 700, fill: p.ink });
      }
    });
    return wrapSvg(body);
  }

  function renderFunnelChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const stages = d.stages;
    const cx = 460;
    const maxW = 520;
    const minW = 140;
    const topY = hdr.topY + 26;
    const availH = H - topY - 40;
    const sh = availH / Math.max(stages.length, 1);
    const maxVal = Math.max(stages[0]?.value || 1, 1);

    let body = hdr.svg;
    stages.forEach((st, idx) => {
      const nextVal = idx < stages.length - 1 ? stages[idx + 1].value : st.value * 0.78;
      const wTop = minW + (maxW - minW) * Math.sqrt(clamp(0, st.value / maxVal, 1));
      const wBot = minW + (maxW - minW) * Math.sqrt(clamp(0, nextVal / maxVal, 1));
      const y1 = topY + idx * sh + 3;
      const y2 = topY + (idx + 1) * sh - 3;
      const shade = p.getShade(0.86 - idx * (0.52 / Math.max(stages.length - 1, 1)));
      const fg = contrast(shade);
      const pts = `${round(cx - wTop / 2)},${round(y1)} ${round(cx + wTop / 2)},${round(y1)} ${round(cx + wBot / 2)},${round(y2)} ${round(cx - wBot / 2)},${round(y2)}`;
      body += `<polygon points="${pts}" fill="${shade}"/>`;
      body += textEl(cx, (y1 + y2) / 2 - 8, st.label, { fs: clamp(13, fs + 1, 17), fw: 800, fill: fg });
      body += textEl(cx, (y1 + y2) / 2 + 12, `${fmt(st.value, d.unit)} (${st.retentionPct.toFixed(1)}%)`, { fs: clamp(11.5, fs - 0.5, 14), fw: 600, fill: fg });

      // Right-side conversion / drop-off callout
      if (idx > 0) {
        const isMax = idx === d.maxDropIdx;
        const callX = cx + maxW / 2 + 34;
        const cy = (y1 + y2) / 2;
        const tag = isMax ? `최대 이탈 -${st.dropPct.toFixed(1)}%` : `전환 ${st.convPct.toFixed(1)}% (-${st.dropPct.toFixed(1)}%)`;
        const tw = estW(tag, 12, 800) + 22;
        body += `<line x1="${round(cx + wTop / 2 + 8)}" y1="${round(y1 + 6)}" x2="${callX - 8}" y2="${round(cy)}" stroke="${isMax ? p.red : p.grayLight}" stroke-width="${isMax ? 2.4 : 1.5}"/>`;
        body += `<rect x="${callX}" y="${round(cy - 16)}" width="${round(tw)}" height="32" rx="16" fill="${isMax ? p.red : p.grayBg}" stroke="${isMax ? p.red : p.grayLight}" stroke-width="1"/>`;
        body += textEl(callX + tw / 2, cy, tag, { fs: 12, fw: 800, fill: isMax ? "#ffffff" : "#334155" });
      }
    });
    return wrapSvg(body);
  }

  // ===== 3. 구성 비중·분포·원인 분석 (8) =====
  function renderDonutChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const cx = 335;
    const cy = hdr.topY + (H - hdr.topY - 24) / 2;
    const r = Math.min(185, (H - hdr.topY - 90) / 2);
    const sw = clamp(44, r * 0.34, 62);
    const items = d.items;

    let body = hdr.svg;
    let deg = 0;
    items.forEach((it, idx) => {
      const sweep = (it.pct / 100) * 360;
      const shade = p.getShade(0.9 - idx * (0.66 / Math.max(items.length - 1, 1)));
      body += `<path d="${arcPath(cx, cy, r, deg, deg + Math.min(359.7, sweep))}" fill="none" stroke="${shade}" stroke-width="${round(sw)}"/>`;
      deg += sweep;
    });
    body += textEl(cx, cy - 10, fmt(d.total, d.unit), { fs: clamp(24, fs * 2.1, 34), fw: 900, fill: p.deep });
    body += textEl(cx, cy + 18, "총 합계", { fs: 13, fw: 600, fill: p.muted });

    // Right breakdown table
    const tx = 610;
    const tw = W - tx - 60;
    const rowH = clamp(44, (H - hdr.topY - 120) / Math.max(items.length, 1), 62);
    const ty0 = cy - (items.length * rowH) / 2;
    body += textEl(tx + 28, ty0 - 18, "항목", { fs: 12.5, fw: 700, fill: p.muted, anchor: "start" });
    body += textEl(tx + tw - 95, ty0 - 18, "금액", { fs: 12.5, fw: 700, fill: p.muted, anchor: "end" });
    body += textEl(tx + tw, ty0 - 18, "비중", { fs: 12.5, fw: 700, fill: p.muted, anchor: "end" });
    body += `<line x1="${tx}" y1="${round(ty0 - 2)}" x2="${tx + tw}" y2="${round(ty0 - 2)}" stroke="${p.grayLight}" stroke-width="1.5"/>`;

    items.forEach((it, idx) => {
      const shade = p.getShade(0.9 - idx * (0.66 / Math.max(items.length - 1, 1)));
      const ry = ty0 + idx * rowH + rowH / 2;
      body += `<rect x="${tx + 2}" y="${round(ry - 8)}" width="16" height="16" rx="4" fill="${shade}"/>`;
      body += textEl(tx + 28, ry, it.label, { fs: fs + 0.5, fw: 700, fill: p.ink, anchor: "start" });
      body += textEl(tx + tw - 95, ry, fmt(it.value, d.unit), { fs: fs + 0.5, fw: 700, fill: p.ink, anchor: "end" });
      body += textEl(tx + tw, ry, `${it.pct.toFixed(1)}%`, { fs: fs + 0.5, fw: 800, fill: p.deep, anchor: "end" });
      if (idx < items.length - 1) {
        body += `<line x1="${tx}" y1="${round(ty0 + (idx + 1) * rowH)}" x2="${tx + tw}" y2="${round(ty0 + (idx + 1) * rowH)}" stroke="${p.grayBg}" stroke-width="1.2"/>`;
      }
    });
    return wrapSvg(body);
  }

  function renderStacked100Bar(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 70;
    const padR = 54;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 42;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const sCount = d.seriesNames.length;
    const colW = plotW / Math.max(d.bars.length, 1);
    const barW = clamp(44, colW * 0.52, 118);

    let body = hdr.svg;
    let lgX = plotX;
    d.seriesNames.forEach((sn, si) => {
      const shade = p.getShade(0.88 - si * (0.64 / Math.max(sCount - 1, 1)));
      body += `<rect x="${lgX}" y="${hdr.topY + 4}" width="16" height="12" rx="3" fill="${shade}"/>`;
      body += textEl(lgX + 22, hdr.topY + 10, sn, { fs: 12.5, fw: 700, fill: p.ink, anchor: "start" });
      lgX += estW(sn, 12.5, 700) + 46;
    });

    [0, 25, 50, 75, 100].forEach((pct) => {
      const y = plotY + plotH - (pct / 100) * plotH;
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, `${pct}%`, { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    d.bars.forEach((bar, idx) => {
      const cx = plotX + idx * colW + colW / 2;
      let curY = plotY + plotH;
      bar.pcts.forEach((pct, si) => {
        const sh = (pct / 100) * plotH;
        const y = curY - sh;
        const shade = p.getShade(0.88 - si * (0.64 / Math.max(sCount - 1, 1)));
        body += `<rect x="${round(cx - barW / 2)}" y="${round(y)}" width="${round(barW)}" height="${round(sh)}" fill="${shade}" stroke="${p.slideBg || '#ffffff'}" stroke-width="1.5"/>`;
        if (sh >= 22) {
          body += textEl(cx, y + sh / 2, `${pct.toFixed(0)}%`, { fs: clamp(11, fs - 0.5, 14), fw: 800, fill: contrast(shade) });
        }
        curY = y;
      });
      body += textEl(cx, plotY + plotH + 24, bar.label, { fs: fs + 0.5, fw: 700, fill: p.ink });
    });
    return wrapSvg(body);
  }

  function renderSmallMultiples(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const n = d.panels.length;
    const cols = n <= 2 ? 2 : n <= 4 ? 2 : n <= 6 ? 3 : 4;
    const rows = Math.ceil(n / cols);
    const padX = 52;
    const gapX = 28;
    const gapY = 24;
    const topY = hdr.topY + 12;
    const cardW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cardH = (H - topY - 34 - gapY * (rows - 1)) / rows;
    const scale = niceTicks(d.yMin, d.yMax, 3);

    let body = hdr.svg;
    d.panels.forEach((panel, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const cx = padX + c * (cardW + gapX);
      const cy = topY + r * (cardH + gapY);
      body += `<rect x="${round(cx)}" y="${round(cy)}" width="${round(cardW)}" height="${round(cardH)}" rx="10" fill="${p.surface}" stroke="${p.grid}" stroke-width="1.4"/>`;
      body += textEl(cx + 18, cy + 22, panel.label, { fs: clamp(12.5, fs + 0.5, 15.5), fw: 800, fill: p.ink, anchor: "start" });
      const lastV = panel.values[panel.values.length - 1];
      body += textEl(cx + cardW - 18, cy + 22, fmt(lastV, d.unit), { fs: clamp(12, fs, 15), fw: 800, fill: p.deep, anchor: "end" });

      const px = cx + 46;
      const py = cy + 44;
      const pw = cardW - 66;
      const ph = cardH - 76;
      scale.ticks.forEach((t) => {
        const ty = py + ph - ((t - scale.min) / ((scale.max - scale.min) || 1)) * ph;
        body += `<line x1="${round(px)}" y1="${round(ty)}" x2="${round(px + pw)}" y2="${round(ty)}" stroke="${p.grayLight}" stroke-width="0.8"/>`;
        body += textEl(px - 6, ty, fmt(t), { fs: 9.5, fw: 600, fill: p.muted, anchor: "end" });
      });

      const pts = panel.values.map((v, i) => {
        const vx = px + (panel.values.length === 1 ? pw / 2 : (i / (panel.values.length - 1)) * pw);
        const vy = py + ph - clamp(0, (v - scale.min) / ((scale.max - scale.min) || 1), 1) * ph;
        return [vx, vy, v];
      });
      const poly = pts.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");
      body += `<polygon points="${round(px)},${round(py + ph)} ${poly} ${round(px + pw)},${round(py + ph)}" fill="${p.base}" fill-opacity="0.16"/>`;
      body += `<polyline points="${poly}" fill="none" stroke="${p.base}" stroke-width="3" stroke-linejoin="round"/>`;
      pts.forEach(([x, y], i) => {
        body += `<circle cx="${round(x)}" cy="${round(y)}" r="3.8" fill="${p.dark}"/>`;
        if (d.periods[i]) {
          body += textEl(x, py + ph + 15, d.periods[i], { fs: 9.5, fw: 600, fill: p.muted });
        }
      });
    });
    return wrapSvg(body);
  }

  function renderButterflyChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const centerX = W / 2;
    const centerGap = 136;
    const maxBarW = W / 2 - centerGap / 2 - 96;
    const maxVal = Math.max(...d.items.flatMap((it) => [it.left, it.right]), 1);
    const startY = hdr.topY + 46;
    const rowH = clamp(48, (H - startY - 40) / Math.max(d.items.length, 1), 84);

    let body = hdr.svg;
    body += textEl(centerX - centerGap / 2 - 18, hdr.topY + 18, `◀ ${d.leftLabel}`, { fs: fs + 1.5, fw: 800, fill: p.muted, anchor: "end" });
    body += textEl(centerX + centerGap / 2 + 18, hdr.topY + 18, `${d.rightLabel} ▶`, { fs: fs + 1.5, fw: 800, fill: p.deep, anchor: "start" });

    d.items.forEach((it, idx) => {
      const cy = startY + idx * rowH + rowH / 2;
      const bh = clamp(24, rowH * 0.56, 40);
      const lw = Math.max(4, (it.left / maxVal) * maxBarW);
      const rw = Math.max(4, (it.right / maxVal) * maxBarW);
      body += `<rect x="${round(centerX - centerGap / 2 - lw)}" y="${round(cy - bh / 2)}" width="${round(lw)}" height="${round(bh)}" rx="4" fill="${p.gray}"/>`;
      body += `<rect x="${round(centerX + centerGap / 2)}" y="${round(cy - bh / 2)}" width="${round(rw)}" height="${round(bh)}" rx="4" fill="${p.base}"/>`;
      body += textEl(centerX - centerGap / 2 - lw - 10, cy, fmt(it.left, d.unit), { fs: clamp(11.5, fs, 14), fw: 700, fill: p.muted, anchor: "end" });
      body += textEl(centerX + centerGap / 2 + rw + 10, cy, `${fmt(it.right, d.unit)} (${fmtSigned(it.diff)})`, { fs: clamp(11.5, fs, 14), fw: 800, fill: it.diff >= 0 ? p.deep : p.red, anchor: "start" });
      body += textEl(centerX, cy, it.label, { fs: clamp(12, fs + 0.5, 15.5), fw: 800, fill: p.ink });
    });
    return wrapSvg(body);
  }

  function drawIcon(iconType, x, y, size, filled, color) {
    const strokeAttr = filled ? `fill="${color}" stroke="${color}" stroke-width="1"` : `fill="none" stroke="${activeChartPalette?.gray || GRAY}" stroke-width="2" stroke-dasharray="3 2"`;
    if (iconType === "building") {
      return `<rect x="${round(x)}" y="${round(y + 2)}" width="${round(size * 0.82)}" height="${round(size - 2)}" rx="3" ${strokeAttr}/>`;
    }
    if (iconType === "star") {
      const cx = x + size / 2;
      const cy = y + size / 2;
      const r1 = size * 0.48;
      const r2 = size * 0.21;
      const pts = [];
      for (let i = 0; i < 10; i += 1) {
        const a = (-90 + i * 36) * Math.PI / 180;
        const rr = i % 2 === 0 ? r1 : r2;
        pts.push(`${round(cx + rr * Math.cos(a))},${round(cy + rr * Math.sin(a))}`);
      }
      return `<polygon points="${pts.join(" ")}" ${strokeAttr}/>`;
    }
    if (iconType === "box") {
      return `<rect x="${round(x + 2)}" y="${round(y + 2)}" width="${round(size - 4)}" height="${round(size - 4)}" rx="5" ${strokeAttr}/>`;
    }
    // person
    const cx = x + size / 2;
    return `<circle cx="${round(cx)}" cy="${round(y + size * 0.27)}" r="${round(size * 0.2)}" ${strokeAttr}/>` +
      `<path d="M ${round(x + size * 0.16)} ${round(y + size * 0.94)} C ${round(x + size * 0.16)} ${round(y + size * 0.56)}, ${round(x + size * 0.84)} ${round(y + size * 0.56)}, ${round(x + size * 0.84)} ${round(y + size * 0.94)} Z" ${strokeAttr}/>`;
  }

  function renderPictogramChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 175;
    const padR = 140;
    const startY = hdr.topY + 34;
    const rowH = clamp(60, (H - startY - 40) / Math.max(d.items.length, 1), 98);
    // 아이콘 1개가 나타내는 값: 입력 단위값과, 한 줄 최대 30개를 넘지 않게 하는 자동 축척 중 큰 값
    const MAX_ICONS_PER_ROW = 30;
    const rawMaxTarget = Math.max(...d.items.map((it) => it.target), 1);
    const baseUnit = Number.isFinite(d.unitVal) && d.unitVal > 0 ? d.unitVal : 1;
    const iconUnit = Math.max(baseUnit, rawMaxTarget / MAX_ICONS_PER_ROW);
    const iconCount = (v) => Math.min(MAX_ICONS_PER_ROW, Math.ceil(v / iconUnit - 1e-9));
    const maxIcons = Math.max(...d.items.map((it) => iconCount(it.target)), 1);
    const availW = W - padL - padR;
    const slotW = Math.min(54, availW / maxIcons);
    const iconS = clamp(24, slotW * 0.78, 42);

    let body = hdr.svg;
    d.items.forEach((it, idx) => {
      const cy = startY + idx * rowH + rowH / 2;
      body += textEl(padL - 20, cy, it.label, { fs: fs + 1, fw: 800, fill: p.ink, anchor: "end" });
      const targetIcons = iconCount(it.target);
      const filledIcons = Math.min(targetIcons, Math.round(it.actual / iconUnit));
      for (let i = 0; i < targetIcons; i += 1) {
        const ix = padL + i * slotW;
        body += drawIcon(d.icon, ix, cy - iconS / 2, Math.min(iconS, slotW * 0.92), i < filledIcons, p.base);
      }
      const pct = it.target > 0 ? Math.round((it.actual / it.target) * 100) : 0;
      body += textEl(W - 56, cy, `${it.actual} / ${it.target} (${pct}%)`, { fs: fs + 0.5, fw: 800, fill: it.shortfall === 0 ? p.deep : "#475569", anchor: "end" });
    });
    return wrapSvg(body);
  }

  function renderParetoChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 74;
    const padR = 74;
    const padB = 72;
    const plotX = padL;
    const plotY = hdr.topY + 26;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const items = d.items;
    const maxV = Math.max(...items.map((it) => it.value), 1);
    const scale = niceTicks(0, maxV * 1.15, 5);
    const colW = plotW / Math.max(items.length, 1);
    const barW = clamp(28, colW * 0.58, 86);
    const yLeft = (v) => plotY + plotH - clamp(0, v / (scale.max > 0 ? scale.max : 1), 1) * plotH;
    const yRight = (pct) => plotY + plotH - clamp(0, pct / 100, 1) * plotH;

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yLeft(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11, fw: 600, fill: p.muted, anchor: "end" });
    });
    [0, 20, 40, 60, 80, 100].forEach((pct) => {
      const y = yRight(pct);
      body += textEl(plotX + plotW + 12, y, `${pct}%`, { fs: 11, fw: pct === 80 ? 800 : 600, fill: pct === 80 ? p.red : "#64748b", anchor: "start" });
    });

    // 80% threshold line
    const y80 = yRight(80);
    body += `<line x1="${plotX}" y1="${round(y80)}" x2="${plotX + plotW}" y2="${round(y80)}" stroke="${p.red}" stroke-width="2" stroke-dasharray="6 4"/>`;

    const linePts = [];
    items.forEach((it, idx) => {
      const cx = plotX + idx * colW + colW / 2;
      const by = yLeft(it.value);
      const isVital = it.cumPct <= 82 || idx === 0;
      body += `<rect x="${round(cx - barW / 2)}" y="${round(by)}" width="${round(barW)}" height="${round(plotY + plotH - by)}" rx="4" fill="${isVital ? p.base : p.grayLight}"/>`;
      body += textEl(cx, by - 12, fmt(it.value, ""), { fs: 11.5, fw: 700, fill: isVital ? p.deep : "#64748b" });
      body += multiText(cx, plotY + plotH + 24, wrap(it.label, colW - 4, 11.5, 2, 700).lines, { fs: 11.5, fw: 700, fill: p.ink });
      linePts.push([cx, yRight(it.cumPct), it.cumPct]);
    });

    body += `<polyline points="${linePts.map(([x, y]) => `${round(x)},${round(y)}`).join(" ")}" fill="none" stroke="${p.deep}" stroke-width="3.2" stroke-linejoin="round"/>`;
    linePts.forEach(([x, y, pct]) => {
      body += `<circle cx="${round(x)}" cy="${round(y)}" r="5.5" fill="${p.isDark ? p.slideBg : '#ffffff'}" stroke="${p.deep}" stroke-width="2.8"/>`;
      body += textEl(x, y - 15, `${pct.toFixed(0)}%`, { fs: 10.5, fw: 800, fill: p.deep });
    });
    return wrapSvg(body);
  }

  function renderHistogramChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 74;
    const padR = 54;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 28;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const bins = d.bins;
    const maxC = Math.max(...bins.map((b) => b.count), 1);
    const scale = niceTicks(0, maxC * 1.15, 5);
    const yOf = (v) => plotY + plotH - clamp(0, v / (scale.max > 0 ? scale.max : 1), 1) * plotH;
    const bw = plotW / Math.max(bins.length, 1);

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${p.grid}" stroke-width="1"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    // Zero gap contiguous bars!
    bins.forEach((b, idx) => {
      const x = plotX + idx * bw;
      const y = yOf(b.count);
      const isPeak = b.count === maxC;
      body += `<rect x="${round(x)}" y="${round(y)}" width="${round(bw)}" height="${round(plotY + plotH - y)}" fill="${isPeak ? p.dark : p.base}" stroke="${p.slideBg || '#ffffff'}" stroke-width="1.2"/>`;
      body += textEl(x + bw / 2, y - 13, fmt(b.count, ""), { fs: clamp(11.5, fs, 14), fw: isPeak ? 900 : 700, fill: isPeak ? p.deep : "#334155" });
      body += textEl(x + bw / 2, plotY + plotH + 22, b.label, { fs: clamp(11, fs - 0.5, 13.5), fw: 700, fill: p.ink });
    });
    body += `<line x1="${plotX}" y1="${plotY + plotH}" x2="${plotX + plotW}" y2="${plotY + plotH}" stroke="${p.ink}" stroke-width="2"/>`;
    return wrapSvg(body);
  }

  function renderWaterfallChart(d, p, fs) {
    const hdr = renderHeader(d, p, fs);
    const padL = 74;
    const padR = 54;
    const padB = 64;
    const plotX = padL;
    const plotY = hdr.topY + 30;
    const plotW = W - padL - padR;
    const plotH = H - plotY - padB;
    const steps = d.steps;
    const allY = steps.flatMap((s) => [s.from, s.to]);
    const scale = niceTicks(Math.min(0, ...allY), Math.max(0, ...allY) * 1.12, 5);
    const yOf = (v) => plotY + plotH - clamp(0, (v - scale.min) / ((scale.max - scale.min) || 1), 1) * plotH;
    const colW = plotW / Math.max(steps.length, 1);
    const barW = clamp(32, colW * 0.58, 92);

    let body = hdr.svg;
    scale.ticks.forEach((t) => {
      const y = yOf(t);
      body += `<line x1="${plotX}" y1="${round(y)}" x2="${plotX + plotW}" y2="${round(y)}" stroke="${t === 0 ? "#0f172a" : p.grid}" stroke-width="${t === 0 ? 1.8 : 1}"/>`;
      body += textEl(plotX - 12, y, fmt(t, d.unit), { fs: 11.5, fw: 600, fill: p.muted, anchor: "end" });
    });

    steps.forEach((s, idx) => {
      const cx = plotX + idx * colW + colW / 2;
      const top = Math.max(s.from, s.to);
      const bot = Math.min(s.from, s.to);
      const by = yOf(top);
      const bh = Math.max(3, yOf(bot) - by);
      const fill = s.kind === "start" || s.kind === "total" ? p.deep : s.kind === "up" ? p.base : p.red;

      body += `<rect x="${round(cx - barW / 2)}" y="${round(by)}" width="${round(barW)}" height="${round(bh)}" rx="4" fill="${fill}"/>`;
      const valText = s.kind === "start" || s.kind === "total" ? fmt(s.value, d.unit) : fmtSigned(s.value, d.unit);
      body += textEl(cx, by - 13, valText, { fs: clamp(11.5, fs - 0.5, 14), fw: 800, fill: s.kind === "down" ? p.red : p.deep });
      body += textEl(cx, plotY + plotH + 24, wrap(s.label, colW - 6, 12, 1, 700).lines[0], { fs: clamp(11.5, fs, 14), fw: 700, fill: p.ink });

      if (idx < steps.length - 1) {
        const nx = plotX + (idx + 1) * colW + colW / 2 - barW / 2;
        const connY = yOf(s.to);
        body += `<line x1="${round(cx + barW / 2)}" y1="${round(connY)}" x2="${round(nx)}" y2="${round(connY)}" stroke="${p.gray}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      }
    });
    return wrapSvg(body);
  }

  const RENDERERS = {
    semiGauge: renderSemiGauge,
    bulletChart: renderBulletChart,
    concentricRings: renderConcentricRings,
    stepChart: renderStepChart,
    milestoneBar: renderMilestoneBar,
    batteryChart: renderBatteryChart,
    waffleChart: renderWaffleChart,
    thermometerChart: renderThermometerChart,
    line: renderLineChart,
    area: renderAreaChart,
    divergingBar: renderDivergingBar,
    groupedBar: renderGroupedBar,
    slopeChart: renderSlopeChart,
    dumbbellChart: renderDumbbellChart,
    scatterPlot: renderScatterPlot,
    funnelChart: renderFunnelChart,
    donut: renderDonutChart,
    stacked100Bar: renderStacked100Bar,
    smallMultiples: renderSmallMultiples,
    butterflyChart: renderButterflyChart,
    pictogramChart: renderPictogramChart,
    paretoChart: renderParetoChart,
    histogramChart: renderHistogramChart,
    waterfallChart: renderWaterfallChart
  };

  function render(type, rawText, config = {}) {
    const parser = Samples?.parsers?.[type];
    const renderer = RENDERERS[type];
    if (!parser || !renderer) {
      return {
        svg: wrapSvg(textEl(W / 2, H / 2, `지원하지 않는 보고용 차트: ${type}`, { fs: 22, fill: "#475569" })),
        width: W,
        height: H
      };
    }
    const fontSize = clamp(10, Number(config.fontSize) || 13, 22);
    const palette = resolvePalette(config.colorTheme || "theme", config.customColor, config.computedAccent, config.themeContext || null);
    const parsed = parser(rawText);
    activeChartPalette = palette;
    let svg;
    try {
      svg = renderer(parsed, palette, fontSize);
    } finally {
      activeChartPalette = null;
    }
    const warnings = [];
    if (parsed && parsed.__fallback) {
      warnings.push("입력 형식을 해석하지 못해 예시 데이터를 표시합니다.");
      svg = injectFallbackWarning(svg);
    }
    return { svg, width: W, height: H, parsed, warnings };
  }

  // 해석 실패로 예시 데이터를 그릴 때, 실제 데이터로 오인하지 않도록 상단에 경고 띠를 넣는다.
  function injectFallbackWarning(svg) {
    const banner = `<g class="report-chart-fallback-warning"><rect x="${W / 2 - 330}" y="6" width="660" height="34" rx="17" fill="#fef3c7" stroke="#f59e0b"/>`
      + textEl(W / 2, 23, "⚠ 입력 형식을 해석하지 못해 예시 데이터를 표시 중입니다. 데이터 형식을 확인하세요.", { fs: 15, fw: 800, fill: "#92400e" })
      + "</g>";
    const idx = String(svg).lastIndexOf("</svg>");
    return idx >= 0 ? `${svg.slice(0, idx)}${banner}${svg.slice(idx)}` : svg;
  }

  const api = {
    render,
    exportSvgFile: (svg, name) => DiagEngine.exportSvgFile(svg, name),
    exportPngFile: (svg, name, scale = 2, bgColor = "#ffffff") => DiagEngine.exportPngFile(svg, name, scale, bgColor)
  };

  if (typeof window !== "undefined") {
    window.PptReportChartEngine = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
