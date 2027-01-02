/*
 * Local PPT 2 — HTML 안전 처리 모듈
 * - 리치 텍스트(html / cellHtml) 허용 목록 정화
 * - 색상 값 검증(SVG 속성 주입 방지)
 * - html-card 스크립트(활성 콘텐츠) 감지, 무력화, 신뢰 파일 기억, 실행 여부 확인 대화상자
 */
(function (global) {
  "use strict";

  const RICH_ALLOWED_TAGS = new Set([
    "b", "strong", "i", "em", "u", "s", "strike", "del", "ins", "span", "br", "div", "p", "font",
    "sub", "sup", "small", "mark", "ul", "ol", "li", "blockquote", "code", "pre", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6", "a", "img",
    "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col"
  ]);
  // 내용까지 통째로 제거하는 위험 태그
  const RICH_DROP_TAGS = new Set([
    "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "link", "meta",
    "base", "form", "input", "button", "textarea", "select", "option", "svg", "math", "template",
    "noscript", "video", "audio", "source", "track", "picture", "canvas", "portal"
  ]);
  const RICH_ALLOWED_ATTRS = new Set([
    "style", "class", "color", "face", "size", "align", "dir", "lang", "title",
    "src", "alt", "width", "height", "href", "colspan", "rowspan"
  ]);
  const SAFE_SRC = /^\s*(?:data:image\/(?:png|jpe?g|gif|webp|bmp|avif);|https?:|blob:|\/|\.\/|\.\.\/|[a-z0-9_\-]+(?:\/|\.))/i;
  const SAFE_HREF = /^\s*(?:https?:|mailto:|#)/i;
  const DANGEROUS_STYLE = /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:|url\s*\(/i;
  const DANGEROUS_URL = /^\s*(javascript|vbscript|data\s*:\s*text\/html)/i;

  const sanitizeCache = new Map();
  const SANITIZE_CACHE_LIMIT = 800;

  function canUseDom() {
    return typeof document !== "undefined" && typeof document.createElement === "function";
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function cleanRichNode(node) {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 8) { // 주석
        child.remove();
        return;
      }
      if (child.nodeType !== 1) return;
      const tag = child.tagName.toLowerCase();
      if (RICH_DROP_TAGS.has(tag)) {
        child.remove();
        return;
      }
      cleanRichNode(child);
      if (!RICH_ALLOWED_TAGS.has(tag)) {
        // 허용되지 않은 태그는 벗겨내고 안쪽 내용만 남긴다.
        const parent = child.parentNode;
        while (child.firstChild) parent.insertBefore(child.firstChild, child);
        child.remove();
        return;
      }
      Array.from(child.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const isData = name.startsWith("data-") && !/[^a-z0-9\-_.]/.test(name);
        if (!RICH_ALLOWED_ATTRS.has(name) && !isData) {
          child.removeAttribute(attr.name);
          return;
        }
        if (name === "style" && DANGEROUS_STYLE.test(attr.value)) {
          child.removeAttribute(attr.name);
          return;
        }
        if (name === "src" && !SAFE_SRC.test(attr.value)) {
          child.removeAttribute(attr.name);
          return;
        }
        if (name === "href" && !SAFE_HREF.test(attr.value)) {
          child.removeAttribute(attr.name);
          return;
        }
        if (DANGEROUS_URL.test(attr.value)) {
          child.removeAttribute(attr.name);
        }
      });
    });
  }

  /** 리치 텍스트 HTML을 허용 태그/속성만 남기도록 정화한다. */
  function sanitizeRichHtml(html) {
    const source = String(html ?? "");
    if (!source) return "";
    // 태그가 전혀 없으면 그대로 사용(텍스트 엔티티 포함)
    if (!/[<>]/.test(source)) return source;
    if (sanitizeCache.has(source)) return sanitizeCache.get(source);
    let result;
    if (canUseDom()) {
      // <template> 내용은 비활성 문서에 파싱되므로 onerror 등이 실행되지 않는다.
      const tpl = document.createElement("template");
      tpl.innerHTML = source;
      cleanRichNode(tpl.content);
      result = tpl.innerHTML;
    } else {
      result = escapeHtml(source.replace(/<[^>]*>/g, ""));
    }
    if (sanitizeCache.size >= SANITIZE_CACHE_LIMIT) sanitizeCache.clear();
    sanitizeCache.set(source, result);
    return result;
  }

  const NAMED_COLOR = /^[a-z]{3,30}$/i;
  const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const FUNC_COLOR = /^(?:rgb|rgba|hsl|hsla)\(\s*[-\d.%\s,/]+\)$/i;
  const CSS_VAR_COLOR = /^var\(\s*--[a-z0-9\-_]+\s*(?:,\s*#[0-9a-f]{3,8}\s*)?\)$/i;

  /** SVG 속성/스타일에 넣어도 안전한 색상 문자열만 통과시킨다. */
  function safeColor(value, fallback) {
    const v = String(value ?? "").trim();
    if (v && (HEX_COLOR.test(v) || FUNC_COLOR.test(v) || NAMED_COLOR.test(v) || CSS_VAR_COLOR.test(v))) return v;
    return fallback;
  }

  // ---------------- html-card 활성 콘텐츠 ----------------
  const ACTIVE_PATTERNS = [
    /<script\b[\s\S]*?(?:<\/script\s*>|$)/gi,
    /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    /(?:href|src|action|formaction|xlink:href)\s*=\s*["']?\s*javascript:[^"'\s>]*/gi,
    /<(?:iframe|object|embed|frame)\b[^>]*>/gi
  ];

  function findActiveFragments(html) {
    const source = String(html ?? "");
    const found = [];
    if (!source) return found;
    ACTIVE_PATTERNS.forEach((re) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(source))) {
        found.push(m[0]);
        if (m[0].length === 0) re.lastIndex += 1;
      }
    });
    return found;
  }

  function hashString(text) {
    // FNV-1a 32bit 두 갈래(정방향/역방향)로 충돌 가능성 완화
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5;
    const s = String(text ?? "");
    for (let i = 0; i < s.length; i += 1) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= s.charCodeAt(s.length - 1 - i);
      h2 = Math.imul(h2, 0x01000193) >>> 0;
    }
    return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}:${s.length}`;
  }

  /** 페이지 배열 안의 html-card 활성 콘텐츠 개수와 서명(해시)을 계산한다. */
  function collectActiveContent(pages) {
    const fragments = [];
    let cardCount = 0;
    (Array.isArray(pages) ? pages : []).forEach((page) => {
      (Array.isArray(page?.objects) ? page.objects : []).forEach((obj) => {
        if (!obj || typeof obj.htmlContent !== "string" || !obj.htmlContent) return;
        const f = findActiveFragments(obj.htmlContent);
        if (f.length) {
          cardCount += 1;
          fragments.push(...f);
        }
      });
    });
    return {
      count: fragments.length,
      cardCount,
      signature: fragments.length ? hashString(fragments.join("\u0001")) : ""
    };
  }

  /** 스크립트를 실행하지 않도록 html-card 내용을 무력화한 표시용 HTML을 만든다. */
  function neutralizeActiveHtml(html) {
    const source = String(html ?? "");
    if (!source) return "";
    if (!canUseDom()) return escapeHtml(source);
    const tpl = document.createElement("template");
    tpl.innerHTML = source;
    tpl.content.querySelectorAll("script, iframe, frame, object, embed").forEach((el) => el.remove());
    tpl.content.querySelectorAll("*").forEach((el) => {
      Array.from(el.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || DANGEROUS_URL.test(attr.value)) el.removeAttribute(attr.name);
      });
    });
    return tpl.innerHTML;
  }

  // ---------------- 신뢰 파일 기억 ----------------
  const TRUST_STORE_KEY = "local-ppt-2-trusted-script-files";
  const TRUST_STORE_LIMIT = 100;

  function readTrustStore() {
    try {
      const parsed = JSON.parse(global.localStorage?.getItem(TRUST_STORE_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeTrustStore(store) {
    try {
      const entries = Object.entries(store).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, TRUST_STORE_LIMIT);
      global.localStorage?.setItem(TRUST_STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // 저장 공간 부족 등은 무시(다음에 다시 묻는다)
    }
  }

  function normalizeFileKey(fileKey) {
    return String(fileKey || "").trim().replace(/\//g, "\\").toLowerCase();
  }

  /** 파일 경로 + 스크립트 서명이 모두 일치할 때만 신뢰한다(스크립트가 바뀌면 다시 묻는다). */
  function isTrusted(fileKey, signature) {
    const key = normalizeFileKey(fileKey);
    if (!key || !signature) return false;
    const entry = readTrustStore()[key];
    return Boolean(entry && entry.signature === signature);
  }

  function rememberTrust(fileKey, signature) {
    const key = normalizeFileKey(fileKey);
    if (!key || !signature) return;
    const store = readTrustStore();
    store[key] = { signature, at: Date.now() };
    writeTrustStore(store);
  }

  function forgetTrust(fileKey) {
    const key = normalizeFileKey(fileKey);
    if (!key) return;
    const store = readTrustStore();
    delete store[key];
    writeTrustStore(store);
  }

  /**
   * 실행 여부 확인 대화상자.
   * @returns {Promise<"deny"|"once"|"always">}
   */
  function askScriptTrust({ fileLabel = "", count = 0, cardCount = 0, canRemember = true } = {}) {
    if (!canUseDom()) return Promise.resolve("deny");
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const overlay = document.createElement("div");
      overlay.className = "lppt-trust-overlay";
      overlay.setAttribute("role", "presentation");
      const dialog = document.createElement("div");
      dialog.className = "lppt-trust-dialog";
      dialog.setAttribute("role", "alertdialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "lpptTrustTitle");
      dialog.setAttribute("aria-describedby", "lpptTrustDesc");

      const title = document.createElement("h2");
      title.id = "lpptTrustTitle";
      title.textContent = "이 파일에 실행 가능한 스크립트가 있습니다";

      const desc = document.createElement("p");
      desc.id = "lpptTrustDesc";
      desc.textContent = `HTML 카드 ${cardCount}개에서 스크립트·이벤트 코드 ${count}건이 발견되었습니다. `
        + "직접 만들었거나 믿을 수 있는 출처의 파일일 때만 실행하세요. 실행하지 않아도 슬라이드 내용은 표시됩니다.";

      const file = document.createElement("p");
      file.className = "lppt-trust-file";
      file.textContent = fileLabel ? `파일: ${fileLabel}` : "";

      const actions = document.createElement("div");
      actions.className = "lppt-trust-actions";
      const makeButton = (label, value, variant) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `lppt-trust-btn is-${variant}`;
        btn.textContent = label;
        btn.addEventListener("click", () => finish(value));
        return btn;
      };
      const denyBtn = makeButton("실행 안 함", "deny", "secondary");
      const onceBtn = makeButton("이번만 실행", "once", "secondary");
      const alwaysBtn = makeButton("이 파일 항상 신뢰", "always", "primary");
      actions.append(denyBtn, onceBtn);
      if (canRemember) actions.append(alwaysBtn);

      dialog.append(title, desc);
      if (fileLabel) dialog.append(file);
      dialog.append(actions);
      overlay.append(dialog);

      const onKey = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish("deny");
        } else if (event.key === "Tab") {
          const focusables = Array.from(actions.querySelectorAll("button"));
          const idx = focusables.indexOf(document.activeElement);
          event.preventDefault();
          const next = event.shiftKey ? (idx <= 0 ? focusables.length - 1 : idx - 1) : (idx + 1) % focusables.length;
          focusables[next].focus();
        }
        event.stopPropagation();
      };

      function finish(value) {
        document.removeEventListener("keydown", onKey, true);
        overlay.remove();
        try { previousFocus?.focus?.(); } catch {}
        resolve(value);
      }

      document.addEventListener("keydown", onKey, true);
      document.body.append(overlay);
      denyBtn.focus();
    });
  }

  global.LpptHtmlSafety = {
    escapeHtml,
    sanitizeRichHtml,
    safeColor,
    findActiveFragments,
    collectActiveContent,
    neutralizeActiveHtml,
    hashString,
    isTrusted,
    rememberTrust,
    forgetTrust,
    askScriptTrust
  };
})(typeof window !== "undefined" ? window : globalThis);
