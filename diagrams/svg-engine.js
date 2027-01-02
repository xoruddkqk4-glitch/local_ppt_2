(function (root) {
  "use strict";

  const Samples =
    (typeof window !== "undefined" && window.PptSvgDiagramSamples) ||
    (typeof require === "function" ? require("./svg-samples.js") : null);

  const FONT_FAMILY = "Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', -apple-system, sans-serif";
  const LOGICAL_W = 1200;
  const LOGICAL_H = 675;

  const THEME_PRESETS = {
    theme: { label: "슬라이드 테마", hex: "#2563eb" },
    blue: { label: "블루", hex: "#2563eb" },
    slate: { label: "슬레이트", hex: "#334155" },
    emerald: { label: "에메랄드", hex: "#059669" },
    indigo: { label: "인디고", hex: "#4f46e5" },
    amber: { label: "앰버", hex: "#d97706" },
    rose: { label: "로즈", hex: "#e11d48" },
    teal: { label: "틸", hex: "#0d9488" }
  };

  let uidCounter = 0;
  function nextUid(prefix) {
    uidCounter += 1;
    return `${prefix || "dg"}-${uidCounter}`;
  }

  function escapeXml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(min, val, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round(n, digits = 2) {
    const f = Math.pow(10, digits);
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.round(v * f) / f;
  }

  // ---------- Color Utilities (Single-Hue Monochrome Ramp) ----------
  function parseHexColor(input) {
    let s = String(input || "").trim();
    const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      const r = clamp(0, Number(rgbMatch[1]), 255);
      const g = clamp(0, Number(rgbMatch[2]), 255);
      const b = clamp(0, Number(rgbMatch[3]), 255);
      return rgbToHex(r, g, b);
    }
    if (!s.startsWith("#")) return "#2563eb";
    s = s.slice(1);
    if (s.length === 3) s = s.split("").map((c) => c + c).join("");
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return "#2563eb";
    return `#${s.toLowerCase()}`;
  }

  function rgbToHex(r, g, b) {
    const toH = (v) => clamp(0, Math.round(v), 255).toString(16).padStart(2, "0");
    return `#${toH(r)}${toH(g)}${toH(b)}`;
  }

  function hexToHsl(hex) {
    const clean = parseHexColor(hex).slice(1);
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToHex(h, s, l) {
    const hh = ((h % 360) + 360) % 360;
    const ss = clamp(0, s, 100) / 100;
    const ll = clamp(0, l, 100) / 100;
    const c = (1 - Math.abs(2 * ll - 1)) * ss;
    const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    const m = ll - c / 2;
    let r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; }
    else if (hh < 120) { r = x; g = c; }
    else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; }
    else if (hh < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  function getContrastText(hex) {
    const clean = parseHexColor(hex).slice(1);
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return lum > 0.45 ? "#0f172a" : "#ffffff";
  }

  function resolveMonochromePalette(themeKey, customHex, computedAccent, themeContext = null) {
    let baseHex = "#2563eb";
    if (themeKey === "custom") baseHex = parseHexColor(customHex);
    else if (themeKey === "theme") baseHex = parseHexColor(computedAccent || themeContext?.palette?.[0] || customHex || "#2563eb");
    else if (THEME_PRESETS[themeKey]) baseHex = THEME_PRESETS[themeKey].hex;
    else if (themeKey && themeKey.startsWith("#")) baseHex = parseHexColor(themeKey);

    const { h, s } = hexToHsl(baseHex);
    // 무채색(채도 < 8%) 테마는 채도를 강제 인상하지 않아 분홍/올리브 색상 오염을 방지한다.
    const isNeutral = s < 8;
    const sat = isNeutral ? clamp(0, s, 6) : clamp(14, s, 88);
    const hasCtx = Boolean(themeContext && typeof themeContext === "object");
    const isDark = Boolean(themeContext?.isDark);
    const bg = hasCtx ? "none" : "#ffffff";
    const slideBg = hasCtx ? parseHexColor(themeContext.slideBg || (isDark ? "#0f172a" : "#ffffff")) : "#ffffff";
    const ink = hasCtx ? parseHexColor(themeContext.inkHex || (isDark ? "#f8fafc" : "#0f172a")) : "#0f172a";
    const muted = hasCtx ? parseHexColor(themeContext.mutedHex || (isDark ? "#cbd5e1" : "#475569")) : "#475569";
    const bodyFont = themeContext?.bodyFont ? `${themeContext.bodyFont}, 'Malgun Gothic', sans-serif` : FONT_FAMILY;
    const titleFont = themeContext?.titleFont ? `${themeContext.titleFont}, 'Malgun Gothic', sans-serif` : bodyFont;
    const radiusScale = typeof themeContext?.radiusScale === "number" ? themeContext.radiusScale : 1;
    const enableShadow = typeof themeContext?.enableShadow === "boolean" ? themeContext.enableShadow : true;
    const isRedHue = !isNeutral && (h < 22 || h > 338);
    const todayColor = isRedHue ? (isDark ? "#fbbf24" : "#d97706") : (isDark ? "#f87171" : "#dc2626");

    if (isDark) {
      const darkBase = hslToHex(h, isNeutral ? sat : Math.min(sat, 76), isNeutral ? 72 : 58);
      return {
        baseHex,
        h,
        s: sat,
        isDark: true,
        isNeutral,
        slideBg,
        bg,
        surface: hslToHex(h, isNeutral ? sat : Math.min(sat, 24), 17),
        tint1: hslToHex(h, isNeutral ? sat : Math.min(sat, 28), 23),
        tint2: hslToHex(h, isNeutral ? sat : Math.min(sat, 34), 30),
        light: hslToHex(h, isNeutral ? sat : Math.min(sat, 50), 42),
        mid: hslToHex(h, isNeutral ? sat : Math.min(sat, 68), 54),
        base: darkBase,
        dark: hslToHex(h, isNeutral ? sat : Math.min(sat + 4, 80), 70),
        deep: hslToHex(h, isNeutral ? sat : Math.min(sat + 6, 84), 84),
        grid: hslToHex(h, isNeutral ? sat : Math.min(sat, 20), 32),
        chipBg: "rgba(15, 23, 42, 0.88)",
        ink,
        muted,
        bodyFont,
        titleFont,
        radiusScale,
        enableShadow,
        todayColor,
        palette: Array.isArray(themeContext?.palette) ? themeContext.palette.map((c) => parseHexColor(c)) : [darkBase, hslToHex(h, sat, 70), hslToHex(h, sat, 42)],
        getShade(t) {
          const clamped = clamp(0, t, 1);
          const l = 26 + clamped * 52;
          const st = isNeutral ? sat : clamp(18, sat * (0.55 + 0.45 * clamped), 84);
          return hslToHex(h, st, l);
        }
      };
    }

    return {
      baseHex,
      h,
      s: sat,
      isDark: false,
      isNeutral,
      slideBg,
      bg,
      surface: isNeutral ? hslToHex(h, sat, 95) : hslToHex(h, Math.min(sat, 32), 96),
      tint1: isNeutral ? hslToHex(h, sat, 90) : hslToHex(h, Math.min(sat, 44), 91),
      tint2: isNeutral ? hslToHex(h, sat, 82) : hslToHex(h, Math.min(sat, 52), 84),
      light: hslToHex(h, isNeutral ? sat : Math.min(sat, 58), 72),
      mid: hslToHex(h, isNeutral ? sat : Math.min(sat, 66), 56),
      base: hslToHex(h, sat, isNeutral ? 28 : 44),
      dark: hslToHex(h, isNeutral ? sat : Math.min(sat + 4, 86), isNeutral ? 20 : 32),
      deep: hslToHex(h, isNeutral ? sat : Math.min(sat + 6, 88), isNeutral ? 13 : 22),
      grid: hslToHex(h, isNeutral ? sat : Math.min(sat, 26), 84),
      chipBg: "rgba(255, 255, 255, 0.92)",
      ink,
      muted,
      bodyFont,
      titleFont,
      radiusScale,
      enableShadow,
      todayColor,
      palette: Array.isArray(themeContext?.palette) ? themeContext.palette.map((c) => parseHexColor(c)) : [baseHex, hslToHex(h, sat, 56), hslToHex(h, sat, 32)],
      /** Returns a single-hue shade where t=0 is very light and t=1 is very deep */
      getShade(t) {
        const clamped = clamp(0, t, 1);
        const l = 88 - clamped * 58; // 88% -> 30%
        const st = isNeutral ? sat : clamp(14, sat * (0.45 + 0.55 * clamped), 88);
        return hslToHex(h, st, l);
      }
    };
  }

  let activeRenderPalette = null;

  // ---------- Text Measurement, Wrapping & Auto-Fit ----------
  let measureCtx = null;
  function getMeasureCtx() {
    if (measureCtx) return measureCtx;
    if (typeof document !== "undefined" && typeof document.createElement === "function") {
      try {
        const c = document.createElement("canvas");
        measureCtx = c.getContext("2d");
      } catch {
        measureCtx = null;
      }
    }
    return measureCtx;
  }

  function estimateTextWidth(str, fontSize = 13, fontWeight = 500) {
    const s = String(str ?? "");
    if (!s) return 0;
    const fs = Math.max(6, Number(fontSize) || 13);
    const ctx = getMeasureCtx();
    if (ctx) {
      try {
        ctx.font = `${fontWeight >= 600 ? "700" : "500"} ${fs}px ${FONT_FAMILY}`;
        return ctx.measureText(s).width * 1.03; // slight safety buffer for SVG rendering
      } catch {
        // Fallback below
      }
    }
    let width = 0;
    const weightFactor = fontWeight >= 600 ? 1.04 : 1.0;
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      const code = s.charCodeAt(i);
      if (code >= 0xac00 && code <= 0xd7af) width += fs * 0.96; // Hangul
      else if (code >= 0x3000 && code <= 0x9fff) width += fs * 0.98; // CJK
      else if (ch === " ") width += fs * 0.3;
      else if ("ilI1.,:;|!'`".includes(ch)) width += fs * 0.34;
      else if ("mwMW%".includes(ch)) width += fs * 0.85;
      else if (code >= 65 && code <= 90) width += fs * 0.66;
      else width += fs * 0.56;
    }
    return width * weightFactor;
  }

  function truncateToWidth(text, maxWidth, fontSize, fontWeight = 500) {
    const s = String(text ?? "").trim();
    if (!s || estimateTextWidth(s, fontSize, fontWeight) <= maxWidth) return s;
    const ellipsis = "…";
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (estimateTextWidth(s.slice(0, mid) + ellipsis, fontSize, fontWeight) <= maxWidth) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo > 0 ? s.slice(0, lo).trimEnd() + ellipsis : ellipsis;
  }

  function wrapText(text, maxWidth, fontSize = 13, maxLines = 4, fontWeight = 500) {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!clean) return { lines: [""], maxLineWidth: 0, truncated: false };
    const safeMax = Math.max(fontSize * 1.4, maxWidth);
    if (estimateTextWidth(clean, fontSize, fontWeight) <= safeMax) {
      return { lines: [clean], maxLineWidth: estimateTextWidth(clean, fontSize, fontWeight), truncated: false };
    }

    // Prefer breaking on spaces when available, otherwise break by CJK characters
    const words = clean.split(" ");
    const lines = [];
    let current = "";
    let truncated = false;

    function pushWordOrChars(token) {
      if (!current) {
        if (estimateTextWidth(token, fontSize, fontWeight) <= safeMax) {
          current = token;
        } else {
          // Hard split long token
          let chunk = "";
          for (let i = 0; i < token.length; i += 1) {
            const next = chunk + token[i];
            if (chunk && estimateTextWidth(next, fontSize, fontWeight) > safeMax) {
              lines.push(chunk);
              chunk = token[i];
              if (lines.length >= maxLines) {
                truncated = true;
                return false;
              }
            } else {
              chunk = next;
            }
          }
          current = chunk;
        }
        return true;
      }
      const candidate = `${current} ${token}`;
      if (estimateTextWidth(candidate, fontSize, fontWeight) <= safeMax) {
        current = candidate;
        return true;
      }
      lines.push(current);
      if (lines.length >= maxLines) {
        current = "";
        truncated = true;
        return false;
      }
      current = "";
      return pushWordOrChars(token);
    }

    for (let i = 0; i < words.length; i += 1) {
      if (!pushWordOrChars(words[i])) break;
    }
    if (current && lines.length < maxLines) lines.push(current);
    else if (current && lines.length >= maxLines) truncated = true;

    if (truncated && lines.length > 0) {
      lines[lines.length - 1] = truncateToWidth(lines[lines.length - 1] + "…", safeMax, fontSize, fontWeight);
    }

    const maxLineWidth = lines.reduce((m, l) => Math.max(m, estimateTextWidth(l, fontSize, fontWeight)), 0);
    return { lines, maxLineWidth, truncated };
  }

  function fitTextInBox(text, boxW, boxH, baseFontSize, options = {}) {
    const minFontSize = options.minFontSize ?? 9;
    const padX = options.padX ?? 12;
    const padY = options.padY ?? 8;
    const fontWeight = options.fontWeight ?? 600;
    const lineHeightFactor = options.lineHeightFactor ?? 1.28;
    const availW = Math.max(18, boxW - padX * 2);
    const availH = Math.max(12, boxH - padY * 2);

    let fs = Math.max(minFontSize, Number(baseFontSize) || 13);
    let best = null;
    while (fs >= minFontSize) {
      const lh = fs * lineHeightFactor;
      const maxLines = Math.max(1, Math.floor(availH / lh));
      const res = wrapText(text, availW, fs, maxLines, fontWeight);
      best = { ...res, fontSize: fs, lineHeight: lh };
      if (!res.truncated && res.lines.length * lh <= availH + 0.5 && res.maxLineWidth <= availW + 1) {
        return best;
      }
      if (fs === minFontSize) break;
      fs = Math.max(minFontSize, fs - 0.8);
    }
    return best;
  }

  function renderMultilineText(x, y, lines, opts = {}) {
    const fontSize = round(opts.fontSize ?? 13);
    const lineHeight = round(opts.lineHeight ?? fontSize * 1.28);
    const fill = opts.fill || activeRenderPalette?.ink || "#0f172a";
    const fontWeight = opts.fw ?? opts.fontWeight ?? 600;
    const anchor = opts.anchor || "middle";
    const valign = opts.valign || "middle"; // top | middle | bottom
    const totalH = lines.length * lineHeight;
    let firstY = y;
    if (valign === "middle") {
      firstY = y - totalH / 2 + lineHeight / 2 + fontSize * 0.34;
    } else if (valign === "top") {
      firstY = y + fontSize * 0.88;
    } else if (valign === "bottom") {
      firstY = y - totalH + lineHeight - fontSize * 0.16;
    }
    const extra = opts.className ? ` class="${escapeXml(opts.className)}"` : "";
    const fontFam = opts.fontFamily || activeRenderPalette?.bodyFont || FONT_FAMILY;
    const tspans = lines
      .map((line, i) => `<tspan x="${round(x)}" y="${round(firstY + i * lineHeight)}">${escapeXml(line)}</tspan>`)
      .join("");
    return `<text font-family="${escapeXml(fontFam)}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${escapeXml(fill)}" text-anchor="${anchor}"${extra}>${tspans}</text>`;
  }

  function wrapSvg(body, width, height, defs = "") {
    const w = round(width);
    const h = round(height);
    const pal = activeRenderPalette;
    const fontFam = pal?.bodyFont || FONT_FAMILY;
    const bgRect = !pal || (pal.bg && pal.bg !== "none")
      ? `<rect x="0" y="0" width="${w}" height="${h}" fill="${escapeXml(pal?.bg || "#ffffff")}"/>`
      : "";
    const processedBody = pal && pal.enableShadow === false
      ? String(body).replace(/\s+filter="url\([^)]+\)"/g, "")
      : body;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" style="font-family:${escapeXml(fontFam)};display:block;">` +
      (defs ? `<defs>${defs}</defs>` : "") +
      bgRect +
      processedBody +
      `</svg>`;
  }

  function formatNumber(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0";
    if (Math.abs(v - Math.round(v)) < 0.01) return Math.round(v).toLocaleString("ko-KR");
    return v.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  }

  function formatShortDate(d) {
    if (!d || Number.isNaN(d.getTime())) return "";
    return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
  }

  // ---------- 1. FLOWCHART ----------
  function renderFlowchartSvg(parsed, palette, baseFs) {
    const uid = nextUid("fc");
    const { nodes, edges } = parsed;
    const defs = `
      <marker id="${uid}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="${palette.dark}"/>
      </marker>
      <filter id="${uid}-shadow" x="-10%" y="-10%" width="120%" height="125%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="${palette.deep}" flood-opacity="0.10"/>
      </filter>`;

    // Assign DAG layers via BFS / longest path from roots
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const inDeg = new Map(nodes.map((n) => [n.id, 0]));
    const adj = new Map(nodes.map((n) => [n.id, []]));
    edges.forEach((e) => {
      if (adj.has(e.from) && byId.has(e.to)) {
        adj.get(e.from).push(e.to);
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
      }
    });

    const rank = new Map(nodes.map((n) => [n.id, 0]));
    const q = nodes.filter((n) => inDeg.get(n.id) === 0).map((n) => n.id);
    if (q.length === 0 && nodes.length > 0) q.push(nodes[0].id);
    const seen = new Set();
    while (q.length) {
      const id = q.shift();
      seen.add(id);
      const r = rank.get(id) || 0;
      (adj.get(id) || []).forEach((vid) => {
        if ((rank.get(vid) || 0) < r + 1) rank.set(vid, r + 1);
        inDeg.set(vid, (inDeg.get(vid) || 1) - 1);
        if (inDeg.get(vid) <= 0 && !seen.has(vid)) q.push(vid);
      });
    }

    const columns = new Map();
    nodes.forEach((n) => {
      const r = rank.get(n.id) || 0;
      if (!columns.has(r)) columns.set(r, []);
      columns.get(r).push(n);
    });
    const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
    const colCount = Math.max(1, colKeys.length);
    const maxRows = Math.max(...colKeys.map((k) => columns.get(k).length), 1);

    const fs = clamp(10, baseFs, 20);
    const padX = 52;
    const padY = 58;
    const colGap = colCount <= 4 ? 76 : colCount <= 6 ? 54 : 40;
    const rowGap = 44;

    // Pre-size each node based on wrapped text width/height
    const nodeBox = new Map();
    nodes.forEach((n) => {
      const isDec = n.kind === "decision";
      const isTerm = n.kind === "start" || n.kind === "end";
      const targetTextW = clamp(76, estimateTextWidth(n.label, fs, 600), isDec ? 132 : 168);
      const wrapped = wrapText(n.label, targetTextW, fs, 3, 600);
      const textW = Math.max(58, wrapped.maxLineWidth);
      const textH = wrapped.lines.length * fs * 1.3;
      if (isDec) {
        const w = clamp(132, textW * 1.72 + 28, 224);
        const h = clamp(88, textH * 1.92 + 28, 152);
        nodeBox.set(n.id, { w, h, lines: wrapped.lines, fs });
      } else if (isTerm) {
        const w = clamp(118, textW + 38, 210);
        const h = clamp(50, textH + 26, 94);
        nodeBox.set(n.id, { w, h, lines: wrapped.lines, fs });
      } else {
        const w = clamp(120, textW + 30, 214);
        const h = clamp(54, textH + 26, 102);
        nodeBox.set(n.id, { w, h, lines: wrapped.lines, fs });
      }
    });

    // Column widths & total width
    const colWidths = colKeys.map((k) => Math.max(...columns.get(k).map((n) => nodeBox.get(n.id).w), 120));
    const totalContentW = colWidths.reduce((s, w) => s + w, 0) + colGap * Math.max(0, colCount - 1);
    const maxColH = Math.max(
      ...colKeys.map((k) => {
        const list = columns.get(k);
        return list.reduce((s, n) => s + nodeBox.get(n.id).h, 0) + rowGap * Math.max(0, list.length - 1);
      }),
      180
    );

    const canvasW = Math.max(LOGICAL_W, totalContentW + padX * 2);
    const canvasH = Math.max(LOGICAL_H, maxColH + padY * 2 + 52);

    const pos = new Map();
    let curX = (canvasW - totalContentW) / 2;
    colKeys.forEach((k, cIdx) => {
      const cw = colWidths[cIdx];
      const list = columns.get(k);
      const colH = list.reduce((s, n) => s + nodeBox.get(n.id).h, 0) + rowGap * Math.max(0, list.length - 1);
      let curY = (canvasH - colH) / 2 + 12;
      list.forEach((n) => {
        const box = nodeBox.get(n.id);
        pos.set(n.id, {
          cx: curX + cw / 2,
          cy: curY + box.h / 2,
          w: box.w,
          h: box.h,
          x: curX + (cw - box.w) / 2,
          y: curY,
          colIdx: cIdx,
          lines: box.lines,
          fs: box.fs
        });
        curY += box.h + rowGap;
      });
      curX += cw + colGap;
    });

    // Subtle legend in top-left
    let body = `<g transform="translate(36, 20)">
      <rect x="0" y="0" width="22" height="14" rx="7" fill="${palette.dark}"/>
      <text x="28" y="11" font-size="11.5" font-weight="600" fill="${palette.muted}">시작 / 끝</text>
      <rect x="92" y="0" width="20" height="14" rx="3" fill="${palette.tint1}" stroke="${palette.base}" stroke-width="1.8"/>
      <text x="118" y="11" font-size="11.5" font-weight="600" fill="${palette.muted}">일반 작업</text>
      <polygon points="188,7 198,0 208,7 198,14" fill="${palette.tint2}" stroke="${palette.dark}" stroke-width="1.8"/>
      <text x="215" y="11" font-size="11.5" font-weight="600" fill="${palette.muted}">판단 (예/아니오)</text>
    </g>`;

    // Draw edges first
    const labelRects = [];
    edges.forEach((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return;
      const forward = b.colIdx > a.colIdx;
      let d = "";
      let lx = 0;
      let ly = 0;
      if (forward) {
        const sx = a.cx + a.w / 2;
        const sy = a.cy;
        const tx = b.cx - b.w / 2;
        const ty = b.cy;
        const dx = Math.max(24, (tx - sx) * 0.52);
        if (Math.abs(ty - sy) < 4) {
          d = `M ${round(sx)} ${round(sy)} L ${round(tx)} ${round(ty)}`;
        } else {
          d = `M ${round(sx)} ${round(sy)} C ${round(sx + dx)} ${round(sy)}, ${round(tx - dx)} ${round(ty)}, ${round(tx)} ${round(ty)}`;
        }
        lx = sx + (tx - sx) * 0.48;
        ly = sy + (ty - sy) * 0.48;
      } else if (b.colIdx === a.colIdx) {
        const down = b.cy > a.cy;
        const sx = a.cx;
        const sy = down ? a.cy + a.h / 2 : a.cy - a.h / 2;
        const tx = b.cx;
        const ty = down ? b.cy - b.h / 2 : b.cy + b.h / 2;
        d = `M ${round(sx)} ${round(sy)} L ${round(tx)} ${round(ty)}`;
        lx = sx + 22;
        ly = (sy + ty) / 2;
      } else {
        // Back edge curves cleanly underneath
        const sx = a.cx;
        const sy = a.cy + a.h / 2;
        const tx = b.cx;
        const ty = b.cy + b.h / 2;
        const loopY = Math.max(sy, ty) + 46;
        d = `M ${round(sx)} ${round(sy)} C ${round(sx)} ${round(loopY)}, ${round(tx)} ${round(loopY)}, ${round(tx)} ${round(ty)}`;
        lx = (sx + tx) / 2;
        ly = loopY - 10;
      }

      const isYes = /^(예|yes|y|참|성공)$/i.test(e.label);
      const isNo = /^(아니오|아니요|no|n|거짓|실패)$/i.test(e.label);
      const strokeColor = isNo ? palette.mid : palette.dark;
      const dash = isNo ? ' stroke-dasharray="6 3"' : "";
      body += `<path d="${d}" fill="none" stroke="${strokeColor}" stroke-width="2.2"${dash} marker-end="url(#${uid}-arrow)"/>`;

      if (e.label) {
        const lfs = clamp(10, fs - 1.5, 14);
        const lw = estimateTextWidth(e.label, lfs, 700) + 16;
        const lh = lfs + 10;
        let rx = lx - lw / 2;
        let ry = ly - lh / 2;
        // Tiny collision push for overlapping edge labels
        for (let iter = 0; iter < 4; iter += 1) {
          const hit = labelRects.find((r) => !(rx + lw < r.x || rx > r.x + r.w || ry + lh < r.y || ry > r.y + r.h));
          if (!hit) break;
          ry = hit.y + hit.h + 4;
        }
        labelRects.push({ x: rx, y: ry, w: lw, h: lh });
        const badgeFill = isYes ? palette.base : isNo ? palette.surface : palette.tint1;
        const badgeStroke = isNo ? palette.dark : palette.base;
        const badgeText = isYes ? getContrastText(palette.base) : palette.deep;
        body += `<rect x="${round(rx)}" y="${round(ry)}" width="${round(lw)}" height="${round(lh)}" rx="${round(lh / 2)}" fill="${badgeFill}" stroke="${badgeStroke}" stroke-width="1.4"/>`;
        body += renderMultilineText(rx + lw / 2, ry + lh / 2, [e.label], { fontSize: lfs, fill: badgeText, fontWeight: 700 });
      }
    });

    // Draw nodes on top
    nodes.forEach((n) => {
      const p = pos.get(n.id);
      if (!p) return;
      if (n.kind === "start" || n.kind === "end") {
        const fill = n.kind === "start" ? palette.base : palette.deep;
        body += `<rect x="${round(p.x)}" y="${round(p.y)}" width="${round(p.w)}" height="${round(p.h)}" rx="${round(p.h / 2)}" fill="${fill}" filter="url(#${uid}-shadow)"/>`;
        body += renderMultilineText(p.cx, p.cy, p.lines, { fontSize: p.fs, fill: getContrastText(fill), fontWeight: 700 });
      } else if (n.kind === "decision") {
        const pts = `${round(p.cx)},${round(p.y)} ${round(p.x + p.w)},${round(p.cy)} ${round(p.cx)},${round(p.y + p.h)} ${round(p.x)},${round(p.cy)}`;
        body += `<polygon points="${pts}" fill="${palette.tint2}" stroke="${palette.dark}" stroke-width="2.4" stroke-linejoin="round" filter="url(#${uid}-shadow)"/>`;
        body += renderMultilineText(p.cx, p.cy, p.lines, { fontSize: p.fs, fill: palette.deep, fontWeight: 700 });
      } else {
        body += `<rect x="${round(p.x)}" y="${round(p.y)}" width="${round(p.w)}" height="${round(p.h)}" rx="8" fill="${palette.tint1}" stroke="${palette.base}" stroke-width="2.2" filter="url(#${uid}-shadow)"/>`;
        body += renderMultilineText(p.cx, p.cy, p.lines, { fontSize: p.fs, fill: palette.ink, fontWeight: 600 });
      }
    });

    void maxRows;
    return { svg: wrapSvg(body, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 2. MIND MAP (SVG) ----------
  function renderMindmapSvg(parsed, palette, baseFs) {
    const uid = nextUid("mm");
    const { center, branches } = parsed;
    const fs = clamp(10, baseFs, 20);
    const defs = `<filter id="${uid}-shadow" x="-12%" y="-12%" width="124%" height="128%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="${palette.deep}" flood-opacity="0.12"/>
    </filter>`;

    const rightCount = Math.ceil(branches.length / 2);
    const rightBranches = branches.slice(0, rightCount);
    const leftBranches = branches.slice(rightCount);

    const leafH = clamp(32, fs * 2.15 + 10, 48);
    const leafGap = 10;
    const branchGroupGap = 24;

    function measureSide(list) {
      let total = 0;
      const metrics = list.map((b) => {
        const subCount = Math.max(1, b.items.length);
        const h = Math.max(52, subCount * leafH + (subCount - 1) * leafGap);
        total += h;
        return { b, h };
      });
      total += Math.max(0, list.length - 1) * branchGroupGap;
      return { metrics, total };
    }

    const rSide = measureSide(rightBranches);
    const lSide = measureSide(leftBranches);

    // Compute horizontal widths dynamically
    const centerFit = fitTextInBox(center, 200, 96, fs + 4, { minFontSize: 12, padX: 20, padY: 14, fontWeight: 800 });
    const centerW = clamp(150, centerFit.maxLineWidth + 46, 226);
    const centerH = clamp(76, centerFit.lines.length * centerFit.lineHeight + 34, 128);

    const branchW = clamp(128, Math.max(...branches.map((b) => estimateTextWidth(b.label, fs + 1, 700)), 80) + 34, 186);
    const maxLeafTextW = Math.max(
      ...branches.flatMap((b) => b.items.map((it) => estimateTextWidth(it, Math.max(10, fs - 1), 500))),
      80
    );
    const leafW = clamp(120, maxLeafTextW + 26, 210);
    const gapCB = 62;
    const gapBL = 50;
    const padX = 42;
    const padY = 44;

    const neededW = padX * 2 + centerW + (gapCB + branchW + gapBL + leafW) * 2;
    const neededH = padY * 2 + Math.max(rSide.total, lSide.total, centerH + 80);
    const canvasW = Math.max(LOGICAL_W, neededW);
    const canvasH = Math.max(LOGICAL_H, neededH);
    const cx = canvasW / 2;
    const cy = canvasH / 2;

    let pathsSvg = "";
    let nodesSvg = "";

    function drawSide(sideData, dir) {
      let curY = cy - sideData.total / 2;
      sideData.metrics.forEach((m, idx) => {
        const b = m.b;
        const bCy = curY + m.h / 2;
        const shade = palette.getShade(0.55 + (idx % 3) * 0.14);
        const shadeText = getContrastText(shade);
        const bFit = fitTextInBox(b.label, branchW, 48, fs + 0.5, { minFontSize: 10, padX: 12, padY: 6, fontWeight: 700 });
        const bH = clamp(42, bFit.lines.length * bFit.lineHeight + 18, 66);
        const bX = dir > 0 ? cx + centerW / 2 + gapCB : cx - centerW / 2 - gapCB - branchW;
        const bEdgeIn = dir > 0 ? bX : bX + branchW;
        const bEdgeOut = dir > 0 ? bX + branchW : bX;
        const cEdgeOut = dir > 0 ? cx + centerW / 2 : cx - centerW / 2;

        // Center -> Branch cubic Bezier
        const ctrlX = (cEdgeOut + bEdgeIn) / 2;
        pathsSvg += `<path d="M ${round(cEdgeOut)} ${round(cy)} C ${round(ctrlX)} ${round(cy)}, ${round(ctrlX)} ${round(bCy)}, ${round(bEdgeIn)} ${round(bCy)}" fill="none" stroke="${shade}" stroke-width="3.2" stroke-linecap="round"/>`;

        nodesSvg += `<rect x="${round(bX)}" y="${round(bCy - bH / 2)}" width="${round(branchW)}" height="${round(bH)}" rx="10" fill="${shade}" filter="url(#${uid}-shadow)"/>`;
        nodesSvg += renderMultilineText(bX + branchW / 2, bCy, bFit.lines, { fontSize: bFit.fontSize, lineHeight: bFit.lineHeight, fill: shadeText, fontWeight: 700 });

        // Branch -> Leaves
        if (b.items.length > 0) {
          const stackH = b.items.length * leafH + (b.items.length - 1) * leafGap;
          let ly = bCy - stackH / 2;
          b.items.forEach((itemText) => {
            const lCy = ly + leafH / 2;
            const lX = dir > 0 ? bEdgeOut + gapBL : bEdgeOut - gapBL - leafW;
            const lEdgeIn = dir > 0 ? lX : lX + leafW;
            const lCtrl = (bEdgeOut + lEdgeIn) / 2;
            pathsSvg += `<path d="M ${round(bEdgeOut)} ${round(bCy)} C ${round(lCtrl)} ${round(bCy)}, ${round(lCtrl)} ${round(lCy)}, ${round(lEdgeIn)} ${round(lCy)}" fill="none" stroke="${palette.mid}" stroke-width="2" stroke-linecap="round"/>`;

            const lFit = fitTextInBox(itemText, leafW, leafH, Math.max(9.5, fs - 1), { minFontSize: 9, padX: 11, padY: 4, fontWeight: 500 });
            nodesSvg += `<rect x="${round(lX)}" y="${round(ly)}" width="${round(leafW)}" height="${round(leafH)}" rx="7" fill="${palette.surface}" stroke="${palette.light}" stroke-width="1.5"/>`;
            const accentX = dir > 0 ? lX : lX + leafW - 4;
            nodesSvg += `<rect x="${round(accentX)}" y="${round(ly + 3)}" width="4" height="${round(leafH - 6)}" rx="2" fill="${shade}"/>`;
            nodesSvg += renderMultilineText(lX + leafW / 2 + (dir > 0 ? 2 : -2), lCy, lFit.lines, { fontSize: lFit.fontSize, lineHeight: lFit.lineHeight, fill: palette.ink, fontWeight: 500 });
            ly += leafH + leafGap;
          });
        }

        curY += m.h + branchGroupGap;
      });
    }

    drawSide(rSide, 1);
    drawSide(lSide, -1);

    // Center hub on top
    nodesSvg += `<rect x="${round(cx - centerW / 2)}" y="${round(cy - centerH / 2)}" width="${round(centerW)}" height="${round(centerH)}" rx="18" fill="${palette.deep}" stroke="${palette.light}" stroke-width="3" filter="url(#${uid}-shadow)"/>`;
    nodesSvg += renderMultilineText(cx, cy, centerFit.lines, { fontSize: centerFit.fontSize, lineHeight: centerFit.lineHeight, fill: getContrastText(palette.deep), fontWeight: 800, fontFamily: palette.titleFont });

    return { svg: wrapSvg(pathsSvg + nodesSvg, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 3. SWIMLANE DIAGRAM ----------
  function renderSwimlaneSvg(parsed, palette, baseFs) {
    const uid = nextUid("sl");
    const { lanes, steps, edges } = parsed;
    const fs = clamp(10, baseFs, 18);
    const defs = `<marker id="${uid}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="${palette.dark}"/>
    </marker>`;

    const maxCol = Math.max(...steps.map((s) => s.col), 0);
    const colCount = Math.max(1, maxCol + 1);
    const laneCount = Math.max(1, lanes.length);

    const headerW = 148;
    const padX = 32;
    const padY = 48;
    const colGap = 44;
    const boxW = clamp(128, Math.max(...steps.map((s) => estimateTextWidth(s.label, fs, 600)), 80) + 28, 200);
    const stepBoxH = clamp(54, fs * 3.1 + 16, 76);

    // Determine max steps sharing the same (lane, col) cell
    const cellGroups = new Map();
    steps.forEach((s) => {
      const k = `${s.lane}::${s.col}`;
      if (!cellGroups.has(k)) cellGroups.set(k, []);
      cellGroups.get(k).push(s);
    });

    const laneHeights = lanes.map((lane) => {
      let maxStack = 1;
      for (let c = 0; c < colCount; c += 1) {
        const list = cellGroups.get(`${lane}::${c}`);
        if (list && list.length > maxStack) maxStack = list.length;
      }
      return Math.max(92, maxStack * (stepBoxH + 14) + 24);
    });

    const totalGridW = headerW + 28 + colCount * boxW + Math.max(0, colCount - 1) * colGap + 28;
    const totalGridH = laneHeights.reduce((s, h) => s + h, 0);
    const canvasW = Math.max(LOGICAL_W, totalGridW + padX * 2);
    const canvasH = Math.max(LOGICAL_H, totalGridH + padY * 2 + 24);

    const startX = (canvasW - totalGridW) / 2;
    const startY = (canvasH - totalGridH) / 2 + 12;

    // Stretch lane columns nicely to fill grid width if extra room
    const usableColsW = totalGridW - headerW - 56;
    const stepColStride = colCount > 1 ? (usableColsW - boxW) / (colCount - 1) : 0;

    let body = "";
    const laneTopY = new Map();
    let curY = startY;

    // Top column header bar
    body += `<text x="${round(startX + headerW / 2)}" y="${round(startY - 12)}" font-size="12" font-weight="700" fill="${palette.muted}" text-anchor="middle">담당자 / 부서</text>`;
    for (let c = 0; c < colCount; c += 1) {
      const cx = startX + headerW + 28 + c * stepColStride + boxW / 2;
      body += `<text x="${round(cx)}" y="${round(startY - 12)}" font-size="12" font-weight="700" fill="${palette.muted}" text-anchor="middle">STEP ${c + 1}</text>`;
    }

    // Outer frame
    body += `<rect x="${round(startX)}" y="${round(startY)}" width="${round(totalGridW)}" height="${round(totalGridH)}" rx="10" fill="${palette.surface}" stroke="${palette.grid}" stroke-width="2"/>`;

    // Lanes
    lanes.forEach((lane, idx) => {
      const lh = laneHeights[idx];
      laneTopY.set(lane, { y: curY, h: lh });
      const rowFill = idx % 2 === 0 ? palette.surface : palette.tint1;
      body += `<rect x="${round(startX + headerW)}" y="${round(curY)}" width="${round(totalGridW - headerW)}" height="${round(lh)}" fill="${rowFill}"/>`;
      const headerFill = idx % 2 === 0 ? palette.dark : palette.base;
      body += `<rect x="${round(startX)}" y="${round(curY)}" width="${round(headerW)}" height="${round(lh)}" fill="${headerFill}"/>`;
      const laneFit = fitTextInBox(lane, headerW, lh, fs + 0.5, { minFontSize: 10, padX: 10, padY: 8, fontWeight: 700 });
      body += renderMultilineText(startX + headerW / 2, curY + lh / 2, laneFit.lines, { fontSize: laneFit.fontSize, lineHeight: laneFit.lineHeight, fill: getContrastText(headerFill), fontWeight: 700 });
      if (idx > 0) {
        body += `<line x1="${round(startX)}" y1="${round(curY)}" x2="${round(startX + totalGridW)}" y2="${round(curY)}" stroke="${palette.grid}" stroke-width="1.6"/>`;
      }
      curY += lh;
    });

    // Position step nodes
    const stepPos = new Map();
    cellGroups.forEach((list, key) => {
      const lane = key.split("::")[0];
      const info = laneTopY.get(lane);
      const col = list[0].col;
      const sx = startX + headerW + 28 + (colCount === 1 ? (usableColsW - boxW) / 2 : col * stepColStride);
      const stackH = list.length * stepBoxH + (list.length - 1) * 14;
      let sy = info.y + (info.h - stackH) / 2;
      list.forEach((step) => {
        stepPos.set(step.id, { x: sx, y: sy, w: boxW, h: stepBoxH, cx: sx + boxW / 2, cy: sy + stepBoxH / 2, col: step.col, lane: step.lane });
        sy += stepBoxH + 14;
      });
    });

    // Edges
    let edgeSvg = "";
    edges.forEach((e) => {
      const a = stepPos.get(e.from);
      const b = stepPos.get(e.to);
      if (!a || !b) return;
      let d = "";
      if (a.lane === b.lane && b.col > a.col) {
        d = `M ${round(a.x + a.w)} ${round(a.cy)} L ${round(b.x)} ${round(b.cy)}`;
      } else if (b.col > a.col) {
        const sx = a.x + a.w;
        const sy = a.cy;
        const tx = b.x;
        const ty = b.cy;
        const midX = sx + (tx - sx) * 0.5;
        d = `M ${round(sx)} ${round(sy)} C ${round(midX)} ${round(sy)}, ${round(midX)} ${round(ty)}, ${round(tx)} ${round(ty)}`;
      } else if (b.col === a.col) {
        const down = b.cy > a.cy;
        const sy = down ? a.y + a.h : a.y;
        const ty = down ? b.y : b.y + b.h;
        d = `M ${round(a.cx)} ${round(sy)} L ${round(b.cx)} ${round(ty)}`;
      } else {
        const down = b.cy >= a.cy;
        const sx = a.cx;
        const sy = down ? a.y + a.h : a.y;
        const tx = b.cx;
        const ty = down ? b.y : b.y + b.h;
        const midY = (sy + ty) / 2;
        d = `M ${round(sx)} ${round(sy)} L ${round(sx)} ${round(midY)} L ${round(tx)} ${round(midY)} L ${round(tx)} ${round(ty)}`;
      }
      edgeSvg += `<path d="${d}" fill="none" stroke="${palette.dark}" stroke-width="2.1" marker-end="url(#${uid}-arrow)"/>`;
    });

    // Step boxes
    let boxSvg = "";
    steps.forEach((s) => {
      const p = stepPos.get(s.id);
      const fit = fitTextInBox(s.label, p.w, p.h, fs, { minFontSize: 9.5, padX: 12, padY: 6, fontWeight: 600 });
      boxSvg += `<rect x="${round(p.x)}" y="${round(p.y)}" width="${round(p.w)}" height="${round(p.h)}" rx="8" fill="${palette.surface}" stroke="${palette.base}" stroke-width="2.2"/>`;
      boxSvg += `<rect x="${round(p.x)}" y="${round(p.y)}" width="6" height="${round(p.h)}" rx="3" fill="${palette.base}"/>`;
      boxSvg += renderMultilineText(p.cx + 3, p.cy, fit.lines, { fontSize: fit.fontSize, lineHeight: fit.lineHeight, fill: palette.ink, fontWeight: 600 });
    });

    return { svg: wrapSvg(body + edgeSvg + boxSvg, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 4. GANTT CHART ----------
  function renderGanttSvg(parsed, palette, baseFs) {
    const { today, tasks, minDate, maxDate, totalWeeks } = parsed;
    const DAY_MS = 86400000;
    const fs = clamp(10, baseFs, 18);

    const padL = 36;
    const padR = 44;
    const headerH = 66;
    const topMargin = 28;
    const bottomMargin = 38;
    const labelColW = 228;
    const rowH = clamp(50, Math.min(72, (LOGICAL_H - topMargin - headerH - bottomMargin) / Math.max(tasks.length, 1)), 76);

    const chartH = headerH + tasks.length * rowH;
    const canvasW = LOGICAL_W;
    const canvasH = Math.max(LOGICAL_H, topMargin + chartH + bottomMargin);
    const plotX = padL + labelColW;
    const plotW = canvasW - plotX - padR;
    const plotTop = topMargin + headerH;
    const plotBottom = topMargin + chartH;
    const spanMs = Math.max(DAY_MS, maxDate.getTime() - minDate.getTime());

    const xOf = (d) => plotX + ((d.getTime() - minDate.getTime()) / spanMs) * plotW;

    let body = "";
    // Frame
    body += `<rect x="${round(padL)}" y="${round(topMargin)}" width="${round(canvasW - padL - padR)}" height="${round(chartH)}" rx="10" fill="${palette.surface}" stroke="${palette.grid}" stroke-width="1.8"/>`;
    // Header background
    body += `<rect x="${round(padL)}" y="${round(topMargin)}" width="${round(canvasW - padL - padR)}" height="${round(headerH)}" rx="10" fill="${palette.tint1}"/>`;
    body += `<rect x="${round(padL)}" y="${round(topMargin + headerH - 10)}" width="${round(canvasW - padL - padR)}" height="10" fill="${palette.tint1}"/>`;
    body += `<line x1="${round(padL)}" y1="${round(plotTop)}" x2="${round(canvasW - padR)}" y2="${round(plotTop)}" stroke="${palette.base}" stroke-width="1.8"/>`;
    body += `<line x1="${round(plotX)}" y1="${round(topMargin)}" x2="${round(plotX)}" y2="${round(plotBottom)}" stroke="${palette.grid}" stroke-width="1.6"/>`;

    body += `<text x="${round(padL + 18)}" y="${round(topMargin + headerH / 2 + 5)}" font-size="${round(fs + 0.5)}" font-weight="800" fill="${palette.deep}">할 일 목록</text>`;

    // Week columns & vertical gridlines
    const weekW = plotW / totalWeeks;
    for (let w = 0; w < totalWeeks; w += 1) {
      const wx = plotX + w * weekW;
      const wDate = new Date(minDate.getTime() + w * 7 * DAY_MS);
      if (w > 0) {
        body += `<line x1="${round(wx)}" y1="${round(topMargin)}" x2="${round(wx)}" y2="${round(plotBottom)}" stroke="${palette.grid}" stroke-width="1.2"/>`;
      }
      const label = formatShortDate(wDate);
      const showSub = weekW >= 78;
      body += `<text x="${round(wx + weekW / 2)}" y="${round(topMargin + (showSub ? 27 : 38))}" font-size="${round(clamp(10, fs - 1, 13))}" font-weight="700" fill="${palette.deep}" text-anchor="middle">${escapeXml(label)}</text>`;
      if (showSub) {
        body += `<text x="${round(wx + weekW / 2)}" y="${round(topMargin + 47)}" font-size="${round(clamp(9, fs - 2.5, 11.5))}" font-weight="500" fill="${palette.muted}" text-anchor="middle">${w + 1}주차</text>`;
      }
    }

    // Rows & bars
    tasks.forEach((task, idx) => {
      const ry = plotTop + idx * rowH;
      if (idx % 2 === 1) {
        body += `<rect x="${round(padL + 1)}" y="${round(ry)}" width="${round(canvasW - padL - padR - 2)}" height="${round(rowH)}" fill="${palette.surface}"/>`;
      }
      if (idx > 0) {
        body += `<line x1="${round(padL)}" y1="${round(ry)}" x2="${round(canvasW - padR)}" y2="${round(ry)}" stroke="${palette.grid}" stroke-width="1"/>`;
      }

      const nameFit = fitTextInBox(task.name, labelColW - 14, rowH - 6, fs, { minFontSize: 9.5, padX: 10, padY: 4, fontWeight: 600 });
      body += renderMultilineText(padL + 16, ry + rowH / 2, nameFit.lines, { fontSize: nameFit.fontSize, lineHeight: nameFit.lineHeight, fill: palette.ink, fontWeight: 600, anchor: "start" });

      const x1 = clamp(plotX + 2, xOf(task.start), plotX + plotW - 10);
      const x2 = clamp(x1 + 10, xOf(new Date(task.end.getTime() + DAY_MS)), plotX + plotW - 2);
      const bw = x2 - x1;
      const bh = clamp(22, rowH * 0.54, 34);
      const by = ry + (rowH - bh) / 2;

      body += `<rect x="${round(x1)}" y="${round(by)}" width="${round(bw)}" height="${round(bh)}" rx="${round(bh / 2)}" fill="${palette.light}" stroke="${palette.base}" stroke-width="1.2"/>`;
      if (task.progress !== null && task.progress > 0) {
        const pw = Math.max(8, (bw * task.progress) / 100);
        body += `<rect x="${round(x1)}" y="${round(by)}" width="${round(pw)}" height="${round(bh)}" rx="${round(bh / 2)}" fill="${palette.base}"/>`;
      } else if (task.progress === null) {
        body += `<rect x="${round(x1)}" y="${round(by)}" width="${round(bw)}" height="${round(bh)}" rx="${round(bh / 2)}" fill="${palette.base}"/>`;
      }

      const dateLabel = task.progress !== null
        ? `${formatShortDate(task.start)}~${formatShortDate(task.end)} (${Math.round(task.progress)}%)`
        : `${formatShortDate(task.start)}~${formatShortDate(task.end)}`;
      const lfs = clamp(9.5, fs - 2, 12);
      const labelW = estimateTextWidth(dateLabel, lfs, 600);
      if (bw >= labelW + 18) {
        const barFill = task.progress !== null ? palette.base : palette.mid;
        const textFill = task.progress !== null && task.progress < 45 ? palette.deep : getContrastText(barFill);
        body += renderMultilineText(x1 + bw / 2, by + bh / 2, [dateLabel], { fontSize: lfs, fill: textFill, fontWeight: 700 });
      } else if (x2 + 10 + labelW < canvasW - padR - 4) {
        body += renderMultilineText(x2 + 8, by + bh / 2, [dateLabel], { fontSize: lfs, fill: palette.muted, fontWeight: 600, anchor: "start" });
      } else {
        body += renderMultilineText(x1 - 8, by + bh / 2, [dateLabel], { fontSize: lfs, fill: palette.muted, fontWeight: 600, anchor: "end" });
      }
    });

    // Today dashed vertical line + top pill badge
    const todayX = clamp(plotX + 4, xOf(today), plotX + plotW - 4);
    const todayText = `오늘 ${formatShortDate(today)}`;
    const tW = estimateTextWidth(todayText, 11, 700) + 18;
    const tX = clamp(plotX, todayX - tW / 2, canvasW - padR - tW);
    const todayCol = palette.todayColor || "#dc2626";
    body += `<line x1="${round(todayX)}" y1="${round(topMargin - 2)}" x2="${round(todayX)}" y2="${round(plotBottom + 8)}" stroke="${todayCol}" stroke-width="2.6" stroke-dasharray="7 5"/>`;
    body += `<rect x="${round(tX)}" y="${round(topMargin - 22)}" width="${round(tW)}" height="22" rx="11" fill="${todayCol}"/>`;
    body += renderMultilineText(tX + tW / 2, topMargin - 11, [todayText], { fontSize: 11, fill: getContrastText(todayCol), fontWeight: 700 });

    return { svg: wrapSvg(body, canvasW, canvasH), width: canvasW, height: canvasH };
  }

  // ---------- 5. 2x2 MATRIX (EISENHOWER) ----------
  function renderQuadrantSvg(parsed, palette, baseFs) {
    const uid = nextUid("qd");
    const { xAxis, yAxis, quadrants, items } = parsed;
    const fs = clamp(10, baseFs, 19);
    const defs = `<marker id="${uid}-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="${palette.deep}"/>
    </marker>`;

    const canvasW = LOGICAL_W;
    const canvasH = LOGICAL_H;
    const plotX = 112;
    const plotY = 58;
    const plotW = canvasW - 180;
    const plotH = canvasH - 138;
    const midX = plotX + plotW / 2;
    const midY = plotY + plotH / 2;
    const halfW = plotW / 2;
    const halfH = plotH / 2;

    let body = "";
    // 4 quadrant fills (monochrome intensity hierarchy)
    // Top-left: 계획하기, Top-right: 지금 하기, Bottom-left: 버리기, Bottom-right: 맡기기
    body += `<rect x="${round(plotX)}" y="${round(plotY)}" width="${round(halfW)}" height="${round(halfH)}" fill="${palette.tint1}"/>`;
    body += `<rect x="${round(midX)}" y="${round(plotY)}" width="${round(halfW)}" height="${round(halfH)}" fill="${palette.tint2}"/>`;
    body += `<rect x="${round(plotX)}" y="${round(midY)}" width="${round(halfW)}" height="${round(halfH)}" fill="${palette.surface}"/>`;
    body += `<rect x="${round(midX)}" y="${round(midY)}" width="${round(halfW)}" height="${round(halfH)}" fill="${palette.surface}"/>`;

    // Border & crosshairs
    body += `<rect x="${round(plotX)}" y="${round(plotY)}" width="${round(plotW)}" height="${round(plotH)}" fill="none" stroke="${palette.grid}" stroke-width="2"/>`;
    body += `<line x1="${round(plotX)}" y1="${round(midY)}" x2="${round(plotX + plotW + 12)}" y2="${round(midY)}" stroke="${palette.deep}" stroke-width="2.2" marker-end="url(#${uid}-arrow)"/>`;
    body += `<line x1="${round(midX)}" y1="${round(plotY + plotH)}" x2="${round(midX)}" y2="${round(plotY - 12)}" stroke="${palette.deep}" stroke-width="2.2" marker-end="url(#${uid}-arrow)"/>`;

    // Quadrant badge labels [topRight, topLeft, bottomRight, bottomLeft]
    const badges = [
      { text: quadrants[0] || "지금 하기", x: plotX + plotW - 16, y: plotY + 16, anchor: "end", bg: palette.base, fg: getContrastText(palette.base) },
      { text: quadrants[1] || "계획하기", x: plotX + 16, y: plotY + 16, anchor: "start", bg: palette.dark, fg: getContrastText(palette.dark) },
      { text: quadrants[2] || "맡기기", x: plotX + plotW - 16, y: plotY + plotH - 44, anchor: "end", bg: palette.mid, fg: getContrastText(palette.mid) },
      { text: quadrants[3] || "버리기", x: plotX + 16, y: plotY + plotH - 44, anchor: "start", bg: palette.tint2, fg: getContrastText(palette.tint2) }
    ];
    const badgeRects = [];
    badges.forEach((b) => {
      const bfs = clamp(11, fs + 1, 16);
      const bw = estimateTextWidth(b.text, bfs, 800) + 26;
      const bh = bfs + 14;
      const bx = b.anchor === "end" ? b.x - bw : b.x;
      badgeRects.push({ x: bx - 4, y: b.y - 4, w: bw + 8, h: bh + 8 });
      body += `<rect x="${round(bx)}" y="${round(b.y)}" width="${round(bw)}" height="${round(bh)}" rx="${round(bh / 2)}" fill="${b.bg}"/>`;
      body += renderMultilineText(bx + bw / 2, b.y + bh / 2, [b.text], { fontSize: bfs, fill: b.fg, fontWeight: 800 });
    });

    // Axis titles & low/high indicators
    body += renderMultilineText(midX, plotY + plotH + 46, [xAxis], { fontSize: fs + 2, fill: palette.deep, fontWeight: 800 });
    body += renderMultilineText(plotX + 16, plotY + plotH + 22, ["← 낮음"], { fontSize: clamp(10, fs - 1.5, 13), fill: palette.muted, fontWeight: 600, anchor: "start" });
    body += renderMultilineText(plotX + plotW - 16, plotY + plotH + 22, ["높음 →"], { fontSize: clamp(10, fs - 1.5, 13), fill: palette.muted, fontWeight: 600, anchor: "end" });

    body += `<text x="42" y="${round(midY)}" font-size="${round(fs + 2)}" font-weight="800" fill="${palette.deep}" text-anchor="middle" transform="rotate(-90 42 ${round(midY)})">${escapeXml(yAxis)}</text>`;
    body += renderMultilineText(plotX - 16, plotY + 14, ["높음"], { fontSize: clamp(10, fs - 1.5, 13), fill: palette.muted, fontWeight: 600, anchor: "end" });
    body += renderMultilineText(plotX - 16, plotY + plotH - 12, ["낮음"], { fontSize: clamp(10, fs - 1.5, 13), fill: palette.muted, fontWeight: 600, anchor: "end" });

    // Compute plotted points & collision-avoided labels
    const lfs = clamp(10, fs - 0.5, 15);
    const plotted = items.map((it) => {
      const px = plotX + (clamp(3, it.x, 97) / 100) * plotW;
      const py = plotY + ((100 - clamp(3, it.y, 97)) / 100) * plotH;
      const wrapped = wrapText(it.name, 168, lfs, 2, 700);
      const lw = Math.max(44, wrapped.maxLineWidth + 14);
      const lh = wrapped.lines.length * lfs * 1.24 + 8;
      // Default label position toward quadrant center to avoid borders
      const onRight = px > plotX + plotW * 0.72;
      const lx = onRight ? px - lw - 11 : px + 11;
      const ly = clamp(plotY + 8, py - lh / 2, plotY + plotH - lh - 8);
      return { it, px, py, lx, ly, lw, lh, lines: wrapped.lines };
    });

    const overlaps = (a, b) => !(a.x + a.w < b.x || a.x > b.x + b.w || a.y + a.h < b.y || a.y > b.y + b.h);
    const placed = badgeRects.slice();
    plotted.forEach((p) => {
      const box = { x: p.lx, y: p.ly, w: p.lw, h: p.lh };
      // Try candidate offsets around the dot
      const candidates = [
        [p.px + 12, p.py - p.lh / 2],
        [p.px - p.lw - 12, p.py - p.lh / 2],
        [p.px - p.lw / 2, p.py - p.lh - 12],
        [p.px - p.lw / 2, p.py + 12],
        [p.px + 12, p.py - p.lh - 8],
        [p.px - p.lw - 12, p.py + 8]
      ];
      let found = null;
      for (const [cx, cy] of candidates) {
        const cand = {
          x: clamp(plotX + 6, cx, plotX + plotW - p.lw - 6),
          y: clamp(plotY + 6, cy, plotY + plotH - p.lh - 6),
          w: p.lw,
          h: p.lh
        };
        if (!placed.some((r) => overlaps(cand, r))) {
          found = cand;
          break;
        }
      }
      if (!found) {
        found = {
          x: clamp(plotX + 6, box.x, plotX + plotW - p.lw - 6),
          y: clamp(plotY + 6, box.y, plotY + plotH - p.lh - 6),
          w: p.lw,
          h: p.lh
        };
        for (let step = 0; step < 8; step += 1) {
          if (!placed.some((r) => overlaps(found, r))) break;
          found.y = clamp(plotY + 6, found.y + p.lh + 4, plotY + plotH - p.lh - 6);
        }
      }
      p.lx = found.x;
      p.ly = found.y;
      placed.push(found);
    });

    // Draw dots & label chips
    plotted.forEach((p) => {
      const highImp = p.it.y >= 50;
      const highUrg = p.it.x >= 50;
      const dotColor = highImp && highUrg ? palette.deep : highImp ? palette.base : highUrg ? palette.mid : palette.light;
      body += `<rect x="${round(p.lx)}" y="${round(p.ly)}" width="${round(p.lw)}" height="${round(p.lh)}" rx="6" fill="${palette.chipBg || "rgba(255,255,255,0.92)"}" stroke="${palette.grid}" stroke-width="1"/>`;
      body += renderMultilineText(p.lx + p.lw / 2, p.ly + p.lh / 2, p.lines, { fontSize: lfs, lineHeight: lfs * 1.24, fill: palette.ink, fontWeight: 700 });
      body += `<circle cx="${round(p.px)}" cy="${round(p.py)}" r="10.5" fill="${palette.surface}" stroke="${dotColor}" stroke-width="2.5"/>`;
      body += `<circle cx="${round(p.px)}" cy="${round(p.py)}" r="5" fill="${dotColor}"/>`;
    });

    return { svg: wrapSvg(body, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 6. FISHBONE (ISHIKAWA) ----------
  function renderFishboneSvg(parsed, palette, baseFs) {
    const uid = nextUid("fb");
    const { problem, categories } = parsed;
    const fs = clamp(10, baseFs, 18);
    const defs = `<marker id="${uid}-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="${palette.deep}"/>
    </marker>`;

    const canvasW = LOGICAL_W;
    const canvasH = LOGICAL_H;
    const spineY = canvasH / 2;

    const headW = 196;
    const headH = 124;
    const headX = canvasW - headW - 34;
    const spineStartX = 54;
    const spineEndX = headX - 8;

    let body = "";
    // Tail fin decoration
    body += `<polygon points="${round(spineStartX - 28)},${round(spineY - 38)} ${round(spineStartX + 4)},${round(spineY)} ${round(spineStartX - 28)},${round(spineY + 38)} ${round(spineStartX - 16)},${round(spineY)}" fill="${palette.tint2}" stroke="${palette.base}" stroke-width="1.8"/>`;

    // Main horizontal spine
    body += `<line x1="${round(spineStartX)}" y1="${round(spineY)}" x2="${round(spineEndX)}" y2="${round(spineY)}" stroke="${palette.deep}" stroke-width="5" marker-end="url(#${uid}-head)"/>`;

    // Problem head box
    const headFit = fitTextInBox(problem, headW, headH, fs + 3, { minFontSize: 11, padX: 16, padY: 12, fontWeight: 800 });
    body += `<rect x="${round(headX)}" y="${round(spineY - headH / 2)}" width="${round(headW)}" height="${round(headH)}" rx="16" fill="${palette.deep}"/>`;
    body += renderMultilineText(headX + headW / 2, spineY, headFit.lines, { fontSize: headFit.fontSize, lineHeight: headFit.lineHeight, fill: getContrastText(palette.deep), fontWeight: 800, fontFamily: palette.titleFont });

    // Categories alternating top/bottom
    const topCats = categories.filter((_, i) => i % 2 === 0);
    const botCats = categories.filter((_, i) => i % 2 === 1);
    const usableSpan = spineEndX - spineStartX - 96;

    function drawRibRow(list, isTop) {
      const count = list.length;
      if (count === 0) return;
      const ribLenY = 216;
      const ribDx = 92;
      const step = usableSpan / Math.max(count, 1);

      list.forEach((cat, idx) => {
        const attachX = spineStartX + 128 + step * idx + (isTop ? step * 0.42 : step * 0.14);
        const clampedAttachX = clamp(spineStartX + 165, attachX, spineEndX - 30);
        const tipX = clampedAttachX - ribDx;
        const tipY = isTop ? spineY - ribLenY : spineY + ribLenY;

        body += `<line x1="${round(tipX)}" y1="${round(tipY)}" x2="${round(clampedAttachX)}" y2="${round(spineY)}" stroke="${palette.base}" stroke-width="3.2" stroke-linecap="round"/>`;

        const catW = clamp(128, estimateTextWidth(cat.name, fs, 700) + 28, 176);
        const catH = 42;
        const catX = clamp(18, tipX - catW / 2, canvasW - headW - 60 - catW);
        const catY = isTop ? tipY - catH - 4 : tipY + 4;
        const catFit = fitTextInBox(cat.name, catW, catH, fs, { minFontSize: 10, padX: 10, padY: 4, fontWeight: 700 });
        body += `<rect x="${round(catX)}" y="${round(catY)}" width="${round(catW)}" height="${round(catH)}" rx="8" fill="${palette.base}"/>`;
        body += renderMultilineText(catX + catW / 2, catY + catH / 2, catFit.lines, { fontSize: catFit.fontSize, lineHeight: catFit.lineHeight, fill: getContrastText(palette.base), fontWeight: 700 });

        // Sub-causes along rib
        const causes = cat.causes.slice(0, 4);
        const cfs = clamp(9.5, fs - 1.5, 13.5);
        causes.forEach((cause, cIdx) => {
          const t = (cIdx + 1) / (causes.length + 1);
          const bx = tipX + (clampedAttachX - tipX) * t;
          const by = tipY + (spineY - tipY) * t;
          const twigLen = clamp(66, Math.min(132, step * 0.62), 146);
          const tx = bx - twigLen;
          body += `<line x1="${round(tx)}" y1="${round(by)}" x2="${round(bx)}" y2="${round(by)}" stroke="${palette.mid}" stroke-width="1.8" stroke-linecap="round"/>`;
          body += `<circle cx="${round(bx)}" cy="${round(by)}" r="3.2" fill="${palette.base}"/>`;

          const textMaxW = Math.max(88, Math.min(twigLen + 26, step * 0.72));
          const fit = fitTextInBox(cause, textMaxW, 38, cfs, { minFontSize: 9, padX: 4, padY: 2, fontWeight: 600 });
          const textY = by - 5;
          body += renderMultilineText(bx - 6, textY, fit.lines, { fontSize: fit.fontSize, lineHeight: fit.lineHeight, fill: palette.ink, fontWeight: 600, anchor: "end", valign: "bottom" });
        });
      });
    }

    drawRibRow(topCats, true);
    drawRibRow(botCats, false);

    return { svg: wrapSvg(body, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 7. TREEMAP (SQUARIFIED) ----------
  function squarifyLayout(items, x, y, w, h) {
    const total = items.reduce((s, it) => s + it.value, 0) || 1;
    const area = w * h;
    const nodes = items.map((it) => ({ ...it, area: (it.value / total) * area }));
    const rects = [];

    function worstRatio(row, side) {
      if (!row.length || side <= 0) return Infinity;
      const sum = row.reduce((s, r) => s + r.area, 0);
      const maxA = Math.max(...row.map((r) => r.area));
      const minA = Math.min(...row.map((r) => r.area));
      const s2 = side * side;
      return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * Math.max(minA, 0.0001)));
    }

    let rx = x;
    let ry = y;
    let rw = w;
    let rh = h;
    let remaining = nodes.slice();

    while (remaining.length > 0) {
      const horizontal = rw >= rh;
      const side = Math.min(rw, rh);
      const row = [remaining.shift()];
      while (remaining.length > 0) {
        const candidate = [...row, remaining[0]];
        if (worstRatio(candidate, side) <= worstRatio(row, side)) {
          row.push(remaining.shift());
        } else {
          break;
        }
      }
      const rowSum = row.reduce((s, r) => s + r.area, 0);
      if (horizontal) {
        const stripW = rowSum / Math.max(rh, 0.001);
        let cy = ry;
        row.forEach((item) => {
          const itemH = item.area / Math.max(stripW, 0.001);
          rects.push({ item, x: rx, y: cy, w: stripW, h: itemH });
          cy += itemH;
        });
        rx += stripW;
        rw -= stripW;
      } else {
        const stripH = rowSum / Math.max(rw, 0.001);
        let cx = rx;
        row.forEach((item) => {
          const itemW = item.area / Math.max(stripH, 0.001);
          rects.push({ item, x: cx, y: ry, w: itemW, h: stripH });
          cx += itemW;
        });
        ry += stripH;
        rh -= stripH;
      }
    }
    return rects;
  }

  function renderTreemapSvg(parsed, palette, baseFs) {
    const { items } = parsed;
    const fs = clamp(10, baseFs, 20);
    const canvasW = LOGICAL_W;
    const canvasH = LOGICAL_H;
    const padX = 38;
    const padTop = 36;
    const padBottom = 46;
    const plotW = canvasW - padX * 2;
    const plotH = canvasH - padTop - padBottom;

    const rects = squarifyLayout(items, padX, padTop, plotW, plotH);
    const maxPct = Math.max(...items.map((it) => it.percent), 1);
    const minPct = Math.min(...items.map((it) => it.percent), 0);

    let body = "";
    rects.forEach(({ item, x, y, w, h }) => {
      const gap = 3;
      const gx = x + gap / 2;
      const gy = y + gap / 2;
      const gw = Math.max(4, w - gap);
      const gh = Math.max(4, h - gap);
      const norm = maxPct === minPct ? 0.65 : (item.percent - minPct) / (maxPct - minPct);
      const fill = palette.getShade(0.16 + norm * 0.78);
      const textFill = getContrastText(fill);
      const pctText = `${item.percent >= 10 ? item.percent.toFixed(1).replace(/\.0$/, "") : item.percent.toFixed(1)}%`;

      body += `<rect x="${round(gx)}" y="${round(gy)}" width="${round(gw)}" height="${round(gh)}" rx="8" fill="${fill}" stroke="${palette.slideBg || "#ffffff"}" stroke-width="2"/>`;

      if (gw >= 68 && gh >= 56) {
        const nameFs = clamp(10, fs + Math.min(8, Math.sqrt((gw * gh) / 1100)), 24);
        const pctFs = clamp(10, nameFs + 2, 28);
        const nameFit = fitTextInBox(item.name, gw, gh * 0.56, nameFs, { minFontSize: 9.5, padX: 12, padY: 4, fontWeight: 700 });
        const totalBlockH = nameFit.lines.length * nameFit.lineHeight + pctFs * 1.1;
        const startCy = gy + gh / 2 - totalBlockH / 2;
        body += renderMultilineText(gx + gw / 2, startCy + (nameFit.lines.length * nameFit.lineHeight) / 2, nameFit.lines, { fontSize: nameFit.fontSize, lineHeight: nameFit.lineHeight, fill: textFill, fontWeight: 700 });
        body += renderMultilineText(gx + gw / 2, startCy + nameFit.lines.length * nameFit.lineHeight + pctFs * 0.65, [pctText], { fontSize: pctFs, fill: textFill, fontWeight: 800 });
      } else if (gw >= 42 && gh >= 28) {
        const compactFit = fitTextInBox(`${item.name} ${pctText}`, gw, gh, 10, { minFontSize: 8.5, padX: 5, padY: 3, fontWeight: 700 });
        body += renderMultilineText(gx + gw / 2, gy + gh / 2, compactFit.lines, { fontSize: compactFit.fontSize, lineHeight: compactFit.lineHeight, fill: textFill, fontWeight: 700 });
      }
    });

    // Subtle monochrome intensity legend bar at bottom
    const legW = 200;
    const legX = canvasW - padX - legW;
    const legY = canvasH - 28;
    const gradId = nextUid("tm");
    const defs = `<linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${palette.getShade(0.16)}"/>
      <stop offset="100%" stop-color="${palette.getShade(0.94)}"/>
    </linearGradient>`;
    body += `<text x="${round(legX - 10)}" y="${round(legY + 9)}" font-size="11" font-weight="600" fill="${palette.muted}" text-anchor="end">비중 낮음</text>`;
    body += `<rect x="${round(legX)}" y="${round(legY)}" width="${round(legW)}" height="10" rx="5" fill="url(#${gradId})"/>`;
    body += `<text x="${round(legX + legW - 42)}" y="${round(legY + 22)}" font-size="10.5" font-weight="600" fill="${palette.muted}" text-anchor="middle">비중 높음</text>`;

    return { svg: wrapSvg(body, canvasW, canvasH, defs), width: canvasW, height: canvasH };
  }

  // ---------- 8. SANKEY DIAGRAM ----------
  function renderSankeySvg(parsed, palette, baseFs) {
    const { unit, nodes, links, maxStage } = parsed;
    const fs = clamp(10, baseFs, 18);
    const canvasW = LOGICAL_W;
    const canvasH = LOGICAL_H;

    const stageCount = Math.max(2, maxStage + 1);
    const padL = 176;
    const padR = 176;
    const padTop = 52;
    const padBottom = 52;
    const nodeW = 28;
    const nodeGap = 24;

    const stages = Array.from({ length: stageCount }, () => []);
    nodes.forEach((n) => {
      stages[clamp(0, n.stage, stageCount - 1)].push(n);
    });
    stages.forEach((list) => list.sort((a, b) => b.total - a.total));

    const plotH = canvasH - padTop - padBottom;
    // Common vertical pixel-per-unit scale across all stages
    let scale = Infinity;
    stages.forEach((list) => {
      if (!list.length) return;
      const sum = list.reduce((s, n) => s + n.total, 0);
      const avail = Math.max(60, plotH - nodeGap * Math.max(0, list.length - 1));
      scale = Math.min(scale, avail / Math.max(sum, 1));
    });
    if (!Number.isFinite(scale) || scale <= 0) scale = 1;

    const plotW = canvasW - padL - padR - nodeW;
    const nodePos = new Map();

    stages.forEach((list, sIdx) => {
      const colX = padL + (stageCount === 1 ? 0 : (sIdx / (stageCount - 1)) * plotW);
      const totalH = list.reduce((s, n) => s + Math.max(18, n.total * scale), 0) + nodeGap * Math.max(0, list.length - 1);
      let curY = padTop + (plotH - totalH) / 2;
      list.forEach((n, idx) => {
        const h = Math.max(18, n.total * scale);
        const shade = palette.getShade(clamp(0.28, 0.36 + (sIdx / Math.max(1, stageCount - 1)) * 0.25 + (idx % 3) * 0.14, 0.92));
        nodePos.set(n.id, {
          node: n,
          x: colX,
          y: curY,
          w: nodeW,
          h,
          outOffset: 0,
          inOffset: 0,
          color: shade,
          stage: sIdx
        });
        curY += h + nodeGap;
      });
    });

    // Sort links for cleaner non-crossing ribbons
    const sortedLinks = links.slice().sort((a, b) => {
      const sa = nodePos.get(a.source);
      const sb = nodePos.get(b.source);
      const ta = nodePos.get(a.target);
      const tb = nodePos.get(b.target);
      if (sa.y !== sb.y) return sa.y - sb.y;
      return ta.y - tb.y;
    });

    let ribbonSvg = "";
    sortedLinks.forEach((l) => {
      const src = nodePos.get(l.source);
      const tgt = nodePos.get(l.target);
      if (!src || !tgt) return;
      const thickness = Math.max(3, l.value * scale);
      const y0Top = src.y + src.outOffset;
      const y0Bot = Math.min(src.y + src.h, y0Top + thickness);
      const y1Top = tgt.y + tgt.inOffset;
      const y1Bot = Math.min(tgt.y + tgt.h, y1Top + thickness);
      src.outOffset += thickness;
      tgt.inOffset += thickness;

      const x0 = src.x + src.w;
      const x1 = tgt.x;
      const mx = (x0 + x1) / 2;

      const d = `M ${round(x0)} ${round(y0Top)} C ${round(mx)} ${round(y0Top)}, ${round(mx)} ${round(y1Top)}, ${round(x1)} ${round(y1Top)} L ${round(x1)} ${round(y1Bot)} C ${round(mx)} ${round(y1Bot)}, ${round(mx)} ${round(y0Bot)}, ${round(x0)} ${round(y0Bot)} Z`;
      ribbonSvg += `<path d="${d}" fill="${tgt.color}" fill-opacity="0.34" stroke="${tgt.color}" stroke-opacity="0.22" stroke-width="0.8"/>`;

      if (thickness >= 22 && Math.abs(x1 - x0) > 120) {
        const ly = (y0Top + y0Bot + y1Top + y1Bot) / 4;
        const valText = `${formatNumber(l.value)}${unit}`;
        ribbonSvg += renderMultilineText(mx, ly, [valText], { fontSize: clamp(9.5, fs - 2, 12), fill: palette.deep, fontWeight: 700 });
      }
    });

    let nodeSvg = "";
    nodes.forEach((n) => {
      const p = nodePos.get(n.id);
      const valText = `${formatNumber(n.total)}${unit}`;
      nodeSvg += `<rect x="${round(p.x)}" y="${round(p.y)}" width="${round(p.w)}" height="${round(p.h)}" rx="4" fill="${p.color}" stroke="${palette.slideBg || "#ffffff"}" stroke-width="1.5"/>`;

      if (p.stage === 0) {
        const nameFit = wrapText(n.name, padL - 26, fs, 2, 700);
        const lines = [...nameFit.lines, valText];
        nodeSvg += renderMultilineText(p.x - 12, p.y + p.h / 2, lines, { fontSize: fs, lineHeight: fs * 1.26, fill: palette.ink, fontWeight: 700, anchor: "end" });
      } else if (p.stage === stageCount - 1) {
        const nameFit = wrapText(n.name, padR - 26, fs, 2, 700);
        const lines = [...nameFit.lines, valText];
        nodeSvg += renderMultilineText(p.x + p.w + 12, p.y + p.h / 2, lines, { fontSize: fs, lineHeight: fs * 1.26, fill: palette.ink, fontWeight: 700, anchor: "start" });
      } else {
        const nameFit = wrapText(n.name, 140, fs, 2, 700);
        const lines = [...nameFit.lines, valText];
        const aboveY = p.y - 10;
        if (aboveY > 36) {
          nodeSvg += renderMultilineText(p.x + p.w / 2, aboveY, lines, { fontSize: fs, lineHeight: fs * 1.24, fill: palette.deep, fontWeight: 800, anchor: "middle", valign: "bottom" });
        } else {
          nodeSvg += renderMultilineText(p.x + p.w / 2, p.y + p.h + 12, lines, { fontSize: fs, lineHeight: fs * 1.24, fill: palette.deep, fontWeight: 800, anchor: "middle", valign: "top" });
        }
      }
    });

    // Subtle flow direction header
    const dirLabel = `<text x="${round(padL - 12)}" y="26" font-size="11.5" font-weight="700" fill="${palette.muted}" text-anchor="end">유입 (Source)</text>
      <text x="${round(canvasW - padR + 12)}" y="26" font-size="11.5" font-weight="700" fill="${palette.muted}" text-anchor="start">유출 (Target)</text>`;

    return { svg: wrapSvg(dirLabel + ribbonSvg + nodeSvg, canvasW, canvasH), width: canvasW, height: canvasH };
  }

  // ---------- Main Render Dispatcher ----------
  const RENDERERS = {
    flowchart: renderFlowchartSvg,
    mindmapSvg: renderMindmapSvg,
    swimlane: renderSwimlaneSvg,
    gantt: renderGanttSvg,
    quadrant: renderQuadrantSvg,
    fishbone: renderFishboneSvg,
    treemap: renderTreemapSvg,
    sankey: renderSankeySvg
  };

  function render(type, rawText, config = {}) {
    const parser = Samples?.parsers?.[type];
    const renderer = RENDERERS[type];
    if (!parser || !renderer) {
      return {
        svg: wrapSvg(`<text x="600" y="340" text-anchor="middle" font-size="22" fill="#475569">지원하지 않는 다이어그램 유형: ${escapeXml(type)}</text>`, LOGICAL_W, LOGICAL_H),
        width: LOGICAL_W,
        height: LOGICAL_H,
        warnings: [`Unknown diagram type: ${type}`]
      };
    }
    const fontSize = clamp(10, Number(config.fontSize) || 13, 22);
    const palette = resolveMonochromePalette(config.colorTheme || "theme", config.customColor, config.computedAccent, config.themeContext || null);
    const parsed = parser(rawText);
    activeRenderPalette = palette;
    let result;
    try {
      result = renderer(parsed, palette, fontSize);
    } finally {
      activeRenderPalette = null;
    }
    const warnings = [];
    if (isFallbackParse(type, rawText, parsed, parser)) {
      warnings.push("입력 형식을 해석하지 못해 예시 데이터를 표시합니다.");
      result.svg = injectDiagramFallbackWarning(result.svg, result.width || LOGICAL_W);
    }
    return { ...result, palette, warnings };
  }

  // 사용자가 입력한 내용이 있는데 파싱 결과가 기본 예시와 완전히 같다면 예시로 대체된 것으로 본다.
  function isFallbackParse(type, rawText, parsed, parser) {
    const raw = String(rawText ?? "").trim();
    if (!raw) return false;
    const sample = String(Samples?.getDefaultText?.(type) || "").trim();
    if (!sample || raw === sample) return false;
    try {
      return JSON.stringify(parsed) === JSON.stringify(parser(sample));
    } catch (err) {
      return false;
    }
  }

  function injectDiagramFallbackWarning(svg, width) {
    const w = Number(width) || LOGICAL_W;
    const banner = `<g class="svg-diagram-fallback-warning"><rect x="${w / 2 - 330}" y="6" width="660" height="34" rx="17" fill="#fef3c7" stroke="#f59e0b"/>`
      + `<text x="${w / 2}" y="28" text-anchor="middle" font-size="15" font-weight="800" fill="#92400e">${escapeXml("⚠ 입력 형식을 해석하지 못해 예시 데이터를 표시 중입니다. 입력 형식을 확인하세요.")}</text></g>`;
    const s = String(svg || "");
    const idx = s.lastIndexOf("</svg>");
    return idx >= 0 ? `${s.slice(0, idx)}${banner}${s.slice(idx)}` : s;
  }

  // ---------- Export Helpers ----------
  function exportSvgFile(svgString, filenameBase = "diagram") {
    if (typeof Blob === "undefined" || typeof document === "undefined") return;
    const cleanName = String(filenameBase || "diagram").replace(/[\\/:*?"<>|]/g, "_").trim() || "diagram";
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${cleanName}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportPngFile(svgString, filenameBase = "diagram", scale = 2, bgColor = "#ffffff") {
    if (typeof Image === "undefined" || typeof document === "undefined") {
      return Promise.reject(new Error("Canvas export is only supported in browser environments."));
    }
    const cleanName = String(filenameBase || "diagram").replace(/[\\/:*?"<>|]/g, "_").trim() || "diagram";
    const vbMatch = String(svgString || "").match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const w = vbMatch ? Math.max(100, Math.round(parseFloat(vbMatch[1]))) : LOGICAL_W;
    const h = vbMatch ? Math.max(100, Math.round(parseFloat(vbMatch[2]))) : LOGICAL_H;

    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w * scale;
          canvas.height = h * scale;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = bgColor || "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error("PNG 생성에 실패했습니다."));
              return;
            }
            const pngUrl = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = pngUrl;
            link.download = `${cleanName}.png`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(pngUrl), 1500);
            resolve(true);
          }, "image/png");
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err || new Error("SVG 이미지 로드 실패"));
      };
      img.src = url;
    });
  }

  const api = {
    THEME_PRESETS,
    resolveMonochromePalette,
    estimateTextWidth,
    wrapText,
    fitTextInBox,
    render,
    exportSvgFile,
    exportPngFile
  };

  if (typeof window !== "undefined") {
    window.PptSvgDiagramEngine = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
