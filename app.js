const $ = (selector) => document.querySelector(selector);
const stage = $("#presentationStage");
const layouts = window.PptLayouts || {};
const diagrams = window.PptDiagrams || {};
const charts = window.PptCharts || {};
const designs = window.PptDesigns || {};

const MAX_HISTORY = 50;
const MIN_ITEMS = 1;
const MAX_ITEMS = 60;
const GRID_SIZE = 5;
const SNAP_DISTANCE_PX = 8;
const PROJECT_FORMAT = "local-ppt-json";
const PROJECT_VERSION = 1;
// v2: Chrome에 깨진 remembered directory가 남아 있으면 피커가 조용히 실패할 수 있어 id를 갱신
const PROJECT_PICKER_ID = "local-ppt-project-v2";
const STRUCTURED_LAYOUT_ROLES = new Set([
  "metric-card", "step-card", "stat-card", "feature-card", "comparison-panel", "definition-card",
  "process-flow-card", "icon-info-card", "numbered-card", "concept-card",
  "notice-panel", "warning-panel", "tip-panel", "focus-panel",
  "checklist-card", "warning-summary-card", "detail-metric-card"
]);
const TABLE_LAYOUT_VARIANTS = new Set(["table", "tableStats"]);
const ITEM_COUNT_ROLE_BY_VARIANT = { pairedCheckWarnings: "checklist-card" };
const AI_TEMPLATES = new Set(["bullet", "mindmap", "object"]);
const SVG_DIAGRAM_VARIANTS = new Set([
  "flowchart", "mindmapSvg", "swimlane", "gantt", "quadrant", "fishbone", "treemap", "sankey"
]);
const REPORT_CHART_VARIANTS = new Set([
  "semiGauge", "bulletChart", "concentricRings", "stepChart", "milestoneBar", "batteryChart", "waffleChart", "thermometerChart",
  "line", "area", "divergingBar", "groupedBar", "slopeChart", "dumbbellChart", "scatterPlot", "funnelChart",
  "donut", "stacked100Bar", "smallMultiples", "butterflyChart", "pictogramChart", "paretoChart", "histogramChart", "waterfallChart"
]);
const DUAL_MODE_CHART_VARIANTS = new Set(["line", "area", "donut"]);
let activeChartTab = "progress";
const AI_OBJECT_VARIANTS = {
  layout: new Set(["cards_1col", "cards_2col", "cards_3col", "cards_4col", "sideAccent_1col", "sideAccent_2col", "sideAccent_3col", "sideAccent_4col", "summaryLeft", "summaryRight", "summaryTop", "summaryBottom", "table", "tableStats", "image_full", "image_center", "image_left", "image_right", "image_top", "image_bottom"]),
  diagram: new Set(["process", "timeline", "pyramid", "cycle", "chain", "ribbonArrow", "funnel", "venn", "target", "connectedCircles", "quadrant", "vs", "flowchart", "mindmapSvg", "swimlane", "gantt", "fishbone", "treemap", "sankey"]),
  chart: new Set(["column", "bar", "donut", "pie", "area", "line", "semiGauge", "bulletChart", "concentricRings", "stepChart", "milestoneBar", "batteryChart", "waffleChart", "thermometerChart", "divergingBar", "groupedBar", "slopeChart", "dumbbellChart", "scatterPlot", "funnelChart", "stacked100Bar", "smallMultiples", "butterflyChart", "pictogramChart", "paretoChart", "histogramChart", "waterfallChart"])
};
const AI_OBJECT_DEFAULT_VARIANTS = { layout: "cards", diagram: "process", chart: "column" };

let currentProjectFileHandle = null;
let lastProjectFileHandle = null;
let fsPickerBlockedInSession = false;
let currentServerFilePath = "";
let hasLocalFsApi = false;
let currentProjectFileName = "local-ppt.txt";
let currentFolderPath = "c:\\Users\\user\\Desktop\\codex_cli\\.projects\\local_ppt_2\\txts\\";

function isHttpOrigin() {
  return typeof window !== "undefined" && /^https?:$/i.test(window.location?.protocol || "");
}

function checkLocalFsApiStatus() {
  if (!isHttpOrigin() || typeof fetch !== "function") return;
  fetch("/api/fs/status", {
    method: "GET",
    headers: { "X-Local-Ppt-Client": "1" },
    cache: "no-store"
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.ok) {
        hasLocalFsApi = true;
        if (data.lastDir && !currentProjectFileHandle && !currentServerFilePath) {
          currentFolderPath = data.lastDir.endsWith("\\") || data.lastDir.endsWith("/") ? data.lastDir : `${data.lastDir}\\`;
          updateFilePathDisplay();
        }
      }
    })
    .catch(() => {});
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("focus", () => {
    if (!hasLocalFsApi) {
      checkLocalFsApiStatus();
    }
  });
}

const FILE_HANDLE_DB_NAME = "local_ppt_fs_db";
const FILE_HANDLE_STORE_NAME = "handles";
const LAST_FILE_HANDLE_KEY = "lastProjectFileHandle";

function openFileHandleDB() {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(FILE_HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FILE_HANDLE_STORE_NAME)) {
          db.createObjectStore(FILE_HANDLE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (err) {
      resolve(null);
    }
  });
}

async function saveLastFileHandleToDB(handle) {
  if (!handle) return;
  lastProjectFileHandle = handle;
  try {
    const db = await openFileHandleDB();
    if (!db) return;
    await new Promise((resolve) => {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(FILE_HANDLE_STORE_NAME).put(handle, LAST_FILE_HANDLE_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (err) {
    // Ignore IndexedDB persistence errors
  }
}

async function clearLastFileHandleFromDB() {
  lastProjectFileHandle = null;
  try {
    const db = await openFileHandleDB();
    if (!db) return;
    await new Promise((resolve) => {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(FILE_HANDLE_STORE_NAME).delete(LAST_FILE_HANDLE_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (err) {
    // Ignore IndexedDB cleanup errors
  }
}

async function loadLastFileHandleFromDB() {
  if (lastProjectFileHandle) return lastProjectFileHandle;
  try {
    const db = await openFileHandleDB();
    if (!db) return null;
    const handle = await new Promise((resolve) => {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, "readonly");
      const req = tx.objectStore(FILE_HANDLE_STORE_NAME).get(LAST_FILE_HANDLE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (handle && !lastProjectFileHandle) {
      lastProjectFileHandle = handle;
    }
    return lastProjectFileHandle;
  } catch (err) {
    return null;
  }
}

loadLastFileHandleFromDB();

function getOrCreateSessionId() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("mode") === "present") {
    return params.get("sessionId") || "";
  }
  try {
    let sid = sessionStorage.getItem("local_ppt_session_id");
    if (!sid) {
      sid = "sess_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem("local_ppt_session_id", sid);
    }
    return sid;
  } catch (e) {
    return "sess_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }
}

const currentSessionId = getOrCreateSessionId();
const urlParams = new URLSearchParams(window.location.search);
const isPresentMode = urlParams.get("mode") === "present";
const targetSessionId = currentSessionId;
const syncChannelName = targetSessionId ? `local_ppt_sync_${targetSessionId}` : "local_ppt_sync_channel";
const syncChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(syncChannelName) : null;
let presenterWindowRef = null;

function broadcastState() {
  if (!syncChannel || isPresentMode) return;
  try {
    syncChannel.postMessage({
      action: "SYNC_STATE",
      sessionId: currentSessionId,
      design: state.design,
      customPalette: state.customPalette,
      fixedOverlays: state.fixedOverlays,
      bgm: state.bgm || null,
      pages: state.pages,
      currentPageIndex: state.currentPageIndex,
      htmlScriptsAllowed: htmlScriptPolicy.allowed,
      fullscreenAnimStep: typeof fullscreenAnimStep !== "undefined" ? fullscreenAnimStep : 0
    });
  } catch (err) {
    console.warn("Sync error:", err);
  }
}

function pushAudioAssetToPresenter(assetId) {
  if (!syncChannel || isPresentMode || !assetId) return;
  const asset = audioAssetStore.get(assetId);
  if (!asset || !asset.dataUrl) return;
  try {
    syncChannel.postMessage({
      action: "SYNC_AUDIO_ASSET",
      sessionId: currentSessionId,
      asset: {
        id: asset.id,
        fileName: asset.fileName,
        mimeType: asset.mimeType || "audio/mpeg",
        size: asset.size,
        dataUrl: asset.dataUrl
      }
    });
  } catch (err) {
    console.warn("Audio asset sync error:", err);
  }
}

const requestedAudioAssetIds = new Set();

function requestMissingAudioAssets() {
  if (!syncChannel || !isPresentMode) return;
  const needed = getReferencedAudioAssetIds();
  const missing = needed.filter((id) => !audioAssetStore.has(id) && !requestedAudioAssetIds.has(id));
  if (!missing.length) return;
  missing.forEach((id) => requestedAudioAssetIds.add(id));
  try {
    syncChannel.postMessage({
      action: "REQUEST_AUDIO_ASSET",
      sessionId: currentSessionId,
      assetIds: missing
    });
  } catch (err) {
    console.warn("Audio asset request error:", err);
  }
}

function broadcastTimerUpdate(timerObj) {
  if (!syncChannel || !timerObj) return;
  try {
    syncChannel.postMessage({
      action: "SYNC_TIMER_FROM_PRESENT",
      sessionId: currentSessionId,
      timerId: timerObj.id,
      mode: timerObj.mode,
      duration: timerObj.duration,
      remainingSeconds: timerObj.remainingSeconds,
      elapsedSeconds: timerObj.elapsedSeconds,
      isRunning: timerObj.isRunning,
      currentRepeat: timerObj.currentRepeat,
      repeatCount: timerObj.repeatCount,
      restSeconds: timerObj.restSeconds,
      inRest: timerObj.inRest,
      restRemainingSeconds: timerObj.restRemainingSeconds,
      timerFontSizeScale: timerObj.timerFontSizeScale
    });
  } catch (err) {
    console.warn("Timer sync error:", err);
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ---------------- HTML 안전 처리 (html-safety.js 연동) ----------------
// 새로 만든 문서·AI 문서는 사용자가 만든 콘텐츠이므로 허용, 불러온 파일은 확인 후 결정한다.
// 발표 창은 편집 창이 SYNC_STATE로 허용 여부를 알려 주기 전까지 스크립트를 실행하지 않는다.
const htmlScriptPolicy = { allowed: !isPresentMode, mode: isPresentMode ? "pending" : "session", fileKey: "", fileLabel: "", signature: "" };

function sanitizeRichHtmlForRender(html) {
  const safety = window.LpptHtmlSafety;
  return safety?.sanitizeRichHtml ? safety.sanitizeRichHtml(html) : escapeHtml(String(html || "").replace(/<[^>]*>/g, ""));
}

function safeSvgColor(value, fallback) {
  const safety = window.LpptHtmlSafety;
  if (safety?.safeColor) return safety.safeColor(value, fallback);
  return /^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : fallback;
}

function resetHtmlScriptPolicy(allowed = true) {
  htmlScriptPolicy.allowed = allowed;
  htmlScriptPolicy.mode = allowed ? "session" : "deny";
  htmlScriptPolicy.fileKey = "";
  htmlScriptPolicy.fileLabel = "";
  htmlScriptPolicy.signature = "";
}

/**
 * 사용자가 직접 만든 문서(session)나 "항상 신뢰"한 문서를 저장하면, 저장 경로도 신뢰 목록에 갱신한다.
 * ("이번만 실행"이나 "실행 안 함"으로 연 문서는 기억하지 않는다.)
 */
function rememberHtmlScriptTrustAfterSave(savedPath) {
  const safety = window.LpptHtmlSafety;
  if (!safety || !savedPath || !htmlScriptPolicy.allowed) return;
  if (htmlScriptPolicy.mode !== "session" && htmlScriptPolicy.mode !== "always") return;
  const info = safety.collectActiveContent(state.pages);
  htmlScriptPolicy.fileKey = savedPath;
  htmlScriptPolicy.fileLabel = savedPath;
  htmlScriptPolicy.signature = info.signature;
  if (info.count) safety.rememberTrust(savedPath, info.signature);
}

/** 불러온 파일의 html-card 스크립트 실행 여부를 결정한다(신뢰 기억 → 없으면 사용자에게 확인). */
async function resolveHtmlScriptPolicyForPages(pages, fileKey, fileLabel) {
  const safety = window.LpptHtmlSafety;
  if (!safety) {
    resetHtmlScriptPolicy(false);
    return false;
  }
  const info = safety.collectActiveContent(pages);
  htmlScriptPolicy.fileKey = String(fileKey || "");
  htmlScriptPolicy.fileLabel = String(fileLabel || fileKey || "");
  htmlScriptPolicy.signature = info.signature;
  if (!info.count) {
    htmlScriptPolicy.allowed = true;
    htmlScriptPolicy.mode = "session";
    return true;
  }
  if (fileKey && safety.isTrusted(fileKey, info.signature)) {
    htmlScriptPolicy.allowed = true;
    htmlScriptPolicy.mode = "always";
    return true;
  }
  const choice = await safety.askScriptTrust({
    fileLabel: htmlScriptPolicy.fileLabel,
    count: info.count,
    cardCount: info.cardCount,
    canRemember: Boolean(fileKey)
  });
  htmlScriptPolicy.allowed = choice === "once" || choice === "always";
  htmlScriptPolicy.mode = choice;
  if (choice === "always") safety.rememberTrust(fileKey, info.signature);
  return htmlScriptPolicy.allowed;
}

/** 차단 배지를 눌렀을 때 다시 묻는다. */
async function reconsiderHtmlScriptTrust() {
  const allowed = await resolveHtmlScriptPolicyForPages(state.pages, htmlScriptPolicy.fileKey, htmlScriptPolicy.fileLabel);
  renderStage();
  broadcastState();
  if (allowed) showSaveToast("✅ HTML 카드 스크립트 실행을 허용했습니다.");
}

const htmlCardScriptWrappers = new Map();
window.__lpptHtmlCardWrappers = htmlCardScriptWrappers;
let htmlCardScriptSeq = 0;

function getHtmlCardScriptHost(objectId) {
  let root = document.getElementById("lpptHtmlScriptHost");
  if (!root) {
    root = document.createElement("div");
    root.id = "lpptHtmlScriptHost";
    root.hidden = true;
    document.body.append(root);
  }
  let host = Array.from(root.children).find((el) => el.dataset.hostFor === String(objectId));
  if (!host) {
    host = document.createElement("div");
    host.dataset.hostFor = String(objectId);
    root.append(host);
  }
  return host;
}

/**
 * html-card 안의 (비활성) <script>를 별도 호스트에서 실행한다.
 * - 원본 <script>는 wrapper 안에 그대로 두어 편집·저장 시 패치 코드가 섭이지 않는다.
 * - document/window.addEventListener 패치는 실행 직후 복원하고, window.onload는 이번 실행에서 지정된 경우에만 호출한다.
 */
function runHtmlCardScripts(wrapper, object) {
  if (!wrapper?.isConnected) return;
  const scripts = Array.from(wrapper.querySelectorAll("script"));
  if (!scripts.length) return;
  const host = getHtmlCardScriptHost(object.id);
  host.replaceChildren();
  // 이전 렌더에서 등록된 참조 정리(분리된 wrapper 누수 방지)
  htmlCardScriptWrappers.forEach((value, key) => {
    if (!value?.isConnected) htmlCardScriptWrappers.delete(key);
  });
  const token = `w${++htmlCardScriptSeq}`;
  htmlCardScriptWrappers.set(token, wrapper);

  const runAt = (index) => {
    if (index >= scripts.length) return;
    const oldScript = scripts[index];
    try {
      const type = (oldScript.getAttribute("type") || "").trim().toLowerCase();
      if (type && !["text/javascript", "application/javascript", "module"].includes(type)) {
        runAt(index + 1);
        return;
      }
      const newScript = document.createElement("script");
      Array.from(oldScript.attributes).forEach((attr) => {
        try { newScript.setAttribute(attr.name, attr.value); } catch (err) {}
      });
      if (oldScript.src) {
        newScript.onload = () => runAt(index + 1);
        newScript.onerror = () => runAt(index + 1);
        host.append(newScript);
        return;
      }
      const code = oldScript.textContent;
      if (code && code.trim()) {
        newScript.textContent = `
(function(wrapper) {
  var __origAddEv = document.addEventListener;
  var __origWinAddEv = window.addEventListener;
  var __prevOnload = window.onload;
  var __ready = document.readyState === 'complete' || document.readyState === 'interactive';
  var __fire = function(target, listener, type) {
    try {
      if (typeof listener === 'function') listener.call(target, new Event(type));
      else if (listener && typeof listener.handleEvent === 'function') listener.handleEvent(new Event(type));
    } catch (e) { console.error(e); }
  };
  document.addEventListener = function(type, listener, options) {
    if ((type === 'DOMContentLoaded' || type === 'load') && __ready) __fire(document, listener, type);
    else __origAddEv.call(document, type, listener, options);
  };
  window.addEventListener = function(type, listener, options) {
    if ((type === 'load' || type === 'DOMContentLoaded') && __ready) __fire(window, listener, type);
    else __origWinAddEv.call(window, type, listener, options);
  };
  try {
${code}
  } catch (err) {
    console.warn("HTML slide script notice:", err);
  } finally {
    document.addEventListener = __origAddEv;
    window.addEventListener = __origWinAddEv;
    if (window.onload !== __prevOnload) {
      var __fn = window.onload;
      window.onload = __prevOnload;
      if (typeof __fn === 'function' && __ready) { try { __fn.call(window, new Event('load')); } catch (e) {} }
    }
  }
})(window.__lpptHtmlCardWrappers && window.__lpptHtmlCardWrappers.get(${JSON.stringify(token)}));
`;
      }
      host.append(newScript);
      runAt(index + 1);
    } catch (err) {
      console.warn("HTML slide script re-hydration warning:", err);
      runAt(index + 1);
    }
  };
  runAt(0);
}

function updateFilePathDisplay() {
  const display = $("#currentFilePathDisplay");
  if (!display) return;
  const fileName = currentProjectFileName || "local-ppt.txt";
  const isFileProtocol = typeof window !== "undefined" && window.location?.protocol === "file:";
  display.classList.toggle("is-file-protocol-warning", isFileProtocol);
  if (isFileProtocol) {
    display.title = "file:// 직접 열기 상태에서는 원본 덮어쓰기 및 폴더 선택 저장을 사용할 수 없습니다. start-local-ppt.cmd로 실행하세요.";
    display.innerHTML = `📁 <strong class="file-name-title">${escapeHtml(fileName)}</strong><span class="file-protocol-warning">⚠️ 직접 저장 불가(file://) — start-local-ppt.cmd 실행 필요</span>`;
    return;
  }
  display.title = "현재 작업 중인 파일 경로 및 파일명";
  const dirPath = currentFolderPath && !currentProjectFileHandle ? (currentFolderPath.endsWith("\\") || currentFolderPath.endsWith("/") ? currentFolderPath : currentFolderPath + "\\") : "";
  if (dirPath) {
    display.innerHTML = `📁 <span class="file-dir-path">${escapeHtml(dirPath)}</span><strong class="file-name-title">${escapeHtml(fileName)}</strong>`;
  } else {
    display.innerHTML = `📁 <strong class="file-name-title">${escapeHtml(fileName)}</strong>`;
  }
}

function updateStageScale() {
  const stageEl = $("#presentationStage") || (typeof stage !== "undefined" ? stage : null);
  if (!stageEl) return 1.0;
  let scale = 1.0;
  const isFullscreen = isPresentMode || Boolean(document.fullscreenElement) || stageEl.classList.contains("is-fullscreen") || document.body.classList.contains("is-fullscreen");
  if (isFullscreen) {
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const scaleW = winW / 1200;
    const scaleH = winH / 675;
    scale = Math.min(scaleW, scaleH);
    stageEl.style.width = "";
    stageEl.style.height = "";
  } else {
    const width = stageEl.clientWidth || 1200;
    scale = width / 1200;
    stageEl.style.width = "";
    stageEl.style.height = "";
  }
  stageEl.style.setProperty("--stage-scale", scale);
  stageEl.style.setProperty("--stage-width", `${stageEl.clientWidth || 1200}px`);
  return scale;
}

function syncCanvasTextInlineScale(text, stageScale = null) {
  if (!text) return;
  const scale = stageScale || updateStageScale() || 1.0;
  // 1. data-base-font-size가 명시된 인라인 커스텀 폰트 요소는 --stage-scale 연산 적용
  text.querySelectorAll("[data-base-font-size]").forEach((child) => {
    const base = parseFloat(child.dataset.baseFontSize) || 28;
    child.style.setProperty("--inline-font-size", `${base}px`);
    child.style.setProperty("font-size", `calc(${base}px * var(--stage-scale, 1))`, "important");
  });
  // 2. data-base-font-size가 없는 span, font, strong, b, mark, p, div, h1-h6, li 등에 브라우저 execCommand나 복사-붙여넣기 등으로
  // 임의 부여된 고정 px 폰트 크기를 제거하여 컨테이너(.canvas-text)의 calc(var(--object-font-size) * var(--stage-scale))을
  // 그대로 상속받도록 처리 (행마다 글자 크기가 달라지거나 편집/전체 화면 불일치 방지)
  text.querySelectorAll("span:not([data-base-font-size]), font:not([data-base-font-size]), strong:not([data-base-font-size]), b:not([data-base-font-size]), mark:not([data-base-font-size]), p:not([data-base-font-size]), div:not([data-base-font-size]), h1:not([data-base-font-size]), h2:not([data-base-font-size]), h3:not([data-base-font-size]), h4:not([data-base-font-size]), h5:not([data-base-font-size]), h6:not([data-base-font-size]), li:not([data-base-font-size])").forEach((child) => {
    child.style.removeProperty("font-size");
  });
}
let tableManagementAxis = "row";
let copiedObjects = [];
let copiedFromPageId = null;
let pasteOffsetCount = 0;
let copiedPage = null;
let copiedPages = [];
let activeEditingTextElement = null;

function selectAllText(editable) {
  if (!editable) return;
  editable.focus();
  try {
    const range = document.createRange();
    range.selectNodeContents(editable);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
  } catch (e) {}
}

function commitActiveTextEditing() {
  const activeTableCell = typeof stage !== "undefined" ? stage?.querySelector(".table-object [contenteditable='true']") : null;
  if (activeTableCell) {
    const tWrapper = activeTableCell.closest(".canvas-object");
    const tObjectId = tWrapper?.dataset.objectId;
    const tPage = typeof currentPage === "function" ? currentPage() : null;
    const tableObj = tPage?.objects?.find((o) => o.id === tObjectId && o.type === "table");
    const r = Number(activeTableCell.dataset.rowIndex);
    const c = Number(activeTableCell.dataset.columnIndex);
    const cellKey = `${r},${c}`;
    if (tableObj && !Number.isNaN(r) && !Number.isNaN(c) && tableObj.cells?.[r]) {
      const isUneditedPlaceholder = r > 0 && tableObj.cells[r][c] === "내용" && !tableObj.userEditedCells?.[cellKey];
      const nextVal = activeTableCell.innerText.replace(/\r\n/g, "\n").trim();
      const rawHtml = activeTableCell.innerHTML.trim();
      const hasHtml = Boolean(nextVal && /<[a-z][\s\S]*>/i.test(rawHtml));
      if (!isUneditedPlaceholder || nextVal !== "내용" || hasHtml) {
        tableObj.cells[r][c] = nextVal;
        tableObj.userEditedCells = tableObj.userEditedCells || {};
        tableObj.userEditedCells[cellKey] = true;
        tableObj.cellHtml = tableObj.cellHtml || {};
        if (hasHtml) {
          tableObj.cellHtml[cellKey] = rawHtml;
        } else {
          delete tableObj.cellHtml[cellKey];
        }
        activeTableCell.classList.remove("is-default-placeholder");
      }
      if (!hasHtml) {
        activeTableCell.textContent = tableObj.cells[r][c];
      }
    }
    activeTableCell.contentEditable = "false";
    if (activeEditingTextElement === activeTableCell) {
      activeEditingTextElement = null;
    }
  }

  if (!activeEditingTextElement) return;
  const text = activeEditingTextElement;
  const wrapper = text.closest(".canvas-object");
  const objectId = wrapper?.dataset.objectId;
  const page = typeof currentPage === "function" ? currentPage() : null;
  const object = page?.objects?.find((o) => o.id === objectId);
  if (object) {
    if (object.isSignature || object.signatureId) {
      const htmlWrapper = wrapper?.querySelector(".html-content-wrapper");
      if (htmlWrapper) {
        object.htmlContent = htmlWrapper.innerHTML;
      }
    } else if (object.type !== "table") {
      const rawText = text.innerText.replace(/\r\n/g, "\n").replace(/\n+$/, "");
      const trimmed = text.innerText.trim();
      if (trimmed) {
        object.text = rawText;
        object.isUserEdited = true;
        syncCanvasTextInlineScale(text);
        const rawHtml = text.innerHTML.trim();
        if (/<[a-z][\s\S]*>/i.test(rawHtml)) {
          object.html = rawHtml;
        } else {
          delete object.html;
        }
      }
    }
  }
  if (text.isContentEditable) {
    text.contentEditable = "false";
  }
  wrapper?.classList?.remove("is-editing");
  activeEditingTextElement = null;
}

function defaultFixedOverlays() {
  return {
    applyToTitle: false,
    tl: { text: "", size: "13px", weight: "700" },
    tc: { text: "", size: "13px", weight: "700" },
    tr: { text: "", size: "13px", weight: "700" },
    bl: { text: "", size: "13px", weight: "700" },
    bc: { text: "", size: "13px", weight: "700" },
    br: { text: "", size: "13px", weight: "700" }
  };
}

const state = {
  design: "bauhaus",
  customPalette: null,
  fixedOverlays: defaultFixedOverlays(),
  bgm: null,
  pages: [createCoverPage()],
  currentPageIndex: 0,
  selectedPageIndices: new Set([0]),
  pageSelectionAnchor: 0,
  selectedIds: new Set(),
  activeTextObjectId: null,
  guides: [],
  history: [],
  redoStack: []
};

// ============================================================================
// 배경음악 (BGM) 오디오 에셋 풀 · MP3 검증 · 2채널 우선순위 재생 엔진
// ============================================================================
const MAX_BGM_FILE_BYTES = 25 * 1024 * 1024; // 단일 MP3 최대 25MB
const MAX_TOTAL_BGM_BYTES = 80 * 1024 * 1024; // 프로젝트 합산 최대 80MB
const audioAssetStore = new Map();

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function dataUrlToBlob(dataUrl) {
  const str = String(dataUrl || "");
  const commaIdx = str.indexOf(",");
  if (commaIdx < 0) return null;
  const header = str.slice(0, commaIdx);
  const base64 = str.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch ? mimeMatch[1] : "audio/mpeg";
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function registerAudioAsset(asset) {
  if (!asset || !asset.id || !asset.dataUrl) return null;
  const existing = audioAssetStore.get(asset.id);
  if (existing && existing.dataUrl === asset.dataUrl && existing.objectUrl) {
    return existing;
  }
  if (existing && existing.objectUrl) {
    try { URL.revokeObjectURL(existing.objectUrl); } catch {}
  }
  let objectUrl = "";
  try {
    const blob = dataUrlToBlob(asset.dataUrl);
    if (blob) objectUrl = URL.createObjectURL(blob);
  } catch (err) {
    console.warn("Audio Blob URL 생성 실패:", err);
  }
  const entry = {
    id: String(asset.id),
    fileName: String(asset.fileName || "bgm.mp3"),
    mimeType: String(asset.mimeType || "audio/mpeg"),
    size: Number(asset.size) || 0,
    dataUrl: String(asset.dataUrl),
    objectUrl: objectUrl || String(asset.dataUrl)
  };
  audioAssetStore.set(entry.id, entry);
  return entry;
}

function clearAudioAssetStore() {
  audioAssetStore.forEach((entry) => {
    if (entry?.objectUrl && entry.objectUrl.startsWith("blob:")) {
      try { URL.revokeObjectURL(entry.objectUrl); } catch {}
    }
  });
  audioAssetStore.clear();
  if (typeof requestedAudioAssetIds !== "undefined") {
    requestedAudioAssetIds.clear();
  }
}

function sanitizeBgmConfig(raw, isSlide = false) {
  if (!raw || typeof raw !== "object") return null;
  const hasAsset = Boolean(raw.assetId && typeof raw.assetId === "string");
  const muteGlobal = Boolean(raw.muteGlobal);
  if (!hasAsset && !(isSlide && muteGlobal)) return null;
  const cfg = {
    assetId: hasAsset ? String(raw.assetId) : "",
    fileName: hasAsset ? String(raw.fileName || "bgm.mp3") : "",
    size: hasAsset ? Math.max(0, Number(raw.size) || 0) : 0,
    volume: clamp(0, Number.isFinite(Number(raw.volume)) ? Number(raw.volume) : (isSlide ? 0.85 : 0.7), 1),
    loop: raw.loop !== false,
    enabled: raw.enabled !== false
  };
  if (isSlide) cfg.muteGlobal = muteGlobal;
  return cfg;
}

function getReferencedAudioAssetIds() {
  const ids = new Set();
  if (state.bgm?.assetId) ids.add(state.bgm.assetId);
  if (Array.isArray(state.pages)) {
    state.pages.forEach((page) => {
      if (page?.bgm?.assetId) ids.add(page.bgm.assetId);
    });
  }
  return Array.from(ids);
}

function getTotalReferencedAudioBytes(excludeAssetId = null) {
  let total = 0;
  getReferencedAudioAssetIds().forEach((id) => {
    if (excludeAssetId && id === excludeAssetId) return;
    const entry = audioAssetStore.get(id);
    if (entry) total += Number(entry.size) || 0;
  });
  return total;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("파일을 읽을 수 없습니다."));
    reader.readAsDataURL(file);
  });
}

async function validateMp3File(file) {
  if (!file) throw new Error("선택된 파일이 없습니다.");
  const name = String(file.name || "");
  if (!/\.mp3$/i.test(name)) {
    throw new Error("MP3(.mp3) 형식의 오디오 파일만 추가할 수 있습니다.");
  }
  const mime = String(file.type || "").toLowerCase();
  if (mime && mime !== "audio/mpeg" && mime !== "audio/mp3" && mime !== "audio/x-mp3") {
    throw new Error(`지원되지 않는 오디오 형식(${mime})입니다. MP3 파일을 선택해 주세요.`);
  }
  if (file.size <= 0) {
    throw new Error("빈 파일은 추가할 수 없습니다.");
  }
  if (file.size > MAX_BGM_FILE_BYTES) {
    throw new Error(`단일 MP3 파일은 최대 ${formatBytes(MAX_BGM_FILE_BYTES)}까지 지원합니다. (현재: ${formatBytes(file.size)})`);
  }
  const headerBuffer = await file.slice(0, 4).arrayBuffer();
  const bytes = new Uint8Array(headerBuffer);
  const isId3 = bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegFrame = bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (!isId3 && !isMpegFrame) {
    throw new Error("유효한 MP3 오디오 파일 헤더가 확인되지 않았습니다. 정상적인 MP3 파일을 선택해 주세요.");
  }
  return true;
}

const bgmController = {
  globalAudio: typeof Audio !== "undefined" ? new Audio() : null,
  slideAudio: typeof Audio !== "undefined" ? new Audio() : null,
  previewAudio: typeof Audio !== "undefined" ? new Audio() : null,
  globalAssetId: null,
  slideAssetId: null,
  activeTrack: "none", // "none" | "global" | "slide"
  activeFileName: "",
  lastSlidePageId: null,
  isPresentationActive: false,
  isMuted: false,
  userPausedInPresent: false,
  autoplayBlocked: false,
  previewScope: null, // "global" | "slide" | null
  transitionToken: 0,
  fadeRafs: new WeakMap(),
  unlockBound: false,

  init() {
    if (this.previewAudio) {
      this.previewAudio.addEventListener("ended", () => {
        this.previewScope = null;
        if (typeof renderBgmControls === "function") renderBgmControls();
      });
    }
    if (this.globalAudio) this.globalAudio.preload = "auto";
    if (this.slideAudio) this.slideAudio.preload = "auto";
  },

  cancelFade(audioEl) {
    if (!audioEl) return;
    const rafId = this.fadeRafs.get(audioEl);
    if (rafId) {
      cancelAnimationFrame(rafId);
      this.fadeRafs.delete(audioEl);
    }
  },

  fadeVolume(audioEl, targetVolume, durationMs, token, onDone) {
    if (!audioEl) {
      if (onDone) onDone();
      return;
    }
    this.cancelFade(audioEl);
    const startVol = Number.isFinite(audioEl.volume) ? audioEl.volume : 0;
    const endVol = clamp(0, Number(targetVolume) || 0, 1);
    if (durationMs <= 0 || Math.abs(endVol - startVol) < 0.01) {
      audioEl.volume = endVol;
      if (onDone) onDone();
      return;
    }
    const startTime = performance.now();
    const step = (now) => {
      if (token !== this.transitionToken) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      audioEl.volume = clamp(0, startVol + (endVol - startVol) * t, 1);
      if (t < 1) {
        this.fadeRafs.set(audioEl, requestAnimationFrame(step));
      } else {
        this.fadeRafs.delete(audioEl);
        if (onDone) onDone();
      }
    };
    this.fadeRafs.set(audioEl, requestAnimationFrame(step));
  },

  bindAutoplayUnlock() {
    if (this.unlockBound) return;
    this.unlockBound = true;
    const unlock = () => {
      this.unlockBound = false;
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      if (this.isPresentationActive && this.autoplayBlocked) {
        this.autoplayBlocked = false;
        this.syncForPresentation();
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
  },

  safePlay(audioEl, token) {
    if (!audioEl) return Promise.resolve(false);
    const promise = audioEl.play();
    if (!promise || typeof promise.then !== "function") return Promise.resolve(true);
    return promise.then(() => {
      if (token === this.transitionToken) {
        this.autoplayBlocked = false;
        if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
      }
      return true;
    }).catch((err) => {
      if (err?.name === "NotAllowedError" && token === this.transitionToken) {
        this.autoplayBlocked = true;
        this.bindAutoplayUnlock();
        if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
      }
      return false;
    });
  },

  togglePreview(scope) {
    if (!this.previewAudio) return;
    if (this.previewScope === scope) {
      this.stopPreview();
      return;
    }
    const page = currentPage();
    const cfg = scope === "slide" ? page?.bgm : state.bgm;
    if (!cfg || !cfg.assetId) return;
    const asset = audioAssetStore.get(cfg.assetId);
    if (!asset?.objectUrl) {
      showSaveToast("⚠️ 오디오 파일을 찾을 수 없습니다. MP3를 다시 선택해 주세요.");
      return;
    }
    this.stopPreview();
    this.previewAudio.src = asset.objectUrl;
    this.previewAudio.currentTime = 0;
    this.previewAudio.loop = cfg.loop !== false;
    this.previewAudio.volume = clamp(0, cfg.volume ?? (scope === "slide" ? 0.85 : 0.7), 1);
    this.previewScope = scope;
    this.previewAudio.play().catch((err) => {
      this.previewScope = null;
      showSaveToast(`⚠️ 미리듣기 재생 실패: ${err.message || "브라우저 정책 차단"}`);
      if (typeof renderBgmControls === "function") renderBgmControls();
    });
    if (typeof renderBgmControls === "function") renderBgmControls();
  },

  stopPreview() {
    if (this.previewAudio) {
      try {
        this.previewAudio.pause();
        this.previewAudio.currentTime = 0;
      } catch {}
    }
    this.previewScope = null;
    if (typeof renderBgmControls === "function") renderBgmControls();
  },

  enterPresentation() {
    this.stopPreview();
    this.userPausedInPresent = false;
    this.autoplayBlocked = false;
    this.lastSlidePageId = null;
    if (this.globalAudio) {
      this.cancelFade(this.globalAudio);
      try {
        this.globalAudio.pause();
        this.globalAudio.currentTime = 0;
      } catch {}
    }
    if (this.slideAudio) {
      this.cancelFade(this.slideAudio);
      try {
        this.slideAudio.pause();
        this.slideAudio.currentTime = 0;
      } catch {}
    }
    this.globalAssetId = null;
    this.slideAssetId = null;
    this.isPresentationActive = true;
    this.syncForPresentation();
  },

  exitPresentation() {
    this.isPresentationActive = false;
    this.transitionToken += 1;
    this.userPausedInPresent = false;
    this.autoplayBlocked = false;
    this.activeTrack = "none";
    this.activeFileName = "";
    this.lastSlidePageId = null;
    if (this.globalAudio) {
      this.cancelFade(this.globalAudio);
      try {
        this.globalAudio.pause();
        this.globalAudio.currentTime = 0;
      } catch {}
    }
    if (this.slideAudio) {
      this.cancelFade(this.slideAudio);
      try {
        this.slideAudio.pause();
        this.slideAudio.currentTime = 0;
      } catch {}
    }
    this.globalAssetId = null;
    this.slideAssetId = null;
    if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
  },

  stopAll() {
    this.stopPreview();
    this.exitPresentation();
  },

  syncForPresentation() {
    if (!this.isPresentationActive || !this.globalAudio || !this.slideAudio) return;
    // 이중 창 발표 중에는 편집 창에서 소리가 중복(에코) 재생되지 않도록 차단
    if (!isPresentMode && presenterWindowRef && !presenterWindowRef.closed) {
      try {
        this.globalAudio.pause();
        this.slideAudio.pause();
      } catch {}
      this.activeTrack = "none";
      if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
      return;
    }

    const token = ++this.transitionToken;
    const FADE_MS = 250;
    const page = currentPage();
    const slideBgm = page?.bgm || null;
    const globalBgm = state.bgm || null;
    const slideAsset = (slideBgm?.enabled !== false && slideBgm?.assetId) ? audioAssetStore.get(slideBgm.assetId) : null;
    const globalAsset = (globalBgm?.enabled !== false && globalBgm?.assetId) ? audioAssetStore.get(globalBgm.assetId) : null;
    const muteGlobal = Boolean(slideBgm?.muteGlobal);

    // Case A: 현재 슬라이드 BGM이 유효함 (최우선 재생 + 전체 BGM 일시정지/위치 보존)
    if (slideAsset && slideAsset.objectUrl) {
      if (!this.globalAudio.paused) {
        this.fadeVolume(this.globalAudio, 0, FADE_MS, token, () => {
          if (token === this.transitionToken) {
            try { this.globalAudio.pause(); } catch {}
          }
        });
      }
      const targetVol = this.isMuted ? 0 : clamp(0, slideBgm.volume ?? 0.85, 1);
      const isNewSlideOrAsset = page.id !== this.lastSlidePageId || this.slideAssetId !== slideBgm.assetId;
      this.slideAudio.loop = slideBgm.loop !== false;

      if (isNewSlideOrAsset) {
        if (this.slideAssetId !== slideBgm.assetId) {
          this.slideAudio.src = slideAsset.objectUrl;
          this.slideAssetId = slideBgm.assetId;
        }
        try { this.slideAudio.currentTime = 0; } catch {}
        this.slideAudio.volume = 0;
        if (!this.userPausedInPresent) {
          this.safePlay(this.slideAudio, token).then((ok) => {
            if (ok && token === this.transitionToken) {
              this.fadeVolume(this.slideAudio, targetVol, FADE_MS, token);
            }
          });
        }
      } else if (!this.userPausedInPresent) {
        if (this.slideAudio.paused && !(this.slideAudio.loop === false && this.slideAudio.ended)) {
          this.slideAudio.volume = 0;
          this.safePlay(this.slideAudio, token).then((ok) => {
            if (ok && token === this.transitionToken) {
              this.fadeVolume(this.slideAudio, targetVol, FADE_MS, token);
            }
          });
        } else if (!this.slideAudio.paused) {
          this.fadeVolume(this.slideAudio, targetVol, 120, token);
        }
      }

      this.activeTrack = "slide";
      this.activeFileName = slideBgm.fileName || slideAsset.fileName || "슬라이드 BGM";
      this.lastSlidePageId = page.id;
    } else if (muteGlobal) {
      // Case B: 슬라이드 BGM 없음 + 전체 BGM 일시 무음 체크 (위치 보존 후 정지)
      this.cancelFade(this.slideAudio);
      try {
        this.slideAudio.pause();
        this.slideAudio.currentTime = 0;
      } catch {}
      this.slideAssetId = null;

      if (!this.globalAudio.paused) {
        this.fadeVolume(this.globalAudio, 0, FADE_MS, token, () => {
          if (token === this.transitionToken) {
            try { this.globalAudio.pause(); } catch {}
          }
        });
      }
      this.activeTrack = "none";
      this.activeFileName = "";
      this.lastSlidePageId = page?.id || null;
    } else if (globalAsset && globalAsset.objectUrl) {
      // Case C: 전체 BGM 재생 (이전 슬라이드 BGM 정지·초기화 후, 전체 BGM은 멈췄던 위치에서 이어서 재생)
      if (!this.slideAudio.paused) {
        this.fadeVolume(this.slideAudio, 0, FADE_MS, token, () => {
          if (token === this.transitionToken) {
            try {
              this.slideAudio.pause();
              this.slideAudio.currentTime = 0;
            } catch {}
          }
        });
      } else {
        this.cancelFade(this.slideAudio);
        try { this.slideAudio.currentTime = 0; } catch {}
      }
      this.slideAssetId = null;

      const targetVol = this.isMuted ? 0 : clamp(0, globalBgm.volume ?? 0.7, 1);
      this.globalAudio.loop = globalBgm.loop !== false;
      if (this.globalAssetId !== globalBgm.assetId) {
        this.globalAudio.src = globalAsset.objectUrl;
        try { this.globalAudio.currentTime = 0; } catch {}
        this.globalAssetId = globalBgm.assetId;
      }

      if (!this.userPausedInPresent) {
        if (this.globalAudio.paused && !(this.globalAudio.loop === false && this.globalAudio.ended)) {
          this.globalAudio.volume = 0;
          this.safePlay(this.globalAudio, token).then((ok) => {
            if (ok && token === this.transitionToken) {
              this.fadeVolume(this.globalAudio, targetVol, FADE_MS, token);
            }
          });
        } else if (!this.globalAudio.paused) {
          this.fadeVolume(this.globalAudio, targetVol, 120, token);
        }
      }

      this.activeTrack = "global";
      this.activeFileName = globalBgm.fileName || globalAsset.fileName || "전체 BGM";
      this.lastSlidePageId = page?.id || null;
    } else {
      // Case D: 재생할 BGM 없음
      this.cancelFade(this.slideAudio);
      this.cancelFade(this.globalAudio);
      try {
        this.slideAudio.pause();
        this.slideAudio.currentTime = 0;
        this.globalAudio.pause();
        this.globalAudio.currentTime = 0;
      } catch {}
      this.slideAssetId = null;
      this.activeTrack = "none";
      this.activeFileName = "";
      this.lastSlidePageId = page?.id || null;
    }

    if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
  },

  getActiveAudioElement() {
    if (this.activeTrack === "slide") return this.slideAudio;
    if (this.activeTrack === "global") return this.globalAudio;
    return null;
  },

  togglePresentPlayPause() {
    if (this.autoplayBlocked) {
      this.autoplayBlocked = false;
      this.userPausedInPresent = false;
      this.syncForPresentation();
      return;
    }
    const audioEl = this.getActiveAudioElement();
    if (!audioEl) return;
    if (this.userPausedInPresent || audioEl.paused) {
      this.userPausedInPresent = false;
      this.syncForPresentation();
    } else {
      this.userPausedInPresent = true;
      this.cancelFade(audioEl);
      try { audioEl.pause(); } catch {}
      if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
    }
  },

  togglePresentMute() {
    this.isMuted = !this.isMuted;
    const audioEl = this.getActiveAudioElement();
    if (audioEl) {
      const cfg = this.activeTrack === "slide" ? currentPage()?.bgm : state.bgm;
      const baseVol = clamp(0, cfg?.volume ?? (this.activeTrack === "slide" ? 0.85 : 0.7), 1);
      this.cancelFade(audioEl);
      audioEl.volume = this.isMuted ? 0 : baseVol;
    }
    if (typeof renderPresentBgmOverlay === "function") renderPresentBgmOverlay();
  },

  setPresentVolume(val) {
    const vol = clamp(0, Number(val) || 0, 1);
    if (this.activeTrack === "slide" && currentPage()?.bgm) {
      currentPage().bgm.volume = vol;
    } else if (this.activeTrack === "global" && state.bgm) {
      state.bgm.volume = vol;
    }
    if (vol > 0 && this.isMuted) this.isMuted = false;
    const audioEl = this.getActiveAudioElement();
    if (audioEl) {
      this.cancelFade(audioEl);
      audioEl.volume = this.isMuted ? 0 : vol;
    }
    if (typeof renderBgmControls === "function") renderBgmControls();
    // 슬라이더를 드래그하는 중에는 오버레이 전체를 다시 그리지 않고 음소거 아이콘만 갱신한다
    // (innerHTML로 다시 만들면 잡고 있던 슬라이더가 사라져 드래그가 끊긴다).
    const overlay = typeof stage !== "undefined" && stage ? stage.querySelector("#bgmPresentControl") : null;
    const muteBtn = overlay?.querySelector("[data-bgm-action='mute']");
    if (muteBtn && overlay.querySelector(".bgm-present-volume")) {
      muteBtn.textContent = this.isMuted ? "🔇" : "🔊";
    } else if (typeof renderPresentBgmOverlay === "function") {
      renderPresentBgmOverlay();
    }
  }
};

bgmController.init();

function renderPresentBgmOverlay() {
  if (typeof stage === "undefined" || !stage) return;
  const isFs = document.fullscreenElement === stage || document.fullscreenElement === document.documentElement || isPresentMode;
  const existing = stage.querySelector("#bgmPresentControl");
  const hasAnyBgm = Boolean(bgmController.activeTrack !== "none" || bgmController.autoplayBlocked || state.bgm?.assetId || currentPage()?.bgm?.assetId);
  if (!isFs || !hasAnyBgm) {
    if (existing) existing.remove();
    return;
  }

  let ctrl = existing;
  if (!ctrl) {
    ctrl = document.createElement("div");
    ctrl.id = "bgmPresentControl";
    ctrl.className = "bgm-present-control";
    ctrl.addEventListener("click", (e) => e.stopPropagation());
    ctrl.addEventListener("pointerdown", (e) => e.stopPropagation());
    stage.append(ctrl);
  }

  ctrl.classList.toggle("is-autoplay-blocked", bgmController.autoplayBlocked);

  if (bgmController.autoplayBlocked) {
    ctrl.innerHTML = `<button type="button" class="bgm-present-btn" data-bgm-action="unlock">🔊 배경음악 재생 시작</button>`;
    ctrl.querySelector("[data-bgm-action='unlock']")?.addEventListener("click", (e) => {
      e.stopPropagation();
      bgmController.togglePresentPlayPause();
    });
    return;
  }

  if (bgmController.activeTrack === "none") {
    ctrl.innerHTML = `<span class="bgm-present-track">🔇 이 슬라이드 무음</span>`;
    return;
  }

  const icon = bgmController.activeTrack === "slide" ? "🎵" : "🎼";
  const prefix = bgmController.activeTrack === "slide" ? "슬라이드" : "전체";
  const audioEl = bgmController.getActiveAudioElement();
  const isPaused = bgmController.userPausedInPresent || !audioEl || audioEl.paused;
  const cfg = bgmController.activeTrack === "slide" ? currentPage()?.bgm : state.bgm;
  const volPct = Math.round(clamp(0, cfg?.volume ?? 0.7, 1) * 100);

  ctrl.innerHTML = `
    <span class="bgm-present-track" title="${escapeHtml(bgmController.activeFileName)}">${icon} ${prefix} · ${escapeHtml(bgmController.activeFileName)}</span>
    <button type="button" class="bgm-present-btn" data-bgm-action="toggle" title="재생/일시정지">${isPaused ? "▶" : "⏸"}</button>
    <button type="button" class="bgm-present-btn" data-bgm-action="mute" title="음소거">${bgmController.isMuted ? "🔇" : "🔊"}</button>
    <input type="range" class="bgm-present-volume" min="0" max="100" step="1" value="${bgmController.isMuted ? 0 : volPct}" aria-label="배경음악 볼륨">
  `;

  ctrl.querySelector("[data-bgm-action='toggle']")?.addEventListener("click", (e) => {
    e.stopPropagation();
    bgmController.togglePresentPlayPause();
  });
  ctrl.querySelector("[data-bgm-action='mute']")?.addEventListener("click", (e) => {
    e.stopPropagation();
    bgmController.togglePresentMute();
  });
  const volInput = ctrl.querySelector(".bgm-present-volume");
  if (volInput) {
    volInput.addEventListener("input", (e) => {
      e.stopPropagation();
      bgmController.setPresentVolume((Number(e.target.value) || 0) / 100);
    });
    volInput.addEventListener("click", (e) => e.stopPropagation());
  }
}

function renderBgmControls() {
  const badge = $("#bgmStatusBadge");
  const page = typeof currentPage === "function" ? currentPage() : null;
  const slideBgm = page?.bgm || null;
  const globalBgm = state.bgm || null;
  const hasGlobal = Boolean(globalBgm?.assetId);
  const hasSlide = Boolean(slideBgm?.assetId);
  const activeSlide = Boolean(hasSlide && slideBgm.enabled !== false && audioAssetStore.has(slideBgm.assetId));
  const activeGlobal = Boolean(hasGlobal && globalBgm.enabled !== false && audioAssetStore.has(globalBgm.assetId));

  if (badge) {
    badge.classList.remove("is-slide", "is-global", "is-muted");
    if (activeSlide) {
      badge.textContent = "🎵 슬라이드 우선";
      badge.classList.add("is-slide");
    } else if (slideBgm?.muteGlobal) {
      badge.textContent = "🔇 이 장 무음";
      badge.classList.add("is-muted");
    } else if (activeGlobal) {
      badge.textContent = "🎼 전체 BGM";
      badge.classList.add("is-global");
    } else {
      badge.textContent = "🔇 없음";
      badge.classList.add("is-muted");
    }
  }

  // 전체 BGM 카드 UI
  const gName = $("#globalBgmFileName");
  const gControls = $("#globalBgmControls");
  const gPreview = $("#globalBgmPreviewBtn");
  const gRemove = $("#globalBgmRemoveBtn");
  const gVol = $("#globalBgmVolume");
  const gVolVal = $("#globalBgmVolumeVal");
  const gLoop = $("#globalBgmLoop");
  const gEnabled = $("#globalBgmEnabled");
  if (gName) {
    if (hasGlobal) {
      gName.textContent = `${globalBgm.fileName || "bgm.mp3"} (${formatBytes(globalBgm.size)})`;
      gName.title = gName.textContent;
      gName.classList.add("has-file");
    } else {
      gName.textContent = "선택된 MP3 파일 없음";
      gName.title = "";
      gName.classList.remove("has-file");
    }
  }
  if (gControls) gControls.hidden = !hasGlobal;
  if (gRemove) gRemove.hidden = !hasGlobal;
  if (gPreview) {
    const isPlayingG = bgmController.previewScope === "global";
    gPreview.disabled = !hasGlobal;
    gPreview.classList.toggle("is-playing", isPlayingG);
    gPreview.textContent = isPlayingG ? "⏹ 정지" : "▶ 미리듣기";
  }
  if (hasGlobal) {
    const pct = Math.round(clamp(0, globalBgm.volume ?? 0.7, 1) * 100);
    if (gVol && document.activeElement !== gVol) gVol.value = String(pct);
    if (gVolVal) gVolVal.textContent = `${pct}%`;
    if (gLoop) gLoop.checked = globalBgm.loop !== false;
    if (gEnabled) gEnabled.checked = globalBgm.enabled !== false;
  }

  // 현재 슬라이드 BGM 카드 UI
  const sHeading = $("#slideBgmHeading");
  if (sHeading) {
    const pageNum = String((state.currentPageIndex || 0) + 1).padStart(2, "0");
    sHeading.textContent = `🎵 현재 슬라이드 (PAGE ${pageNum})`;
  }
  const sName = $("#slideBgmFileName");
  const sControls = $("#slideBgmControls");
  const sPreview = $("#slideBgmPreviewBtn");
  const sRemove = $("#slideBgmRemoveBtn");
  const sVol = $("#slideBgmVolume");
  const sVolVal = $("#slideBgmVolumeVal");
  const sLoop = $("#slideBgmLoop");
  const sEnabled = $("#slideBgmEnabled");
  const sMuteGlobal = $("#slideBgmMuteGlobal");
  if (sName) {
    if (hasSlide) {
      sName.textContent = `${slideBgm.fileName || "slide-bgm.mp3"} (${formatBytes(slideBgm.size)})`;
      sName.title = sName.textContent;
      sName.classList.add("has-file");
    } else {
      sName.textContent = "선택된 MP3 파일 없음";
      sName.title = "";
      sName.classList.remove("has-file");
    }
  }
  if (sControls) sControls.hidden = !hasSlide;
  if (sRemove) sRemove.hidden = !hasSlide;
  if (sPreview) {
    const isPlayingS = bgmController.previewScope === "slide";
    sPreview.disabled = !hasSlide;
    sPreview.classList.toggle("is-playing", isPlayingS);
    sPreview.textContent = isPlayingS ? "⏹ 정지" : "▶ 미리듣기";
  }
  if (hasSlide) {
    const pct = Math.round(clamp(0, slideBgm.volume ?? 0.85, 1) * 100);
    if (sVol && document.activeElement !== sVol) sVol.value = String(pct);
    if (sVolVal) sVolVal.textContent = `${pct}%`;
    if (sLoop) sLoop.checked = slideBgm.loop !== false;
    if (sEnabled) sEnabled.checked = slideBgm.enabled !== false;
  }
  if (sMuteGlobal) {
    sMuteGlobal.checked = Boolean(slideBgm?.muteGlobal);
  }
}

function getSelectedPageIndices() {
  if (!state.selectedPageIndices || !(state.selectedPageIndices instanceof Set)) {
    state.selectedPageIndices = new Set([typeof state.currentPageIndex === "number" ? state.currentPageIndex : 0]);
  }
  const maxIdx = Math.max(0, (state.pages?.length || 1) - 1);
  const valid = [...state.selectedPageIndices]
    .filter((idx) => typeof idx === "number" && !isNaN(idx) && idx >= 0 && idx <= maxIdx)
    .sort((a, b) => a - b);
  if (valid.length === 0) {
    const fallback = Math.max(0, Math.min(typeof state.currentPageIndex === "number" ? state.currentPageIndex : 0, maxIdx));
    state.selectedPageIndices = new Set([fallback]);
    state.currentPageIndex = fallback;
    state.pageSelectionAnchor = fallback;
    return [fallback];
  }
  return valid;
}

function syncSelectedPageIndices() {
  getSelectedPageIndices();
}

function normalizeHexColor(input, fallback = "#2563eb") {
  const raw = String(input || "").trim();
  const rgbMatch = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toH = (v) => clamp(0, Number(v), 255).toString(16).padStart(2, "0");
    return `#${toH(rgbMatch[1])}${toH(rgbMatch[2])}${toH(rgbMatch[3])}`;
  }
  if (!raw.startsWith("#")) return fallback;
  let hex = raw.slice(1);
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  if (hex.length === 8) hex = hex.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return `#${hex.toLowerCase()}`;
}

function relativeLuminance(hex) {
  const clean = normalizeHexColor(hex, "#ffffff").slice(1);
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const r = lin(parseInt(clean.slice(0, 2), 16));
  const g = lin(parseInt(clean.slice(2, 4), 16));
  const b = lin(parseInt(clean.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function pickReadableInk(bgHex) {
  const dark = "#0f172a";
  const light = "#ffffff";
  return getContrastRatio(bgHex, light) >= getContrastRatio(bgHex, dark) ? light : dark;
}

function pickVisibleAccent(palette, bgHex, fallbackInk) {
  const bg = normalizeHexColor(bgHex, "#ffffff");
  const candidates = Array.isArray(palette) ? palette : [];
  for (const raw of candidates) {
    const hex = normalizeHexColor(raw, "");
    if (hex && getContrastRatio(hex, bg) >= 2.5) return hex;
  }
  return normalizeHexColor(fallbackInk, "#0f172a");
}

function adjustHexLightness(hex, targetL) {
  const clean = normalizeHexColor(hex, "#2563eb").slice(1);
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
  const ll = clamp(0, targetL, 100) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = ll - c / 2;
  let nr = 0, ng = 0, nb = 0;
  const hh = h * 360;
  if (hh < 60) { nr = c; ng = x; }
  else if (hh < 120) { nr = x; ng = c; }
  else if (hh < 180) { ng = c; nb = x; }
  else if (hh < 240) { ng = x; nb = c; }
  else if (hh < 300) { nr = x; nb = c; }
  else { nr = c; nb = x; }
  const toH = (v) => clamp(0, Math.round((v + m) * 255), 255).toString(16).padStart(2, "0");
  return `#${toH(nr)}${toH(ng)}${toH(nb)}`;
}

function ensureVisibleOnLight(hex, fallback = "#334155") {
  const norm = normalizeHexColor(hex, fallback);
  if (getContrastRatio(norm, "#f8fafc") >= 2.2) return norm;
  // 밝은 노랑/크림/흰색 썸네일 색상이 묻히지 않도록 색상(hue)을 유지한 채 명도를 낮춘다.
  for (let l = 48; l >= 20; l -= 6) {
    const darker = adjustHexLightness(norm, l);
    if (getContrastRatio(darker, "#f8fafc") >= 2.6) return darker;
  }
  return fallback;
}

const SHARP_DESIGN_IDS = new Set([
  "brutal", "controlled-brutal", "functional-bauhaus",
  "8-bit-orbit", "retro-windows", "block-frame", "bold-poster", "peoples-platform",
  "broadside", "studio", "raw-grid", "neo-grid-bold",
  "swiss", "swiss-grid", "biennale-yellow", "cobalt-grid"
]);

const DESIGN_CUSTOM_INK = {
  "cobalt-grid": "#1F2BE0"
};

function getResolvedStageTheme() {
  const designId = state.design || "bauhaus";
  const designMeta = designs[designId] || window.PptDesigns?.[designId] || {};
  const [rawC1, rawC2, rawC3] = getCurrentPalette();
  const c1 = normalizeHexColor(rawC1, "#e11d48");
  const c2 = normalizeHexColor(rawC2, "#2563eb");
  const c3 = normalizeHexColor(rawC3, "#f59e0b");
  const slideBg = normalizeHexColor(designMeta.slideBg || "#ffffff", "#ffffff");
  const cleanBg = slideBg.slice(1);
  const r = parseInt(cleanBg.slice(0, 2), 16) || 0;
  const g = parseInt(cleanBg.slice(2, 4), 16) || 0;
  const b = parseInt(cleanBg.slice(4, 6), 16) || 0;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const isDark = typeof designMeta.isDark === "boolean" ? designMeta.isDark : lum < 115;
  const inkHex = DESIGN_CUSTOM_INK[designId] || (isDark ? "#f8fafc" : "#151515");
  const mutedHex = isDark ? "#cbd5e1" : "#475569";
  const accentVisible = pickVisibleAccent([c1, c2, c3], slideBg, inkHex);
  const titleFont = designMeta.kt ? `'${designMeta.kt}', 'Pretendard', sans-serif` : "'Pretendard', 'Malgun Gothic', sans-serif";
  const bodyFont = designMeta.kb ? `'${designMeta.kb}', 'Pretendard', sans-serif` : "'Pretendard', 'Malgun Gothic', sans-serif";
  const isSharp = SHARP_DESIGN_IDS.has(designId);
  return {
    designId,
    slideBg,
    isDark,
    ink: inkHex,
    inkHex,
    muted: isDark ? "rgba(248, 250, 252, 0.72)" : "rgba(15, 23, 42, 0.65)",
    mutedHex,
    surface: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.92)",
    surfaceAlt: isDark ? "rgba(255, 255, 255, 0.13)" : "rgba(15, 23, 42, 0.04)",
    border: isDark ? "rgba(248, 250, 252, 0.22)" : "rgba(15, 23, 42, 0.18)",
    grid: isDark ? "rgba(248, 250, 252, 0.18)" : "rgba(15, 23, 42, 0.14)",
    palette: [c1, c2, c3],
    accentVisible,
    titleFont,
    bodyFont,
    titleWeight: designMeta.wt || "700",
    bodyWeight: designMeta.wb || "400",
    radiusScale: isSharp ? 0 : 1,
    enableShadow: !isSharp
  };
}

function getCurrentPalette() {
  if (Array.isArray(state.customPalette) && state.customPalette.length === 3) {
    return state.customPalette;
  }
  const designMeta = designs[state.design];
  if (designMeta && Array.isArray(designMeta.defaultColors)) {
    return designMeta.defaultColors;
  }
  return ["#e11d48", "#2563eb", "#f59e0b"];
}

function applyThemePalette() {
  const [rawC1, rawC2, rawC3] = getCurrentPalette();
  const c1 = normalizeHexColor(rawC1, "#e11d48");
  const c2 = normalizeHexColor(rawC2, "#2563eb");
  const c3 = normalizeHexColor(rawC3, "#f59e0b");
  document.body.style.setProperty("--content-accent", c1);
  document.body.style.setProperty("--content-accent-2", c2);
  document.body.style.setProperty("--content-accent-3", c3);
  document.body.style.setProperty("--thumb-accent-1", ensureVisibleOnLight(c1, "#2563eb"));
  document.body.style.setProperty("--thumb-accent-2", ensureVisibleOnLight(c2, "#3b82f6"));
  document.body.style.setProperty("--thumb-accent-3", ensureVisibleOnLight(c3, "#64748b"));

  const designMeta = designs[state.design] || window.PptDesigns?.[state.design];
  if (designMeta) {
    let googleLink = document.getElementById("themeGoogleFontsLink");
    if (designMeta.googleFontUrl) {
      if (!googleLink) {
        googleLink = document.createElement("link");
        googleLink.id = "themeGoogleFontsLink";
        googleLink.rel = "stylesheet";
        document.head.appendChild(googleLink);
      }
      if (googleLink.href !== designMeta.googleFontUrl) {
        googleLink.href = designMeta.googleFontUrl;
      }
    } else if (googleLink) {
      googleLink.remove();
    }

    let fontStyle = document.getElementById("themeFontFacesStyle");
    if (Array.isArray(designMeta.fontFaces) && designMeta.fontFaces.length) {
      if (!fontStyle) {
        fontStyle = document.createElement("style");
        fontStyle.id = "themeFontFacesStyle";
        document.head.appendChild(fontStyle);
      }
      fontStyle.textContent = designMeta.fontFaces.join("\n");
    } else if (fontStyle) {
      fontStyle.textContent = "";
    }

    const theme = getResolvedStageTheme();
    const stageBg = designMeta.stageBg || "#ffffff";
    const slideBg = theme.slideBg;
    const isDark = theme.isDark;
    const inkHex = theme.inkHex;
    const accentVisible = theme.accentVisible;

    const root = document.documentElement;
    root.style.setProperty("--theme-title-font", theme.titleFont);
    root.style.setProperty("--theme-body-font", theme.bodyFont);
    root.style.setProperty("--theme-title-weight", theme.titleWeight);
    root.style.setProperty("--theme-body-weight", theme.bodyWeight);
    root.style.setProperty("--stage-bg", stageBg);
    root.style.setProperty("--slide-bg", slideBg);

    const surfaceCard = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.92)";
    const surfaceCardOpaque = isDark ? `color-mix(in srgb, #ffffff 10%, ${slideBg})` : "#ffffff";
    const surfaceCardAlt = isDark ? "rgba(255, 255, 255, 0.13)" : "rgba(15, 23, 42, 0.04)";
    const surfacePanel = isDark
      ? `color-mix(in srgb, ${accentVisible} 18%, rgba(255, 255, 255, 0.06))`
      : `color-mix(in srgb, ${accentVisible} 11%, ${slideBg})`;
    const surfaceBorder = theme.border;
    const surfaceBorderStrong = isDark ? "rgba(248, 250, 252, 0.45)" : inkHex;
    const surfaceSubtle = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.08)";

    document.body.style.setProperty("--accent-visible", accentVisible);
    document.body.style.setProperty("--accent-1-ink", pickReadableInk(c1));
    document.body.style.setProperty("--accent-2-ink", pickReadableInk(c2));
    document.body.style.setProperty("--accent-3-ink", pickReadableInk(c3));
    document.body.style.setProperty("--accent-visible-ink", pickReadableInk(accentVisible));
    document.body.style.setProperty("--ink-on-ink", pickReadableInk(inkHex));

    if (typeof stage !== "undefined" && stage) {
      stage.dataset.design = state.design;
      stage.classList.toggle("is-dark-theme", isDark);
      stage.style.setProperty("--stage-bg", stageBg);
      stage.style.setProperty("--slide-bg", slideBg);
      stage.style.setProperty("--ink", inkHex);
      stage.style.setProperty("--ink-muted", theme.muted);
      stage.style.setProperty("--paper", slideBg);
      stage.style.setProperty("--content-accent", c1);
      stage.style.setProperty("--content-accent-2", c2);
      stage.style.setProperty("--content-accent-3", c3);
      stage.style.setProperty("--accent-visible", accentVisible);
      stage.style.setProperty("--accent-1-ink", pickReadableInk(c1));
      stage.style.setProperty("--accent-2-ink", pickReadableInk(c2));
      stage.style.setProperty("--accent-3-ink", pickReadableInk(c3));
      stage.style.setProperty("--accent-visible-ink", pickReadableInk(accentVisible));
      stage.style.setProperty("--ink-on-ink", pickReadableInk(inkHex));
      // 레거시 테마/표/차트 변수를 스테이지 범위에서만 현재 팔레트에 동기화(에디터 UI 오염 방지)
      stage.style.setProperty("--red", c1);
      stage.style.setProperty("--blue", c2);
      stage.style.setProperty("--yellow", c3);
      stage.style.setProperty("--surface-card", surfaceCard);
      stage.style.setProperty("--surface-card-opaque", surfaceCardOpaque);
      stage.style.setProperty("--surface-card-alt", surfaceCardAlt);
      stage.style.setProperty("--surface-panel", surfacePanel);
      stage.style.setProperty("--surface-border", surfaceBorder);
      stage.style.setProperty("--surface-border-strong", surfaceBorderStrong);
      stage.style.setProperty("--surface-subtle", surfaceSubtle);
      // background 단축 속성이 CSS 배경 패턴/그라데이션을 지우지 않도록 backgroundColor만 갱신한다.
      stage.style.backgroundColor = slideBg;
    }
  }
}

function renderFixedOverlayLayer() {
  const curPage = state.pages[state.currentPageIndex];
  if (curPage && curPage.type === "cover" && !state.fixedOverlays?.applyToTitle) {
    return;
  }
  const positions = [
    { key: "tl", className: "pos-tl" },
    { key: "tc", className: "pos-tc" },
    { key: "tr", className: "pos-tr" },
    { key: "bl", className: "pos-bl" },
    { key: "bc", className: "pos-bc" },
    { key: "br", className: "pos-br" }
  ];
  const layer = document.createElement("div");
  layer.className = "fixed-overlay-layer";
  let hasItem = false;

  const todayStr = new Date().toISOString().slice(0, 10);

  positions.forEach(({ key, className }) => {
    const cfg = state.fixedOverlays?.[key];
    if (cfg && cfg.image) {
      hasItem = true;
      const img = document.createElement("img");
      img.className = `fixed-overlay-item ${className} fixed-overlay-img`;
      img.src = cfg.image;
      layer.append(img);
    } else if (cfg && cfg.text && cfg.text.trim()) {
      hasItem = true;
      const visiblePages = state.pages.filter((p) => !p.hidden);
      const totalPageNum = visiblePages.length;
      let currentPageNum = 0;
      for (let i = 0; i <= state.currentPageIndex; i++) {
        if (!state.pages[i]?.hidden) currentPageNum++;
      }
      if (currentPageNum === 0 && totalPageNum > 0) currentPageNum = 1;
      let rawText = cfg.text.trim()
        .replace(/{page}/g, currentPageNum)
        .replace(/{total}/g, totalPageNum)
        .replace(/{date}/g, todayStr);

      const item = document.createElement("div");
      item.className = `fixed-overlay-item ${className}`;
      item.textContent = rawText;
      const baseOverlaySize = cfg.size || "13px";
      item.style.fontSize = `calc((${baseOverlaySize}) * var(--stage-scale, 1))`;
      item.style.fontWeight = cfg.weight || "700";
      layer.append(item);
    }
  });
  if (hasItem) {
    stage.append(layer);
  }
}

function createId(prefix = "object") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createTextObject(role, text, x, y, w, h, extra = {}) {
  return { id: createId(role), type: "text", role, text, x, y, w, h, ...extra };
}

function createCoverPage() {
  return {
    id: createId("page"),
    type: "cover",
    template: "cover",
    objectCategory: null,
    variant: null,
    objects: [
      createTextObject("cover-title", "PRESENTATION\nTITLE", 12, 27, 76, 25),
      createTextObject("cover-subtitle", "더블클릭하여 부제목을 입력하세요", 20, 59, 60, 10)
    ]
  };
}

function createContentPage() {
  const page = {
    id: createId("page"),
    type: "content",
    template: "bullet",
    objectCategory: null,
    variant: null,
    objects: []
  };
  buildTemplate(page, "bullet");
  return page;
}

function currentPage() {
  return state.pages[state.currentPageIndex];
}

function serializeHistoryState() {
  return JSON.stringify({
    design: state.design,
    customPalette: state.customPalette,
    fixedOverlays: state.fixedOverlays,
    bgm: state.bgm || null,
    pages: state.pages,
    currentPageIndex: state.currentPageIndex
  });
}

function restoreHistoryState(value) {
  const restored = JSON.parse(value);
  state.design = restored.design;
  state.customPalette = restored.customPalette || null;
  state.fixedOverlays = restored.fixedOverlays || defaultFixedOverlays();
  state.bgm = sanitizeBgmConfig(restored.bgm, false);
  state.pages = restored.pages;
  state.currentPageIndex = clamp(0, Number(restored.currentPageIndex) || 0, Math.max(0, state.pages.length - 1));
  state.selectedPageIndices = new Set([state.currentPageIndex]);
  state.pageSelectionAnchor = state.currentPageIndex;
  state.selectedIds.clear();
  state.selectedCell = null;
  state.selectedCells = null;
  state.guides = [];
  bgmController.stopPreview();
  hideTextToolbar();
  render();
}

function snapshot() {
  commitActiveTextEditing();
  state.history.push(serializeHistoryState());
  if (state.history.length > MAX_HISTORY) state.history.shift();
  // 새 편집이 시작되면 다시 실행(Redo) 기록은 무효가 된다.
  state.redoStack = [];
  updateUndoButton();
}

function undo() {
  commitActiveTextEditing();
  const value = state.history.pop();
  if (!value) {
    showSaveToast("↩️ 더 되돌릴 작업이 없습니다.");
    return false;
  }
  if (!Array.isArray(state.redoStack)) state.redoStack = [];
  state.redoStack.push(serializeHistoryState());
  if (state.redoStack.length > MAX_HISTORY) state.redoStack.shift();
  restoreHistoryState(value);
  return true;
}

function redo() {
  commitActiveTextEditing();
  const value = Array.isArray(state.redoStack) ? state.redoStack.pop() : null;
  if (!value) {
    showSaveToast("↪️ 다시 실행할 작업이 없습니다.");
    return false;
  }
  state.history.push(serializeHistoryState());
  if (state.history.length > MAX_HISTORY) state.history.shift();
  restoreHistoryState(value);
  return true;
}

function updateUndoButton() {
  const undoBtn = $("#undoButton");
  if (undoBtn) undoBtn.disabled = state.history.length === 0;
  const redoBtn = $("#redoButton");
  if (redoBtn) redoBtn.disabled = !Array.isArray(state.redoStack) || state.redoStack.length === 0;
}

function getCustomUserImages(page) {
  return (page.objects || []).filter(
    (object) => object.type === "image" && object.src && !object.src.includes("data:image/svg+xml")
  );
}

function applyAspectRatioToImageObject(targetObject, src, callback) {
  if (!targetObject || !src) {
    if (callback) callback();
    return;
  }
  const img = new Image();
  img.onload = () => {
    const naturalWidth = img.naturalWidth || 800;
    const naturalHeight = img.naturalHeight || 600;
    const imageRatio = naturalWidth / naturalHeight;

    if (targetObject && typeof targetObject.w === "number" && typeof targetObject.h === "number") {
      let targetW = targetObject.w;
      let targetH = Math.round((targetObject.w * 16) / (9 * imageRatio));
      if (targetH > 85) {
        targetH = 85;
        targetW = Math.round((targetH * 9 * imageRatio) / 16);
      }
      targetObject.h = Math.max(15, targetH);
      targetObject.w = Math.max(15, targetW);
    }
    if (callback) callback();
  };
  img.onerror = () => {
    if (callback) callback();
  };
  img.src = src;
}

function buildTemplate(page, template, options = {}) {
  if (template !== "mindmap") saveMindmapSnapshotIfActive(page);
  page.template = template;
  page.objects = getCustomUserImages(page);

  if (template === "bullet") {
    page.objects.unshift(
      createTextObject("page-title", "핵심 메시지", 8, 7, 84, 12, { textAlign: "left" }),
      createTextObject("bullet-item", "첫 번째 핵심 내용", 8, 0, 84, 9, { item: true, bulletLevel: 1 }),
      createTextObject("bullet-item", "두 번째 핵심 내용", 8, 0, 84, 9, { item: true, bulletLevel: 1 }),
      createTextObject("bullet-item", "세 번째 핵심 내용", 8, 0, 84, 9, { item: true, bulletLevel: 1 })
    );
    layoutBulletItems(page);
  }

  if (template === "mindmap") {
    createDefaultMindmap(page);
  }

  if (template === "object") {
    page.objectCategory = options.category || page.objectCategory || "layout";
    page.variant = options.variant || (page.objectCategory === "layout" ? "cards" : page.objectCategory === "diagram" ? "process" : "column");
    buildObjectTemplate(page, 3);
  }
}

function layoutBulletItems(page) {
  const titleObj = page.objects.find((object) => object.role === "page-title");
  if (titleObj) {
    titleObj.textAlign = titleObj.textAlign || "left";
    if (titleObj.h > 14 || titleObj.y + titleObj.h > 23) {
      titleObj.y = 7;
      titleObj.h = 12;
    }
    if (titleObj.x > 8) titleObj.x = 8;
    if (titleObj.w < 84) titleObj.w = 84;
  }

  const items = page.objects.filter((object) => object.role === "bullet-item");
  if (!items.length) return;
  const top = 25;
  const bottom = 90;
  const gap = items.length > 30 ? .15 : items.length > 20 ? .25 : items.length > 10 ? .5 : items.length > 5 ? 1 : 2;
  const height = clamp(1.2, (bottom - top - gap * (items.length - 1)) / items.length, 10);
  items.forEach((item, index) => {
    const level = clamp(1, Number(item.bulletLevel) || 1, 5);
    item.bulletLevel = level;
    item.x = 8 + (level - 1) * 3.5;
    item.y = top + index * (height + gap);
    item.w = 84 - (level - 1) * 3.5;
    item.h = height;
  });
}

function coverItems(page) {
  return page.objects.filter((object) => object.role === "cover-item");
}

function layoutCoverItems(page) {
  coverItems(page).forEach((item, index) => {
    const level = clamp(1, Number(item.bulletLevel) || 1, 5);
    item.bulletLevel = level;
    item.x = 18 + (level - 1) * 5;
    item.y = 70 + index * 7;
    item.w = 64 - (level - 1) * 5;
    item.h = 5.5;
  });
}

function createDefaultMindmap(page) {
  const images = getCustomUserImages(page);
  const root = createTextObject("mind-root", "CENTRAL IDEA", 41, 44, 18, 12, {
    item: false, node: true, root: true, mindLevel: 1
  });
  const level2 = ["CONTEXT", "METHOD"].map((text) => createMindNode(text, root.id, 2));
  const level3 = [
    createMindNode("BACKGROUND", level2[0].id, 3),
    createMindNode("CHALLENGE", level2[0].id, 3),
    createMindNode("PROCESS", level2[1].id, 3),
    createMindNode("RESULT", level2[1].id, 3)
  ];
  const level4 = [
    createMindNode("DETAIL 1", level3[0].id, 4),
    createMindNode("DETAIL 2", level3[2].id, 4)
  ];
  page.objects = [root, ...level2, ...level3, ...level4, ...images];
  layoutMindmapTree(page);
}

function createMindNode(text, parentId, mindLevel) {
  return createTextObject("mind-node", text, 0, 0, 12, 10, {
    item: true, node: true, parentId, mindLevel
  });
}

function positionNewMindmapNode(page, parent, node) {
  if (!page.objects.includes(node)) {
    page.objects.push(node);
  }
  layoutMindmapTree(page);
  saveMindmapSnapshotIfActive(page);
}

function resolveNodeOverlaps(page) {
  const nodes = page.objects.filter((o) => o.root || o.role === "mind-node");
  if (nodes.length < 2) return;

  const margin = 1.8;

  for (let iter = 0; iter < 15; iter++) {
    let shifted = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];

        const aLeft = a.x - margin / 2;
        const aRight = a.x + a.w + margin / 2;
        const aTop = a.y - margin / 2;
        const aBottom = a.y + a.h + margin / 2;

        const bLeft = b.x - margin / 2;
        const bRight = b.x + b.w + margin / 2;
        const bTop = b.y - margin / 2;
        const bBottom = b.y + b.h + margin / 2;

        const overlapX = Math.min(aRight, bRight) - Math.max(aLeft, bLeft);
        const overlapY = Math.min(aBottom, bBottom) - Math.max(aTop, bTop);

        if (overlapX > 0 && overlapY > 0) {
          shifted = true;

          // 부모-자식 관계인 경우 자식이 부모의 가지 진행 방향(외곽)으로 밀려나도록 분리
          const aIsParentOfB = b.parentId === a.id;
          const bIsParentOfA = a.parentId === b.id;

          if (aIsParentOfB || bIsParentOfA) {
            const parent = aIsParentOfB ? a : b;
            const child = aIsParentOfB ? b : a;
            const childAngle = Number.isFinite(child.mindAngle)
              ? child.mindAngle
              : (Number.isFinite(parent.mindAngle) ? parent.mindAngle : 0);
            const cosA = Math.cos(childAngle);
            const sinA = Math.sin(childAngle);

            if (Math.abs(sinA) >= Math.abs(cosA)) {
              if (sinA <= 0) {
                const prevY = child.y;
                child.y = clamp(2, child.y - overlapY, 98 - child.h);
                const actualShift = prevY - child.y;
                const remaining = overlapY - actualShift;
                if (remaining > 0 && !parent.root) {
                  parent.y = clamp(2, parent.y + remaining, 98 - parent.h);
                }
              } else {
                const prevY = child.y;
                child.y = clamp(2, child.y + overlapY, 98 - child.h);
                const actualShift = child.y - prevY;
                const remaining = overlapY - actualShift;
                if (remaining > 0 && !parent.root) {
                  parent.y = clamp(2, parent.y - remaining, 98 - parent.h);
                }
              }
            } else {
              if (cosA <= 0) {
                const prevX = child.x;
                child.x = clamp(2, child.x - overlapX, 98 - child.w);
                const actualShift = prevX - child.x;
                const remaining = overlapX - actualShift;
                if (remaining > 0 && !parent.root) {
                  parent.x = clamp(2, parent.x + remaining, 98 - parent.w);
                }
              } else {
                const prevX = child.x;
                child.x = clamp(2, child.x + overlapX, 98 - child.w);
                const actualShift = child.x - prevX;
                const remaining = overlapX - actualShift;
                if (remaining > 0 && !parent.root) {
                  parent.x = clamp(2, parent.x - remaining, 98 - parent.w);
                }
              }
            }
          } else if (overlapX < overlapY) {
            const dx = overlapX / 2;
            if (a.root) {
              b.x += b.x < a.x ? -overlapX : overlapX;
            } else if (b.root) {
              a.x += a.x < b.x ? -overlapX : overlapX;
            } else if (a.x < b.x) {
              a.x -= dx;
              b.x += dx;
            } else {
              a.x += dx;
              b.x -= dx;
            }
          } else {
            const dy = overlapY / 2;
            if (a.root) {
              b.y += b.y < a.y ? -overlapY : overlapY;
            } else if (b.root) {
              a.y += a.y < b.y ? -overlapY : overlapY;
            } else if (a.y < b.y) {
              a.y -= dy;
              b.y += dy;
            } else {
              a.y += dy;
              b.y -= dy;
            }
          }

          if (!a.root) {
            a.x = clamp(2, a.x, 98 - a.w);
            a.y = clamp(2, a.y, 98 - a.h);
          }
          if (!b.root) {
            b.x = clamp(2, b.x, 98 - b.w);
            b.y = clamp(2, b.y, 98 - b.h);
          }
        }
      }
    }
    if (!shifted) break;
  }
}

function layoutMindmapTree(page) {
  const root = page.objects.find((object) => object.root);
  if (!root) return;
  const rootW = 18;
  const rootH = 12;
  const centerX = 50;
  const centerY = 50;
  Object.assign(root, {
    x: centerX - rootW / 2,
    y: centerY - rootH / 2,
    w: rootW,
    h: rootH,
    mindLevel: 1,
    parentId: null,
    mindAngle: 0
  });

  const nodes = page.objects.filter((object) => object.role === "mind-node");
  const childrenByParent = new Map();
  nodes.forEach((node) => {
    const children = childrenByParent.get(node.parentId) || [];
    children.push(node);
    childrenByParent.set(node.parentId, children);
  });

  // 레벨별 노드 크기 및 선의 가시적 길이(gapPx)
  // 슬라이드 화면 비율(16:9) 및 다계층(3~4단계) 수직 분기 시 화면 상/하단 경계 여유를 고려하여 최적화
  const specs = {
    2: { w: 15, h: 9, gapPx: 60 },
    3: { w: 13, h: 8, gapPx: 44 },
    4: { w: 11, h: 7, gapPx: 34 },
    5: { w: 9.5, h: 6, gapPx: 26 },
    6: { w: 8.5, h: 5.5, gapPx: 20 }
  };

  const getRectRayDistance = (wPx, hPx, cosA, sinA) => {
    const hw = wPx / 2;
    const hh = hPx / 2;
    const absCos = Math.abs(cosA);
    const absSin = Math.abs(sinA);
    const tx = absCos > 1e-5 ? hw / absCos : Infinity;
    const ty = absSin > 1e-5 ? hh / absSin : Infinity;
    return Math.min(tx, ty);
  };

  const positionChildren = (parent) => {
    const children = childrenByParent.get(parent.id) || [];
    const n = children.length;
    if (!n) return;

    const pCenterX = Number(parent.x) + Number(parent.w) / 2;
    const pCenterY = Number(parent.y) + Number(parent.h) / 2;
    const pWidthPx = (Number(parent.w) / 100) * 1600;
    const pHeightPx = (Number(parent.h) / 100) * 900;

    children.forEach((node, index) => {
      const level = Math.min(6, Math.max(2, node.mindLevel || (parent.mindLevel + 1)));
      const spec = specs[level] || specs[6];

      node.mindLevel = level;
      node.w = spec.w;
      node.h = spec.h;

      const cWidthPx = (spec.w / 100) * 1600;
      const cHeightPx = (spec.h / 100) * 900;

      if (parent.root) {
        let angle;
        if (n === 1) {
          angle = 0;
        } else if (n === 2) {
          // 2개 노드는 좌우 180도 수평 균형 배치
          angle = index === 0 ? 0 : Math.PI;
        } else {
          // n >= 3: 360 / n 도 균등 분할
          // 수직 양측 대칭(Bilateral Symmetry)을 위해 12시 정점(-90도)부터 시계 방향 배치
          angle = -Math.PI / 2 + (2 * Math.PI * index) / n;
        }
        node.mindAngle = angle;

        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const dParentPx = getRectRayDistance(pWidthPx, pHeightPx, cosA, sinA);
        const dChildPx = getRectRayDistance(cWidthPx, cHeightPx, cosA, sinA);
        const totalDistancePx = dParentPx + spec.gapPx + dChildPx;

        const dxPct = (totalDistancePx * cosA / 1600) * 100;
        const dyPct = (totalDistancePx * sinA / 900) * 100;

        const nodeCenterX = pCenterX + dxPct;
        const nodeCenterY = pCenterY + dyPct;

        node.x = clamp(2, nodeCenterX - spec.w / 2, 98 - spec.w);
        node.y = clamp(2, nodeCenterY - spec.h / 2, 98 - spec.h);
      } else {
        // 비-루트 부모 노드의 자식 배치:
        // 부모의 진행 각도 방향으로 확실한 거리를 두어 이전 개체와 절대 겹치지 않도록 배치
        const parentAngle = Number.isFinite(parent.mindAngle) ? parent.mindAngle : 0;
        const cosP = Math.cos(parentAngle);
        const sinP = Math.sin(parentAngle);
        const isMostlyVertical = Math.abs(sinP) >= Math.abs(cosP);

        const fanSpan = n === 1 ? 0 : (level >= 4 ? 0.45 : level === 3 ? 0.6 : 0.7);
        const angle = n === 1 ? parentAngle : parentAngle + (index - (n - 1) / 2) * (fanSpan / Math.max(1, (n - 1) * 0.7));
        node.mindAngle = angle;

        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const dParentPx = getRectRayDistance(pWidthPx, pHeightPx, cosA, sinA);
        const dChildPx = getRectRayDistance(cWidthPx, cHeightPx, cosA, sinA);

        // 형제 노드가 2개 이상일 때 충돌 방지를 위한 방사 거리 확장
        const siblingSpreadGap = n > 1 ? Math.abs(index - (n - 1) / 2) * 16 : 0;
        const totalDistancePx = dParentPx + spec.gapPx + dChildPx + siblingSpreadGap;

        let dxPx = totalDistancePx * cosA;
        let dyPx = totalDistancePx * sinA;

        // 형제 노드 간의 횡방향(tangent) 오프셋 보장
        if (n > 1) {
          const siblingOffsetIdx = index - (n - 1) / 2;
          if (isMostlyVertical) {
            const minPerpSep = cWidthPx + 24;
            dxPx = siblingOffsetIdx * minPerpSep;
          } else {
            const minPerpSep = cHeightPx + 20;
            dyPx = siblingOffsetIdx * minPerpSep;
          }
        }

        const dxPct = (dxPx / 1600) * 100;
        const dyPct = (dyPx / 900) * 100;

        const nodeCenterX = pCenterX + dxPct;
        const nodeCenterY = pCenterY + dyPct;

        node.x = clamp(2, nodeCenterX - spec.w / 2, 98 - spec.w);
        node.y = clamp(2, nodeCenterY - spec.h / 2, 98 - spec.h);
      }

      positionChildren(node);
    });
  };
  positionChildren(root);
  resolveNodeOverlaps(page);
}

function buildObjectTemplate(page, itemCount) {
  const userImages = getCustomUserImages(page);

  if (page.variant === "image_full") {
    page.objects = [createImageObject(0, 0, 100, 100, DEFAULT_PLACEHOLDER_IMAGE, "전체 배경 이미지")];
    if (page.imageDeleted) {
      page.objects = [];
    } else if (userImages.length > 0) {
      const newImg = page.objects.find((o) => o.type === "image");
      if (newImg) {
        newImg.src = userImages[0].src;
        if (userImages[0].name) newImg.name = userImages[0].name;
      }
    }
    return;
  }

  page.objects = [createTextObject("page-title", getVariantTitle(page), 7, 7, 86, 16, { textAlign: "left" })];
  const count = Math.max(MIN_ITEMS, Math.min(MAX_ITEMS, itemCount));

  if (page.objectCategory === "layout") {
    if (page.variant === "cards" || page.variant === "cards_2col") addCardLayoutWithColumns(page, count, 2);
    if (page.variant === "cards_1col") addCardLayoutWithColumns(page, count, 1);
    if (page.variant === "cards_3col") addCardLayoutWithColumns(page, count, 3);
    if (page.variant === "cards_4col") addCardLayoutWithColumns(page, count, 4);

    if (page.variant === "sideAccentGrid" || page.variant === "sideAccent_2col") addSideAccentLayoutWithColumns(page, count, 2);
    if (page.variant === "sideAccent_1col") addSideAccentLayoutWithColumns(page, count, 1);
    if (page.variant === "sideAccent_3col") addSideAccentLayoutWithColumns(page, count, 3);
    if (page.variant === "sideAccent_4col") addSideAccentLayoutWithColumns(page, count, 4);

    if (page.variant === "summaryLeft") addSummaryLeftLayout(page, count);
    if (page.variant === "summaryRight") addSummaryRightLayout(page, count);
    if (page.variant === "summaryTop") addSummaryTopLayout(page, count);
    if (page.variant === "summaryBottom") addSummaryBottomLayout(page, count);
    if (page.variant === "table") addTableLayout(page, count);
    if (page.variant === "tableStats") addTableStatsLayout(page, count);

    if (page.variant === "image_full") addImageFullLayout(page, count);
    if (page.variant === "image_center") addImageCenterLayout(page, count);
    if (page.variant === "image_left") addImageLeftLayout(page, count);
    if (page.variant === "image_right") addImageRightLayout(page, count);
    if (page.variant === "image_top") addImageTopLayout(page, count);
    if (page.variant === "image_bottom") addImageBottomLayout(page, count);

    if (page.imageDeleted) {
      page.objects = page.objects.filter((o) => o.type !== "image");
    } else if (userImages.length > 0) {
      const newImg = page.objects.find((o) => o.type === "image");
      if (newImg) {
        newImg.src = userImages[0].src;
        if (userImages[0].name) newImg.name = userImages[0].name;
      }
    }
  } else if (page.objectCategory === "diagram") {
    if (page.variant === "process") addProcessDiagram(page, count);
    if (page.variant === "timeline") addTimelineDiagram(page, count);
    if (page.variant === "pyramid") addPyramidDiagram(page, count);
    if (page.variant === "cycle") addCycleDiagram(page, count);
    if (page.variant === "chain") addChainDiagram(page, count);
    if (page.variant === "ribbonArrow") addRibbonArrowDiagram(page, count);
    if (page.variant === "funnel") addFunnelDiagram(page, count);
    if (page.variant === "venn") addVennDiagram(page, count);
    if (page.variant === "target") addTargetDiagram(page, count);
    if (page.variant === "connectedCircles") addConnectedCirclesDiagram(page, count);
    if (page.variant === "quadrant") {
      if (page.quadrantLegacyMode === true) addQuadrantDiagram(page);
      else addSvgDiagram(page, "quadrant");
    }
    if (page.variant === "vs") addVsDiagram(page);
    if (SVG_DIAGRAM_VARIANTS.has(page.variant) && page.variant !== "quadrant") {
      addSvgDiagram(page, page.variant);
    }
  } else if (page.objectCategory === "chart") {
    if (REPORT_CHART_VARIANTS.has(page.variant) && !(DUAL_MODE_CHART_VARIANTS.has(page.variant) && page.chartLegacyMode === true)) {
      addReportChart(page, page.variant);
    } else {
      addChart(page, page.variant);
    }
  }
}

const RELAYOUT_TEXT_PROPERTIES = [
  "text",
  "html",
  "htmlContent",
  "textColor",
  "isCustomTextColor",
  "bgColor",
  "isCustomBgColor",
  "borderColor",
  "borderWidth",
  "borderStyle",
  "fontSize",
  "isCustomFontSize",
  "fontWeight",
  "fontStyle",
  "fontFamily",
  "textAlign",
  "lineHeight",
  "letterSpacing",
  "whiteSpace",
  "wordBreak",
  "color",
  "animOrder",
  "animType",
  "animIn",
  "animOut",
  "bulletLevel",
  "mindLevel",
  "mindNodeId",
  "mindParentId",
  "isUserEdited"
];
const LAYOUT_CONTENT_EXCLUDED_ROLES = new Set(["page-title", "mind-root", "media-placeholder", "vs-label", "chart-context"]);

function copyRelayoutTextProperties(target, source) {
  if (!target || !source) return;
  RELAYOUT_TEXT_PROPERTIES.forEach((property) => {
    if (property === "bgColor" && !source.isCustomBgColor) return;
    if (property === "textColor" && !source.isCustomTextColor) return;
    if (property === "borderColor" && !source.isCustomBorderColor) return;
    if (property === "borderWidth" && !source.isCustomBorderWidth) return;
    if (property === "borderStyle" && !source.isCustomBorderStyle) return;
    if (property === "color" && (target.role === "pyramid-level" || target.role === "funnel-level" || target.role === "connected-circle")) return;
    if (property === "textAlign" && !source.isCustomTextAlign) return;
    if ((property === "mindLevel" || property === "mindNodeId" || property === "mindParentId") && target.role !== "mind-node" && target.role !== "mind-root" && target.role !== "bullet-item") return;
    if (Object.hasOwn(source, property)) target[property] = source[property];
  });
  if (source.html) {
    target.html = source.html;
  } else if ("html" in target && !source.html) {
    delete target.html;
  }
  if (source.htmlContent) {
    target.htmlContent = source.htmlContent;
  }
  if (target.role === "connected-circle") {
    delete target.mindLevel;
    delete target.clipPath;
    delete target.isSpout;
    delete target.tierIndex;
    target.borderRadius = "50%";
  }
  if (target.role === "pyramid-level" || target.role === "funnel-level") {
    delete target.mindLevel;
    if (target.role === "pyramid-level") delete target.borderRadius;
  }
}

function rebuildObjectTemplatePreservingContent(page, itemCount, removedObject = null) {
  // 1. 기존 슬라이드 제목 개체(page-title)의 원본 객체(ID, 텍스트, HTML 서식, 배경색, 좌표, 크기 등)를 100% 완전 보존
  const existingTitle = (page.objects || []).find((o) => o.role === "page-title");

  // 2. 템플릿 카드가 아닌 커스텀 개체(도형, 자유 텍스트, 타이머 등) 보존
  const customObjects = (page.objects || []).filter(
    (o) => o.role === "shape-box" || o.role === "free-text" || o.type === "timer" || (o.item === false && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(o.role))
  );

  const previousItemCount = getItemCount(page);
  const previousByRole = new Map();
  page.objects
    .filter((object) => object.type === "text" && object !== existingTitle && !customObjects.includes(object))
    .forEach((object) => {
      const objects = previousByRole.get(object.role) || [];
      objects.push(object);
      previousByRole.set(object.role, objects);
    });

  if (removedObject?.type === "text") {
    const selectedRoleObjects = previousByRole.get(removedObject.role) || [];
    const removedIndex = selectedRoleObjects.findIndex((object) => object.id === removedObject.id);
    if (removedIndex >= 0) {
      previousByRole.forEach((objects) => {
        if (objects.length === previousItemCount) objects.splice(removedIndex, 1);
      });
    }
  }

  buildObjectTemplate(page, itemCount);

  // 3. 제목 개체 원본 유지:
  // 슬라이드에 기존 제목이 존재했던 경우 새로 생성된 기본 제목을 기존 원본 제목 객체로 교체하여 완벽 보존
  // 사용자가 사전에 제목을 삭제했던 경우 새로 생성된 기본 제목을 제거
  if (existingTitle) {
    const autoTitleIndex = page.objects.findIndex((o) => o.role === "page-title");
    if (autoTitleIndex >= 0) {
      page.objects[autoTitleIndex] = existingTitle;
    } else {
      page.objects.unshift(existingTitle);
    }
  } else {
    page.objects = page.objects.filter((o) => o.role !== "page-title");
  }

  // 4. 커스텀 개체 복원
  if (customObjects.length > 0) {
    customObjects.forEach((customObj) => {
      if (!page.objects.some((o) => o.id === customObj.id)) {
        page.objects.push(customObj);
      }
    });
  }

  // 5. 새로 빌드된 템플릿 카드/항목 개체에 대해서만 이전 콘텐츠 및 텍스트/서식 속성 복원 (기존 제목 및 커스텀 개체는 불필요한 덮어쓰기 방지)
  const nextRoleIndexes = new Map();
  page.objects
    .filter((object) => object.type === "text" && object !== existingTitle && !customObjects.includes(object))
    .forEach((object) => {
      const index = nextRoleIndexes.get(object.role) || 0;
      const previous = previousByRole.get(object.role)?.[index];
      if (previous) copyRelayoutTextProperties(object, previous);
      nextRoleIndexes.set(object.role, index + 1);
    });
}

function getLayoutContentSnapshot(page) {
  const chart = page.objects.find((object) => object.type === "chart");
  let blocks = [];

  const isMindmapPage = page.template === "mindmap" || page.objects.some((o) => o.role === "mind-node");
  if (isMindmapPage) {
    const rootNode = page.objects.find((o) => o.root || o.role === "mind-root");
    const childMap = new Map();
    page.objects.forEach((o) => {
      if (o.role === "mind-node") {
        const pId = o.parentId || rootNode?.id;
        const list = childMap.get(pId) || [];
        list.push(o);
        childMap.set(pId, list);
      }
    });

    const dfsBlocks = [];
    const traverse = (pId) => {
      const children = childMap.get(pId) || [];
      children.forEach((child) => {
        if (!LAYOUT_CONTENT_EXCLUDED_ROLES.has(child.role) && String(child.text || "").trim()) {
          dfsBlocks.push({ ...child });
        }
        traverse(child.id);
      });
    };
    if (rootNode) traverse(rootNode.id);

    page.objects.forEach((o) => {
      if (o.role === "mind-node" && !dfsBlocks.some((b) => b.id === o.id) && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(o.role) && String(o.text || "").trim()) {
        dfsBlocks.push({ ...o });
      }
    });

    blocks = dfsBlocks;
  } else {
    blocks = page.objects
      .filter((object) => object.type === "text" && !object.root && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(object.role) && String(object.text || "").trim())
      .map((object) => ({ ...object }));
  }

  const table = page.objects.find((object) => object.type === "table");
  if (table && Array.isArray(table.cells) && table.cells.length > 0) {
    const isHeaderRow = (row) => Array.isArray(row) && row.every((cell) => !cell || ["내용", "항목", "구분", "현재", "목표", "상세 내용", "데이터"].includes(String(cell).trim()) || /^열\s*\d+$/.test(String(cell).trim()));
    const contentRows = (table.cells.length > 1 && isHeaderRow(table.cells[0]))
      ? table.cells.slice(1)
      : table.cells;
    blocks.push(...contentRows.map((row, index) => {
      let meaningfulText = "";
      if (Array.isArray(row) && row.length === 2 && /^항목\s*\d+$/.test(String(row[0] || "").trim())) {
        meaningfulText = String(row[1] || "").trim();
      } else if (Array.isArray(row)) {
        meaningfulText = row.filter((c) => String(c || "").trim()).join(" | ");
      } else {
        meaningfulText = String(row || "").trim();
      }
      return {
        type: "text",
        role: "table-row",
        text: meaningfulText,
        x: table.x,
        y: table.y + (index / Math.max(contentRows.length, 1)) * table.h
      };
    }).filter((b) => b.text && b.text !== "내용"));
  }

  if (!blocks.length && Array.isArray(chart?.sourceBlocks)) {
    blocks.push(...chart.sourceBlocks.map((block) => ({ ...block })));
  }
  const chartData = chart ? getChartData(chart) : [];
  if (!blocks.length && chartData.length) {
    blocks.push(...chartData.map((item, index) => ({
      type: "text",
      role: "chart-data",
      text: `${item.label}: ${item.value}`,
      x: chart.x,
      y: chart.y + index / Math.max(chartData.length, 1) * chart.h
    })));
  }

  const svgDiag = page.objects.find((object) => object.type === "svg-diagram");
  if (!blocks.length && Array.isArray(svgDiag?.sourceBlocks) && svgDiag.sourceBlocks.length) {
    blocks.push(...svgDiag.sourceBlocks.map((block) => ({ ...block })));
  }
  if (!blocks.length && svgDiag?.rawText) {
    const rawLines = String(svgDiag.rawText).split("\n").map((l) => l.trim()).filter((l) => l && !/^(X축|Y축|사분면|오늘|단위)\s*[:：]/i.test(l));
    blocks.push(...rawLines.slice(0, 8).map((line, index) => ({
      type: "text",
      role: "diagram-source",
      text: line,
      x: svgDiag.x,
      y: svgDiag.y + (index / Math.max(rawLines.length, 1)) * svgDiag.h
    })));
  }

  const reportChart = page.objects.find((object) => object.type === "report-chart");
  if (!blocks.length && Array.isArray(reportChart?.sourceBlocks) && reportChart.sourceBlocks.length) {
    blocks.push(...reportChart.sourceBlocks.map((block) => ({ ...block })));
  }
  if (!blocks.length && reportChart?.rawText) {
    const rawLines = String(reportChart.rawText).split("\n").map((l) => l.trim()).filter((l) => l && !/^(제목|부제|단위|X축|Y축|시리즈|시점|구성|기간|아이콘|단위값)\s*[:：]/i.test(l));
    blocks.push(...rawLines.slice(0, 8).map((line, index) => ({
      type: "text",
      role: "chart-source",
      text: line,
      x: reportChart.x,
      y: reportChart.y + (index / Math.max(rawLines.length, 1)) * reportChart.h
    })));
  }

  const titleObj = page.objects.find((object) => object.role === "page-title")
    || page.objects.find((object) => object.root || object.role === "mind-root")
    || null;

  if (!blocks.length && !titleObj && page.imageFullTextSnapshot) {
    return {
      title: page.imageFullTextSnapshot.title,
      blocks: page.imageFullTextSnapshot.blocks,
      tableCells: page.imageFullTextSnapshot.tableCells,
      chartData: page.imageFullTextSnapshot.chartData
    };
  }

  return {
    title: titleObj,
    blocks,
    tableCells: table?.cells.map((row) => [...row]) || null,
    tableFormat: table ? cloneTableFormat(table) : null,
    chartData
  };
}

// 표 레이아웃 전환 시 셀 텍스트와 함께 서식·병합·크기도 옮기기 위한 스냅샷
const TABLE_FORMAT_KEYS = ["cellHtml", "cellStyles", "mergedCells", "colWidths", "rowHeights", "userEditedCells"];
function cloneTableFormat(table) {
  const format = {};
  TABLE_FORMAT_KEYS.forEach((key) => {
    if (table[key] !== undefined && table[key] !== null) format[key] = JSON.parse(JSON.stringify(table[key]));
  });
  return format;
}

function saveMindmapSnapshotIfActive(page) {
  if (!page) return;
  const isMindmap = page.template === "mindmap" || (Array.isArray(page.objects) && page.objects.some((o) => o.role === "mind-node" || o.role === "mind-root"));
  if (isMindmap) {
    const rootNode = page.objects.find((o) => o.root || o.role === "mind-root");
    const childMap = new Map();
    page.objects.forEach((o) => {
      if (o.role === "mind-node") {
        const pId = o.parentId || rootNode?.id;
        const list = childMap.get(pId) || [];
        list.push(o);
        childMap.set(pId, list);
      }
    });

    const dfsNodes = [];
    const traverse = (pId) => {
      const children = childMap.get(pId) || [];
      children.forEach((child) => {
        dfsNodes.push({ ...child });
        traverse(child.id);
      });
    };
    if (rootNode) traverse(rootNode.id);

    page.objects.forEach((o) => {
      if (o.role === "mind-node" && !dfsNodes.some((b) => b.id === o.id)) {
        dfsNodes.push({ ...o });
      }
    });

    page.mindmapSnapshot = rootNode ? [{ ...rootNode }, ...dfsNodes] : dfsNodes;
  }
}

function applyBulletTemplatePreservingContent(page) {
  saveMindmapSnapshotIfActive(page);
  const snapshotContent = getLayoutContentSnapshot(page);
  const images = getCustomUserImages(page);
  const titleText = snapshotContent.title?.text || "개조식 본문";

  page.template = "bullet";
  page.objectCategory = null;
  page.variant = null;

  const title = createTextObject("page-title", titleText, 8, 7, 84, 12, { textAlign: "left" });
  if (snapshotContent.title) copyRelayoutTextProperties(title, snapshotContent.title);
  if (snapshotContent.title?.root || snapshotContent.title?.role === "mind-root") title.textAlign = "left";

  const flattenedBlocks = [];
  snapshotContent.blocks.forEach((block) => {
    const rawText = String(block.text || "").trim();
    if (!rawText) return;
    const lines = rawText.split("\n").map((line) => line.trim()).filter((line) => line && line !== "내용");
    if (lines.length > 1) {
      lines.forEach((line) => {
        flattenedBlocks.push({
          ...block,
          text: line
        });
      });
    } else if (lines.length === 1) {
      flattenedBlocks.push({
        ...block,
        text: lines[0]
      });
    }
  });

  const blocks = flattenedBlocks.length
    ? flattenedBlocks
    : [{ text: "첫 번째 핵심 내용" }, { text: "두 번째 핵심 내용" }, { text: "세 번째 핵심 내용" }];

  const isFromMindmap = page.template === "mindmap" || (Array.isArray(page.objects) && page.objects.some((o) => o.role === "mind-node"));

  const bulletItems = blocks.map((block) => {
    let bulletLevel = 1;
    if (isFromMindmap && typeof block.mindLevel === "number") {
      bulletLevel = clamp(1, Number(block.mindLevel) - 1, 4);
    } else if (typeof block.bulletLevel === "number") {
      bulletLevel = clamp(1, Number(block.bulletLevel), 4);
    } else if (typeof block.mindLevel === "number") {
      bulletLevel = clamp(1, Number(block.mindLevel) - 1, 4);
    }

    return createTextObject("bullet-item", String(block.text || "").trim(), 8, 0, 84, 9, {
      item: true,
      bulletLevel,
      mindNodeId: block.id || block.mindNodeId,
      mindParentId: block.parentId || block.mindParentId,
      mindLevel: block.mindLevel,
      textColor: block.isCustomTextColor ? block.textColor : undefined,
      isCustomTextColor: Boolean(block.isCustomTextColor),
      bgColor: block.isCustomBgColor ? block.bgColor : undefined,
      isCustomBgColor: Boolean(block.isCustomBgColor),
      borderColor: block.isCustomBorderColor ? block.borderColor : undefined,
      borderWidth: block.isCustomBorderWidth ? block.borderWidth : undefined,
      borderStyle: block.isCustomBorderStyle ? block.borderStyle : undefined,
      fontSize: block.isCustomFontSize ? block.fontSize : undefined,
      fontWeight: block.fontWeight,
      fontStyle: block.fontStyle,
      fontFamily: block.fontFamily,
      textAlign: block.isCustomTextAlign ? block.textAlign : "left",
      isCustomTextAlign: Boolean(block.isCustomTextAlign),
      isUserEdited: Boolean(block.isUserEdited),
      animOrder: block.animOrder,
      animType: block.animType,
      animIn: block.animIn,
      animOut: block.animOut
    });
  });

  page.objects = [title, ...bulletItems, ...images];
  layoutBulletItems(page);
}

function applyMindmapTemplatePreservingContent(page) {
  const snapshotContent = getLayoutContentSnapshot(page);
  const images = getCustomUserImages(page);
  const rootText = snapshotContent.title?.text || snapshotContent.blocks[0]?.text || "CENTRAL IDEA";

  page.template = "mindmap";
  page.objectCategory = "diagram";
  page.variant = "connectedCircles";

  if (Array.isArray(page.mindmapSnapshot) && page.mindmapSnapshot.length > 0) {
    const savedRoot = page.mindmapSnapshot.find((o) => o.root || o.role === "mind-root");
    const savedNodes = page.mindmapSnapshot.filter((o) => o.role === "mind-node");

    if (savedRoot) {
      const root = { ...savedRoot, text: rootText || savedRoot.text };
      if (snapshotContent.title) copyRelayoutTextProperties(root, snapshotContent.title);

      const remainingBlocks = snapshotContent.title
        ? snapshotContent.blocks
        : snapshotContent.blocks.slice(1);

      // 1. 항목 개수가 동일한 경우: 기존 좌표(x, y), 각도, 위계, 어미-자식 관계 100% 보존
      if (remainingBlocks.length === savedNodes.length) {
        const restoredNodes = savedNodes.map((savedNode, index) => {
          const block = remainingBlocks[index];
          const node = { ...savedNode };
          if (block && String(block.text || "").trim()) {
            node.text = String(block.text).trim();
            copyRelayoutTextProperties(node, block);
          }
          // 스냅샷 원본의 위치 좌표 및 계층 구조 불변 보존
          node.id = savedNode.id;
          node.parentId = savedNode.parentId;
          node.mindLevel = savedNode.mindLevel;
          node.mindAngle = savedNode.mindAngle;
          node.x = savedNode.x;
          node.y = savedNode.y;
          node.w = savedNode.w;
          node.h = savedNode.h;
          return node;
        });

        page.objects = [root, ...restoredNodes, ...images];
        resolveNodeOverlaps(page);
        return;
      }

      // 2. 다른 템플릿의 표시 용량 한계(VS 2개, 사분면 4개, 표, 차트 등)로 인해 블록 수가 줄어든 경우
      const isTemplateDisplayCapacityLimit = remainingBlocks.length < savedNodes.length &&
        (!remainingBlocks.some((b) => b.isUserEdited) ||
         remainingBlocks.every((b, idx) => String(b.text || "").trim() === String(savedNodes[idx]?.text || "").trim()));

      if (isTemplateDisplayCapacityLimit || remainingBlocks.length === 0) {
        const restoredNodes = savedNodes.map((savedNode, index) => {
          const block = remainingBlocks[index];
          const node = { ...savedNode };
          if (block && String(block.text || "").trim()) {
            node.text = String(block.text).trim();
            copyRelayoutTextProperties(node, block);
          }
          node.id = savedNode.id;
          node.parentId = savedNode.parentId;
          node.mindLevel = savedNode.mindLevel;
          node.mindAngle = savedNode.mindAngle;
          node.x = savedNode.x;
          node.y = savedNode.y;
          node.w = savedNode.w;
          node.h = savedNode.h;
          return node;
        });

        page.objects = [root, ...restoredNodes, ...images];
        resolveNodeOverlaps(page);
        return;
      }

      // 3. 개조식 등에서 사용자가 항목을 명시적으로 삭제한 경우
      if (remainingBlocks.length < savedNodes.length) {
        const restoredNodes = savedNodes.slice(0, remainingBlocks.length).map((savedNode, index) => {
          const block = remainingBlocks[index];
          const node = { ...savedNode };
          if (block && String(block.text || "").trim()) {
            node.text = String(block.text).trim();
            copyRelayoutTextProperties(node, block);
          }
          return node;
        });
        const validIds = new Set([root.id, ...restoredNodes.map((n) => n.id)]);
        restoredNodes.forEach((node) => {
          if (!validIds.has(node.parentId)) {
            node.parentId = root.id;
            node.mindLevel = 2;
          }
        });
        page.objects = [root, ...restoredNodes, ...images];
        layoutMindmapTree(page);
        return;
      }

      // 4. 개조식 등에서 사용자가 새로운 항목을 추가한 경우
      const restoredNodes = savedNodes.map((savedNode, index) => {
        const block = remainingBlocks[index];
        const node = { ...savedNode };
        if (block && String(block.text || "").trim()) {
          node.text = String(block.text).trim();
          copyRelayoutTextProperties(node, block);
        }
        return node;
      });
      const lastNodeAtLevel = { 1: root.id };
      restoredNodes.forEach((n) => {
        lastNodeAtLevel[n.mindLevel || 2] = n.id;
      });

      for (let index = savedNodes.length; index < remainingBlocks.length; index++) {
        const block = remainingBlocks[index];
        let level = 2;
        if (typeof block.bulletLevel === "number") {
          level = clamp(2, Number(block.bulletLevel) + 1, 6);
        } else if (typeof block.mindLevel === "number") {
          level = clamp(2, Number(block.mindLevel), 6);
        }

        let parentId = lastNodeAtLevel[level - 1];
        if (!parentId) {
          for (let p = level - 1; p >= 1; p--) {
            if (lastNodeAtLevel[p]) {
              parentId = lastNodeAtLevel[p];
              break;
            }
          }
        }
        if (!parentId) parentId = root.id;

        const newNode = createMindNode(String(block.text || "").trim() || `노드 ${index + 1}`, parentId, level);
        lastNodeAtLevel[level] = newNode.id;
        for (let l = level + 1; l <= 6; l++) {
          delete lastNodeAtLevel[l];
        }
        copyRelayoutTextProperties(newNode, block);
        restoredNodes.push(newNode);
      }

      page.objects = [root, ...restoredNodes, ...images];
      layoutMindmapTree(page);
      return;
    }
  }

  // 기본 구축 (스냅샷이 없는 최초 마인드맵 전환)
  const root = createTextObject("mind-root", rootText, 41, 44, 18, 12, {
    item: false, node: true, root: true, mindLevel: 1
  });
  if (snapshotContent.title) copyRelayoutTextProperties(root, snapshotContent.title);

  const remainingBlocks = snapshotContent.title
    ? snapshotContent.blocks
    : snapshotContent.blocks.slice(1);

  const sourceBlocks = remainingBlocks.length
    ? remainingBlocks
    : [{ text: "CONTEXT" }, { text: "METHOD" }, { text: "PROCESS" }, { text: "RESULT" }];

  const lastNodeAtLevel = { 1: root.id };

  const nodes = sourceBlocks.map((block, index) => {
    let level = 2;
    if (typeof block.bulletLevel === "number") {
      level = clamp(2, Number(block.bulletLevel) + 1, 6);
    } else if (typeof block.mindLevel === "number") {
      level = clamp(2, Number(block.mindLevel), 6);
    }

    let parentId = lastNodeAtLevel[level - 1];
    if (!parentId) {
      for (let p = level - 1; p >= 1; p--) {
        if (lastNodeAtLevel[p]) {
          parentId = lastNodeAtLevel[p];
          break;
        }
      }
    }
    if (!parentId) parentId = root.id;

    const node = createMindNode(String(block.text || "").trim() || `노드 ${index + 1}`, parentId, level);
    lastNodeAtLevel[level] = node.id;
    for (let l = level + 1; l <= 6; l++) {
      delete lastNodeAtLevel[l];
    }

    if (typeof block.animOrder === "number" && block.animOrder > 0) {
      node.animOrder = block.animOrder;
    }
    ["animType", "animIn", "animOut"].forEach((key) => {
      if (block[key] !== undefined && block[key] !== null) node[key] = block[key];
    });
    return node;
  });

  page.objects = [root, ...nodes, ...images];
  layoutMindmapTree(page);
  saveMindmapSnapshotIfActive(page);
}

function restoreSnapshotTitle(page, snapshotContent) {
  const title = page.objects.find((object) => object.role === "page-title");
  if (!title || !snapshotContent.title) return;

  const isFromMindmap = Boolean(
    snapshotContent.title.root ||
    snapshotContent.title.role === "mind-root" ||
    snapshotContent.title.role !== "page-title"
  );

  copyRelayoutTextProperties(title, snapshotContent.title);
  if (snapshotContent.title.html) title.html = snapshotContent.title.html;

  if (!isFromMindmap) {
    if (snapshotContent.title.x !== undefined) title.x = snapshotContent.title.x;
    if (snapshotContent.title.y !== undefined) title.y = snapshotContent.title.y;
    if (snapshotContent.title.w !== undefined) title.w = snapshotContent.title.w;
    if (snapshotContent.title.h !== undefined) title.h = snapshotContent.title.h;
  } else {
    // 마인드맵에서 전환된 경우 슬라이드 상단 기본 제목 위치(x: 7, y: 7, w: 86, h: 16) 및 좌측 정렬 보장
    title.x = 7;
    title.y = 7;
    title.w = 86;
    title.h = 16;
    title.textAlign = "left";
  }

  // 안전 가드: 어떤 경로로든 page-title이 슬라이드 중앙이나 하단으로 밀려 본문 개체와 겹치지 않도록 방지
  if (title.y > 20 || title.y + title.h > 30) {
    title.y = 7;
    title.h = Math.min(title.h || 16, 16);
  }
}

function applySnapshotBlocksToTargets(blocks, targets) {
  targets.forEach((target, index) => {
    const source = blocks[index];
    if (!source) {
      target.text = "";
      return;
    }
    copyRelayoutTextProperties(target, source);
  });
  if (blocks.length > targets.length && targets.length) {
    const overflow = blocks.slice(targets.length).map((block) => block.text).join("\n");
    targets.at(-1).text = `${targets.at(-1).text}\n${overflow}`.trim();
    // 리치 텍스트(html)가 있으면 렌더가 html을 우선해 넘친 내용이 보이지 않으므로 텍스트 기준으로 되돌린다.
    delete targets.at(-1).html;
    const anyUserEdited = blocks.slice(targets.length - 1).some((b) => b.isUserEdited);
    if (!anyUserEdited) {
      targets.at(-1).isUserEdited = false;
    }
  }
}

function changeLayoutVariantPreservingContent(page, variant) {
  saveMindmapSnapshotIfActive(page);
  delete page.imageDeleted;
  const snapshotContent = getLayoutContentSnapshot(page);
  page.template = "object";
  page.objectCategory = "layout";
  page.variant = variant;

  if (variant === "image_full") {
    if (snapshotContent.blocks.length > 0 || snapshotContent.title) {
      page.imageFullTextSnapshot = snapshotContent;
    }
    buildObjectTemplate(page, 1);
    page.objects = page.objects.filter((o) => o.type !== "text");
    return;
  }

  const minimum = getLayoutMinimumCount(variant);
  const maximum = getLayoutMaximumCount(variant);
  let itemCount = clamp(minimum, snapshotContent.blocks.length || getLayoutDefaultCount(variant), maximum);
  buildObjectTemplate(page, itemCount);

  let targets = page.objects.filter((object) => object.type === "text" && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(object.role));
  const supplementalCount = Math.max(0, targets.length - itemCount);
  const adjustedCount = clamp(minimum, Math.max(1, snapshotContent.blocks.length - supplementalCount), maximum);
  if (adjustedCount !== itemCount) {
    itemCount = adjustedCount;
    buildObjectTemplate(page, itemCount);
    targets = page.objects.filter((object) => object.type === "text" && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(object.role));
  }

  restoreSnapshotTitle(page, snapshotContent);

  const table = page.objects.find((object) => object.type === "table");
  if (table) {
    if (snapshotContent.tableCells) {
      table.cells = snapshotContent.tableCells;
      if (snapshotContent.tableFormat) {
        const rowCount = table.cells.length;
        const colCount = table.cells[0]?.length || 0;
        Object.entries(snapshotContent.tableFormat).forEach(([key, value]) => {
          // colWidths/rowHeights는 표 크기가 일치할 때만 유효
          if (key === "colWidths" && (!Array.isArray(value) || value.length !== colCount)) return;
          if (key === "rowHeights" && (!Array.isArray(value) || value.length !== rowCount)) return;
          table[key] = JSON.parse(JSON.stringify(value));
        });
      }
    } else {
      const validBlocks = snapshotContent.blocks.filter((b) => String(b.text || "").trim() && b.text.trim() !== "내용");
      table.cells = [
        ["항목", "상세 내용"],
        ...(validBlocks.length
          ? validBlocks.map((block, idx) => [`항목 ${idx + 1}`, String(block.text || "").trim()])
          : Array.from({ length: itemCount }, (_, idx) => [`항목 ${idx + 1}`, "상세 내용을 입력하세요"]))
      ];
    }
    targets.forEach((target) => { target.text = ""; });
    return;
  }

  applySnapshotBlocksToTargets(snapshotContent.blocks, targets);
}

function changeDiagramVariantPreservingContent(page, variant) {
  saveMindmapSnapshotIfActive(page);
  const snapshotContent = getLayoutContentSnapshot(page);
  page.template = "object";
  page.objectCategory = "diagram";
  page.variant = variant;

  if (SVG_DIAGRAM_VARIANTS.has(variant)) {
    // Switching into quadrant via template picker defaults to the upgraded 2x2 SVG matrix
    page.quadrantLegacyMode = false;
    const samples = window.PptSvgDiagramSamples;
    const titleText = snapshotContent.title?.text || "";
    const previousSvg = page.objects.find((o) => o.type === "svg-diagram");
    const keepOwnText = previousSvg && previousSvg.diagramType === variant && previousSvg.rawText;
    const rawText = keepOwnText
      ? previousSvg.rawText
      : samples?.fromBlocksToDiagramText
        ? samples.fromBlocksToDiagramText(variant, snapshotContent.blocks, titleText)
        : (samples?.getDefaultText?.(variant) || "");

    buildObjectTemplate(page, getDiagramDefaultCount(variant));
    restoreSnapshotTitle(page, snapshotContent);

    const svgObj = page.objects.find((o) => o.type === "svg-diagram");
    if (svgObj) {
      svgObj.rawText = rawText;
      svgObj.sourceBlocks = snapshotContent.blocks.map((b) => ({
        type: "text",
        role: b.role || "diagram-source",
        text: String(b.text || ""),
        x: Number(b.x) || 0,
        y: Number(b.y) || 0
      }));
      if (previousSvg?.diagramConfig) {
        svgObj.diagramConfig = { ...previousSvg.diagramConfig };
      }
    }
    return;
  }

  const count = clamp(
    getDiagramMinimumCount(variant),
    snapshotContent.blocks.length || getDiagramDefaultCount(variant),
    getDiagramMaximumCount(variant)
  );
  buildObjectTemplate(page, count);
  restoreSnapshotTitle(page, snapshotContent);
  const targets = page.objects.filter((object) => object.type === "text" && !LAYOUT_CONTENT_EXCLUDED_ROLES.has(object.role));
  applySnapshotBlocksToTargets(snapshotContent.blocks, targets);
}

function parseChartNumber(value) {
  const text = String(value ?? "").replaceAll(",", "").trim();
  if (!text || /^\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?(?:\s|$)/.test(text)) return null;
  const matches = [...text.matchAll(/-?\d+(?:\.\d+)?/g)].filter((match) => {
    const before = text[match.index - 1] || "";
    const after = text[match.index + match[0].length] || "";
    return !["/", ":"].includes(before) && !["/", ":"].includes(after);
  });
  if (!matches.length) return null;
  const match = matches.at(-1);
  const number = Number(match[0]);
  return Number.isFinite(number) ? { value: Math.max(0, number), token: match[0] } : null;
}

function chartDataFromTable(cells) {
  if (!Array.isArray(cells) || cells.length < 2) return [];
  const headers = cells[0].map((cell) => String(cell || "").trim());
  const data = [];
  cells.slice(1).forEach((row, rowIndex) => {
    const rowLabel = String(row[0] || `항목 ${rowIndex + 1}`).trim();
    row.slice(1).forEach((cell, columnOffset) => {
      const parsed = parseChartNumber(cell);
      if (!parsed || data.length >= CHART_MAX_ITEMS) return;
      const header = headers[columnOffset + 1];
      data.push({ label: normalizeAiText(header ? `${rowLabel} · ${header}` : rowLabel, 40), value: parsed.value });
    });
  });
  return data;
}

function chartDataFromBlocks(blocks) {
  const numeric = [];
  blocks.forEach((block, index) => {
    const text = String(block.text || "").trim();
    const parsed = parseChartNumber(text);
    if (!text || !parsed || numeric.length >= CHART_MAX_ITEMS) return;
    const label = normalizeAiText(text.replace(parsed.token, "").replace(/[:：·|\-]+\s*$/, "").trim(), 40) || `항목 ${index + 1}`;
    numeric.push({ label, value: parsed.value });
  });
  if (numeric.length >= CHART_MIN_ITEMS) return numeric;
  return blocks
    .filter((block) => String(block.text || "").trim())
    .slice(0, CHART_MAX_ITEMS)
    .map((block, index) => ({ label: normalizeAiText(block.text, 40) || `항목 ${index + 1}`, value: 1 }));
}

function changeChartVariantPreservingContent(page, variant) {
  saveMindmapSnapshotIfActive(page);
  const snapshotContent = getLayoutContentSnapshot(page);
  const sourceBlocks = snapshotContent.blocks.map((block) => ({
    type: "text",
    role: block.role || "chart-source",
    text: String(block.text || ""),
    x: Number(block.x) || 0,
    y: Number(block.y) || 0,
    textColor: block.textColor,
    fontSize: block.fontSize,
    textAlign: block.textAlign
  }));

  if (REPORT_CHART_VARIANTS.has(variant)) {
    const prevReport = page.objects.find((o) => o.type === "report-chart");
    const samples = window.PptReportChartSamples;
    const legacyChart = page.objects.find((o) => o.type === "chart");
    let rawText = "";
    if (prevReport && prevReport.chartType === variant && prevReport.rawText) {
      rawText = prevReport.rawText;
    } else if (legacyChart && DUAL_MODE_CHART_VARIANTS.has(variant) && samples?.fromLegacyChartToReportText) {
      rawText = samples.fromLegacyChartToReportText(variant, getChartData(legacyChart), snapshotContent.title?.text || "");
    } else {
      rawText = samples?.getDefaultText?.(variant) || "";
    }

    page.template = "object";
    page.objectCategory = "chart";
    page.variant = variant;
    page.chartLegacyMode = false;
    buildObjectTemplate(page, 4);
    restoreSnapshotTitle(page, snapshotContent);

    const rc = page.objects.find((o) => o.type === "report-chart");
    if (rc) {
      rc.rawText = rawText;
      rc.sourceBlocks = sourceBlocks;
      if (prevReport?.chartConfig) {
        rc.chartConfig = { ...prevReport.chartConfig };
      }
    }
    return;
  }

  let data = snapshotContent.chartData.length >= CHART_MIN_ITEMS
    ? snapshotContent.chartData
    : chartDataFromTable(snapshotContent.tableCells);
  if (data.length < CHART_MIN_ITEMS) data = chartDataFromBlocks(sourceBlocks);

  page.template = "object";
  page.objectCategory = "chart";
  page.variant = variant;
  page.chartLegacyMode = true;
  buildObjectTemplate(page, Math.max(data.length, CHART_MIN_ITEMS));
  restoreSnapshotTitle(page, snapshotContent);
  const chart = page.objects.find((object) => object.type === "chart");
  if (!chart) return;
  if (data.length >= CHART_MIN_ITEMS) chart.data = data.slice(0, CHART_MAX_ITEMS);
  chart.sourceBlocks = sourceBlocks;
  chart.x = 5;
  chart.y = 19;
  chart.w = 90;
  chart.h = 75;
}

function getVariantTitle(page) {
  const collection = page.objectCategory === "layout" ? layouts : page.objectCategory === "diagram" ? diagrams : charts;
  return collection[page.variant]?.name?.toUpperCase() || "OBJECT PAGE";
}

function addCardLayoutWithColumns(page, count, cols) {
  const columns = clamp(1, cols, 4);
  const rows = Math.ceil(count / columns);
  const gapX = 3;
  const gapY = 4;
  const areaW = 84;
  const areaH = 55;
  const w = (areaW - gapX * (columns - 1)) / columns;
  const h = Math.min(48, (areaH - gapY * (rows - 1)) / rows);
  const startX = 50 - areaW / 2;
  const startY = 28;

  for (let i = 0; i < count; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    page.objects.push(createTextObject(
      "card",
      `항목 ${i + 1}\n세부 핵심 내용을 입력하세요`,
      startX + col * (w + gapX),
      startY + row * (h + gapY),
      w,
      h,
      { item: true, textAlign: "left", sequence: i }
    ));
  }
}

function addSideAccentLayoutWithColumns(page, count, cols) {
  const columns = clamp(1, cols, 4);
  const rows = Math.ceil(count / columns);
  const gapX = 3;
  const gapY = 4;
  const areaW = 84;
  const areaH = 55;
  const w = (areaW - gapX * (columns - 1)) / columns;
  const h = Math.min(48, (areaH - gapY * (rows - 1)) / rows);
  const startX = 50 - areaW / 2;
  const startY = 28;

  for (let i = 0; i < count; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    page.objects.push(createTextObject(
      "side-accent-card",
      `항목 ${i + 1}\n핵심 인사이트 및 상세 설명을 입력하세요`,
      startX + col * (w + gapX),
      startY + row * (h + gapY),
      w,
      h,
      { item: true, textAlign: "left", sequence: i }
    ));
  }
}

function addTableLayout(page, count) {
  page.objects.push({
    id: createId("table"), type: "table", role: "table", x: 8, y: 25, w: 84, h: 66, item: true,
    cells: [
      ["항목", "현재", "목표"],
      ...Array.from({ length: count }, (_, index) => [`항목 ${index + 1}`, "내용", "내용"])
    ]
  });
}

function addCompareLayout(page, count) {
  const visibleCount = Math.max(2, Math.min(4, count));
  const w = 78 / visibleCount;
  for (let i = 0; i < visibleCount; i += 1) {
    page.objects.push(createTextObject("compare-card", i === 0 ? "BEFORE" : i === 1 ? "AFTER" : `OPTION ${i + 1}`, 8 + i * (w + 3), 32, w, 48, { item: true }));
  }
}

function addLayoutBanner(page, text, y = 24, h = 12) {
  page.objects.push(createTextObject("layout-banner", text, 8, y, 84, h, { textAlign: "left" }));
}

function addResponsiveCards(page, count, role, textFactory, area) {
  const columns = Math.min(count, area.columns || (count <= 4 ? count : 3));
  const rows = Math.ceil(count / columns);
  const gapX = area.gapX ?? 2;
  const gapY = area.gapY ?? 3;
  const width = (area.w - gapX * (columns - 1)) / columns;
  const height = (area.h - gapY * (rows - 1)) / rows;
  for (let index = 0; index < count; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    page.objects.push(createTextObject(
      role,
      textFactory(index),
      area.x + column * (width + gapX),
      area.y + row * (height + gapY),
      width,
      height,
      { item: true, textAlign: "left", sequence: index }
    ));
  }
}

function addTableStatsLayout(page, count) {
  page.objects.push({
    id: createId("table"), type: "table", role: "table", x: 7, y: 25, w: 58, h: 66, item: false,
    cells: [
      ["구분", "항목 A", "항목 B"],
      ["데이터 1", "내용", "내용"],
      ["데이터 2", "내용", "내용"],
      ["데이터 3", "내용", "내용"],
      ["데이터 4", "내용", "내용"]
    ]
  });
  addResponsiveCards(page, count, "stat-card", (index) => `${(index + 1) * 100}%\n지표 ${index + 1}\n보조 설명`, { x: 69, y: 25, w: 24, h: 66, columns: 1, gapX: 2, gapY: 2 });
}

function addSummaryLeftLayout(page, count) {
  page.objects.push(createTextObject(
    "notice-panel",
    "요약\n+120%\n핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
    6, 25, 28, 64,
    { textAlign: "left" }
  ));
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n세부 내용 설명을 입력하세요`, {
    x: 37, y: 25, w: 57, h: 64, columns: count <= 3 ? 1 : 2, gapX: 2, gapY: 2
  });
}

function addSummaryRightLayout(page, count) {
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n세부 내용 설명을 입력하세요`, {
    x: 6, y: 25, w: 57, h: 64, columns: count <= 3 ? 1 : 2, gapX: 2, gapY: 2
  });
  page.objects.push(createTextObject(
    "notice-panel",
    "요약\n+120%\n핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
    66, 25, 28, 64,
    { textAlign: "left" }
  ));
}

function addSummaryTopLayout(page, count) {
  page.objects.push(createTextObject(
    "notice-panel",
    "요약\n+120%\n상단 핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
    8, 24, 84, 16,
    { textAlign: "left" }
  ));
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n세부 내용 설명을 입력하세요`, {
    x: 8, y: 44, w: 84, h: 45, gapX: 2, gapY: 3
  });
}

function addSummaryBottomLayout(page, count) {
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n세부 내용 설명을 입력하세요`, {
    x: 8, y: 24, w: 84, h: 45, gapX: 2, gapY: 3
  });
  page.objects.push(createTextObject(
    "notice-panel",
    "요약\n+120%\n하단 핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
    8, 73, 84, 16,
    { textAlign: "left" }
  ));
}

function addCompareSummaryLayout(page) {
  page.objects.push(
    createTextObject("comparison-panel", "A\n첫 번째 비교 대상\n장점과 특징을 입력하세요", 7, 27, 41, 45, { item: true, textAlign: "left", sequence: 0 }),
    createTextObject("comparison-panel", "B\n두 번째 비교 대상\n장점과 특징을 입력하세요", 52, 27, 41, 45, { item: true, textAlign: "left", sequence: 1 })
  );
  addLayoutBanner(page, "비교 결과 또는 결론을 입력하세요", 77, 11);
}

const DEFAULT_PLACEHOLDER_IMAGE = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'><rect width='100%' height='100%' fill='rgba(148,163,184,0.12)' rx='8'/><rect x='8' y='8' width='784' height='434' fill='none' stroke='rgba(100,116,139,0.55)' stroke-width='4' stroke-dasharray='12,8' rx='6'/><g transform='translate(400,200)' text-anchor='middle'><circle cx='0' cy='-20' r='50' fill='rgba(148,163,184,0.28)'/><path d='M-25,-35 h50 a5,5 0 0 1 5,5 v30 a5,5 0 0 1 -5,5 h-50 a5,5 0 0 1 -5,-5 v-30 a5,5 0 0 1 5,-5 Z M-10,-25 a8,8 0 1 0 0,16 a8,8 0 1 0 0,-16 Z M-20,5 L-5,-10 L8,3 L18,-7 L25,5 Z' fill='rgba(100,116,139,0.85)'/><text x='0' y='65' font-size='24' font-weight='800' fill='%2364748b' font-family='sans-serif'>이미지 더블클릭 또는 파일 드래그 앤 드롭</text><text x='0' y='95' font-size='18' font-weight='600' fill='%2394a3b8' font-family='sans-serif'>클릭하여 사진 파일(PNG, JPG, WebP) 교체</text></g></svg>";

function createImageObject(x, y, w, h, src = DEFAULT_PLACEHOLDER_IMAGE, name = "메인 이미지") {
  return {
    id: createId("image"),
    type: "image",
    src: src,
    name: name,
    x: x,
    y: y,
    w: w,
    h: h
  };
}

function addImageFullLayout(page, count) {
  page.objects.push(createImageObject(0, 0, 100, 100, DEFAULT_PLACEHOLDER_IMAGE, "전체 배경 이미지"));
}

function addImageCenterLayout(page, count) {
  page.objects.push(createImageObject(20, 24, 60, 48, DEFAULT_PLACEHOLDER_IMAGE, "중앙 히어로 이미지"));
  addResponsiveCards(page, count, "concept-card", (index) => `포인트 ${index + 1}\n중앙 비주얼 보조 설명 항목`, {
    x: 6, y: 76, w: 88, h: 20, columns: Math.min(count, 4), gapX: 2, gapY: 2
  });
}

function addImageLeftLayout(page, count) {
  page.objects.push(createImageObject(6, 23, 42, 68, DEFAULT_PLACEHOLDER_IMAGE, "좌측 메인 이미지"));
  addResponsiveCards(page, count, "concept-card", (index) => `주요 특징 ${index + 1}\n상세 설명 및 핵심 내용을 입력하세요`, {
    x: 51, y: 23, w: 43, h: 68, columns: count <= 3 ? 1 : 2, gapX: 2, gapY: 2
  });
}

function addImageRightLayout(page, count) {
  addResponsiveCards(page, count, "concept-card", (index) => `주요 특징 ${index + 1}\n상세 설명 및 핵심 내용을 입력하세요`, {
    x: 6, y: 23, w: 43, h: 68, columns: count <= 3 ? 1 : 2, gapX: 2, gapY: 2
  });
  page.objects.push(createImageObject(52, 23, 42, 68, DEFAULT_PLACEHOLDER_IMAGE, "우측 메인 이미지"));
}

function addImageTopLayout(page, count) {
  page.objects.push(createImageObject(6, 23, 88, 38, DEFAULT_PLACEHOLDER_IMAGE, "상단 와이드 이미지"));
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n하단 항목 상세 설명을 입력하세요`, {
    x: 6, y: 64, w: 88, h: 28, columns: Math.min(count, 4), gapX: 2, gapY: 2
  });
}

function addImageBottomLayout(page, count) {
  addResponsiveCards(page, count, "concept-card", (index) => `항목 ${index + 1}\n상단 핵심 요약 항목을 입력하세요`, {
    x: 6, y: 23, w: 88, h: 28, columns: Math.min(count, 4), gapX: 2, gapY: 2
  });
  page.objects.push(createImageObject(6, 55, 88, 38, DEFAULT_PLACEHOLDER_IMAGE, "하단 비주얼 이미지"));
}

function addFocusCardsLayout(page, count) {
  page.objects.push(createTextObject(
    "focus-panel",
    "핵심 메시지\n중앙 강조 내용을 입력하세요\n보조 설명을 입력하세요",
    8, 27, 84, 31,
    { textAlign: "center" }
  ));
  addResponsiveCards(page, count, "concept-card", (index) => `POINT ${index + 1}\n항목 ${index + 1}\n설명을 입력하세요`, {
    x: 8, y: 65, w: 84, h: 24, columns: 3, gapX: 2, gapY: 2
  });
}

function addPairedCheckWarningsLayout(page, count) {
  addResponsiveCards(page, count, "checklist-card", (index) => `${index + 1}분\n점검 카드 ${index + 1}\n확인 내용을 입력하세요`, {
    x: 4, y: 24, w: 92, h: 45, columns: 3, gapX: 2.5, gapY: 2.5
  });
  addResponsiveCards(page, count, "warning-summary-card", (index) => `주의 ${index + 1}\n경고 항목 ${index + 1}\n설명을 입력하세요`, {
    x: 4, y: 75, w: 92, h: 16, columns: 3, gapX: 2.5, gapY: 2
  });
}

function addProcessDiagram(page, count) {
  const w = Math.min(18, 75 / count);
  for (let i = 0; i < count; i += 1) {
    page.objects.push(createTextObject("diagram-node", `STEP ${i + 1}\n단계 ${i + 1}`, 8 + i * (84 / count), 43, w, 20, { item: true, node: true, sequence: i }));
  }
}

function addTimelineDiagram(page, count) {
  const presets = [
    ["아이디어 발상", "문제 정의 및 브레인스토밍"],
    ["검증", "프로토타입 테스트와 피드백"],
    ["개발", "기능 구현과 통합"],
    ["출시", "배포 및 사용자 도입"],
    ["최적화", "데이터 기반 개선 반복"]
  ];
  const span = 88 / count;
  const width = Math.min(17, span * .82);
  for (let i = 0; i < count; i += 1) {
    const centerX = 6 + span * (i + .5);
    const y = i % 2 === 0 ? 29 : 58;
    const [title, description] = presets[i] || [`시점 ${i + 1}`, "세부 내용을 입력하세요"];
    page.objects.push(createTextObject("timeline-node", `${title}\n${description}`, centerX - width / 2, y, width, 15, {
      item: true,
      node: true,
      sequence: i
    }));
  }
}

function addPyramidDiagram(page, count) {
  const H_total = 56;
  const gap = count <= 3 ? 2 : 1.5;
  const h = (H_total - (count - 1) * gap) / count;
  const W_apex_top = 0; // 정점 꼭짓점이 명확한 피라미드
  const W_base_bottom = 78;
  const Y_top = 25;

  for (let i = 0; i < count; i += 1) {
    const y_start = Y_top + i * (h + gap);
    const t_top = (y_start - Y_top) / H_total;
    const t_bottom = (y_start + h - Y_top) / H_total;

    const w_top = W_base_bottom * t_top;
    const w_bottom = W_base_bottom * t_bottom;

    const w = Number(w_bottom.toFixed(2));
    const x = Number((50 - w / 2).toFixed(2));
    const y = Number(y_start.toFixed(2));
    const height = Number(h.toFixed(2));

    let clipPath;
    if (i === 0) {
      // 최상단 개체: 꼭대기 정점이 완벽히 살아있는 정삼각 피라미드 에이펙스
      clipPath = "polygon(50% 0%, 100% 100%, 0% 100%)";
    } else {
      const x_inset_pct = ((w_bottom - w_top) / (2 * w_bottom)) * 100;
      clipPath = `polygon(${x_inset_pct.toFixed(2)}% 0%, ${(100 - x_inset_pct).toFixed(2)}% 0%, 100% 100%, 0% 100%)`;
    }

    page.objects.push(createTextObject(
      "pyramid-level",
      `단계 ${i + 1}`,
      x,
      y,
      w,
      height,
      {
        item: true,
        sequence: i,
        tierIndex: i,
        clipPath,
        pyramidApex: i === 0,
        textAlign: "center"
      }
    ));
  }
}

function addCycleDiagram(page, count) {
  const centerX = 50;
  const centerY = 55;
  const radiusX = 18;
  const radiusY = 27;
  for (let i = 0; i < count; i += 1) {
    const angle = (-Math.PI / 2) + (Math.PI * 2 * i / count);
    page.objects.push(createTextObject("cycle-node", `단계 ${i + 1}`, centerX + Math.cos(angle) * radiusX - 4.5, centerY + Math.sin(angle) * radiusY - 8, 9, 16, { item: true, node: true, sequence: i }));
  }
}

function addChainDiagram(page, count) {
  const span = 82 / count;
  const width = Math.min(16, span * .78);
  for (let index = 0; index < count; index += 1) {
    page.objects.push(createTextObject(
      "chain-node",
      `항목 ${index + 1}`,
      9 + span * index + (span - width) / 2,
      index % 2 === 0 ? 43 : 47,
      width,
      16,
      { item: true, node: true, sequence: index }
    ));
  }
}

function addRibbonArrowDiagram(page, count) {
  const span = 86 / count;
  const width = Math.min(22, span + 1.2);
  for (let index = 0; index < count; index += 1) {
    page.objects.push(createTextObject(
      "ribbon-step",
      `단계 ${index + 1}`,
      7 + span * index,
      40,
      width,
      24,
      { item: true, sequence: index }
    ));
  }
}

function addFunnelDiagram(page, count) {
  const H_total = 56;
  const gap = count <= 3 ? 2 : 1.5;
  const Y_top = 25;
  const W_top = 76;
  const W_neck = 36;
  const W_spout = 34;

  if (count <= 2) {
    const h = Number(((H_total - gap) / 2).toFixed(2));
    const x_inset = ((W_top - W_neck) / (2 * W_top)) * 100;
    page.objects.push(createTextObject(
      "funnel-level",
      "단계 1",
      Number((50 - W_top / 2).toFixed(2)),
      Y_top,
      W_top,
      h,
      {
        item: true,
        sequence: 0,
        tierIndex: 0,
        clipPath: `polygon(0% 0%, 100% 0%, ${(100 - x_inset).toFixed(2)}% 100%, ${x_inset.toFixed(2)}% 100%)`
      }
    ));
    page.objects.push(createTextObject(
      "funnel-level",
      "단계 2",
      Number((50 - W_spout / 2).toFixed(2)),
      Number((Y_top + h + gap).toFixed(2)),
      W_spout,
      h,
      {
        item: true,
        sequence: 1,
        tierIndex: 1,
        isSpout: true,
        clipPath: "polygon(3% 0%, 97% 0%, 100% 100%, 0% 100%)",
        borderRadius: "0 0 10px 10px"
      }
    ));
    return;
  }

  // count >= 3: Top stages form the convergent cone, bottom stage forms the spout nozzle
  const coneCount = count - 1;
  const spoutHeight = Number(Math.max(12, Math.min(16, (H_total / count) * 1.05)).toFixed(2));
  const remainingH = H_total - spoutHeight - (count - 1) * gap;
  const coneH = Number((remainingH / coneCount).toFixed(2));
  const totalConeH = remainingH + (coneCount - 1) * gap;

  for (let i = 0; i < coneCount; i += 1) {
    const y_start = Y_top + i * (coneH + gap);
    const t_top = (y_start - Y_top) / totalConeH;
    const t_bottom = (y_start + coneH - Y_top) / totalConeH;

    const w_top = W_top - (W_top - W_neck) * t_top;
    const w_bottom = W_top - (W_top - W_neck) * t_bottom;

    const w = Number(w_top.toFixed(2));
    const x = Number((50 - w / 2).toFixed(2));
    const y = Number(y_start.toFixed(2));

    const x_inset_pct = ((w_top - w_bottom) / (2 * w_top)) * 100;
    const clipPath = `polygon(0% 0%, 100% 0%, ${(100 - x_inset_pct).toFixed(2)}% 100%, ${x_inset_pct.toFixed(2)}% 100%)`;

    page.objects.push(createTextObject(
      "funnel-level",
      `단계 ${i + 1}`,
      x,
      y,
      w,
      coneH,
      {
        item: true,
        sequence: i,
        tierIndex: i,
        clipPath
      }
    ));
  }

  // Spout Nozzle (Bottom conversion output)
  const spoutY = Number((Y_top + coneCount * (coneH + gap)).toFixed(2));
  page.objects.push(createTextObject(
    "funnel-level",
    `단계 ${count}`,
    Number((50 - W_spout / 2).toFixed(2)),
    spoutY,
    W_spout,
    spoutHeight,
    {
      item: true,
      sequence: count - 1,
      tierIndex: count - 1,
      isSpout: true,
      clipPath: "polygon(3% 0%, 97% 0%, 100% 100%, 0% 100%)",
      borderRadius: "0 0 10px 10px"
    }
  ));
}

function addVennDiagram(page, count) {
  const width = count === 2 ? 22 : count === 3 ? 20 : 18;
  const step = count === 2 ? 14 : count === 3 ? 11 : 9.5;
  const totalWidth = width + step * (count - 1);
  const startX = 50 - totalWidth / 2;
  for (let index = 0; index < count; index += 1) {
    page.objects.push(createTextObject(
      "venn-circle",
      `영역 ${index + 1}`,
      startX + step * index,
      37 + (index % 2) * 3,
      width,
      36,
      { item: true, sequence: index, color: ["blue", "red", "yellow", "blue"][index] }
    ));
  }
}

function addTargetDiagram(page, count) {
  const outerHeight = 56;
  const innerHeight = 18;
  for (let index = 0; index < count; index += 1) {
    const height = outerHeight - index * ((outerHeight - innerHeight) / Math.max(count - 1, 1));
    const width = height * .5625;
    page.objects.push(createTextObject(
      "target-ring",
      `목표 ${index + 1}`,
      50 - width / 2,
      55 - height / 2,
      width,
      height,
      { item: true, sequence: index, color: ["blue", "yellow", "red"][index % 3] }
    ));
  }
}

function addConnectedCirclesDiagram(page, count) {
  const W_c = 12;
  const H_c = Number((W_c * (16 / 9)).toFixed(2)); // 21.33% -> 192px 정원
  const W_s = 10.5;
  const H_s = Number((W_s * (16 / 9)).toFixed(2)); // 18.67% -> 168px 정원
  const Cx = 50;
  const Cy = 54;

  const center = createTextObject(
    "connected-circle",
    "중심 주제",
    Number((Cx - W_c / 2).toFixed(2)),
    Number((Cy - H_c / 2).toFixed(2)),
    W_c,
    H_c,
    { item: true, node: true, sequence: 0, rootNode: true, borderRadius: "50%", textAlign: "center" }
  );
  page.objects.push(center);

  const satelliteCount = Math.max(0, count - 1);
  for (let index = 0; index < satelliteCount; index += 1) {
    let angle;
    let Rx = 24;
    let Ry = 25;

    if (satelliteCount === 1) {
      angle = 0;
      Rx = 23;
    } else if (satelliteCount === 2) {
      // 2개 위성은 16:9 와이드 화면에 맞춰 좌우 수평 균형 배치 (180도, 0도)
      angle = index === 0 ? Math.PI : 0;
      Rx = 24;
      Ry = 0;
    } else if (satelliteCount === 3) {
      // 3개 위성은 정삼각 대칭 (12시 정점, 4시, 8시)
      const angles = [-Math.PI / 2, Math.PI / 6, 5 * Math.PI / 6];
      angle = angles[index];
      Rx = 24;
      Ry = 25;
    } else if (satelliteCount === 4) {
      // 4개 위성은 4방향 대칭 X 배치
      const angles = [-3 * Math.PI / 4, -Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4];
      angle = angles[index];
      Rx = 23;
      Ry = 23;
    } else {
      angle = -Math.PI / 2 + (Math.PI * 2 * index) / satelliteCount;
    }

    const satCenterX = Cx + Math.cos(angle) * Rx;
    const satCenterY = Cy + Math.sin(angle) * Ry;

    page.objects.push(createTextObject(
      "connected-circle",
      `항목 ${index + 2}`,
      Number((satCenterX - W_s / 2).toFixed(2)),
      Number((satCenterY - H_s / 2).toFixed(2)),
      W_s,
      H_s,
      { item: true, node: true, sequence: index + 1, borderRadius: "50%", textAlign: "center" }
    ));
  }
}

function addQuadrantDiagram(page) {
  const labels = ["영역 1", "영역 2", "영역 3", "영역 4"];
  labels.forEach((label, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    page.objects.push(createTextObject(
      "quadrant-item",
      label,
      15 + column * 36,
      28 + row * 29,
      34,
      27,
      { item: true, sequence: index }
    ));
  });
}

function addVsDiagram(page) {
  page.objects.push(
    createTextObject("vs-node", "A", 20, 34, 22, 39, { item: true, sequence: 0, color: "blue" }),
    createTextObject("vs-label", "VS", 45, 45, 10, 16, { item: false }),
    createTextObject("vs-node", "B", 58, 34, 22, 39, { item: true, sequence: 1, color: "red" })
  );
}

const CHART_DEFAULT_DATA = {
  column: [["1분기", 42], ["2분기", 68], ["3분기", 55], ["4분기", 82], ["5분기", 64]],
  line: [["1월", 28], ["2월", 44], ["3월", 39], ["4월", 72], ["5월", 66], ["6월", 88]],
  donut: [["제품 A", 38], ["제품 B", 27], ["제품 C", 21], ["기타", 14]],
  pie: [["제품 A", 38], ["제품 B", 27], ["제품 C", 21], ["기타", 14]],
  bar: [["항목 A", 78], ["항목 B", 62], ["항목 C", 49], ["항목 D", 35], ["항목 E", 24]],
  area: [["1월", 22], ["2월", 36], ["3월", 31], ["4월", 58], ["5월", 74], ["6월", 69]]
};
const CHART_MIN_ITEMS = 2;
const CHART_MAX_ITEMS = 8;

function addChart(page, variant) {
  const source = CHART_DEFAULT_DATA[variant] || CHART_DEFAULT_DATA.column;
  page.objects.push({
    id: createId("chart"),
    type: "chart",
    role: `chart-${variant}`,
    chartType: variant,
    data: source.map(([label, value]) => ({ label, value })),
    x: 5,
    y: 19,
    w: 90,
    h: 75,
    item: false
  });
}

function addReportChart(page, variant, rawTextOverride) {
  const samples = window.PptReportChartSamples;
  const rawText = typeof rawTextOverride === "string" && rawTextOverride.trim()
    ? rawTextOverride
    : (samples?.getDefaultText?.(variant) || "");
  page.objects.push({
    id: createId("rchart"),
    type: "report-chart",
    role: `report-chart-${variant}`,
    chartType: variant,
    rawText,
    chartConfig: {
      fontSize: 13,
      colorTheme: "theme",
      customColor: "#2563eb"
    },
    x: 4,
    y: 18,
    w: 92,
    h: 77,
    item: false
  });
}

function getActiveReportChart(page) {
  if (!page || !Array.isArray(page.objects)) return null;
  if (state.selectedIds.size > 0) {
    const selected = page.objects.find((o) => state.selectedIds.has(o.id) && o.type === "report-chart");
    if (selected) return selected;
  }
  return page.objects.find((o) => o.type === "report-chart") || null;
}

function isLegacyDualChartPage(page) {
  if (!page || page.objectCategory !== "chart" || !DUAL_MODE_CHART_VARIANTS.has(page.variant)) return false;
  if (page.objects.some((o) => o.type === "report-chart")) return false;
  return page.objects.some((o) => o.type === "chart" && DUAL_MODE_CHART_VARIANTS.has(o.chartType));
}

function toggleReportChartMode(page) {
  if (!page || page.objectCategory !== "chart" || !DUAL_MODE_CHART_VARIANTS.has(page.variant)) return;
  snapshot();
  const snapshotContent = getLayoutContentSnapshot(page);
  const legacyNow = isLegacyDualChartPage(page);
  const samples = window.PptReportChartSamples;
  if (legacyNow) {
    page.chartLegacyMode = false;
    const oldChart = page.objects.find((o) => o.type === "chart");
    const rawText = samples?.fromLegacyChartToReportText
      ? samples.fromLegacyChartToReportText(page.variant, oldChart ? getChartData(oldChart) : [], snapshotContent.title?.text || "")
      : (samples?.getDefaultText?.(page.variant) || "");
    buildObjectTemplate(page, 4);
    restoreSnapshotTitle(page, snapshotContent);
    const rc = page.objects.find((o) => o.type === "report-chart");
    if (rc) rc.rawText = rawText;
  } else {
    page.chartLegacyMode = true;
    const rc = page.objects.find((o) => o.type === "report-chart");
    let extracted = [];
    if (rc && samples?.parsers?.[page.variant]) {
      const parsed = samples.parsers[page.variant](rc.rawText || "");
      if (Array.isArray(parsed.points)) extracted = parsed.points.map((pt) => ({ label: pt.label, value: Math.max(0, pt.value) }));
      else if (Array.isArray(parsed.items)) extracted = parsed.items.map((it) => ({ label: it.label, value: Math.max(0, it.value) }));
    }
    buildObjectTemplate(page, Math.max(extracted.length, CHART_MIN_ITEMS));
    restoreSnapshotTitle(page, snapshotContent);
    const ch = page.objects.find((o) => o.type === "chart");
    if (ch && extracted.length >= CHART_MIN_ITEMS) ch.data = extracted.slice(0, CHART_MAX_ITEMS);
  }
  state.selectedIds.clear();
  render();
}

function getReportChartRenderResult(object) {
  const engine = window.PptReportChartEngine;
  if (!engine || typeof engine.render !== "function") {
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><text x="600" y="340" text-anchor="middle" fill="#475569">보고용 차트 엔진을 불러오는 중입니다...</text></svg>', width: 1200, height: 675 };
  }
  const cfg = object.chartConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
  try {
    return engine.render(object.chartType, object.rawText || "", {
      fontSize: cfg.fontSize || 13,
      colorTheme: cfg.colorTheme || "theme",
      customColor: cfg.customColor || "#2563eb",
      computedAccent: getResolvedStageAccentColor(),
      themeContext: getResolvedStageTheme()
    });
  } catch (err) {
    // 렌더 예외 하나로 슬라이드 전체 화면이 멈추지 않도록 오류 안내 SVG를 돌려준다.
    console.error("Report chart render error:", err);
    return getSvgRenderErrorResult("차트를 그리는 중 오류가 발생했습니다. 입력 데이터를 확인하세요.");
  }
}

function exportSvgPngSafely(engine, svg, fileName) {
  if (!engine?.exportPngFile) {
    showSaveToast("⚠️ PNG 내보내기 기능을 불러오지 못했습니다.");
    return;
  }
  const bgColor = getResolvedStageTheme()?.slideBg || "#ffffff";
  Promise.resolve()
    .then(() => engine.exportPngFile(svg, fileName, 2, bgColor))
    .catch((err) => {
      console.error("PNG export error:", err);
      showSaveToast("⚠️ PNG 파일을 만들지 못했습니다. SVG로 내보내기를 사용해 보세요.");
    });
}

function getSvgRenderErrorResult(message) {
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><rect x="1" y="1" width="1198" height="673" fill="#fef2f2" stroke="#fca5a5" stroke-dasharray="8 6"/><text x="600" y="340" text-anchor="middle" font-size="28" fill="#b91c1c">${escapeHtml(message)}</text></svg>`,
    width: 1200,
    height: 675,
    renderError: true
  };
}

function createReportChartElement(object) {
  if (!object.chartConfig) {
    object.chartConfig = { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
  }
  const wrapper = document.createElement("div");
  wrapper.className = `report-chart-object report-chart-${object.chartType}`;

  const viewport = document.createElement("div");
  viewport.className = "report-chart-viewport";
  viewport.innerHTML = getReportChartRenderResult(object).svg;

  const quickbar = document.createElement("div");
  quickbar.className = "svg-diagram-quickbar";
  quickbar.setAttribute("aria-label", "차트 빠른 도구");

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "svg-diagram-quick-btn";
  editBtn.textContent = "📝 데이터";
  editBtn.title = "차트 데이터 편집 창 열기";
  editBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  editBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openReportChartEditorModal(object);
  });

  const svgBtn = document.createElement("button");
  svgBtn.type = "button";
  svgBtn.className = "svg-diagram-quick-btn";
  svgBtn.textContent = "SVG";
  svgBtn.title = "SVG 파일 다운로드";
  svgBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  svgBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const res = getReportChartRenderResult(object);
    const label = charts[object.chartType]?.name || object.chartType;
    window.PptReportChartEngine?.exportSvgFile?.(res.svg, `local-ppt-${label}`);
  });

  const pngBtn = document.createElement("button");
  pngBtn.type = "button";
  pngBtn.className = "svg-diagram-quick-btn";
  pngBtn.textContent = "PNG";
  pngBtn.title = "고해상도 PNG 이미지 다운로드";
  pngBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  pngBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const res = getReportChartRenderResult(object);
    const label = charts[object.chartType]?.name || object.chartType;
    exportSvgPngSafely(window.PptReportChartEngine, res.svg, `local-ppt-${label}`);
  });

  quickbar.append(editBtn, svgBtn, pngBtn);
  wrapper.append(viewport, quickbar);

  wrapper.addEventListener("dblclick", (event) => {
    if (document.fullscreenElement || isPresentMode || isAnimMode) return;
    event.preventDefault();
    event.stopPropagation();
    openReportChartEditorModal(object);
  });

  return wrapper;
}

function updateActiveReportChartViewport(object) {
  if (!object || !stage) return;
  const el = stage.querySelector(`[data-object-id="${object.id}"] .report-chart-viewport`);
  if (!el) {
    renderStage();
    return;
  }
  el.innerHTML = getReportChartRenderResult(object).svg;
}

function getChartData(object) {
  const fallback = CHART_DEFAULT_DATA[object.chartType] || CHART_DEFAULT_DATA.column;
  const source = Array.isArray(object.data) && object.data.length ? object.data : fallback.map(([label, value]) => ({ label, value }));
  return source.map((item, index) => ({
    label: String(item?.label || `항목 ${index + 1}`),
    value: Math.max(0, Number(item?.value) || 0)
  }));
}

function createNextChartDataItem(object) {
  const data = getChartData(object);
  const number = data.length + 1;
  const label = ["line", "area"].includes(object.chartType)
    ? `${number}월`
    : object.chartType === "column"
      ? `${number}분기`
      : `항목 ${number}`;
  const average = Math.round(data.reduce((sum, item) => sum + item.value, 0) / Math.max(data.length, 1));
  return { label, value: average };
}

function getItemCount(page) {
  if (page.type === "cover") return coverItems(page).length;
  if (page.template === "bullet") return page.objects.filter((object) => object.role === "bullet-item").length;
  if (page.template === "mindmap") return page.objects.filter((object) => object.role === "mind-node").length;
  if (page.template === "object") {
    if (page.objectCategory === "chart") {
      const chart = page.objects.find((object) => object.type === "chart");
      return chart ? getChartData(chart).length : 0;
    }
    const table = TABLE_LAYOUT_VARIANTS.has(page.variant) ? page.objects.find((object) => object.type === "table") : null;
    if (table) return table.cells.length - 1;
    const countRole = ITEM_COUNT_ROLE_BY_VARIANT[page.variant];
    if (countRole) return page.objects.filter((object) => object.role === countRole).length;
    return page.objects.filter((object) => object.item && object.type !== "image").length;
  }
  return 0;
}

function getLayoutDefaultCount(variant) {
  return {
    cards_1col: 2, cards_2col: 4, cards_3col: 3, cards_4col: 4,
    sideAccent_1col: 2, sideAccent_2col: 4, sideAccent_3col: 3, sideAccent_4col: 4,
    summaryLeft: 3, summaryRight: 3, summaryTop: 4, summaryBottom: 4,
    table: 3,
    tableStats: 3
  }[variant] || 3;
}

function getLayoutMinimumCount(variant) {
  return variant === "compare" ? 2 : 1;
}

function getLayoutMaximumCount(variant) {
  return MAX_ITEMS;
}

function addSvgDiagram(page, variant, rawTextOverride) {
  const samples = window.PptSvgDiagramSamples;
  const rawText = typeof rawTextOverride === "string" && rawTextOverride.trim()
    ? rawTextOverride
    : (samples?.getDefaultText?.(variant) || "");
  page.objects.push({
    id: createId("svgdiag"),
    type: "svg-diagram",
    role: `svg-diagram-${variant}`,
    diagramType: variant,
    rawText,
    diagramConfig: {
      fontSize: 13,
      colorTheme: "theme",
      customColor: "#2563eb"
    },
    x: 4,
    y: 18,
    w: 92,
    h: 77,
    item: false
  });
}

function getActiveSvgDiagram(page) {
  if (!page || !Array.isArray(page.objects)) return null;
  if (state.selectedIds.size > 0) {
    const selected = page.objects.find((o) => state.selectedIds.has(o.id) && o.type === "svg-diagram");
    if (selected) return selected;
  }
  return page.objects.find((o) => o.type === "svg-diagram") || null;
}

function isLegacyQuadrantPage(page) {
  if (!page || page.objectCategory !== "diagram" || page.variant !== "quadrant") return false;
  if (page.objects.some((o) => o.type === "svg-diagram")) return false;
  return Boolean(page.quadrantLegacyMode) || page.objects.some((o) => o.role === "quadrant-item");
}

function toggleQuadrantMode(page) {
  if (!page || page.objectCategory !== "diagram" || page.variant !== "quadrant") return;
  snapshot();
  const snapshotContent = getLayoutContentSnapshot(page);
  const legacyNow = isLegacyQuadrantPage(page);
  if (legacyNow) {
    page.quadrantLegacyMode = false;
    const samples = window.PptSvgDiagramSamples;
    const rawText = samples?.fromBlocksToDiagramText
      ? samples.fromBlocksToDiagramText("quadrant", snapshotContent.blocks, snapshotContent.title?.text || "")
      : (samples?.getDefaultText?.("quadrant") || "");
    buildObjectTemplate(page, 4);
    restoreSnapshotTitle(page, snapshotContent);
    const svgObj = page.objects.find((o) => o.type === "svg-diagram");
    if (svgObj) {
      svgObj.rawText = rawText;
      svgObj.sourceBlocks = snapshotContent.blocks.map((b) => ({ type: "text", role: b.role || "quadrant-item", text: String(b.text || "") }));
    }
  } else {
    page.quadrantLegacyMode = true;
    const svgObj = page.objects.find((o) => o.type === "svg-diagram");
    const parsedItems = window.PptSvgDiagramSamples?.parsers?.quadrant?.(svgObj?.rawText || "")?.quadrants;
    buildObjectTemplate(page, 4);
    restoreSnapshotTitle(page, snapshotContent);
    const targets = page.objects.filter((o) => o.role === "quadrant-item");
    if (Array.isArray(parsedItems) && parsedItems.length >= 4 && targets.length >= 4) {
      // Map [topRight, topLeft, bottomRight, bottomLeft] to 2x2 grid order [topLeft, topRight, bottomLeft, bottomRight]
      const gridLabels = [parsedItems[1], parsedItems[0], parsedItems[3], parsedItems[2]];
      targets.forEach((t, i) => {
        if (gridLabels[i]) t.text = gridLabels[i];
      });
    } else {
      applySnapshotBlocksToTargets(snapshotContent.blocks, targets);
    }
  }
  state.selectedIds.clear();
  render();
}

function getResolvedStageAccentColor() {
  try {
    const target = stage || document.body;
    const cs = getComputedStyle(target);
    const val = (cs.getPropertyValue("--content-accent") || cs.getPropertyValue("--blue") || "").trim();
    if (val) return val;
  } catch {
    // Fallback
  }
  return "#2563eb";
}

function getSvgDiagramRenderResult(object) {
  const engine = window.PptSvgDiagramEngine;
  if (!engine || typeof engine.render !== "function") {
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><text x="600" y="340" text-anchor="middle" fill="#475569">SVG 엔진을 불러오는 중입니다...</text></svg>', width: 1200, height: 675 };
  }
  const cfg = object.diagramConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
  try {
    return engine.render(object.diagramType, object.rawText || "", {
      fontSize: cfg.fontSize || 13,
      colorTheme: cfg.colorTheme || "theme",
      customColor: cfg.customColor || "#2563eb",
      computedAccent: getResolvedStageAccentColor(),
      themeContext: getResolvedStageTheme()
    });
  } catch (err) {
    console.error("SVG diagram render error:", err);
    return getSvgRenderErrorResult("다이어그램을 그리는 중 오류가 발생했습니다. 입력 내용을 확인하세요.");
  }
}

function createSvgDiagramElement(object) {
  if (!object.diagramConfig) {
    object.diagramConfig = { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
  }
  const wrapper = document.createElement("div");
  wrapper.className = `svg-diagram-object svg-diagram-${object.diagramType}`;

  const viewport = document.createElement("div");
  viewport.className = "svg-diagram-viewport";
  const rendered = getSvgDiagramRenderResult(object);
  viewport.innerHTML = rendered.svg;

  const quickbar = document.createElement("div");
  quickbar.className = "svg-diagram-quickbar";
  quickbar.setAttribute("aria-label", "다이어그램 빠른 도구");

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "svg-diagram-quick-btn";
  editBtn.textContent = "📝 데이터";
  editBtn.title = "다이어그램 데이터 편집 창 열기";
  editBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  editBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openDiagramEditorModal(object);
  });

  const svgBtn = document.createElement("button");
  svgBtn.type = "button";
  svgBtn.className = "svg-diagram-quick-btn";
  svgBtn.textContent = "SVG";
  svgBtn.title = "SVG 파일로 다운로드";
  svgBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  svgBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const res = getSvgDiagramRenderResult(object);
    const label = diagrams[object.diagramType]?.name || object.diagramType;
    window.PptSvgDiagramEngine?.exportSvgFile?.(res.svg, `local-ppt-${label}`);
  });

  const pngBtn = document.createElement("button");
  pngBtn.type = "button";
  pngBtn.className = "svg-diagram-quick-btn";
  pngBtn.textContent = "PNG";
  pngBtn.title = "고해상도 PNG 이미지로 다운로드";
  pngBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  pngBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const res = getSvgDiagramRenderResult(object);
    const label = diagrams[object.diagramType]?.name || object.diagramType;
    exportSvgPngSafely(window.PptSvgDiagramEngine, res.svg, `local-ppt-${label}`);
  });

  quickbar.append(editBtn, svgBtn, pngBtn);
  wrapper.append(viewport, quickbar);

  wrapper.addEventListener("dblclick", (event) => {
    if (document.fullscreenElement || isPresentMode || isAnimMode) return;
    event.preventDefault();
    event.stopPropagation();
    openDiagramEditorModal(object);
  });

  return wrapper;
}

function updateActiveSvgDiagramViewport(object) {
  if (!object || !stage) return;
  const el = stage.querySelector(`[data-object-id="${object.id}"] .svg-diagram-viewport`);
  if (!el) {
    renderStage();
    return;
  }
  const rendered = getSvgDiagramRenderResult(object);
  el.innerHTML = rendered.svg;
}

function getDiagramDefaultCount(variant) {
  return {
    process: 4,
    timeline: 5,
    pyramid: 4,
    cycle: 4,
    chain: 4,
    ribbonArrow: 4,
    funnel: 4,
    venn: 3,
    target: 4,
    connectedCircles: 5,
    quadrant: 4,
    vs: 2,
    flowchart: 6,
    mindmapSvg: 5,
    swimlane: 5,
    gantt: 6,
    fishbone: 5,
    treemap: 6,
    sankey: 7
  }[variant] || 4;
}

function getDiagramMinimumCount(variant) {
  if (variant === "vs") return 2;
  if (variant === "quadrant") return 4;
  if (["cycle", "connectedCircles"].includes(variant)) return 3;
  return 2;
}

function getDiagramMaximumCount(variant) {
  return {
    quadrant: 4,
    vs: 2
  }[variant] || MAX_ITEMS;
}

function getSelectedActionObject(page) {
  if (state.selectedIds.size > 0) {
    const selectedSpecial = page.objects.find(
      (object) => state.selectedIds.has(object.id) && (object.type === "table" || object.type === "chart" || object.type === "svg-diagram" || object.type === "report-chart")
    );
    if (selectedSpecial) return selectedSpecial;

    const selected = page.objects.find((object) => state.selectedIds.has(object.id));
    if (selected) {
      if (page.type === "cover") return selected.role === "cover-item" ? selected : null;
      if (page.template === "mindmap") return selected.root || selected.role === "mind-node" ? selected : null;
      return selected;
    }
  }
  if (page.template === "object" && page.objectCategory === "chart") {
    return page.objects.find((object) => object.type === "report-chart" || object.type === "chart") || null;
  }
  if (page.template === "object" && page.objectCategory === "diagram" && SVG_DIAGRAM_VARIANTS.has(page.variant)) {
    const svgDiag = page.objects.find((object) => object.type === "svg-diagram");
    if (svgDiag) return svgDiag;
  }
  if (page.template === "object" && page.objectCategory === "layout" && TABLE_LAYOUT_VARIANTS.has(page.variant)) {
    return page.objects.find((object) => object.type === "table") || null;
  }
  return null;
}

function canAddTableRow(table) {
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  return table.cells.length - 1 < 30;
}

function canRemoveTableRow(table) {
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  return table.cells.length > 1;
}

function canAddTableColumn(table) {
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  const columnCount = table.cells[0]?.length || 0;
  return columnCount < 20;
}

function canRemoveTableColumn(table) {
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  const columnCount = table.cells[0]?.length || 0;
  return columnCount > 1;
}

function applyAddTableRow(table) {
  if (!canAddTableRow(table)) return false;
  const colCount = table.cells[0]?.length || 1;
  table.cells.push(Array.from({ length: colCount }, (_, index) => (index === 0 ? `항목 ${table.cells.length}` : "내용")));
  if (Array.isArray(table.rowHeights)) {
    table.rowHeights.push(30);
  }
  return true;
}

// 삭제된 행·열의 리치 텍스트/사용자 편집 표시를 정리해, 다시 추가했을 때 옛 서식이 살아나지 않게 한다.
function pruneTableCellMaps(table, shouldRemove) {
  ["cellHtml", "userEditedCells"].forEach((mapKey) => {
    const map = table[mapKey];
    if (!map || typeof map !== "object") return;
    Object.keys(map).forEach((key) => {
      const [r, c] = key.split(",").map(Number);
      if (shouldRemove(r, c)) delete map[key];
    });
  });
}

function applyRemoveTableRow(table) {
  if (!canRemoveTableRow(table)) return false;
  table.cells.pop();
  const newRowCount = table.cells.length;
  if (Array.isArray(table.rowHeights) && table.rowHeights.length > newRowCount) {
    table.rowHeights.length = newRowCount;
  }
  if (table.cellStyles) {
    Object.keys(table.cellStyles).forEach((key) => {
      const [r] = key.split(",").map(Number);
      if (r >= newRowCount) delete table.cellStyles[key];
    });
  }
  pruneTableCellMaps(table, (r) => r >= newRowCount);
  if (Array.isArray(table.mergedCells)) {
    table.mergedCells = table.mergedCells
      .filter((m) => m && m.r < newRowCount)
      .map((m) => {
        if (m.r + (m.rowSpan || 1) > newRowCount) {
          return { ...m, rowSpan: Math.max(1, newRowCount - m.r) };
        }
        return m;
      })
      .filter((m) => (m.rowSpan || 1) > 1 || (m.colSpan || 1) > 1);
  }
  if (state.selectedCell && state.selectedCell.objectId === table.id) {
    state.selectedCell.rowIndex = Math.min(state.selectedCell.rowIndex, Math.max(0, newRowCount - 1));
  }
  if (state.selectedCells && state.selectedCells.objectId === table.id && state.selectedCells.keys) {
    state.selectedCells.keys.forEach((key) => {
      const [r] = key.split(",").map(Number);
      if (r >= newRowCount) state.selectedCells.keys.delete(key);
    });
  }
  return true;
}

function applyAddTableColumn(table) {
  if (!canAddTableColumn(table)) return false;
  table.cells.forEach((row, index) => row.push(index === 0 ? `열 ${row.length + 1}` : "내용"));
  const newColCount = table.cells[0]?.length || 1;
  if (Array.isArray(table.colWidths)) {
    const newColWidth = 100 / newColCount;
    const prevSum = table.colWidths.reduce((s, w) => s + (w || 0), 0) || 100;
    const scale = (100 - newColWidth) / prevSum;
    table.colWidths = [...table.colWidths.map((w) => Math.max(3, (w || 0) * scale)), newColWidth];
  }
  return true;
}

function applyRemoveTableColumn(table) {
  if (!canRemoveTableColumn(table)) return false;
  table.cells.forEach((row) => row.pop());
  const newColCount = table.cells[0]?.length || 1;
  if (Array.isArray(table.colWidths)) {
    const sliced = table.colWidths.slice(0, newColCount);
    const sum = sliced.reduce((s, w) => s + (w || 0), 0) || 100;
    table.colWidths = sliced.map((w) => ((w || 0) / sum) * 100);
  }
  if (table.cellStyles) {
    Object.keys(table.cellStyles).forEach((key) => {
      const [, c] = key.split(",").map(Number);
      if (c >= newColCount) delete table.cellStyles[key];
    });
  }
  pruneTableCellMaps(table, (r, c) => c >= newColCount);
  if (Array.isArray(table.mergedCells)) {
    table.mergedCells = table.mergedCells
      .filter((m) => m && m.c < newColCount)
      .map((m) => {
        if (m.c + (m.colSpan || 1) > newColCount) {
          return { ...m, colSpan: Math.max(1, newColCount - m.c) };
        }
        return m;
      })
      .filter((m) => (m.rowSpan || 1) > 1 || (m.colSpan || 1) > 1);
  }
  if (state.selectedCell && state.selectedCell.objectId === table.id) {
    state.selectedCell.columnIndex = Math.min(state.selectedCell.columnIndex, Math.max(0, newColCount - 1));
  }
  if (state.selectedCells && state.selectedCells.objectId === table.id && state.selectedCells.keys) {
    state.selectedCells.keys.forEach((key) => {
      const [, c] = key.split(",").map(Number);
      if (c >= newColCount) state.selectedCells.keys.delete(key);
    });
  }
  return true;
}

function getTableMergeAt(table, r, c) {
  if (!table || !Array.isArray(table.mergedCells)) return null;
  return table.mergedCells.find((m) => (
    m &&
    r >= m.r &&
    r < m.r + (m.rowSpan || 1) &&
    c >= m.c &&
    c < m.c + (m.colSpan || 1)
  )) || null;
}

function isHiddenMergedCell(table, r, c) {
  const m = getTableMergeAt(table, r, c);
  return Boolean(m && !(m.r === r && m.c === c));
}

function getKeysForCellOrMerge(table, r, c) {
  const m = getTableMergeAt(table, r, c);
  const keys = [];
  if (m) {
    for (let rr = m.r; rr < m.r + (m.rowSpan || 1); rr++) {
      for (let cc = m.c; cc < m.c + (m.colSpan || 1); cc++) {
        keys.push(`${rr},${cc}`);
      }
    }
  } else {
    keys.push(`${r},${c}`);
  }
  return keys;
}

function getExpandedMergeBounds(table, keys) {
  if (!table || !Array.isArray(keys) || !keys.length) return null;
  const coords = keys
    .map((k) => k.split(",").map(Number))
    .filter(([r, c]) => Number.isFinite(r) && Number.isFinite(c));
  if (!coords.length) return null;
  let minR = Math.min(...coords.map(([r]) => r));
  let maxR = Math.max(...coords.map(([r]) => r));
  let minC = Math.min(...coords.map(([, c]) => c));
  let maxC = Math.max(...coords.map(([, c]) => c));

  if (Array.isArray(table.mergedCells) && table.mergedCells.length > 0) {
    let changed = true;
    while (changed) {
      changed = false;
      table.mergedCells.forEach((m) => {
        if (!m) return;
        const mMaxR = m.r + (m.rowSpan || 1) - 1;
        const mMaxC = m.c + (m.colSpan || 1) - 1;
        const overlaps = !(mMaxR < minR || m.r > maxR || mMaxC < minC || m.c > maxC);
        if (overlaps) {
          if (m.r < minR) { minR = m.r; changed = true; }
          if (mMaxR > maxR) { maxR = mMaxR; changed = true; }
          if (m.c < minC) { minC = m.c; changed = true; }
          if (mMaxC > maxC) { maxC = mMaxC; changed = true; }
        }
      });
    }
  }
  return { minR, maxR, minC, maxC, rowSpan: maxR - minR + 1, colSpan: maxC - minC + 1 };
}

function canMergeSelectedTableCells(table) {
  if (!table || table.type !== "table" || !state.selectedIds.has(table.id)) return false;
  const keys = getSelectedTableCellKeys(table.id);
  if (keys.length < 2) return false;
  const bounds = getExpandedMergeBounds(table, keys);
  if (!bounds || (bounds.rowSpan <= 1 && bounds.colSpan <= 1)) return false;
  const existingExact = Array.isArray(table.mergedCells) && table.mergedCells.some((m) => (
    m &&
    m.r === bounds.minR &&
    m.c === bounds.minC &&
    (m.rowSpan || 1) === bounds.rowSpan &&
    (m.colSpan || 1) === bounds.colSpan
  ));
  return !existingExact;
}

function canUnmergeSelectedTableCells(table) {
  if (!table || table.type !== "table" || !state.selectedIds.has(table.id)) return false;
  if (!Array.isArray(table.mergedCells) || !table.mergedCells.length) return false;
  const keys = getSelectedTableCellKeys(table.id);
  return keys.some((k) => {
    const [r, c] = k.split(",").map(Number);
    return Boolean(getTableMergeAt(table, r, c));
  });
}

function escapeCellHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function mergeSelectedTableCells(tableParam = null) {
  const table = tableParam || resolveActiveTableObject();
  if (!canMergeSelectedTableCells(table)) return false;
  const keys = getSelectedTableCellKeys(table.id);
  const bounds = getExpandedMergeBounds(table, keys);
  if (!bounds) return false;

  commitActiveTextEditing();
  stage?.querySelectorAll(".table-object [contenteditable='true']").forEach((el) => {
    el.dispatchEvent(new Event("input"));
    el.dataset.ignoreBlurSync = "true";
    el.contentEditable = "false";
  });
  activeEditingTextElement = null;
  hideTextSelectionToolbar();

  snapshot();

  const { minR, maxR, minC, maxC, rowSpan, colSpan } = bounds;
  table.mergedCells = Array.isArray(table.mergedCells) ? table.mergedCells : [];
  table.userEditedCells = table.userEditedCells || {};
  table.cellHtml = table.cellHtml || {};
  table.cellStyles = table.cellStyles || {};

  const subMerges = [];
  const remainingMerges = [];
  table.mergedCells.forEach((m) => {
    if (!m) return;
    const mMaxR = m.r + (m.rowSpan || 1) - 1;
    const mMaxC = m.c + (m.colSpan || 1) - 1;
    const inside = m.r >= minR && mMaxR <= maxR && m.c >= minC && mMaxC <= maxC;
    if (inside) {
      subMerges.push(JSON.parse(JSON.stringify(m)));
    } else {
      remainingMerges.push(m);
    }
  });

  const backup = {
    cells: {},
    cellHtml: {},
    cellStyles: {},
    userEditedCells: {},
    subMerges
  };

  const isCoveredBySubMergeNonAnchor = (r, c) => subMerges.some((m) => (
    r >= m.r && r < m.r + (m.rowSpan || 1) &&
    c >= m.c && c < m.c + (m.colSpan || 1) &&
    !(m.r === r && m.c === c)
  ));

  const textParts = [];
  const htmlParts = [];
  let fallbackStyle = null;

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const k = `${r},${c}`;
      const rawVal = table.cells?.[r]?.[c] ?? "";
      backup.cells[k] = rawVal;
      if (Object.hasOwn(table.cellHtml, k)) backup.cellHtml[k] = table.cellHtml[k];
      if (Object.hasOwn(table.cellStyles, k)) backup.cellStyles[k] = JSON.parse(JSON.stringify(table.cellStyles[k]));
      if (Object.hasOwn(table.userEditedCells, k)) backup.userEditedCells[k] = table.userEditedCells[k];

      if (!fallbackStyle && table.cellStyles[k]) {
        fallbackStyle = JSON.parse(JSON.stringify(table.cellStyles[k]));
      }

      if (!isCoveredBySubMergeNonAnchor(r, c)) {
        const trimmed = String(rawVal).trim();
        const isDefaultUnedited = r > 0 && trimmed === "내용" && !table.userEditedCells[k];
        if (trimmed && !isDefaultUnedited) {
          textParts.push(trimmed);
          htmlParts.push(table.cellHtml[k] ? table.cellHtml[k] : escapeCellHtml(trimmed));
        }
      }
    }
  }

  const anchorKey = `${minR},${minC}`;
  let mergedText = textParts.join(" ");
  let mergedHtml = htmlParts.length > 1 ? htmlParts.join(" ") : (htmlParts[0] || "");

  if (!mergedText) {
    const origAnchorVal = backup.cells[anchorKey] ?? "";
    const anchorEdited = Boolean(backup.userEditedCells[anchorKey]);
    if (minR > 0 && origAnchorVal === "내용" && !anchorEdited) {
      mergedText = "내용";
      mergedHtml = "";
    } else {
      mergedText = origAnchorVal;
      mergedHtml = backup.cellHtml[anchorKey] || "";
    }
  }

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const k = `${r},${c}`;
      if (r === minR && c === minC) {
        if (table.cells?.[r]) table.cells[r][c] = mergedText;
        if (mergedHtml && mergedHtml !== escapeCellHtml(mergedText)) {
          table.cellHtml[k] = mergedHtml;
        } else {
          delete table.cellHtml[k];
        }
        if (textParts.length > 0 || backup.userEditedCells[anchorKey]) {
          table.userEditedCells[k] = true;
        }
        if (!table.cellStyles[k] && fallbackStyle) {
          table.cellStyles[k] = fallbackStyle;
        }
      } else {
        if (table.cells?.[r]) table.cells[r][c] = "";
        delete table.cellHtml[k];
        table.userEditedCells[k] = true;
      }
    }
  }

  remainingMerges.push({
    r: minR,
    c: minC,
    rowSpan,
    colSpan,
    backup
  });
  table.mergedCells = remainingMerges;

  const mergedKeysSet = new Set();
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      mergedKeysSet.add(`${r},${c}`);
    }
  }
  state.selectedIds = new Set([table.id]);
  state.selectedCell = { objectId: table.id, rowIndex: minR, columnIndex: minC };
  state.selectedCells = {
    objectId: table.id,
    keys: mergedKeysSet,
    anchor: { rowIndex: minR, columnIndex: minC }
  };

  renderControls();
  renderStage();
  renderPages();
  const wrapper = stage?.querySelector(`[data-object-id="${table.id}"]`);
  if (wrapper) showTextToolbar(table, wrapper);
  showSaveToast(`🔗 선택한 셀(${rowSpan}×${colSpan})이 병합되었습니다.`);
  return true;
}

function unmergeSelectedTableCells(tableParam = null) {
  const table = tableParam || resolveActiveTableObject();
  if (!canUnmergeSelectedTableCells(table)) return false;

  commitActiveTextEditing();
  stage?.querySelectorAll(".table-object [contenteditable='true']").forEach((el) => {
    el.dispatchEvent(new Event("input"));
    el.dataset.ignoreBlurSync = "true";
    el.contentEditable = "false";
  });
  activeEditingTextElement = null;
  hideTextSelectionToolbar();

  const selectedKeys = getSelectedTableCellKeys(table.id);
  const targetMerges = new Set();
  selectedKeys.forEach((k) => {
    const [r, c] = k.split(",").map(Number);
    const m = getTableMergeAt(table, r, c);
    if (m) targetMerges.add(m);
  });
  if (!targetMerges.size) return false;

  snapshot();

  table.userEditedCells = table.userEditedCells || {};
  table.cellHtml = table.cellHtml || {};
  table.cellStyles = table.cellStyles || {};

  const restoredKeys = new Set();
  let firstAnchor = null;

  const remainingMerges = (table.mergedCells || []).filter((m) => !targetMerges.has(m));

  targetMerges.forEach((m) => {
    if (!firstAnchor) firstAnchor = { rowIndex: m.r, columnIndex: m.c };
    const maxR = Math.min((table.cells?.length || 1) - 1, m.r + (m.rowSpan || 1) - 1);
    const maxC = Math.min((table.cells?.[0]?.length || 1) - 1, m.c + (m.colSpan || 1) - 1);
    const b = m.backup || {};

    for (let r = m.r; r <= maxR; r++) {
      for (let c = m.c; c <= maxC; c++) {
        const k = `${r},${c}`;
        restoredKeys.add(k);
        if (b.cells && Object.hasOwn(b.cells, k)) {
          if (table.cells?.[r]) table.cells[r][c] = b.cells[k];
        } else if (!(r === m.r && c === m.c)) {
          if (table.cells?.[r]) table.cells[r][c] = r === 0 ? `열 ${c + 1}` : "내용";
        }

        if (b.cellHtml && Object.hasOwn(b.cellHtml, k)) {
          table.cellHtml[k] = b.cellHtml[k];
        } else {
          delete table.cellHtml[k];
        }

        if (b.cellStyles && Object.hasOwn(b.cellStyles, k)) {
          table.cellStyles[k] = JSON.parse(JSON.stringify(b.cellStyles[k]));
        } else {
          delete table.cellStyles[k];
        }

        if (b.userEditedCells && Object.hasOwn(b.userEditedCells, k)) {
          table.userEditedCells[k] = b.userEditedCells[k];
        } else {
          delete table.userEditedCells[k];
        }
      }
    }

    if (Array.isArray(b.subMerges) && b.subMerges.length > 0) {
      b.subMerges.forEach((sub) => {
        if (sub && sub.r < (table.cells?.length || 0) && sub.c < (table.cells?.[0]?.length || 0)) {
          remainingMerges.push(JSON.parse(JSON.stringify(sub)));
        }
      });
    }
  });

  table.mergedCells = remainingMerges;

  state.selectedIds = new Set([table.id]);
  if (firstAnchor) {
    state.selectedCell = { objectId: table.id, rowIndex: firstAnchor.rowIndex, columnIndex: firstAnchor.columnIndex };
    state.selectedCells = {
      objectId: table.id,
      keys: restoredKeys,
      anchor: firstAnchor
    };
  }

  renderControls();
  renderStage();
  renderPages();
  const wrapper = stage?.querySelector(`[data-object-id="${table.id}"]`);
  if (wrapper) showTextToolbar(table, wrapper);
  showSaveToast("↩️ 병합된 셀이 병합 이전 상태로 복원되었습니다.");
  return true;
}

function getSelectedTableCellKeys(tableId) {
  if (state.selectedCells && state.selectedCells.objectId === tableId && state.selectedCells.keys?.size > 0) {
    return [...state.selectedCells.keys];
  }
  if (state.selectedCell && state.selectedCell.objectId === tableId) {
    return [`${state.selectedCell.rowIndex},${state.selectedCell.columnIndex}`];
  }
  return [];
}

function isTableCellSelected(tableId, rowIndex, columnIndex) {
  const key = `${rowIndex},${columnIndex}`;
  if (state.selectedCells && state.selectedCells.objectId === tableId && state.selectedCells.keys?.size > 0) {
    return state.selectedCells.keys.has(key);
  }
  return Boolean(
    state.selectedCell &&
    state.selectedCell.objectId === tableId &&
    state.selectedCell.rowIndex === rowIndex &&
    state.selectedCell.columnIndex === columnIndex
  );
}

function syncTableDOMCellSelection(objectId) {
  const wrapper = stage?.querySelector(`[data-object-id="${objectId}"]`);
  const tableEl = wrapper?.querySelector("table.table-object");
  if (!tableEl) return;
  tableEl.querySelectorAll("th[data-cell-key], td[data-cell-key]").forEach((cellEl) => {
    const [r, c] = cellEl.dataset.cellKey.split(",").map(Number);
    cellEl.classList.toggle("is-cell-selected", isTableCellSelected(objectId, r, c));
  });
}

function getContrastingTextColorForBg(bgColor) {
  const hex = normalizeColor(bgColor);
  if (!hex || !hex.startsWith("#") || hex.length < 7) return "#0f172a";
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? "#0f172a" : "#ffffff";
}

function moveTableCellSelectionByTab(table, delta = 1) {
  if (!table || table.type !== "table" || !Array.isArray(table.cells) || !table.cells.length) return false;
  const rowsCount = table.cells.length;
  const colsCount = table.cells[0]?.length || 1;
  const current = (state.selectedCell && state.selectedCell.objectId === table.id)
    ? state.selectedCell
    : { rowIndex: 0, columnIndex: 0 };

  const totalCells = rowsCount * colsCount;
  let nextFlatIndex = current.rowIndex * colsCount + current.columnIndex;
  let nextRow = current.rowIndex;
  let nextCol = current.columnIndex;

  for (let step = 0; step < totalCells; step++) {
    nextFlatIndex = ((nextFlatIndex + delta) % totalCells + totalCells) % totalCells;
    nextRow = Math.floor(nextFlatIndex / colsCount);
    nextCol = nextFlatIndex % colsCount;
    if (!isHiddenMergedCell(table, nextRow, nextCol)) {
      break;
    }
  }

  const nextKeys = new Set(getKeysForCellOrMerge(table, nextRow, nextCol));

  state.selectedIds = new Set([table.id]);
  state.selectedCell = { objectId: table.id, rowIndex: nextRow, columnIndex: nextCol };
  state.selectedCells = {
    objectId: table.id,
    keys: nextKeys,
    anchor: { rowIndex: nextRow, columnIndex: nextCol }
  };

  syncTableDOMCellSelection(table.id);
  renderControls();
  const wrapper = stage?.querySelector(`[data-object-id="${table.id}"]`);
  if (wrapper) showTextToolbar(table, wrapper);
  return true;
}

// SVG 다이어그램/리포트 차트 페이지는 항목을 데이터 창에서 편집한다. "+ 항목 추가"로 템플릿을 다시 만들면
// 샘플이 든 새 객체와 기존 객체가 겹칠 수 있어 막는다.
function pageHasSvgDataObject(page) {
  if (!page || page.template !== "object" || !Array.isArray(page.objects)) return false;
  return page.objects.some((object) => object.type === "svg-diagram" || object.type === "report-chart");
}

function canAddItem(page, selected) {
  if (selected?.type === "table") {
    return tableManagementAxis === "column" ? canAddTableColumn(selected) : canAddTableRow(selected);
  }
  if (selected?.type === "chart") return getChartData(selected).length < CHART_MAX_ITEMS;
  if (selected?.type === "svg-diagram" || selected?.type === "report-chart") return false;
  if (pageHasSvgDataObject(page)) return false;
  if (page.type === "cover") return getItemCount(page) < MAX_ITEMS;
  if (!selected && page.template !== "object" && page.template !== "bullet" && page.template !== "mindmap") return false;
  if ((page.template === "object" || page.objectCategory) && page.objectCategory === "layout" && getItemCount(page) >= getLayoutMaximumCount(page.variant)) return false;
  if ((page.template === "object" || page.objectCategory) && page.objectCategory === "diagram" && page.variant !== "connectedCircles" && getItemCount(page) >= getDiagramMaximumCount(page.variant)) return false;
  if (getItemCount(page) >= MAX_ITEMS) return false;
  if (page.template === "mindmap") {
    if (selected && selected.mindLevel >= 6) return false;
    return getItemCount(page) < MAX_ITEMS;
  }
  return true;
}

function canRemoveItem(page, selected) {
  if (selected?.type === "table") {
    return tableManagementAxis === "column" ? canRemoveTableColumn(selected) : canRemoveTableRow(selected);
  }
  if (selected?.type === "chart") return getChartData(selected).length > CHART_MIN_ITEMS;
  if (selected?.type === "svg-diagram" || selected?.type === "report-chart") return false;
  if (state.selectedIds.size > 0) return true;
  if (!selected) return false;
  if (page.type === "cover") return true;
  return true;
}

function addItem() {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (page.type !== "cover" && (page.type !== "content" || (!page.template && selected?.type !== "table" && selected?.type !== "chart"))) return;
  const count = getItemCount(page);
  if (!canAddItem(page, selected)) return;
  snapshot();

  if (selected?.type === "table") {
    if (tableManagementAxis === "column") {
      applyAddTableColumn(selected);
    } else {
      applyAddTableRow(selected);
    }
    state.selectedIds = new Set([selected.id]);
  } else if (selected?.type === "chart") {
    selected.data = getChartData(selected);
    selected.data.push(createNextChartDataItem(selected));
  } else if (page.type === "cover") {
    const item = createTextObject("cover-item", `추가 항목 ${count + 1}`, 18, 0, 64, 5.5, { item: true, bulletLevel: 1 });
    page.objects.push(item);
    layoutCoverItems(page);
    state.selectedIds = new Set([item.id]);
  } else if (page.template === "bullet") {
    const item = createTextObject("bullet-item", `새 핵심 내용 ${count + 1}`, 12, 0, 75, 9, { item: true, bulletLevel: selected?.bulletLevel || 1 });
    const insertIndex = selected && selected.role === "bullet-item" ? page.objects.indexOf(selected) + 1 : page.objects.length;
    page.objects.splice(insertIndex, 0, item);
    layoutBulletItems(page);
    state.selectedIds = new Set([item.id]);
  } else if (page.template === "mindmap") {
    const childCount = page.objects.filter((object) => object.parentId === selected.id).length;
    const item = createMindNode(`하위 항목 ${childCount + 1}`, selected.id, (selected.mindLevel || 1) + 1);
    page.objects.push(item);
    layoutMindmapTree(page);
    saveMindmapSnapshotIfActive(page);
    state.selectedIds = new Set([item.id]);
  } else {
    rebuildObjectTemplatePreservingContent(page, count + 1);
    state.selectedIds.clear();
  }
  hideTextToolbar();
  render();
}

function addTableColumn() {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (!selected || selected.type !== "table" || !canAddTableColumn(selected)) return;
  snapshot();
  applyAddTableColumn(selected);
  state.selectedIds = new Set([selected.id]);
  hideTextToolbar();
  render();
}

function removeTableColumn() {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (!selected || selected.type !== "table" || !canRemoveTableColumn(selected)) return;
  snapshot();
  applyRemoveTableColumn(selected);
  state.selectedIds = new Set([selected.id]);
  hideTextToolbar();
  render();
}

function deleteSelectedObjects() {
  const page = currentPage();
  if (state.selectedIds.size === 0) return false;

  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (!selectedObjects.length) return false;

  const deletable = selectedObjects;

  snapshot();

  if (page.template === "bullet") {
    page.objects = page.objects.filter((object) => !state.selectedIds.has(object.id));
    layoutBulletItems(page);
  } else if (page.template === "mindmap") {
    const deletedIds = new Set(state.selectedIds);
    let foundChild = true;
    while (foundChild) {
      foundChild = false;
      page.objects.forEach((object) => {
        if (object.parentId && deletedIds.has(object.parentId) && !deletedIds.has(object.id)) {
          deletedIds.add(object.id);
          foundChild = true;
        }
      });
    }
    page.objects = page.objects.filter((object) => !deletedIds.has(object.id));
    layoutMindmapTree(page);
    saveMindmapSnapshotIfActive(page);
  } else if (page.template === "object" || page.objectCategory === "layout") {
    const imageObjects = deletable.filter((o) => o.type === "image");
    if (imageObjects.length > 0) {
      page.imageDeleted = true;
    }

    const cardDeletable = deletable.filter((o) => o.item !== false && !["shape-box", "free-text", "page-title"].includes(o.role) && !["image", "timer"].includes(o.type));
    const removeCount = cardDeletable.length;
    const count = getItemCount(page);
    const newCount = count - removeCount;

    page.objects = page.objects.filter((object) => !state.selectedIds.has(object.id));
    if ((page.template === "object" || page.objectCategory === "layout") && removeCount > 0 && newCount > 0) {
      rebuildObjectTemplatePreservingContent(page, newCount, cardDeletable[0]);
    }
  } else {
    page.objects = page.objects.filter((object) => !state.selectedIds.has(object.id));
  }

  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  return true;
}

function bringToFrontSelectedObjects() {
  const page = currentPage();
  if (!state.selectedIds.size) return false;

  const selectedObjects = [];
  const remainingObjects = [];
  page.objects.forEach((obj) => {
    if (state.selectedIds.has(obj.id)) selectedObjects.push(obj);
    else remainingObjects.push(obj);
  });
  if (!selectedObjects.length) return false;

  snapshot();
  page.objects = [...remainingObjects, ...selectedObjects];
  renderStage();
  return true;
}

function bringForwardSelectedObjects() {
  const page = currentPage();
  if (!state.selectedIds.size) return false;

  let moved = false;
  for (let i = page.objects.length - 2; i >= 0; i--) {
    if (state.selectedIds.has(page.objects[i].id) && !state.selectedIds.has(page.objects[i + 1].id)) {
      if (!moved) { snapshot(); moved = true; }
      const temp = page.objects[i];
      page.objects[i] = page.objects[i + 1];
      page.objects[i + 1] = temp;
    }
  }
  if (moved) renderStage();
  return moved;
}

function sendBackwardSelectedObjects() {
  const page = currentPage();
  if (!state.selectedIds.size) return false;

  let moved = false;
  for (let i = 1; i < page.objects.length; i++) {
    if (state.selectedIds.has(page.objects[i].id) && !state.selectedIds.has(page.objects[i - 1].id)) {
      if (!moved) { snapshot(); moved = true; }
      const temp = page.objects[i];
      page.objects[i] = page.objects[i - 1];
      page.objects[i - 1] = temp;
    }
  }
  if (moved) renderStage();
  return moved;
}

function sendToBackSelectedObjects() {
  const page = currentPage();
  if (!state.selectedIds.size) return false;

  const selectedObjects = [];
  const remainingObjects = [];
  page.objects.forEach((obj) => {
    if (state.selectedIds.has(obj.id)) selectedObjects.push(obj);
    else remainingObjects.push(obj);
  });
  if (!selectedObjects.length) return false;

  snapshot();
  page.objects = [...selectedObjects, ...remainingObjects];
  renderStage();
  return true;
}

function removeItem() {
  const page = currentPage();
  const count = getItemCount(page);
  const selected = getSelectedActionObject(page);
  if ((page.type !== "cover" && page.type !== "content") || !canRemoveItem(page, selected)) return;

  const targetIds = new Set(state.selectedIds);
  if (selected && selected.id) targetIds.add(selected.id);
  if (targetIds.size === 0) return;

  snapshot();

  if (selected && selected.type === "table") {
    if (tableManagementAxis === "column") {
      applyRemoveTableColumn(selected);
    } else {
      applyRemoveTableRow(selected);
    }
    state.selectedIds = new Set([selected.id]);
  } else if (selected && selected.type === "chart") {
    selected.data = getChartData(selected);
    selected.data.pop();
  } else if (page.type === "cover") {
    page.objects = page.objects.filter((object) => !targetIds.has(object.id));
    layoutCoverItems(page);
    state.selectedIds.clear();
  } else if (page.template === "bullet") {
    page.objects = page.objects.filter((object) => !targetIds.has(object.id));
    layoutBulletItems(page);
    state.selectedIds.clear();
  } else if (page.template === "mindmap") {
    const deletedIds = new Set(targetIds);
    let foundChild = true;
    while (foundChild) {
      foundChild = false;
      page.objects.forEach((object) => {
        if (object.parentId && deletedIds.has(object.parentId) && !deletedIds.has(object.id)) {
          deletedIds.add(object.id);
          foundChild = true;
        }
      });
    }
    page.objects = page.objects.filter((object) => !deletedIds.has(object.id));
    // 삭제 후 남은 노드 배치와 마인드맵 스냅샷을 갱신한다(deleteSelectedObjects와 동일).
    layoutMindmapTree(page);
    saveMindmapSnapshotIfActive(page);
    state.selectedIds.clear();
  } else {
    const selectedObjects = page.objects.filter((object) => targetIds.has(object.id));
    const removeCount = selectedObjects.length || 1;
    const newCount = count - removeCount;

    page.objects = page.objects.filter((object) => !targetIds.has(object.id));
    if ((page.template === "object" || page.objectCategory === "layout") && newCount > 0) {
      rebuildObjectTemplatePreservingContent(page, newCount, selectedObjects[0] || selected);
    }
    state.selectedIds.clear();
  }
  hideTextToolbar();
  render();
}

function getObjectHierarchyLevel(obj) {
  if (typeof obj.mindLevel === "number") return `mind-${obj.mindLevel}`;
  if (typeof obj.bulletLevel === "number") return `bullet-${obj.bulletLevel}`;
  if (obj.role) return `role-${obj.role}`;
  return "default";
}

function areSelectedObjectsSameLevel(mergeableCards) {
  if (mergeableCards.length < 2) return false;
  const firstLevel = getObjectHierarchyLevel(mergeableCards[0]);
  return mergeableCards.every((obj) => getObjectHierarchyLevel(obj) === firstLevel);
}

function mergeSelectedCards() {
  const page = currentPage();
  if (page.type !== "content") return false;

  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  const mergeableCards = selectedObjects.filter((obj) => obj.type === "text" || obj.item || obj.role);

  if (mergeableCards.length < 2 || !areSelectedObjectsSameLevel(mergeableCards)) return false;

  const minX = Math.min(...mergeableCards.map((obj) => Number(obj.x)));
  const minY = Math.min(...mergeableCards.map((obj) => Number(obj.y)));
  const maxX = Math.max(...mergeableCards.map((obj) => Number(obj.x) + Number(obj.w)));
  const maxY = Math.max(...mergeableCards.map((obj) => Number(obj.y) + Number(obj.h)));

  const width = Math.max(10, maxX - minX);
  const height = Math.max(10, maxY - minY);

  const combinedText = mergeableCards
    .map((obj) => (obj.text || "").trim())
    .filter(Boolean)
    .join("\n\n");

  const baseObj = mergeableCards[0];
  snapshot();

  const mergedCard = {
    id: createId("card"),
    type: "text",
    role: baseObj.role || "card",
    text: combinedText,
    x: minX,
    y: minY,
    w: width,
    h: height,
    item: true
  };

  const cardWithImage = mergeableCards.find((obj) => obj.imageSrc);
  if (cardWithImage) {
    mergedCard.imageSrc = cardWithImage.imageSrc;
  }

  const mergedIds = new Set(mergeableCards.map((obj) => obj.id));
  page.objects = page.objects.filter((obj) => !mergedIds.has(obj.id));
  page.objects.push(mergedCard);

  state.selectedIds = new Set([mergedCard.id]);
  state.guides = [];
  hideTextToolbar();
  render();
  return true;
}

function changeSelectedBulletHierarchy(direction) {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (!(page.template === "bullet" || page.type === "cover") || !selected) return false;
  const items = page.type === "cover" ? coverItems(page) : page.objects.filter((object) => object.role === "bullet-item");
  const index = items.indexOf(selected);
  const currentLevel = clamp(1, Number(selected.bulletLevel) || 1, 4);
  if (direction > 0) {
    if (index === 0) return false;
    const previousLevel = clamp(1, Number(items[index - 1].bulletLevel) || 1, 4);
    if (currentLevel >= Math.min(4, previousLevel + 1)) return false;
    snapshot();
    selected.bulletLevel = currentLevel + 1;
  } else {
    if (currentLevel === 1) return false;
    snapshot();
    selected.bulletLevel = currentLevel - 1;
  }
  if (page.type === "cover") layoutCoverItems(page);
  else layoutBulletItems(page);
  render();
  return true;
}

function render() {
  if (state.activeTextObjectId && !currentPage().objects.some((object) => object.id === state.activeTextObjectId)) hideTextToolbar();
  document.body.dataset.design = state.design;
  applyThemePalette();
  renderControls();
  renderPages();
  renderStage();
  updateUndoButton();
  if (!isPresentMode) {
    broadcastState();
  }
}

function renderControls() {
  const page = currentPage();
  const isCover = page.type === "cover";
  const designSelect = $("#designSelect");
  if (designSelect) {
    designSelect.value = state.design;
    designSelect.disabled = !isCover;
  }
  const designHint = $("#designHint");
  if (designHint) {
    designHint.textContent = isCover ? (designs[state.design]?.description || designs[state.design] || "") : "디자인 및 테마 설정은 시작 화면 모달에서 지정됩니다.";
  }
  const designSec01 = $("#designSection01");
  if (designSec01) designSec01.hidden = !isCover;
  const paletteSec = $("#paletteSection");
  if (paletteSec) paletteSec.hidden = !isCover;
  const overlaySec = $("#fixedOverlaySection");
  if (overlaySec) overlaySec.hidden = !isCover;

  if (isCover) {
    const palette = getCurrentPalette();
    [1, 2, 3].forEach((index) => {
      const hex = palette[index - 1];
      const picker = $(`#colorPicker${index}`);
      const hexInput = $(`#colorHex${index}`);
      const swatch = $(`#colorSwatch${index}`);
      if (picker) picker.value = hex;
      if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
      if (swatch) swatch.style.background = hex;
    });

    ["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
      const cfg = state.fixedOverlays?.[pos] || { text: "", size: "13px", weight: "700" };
      const textInput = $(`#overlayText_${pos}`);
      const sizeSelect = $(`#overlaySize_${pos}`);
      const weightSelect = $(`#overlayWeight_${pos}`);
      if (textInput && document.activeElement !== textInput) textInput.value = cfg.text || "";
      if (sizeSelect) sizeSelect.value = cfg.size || "13px";
      if (weightSelect) weightSelect.value = cfg.weight || "700";
    });
  }

  $("#templateSection").hidden = isCover;
  $("#itemSection").hidden = false;
  renderThemeSignaturePalette();
  const currentBadge = $("#templateCurrentBadge");
  if (currentBadge) {
    let tName = "개조식";
    if (page.template === "bullet") tName = "개조식";
    else if (page.template === "mindmap") tName = "마인드맵";
    else if (page.template === "object") {
      if (page.objectCategory === "layout") tName = layouts[page.variant]?.name || "레이아웃";
      else if (page.objectCategory === "diagram") tName = diagrams[page.variant]?.name || "다이어그램";
      else if (page.objectCategory === "chart") tName = charts[page.variant]?.name || "차트";
    }
    currentBadge.textContent = tName;
  }

  document.querySelectorAll("[data-template-id]").forEach((button) => {
    const selected = page.template === button.dataset.templateId;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll("[data-layout-variant]").forEach((button) => {
    const selected = page.template === "object" && page.objectCategory === "layout" && button.dataset.layoutVariant === page.variant;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll("[data-diagram-variant]").forEach((button) => {
    const selected = page.template === "object" && page.objectCategory === "diagram" && button.dataset.diagramVariant === page.variant;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll("[data-chart-variant]").forEach((button) => {
    const selected = page.template === "object" && page.objectCategory === "chart" && button.dataset.chartVariant === page.variant;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const itemCount = getItemCount(page);
  const selected = getSelectedActionObject(page);
  const selectedTable = selected?.type === "table" ? selected : null;
  const selectedChart = selected?.type === "chart" ? selected : null;
  const activeSvgDiagram = getActiveSvgDiagram(page);
  const activeReportChart = getActiveReportChart(page);
  const legacyDualChart = isLegacyDualChartPage(page);
  const legacyQuadrant = isLegacyQuadrantPage(page);
  const isChart = page.objectCategory === "chart";

  const chartStudioControls = $("#chartStudioControls");
  if (chartStudioControls) {
    const showChartStudio = Boolean(activeReportChart || legacyDualChart);
    chartStudioControls.hidden = !showChartStudio;
    if (showChartStudio) {
      const badgeEl = $("#chartStudioTypeBadge");
      const modeRow = $("#chartLegacyModeRow");
      const modeBtn = $("#toggleChartModeBtn");
      const svgFields = $("#chartStudioSvgFields");
      const curType = activeReportChart?.chartType || page.variant;
      const isDual = DUAL_MODE_CHART_VARIANTS.has(curType);
      if (modeRow && modeBtn) {
        modeRow.hidden = !isDual;
        modeBtn.textContent = legacyDualChart ? "✨ 보고용 분석 모드로 전환" : "↩ 간편 수치 모드로 전환";
      }
      if (svgFields) svgFields.hidden = !activeReportChart;
      if (badgeEl) {
        badgeEl.textContent = activeReportChart
          ? (charts[curType]?.name || curType)
          : `${charts[curType]?.name || curType} (간편)`;
      }
      if (activeReportChart) {
        const cfg = activeReportChart.chartConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
        const qSel = $("#chartQuickTypeSelect");
        if (qSel && document.activeElement !== qSel) qSel.value = curType;
        const dataInput = $("#chartDataInput");
        if (dataInput && document.activeElement !== dataInput) dataInput.value = activeReportChart.rawText || "";
        const hintEl = $("#chartSyntaxHint");
        if (hintEl) hintEl.textContent = window.PptReportChartSamples?.getSyntaxHint?.(curType) || "";
        const fsRange = $("#chartFontSizeRange");
        const fsInput = $("#chartFontSizeInput");
        const fsVal = String(clamp(10, Number(cfg.fontSize) || 13, 22));
        if (fsRange && document.activeElement !== fsRange) fsRange.value = fsVal;
        if (fsInput && document.activeElement !== fsInput) fsInput.value = fsVal;
        const themeKey = cfg.colorTheme || "theme";
        document.querySelectorAll(".chart-theme-swatch").forEach((btn) => {
          btn.classList.toggle("is-active", btn.dataset.chartTheme === themeKey);
        });
        const customInput = $("#chartCustomColorInput");
        if (customInput && document.activeElement !== customInput) {
          customInput.value = normalizeColor(cfg.customColor || "#2563eb");
        }
      }
    }
  }

  const diagramStudioControls = $("#diagramStudioControls");
  if (diagramStudioControls) {
    const showStudio = Boolean(activeSvgDiagram || legacyQuadrant);
    diagramStudioControls.hidden = !showStudio;
    if (showStudio) {
      const badgeEl = $("#diagramStudioTypeBadge");
      const modeRow = $("#diagramQuadrantModeRow");
      const modeBtn = $("#toggleQuadrantModeBtn");
      const svgFields = $("#diagramStudioSvgFields");
      const isQuadrantSlide = Boolean(
        (page.objectCategory === "diagram" && page.variant === "quadrant") ||
        activeSvgDiagram?.diagramType === "quadrant"
      );

      if (modeRow && modeBtn) {
        modeRow.hidden = !isQuadrantSlide;
        modeBtn.textContent = legacyQuadrant
          ? "✨ 2×2 매트릭스 (SVG) 모드로 전환"
          : "↩ 기존 4분할 카드 모드로 전환";
      }

      if (svgFields) {
        svgFields.hidden = !activeSvgDiagram;
      }

      if (badgeEl) {
        badgeEl.textContent = activeSvgDiagram
          ? (diagrams[activeSvgDiagram.diagramType]?.name || activeSvgDiagram.diagramType)
          : "4분할 카드 (기존)";
      }

      if (activeSvgDiagram) {
        const cfg = activeSvgDiagram.diagramConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
        const dataInput = $("#diagramDataInput");
        if (dataInput && document.activeElement !== dataInput) {
          dataInput.value = activeSvgDiagram.rawText || "";
        }
        const hintEl = $("#diagramSyntaxHint");
        if (hintEl) {
          hintEl.textContent = window.PptSvgDiagramSamples?.getSyntaxHint?.(activeSvgDiagram.diagramType) || "";
        }
        const fsRange = $("#diagramFontSizeRange");
        const fsInput = $("#diagramFontSizeInput");
        const fsVal = String(clamp(10, Number(cfg.fontSize) || 13, 22));
        if (fsRange && document.activeElement !== fsRange) fsRange.value = fsVal;
        if (fsInput && document.activeElement !== fsInput) fsInput.value = fsVal;

        const themeKey = cfg.colorTheme || "theme";
        document.querySelectorAll(".diagram-theme-swatch:not(.chart-theme-swatch)").forEach((btn) => {
          btn.classList.toggle("is-active", btn.dataset.diagramTheme === themeKey);
        });
        const customInput = $("#diagramCustomColorInput");
        if (customInput && document.activeElement !== customInput) {
          customInput.value = normalizeColor(cfg.customColor || "#2563eb");
        }
      }
    }
  }

  const cardImgInsertBtn = $("#cardImageInsertButton");
  const cardImgRemoveBtn = $("#cardImageRemoveButton");
  const mergeCardsBtn = $("#mergeCardsButton");

  if (mergeCardsBtn) {
    if (selectedTable) {
      const canMergeCells = canMergeSelectedTableCells(selectedTable);
      const canUnmergeCells = canUnmergeSelectedTableCells(selectedTable);
      mergeCardsBtn.disabled = !canMergeCells && !canUnmergeCells;
      mergeCardsBtn.textContent = canMergeCells
        ? "🔗 선택 셀 병합 (단축키 M)"
        : canUnmergeCells
          ? "↩️ 셀 병합 해제 (단축키 M)"
          : "🧩 카드 합치기 (단축키 M)";
    } else {
      const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
      const mergeableCards = selectedObjects.filter((obj) => obj.type === "text" || obj.item || obj.role);
      mergeCardsBtn.disabled = mergeableCards.length < 2 || !areSelectedObjectsSameLevel(mergeableCards);
      mergeCardsBtn.textContent = "🧩 카드 합치기 (단축키 M)";
    }
  }

  if (cardImgInsertBtn && cardImgRemoveBtn) {
    const isObjectSelected = Boolean(selected && selected.type !== "image" && selected.type !== "table" && selected.type !== "chart");
    cardImgInsertBtn.disabled = !isObjectSelected;
    cardImgInsertBtn.textContent = selected?.imageSrc ? "📷 카드 이미지 수정" : "📷 카드 이미지 삽입";
    cardImgRemoveBtn.hidden = !selected?.imageSrc;
  }
  $("#tableAxisLabel").hidden = true;
  $("#tableAxisSelect").value = tableManagementAxis;
  const tableDimControls = $("#tableDimensionControls");
  if (tableDimControls) {
    tableDimControls.hidden = !selectedTable;
    if (selectedTable) {
      const selectedKeys = getSelectedTableCellKeys(selectedTable.id);
      const currentCell = (state.selectedCell && state.selectedCell.objectId === selectedTable.id) ? state.selectedCell : { rowIndex: 0, columnIndex: 0 };
      const colsCount = selectedTable.cells[0]?.length || 1;
      const colWInput = $("#tableColWidthInput");
      const rowHInput = $("#tableRowHeightInput");
      const colW = selectedTable.colWidths?.[currentCell.columnIndex] ?? Math.round(100 / colsCount);
      const rowH = selectedTable.rowHeights?.[currentCell.rowIndex] ?? (currentCell.rowIndex === 0 ? 38 : 30);
      if (colWInput && document.activeElement !== colWInput) colWInput.value = Math.round(colW);
      if (rowHInput && document.activeElement !== rowHInput) rowHInput.value = Math.round(rowH);

      const canMergeCells = canMergeSelectedTableCells(selectedTable);
      const canUnmergeCells = canUnmergeSelectedTableCells(selectedTable);
      const mergeCellsBtn = $("#mergeTableCellsBtn");
      const unmergeCellsBtn = $("#unmergeTableCellsBtn");
      if (mergeCellsBtn) mergeCellsBtn.disabled = !canMergeCells;
      if (unmergeCellsBtn) unmergeCellsBtn.disabled = !canUnmergeCells;
      const toolbarMergeBtn = $("#toolbarMergeCellsBtn");
      const toolbarUnmergeBtn = $("#toolbarUnmergeCellsBtn");
      if (toolbarMergeBtn) toolbarMergeBtn.disabled = !canMergeCells;
      if (toolbarUnmergeBtn) toolbarUnmergeBtn.disabled = !canUnmergeCells;

      const cellInfoEl = $("#tableSelectedCellInfo");
      if (cellInfoEl) {
        const count = selectedKeys.length;
        const activeMerge = getTableMergeAt(selectedTable, currentCell.rowIndex, currentCell.columnIndex);
        const isSingleMergedSelected = activeMerge && !canMergeCells && count === (activeMerge.rowSpan || 1) * (activeMerge.colSpan || 1);
        cellInfoEl.textContent = isSingleMergedSelected
          ? `병합 셀 선택됨 (${activeMerge.rowSpan}×${activeMerge.colSpan})`
          : count > 1
            ? `셀 ${count}개 복수 선택됨`
            : count === 1
              ? `셀 1개 선택 (${currentCell.rowIndex + 1}행 ${currentCell.columnIndex + 1}열)`
              : "셀을 클릭·드래그하여 선택";
      }
      const primaryKey = `${currentCell.rowIndex},${currentCell.columnIndex}`;
      const cellStyle = selectedTable.cellStyles?.[primaryKey];
      const isHeader = currentCell.rowIndex === 0;
      const domCellEl = stage?.querySelector(`[data-object-id="${selectedTable.id}"] table [data-cell-key="${primaryKey}"]`);
      const cellBgInput = $("#tableCellBgColorInput");
      const cellTextInput = $("#tableCellTextColorInput");
      if (cellBgInput && document.activeElement !== cellBgInput) {
        let bg = (cellStyle?.bgColor && cellStyle.bgColor !== "transparent" && cellStyle.bgColor !== "none")
          ? cellStyle.bgColor
          : "";
        if (!bg && domCellEl) {
          const compBg = getComputedStyle(domCellEl).backgroundColor;
          if (compBg && compBg !== "rgba(0, 0, 0, 0)" && compBg !== "transparent") bg = compBg;
        }
        cellBgInput.value = normalizeColor(bg || (isHeader ? "#2563eb" : "#ffffff"));
      }
      if (cellTextInput && document.activeElement !== cellTextInput) {
        let tc = cellStyle?.textColor || "";
        if (!tc && domCellEl) {
          tc = getComputedStyle(domCellEl).color;
        }
        cellTextInput.value = normalizeColor(tc || (isHeader ? "#ffffff" : "#0f172a"));
      }
    }
  }
  const hasTemplateOrTable = isCover || Boolean(page.template) || Boolean(selectedTable) || Boolean(selectedChart);
  $("#addItemButton").disabled = !hasTemplateOrTable || !canAddItem(page, selected);
  $("#removeItemButton").disabled = !hasTemplateOrTable || !canRemoveItem(page, selected);
  $("#addItemButton").textContent = selectedChart ? "+ 데이터" : selectedTable ? `+ ${tableManagementAxis === "column" ? "열" : "행"}` : "+ 항목";
  $("#removeItemButton").textContent = selectedChart ? "− 데이터" : selectedTable ? `− ${tableManagementAxis === "column" ? "열" : "행"}` : "− 항목";
  const addTableColBtn = $("#addTableColButton");
  const removeTableColBtn = $("#removeTableColButton");
  if (addTableColBtn && removeTableColBtn) {
    const showColBtns = Boolean(selectedTable && tableManagementAxis !== "column");
    addTableColBtn.hidden = !showColBtns;
    removeTableColBtn.hidden = !showColBtns;
    addTableColBtn.disabled = !selectedTable || !canAddTableColumn(selectedTable);
    removeTableColBtn.disabled = !selectedTable || !canRemoveTableColumn(selectedTable);
  }
  $("#itemHint").textContent = activeReportChart
    ? "아래 '보고용 차트 데이터 & 스타일'에서 수치 메모·글자 크기·테마를 수정하고 SVG/PNG로 저장하세요."
    : activeSvgDiagram
    ? "아래 '다이어그램 데이터 & 스타일'에서 텍스트·글자 크기·단색 테마를 수정하고 SVG/PNG로 저장할 수 있습니다."
    : selectedTable
    ? "테이블이 선택되었습니다. + 행, − 행, + 열, − 열 버튼으로 행과 열 개수를 조정할 수 있습니다."
    : selectedChart || isChart
      ? `데이터 ${itemCount}개 · 2~8개까지 추가·삭제하고 숫자를 수정할 수 있습니다.`
      : isCover
        ? selected ? `현재 ${selected.bulletLevel || 1}단계 선택 · Tab: 하위 위계 · Shift+Tab: 상위 위계` : "표지에 필요한 항목을 추가할 수 있습니다. 항목 선택 후 Tab/Shift+Tab으로 위계를 조정하세요."
        : page.template === "mindmap"
          ? selected ? `현재 ${selected.mindLevel}단계 선택 · +는 하위 항목 추가, −는 선택 가지 삭제` : `현재 항목 ${itemCount}개 · 추가하거나 삭제할 개체를 먼저 선택하세요.`
          : page.template === "bullet"
            ? selected ? `현재 ${selected.bulletLevel || 1}단계 선택 · Tab: 하위 위계 · Shift+Tab: 상위 위계` : `현재 항목 ${itemCount}개 · 항목을 선택한 뒤 Tab 또는 Shift+Tab으로 위계를 조정하세요.`
            : page.template ? `현재 항목 ${itemCount}개 · 추가하거나 삭제할 항목 개체를 먼저 선택하세요.` : "본문 템플릿을 먼저 선택하세요.";
  const animBtn = $("#toggleAnimModeButton");
  if (animBtn) {
    animBtn.classList.toggle("is-active", isAnimMode);
    animBtn.textContent = isAnimMode ? "애니메이션 모드 종료 (A / Esc)" : "애니메이션 지정 (단축키 A)";
  }

  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (selectedObjects.length >= 1) {
    const el = stage?.querySelector(`[data-object-id="${selectedObjects[0].id}"]`);
    showTextToolbar(selectedObjects[0], el, selectedObjects);
  } else {
    hideTextToolbar();
  }
  renderBgmControls();
}

let draggedPageIndex = null;
let justDropped = false;

function deleteSelectedPages() {
  const selIndices = getSelectedPageIndices();
  const deletableIndices = selIndices.filter((idx) => {
    const page = state.pages[idx];
    return page && page.type !== "cover";
  });
  if (deletableIndices.length === 0) {
    showSaveToast("⚠️ 표지는 삭제할 수 없습니다.");
    return false;
  }

  snapshot();
  // 역순 정렬하여 뒤에서부터 삭제 (인덱스 유지)
  deletableIndices.sort((a, b) => b - a).forEach((idx) => {
    state.pages.splice(idx, 1);
  });

  const maxIdx = Math.max(0, state.pages.length - 1);
  const nextActive = Math.min(Math.min(...deletableIndices), maxIdx);
  state.currentPageIndex = nextActive;
  state.selectedPageIndices = new Set([nextActive]);
  state.pageSelectionAnchor = nextActive;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  showSaveToast(`🗑️ 슬라이드 ${deletableIndices.length}개 삭제 완료`);
  return true;
}

function reorderPages(fromIndex, targetIndex) {
  if (fromIndex === null || fromIndex === undefined || isNaN(fromIndex)) return;
  if (targetIndex === null || targetIndex === undefined || isNaN(targetIndex)) return;
  if (fromIndex === targetIndex) return;

  const selIndices = getSelectedPageIndices();
  if (selIndices.includes(fromIndex) && selIndices.length > 1) {
    snapshot();
    const movingPages = selIndices.map((idx) => state.pages[idx]);
    const targetPage = state.pages[targetIndex];
    const remainingPages = state.pages.filter((_, idx) => !selIndices.includes(idx));

    let insertAt = remainingPages.indexOf(targetPage);
    if (insertAt === -1) {
      insertAt = fromIndex < targetIndex ? remainingPages.length : 0;
    } else if (fromIndex < targetIndex) {
      insertAt += 1;
    }

    remainingPages.splice(insertAt, 0, ...movingPages);
    state.pages = remainingPages;

    const newIndices = [];
    for (let i = 0; i < movingPages.length; i++) {
      newIndices.push(insertAt + i);
    }
    state.currentPageIndex = insertAt;
    state.selectedPageIndices = new Set(newIndices);
    state.pageSelectionAnchor = insertAt;
    state.selectedIds.clear();
    state.guides = [];
    hideTextToolbar();
    render();
    broadcastState();
    return;
  }

  snapshot();
  const [movedPage] = state.pages.splice(fromIndex, 1);
  state.pages.splice(targetIndex, 0, movedPage);

  state.currentPageIndex = targetIndex;
  state.selectedPageIndices = new Set([targetIndex]);
  state.pageSelectionAnchor = targetIndex;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  broadcastState();
}

function createPageThumbnailElement(page) {
  const thumbnailBox = document.createElement("div");
  thumbnailBox.className = "page-thumbnail-box";

  const miniCanvas = document.createElement("div");
  miniCanvas.className = "mini-slide-canvas";

  if (Array.isArray(page.objects)) {
    page.objects.forEach((obj) => {
      const miniObj = document.createElement("div");
      miniObj.className = "mini-canvas-object";
      miniObj.style.left = `${obj.x}%`;
      miniObj.style.top = `${obj.y}%`;
      miniObj.style.width = `${obj.w}%`;
      miniObj.style.height = `${obj.h}%`;

      if (obj.bgColor && obj.bgColor !== "transparent" && obj.bgColor !== "none") {
        miniObj.style.backgroundColor = obj.bgColor;
      }

      if (obj.borderColor && obj.borderWidth && obj.borderStyle !== "none") {
        miniObj.style.border = "0.5px solid " + obj.borderColor;
      }

      if (obj.type === "image") {
        if (obj.src) {
          const img = document.createElement("img");
          img.src = obj.src;
          img.style.width = "100%";
          img.style.height = "100%";
          img.style.objectFit = "cover";
          miniObj.append(img);
        } else {
          miniObj.style.backgroundColor = "#e2e8f0";
          miniObj.textContent = "🖼️";
          miniObj.style.fontSize = "7px";
        }
      } else if (obj.type === "table") {
        miniObj.style.backgroundColor = "#ffffff";
        miniObj.style.border = "0.5px solid #0f172a";
        miniObj.textContent = "▦";
        miniObj.style.fontSize = "8px";
        miniObj.style.color = "#2563eb";
      } else if (obj.type === "chart" || obj.type === "report-chart") {
        miniObj.style.backgroundColor = "#f8fafc";
        miniObj.style.border = "0.5px solid #2563eb";
        miniObj.textContent = "📊";
        miniObj.style.fontSize = "8px";
      } else if (obj.type === "svg-diagram") {
        miniObj.style.backgroundColor = "#f8fafc";
        miniObj.style.border = "0.5px solid #2563eb";
        miniObj.textContent = "🔀";
        miniObj.style.fontSize = "8px";
      } else if (obj.type === "timer") {
        miniObj.style.backgroundColor = "#ffffff";
        miniObj.style.border = "0.5px solid #0f172a";
        miniObj.textContent = "⏱️";
        miniObj.style.fontSize = "8px";
      } else if (obj.type === "html-card" || obj.role === "html-container") {
        miniObj.style.backgroundColor = "#ffffff";
        miniObj.style.border = "0.5px solid #2563eb";
        miniObj.textContent = "📄 HTML";
        miniObj.style.fontSize = "6px";
        miniObj.style.fontWeight = "800";
        miniObj.style.color = "#2563eb";
      } else {
        if (obj.role === "cover-title" || obj.role === "page-title") {
          miniObj.style.fontWeight = "900";
          miniObj.style.fontSize = "6px";
          miniObj.style.color = obj.textColor || "#0f172a";
          miniObj.style.lineHeight = "1.0";
          miniObj.style.padding = "0.5px";
          miniObj.style.textAlign = "center";
          miniObj.textContent = (obj.text || "").slice(0, 12);
        } else if (obj.text) {
          const isPlaceholder = isObjectDefaultPlaceholder(obj);
          miniObj.style.fontSize = "5px";
          miniObj.style.color = isPlaceholder ? "#94a3b8" : (obj.textColor || "#334155");
          if (isPlaceholder) miniObj.classList.add("is-default-placeholder");
          miniObj.style.lineHeight = "1.0";
          miniObj.style.padding = "0.5px";
          miniObj.style.whiteSpace = "nowrap";
          miniObj.style.textOverflow = "ellipsis";
          miniObj.textContent = (obj.text || "").slice(0, 16);
        } else if (obj.shapeType) {
          miniObj.style.backgroundColor = obj.bgColor || "#3b82f6";
          if (obj.borderWidth && Number(obj.borderWidth) > 0 && obj.borderStyle !== "none") {
            miniObj.style.border = "0.5px solid " + (obj.borderColor || "#0f172a");
          } else {
            miniObj.style.border = "none";
          }
          if (obj.shapeType === "circle") {
            miniObj.style.borderRadius = "50%";
          } else if (obj.shapeType === "rectangle") {
            miniObj.style.borderRadius = "0px";
          } else {
            miniObj.style.borderRadius = "2px";
          }
          if (obj.rotation) miniObj.style.transform = `rotate(${obj.rotation}deg)`;
        } else if (obj.role === "mind-node" || obj.role === "mind-root") {
          miniObj.style.backgroundColor = obj.bgColor || "var(--content-accent, #2563eb)";
          miniObj.style.borderRadius = "2px";
        } else if (obj.item) {
          miniObj.style.backgroundColor = "#ffffff";
          miniObj.style.border = "0.5px solid #cbd5e1";
        }
      }

      miniCanvas.append(miniObj);
    });
  }

  thumbnailBox.append(miniCanvas);
  return thumbnailBox;
}

function renderPages() {
  const list = $("#pageList");
  list.innerHTML = "";
  state.pages.forEach((page, index) => {
    const isCurrent = index === state.currentPageIndex;
    const isSelected = state.selectedPageIndices ? state.selectedPageIndices.has(index) : isCurrent;
    const itemEl = document.createElement("div");
    itemEl.className = `page-item ${isCurrent ? "is-current" : ""} ${isSelected ? "is-selected" : ""} ${page.type === "cover" ? "cover" : ""} ${page.hidden ? "is-hidden" : ""}`;
    itemEl.setAttribute("role", "button");
    itemEl.setAttribute("tabindex", "0");
    itemEl.setAttribute("draggable", "true");
    itemEl.dataset.pageIndex = index;
    const hideIcon = page.hidden ? "🙈" : "👁";
    const hideTitle = page.hidden ? "페이지 숨김 해제" : "페이지 숨기기 (발표 시 건너뜀)";
    const labelText = page.type === "cover" ? `TITLE · PAGE ${String(index + 1).padStart(2, "0")}` : `PAGE ${String(index + 1).padStart(2, "0")}`;

    const headerEl = document.createElement("div");
    headerEl.className = "page-item-header";
    const hasSlideBgm = Boolean(page.bgm?.assetId && page.bgm?.enabled !== false);
    const isSlideMutedGlobal = Boolean(!hasSlideBgm && page.bgm?.muteGlobal);
    const bgmBadgeHtml = hasSlideBgm
      ? `<span class="page-bgm-badge" title="슬라이드 배경음악: ${escapeHtml(page.bgm.fileName || "MP3")}">🎵</span>`
      : isSlideMutedGlobal
        ? `<span class="page-bgm-badge is-muted" title="이 슬라이드에서 전체 배경음악 일시 무음">🔇</span>`
        : "";
    headerEl.innerHTML = `<span class="page-item-label">${labelText}</span><div class="page-item-header-actions">${bgmBadgeHtml}<span class="page-hide-btn" title="${hideTitle}">${hideIcon}</span>${page.type === "content" ? '<span class="page-delete" title="페이지 삭제">×</span>' : ""}</div>`;

    itemEl.append(headerEl);
    itemEl.append(createPageThumbnailElement(page));

    itemEl.addEventListener("click", (event) => {
      if (justDropped) {
        justDropped = false;
        return;
      }
      if (event.target.classList.contains("page-hide-btn")) {
        snapshot();
        const selIndices = getSelectedPageIndices();
        if (selIndices.includes(index) && selIndices.length > 1) {
          const targetHidden = !page.hidden;
          selIndices.forEach((pIdx) => {
            if (state.pages[pIdx]) state.pages[pIdx].hidden = targetHidden;
          });
        } else {
          page.hidden = !page.hidden;
        }
        render();
      } else if (event.target.classList.contains("page-delete")) {
        const selIndices = getSelectedPageIndices();
        if (selIndices.includes(index) && selIndices.length > 1) {
          deleteSelectedPages();
        } else {
          snapshot();
          state.pages.splice(index, 1);
          // 현재 페이지보다 앞 페이지를 지우면 같은 슬라이드를 계속 보도록 인덱스를 당긴다.
          if (index < state.currentPageIndex) state.currentPageIndex -= 1;
          state.currentPageIndex = clamp(0, state.currentPageIndex, state.pages.length - 1);
          state.selectedPageIndices = new Set([state.currentPageIndex]);
          state.pageSelectionAnchor = state.currentPageIndex;
          state.selectedIds.clear();
          state.guides = [];
          hideTextToolbar();
          render();
        }
      } else {
        commitActiveTextEditing();
        const isCtrl = event.ctrlKey || event.metaKey;
        const isShift = event.shiftKey;

        if (!state.selectedPageIndices) {
          state.selectedPageIndices = new Set([state.currentPageIndex]);
        }

        if (isShift) {
          const anchor = (typeof state.pageSelectionAnchor === "number" && state.pageSelectionAnchor >= 0 && state.pageSelectionAnchor < state.pages.length)
            ? state.pageSelectionAnchor
            : state.currentPageIndex;
          const start = Math.min(anchor, index);
          const end = Math.max(anchor, index);
          state.selectedPageIndices.clear();
          for (let i = start; i <= end; i++) {
            state.selectedPageIndices.add(i);
          }
          state.currentPageIndex = index;
        } else if (isCtrl) {
          if (state.selectedPageIndices.has(index)) {
            if (state.selectedPageIndices.size > 1) {
              state.selectedPageIndices.delete(index);
              if (state.currentPageIndex === index) {
                const remaining = [...state.selectedPageIndices];
                state.currentPageIndex = remaining[remaining.length - 1];
              }
            }
          } else {
            state.selectedPageIndices.add(index);
            state.currentPageIndex = index;
            state.pageSelectionAnchor = index;
          }
        } else {
          state.currentPageIndex = index;
          state.selectedPageIndices = new Set([index]);
          state.pageSelectionAnchor = index;
        }

        state.selectedIds.clear();
        state.guides = [];
        hideTextToolbar();
        render();
      }
    });

    itemEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        commitActiveTextEditing();
        state.currentPageIndex = index;
        state.selectedPageIndices = new Set([index]);
        state.pageSelectionAnchor = index;
        state.selectedIds.clear();
        state.guides = [];
        hideTextToolbar();
        render();
      }
    });

    // Native HTML5 Drag & Drop handlers
    itemEl.addEventListener("dragstart", (event) => {
      if (event.target.classList.contains("page-delete") || event.target.classList.contains("page-hide-btn")) {
        event.preventDefault();
        return;
      }
      draggedPageIndex = index;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(index));
      requestAnimationFrame(() => {
        itemEl.classList.add("is-dragging");
      });
    });

    itemEl.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";

      let fromIndex = draggedPageIndex;
      if (fromIndex === null || fromIndex === undefined) {
        const data = event.dataTransfer.getData("text/plain");
        fromIndex = data !== "" ? parseInt(data, 10) : null;
      }

      list.querySelectorAll(".page-item").forEach((item) => {
        item.classList.remove("drag-over-before", "drag-over-after");
      });

      if (fromIndex !== null && !isNaN(fromIndex) && fromIndex !== index) {
        if (fromIndex < index) {
          itemEl.classList.add("drag-over-after");
        } else {
          itemEl.classList.add("drag-over-before");
        }
      }
    });

    itemEl.addEventListener("dragenter", (event) => {
      event.preventDefault();
    });

    itemEl.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && itemEl.contains(event.relatedTarget)) return;
      itemEl.classList.remove("drag-over-before", "drag-over-after");
    });

    itemEl.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      justDropped = true;
      setTimeout(() => {
        justDropped = false;
      }, 100);

      list.querySelectorAll(".page-item").forEach((item) => {
        item.classList.remove("drag-over-before", "drag-over-after", "is-dragging");
      });

      let fromIndex = draggedPageIndex;
      if (fromIndex === null || fromIndex === undefined) {
        const data = event.dataTransfer.getData("text/plain");
        fromIndex = data !== "" ? parseInt(data, 10) : null;
      }
      draggedPageIndex = null;

      reorderPages(fromIndex, index);
    });

    itemEl.addEventListener("dragend", () => {
      draggedPageIndex = null;
      setTimeout(() => {
        justDropped = false;
      }, 100);
      list.querySelectorAll(".page-item").forEach((item) => {
        item.classList.remove("drag-over-before", "drag-over-after", "is-dragging");
      });
    });

    list.append(itemEl);
  });

  if (!list.dataset.hasDragListeners) {
    list.dataset.hasDragListeners = "true";

    list.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    });

    list.addEventListener("drop", (event) => {
      if (event.target !== list) return;
      event.preventDefault();
      justDropped = true;
      setTimeout(() => {
        justDropped = false;
      }, 100);

      list.querySelectorAll(".page-item").forEach((item) => {
        item.classList.remove("drag-over-before", "drag-over-after", "is-dragging");
      });

      let fromIndex = draggedPageIndex;
      if (fromIndex === null || fromIndex === undefined) {
        const data = event.dataTransfer.getData("text/plain");
        fromIndex = data !== "" ? parseInt(data, 10) : null;
      }
      draggedPageIndex = null;

      const buttons = Array.from(list.querySelectorAll(".page-item"));
      if (buttons.length === 0) return;

      let targetIndex = buttons.length - 1;
      for (let i = 0; i < buttons.length; i++) {
        const rect = buttons[i].getBoundingClientRect();
        const midX = rect.left + rect.width / 2;
        if (event.clientX < midX) {
          targetIndex = i;
          break;
        }
      }

      reorderPages(fromIndex, targetIndex);
    });
  }

  const currentItem = list.querySelector(".page-item.is-current");
  if (currentItem) {
    currentItem.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }
}

$("#pageFirstBtn")?.addEventListener("click", () => {
  if (!state.pages || state.pages.length === 0) return;
  state.currentPageIndex = 0;
  state.selectedPageIndices = new Set([0]);
  state.pageSelectionAnchor = 0;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  const list = $("#pageList");
  if (list) list.scrollTo({ left: 0, behavior: "smooth" });
  broadcastState();
});

$("#pageScrollLeftBtn")?.addEventListener("click", () => {
  const list = $("#pageList");
  if (list) list.scrollBy({ left: -260, behavior: "smooth" });
});

$("#pageScrollRightBtn")?.addEventListener("click", () => {
  const list = $("#pageList");
  if (list) list.scrollBy({ left: 260, behavior: "smooth" });
});

$("#pageLastBtn")?.addEventListener("click", () => {
  if (!state.pages || state.pages.length === 0) return;
  const lastIdx = Math.max(0, state.pages.length - 1);
  state.currentPageIndex = lastIdx;
  state.selectedPageIndices = new Set([lastIdx]);
  state.pageSelectionAnchor = lastIdx;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  const list = $("#pageList");
  if (list) list.scrollTo({ left: list.scrollWidth, behavior: "smooth" });
  broadcastState();
});

function renderStage() {
  commitActiveTextEditing();
  setupStageFileDrop();
  updateStageScale();
  updateFilePathDisplay();

  const isPresentingNow = isPresentationOrFullscreenActive();
  let preservedTextLayer = null;
  let preservedFocusInfo = null;
  if (isPresentingNow && presentTextState.pageIndex === state.currentPageIndex && presentTextState.notes.length > 0) {
    const existingLayer = stage.querySelector("#presentTextLayer");
    if (existingLayer) {
      const activeEl = document.activeElement;
      if (activeEl && existingLayer.contains(activeEl) && activeEl.classList?.contains("present-text-input")) {
        preservedFocusInfo = {
          noteId: activeEl.closest(".present-text-note")?.dataset?.noteId || null,
          selectionStart: activeEl.selectionStart,
          selectionEnd: activeEl.selectionEnd
        };
      }
      preservedTextLayer = existingLayer;
    }
  }

  stage.innerHTML = "";
  const page = currentPage();
  if (!page) return;
  if (page.type === "content" && !page.template) {
    stage.innerHTML = '<div class="empty-page"><strong>본문 템플릿을<br>선택하세요.</strong><p>왼쪽 패널에서 시작합니다.</p></div>';
    return;
  }

  renderAlignmentGuides();
  renderConnections(page);
  page.objects.forEach((object) => stage.append(createObjectElement(object)));
  renderFixedOverlayLayer();
  stage.classList.toggle("is-anim-mode", isAnimMode);
  const animBanner = $("#animModeBanner");
  if (animBanner) animBanner.hidden = !isAnimMode;
  if (isPresentingNow) {
    updateFullscreenAnimState({ immediate: true });
  }
  renderPresentBgmOverlay();
  if (isPresentingNow) {
    if (presentTextState.pageIndex !== state.currentPageIndex) {
      clearPresentTextNotes();
    } else if (preservedTextLayer) {
      stage.append(preservedTextLayer);
      if (preservedFocusInfo?.noteId) {
        const inputToFocus = preservedTextLayer.querySelector(`.present-text-note[data-note-id="${preservedFocusInfo.noteId}"] .present-text-input`);
        if (inputToFocus) {
          inputToFocus.focus({ preventScroll: true });
          try {
            if (typeof preservedFocusInfo.selectionStart === "number" && typeof preservedFocusInfo.selectionEnd === "number") {
              inputToFocus.setSelectionRange(preservedFocusInfo.selectionStart, preservedFocusInfo.selectionEnd);
            }
          } catch (e) {}
        }
      }
    } else {
      renderPresentTextLayer();
    }
    if (presentZoomState.active) {
      renderPresentMagnifierOverlay();
      rebuildPresentMagnifierClone();
      updatePresentMagnifierPosition();
    }
    renderPresentZoomHud();
  } else {
    clearPresentTextNotes();
    resetPresentZoom();
  }
  requestAnimationFrame(fitAllText);
}

let activeTimerInterval = null;

function formatTimeMMSS(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getScaledTimerFontSize(fontScale, text = "") {
  const scale = typeof fontScale === "number" ? fontScale : 1.0;
  const isTimeUp = text === "Time's up!";
  const baseCqw = isTimeUp ? 10 : 18;
  const baseCqh = isTimeUp ? 28 : 50;

  if (scale === 1.0) {
    return `clamp(14px, min(${baseCqh}cqh, ${baseCqw}cqw), 180px)`;
  }
  return `calc(clamp(14px, min(${baseCqh}cqh, ${baseCqw}cqw), 180px) * ${scale.toFixed(2)})`;
}

function getLuminance(hex) {
  if (!hex || typeof hex !== "string") return 128;
  const h = hex.replace("#", "");
  let r = 0, g = 0, b = 0;
  if (h.length === 3) {
    r = parseInt(h[0] + h[0], 16);
    g = parseInt(h[1] + h[1], 16);
    b = parseInt(h[2] + h[2], 16);
  } else if (h.length === 6) {
    r = parseInt(h.substring(0, 2), 16);
    g = parseInt(h.substring(2, 4), 16);
    b = parseInt(h.substring(4, 6), 16);
  }
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function blendWithBlack(hex, blackRatio = 0.88) {
  const h = (hex || "#000000").replace("#", "");
  let r = 0, g = 0, b = 0;
  if (h.length === 3) {
    r = parseInt(h[0] + h[0], 16);
    g = parseInt(h[1] + h[1], 16);
    b = parseInt(h[2] + h[2], 16);
  } else if (h.length === 6) {
    r = parseInt(h.substring(0, 2), 16);
    g = parseInt(h.substring(2, 4), 16);
    b = parseInt(h.substring(4, 6), 16);
  }
  const colorRatio = 1 - blackRatio;
  const nr = Math.round(r * colorRatio);
  const ng = Math.round(g * colorRatio);
  const nb = Math.round(b * colorRatio);
  return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
}

function getThemeDefaultTimerColors() {
  return { bgColor: "#ffffff", textColor: "#000000" };
}

function createTimerElement(object) {
  const themeTimerDefaults = getThemeDefaultTimerColors();
  const effectiveBgColor = object.isCustomBgColor && object.bgColor ? object.bgColor : themeTimerDefaults.bgColor;
  const effectiveTextColor = object.isCustomTextColor && object.textColor ? object.textColor : themeTimerDefaults.textColor;

  const container = document.createElement("div");
  container.className = "timer-object-card";
  container.style.backgroundColor = effectiveBgColor;
  container.style.color = "#0f172a";

  const isLoop = (object.mode !== "stopwatch");
  const repeatCount = Math.max(1, Number(object.repeatCount) || 1);
  const currentRepeat = Math.max(1, Number(object.currentRepeat) || 1);

  // Top Header: Mode select, Repeat count input, Preset buttons
  const header = document.createElement("div");
  header.className = "timer-card-header";
  header.addEventListener("pointerdown", (e) => e.stopPropagation());

  const leftControls = document.createElement("div");
  leftControls.style.display = "flex";
  leftControls.style.alignItems = "center";
  leftControls.style.gap = "6px";

  const modeSelect = document.createElement("select");
  modeSelect.ariaLabel = "타이머 모드 선택";
  const optLoop = document.createElement("option");
  optLoop.value = "loop";
  optLoop.textContent = "⏱️ Loop 타이머";
  const optStopwatch = document.createElement("option");
  optStopwatch.value = "stopwatch";
  optStopwatch.textContent = "⏱️ 스탑워치";
  modeSelect.append(optLoop, optStopwatch);
  modeSelect.value = object.mode || "loop";

  modeSelect.addEventListener("change", (e) => {
    e.stopPropagation();
    snapshot();
    object.mode = e.target.value;
    object.isRunning = false;
    object.inRest = false;
    if (object.mode === "loop") {
      object.remainingSeconds = object.duration || 300;
      object.currentRepeat = 1;
    } else {
      object.elapsedSeconds = 0;
    }
    renderStage();
    if (isPresentMode) broadcastTimerUpdate(object);
    else broadcastState();
  });
  leftControls.append(modeSelect);

  const repeatWrap = document.createElement("label");
  repeatWrap.className = "timer-repeat-wrap";
  repeatWrap.style.fontSize = "11px";
  repeatWrap.style.fontWeight = "800";
  repeatWrap.style.display = isLoop ? "inline-flex" : "none";
  repeatWrap.style.alignItems = "center";
  repeatWrap.style.gap = "3px";
  repeatWrap.style.color = "#334155";
  repeatWrap.textContent = "반복: ";

  const repeatInput = document.createElement("input");
  repeatInput.type = "number";
  repeatInput.min = "1";
  repeatInput.max = "99";
  repeatInput.value = repeatCount;
  repeatInput.style.width = "36px";
  repeatInput.ariaLabel = "반복 횟수 입력";

  repeatInput.addEventListener("change", (e) => {
    e.stopPropagation();
    snapshot();
    const val = Math.max(1, Number(e.target.value) || 1);
    object.repeatCount = val;
    object.currentRepeat = 1;
    renderStage();
    if (isPresentMode) broadcastTimerUpdate(object);
    else broadcastState();
  });

  const repeatSuffix = document.createElement("span");
  repeatSuffix.textContent = `회 (${currentRepeat}/${repeatCount})`;
  repeatSuffix.className = "timer-repeat-badge";

  repeatWrap.append(repeatInput, repeatSuffix);
  leftControls.append(repeatWrap);

  const restWrap = document.createElement("label");
  restWrap.className = "timer-rest-wrap";
  restWrap.style.fontSize = "11px";
  restWrap.style.fontWeight = "800";
  restWrap.style.display = isLoop ? "inline-flex" : "none";
  restWrap.style.alignItems = "center";
  restWrap.style.gap = "3px";
  restWrap.style.color = "#334155";
  restWrap.textContent = "쉬는 시간: ";

  const restInput = document.createElement("input");
  restInput.type = "number";
  restInput.min = "0";
  restInput.max = "999";
  restInput.value = typeof object.restSeconds === "number" ? object.restSeconds : 1;
  restInput.style.width = "36px";
  restInput.ariaLabel = "쉬는 시간 입력 (초)";

  restInput.addEventListener("change", (e) => {
    e.stopPropagation();
    snapshot();
    const val = Math.max(0, Number(e.target.value) || 0);
    object.restSeconds = val;
    renderStage();
    if (isPresentMode) broadcastTimerUpdate(object);
    else broadcastState();
  });

  const restSuffix = document.createElement("span");
  restSuffix.textContent = "초";
  restWrap.append(restInput, restSuffix);

  leftControls.append(restWrap);
  header.append(leftControls);

  // Preset Buttons Bar
  const presetBar = document.createElement("div");
  presetBar.className = "timer-preset-bar";

  const presets = [
    { label: "1분", sec: 60 },
    { label: "3분", sec: 180 },
    { label: "5분", sec: 300 },
    { label: "10분", sec: 600 },
    { label: "15분", sec: 900 },
    { label: "20분", sec: 1200 },
    { label: "30분", sec: 1800 }
  ];

  presets.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "timer-card-preset-btn";
    btn.textContent = p.label;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      snapshot();
      object.duration = p.sec;
      object.remainingSeconds = p.sec;
      object.currentRepeat = 1;
      object.inRest = false;
      object.isRunning = false;
      renderStage();
      if (isPresentMode) broadcastTimerUpdate(object);
      else broadcastState();
    });
    presetBar.append(btn);
  });
  header.append(presetBar);
  container.append(header);

  // Loop progress indicator (e.g. 1 / 3) above digital clock
  const loopIndicator = document.createElement("div");
  loopIndicator.className = "timer-loop-indicator";
  loopIndicator.style.fontSize = "52px";
  loopIndicator.style.fontWeight = "850";
  loopIndicator.style.lineHeight = "1.1";
  loopIndicator.style.color = effectiveTextColor;
  loopIndicator.style.opacity = "0.85";
  loopIndicator.style.textAlign = "center";
  loopIndicator.style.marginTop = "2px";
  loopIndicator.style.marginBottom = "2px";
  loopIndicator.style.letterSpacing = "1px";
  loopIndicator.style.display = (isLoop && repeatCount >= 2) ? "block" : "none";
  loopIndicator.textContent = `${currentRepeat} / ${repeatCount}`;
  container.append(loopIndicator);

  // Digital Clock Display (80% container height)
  const display = document.createElement("div");
  display.className = "timer-digital-display";
  display.style.color = effectiveTextColor;

  if (isLoop && (object.inRest || (object.remainingSeconds !== undefined && object.remainingSeconds <= 0))) {
    display.textContent = "Time's up!";
  } else {
    let displaySeconds = 0;
    if (isLoop) {
      displaySeconds = typeof object.remainingSeconds === "number" ? object.remainingSeconds : (object.duration || 300);
    } else {
      displaySeconds = typeof object.elapsedSeconds === "number" ? object.elapsedSeconds : 0;
    }
    display.textContent = formatTimeMMSS(displaySeconds);
  }

  const fontScale = typeof object.timerFontSizeScale === "number" ? object.timerFontSizeScale : 1.0;
  display.style.fontSize = getScaledTimerFontSize(fontScale, display.textContent);
  container.append(display);

  // Bottom Footer Controls
  const ctrls = document.createElement("div");
  ctrls.className = "timer-card-controls";
  ctrls.addEventListener("pointerdown", (e) => e.stopPropagation());

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "timer-ctrl-btn timer-toggle-btn";
  toggleBtn.textContent = object.isRunning ? "⏸ 일시정지" : "▶ 시작";
  toggleBtn.style.background = object.isRunning ? "#ef4444" : "#22c55e";
  toggleBtn.style.color = "#ffffff";

  toggleBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleTimerRunning(object);
  });

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "timer-ctrl-btn timer-reset-btn";
  resetBtn.textContent = "🔄 리셋";
  resetBtn.style.background = "#f1f5f9";
  resetBtn.style.color = "#0f172a";
  resetBtn.style.border = "1px solid #cbd5e1";

  resetBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    resetTimerObject(object);
  });

  ctrls.append(toggleBtn, resetBtn);
  container.append(ctrls);

  if (object.isRunning) {
    ensureTimerTicker();
  }

  return container;
}

function ensureTimerTicker() {
  if (activeTimerInterval) return;
  activeTimerInterval = setInterval(() => {
    let stateChanged = false;
    state.pages.forEach((page) => {
      if (!page.objects) return;
      page.objects.forEach((obj) => {
        if (obj.type === "timer" && obj.isRunning) {
          stateChanged = true;
          if (obj.mode === "stopwatch") {
            obj.elapsedSeconds = (obj.elapsedSeconds || 0) + 1;
          } else {
            const restTime = typeof obj.restSeconds === "number" ? obj.restSeconds : 1;
            const repeatCount = Math.max(1, Number(obj.repeatCount) || 1);
            const currentRepeat = Math.max(1, Number(obj.currentRepeat) || 1);

            if (obj.inRest) {
              obj.restRemainingSeconds = (typeof obj.restRemainingSeconds === "number" ? obj.restRemainingSeconds : restTime) - 1;
              if (obj.restRemainingSeconds <= 0) {
                obj.inRest = false;
                if (currentRepeat < repeatCount) {
                  obj.currentRepeat = currentRepeat + 1;
                  obj.remainingSeconds = obj.duration || 300;
                } else {
                  obj.remainingSeconds = 0;
                  obj.isRunning = false;
                }
              }
            } else {
              if (typeof obj.remainingSeconds !== "number") obj.remainingSeconds = obj.duration || 300;
              obj.remainingSeconds -= 1;
              if (obj.remainingSeconds <= 0) {
                playTimerFinishBeep();
                if (restTime > 0) {
                  obj.inRest = true;
                  obj.restRemainingSeconds = restTime;
                  obj.remainingSeconds = 0;
                } else {
                  if (currentRepeat < repeatCount) {
                    obj.currentRepeat = currentRepeat + 1;
                    obj.remainingSeconds = obj.duration || 300;
                  } else {
                    obj.remainingSeconds = 0;
                    obj.isRunning = false;
                  }
                }
              }
            }
          }
        }
      });
    });

    if (stateChanged) {
      updateRunningTimerDisplays();
    } else {
      // 실행 중인 타이머가 없으면 1초 순회를 멈춘다(다시 시작하면 ensureTimerTicker가 재가동).
      clearInterval(activeTimerInterval);
      activeTimerInterval = null;
    }
  }, 1000);
}

function updateRunningTimerDisplays() {
  const themeTimerDefaults = getThemeDefaultTimerColors();
  state.pages.forEach((page) => {
    if (!page.objects) return;
    page.objects.forEach((obj) => {
      if (obj.type === "timer") {
        const elements = document.querySelectorAll(`[data-object-id="${obj.id}"]`);
        elements.forEach((el) => {
          const displayEl = el.querySelector(".timer-digital-display");
          const toggleBtn = el.querySelector(".timer-toggle-btn");
          const repeatBadge = el.querySelector(".timer-repeat-badge");

          const isLoop = (obj.mode !== "stopwatch");
          const effectiveBgColor = obj.isCustomBgColor && obj.bgColor ? obj.bgColor : themeTimerDefaults.bgColor;
          const effectiveTextColor = obj.isCustomTextColor && obj.textColor ? obj.textColor : themeTimerDefaults.textColor;

          el.style.backgroundColor = effectiveBgColor;

          if (displayEl) {
            if (isLoop && (obj.inRest || (obj.remainingSeconds !== undefined && obj.remainingSeconds <= 0))) {
              displayEl.textContent = "Time's up!";
            } else {
              const displaySecs = isLoop ? (obj.remainingSeconds ?? obj.duration ?? 300) : (obj.elapsedSeconds ?? 0);
              displayEl.textContent = formatTimeMMSS(displaySecs);
            }

            displayEl.style.color = effectiveTextColor;

            const fontScale = typeof obj.timerFontSizeScale === "number" ? obj.timerFontSizeScale : 1.0;
            displayEl.style.fontSize = getScaledTimerFontSize(fontScale, displayEl.textContent);
          }

          const loopIndicator = el.querySelector(".timer-loop-indicator");
          if (loopIndicator) {
            const repeatCount = Math.max(1, Number(obj.repeatCount) || 1);
            const currentRepeat = Math.max(1, Number(obj.currentRepeat) || 1);
            loopIndicator.style.display = (isLoop && repeatCount >= 2) ? "block" : "none";
            loopIndicator.style.color = effectiveTextColor;
            loopIndicator.textContent = `${currentRepeat} / ${repeatCount}`;
          }

          if (toggleBtn) {
            toggleBtn.textContent = obj.isRunning ? "⏸ 일시정지" : "▶ 시작";
            toggleBtn.style.background = obj.isRunning ? "#ef4444" : "#22c55e";
          }
          if (repeatBadge) {
            repeatBadge.textContent = `회 (${obj.currentRepeat || 1}/${obj.repeatCount || 1})`;
          }
        });
      }
    });
  });
}

function toggleTimerRunning(object) {
  object.isRunning = !object.isRunning;
  if (object.isRunning) {
    if (object.mode !== "stopwatch" && (object.remainingSeconds === undefined || (object.remainingSeconds <= 0 && !object.inRest))) {
      object.remainingSeconds = object.duration || 300;
      object.currentRepeat = 1;
      object.inRest = false;
    }
    ensureTimerTicker();
  }
  updateRunningTimerDisplays();
  if (isPresentMode) {
    broadcastTimerUpdate(object);
  } else {
    broadcastState();
  }
}

function resetTimerObject(object) {
  object.isRunning = false;
  object.inRest = false;
  object.restRemainingSeconds = 0;
  object.remainingSeconds = object.duration || 300;
  object.elapsedSeconds = 0;
  object.currentRepeat = 1;
  updateRunningTimerDisplays();
  if (isPresentMode) {
    broadcastTimerUpdate(object);
  } else {
    broadcastState();
  }
}

let timerBeepAudioContext = null;
function playTimerFinishBeep() {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    // AudioContext는 브라우저당 동시 생성 수가 제한되므로 하나를 재사용한다.
    if (!timerBeepAudioContext || timerBeepAudioContext.state === "closed") {
      timerBeepAudioContext = new AudioCtor();
    }
    const audioCtx = timerBeepAudioContext;
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.6);
  } catch (e) {}
}

function addTimerObject() {
  const page = currentPage();
  if (page.type !== "content" && page.type !== "cover") return;
  snapshot();

  const newTimer = {
    id: createId("timer"),
    type: "timer",
    mode: "loop",
    duration: 300,
    repeatCount: 1,
    currentRepeat: 1,
    restSeconds: 1,
    inRest: false,
    restRemainingSeconds: 0,
    remainingSeconds: 300,
    elapsedSeconds: 0,
    isRunning: false,
    x: 35,
    y: 35,
    w: 30,
    h: 22,
    borderColor: "#3b82f6",
    borderWidth: 2
  };
  page.objects.push(newTimer);
  state.selectedIds.clear();
  state.selectedIds.add(newTimer.id);
  render();
}

function addTableObject() {
  const page = currentPage();
  if (page.type === "cover") {
    showSaveToast("⚠️ 표지 슬라이드에는 테이블을 추가할 수 없습니다.");
    return;
  }
  snapshot();

  // 본문이 수정되지 않은 기본 플레이스홀더 개조식 항목만으로 구성된 경우 겹침 방지를 위해 정리
  const nonTitleObjects = page.objects.filter((obj) => obj.role !== "page-title");
  if (
    nonTitleObjects.length > 0 &&
    nonTitleObjects.every((obj) => obj.item && isObjectDefaultPlaceholder(obj))
  ) {
    page.objects = page.objects.filter((obj) => obj.role === "page-title");
  }

  const newTable = {
    id: createId("table"),
    type: "table",
    role: "table",
    x: 15,
    y: 26,
    w: 70,
    h: 46,
    item: false,
    cells: [
      ["구분", "항목 1", "항목 2"],
      ["데이터 A", "내용 A1", "내용 A2"],
      ["데이터 B", "내용 B1", "내용 B2"]
    ]
  };
  page.objects.push(newTable);
  state.selectedIds.clear();
  state.selectedIds.add(newTable.id);
  render();
  showSaveToast("📊 새 테이블 개체가 추가되었습니다.");
}

function openImagePickerForObject(targetObject) {
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      snapshot();
      targetObject.src = String(reader.result);
      targetObject.name = file.name;
      applyAspectRatioToImageObject(targetObject, targetObject.src, () => {
        render();
      });
    });
    reader.readAsDataURL(file);
  });
  fileInput.click();
}

function setupStageFileDrop() {
  const stageEl = $("#presentationStage");
  if (!stageEl || stageEl.dataset.hasFileDrop) return;
  stageEl.dataset.hasFileDrop = "true";

  stageEl.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types && Array.from(event.dataTransfer.types).includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      stageEl.classList.add("stage-drag-over");
    }
  });

  stageEl.addEventListener("dragleave", (event) => {
    if (event.relatedTarget && stageEl.contains(event.relatedTarget)) return;
    stageEl.classList.remove("stage-drag-over");
  });

  stageEl.addEventListener("drop", (event) => {
    const files = Array.from(event.dataTransfer?.files || []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) {
      stageEl.classList.remove("stage-drag-over");
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    stageEl.classList.remove("stage-drag-over");

    const targetPage = currentPage();
    if (targetPage.type !== "content") return;

    const targetObjEl = event.target.closest("[data-object-id]");
    const targetObj = targetObjEl ? targetPage.objects.find((o) => o.id === targetObjEl.dataset.objectId) : null;

    if (targetObj && targetObj.type === "image") {
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        snapshot();
        targetObj.src = String(reader.result);
        targetObj.name = files[0].name;
        applyAspectRatioToImageObject(targetObj, targetObj.src, () => {
          render();
        });
      });
      reader.readAsDataURL(files[0]);
    } else if (targetObj && targetObj.type !== "table" && targetObj.type !== "chart") {
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        snapshot();
        targetObj.imageSrc = String(reader.result);
        render();
      });
      reader.readAsDataURL(files[0]);
    } else {
      snapshot();
      let completed = 0;
      files.forEach((file, index) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const placement = getNewImagePlacement(targetPage, index);
          const newObj = {
            id: createId("image"),
            type: "image",
            role: "image",
            src: String(reader.result),
            name: file.name,
            ...placement
          };
          targetPage.objects.push(newObj);
          applyAspectRatioToImageObject(newObj, newObj.src, () => {
            completed += 1;
            if (completed === files.length) {
              render();
            }
          });
        });
        reader.readAsDataURL(file);
      });
    }
  });
}

function renderAlignmentGuides() {
  state.guides.forEach((guide) => {
    const element = document.createElement("div");
    element.className = `alignment-guide ${guide.axis === "x" ? "vertical" : "horizontal"}`;
    if (guide.axis === "x") element.style.left = `${guide.position}%`;
    else element.style.top = `${guide.position}%`;
    stage.append(element);
  });
}

function getObjectAnim(object) {
  if (!object) return { animIn: null, animOut: null };
  let animIn = typeof object.animIn === "number" && object.animIn > 0 ? object.animIn : null;
  let animOut = typeof object.animOut === "number" && object.animOut > 0 ? object.animOut : null;
  if (!animIn && !animOut && typeof object.animOrder === "number" && object.animOrder > 0) {
    if (object.animType === "out") {
      animOut = object.animOrder;
    } else {
      animIn = object.animOrder;
    }
  }
  return { animIn, animOut };
}

function applySignatureCustomStyles(wrapper, object, element) {
  if (!object || (!object.isSignature && !object.signatureId)) return;
  const sigComp = wrapper.querySelector(".sig-comp") || wrapper.firstElementChild || wrapper;
  if (!sigComp) return;

  // 1. Text color
  if (object.textColor) {
    sigComp.style.setProperty("color", object.textColor, "important");
    sigComp.querySelectorAll("strong, span, p, h1, h2, h3, div, button, a").forEach((child) => {
      if (!child.closest("svg") && child.tagName !== "svg") {
        child.style.setProperty("color", object.textColor, "important");
      }
    });
  }

  // 2. Background color
  if (object.bgColor) {
    const isTransparent = object.bgColor === "transparent" || object.bgColor === "none";
    const bgVal = isTransparent ? "transparent" : object.bgColor;
    sigComp.style.setProperty("background", bgVal, "important");
    sigComp.style.setProperty("background-color", bgVal, "important");
    wrapper.style.setProperty("background", "transparent", "important");
    wrapper.style.setProperty("background-color", "transparent", "important");
  }

  // 3. Border (width, style, color)
  const hasCustomBorder = object.borderWidth !== undefined || object.borderColor || object.borderStyle;
  if (hasCustomBorder) {
    const bw = object.borderWidth !== undefined ? Number(object.borderWidth) : (object.borderColor ? 2 : 0);
    const bs = object.borderStyle || (bw > 0 ? "solid" : "none");
    const bc = object.borderColor || "#0f172a";
    if (bw > 0 && bs !== "none") {
      sigComp.style.setProperty("border", `${bw}px ${bs} ${bc}`, "important");
      sigComp.style.setProperty("box-sizing", "border-box", "important");
    } else if (bw === 0 || bs === "none") {
      sigComp.style.setProperty("border", "none", "important");
    }
  }

  // 4. Font size
  if (object.fontSize) {
    const fsPx = `${object.fontSize}px`;
    sigComp.style.setProperty("--object-font-size", fsPx, "important");
    sigComp.style.setProperty("font-size", `calc(${fsPx} * var(--stage-scale, 1))`, "important");
    sigComp.querySelectorAll("strong, span, p, h1, h2, h3, div, button").forEach((child) => {
      child.style.setProperty("font-size", `calc(${fsPx} * var(--stage-scale, 1))`, "important");
    });
  }

  // 5. Text alignment
  if (object.textAlign) {
    sigComp.style.setProperty("text-align", object.textAlign, "important");
    sigComp.querySelectorAll("strong, span, p, h1, h2, h3, div, button").forEach((child) => {
      child.style.setProperty("text-align", object.textAlign, "important");
    });
  }
}

function beginSignatureTextEdit(event, object, element) {
  if (document.fullscreenElement) return;
  if (event?.target?.classList?.contains("resize-handle") || event?.target?.classList?.contains("rotate-handle") || event?.target?.closest?.(".rotate-handle")) {
    return;
  }
  const htmlWrapper = element.querySelector(".html-content-wrapper");
  if (!htmlWrapper) return;

  let target = event?.target;
  if (!target || target === element || target === htmlWrapper || target.classList?.contains("html-content-wrapper")) {
    target = htmlWrapper.querySelector(".sig-comp strong, .sig-comp p, .sig-comp span, .sig-comp div") || htmlWrapper.querySelector(".sig-comp") || htmlWrapper;
  } else {
    if (target.tagName === "svg" || target.closest("svg") || target.tagName === "IMG" || target.tagName === "I") {
      target = htmlWrapper.querySelector(".sig-comp strong, .sig-comp p, .sig-comp span, .sig-comp div") || htmlWrapper;
    } else {
      target = target.closest("strong, span, p, h1, h2, h3, div, button, a") || target;
    }
  }

  commitActiveTextEditing();
  snapshot();
  state.activeTextObjectId = object.id;
  state.selectedIds.clear();
  state.selectedIds.add(object.id);
  renderControls();
  showTextToolbar(object, target);
  element.classList.add("is-editing");
  activeEditingTextElement = target;

  target.setAttribute("lang", "ko");
  target.contentEditable = "true";
  target.focus({ preventScroll: true });
  try {
    document.execCommand("styleWithCSS", false, false);
  } catch (e) {}

  selectAllText(target);

  const handleInput = () => {
    object.htmlContent = htmlWrapper.innerHTML;
  };
  target.addEventListener("input", handleInput);

  const handleKeyDown = (keyEvent) => {
    if (keyEvent.isComposing || keyEvent.keyCode === 229) return;
    if (keyEvent.key === "Escape") {
      keyEvent.preventDefault();
      target.blur();
    }
  };
  target.addEventListener("keydown", handleKeyDown);

  const finish = (blurEvent) => {
    if (blurEvent?.relatedTarget && (
      $("#textSelectionToolbar")?.contains(blurEvent.relatedTarget) ||
      $("#textToolbar")?.contains(blurEvent.relatedTarget)
    )) {
      return;
    }
    target.removeEventListener("input", handleInput);
    target.removeEventListener("keydown", handleKeyDown);
    target.removeEventListener("blur", finish);
    target.contentEditable = "false";
    element.classList.remove("is-editing");
    if (activeEditingTextElement === target) {
      activeEditingTextElement = null;
    }
    object.htmlContent = htmlWrapper.innerHTML;
  };
  target.addEventListener("blur", finish);
}

function createObjectElement(object) {
  const element = document.createElement("div");
  element.className = `canvas-object ${getObjectClass(object)} ${state.selectedIds.has(object.id) ? "is-selected" : ""}`;
  element.dataset.objectId = object.id;
  element.dataset.role = object.role;
  applyObjectBox(element, object);

  if (isPresentationOrFullscreenActive()) {
    const { animIn, animOut } = getObjectAnim(object);
    if (animIn || animOut) {
      let isVisible = true;
      if (animIn && fullscreenAnimStep < animIn) isVisible = false;
      if (animOut && fullscreenAnimStep >= animOut) isVisible = false;
      element.classList.add("fullscreen-anim-instant", isVisible ? "fullscreen-anim-visible" : "fullscreen-anim-hidden");
    }
  }

  if (object.shapeType || object.role === "shape-box") {
    const shapeType = object.shapeType || "rectangle";
    const shapeSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    shapeSvg.setAttribute("viewBox", "0 0 100 100");
    const isUniformAspect = ["circle", "triangle", "star", "plus", "multiply", "divide", "gt", "lt"].includes(shapeType);
    shapeSvg.setAttribute("preserveAspectRatio", isUniformAspect ? "xMidYMid meet" : "none");
    shapeSvg.classList.add("shape-vector-svg");

    const color = object.bgColor || (
      shapeType === "circle" ? "#f43f5e" :
      shapeType === "triangle" ? "#10b981" :
      shapeType === "star" ? "#f59e0b" :
      shapeType === "arrow" ? "#6366f1" :
      shapeType === "plus" ? "#3b82f6" :
      shapeType === "minus" ? "#64748b" :
      shapeType === "multiply" ? "#64748b" :
      shapeType === "divide" ? "#64748b" :
      shapeType === "double-arrow" ? "#6366f1" :
      shapeType === "vertical-arrow" ? "#6366f1" :
      shapeType === "gt" || shapeType === "lt" ? "#3b82f6" :
      shapeType === "equal" ? "#64748b" :
      shapeType === "not-equal" ? "#64748b" :
      "#3b82f6"
    );
    const fillColor = (color === "transparent" || color === "none") ? "none" : safeSvgColor(color, "#3b82f6");
    let strokeColor = safeSvgColor(object.borderColor, "#0f172a");
    let strokeWidth = (object.borderWidth !== undefined && object.borderWidth !== null) ? Number(object.borderWidth) : 0;

    if (strokeWidth === 0 || object.borderStyle === "none") {
      strokeColor = "none";
      strokeWidth = 0;
    }

    const dashMap = { dashed: "8 4", dotted: "3 3" };
    const strokeDash = object.borderStyle && dashMap[object.borderStyle] ? `stroke-dasharray="${dashMap[object.borderStyle]}"` : "";

    if (shapeType === "circle") {
      shapeSvg.innerHTML = `<circle cx="50" cy="50" r="48" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/>`;
    } else if (shapeType === "triangle") {
      shapeSvg.innerHTML = `<polygon points="50,10 93.9,86 6.1,86" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "star") {
      shapeSvg.innerHTML = `<polygon points="50,6 60.3,35.8 91.8,36.4 66.6,55.4 75.9,85.6 50,67.5 24.1,85.6 33.4,55.4 8.2,36.4 39.7,35.8" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "arrow") {
      shapeSvg.innerHTML = `<polygon points="6,38 58,38 58,16 94,50 58,84 58,62 6,62" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "plus") {
      shapeSvg.innerHTML = `<polygon points="41,8 59,8 59,41 92,41 92,59 59,59 59,92 41,92 41,59 8,59 8,41 41,41" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "minus") {
      shapeSvg.innerHTML = `<rect x="8" y="42" width="84" height="16" rx="8" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/>`;
    } else if (shapeType === "multiply") {
      shapeSvg.innerHTML = `<g transform="rotate(45 50 50)"><polygon points="41,8 59,8 59,41 92,41 92,59 59,59 59,92 41,92 41,59 8,59 8,41 41,41" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/></g>`;
    } else if (shapeType === "divide") {
      shapeSvg.innerHTML = `<circle cx="50" cy="22" r="8" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/><rect x="10" y="44" width="80" height="12" rx="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/><circle cx="50" cy="78" r="8" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/>`;
    } else if (shapeType === "double-arrow") {
      shapeSvg.innerHTML = `<polygon points="6,50 30,22 30,40 70,40 70,22 94,50 70,78 70,60 30,60 30,78" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "vertical-arrow") {
      shapeSvg.innerHTML = `<polygon points="50,6 22,30 40,30 40,70 22,70 50,94 78,70 60,70 60,30 78,30" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "gt") {
      shapeSvg.innerHTML = `<polygon points="32,16 46,16 78,50 46,84 32,84 62,50" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "lt") {
      shapeSvg.innerHTML = `<polygon points="68,16 54,16 22,50 54,84 68,84 38,50" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else if (shapeType === "equal") {
      shapeSvg.innerHTML = `<rect x="10" y="32" width="80" height="12" rx="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/><rect x="10" y="56" width="80" height="12" rx="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/>`;
    } else if (shapeType === "not-equal") {
      shapeSvg.innerHTML = `<rect x="10" y="32" width="80" height="12" rx="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/><rect x="10" y="56" width="80" height="12" rx="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/><polygon points="63,10 75,12 37,90 25,88" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" ${strokeDash}/>`;
    } else {
      const half = strokeWidth > 0 ? strokeWidth / 2 : 0;
      shapeSvg.innerHTML = `<rect x="${half}" y="${half}" width="${100 - half * 2}" height="${100 - half * 2}" rx="0" ry="0" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash}/>`;
    }
    element.append(shapeSvg);
  }

  const { animIn, animOut } = getObjectAnim(object);
  if (animIn || animOut) {
    const badgeContainer = document.createElement("div");
    badgeContainer.className = "anim-badge-container";
    if (animIn) {
      const badgeIn = document.createElement("span");
      badgeIn.className = "anim-badge is-in";
      badgeIn.textContent = `A${animIn}`;
      badgeIn.title = `나타나기 애니메이션 ${animIn}번`;
      badgeContainer.append(badgeIn);
    }
    if (animOut) {
      const badgeOut = document.createElement("span");
      badgeOut.className = "anim-badge is-out";
      badgeOut.textContent = `D${animOut}`;
      badgeOut.title = `사라지기 애니메이션 ${animOut}번`;
      badgeContainer.append(badgeOut);
    }
    element.append(badgeContainer);
  }

  if (object.type === "image") {
    const image = new Image();
    image.className = "object-image";
    image.src = object.src;
    image.alt = object.name || "첨부 이미지";
    element.append(image);

    applyImageObjectStyle(image, object, element);

    element.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openImagePickerForObject(object);
    });
  } else if (object.type === "html-card" || object.role === "html-container") {
    element.classList.add("html-card-object");
    if (object.isSignature || object.signatureId) {
      element.classList.add("signature-object");
    }
    const wrapper = document.createElement("div");
    wrapper.className = "html-content-wrapper";
    const htmlSafety = window.LpptHtmlSafety;
    const hasActiveContent = Boolean(htmlSafety?.findActiveFragments?.(object.htmlContent || "").length);
    const scriptsBlocked = hasActiveContent && !htmlScriptPolicy.allowed;
    wrapper.innerHTML = scriptsBlocked
      ? htmlSafety.neutralizeActiveHtml(object.htmlContent || "")
      : (object.htmlContent || "");
    if (scriptsBlocked) {
      element.classList.add("is-script-blocked");
      if (!isPresentMode) {
        const blockedBadge = document.createElement("button");
        blockedBadge.type = "button";
        blockedBadge.className = "html-script-blocked-badge";
        blockedBadge.textContent = "🔒 스크립트 차단됨";
        blockedBadge.title = "클릭하면 스크립트 실행 여부를 다시 선택합니다.";
        blockedBadge.addEventListener("pointerdown", (e) => e.stopPropagation());
        blockedBadge.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void reconsiderHtmlScriptTrust();
        });
        element.append(blockedBadge);
      }
    }

    // Allow ALL clicks, mousedown, and pointer events inside HTML content area to pass through natively to elements & document delegates
    wrapper.addEventListener("pointerdown", (e) => {
      // Do not stop propagation to document so delegating event listeners work natively
    });

    if (object.isSignature || object.signatureId) {
      applySignatureCustomStyles(wrapper, object, element);
    } else {
      // Double-click to edit text inside HTML container (ignore if clicking interactive elements unless it's a signature component)
      wrapper.addEventListener("dblclick", (e) => {
        const isInteractive = e.target.closest("button, a, input, select, textarea, label, [role='button'], summary, .interactive, [onclick]");
        if (isInteractive) return;
        e.stopPropagation();
        if (scriptsBlocked) {
          // 무력화된(이벤트 속성이 제거된) DOM을 저장하면 원본이 손상되므로 편집을 막는다.
          showSaveToast("🔒 스크립트가 차단된 HTML 카드는 편집할 수 없습니다. 배지를 눌러 실행을 허용하세요.");
          return;
        }
        wrapper.contentEditable = "true";
        wrapper.focus();
      });

      wrapper.addEventListener("blur", () => {
        if (wrapper.contentEditable !== "true") return;
        wrapper.contentEditable = "false";
        if (object.htmlContent !== wrapper.innerHTML) {
          snapshot();
          object.htmlContent = wrapper.innerHTML;
        }
      });
    }

    element.append(wrapper);

    // 인터랙티브 HTML 카드 스크립트 재실행 (신뢰된 경우에만)
    if (!scriptsBlocked) {
      setTimeout(() => runHtmlCardScripts(wrapper, object), 15);
    }
  } else if (object.type === "table") {
    const tableEl = createTableElement(object);
    element.append(tableEl);
    appendTableResizeHandles(object, element, tableEl);
    const moveHandle = document.createElement("span");
    moveHandle.className = "table-move-handle";
    moveHandle.title = "드래그하여 표 전체 위치 이동";
    moveHandle.textContent = "✥ 표 이동";
    moveHandle.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      state.selectedCell = null;
      state.selectedCells = null;
      element.querySelectorAll(".is-cell-selected").forEach((c) => c.classList.remove("is-cell-selected"));
      beginDrag(event, object);
    });
    element.append(moveHandle);
  } else if (object.type === "chart") {
    element.append(createChartElement(object));
  } else if (object.type === "svg-diagram") {
    element.append(createSvgDiagramElement(object));
  } else if (object.type === "report-chart") {
    element.append(createReportChartElement(object));
  } else if (object.type === "timer") {
    element.append(createTimerElement(object));
    element.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      showTextToolbar(object, element);
    });
  } else if (object.type === "scale") {
    const track = document.createElement("span");
    track.className = "scale-track-core";
    element.append(track);
  } else {
    if (object.imageSrc) {
      const imgBox = document.createElement("div");
      imgBox.className = "card-image-box";
      const img = new Image();
      img.className = "card-embedded-image";
      img.src = object.imageSrc;
      imgBox.append(img);
      element.append(imgBox);
      element.classList.add("has-embedded-image");
    }

    const text = document.createElement("div");
    text.className = `canvas-text ${object.role}`;
    text.setAttribute("lang", "ko");
    text.setAttribute("spellcheck", "false");
    if (object.html) {
      text.innerHTML = sanitizeRichHtmlForRender(object.html);
      text.dataset.fitText = object.text || "";
      syncCanvasTextInlineScale(text);
    } else if (STRUCTURED_LAYOUT_ROLES.has(object.role)) {
      const [value, heading, ...description] = String(object.text ?? "").split("\n");
      text.dataset.fitText = object.text || "";
      if (value !== undefined && value !== "") {
        const valueElement = document.createElement("strong");
        valueElement.className = "structured-card-value";
        valueElement.textContent = value;
        text.append(valueElement);
      }
      if (heading && heading.trim()) {
        const headingElement = document.createElement("span");
        headingElement.className = "structured-card-heading";
        headingElement.textContent = heading;
        text.append(headingElement);
      }
      const descText = description.join("\n").trim();
      if (descText) {
        const descriptionElement = document.createElement("span");
        descriptionElement.className = "structured-card-description";
        descriptionElement.textContent = descText;
        text.append(descriptionElement);
      }
    } else if (["timeline-node", "side-accent-card", "card"].includes(object.role)) {
      const [title, ...description] = String(object.text ?? "").split("\n");
      text.dataset.fitText = object.text || "";
      if (title !== undefined && title !== "") {
        const titleElement = document.createElement("strong");
        titleElement.className = object.role === "timeline-node" ? "timeline-title" : object.role === "card" ? "card-title" : "side-accent-title";
        titleElement.textContent = title;
        text.append(titleElement);
      }
      const descText = description.join("\n").trim();
      if (descText) {
        const descriptionElement = document.createElement("span");
        descriptionElement.className = object.role === "timeline-node" ? "timeline-description" : object.role === "card" ? "card-description" : "side-accent-description";
        descriptionElement.textContent = descText;
        text.append(descriptionElement);
      }
    } else {
      text.textContent = object.text;
    }
    applyTextObjectStyle(text, object, element);
    element.append(text);
    element.addEventListener("dblclick", (event) => {
      // 이미 편집 모드면 내부 handleDblClick 핸들러가 처리하도록 위임
      if (element.classList.contains("is-editing")) return;
      event.preventDefault();
      event.stopPropagation();
      beginTextEdit(event, object, element, text, true);
    });
  }

  const handle = document.createElement("span");
  handle.className = "resize-handle";
  handle.addEventListener("pointerdown", (event) => beginResize(event, object));
  element.append(handle);

  if (["shape-box", "free-text"].includes(object.role) || Boolean(object.shapeType) || object.isSignature || object.signatureId) {
    const rotateHandle = document.createElement("span");
    rotateHandle.className = "rotate-handle";
    rotateHandle.title = "드래그하여 360도 회전 (Shift: 15도 단위)";
    rotateHandle.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>`;
    rotateHandle.addEventListener("pointerdown", (event) => beginRotate(event, object, element));
    element.append(rotateHandle);
  }
  let lastClickTime = 0;
  element.addEventListener("pointerdown", (event) => {
    if (isAnimMode) {
      event.preventDefault();
      event.stopPropagation();
      handleAnimModeClick(event, object);
      return;
    }

    if (element.classList.contains("is-editing") || event.target.isContentEditable || event.target.closest?.("[contenteditable='true']")) {
      event.stopPropagation(); // stage pointerdown의 commitActiveTextEditing() 호출 방지 → 드래그 텍스트 선택 보존
      return;
    }

    if ((object.type === "html-card" || object.role === "html-container") && !object.isSignature && !object.signatureId) {
      const isContentArea = event.target.closest(".html-content-wrapper");
      const isResizeHandle = event.target.closest(".resize-handle");
      if (isContentArea && !isResizeHandle) {
        return; // Allow ALL clicks and interactions inside HTML content area to function natively
      }
    }

    const now = Date.now();
    const isDoubleClick = (now - lastClickTime < 350);
    lastClickTime = now;

    if (object.isSignature || object.signatureId) {
      if (isDoubleClick) {
        event.stopPropagation();
        beginSignatureTextEdit(event, object, element);
        return;
      }
      commitActiveTextEditing();
      beginDrag(event, object);
      return;
    }

    const isNonTextObject = ["image", "table", "chart", "scale"].includes(object.type);
    const isTextChild = Boolean(event.target.classList?.contains("canvas-text") || event.target.closest?.(".canvas-text"));
    const isAlreadySelectedText = isTextChild && state.selectedIds.has(object.id) && state.selectedIds.size === 1;

    if ((isDoubleClick || isAlreadySelectedText) && !isNonTextObject) {
      event.stopPropagation();
      const textEl = element.querySelector(".canvas-text") || element;
      beginTextEdit(event, object, element, textEl, isDoubleClick);
      return;
    }
    commitActiveTextEditing();
    beginDrag(event, object);
  });
  return element;
}

const CENTER_ALIGNED_ROLES = new Set([
  "mind-root",
  "mind-node",
  "process-step",
  "timeline-node",
  "pyramid-level",
  "cycle-node",
  "chain-node",
  "ribbon-step",
  "funnel-level",
  "venn-circle",
  "target-ring",
  "connected-circle",
  "quadrant-item",
  "vs-node",
  "shape-box"
]);

function getTextAlign(object) {
  if (object.isCustomTextAlign && object.textAlign) return object.textAlign;
  if (object.role === "bullet-item") return "left";
  if (CENTER_ALIGNED_ROLES.has(object.role)) return "center";
  if (object.textAlign) return object.textAlign;
  return "center";
}

function stripInlineColorFromHtml(htmlStr) {
  if (!htmlStr || typeof htmlStr !== "string") return htmlStr;
  try {
    const temp = document.createElement("div");
    temp.innerHTML = htmlStr;
    temp.querySelectorAll("*").forEach((el) => {
      if (el.style && el.style.color) {
        el.style.removeProperty("color");
      }
      if (el.hasAttribute("color")) {
        el.removeAttribute("color");
      }
      if (el.getAttribute("style") !== null && !el.getAttribute("style").trim()) {
        el.removeAttribute("style");
      }
    });
    // Unwrap empty <span> or <font> wrappers with no attributes
    Array.from(temp.querySelectorAll("span, font")).reverse().forEach((el) => {
      if (el.attributes.length === 0 && el.parentNode) {
        while (el.firstChild) {
          el.parentNode.insertBefore(el.firstChild, el);
        }
        el.parentNode.removeChild(el);
      }
    });
    return temp.innerHTML.trim();
  } catch (e) {
    return htmlStr;
  }
}

function applyTextObjectStyle(text, object, wrapper) {
  const align = getTextAlign(object);
  const flexJustify = { left: "flex-start", center: "center", right: "flex-end" }[align] || "center";
  const isColumn = !object.html && (STRUCTURED_LAYOUT_ROLES.has(object.role) || ["timeline-node", "side-accent-card", "card"].includes(object.role));

  text.style.setProperty("text-align", align, "important");

  if (isColumn) {
    text.style.setProperty("display", "flex", "important");
    text.style.setProperty("flex-direction", "column", "important");
    text.style.setProperty("justify-content", "center", "important");
    text.style.setProperty("align-items", flexJustify, "important");
    text.style.removeProperty("align-content");
  } else {
    text.style.setProperty("display", "block", "important");
    text.style.setProperty("align-content", "center", "important");
    text.style.removeProperty("flex-direction");
    text.style.removeProperty("justify-content");
    text.style.removeProperty("align-items");
  }

  text.querySelectorAll("strong, span, p, h1, h2, h3, h4, h5, h6, div, font, b, i, u, em, mark").forEach((child) => {
    child.style.setProperty("text-align", align, "important");
  });

  const isDefaultPlaceholder = isObjectDefaultPlaceholder(object);
  text.classList.toggle("is-default-placeholder", isDefaultPlaceholder);
  if (wrapper) {
    wrapper.classList.toggle("is-placeholder-object", isDefaultPlaceholder);
    wrapper.classList.toggle("is-empty-placeholder", isDefaultPlaceholder);
  }

  if (isDefaultPlaceholder) {
    const placeholderColor = "#94a3b8";
    text.style.setProperty("color", placeholderColor, "important");
    if (!object.html) {
      text.querySelectorAll("strong, span, p, h1, h2, h3, h4, h5, h6, div, font, b, i, u, em, mark").forEach((child) => {
        child.style.setProperty("color", placeholderColor, "important");
      });
    }
  } else if (object.textColor) {
    text.style.setProperty("color", object.textColor, "important");
    text.querySelectorAll("strong, span, p, h1, h2, h3, h4, h5, h6, div, font, b, i, u, em, mark").forEach((child) => {
      if (!object.html || (!child.style?.color && !child.getAttribute("color"))) {
        child.style.setProperty("color", object.textColor, "important");
      }
    });
  } else {
    text.style.removeProperty("color");
    if (!object.html) {
      text.querySelectorAll("strong, span, p, h1, h2, h3, h4, h5, h6, div, font, b, i, u, em, mark").forEach((child) => {
        child.style.removeProperty("color");
      });
    }
  }

  if (["bullet-item", "cover-item"].includes(object.role)) {
    const level = clamp(1, Number(object.bulletLevel) || 1, 5);
    text.style.setProperty("--hierarchy-scale", [1, .88, .76, .66, .58][level - 1]);
  } else {
    text.style.removeProperty("--hierarchy-scale");
  }
  if (object.fontSize) {
    text.style.setProperty("--object-font-size", `${object.fontSize}px`, "important");
    text.style.setProperty("font-size", `calc(${object.fontSize}px * var(--stage-scale, 1))`, "important");
    text.querySelectorAll("strong, span, p, h1, h2, h3, div").forEach((child) => {
      if (child.dataset.baseFontSize) {
        const baseSize = parseFloat(child.dataset.baseFontSize) || object.fontSize;
        child.style.setProperty("--inline-font-size", `${baseSize}px`);
        child.style.setProperty("font-size", `calc(${baseSize}px * var(--stage-scale, 1))`, "important");
      } else {
        child.style.setProperty("font-size", `calc(${object.fontSize}px * var(--stage-scale, 1))`, "important");
      }
    });
    wrapper.dataset.manualFontSize = "true";
  } else {
    text.style.removeProperty("font-size");
    text.querySelectorAll("strong, span, p, h1, h2, h3, div").forEach((child) => {
      if (child.dataset.baseFontSize) {
        const baseSize = parseFloat(child.dataset.baseFontSize) || 28;
        child.style.setProperty("--inline-font-size", `${baseSize}px`);
        child.style.setProperty("font-size", `calc(${baseSize}px * var(--stage-scale, 1))`, "important");
      } else {
        child.style.removeProperty("font-size");
      }
    });
    delete wrapper.dataset.manualFontSize;
  }
  syncCanvasTextInlineScale(text);

  if (object.shapeType || object.role === "shape-box") {
    wrapper.style.border = "none";
    wrapper.style.removeProperty("background");
    wrapper.style.removeProperty("background-color");
    wrapper.style.background = "transparent";
    wrapper.style.backgroundColor = "transparent";
    text.style.background = "transparent";
    text.style.backgroundColor = "transparent";
    return;
  }

  if (["free-text", "page-title", "cover-title", "cover-subtitle"].includes(object.role) && (object.borderWidth === undefined || object.borderWidth === null || Number(object.borderWidth) === 0 || object.borderStyle === "none")) {
    wrapper.style.border = "none";
  } else if (Number(object.borderWidth) > 0 && object.borderStyle && object.borderStyle !== "none") {
    const width = Number(object.borderWidth);
    const style = object.borderStyle;
    const color = object.borderColor || "#0f172a";
    wrapper.style.border = `${width}px ${style} ${color}`;
    wrapper.style.boxSizing = "border-box";
  } else if (object.borderWidth !== undefined && (Number(object.borderWidth) === 0 || object.borderStyle === "none")) {
    wrapper.style.border = "none";
  } else {
    wrapper.style.removeProperty("border");
    wrapper.style.border = "";
  }

  if (object.bgColor) {
    wrapper.style.setProperty("background", object.bgColor, "important");
    wrapper.style.setProperty("background-color", object.bgColor, "important");
    text.style.background = "transparent";
    text.style.backgroundColor = "transparent";
  } else {
    wrapper.style.removeProperty("background");
    wrapper.style.removeProperty("background-color");
    wrapper.style.background = "";
    wrapper.style.backgroundColor = "";
    text.style.background = "";
    text.style.backgroundColor = "";
  }
}

function applyImageObjectStyle(image, object, wrapper) {
  const hasExplicitBorder = object.borderWidth !== undefined && object.borderWidth !== null;
  const width = hasExplicitBorder ? Number(object.borderWidth) : 0;
  const style = object.borderStyle || (width > 0 ? "solid" : "");
  const color = object.borderColor || "#0f172a";

  if (style === "none" || (object.isCustomBorderWidth && width === 0)) {
    // 사용자가 테두리 없음/두께 0을 명시적으로 지정한 경우에만 테마 프레임까지 숨긴다.
    wrapper.style.setProperty("border", "none", "important");
    wrapper.style.setProperty("box-shadow", "none", "important");
    image.style.setProperty("border", "none", "important");
    image.style.setProperty("outline", "none", "important");
    image.style.setProperty("box-shadow", "none", "important");
  } else if (width > 0 && style && style !== "none") {
    wrapper.style.setProperty("border", "none", "important");
    wrapper.style.setProperty("box-shadow", "none", "important");
    image.style.setProperty("border", `${width}px ${style} ${color}`, "important");
    image.style.setProperty("box-sizing", "border-box", "important");
  } else {
    // 기본 상태에서는 인라인 덮어쓰기를 제거해 테마별 .object-image 프레임을 존중한다.
    wrapper.style.removeProperty("border");
    wrapper.style.removeProperty("box-shadow");
    image.style.removeProperty("border");
    image.style.removeProperty("outline");
    image.style.removeProperty("box-shadow");
  }
}

function getObjectClass(object) {
  const classes = [object.role || ""];
  if (STRUCTURED_LAYOUT_ROLES.has(object.role)) classes.push("structured-layout-card");
  if (object.node) classes.push("node");
  if (object.color) classes.push(object.color);
  if (object.mindLevel) classes.push(`mind-level-${object.mindLevel}`);
  if (object.pyramidApex) classes.push("pyramid-apex");
  if (object.rootNode) classes.push("root-node");
  if (object.tierIndex !== undefined) classes.push(`tier-${object.tierIndex}`);
  if (object.isSpout) classes.push("funnel-spout");
  return classes.join(" ");
}

function applyObjectBox(element, object) {
  element.style.left = `${object.x}%`;
  element.style.top = `${object.y}%`;
  element.style.width = `${object.w}%`;
  element.style.height = `${object.h}%`;
  element.style.boxSizing = "border-box";
  const rot = (object.rotation !== undefined && object.rotation !== null) ? Number(object.rotation) : 0;
  element.style.setProperty("--object-rotation", `${rot}deg`);
  if (object.clipPath) {
    element.style.clipPath = object.clipPath;
    element.style.webkitClipPath = object.clipPath;
  } else {
    element.style.removeProperty("clip-path");
    element.style.removeProperty("-webkit-clip-path");
  }
  if (object.borderRadius) {
    element.style.borderRadius = object.borderRadius;
  }
}

function setTableColumnWidth(table, colIndex, newWidthPercent) {
  const cols = table.cells[0]?.length || 1;
  if (!Array.isArray(table.colWidths) || table.colWidths.length !== cols) {
    table.colWidths = Array(cols).fill(100 / cols);
  }
  const clampedWidth = Math.max(5, Math.min(90, newWidthPercent));
  const oldWidth = table.colWidths[colIndex] || (100 / cols);
  const diff = clampedWidth - oldWidth;
  const otherIndices = table.colWidths.map((_, i) => i).filter((i) => i !== colIndex);
  const otherSum = otherIndices.reduce((sum, i) => sum + (table.colWidths[i] || 0), 0);

  table.colWidths[colIndex] = clampedWidth;
  if (otherSum > 0) {
    otherIndices.forEach((i) => {
      const ratio = table.colWidths[i] / otherSum;
      table.colWidths[i] = Math.max(3, table.colWidths[i] - diff * ratio);
    });
  }
}

function setTableRowHeight(table, rowIndex, newHeightPx) {
  const rows = table.cells.length;
  if (!Array.isArray(table.rowHeights) || table.rowHeights.length !== rows) {
    table.rowHeights = Array(rows).fill(30);
    if (table.rowHeights.length > 0) table.rowHeights[0] = 38;
  }
  table.rowHeights[rowIndex] = Math.max(20, Math.min(300, newHeightPx));
}

function equalizeTableRowHeights(tableParam = null) {
  const table = tableParam || resolveActiveTableObject();
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  const rows = table.cells.length;
  if (rows < 1) return false;

  commitActiveTextEditing();
  const currentHeights = Array.isArray(table.rowHeights) && table.rowHeights.length === rows
    ? table.rowHeights.map((h) => Math.max(16, Number(h) || 30))
    : table.cells.map((_, i) => (i === 0 ? 38 : 30));

  const selectedKeys = getSelectedTableCellKeys(table.id);
  const selectedRows = [...new Set(
    selectedKeys
      .map((k) => Number(k.split(",")[0]))
      .filter((n) => Number.isFinite(n) && n >= 0 && n < rows)
  )];

  snapshot();
  if (selectedRows.length >= 2 && selectedRows.length < rows) {
    const sumSelected = selectedRows.reduce((s, r) => s + (currentHeights[r] || 30), 0);
    const avgH = Math.max(18, Math.round((sumSelected / selectedRows.length) * 10) / 10);
    selectedRows.forEach((r) => {
      currentHeights[r] = avgH;
    });
    table.rowHeights = currentHeights;
    showSaveToast(`↕ 선택한 ${selectedRows.length}개 행 높이를 균등하게 맞췄습니다.`);
  } else {
    const totalH = currentHeights.reduce((s, h) => s + (h || 30), 0) || (rows * 32);
    const equalH = Math.max(18, Math.round((totalH / rows) * 10) / 10);
    table.rowHeights = Array(rows).fill(equalH);
    showSaveToast("↕ 표의 전체 행 높이를 균등하게 맞췄습니다.");
  }

  state.selectedIds = new Set([table.id]);
  renderControls();
  renderStage();
  renderPages();
  const wrapper = stage?.querySelector(`[data-object-id="${table.id}"]`);
  if (wrapper) showTextToolbar(table, wrapper);
  return true;
}

function equalizeTableColWidths(tableParam = null) {
  const table = tableParam || resolveActiveTableObject();
  if (!table || table.type !== "table" || !Array.isArray(table.cells)) return false;
  const cols = table.cells[0]?.length || 0;
  if (cols < 1) return false;

  commitActiveTextEditing();
  const currentWidths = Array.isArray(table.colWidths) && table.colWidths.length === cols
    ? table.colWidths.map((w) => Math.max(3, Number(w) || (100 / cols)))
    : Array(cols).fill(100 / cols);

  const selectedKeys = getSelectedTableCellKeys(table.id);
  const selectedCols = [...new Set(
    selectedKeys
      .map((k) => Number(k.split(",")[1]))
      .filter((n) => Number.isFinite(n) && n >= 0 && n < cols)
  )];

  snapshot();
  if (selectedCols.length >= 2 && selectedCols.length < cols) {
    const sumSelected = selectedCols.reduce((s, c) => s + (currentWidths[c] || (100 / cols)), 0);
    const avgW = Math.max(3, Math.round((sumSelected / selectedCols.length) * 100) / 100);
    selectedCols.forEach((c) => {
      currentWidths[c] = avgW;
    });
    table.colWidths = currentWidths;
    showSaveToast(`↔ 선택한 ${selectedCols.length}개 열 너비를 균등하게 맞췄습니다.`);
  } else {
    const equalW = Math.round((100 / cols) * 100) / 100;
    table.colWidths = Array(cols).fill(equalW);
    showSaveToast("↔ 표의 전체 열 너비를 균등하게 맞췄습니다.");
  }

  state.selectedIds = new Set([table.id]);
  renderControls();
  renderStage();
  renderPages();
  const wrapper = stage?.querySelector(`[data-object-id="${table.id}"]`);
  if (wrapper) showTextToolbar(table, wrapper);
  return true;
}

function getNormalizedTableColWidths(object) {
  const colsCount = object.cells?.[0]?.length || 1;
  const raw = Array.isArray(object.colWidths) && object.colWidths.length === colsCount
    ? object.colWidths.map((w) => Math.max(3, Number(w) || (100 / colsCount)))
    : Array(colsCount).fill(100 / colsCount);
  const sum = raw.reduce((s, w) => s + w, 0) || 100;
  return raw.map((w) => (w / sum) * 100);
}

function getNormalizedTableRowHeights(object) {
  const rowsCount = object.cells?.length || 1;
  return Array.isArray(object.rowHeights) && object.rowHeights.length === rowsCount
    ? object.rowHeights.map((h) => Math.max(16, Number(h) || 30))
    : object.cells.map((_, i) => (i === 0 ? 38 : 30));
}

function appendTableResizeHandles(object, element, table) {
  const colsCount = object.cells?.[0]?.length || 1;
  const rowsCount = object.cells?.length || 1;
  const overlay = document.createElement("div");
  overlay.className = "table-grid-resizers";

  const colResizers = [];
  const rowResizers = [];

  const syncTableLayoutDOM = () => {
    const colWidths = getNormalizedTableColWidths(object);
    const rowHeights = getNormalizedTableRowHeights(object);
    const totalRowHeight = rowHeights.reduce((sum, h) => sum + h, 0) || 1;

    const colEls = table.querySelectorAll("colgroup col");
    colWidths.forEach((w, idx) => {
      if (colEls[idx]) colEls[idx].style.width = `${w}%`;
    });

    const trEls = table.querySelectorAll("tr");
    rowHeights.forEach((h, idx) => {
      const rowPct = (h / totalRowHeight) * 100;
      if (trEls[idx]) trEls[idx].style.height = `${rowPct}%`;
    });

    table.querySelectorAll(".is-merged-cell").forEach((cellEl) => {
      const rIdx = Number(cellEl.dataset.rowIndex);
      const rSpan = cellEl.rowSpan || 1;
      if (!Number.isNaN(rIdx) && rSpan > 1) {
        let spanH = 0;
        const maxMergeR = Math.min(rowsCount, rIdx + rSpan);
        for (let rr = rIdx; rr < maxMergeR; rr++) {
          spanH += rowHeights[rr] || 30;
        }
        cellEl.style.height = `${(spanH / totalRowHeight) * 100}%`;
      }
    });

    let cumW = 0;
    for (let c = 0; c < colsCount - 1; c++) {
      cumW += colWidths[c];
      if (colResizers[c]) colResizers[c].style.left = `${cumW}%`;
    }

    let cumH = 0;
    for (let r = 0; r < rowsCount - 1; r++) {
      cumH += (rowHeights[r] / totalRowHeight) * 100;
      if (rowResizers[r]) rowResizers[r].style.top = `${cumH}%`;
    }

    fitTablesToCommonSize([table]);
  };

  const initColWidths = getNormalizedTableColWidths(object);
  let cumW = 0;
  for (let c = 0; c < colsCount - 1; c++) {
    cumW += initColWidths[c];
    const resizer = document.createElement("div");
    resizer.className = "table-col-resizer";
    resizer.dataset.colIndex = String(c);
    resizer.style.left = `${cumW}%`;
    resizer.title = "드래그하여 열 너비 조정 (더블클릭: 열 너비 균등 맞춤)";

    resizer.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      equalizeTableColWidths(object);
    });

    resizer.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || isAnimMode || document.fullscreenElement || isPresentMode) return;
      event.preventDefault();
      event.stopPropagation();
      commitActiveTextEditing();
      blurActiveFormControl();

      if (!state.selectedIds.has(object.id)) {
        state.selectedIds = new Set([object.id]);
        updateSelectionClasses();
        renderControls();
        showTextToolbar(object, element);
      }

      const startX = event.clientX;
      const tableRect = table.getBoundingClientRect();
      const tableWidthPx = Math.max(40, tableRect.width);
      const startWidths = getNormalizedTableColWidths(object);
      const pairSumPct = startWidths[c] + startWidths[c + 1];
      let dragged = false;

      resizer.classList.add("is-dragging");
      element.classList.add("is-resizing-table-grid");

      const handleMove = (moveEvent) => {
        const dxPx = moveEvent.clientX - startX;
        if (!dragged) {
          if (Math.abs(dxPx) < 2) return;
          snapshot();
          dragged = true;
        }
        const deltaPct = (dxPx / tableWidthPx) * 100;
        const minColPct = Math.min(4, pairSumPct * 0.25);
        const nextLeftPct = clamp(minColPct, startWidths[c] + deltaPct, pairSumPct - minColPct);
        const nextRightPct = pairSumPct - nextLeftPct;

        object.colWidths = startWidths.map((w, idx) => {
          if (idx === c) return Math.round(nextLeftPct * 100) / 100;
          if (idx === c + 1) return Math.round(nextRightPct * 100) / 100;
          return Math.round(w * 100) / 100;
        });

        syncTableLayoutDOM();
        const colWInput = $("#tableColWidthInput");
        if (colWInput && document.activeElement !== colWInput) {
          colWInput.value = Math.round(object.colWidths[c]);
        }
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        resizer.classList.remove("is-dragging");
        element.classList.remove("is-resizing-table-grid");
        if (dragged) {
          renderControls();
          renderPages();
          broadcastState();
        }
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    });

    colResizers.push(resizer);
    overlay.append(resizer);
  }

  // Right outer edge resizer (adjusts last column width + table width)
  const rightEdgeResizer = document.createElement("div");
  rightEdgeResizer.className = "table-col-edge-resizer";
  rightEdgeResizer.title = "드래그하여 마지막 열 및 표 가로 너비 조정";
  rightEdgeResizer.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    equalizeTableColWidths(object);
  });
  rightEdgeResizer.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || isAnimMode || document.fullscreenElement || isPresentMode) return;
    event.preventDefault();
    event.stopPropagation();
    commitActiveTextEditing();
    blurActiveFormControl();

    if (!state.selectedIds.has(object.id)) {
      state.selectedIds = new Set([object.id]);
      updateSelectionClasses();
      renderControls();
      showTextToolbar(object, element);
    }

    const startX = event.clientX;
    const stageWidthPx = Math.max(100, stage.clientWidth);
    const startW = Number(object.w) || 50;
    const startTablePx = (startW / 100) * stageWidthPx;
    const startColWidths = getNormalizedTableColWidths(object);
    const startColPx = startColWidths.map((pct) => (pct / 100) * startTablePx);
    let dragged = false;

    rightEdgeResizer.classList.add("is-dragging");
    element.classList.add("is-resizing-table-grid");

    const handleMove = (moveEvent) => {
      const dxPx = moveEvent.clientX - startX;
      if (!dragged) {
        if (Math.abs(dxPx) < 2) return;
        snapshot();
        dragged = true;
      }
      const lastIdx = colsCount - 1;
      const otherPxSum = startColPx.slice(0, lastIdx).reduce((s, px) => s + px, 0);
      const maxTablePx = ((100 - (Number(object.x) || 0)) / 100) * stageWidthPx;
      const nextLastPx = clamp(24, startColPx[lastIdx] + dxPx, Math.max(24, maxTablePx - otherPxSum));
      const nextTotalPx = otherPxSum + nextLastPx;
      object.w = Math.round(clamp(5, (nextTotalPx / stageWidthPx) * 100, 100 - (Number(object.x) || 0)) * 100) / 100;
      element.style.width = `${object.w}%`;

      if (colsCount > 1 && nextTotalPx > 0) {
        object.colWidths = startColPx.map((px, idx) => {
          const targetPx = idx === lastIdx ? nextLastPx : px;
          return Math.round(((targetPx / nextTotalPx) * 100) * 100) / 100;
        });
      }
      syncTableLayoutDOM();
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      rightEdgeResizer.classList.remove("is-dragging");
      element.classList.remove("is-resizing-table-grid");
      if (dragged) {
        renderControls();
        renderPages();
        broadcastState();
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  });
  overlay.append(rightEdgeResizer);

  const initRowHeights = getNormalizedTableRowHeights(object);
  const initTotalRowH = initRowHeights.reduce((s, h) => s + h, 0) || 1;
  let cumH = 0;
  for (let r = 0; r < rowsCount - 1; r++) {
    cumH += (initRowHeights[r] / initTotalRowH) * 100;
    const resizer = document.createElement("div");
    resizer.className = "table-row-resizer";
    resizer.dataset.rowIndex = String(r);
    resizer.style.top = `${cumH}%`;
    resizer.title = "드래그하여 행 높이 조정 (더블클릭: 행 높이 균등 맞춤)";

    resizer.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      equalizeTableRowHeights(object);
    });

    resizer.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || isAnimMode || document.fullscreenElement || isPresentMode) return;
      event.preventDefault();
      event.stopPropagation();
      commitActiveTextEditing();
      blurActiveFormControl();

      if (!state.selectedIds.has(object.id)) {
        state.selectedIds = new Set([object.id]);
        updateSelectionClasses();
        renderControls();
        showTextToolbar(object, element);
      }

      const startY = event.clientY;
      const tableRect = table.getBoundingClientRect();
      const tableHeightPx = Math.max(40, tableRect.height);
      const curRowHeights = getNormalizedTableRowHeights(object);
      const curTotalRowH = curRowHeights.reduce((s, h) => s + h, 0) || 1;
      const startRowPx = curRowHeights.map((h) => (h / curTotalRowH) * tableHeightPx);
      const pairSumPx = startRowPx[r] + startRowPx[r + 1];
      let dragged = false;

      resizer.classList.add("is-dragging");
      element.classList.add("is-resizing-table-grid");

      const handleMove = (moveEvent) => {
        const dyPx = moveEvent.clientY - startY;
        if (!dragged) {
          if (Math.abs(dyPx) < 2) return;
          snapshot();
          dragged = true;
        }
        const minRowPx = Math.min(18, pairSumPx * 0.25);
        const nextTopPx = clamp(minRowPx, startRowPx[r] + dyPx, pairSumPx - minRowPx);
        const nextBottomPx = pairSumPx - nextTopPx;

        object.rowHeights = startRowPx.map((px, idx) => {
          if (idx === r) return Math.round(nextTopPx * 10) / 10;
          if (idx === r + 1) return Math.round(nextBottomPx * 10) / 10;
          return Math.round(px * 10) / 10;
        });

        syncTableLayoutDOM();
        const rowHInput = $("#tableRowHeightInput");
        if (rowHInput && document.activeElement !== rowHInput) {
          rowHInput.value = Math.round(object.rowHeights[r]);
        }
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        resizer.classList.remove("is-dragging");
        element.classList.remove("is-resizing-table-grid");
        if (dragged) {
          renderControls();
          renderPages();
          broadcastState();
        }
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    });

    rowResizers.push(resizer);
    overlay.append(resizer);
  }

  // Bottom outer edge resizer (adjusts last row height + table height)
  const bottomEdgeResizer = document.createElement("div");
  bottomEdgeResizer.className = "table-row-edge-resizer";
  bottomEdgeResizer.title = "드래그하여 마지막 행 및 표 세로 높이 조정";
  bottomEdgeResizer.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    equalizeTableRowHeights(object);
  });
  bottomEdgeResizer.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || isAnimMode || document.fullscreenElement || isPresentMode) return;
    event.preventDefault();
    event.stopPropagation();
    commitActiveTextEditing();
    blurActiveFormControl();

    if (!state.selectedIds.has(object.id)) {
      state.selectedIds = new Set([object.id]);
      updateSelectionClasses();
      renderControls();
      showTextToolbar(object, element);
    }

    const startY = event.clientY;
    const stageHeightPx = Math.max(100, stage.clientHeight);
    const startH = Number(object.h) || 40;
    const startTablePx = (startH / 100) * stageHeightPx;
    const curRowHeights = getNormalizedTableRowHeights(object);
    const curTotalRowH = curRowHeights.reduce((s, h) => s + h, 0) || 1;
    const startRowPx = curRowHeights.map((h) => (h / curTotalRowH) * startTablePx);
    let dragged = false;

    bottomEdgeResizer.classList.add("is-dragging");
    element.classList.add("is-resizing-table-grid");

    const handleMove = (moveEvent) => {
      const dyPx = moveEvent.clientY - startY;
      if (!dragged) {
        if (Math.abs(dyPx) < 2) return;
        snapshot();
        dragged = true;
      }
      const lastIdx = rowsCount - 1;
      const otherPxSum = startRowPx.slice(0, lastIdx).reduce((s, px) => s + px, 0);
      const maxTablePx = ((100 - (Number(object.y) || 0)) / 100) * stageHeightPx;
      const nextLastPx = clamp(18, startRowPx[lastIdx] + dyPx, Math.max(18, maxTablePx - otherPxSum));
      const nextTotalPx = otherPxSum + nextLastPx;
      object.h = Math.round(clamp(4, (nextTotalPx / stageHeightPx) * 100, 100 - (Number(object.y) || 0)) * 100) / 100;
      element.style.height = `${object.h}%`;

      object.rowHeights = startRowPx.map((px, idx) => {
        const targetPx = idx === lastIdx ? nextLastPx : px;
        return Math.round(targetPx * 10) / 10;
      });
      syncTableLayoutDOM();
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      bottomEdgeResizer.classList.remove("is-dragging");
      element.classList.remove("is-resizing-table-grid");
      if (dragged) {
        renderControls();
        renderPages();
        broadcastState();
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  });
  overlay.append(bottomEdgeResizer);

  element.append(overlay);
}

function createTableElement(object) {
  const table = document.createElement("table");
  table.className = "table-object";

  const colWidths = getNormalizedTableColWidths(object);

  const colgroup = document.createElement("colgroup");
  colWidths.forEach((w) => {
    const col = document.createElement("col");
    col.style.width = `${w}%`;
    colgroup.append(col);
  });
  table.append(colgroup);

  const rowHeights = getNormalizedTableRowHeights(object);
  const totalRowHeight = rowHeights.reduce((sum, h) => sum + h, 0) || 1;

  object.cells.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const rowH = rowHeights[rowIndex] || (rowIndex === 0 ? 38 : 30);
    const rowPct = (rowH / totalRowHeight) * 100;
    tr.style.height = `${rowPct}%`;

    row.forEach((value, columnIndex) => {
      if (isHiddenMergedCell(object, rowIndex, columnIndex)) return;
      const merge = getTableMergeAt(object, rowIndex, columnIndex);
      const isHeader = rowIndex === 0;
      const cell = document.createElement(isHeader ? "th" : "td");
      const cellKey = `${rowIndex},${columnIndex}`;
      const isEditedCell = Boolean(object.userEditedCells?.[cellKey]);
      if (object.cellHtml?.[cellKey] && value) {
        cell.innerHTML = sanitizeRichHtmlForRender(object.cellHtml[cellKey]);
        syncCanvasTextInlineScale(cell);
      } else {
        cell.textContent = value;
      }
      if (merge && merge.r === rowIndex && merge.c === columnIndex) {
        if ((merge.rowSpan || 1) > 1) cell.rowSpan = merge.rowSpan;
        if ((merge.colSpan || 1) > 1) cell.colSpan = merge.colSpan;
        cell.classList.add("is-merged-cell");
        if ((merge.rowSpan || 1) > 1) {
          let spanH = 0;
          const maxMergeR = Math.min(object.cells.length, rowIndex + (merge.rowSpan || 1));
          for (let rr = rowIndex; rr < maxMergeR; rr++) {
            spanH += rowHeights[rr] || (rr === 0 ? 38 : 30);
          }
          cell.style.height = `${((spanH || rowH) / totalRowHeight) * 100}%`;
        }
      }
      if (!isHeader && value === "내용" && !isEditedCell) {
        cell.classList.add("is-default-placeholder");
      }

      cell.dataset.cellKey = cellKey;
      cell.dataset.rowIndex = String(rowIndex);
      cell.dataset.columnIndex = String(columnIndex);

      const styleConfig = object.cellStyles?.[cellKey];
      if (styleConfig) {
        if (styleConfig.bgColor) {
          if (styleConfig.bgColor === "transparent" || styleConfig.bgColor === "none") {
            cell.style.setProperty("background", "transparent", "important");
            cell.style.setProperty("background-color", "transparent", "important");
          } else {
            cell.style.setProperty("background", styleConfig.bgColor, "important");
            cell.style.setProperty("background-color", styleConfig.bgColor, "important");
            if (!styleConfig.textColor) {
              cell.style.setProperty("color", getContrastingTextColorForBg(styleConfig.bgColor), "important");
            }
          }
        }
        if (styleConfig.textColor) {
          cell.style.setProperty("color", styleConfig.textColor, "important");
        }
        if (styleConfig.fontSize) {
          cell.style.setProperty("font-size", `calc(${styleConfig.fontSize}px * var(--stage-scale, 1))`, "important");
        }
        if (styleConfig.textAlign) {
          cell.style.setProperty("text-align", styleConfig.textAlign, "important");
        }
      }

      if (isTableCellSelected(object.id, rowIndex, columnIndex)) {
        cell.classList.add("is-cell-selected");
      }

      cell.addEventListener("pointerdown", (event) => {
        if (isAnimMode || document.fullscreenElement || isPresentMode) return;
        if (event.button !== 0) return;

        const isCtrl = event.ctrlKey || event.metaKey;
        const isShift = event.shiftKey;

        const prevKeys = (state.selectedCells && state.selectedCells.objectId === object.id && state.selectedCells.keys)
          ? new Set(state.selectedCells.keys)
          : (state.selectedCell && state.selectedCell.objectId === object.id)
            ? new Set(getKeysForCellOrMerge(object, state.selectedCell.rowIndex, state.selectedCell.columnIndex))
            : new Set();
        const prevAnchor = (state.selectedCells && state.selectedCells.objectId === object.id && state.selectedCells.anchor)
          ? state.selectedCells.anchor
          : (state.selectedCell && state.selectedCell.objectId === object.id)
            ? { rowIndex: state.selectedCell.rowIndex, columnIndex: state.selectedCell.columnIndex }
            : { rowIndex, columnIndex };

        if (isShift || isCtrl) {
          event.preventDefault();
          event.stopPropagation();
          commitActiveTextEditing();
          window.getSelection()?.removeAllRanges();
          hideTextSelectionToolbar();

          state.selectedIds = new Set([object.id]);
          updateSelectionClasses();

          if (isShift) {
            const rawKeys = [
              ...getKeysForCellOrMerge(object, prevAnchor.rowIndex, prevAnchor.columnIndex),
              ...getKeysForCellOrMerge(object, rowIndex, columnIndex)
            ];
            const bounds = getExpandedMergeBounds(object, rawKeys) || {
              minR: Math.min(prevAnchor.rowIndex, rowIndex),
              maxR: Math.max(prevAnchor.rowIndex, rowIndex),
              minC: Math.min(prevAnchor.columnIndex, columnIndex),
              maxC: Math.max(prevAnchor.columnIndex, columnIndex)
            };
            const nextKeys = isCtrl ? new Set(prevKeys) : new Set();
            for (let r = bounds.minR; r <= bounds.maxR; r++) {
              for (let c = bounds.minC; c <= bounds.maxC; c++) {
                nextKeys.add(`${r},${c}`);
              }
            }
            state.selectedCells = { objectId: object.id, keys: nextKeys, anchor: prevAnchor };
            state.selectedCell = { objectId: object.id, rowIndex, columnIndex };
          } else {
            const nextKeys = new Set(prevKeys);
            const groupKeys = getKeysForCellOrMerge(object, rowIndex, columnIndex);
            if (nextKeys.has(cellKey) && nextKeys.size > groupKeys.length) {
              groupKeys.forEach((k) => nextKeys.delete(k));
            } else {
              groupKeys.forEach((k) => nextKeys.add(k));
            }
            state.selectedCells = { objectId: object.id, keys: nextKeys, anchor: { rowIndex, columnIndex } };
            state.selectedCell = { objectId: object.id, rowIndex, columnIndex };
          }

          syncTableDOMCellSelection(object.id);
          renderControls();
          const wrapper = stage?.querySelector(`[data-object-id="${object.id}"]`);
          if (wrapper) showTextToolbar(object, wrapper);
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        if (activeEditingTextElement && activeEditingTextElement !== cell) {
          commitActiveTextEditing();
        }
        const activeEditCell = stage?.querySelector(".table-object [contenteditable='true']");
        if (activeEditCell && activeEditCell !== cell) {
          activeEditCell.blur();
        }

        state.selectedIds = new Set([object.id]);
        state.selectedCells = {
          objectId: object.id,
          keys: new Set(getKeysForCellOrMerge(object, rowIndex, columnIndex)),
          anchor: { rowIndex, columnIndex }
        };
        state.selectedCell = { objectId: object.id, rowIndex, columnIndex };
        updateSelectionClasses();
        syncTableDOMCellSelection(object.id);

        beginCellEdit(event, object, rowIndex, columnIndex, cell);
        hideTextSelectionToolbar();

        const startX = event.clientX;
        const startY = event.clientY;
        const startCaret = getCaretPointInElement(cell, startX, startY);
        let isMultiCellDragging = false;

        const handlePointerMove = (moveEvent) => {
          const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
          if (dist < 3 && !isMultiCellDragging) return;

          const targetEl = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
          const hoverCell = targetEl?.closest("th[data-cell-key], td[data-cell-key]");

          if (!isMultiCellDragging && hoverCell && hoverCell !== cell && hoverCell.closest("table") === table) {
            const hRect = hoverCell.getBoundingClientRect();
            const inset = 5;
            const isInsideOtherCell =
              moveEvent.clientX >= hRect.left + inset &&
              moveEvent.clientX <= hRect.right - inset &&
              moveEvent.clientY >= hRect.top + inset &&
              moveEvent.clientY <= hRect.bottom - inset;
            if (isInsideOtherCell) {
              isMultiCellDragging = true;
              if (cell.isContentEditable) cell.blur();
              window.getSelection()?.removeAllRanges();
              hideTextSelectionToolbar();
            }
          }

          if (isMultiCellDragging) {
            if (!hoverCell || hoverCell.closest("table") !== table) return;
            const endR = Number(hoverCell.dataset.rowIndex);
            const endC = Number(hoverCell.dataset.columnIndex);
            if (Number.isNaN(endR) || Number.isNaN(endC)) return;

            const rawKeys = [
              ...getKeysForCellOrMerge(object, rowIndex, columnIndex),
              ...getKeysForCellOrMerge(object, endR, endC)
            ];
            const bounds = getExpandedMergeBounds(object, rawKeys) || {
              minR: Math.min(rowIndex, endR),
              maxR: Math.max(rowIndex, endR),
              minC: Math.min(columnIndex, endC),
              maxC: Math.max(columnIndex, endC)
            };

            const nextKeys = new Set();
            for (let r = bounds.minR; r <= bounds.maxR; r++) {
              for (let c = bounds.minC; c <= bounds.maxC; c++) {
                nextKeys.add(`${r},${c}`);
              }
            }
            state.selectedCells = { objectId: object.id, keys: nextKeys, anchor: { rowIndex, columnIndex } };
            state.selectedCell = { objectId: object.id, rowIndex: endR, columnIndex: endC };
            syncTableDOMCellSelection(object.id);
            renderControls();
            return;
          }

          if (cell.isContentEditable && startCaret) {
            const endCaret = getCaretPointInElement(cell, moveEvent.clientX, moveEvent.clientY);
            if (endCaret) {
              const sel = window.getSelection();
              if (sel && typeof sel.setBaseAndExtent === "function") {
                sel.setBaseAndExtent(startCaret.node, startCaret.offset, endCaret.node, endCaret.offset);
                saveCurrentSelection();
                updateSelectionToolbar();
              }
            }
          }
        };

        const handlePointerUp = () => {
          window.removeEventListener("pointermove", handlePointerMove);
          window.removeEventListener("pointerup", handlePointerUp);
          window.removeEventListener("pointercancel", handlePointerUp);
          renderControls();
          const currentWrapper = stage?.querySelector(`[data-object-id="${object.id}"]`);
          if (currentWrapper) showTextToolbar(object, currentWrapper);
          if (!isMultiCellDragging && cell.isContentEditable) {
            saveCurrentSelection();
            updateSelectionToolbar();
          }
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerUp);
      });

      cell.addEventListener("click", (event) => {
        if (isAnimMode || document.fullscreenElement || isPresentMode) return;
        event.stopPropagation();
      });

      cell.addEventListener("dblclick", (event) => {
        event.preventDefault();
        event.stopPropagation();
        state.selectedIds = new Set([object.id]);
        state.selectedCell = { objectId: object.id, rowIndex, columnIndex };
        state.selectedCells = {
          objectId: object.id,
          keys: new Set(getKeysForCellOrMerge(object, rowIndex, columnIndex)),
          anchor: { rowIndex, columnIndex }
        };
        syncTableDOMCellSelection(object.id);
        beginCellEdit(event, object, rowIndex, columnIndex, cell);
        selectAllText(cell);
        saveCurrentSelection();
        updateSelectionToolbar();
      });
      tr.append(cell);
    });
    table.append(tr);
  });
  return table;
}

function createChartElement(object) {
  object.data = getChartData(object);
  const chart = document.createElement("div");
  chart.className = `chart-object chart-object-${object.chartType}`;
  const graphic = document.createElement("div");
  graphic.className = "chart-graphic";
  renderChartGraphic(graphic, object);

  const editor = document.createElement("div");
  editor.className = "chart-data-editor";

  const header = document.createElement("div");
  header.className = "chart-editor-header";
  header.innerHTML = '<span class="chart-editor-badge"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg> 수치 데이터 편집</span>';

  const fields = document.createElement("div");
  fields.className = "chart-editor-fields";

  object.data.forEach((item, index) => {
    const label = document.createElement("label");
    label.className = "chart-data-field";
    const name = document.createElement("span");
    name.className = "chart-field-label";
    name.textContent = item.label;
    name.title = item.label;

    const input = document.createElement("input");
    input.className = "chart-field-input";
    input.type = "number";
    input.min = "0";
    input.max = "1000000";
    input.step = "1";
    input.value = String(item.value);
    input.setAttribute("aria-label", `${item.label} 값`);

    let snapshotted = false;
    input.addEventListener("pointerdown", (event) => event.stopPropagation());
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("input", () => {
      if (!snapshotted) {
        snapshot();
        snapshotted = true;
      }
      object.data[index].value = Math.max(0, Math.min(1000000, Number(input.value) || 0));
      renderChartGraphic(graphic, object);
    });
    input.addEventListener("blur", () => {
      input.value = String(object.data[index].value);
      snapshotted = false;
    });
    label.append(name, input);
    fields.append(label);
  });
  editor.append(header, fields);
  chart.append(graphic, editor);
  return chart;
}

function renderChartGraphic(container, object) {
  container.innerHTML = "";
  const data = getChartData(object);
  if (["line", "area"].includes(object.chartType)) renderLineChart(container, data, object.chartType === "area");
  else if (object.chartType === "pie") renderPieChart(container, data, false);
  else if (object.chartType === "donut") renderPieChart(container, data, true);
  else if (object.chartType === "bar") renderHorizontalBarChart(container, data);
  else renderColumnChart(container, data);
}

function renderColumnChart(container, data) {
  const max = Math.max(...data.map((item) => item.value), 1);
  const plot = document.createElement("div");
  plot.className = "column-chart-plot";
  data.forEach((item) => {
    const column = document.createElement("div");
    column.className = "column-chart-item";
    const value = document.createElement("strong");
    value.textContent = item.value.toLocaleString();
    const track = document.createElement("div");
    track.className = "column-chart-track";
    const bar = document.createElement("span");
    bar.style.height = `${item.value / max * 100}%`;
    track.append(bar);
    const label = document.createElement("small");
    label.textContent = item.label;
    column.append(value, track, label);
    plot.append(column);
  });
  container.append(plot);
}

function renderHorizontalBarChart(container, data) {
  const max = Math.max(...data.map((item) => item.value), 1);
  const plot = document.createElement("div");
  plot.className = "bar-chart-plot";
  data.forEach((item) => {
    const row = document.createElement("div");
    row.className = "bar-chart-row";
    const label = document.createElement("span");
    label.textContent = item.label;
    const track = document.createElement("div");
    track.className = "bar-chart-track";
    const bar = document.createElement("i");
    bar.style.width = `${item.value / max * 100}%`;
    const value = document.createElement("strong");
    value.textContent = item.value.toLocaleString();
    track.append(bar, value);
    row.append(label, track);
    plot.append(row);
  });
  container.append(plot);
}

function createSvgElement(name, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function renderLineChart(container, data, filled) {
  const svg = createSvgElement("svg", { viewBox: "0 0 100 64", preserveAspectRatio: "none", "aria-hidden": "true" });
  svg.classList.add("line-chart-svg");
  const max = Math.max(...data.map((item) => item.value), 1);
  [12, 25, 38, 51].forEach((y) => svg.append(createSvgElement("line", { x1: 7, y1: y, x2: 95, y2: y, class: "chart-grid-line" })));
  const points = data.map((item, index) => ({
    x: data.length === 1 ? 50 : 8 + index * 86 / (data.length - 1),
    y: 51 - item.value / max * 39,
    item
  }));
  if (filled) {
    const polygon = createSvgElement("polygon", { points: `8,51 ${points.map((point) => `${point.x},${point.y}`).join(" ")} 94,51`, class: "chart-area-fill" });
    svg.append(polygon);
  }
  svg.append(createSvgElement("polyline", { points: points.map((point) => `${point.x},${point.y}`).join(" "), class: "chart-series-line" }));
  points.forEach((point) => {
    svg.append(createSvgElement("circle", { cx: point.x, cy: point.y, r: 1.8, class: "chart-point" }));
    const value = createSvgElement("text", { x: point.x, y: Math.max(7, point.y - 3), class: "chart-svg-value", "text-anchor": "middle" });
    value.textContent = point.item.value.toLocaleString();
    const label = createSvgElement("text", { x: point.x, y: 60, class: "chart-svg-label", "text-anchor": "middle" });
    label.textContent = point.item.label;
    svg.append(value, label);
  });
  container.append(svg);
}

function renderPieChart(container, data, isDonut = false) {
  const [c1, c2, c3] = getCurrentPalette().map((c) => normalizeHexColor(c, "#2563eb"));
  const colors = [
    c1,
    c2,
    c3,
    adjustHexLightness(c1, 62),
    adjustHexLightness(c2, 62),
    adjustHexLightness(c3, 42)
  ];
  const total = Math.max(data.reduce((sum, item) => sum + item.value, 0), 1);
  let cursor = 0;
  const slices = data.map((item, index) => {
    const start = cursor;
    cursor += item.value / total * 360;
    return `${colors[index % colors.length]} ${start}deg ${cursor}deg`;
  });
  const layout = document.createElement("div");
  layout.className = "pie-chart-layout";
  const pie = document.createElement("div");
  pie.className = `pie-chart-disc ${isDonut ? "is-donut" : "is-solid-pie"}`;
  pie.style.background = `conic-gradient(${slices.join(",")})`;
  if (isDonut) {
    const center = document.createElement("strong");
    center.textContent = total.toLocaleString();
    pie.append(center);
  }
  const legend = document.createElement("div");
  legend.className = "pie-chart-legend";
  data.forEach((item, index) => {
    const row = document.createElement("div");
    const swatch = document.createElement("i");
    swatch.style.background = colors[index % colors.length];
    const label = document.createElement("span");
    label.textContent = item.label;
    const value = document.createElement("strong");
    value.textContent = `${Math.round(item.value / total * 100)}%`;
    row.append(swatch, label, value);
    legend.append(row);
  });
  layout.append(pie, legend);
  container.append(layout);
}

function getCaretPointInElement(el, clientX, clientY) {
  if (!el) return null;
  try {
    const contentRange = document.createRange();
    contentRange.selectNodeContents(el);
    const contentRect = contentRange.getBoundingClientRect();

    if (contentRect && contentRect.width > 0 && contentRect.height > 0 && typeof clientX === "number" && typeof clientY === "number") {
      const rects = contentRange.getClientRects();
      if (rects.length <= 1) {
        if (clientX <= contentRect.left + 2) {
          contentRange.collapse(true);
          return { node: contentRange.startContainer, offset: contentRange.startOffset };
        }
        if (clientX >= contentRect.right - 2) {
          contentRange.collapse(false);
          return { node: contentRange.startContainer, offset: contentRange.startOffset };
        }
      } else {
        if (clientY < contentRect.top || (clientY <= rects[0].bottom && clientX <= rects[0].left + 2)) {
          contentRange.collapse(true);
          return { node: contentRange.startContainer, offset: contentRange.startOffset };
        }
        const lastRect = rects[rects.length - 1];
        if (clientY > contentRect.bottom || (clientY >= lastRect.top && clientX >= lastRect.right - 2)) {
          contentRange.collapse(false);
          return { node: contentRange.startContainer, offset: contentRange.startOffset };
        }
      }
    }

    const lookupX = (contentRect && contentRect.width > 2 && typeof clientX === "number")
      ? Math.max(contentRect.left + 1, Math.min(contentRect.right - 1, clientX))
      : clientX;
    const lookupY = (contentRect && contentRect.height > 2 && typeof clientY === "number")
      ? Math.max(contentRect.top + 1, Math.min(contentRect.bottom - 1, clientY))
      : clientY;

    if (typeof lookupX === "number" && typeof lookupY === "number") {
      let range = null;
      if (document.caretRangeFromPoint) {
        range = document.caretRangeFromPoint(lookupX, lookupY);
      } else if (document.caretPositionFromPoint) {
        const pos = document.caretPositionFromPoint(lookupX, lookupY);
        if (pos && pos.offsetNode) {
          range = document.createRange();
          range.setStart(pos.offsetNode, pos.offset);
          range.collapse(true);
        }
      }
      if (range && (el === range.startContainer || el.contains(range.startContainer))) {
        return { node: range.startContainer, offset: range.startOffset };
      }
    }

    const rect = el.getBoundingClientRect();
    const isLeftHalf = typeof clientX === "number" && clientX < rect.left + rect.width / 2;
    contentRange.collapse(isLeftHalf);
    return { node: contentRange.startContainer, offset: contentRange.startOffset };
  } catch (e) {
    return null;
  }
}

function setCaretAtEventOrEnd(event, targetElement) {
  if (!targetElement) return;
  try {
    targetElement.focus();
    const clientX = event?.clientX ?? (event?.touches && event.touches[0]?.clientX);
    const clientY = event?.clientY ?? (event?.touches && event.touches[0]?.clientY);
    const pt = getCaretPointInElement(targetElement, clientX, clientY);
    if (pt) {
      const range = document.createRange();
      range.setStart(pt.node, pt.offset);
      range.collapse(true);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  } catch (e) {}
}

const DEFAULT_PLACEHOLDER_TEXTS = new Set([
  "핵심 메시지",
  "핵심 메세지",
  "개조식 본문",
  "MAKE IT\nCLEAR",
  "CENTRAL IDEA",
  "PRESENTATION\nTITLE",
  "더블클릭하여 제목을 입력하세요",
  "더블클릭하여 부제목을 입력하세요",
  "더블클릭하여 발표자 정보를 입력하세요",
  "더블클릭하여 내용을 입력하세요",
  "첫 번째 핵심 내용",
  "두 번째 핵심 내용",
  "세 번째 핵심 내용",
  "새 핵심 내용",
  "새 핵심 내용 4",
  "새 핵심 내용 5",
  "새 핵심 내용 6",
  "기하학과 기능으로 정리하는 메시지",
  "핵심 문제를 한 문장으로 정의합니다.",
  "전달 순서를 간결하게 구성합니다.",
  "청중이 기억할 행동을 남깁니다.",
  "풀스크린 비주얼 이미지\n전체 화면 배경 이미지 레이아웃의 메시지를 입력하세요",
  "상단 핵심 요약 배너 문구를 입력하세요",
  "하단 결론 요약 배너 문구를 입력하세요",
  "상단 핵심 결론 및 요약 메시지",
  "하단 핵심 결론 및 요약 메시지",
  "요약\n+120%\n핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
  "요약\n+120%\n상단 핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
  "요약\n+120%\n하단 핵심 결론 및 요약 메시지\n전체 내용을 압축한 상세 설명을 입력하세요",
  "비교 결과 또는 결론을 입력하세요",
  "CONTEXT",
  "METHOD",
  "BACKGROUND",
  "CHALLENGE",
  "PROCESS",
  "RESULT",
  "DETAIL 1",
  "DETAIL 2",
  "새 텍스트 개체",
  "새 텍스트개체",
  "새 텍스트 상자",
  "새 텍스트상자",
  "새 텍스트",
  "새텍스트",
  "텍스트 개체",
  "텍스트개체",
  "텍스트 상자",
  "텍스트상자",
  "새 개체",
  "새개체",
  "새 내용",
  "텍스트",
  "내용"
]);

function isDefaultPlaceholderSingleLine(line, role) {
  if (!line || typeof line !== "string") return true;
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (DEFAULT_PLACEHOLDER_TEXTS.has(trimmed)) return true;
  if (trimmed.includes("입력하세요") || trimmed.includes("입력하십시오")) return true;
  if (/^(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*번째\s*핵심\s*내용$/.test(trimmed)) return true;
  if (/^새\s*핵심\s*내용(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (/^새\s*핵심내용(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (/^새\s*항목(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (/^추가\s*항목(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (/^하위\s*항목(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (/^(?:STEP\s*[\d\w가-힣]+|단계\s*[\d\w가-힣]+|구간\s*[\d\w가-힣]+)(?:\s*(?:단계\s*\d+|설명|내용))?$/i.test(trimmed)) return true;
  if (/^포인트\s*[\d\w가-힣]+(?:\s*(?:설명|내용))?$/i.test(trimmed)) return true;
  if (/^항목\s*[\d\w가-힣]+(?:\s*(?:설명|내용))?$/i.test(trimmed)) return true;
  if (/^주요\s*특징\s*[\d\w가-힣]+(?:\s*(?:설명|내용))?$/i.test(trimmed)) return true;
  if (/^카드\s*[\d\w가-힣]+(?:\s*(?:설명|내용))?$/i.test(trimmed)) return true;
  if (/^노드\s*[\d\w가-힣]+$/i.test(trimmed)) return true;
  if (/^열\s*[\d\w가-힣]+$/i.test(trimmed)) return true;
  if (/^(?:새\s*)?(?:텍스트|개체|내용)(?:\s*(?:개체|상자|내용))?(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  if (trimmed === "설명" || trimmed === "상세 설명" || trimmed === "세부 설명") return true;
  if (role === "vs-node" && (trimmed === "A" || trimmed === "B")) return true;
  return false;
}

function isDefaultPlaceholderText(text, role) {
  if (!text || typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (DEFAULT_PLACEHOLDER_TEXTS.has(trimmed)) return true;
  if (isDefaultPlaceholderSingleLine(trimmed, role)) return true;
  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1 && lines.every((line) => isDefaultPlaceholderSingleLine(line, role))) {
    return true;
  }
  return false;
}

function isObjectDefaultPlaceholder(object) {
  if (!object) return false;
  if (object.html || object.isUserEdited || (object.isCustomTextColor && object.textColor)) return false;
  if (["page-title", "cover-title", "cover-subtitle"].includes(object.role)) {
    return false;
  }
  if (object.shapeType || (object.role === "shape-box" && !object.text)) {
    return false;
  }
  if (typeof object.text !== "string") return false;
  const trimmed = object.text.trim();
  if (!trimmed) return true;
  if (/^(?:새\s*)?(?:텍스트|개체|내용)(?:\s*(?:개체|상자|내용))?(?:\s*[\d\w가-힣]+)?$/i.test(trimmed)) return true;
  return isDefaultPlaceholderText(object.text, object.role);
}

function expandTextObjectOnLineBreak(object, wrapper, text) {
  if (!object || !wrapper || !text) return;
  const stageEl = $("#presentationStage") || (typeof stage !== "undefined" ? stage : null);
  const stageH = stageEl?.clientHeight || 675;
  if (!stageH || stageH <= 0) return;

  // 폰트 크기 기반 한 줄 예상 높이 계산
  const computedStyle = window.getComputedStyle(text);
  const fontSizePx = parseFloat(computedStyle.fontSize) || (object.fontSize || 28);
  const rawLineHeight = parseFloat(computedStyle.lineHeight);
  const oneLinePx = (!isNaN(rawLineHeight) && rawLineHeight > 0) ? rawLineHeight : (fontSizePx * 1.25);
  const oneLinePercent = (oneLinePx / stageH) * 100;

  // 스크롤 높이 및 클라이언트 높이
  const scrollH = text.scrollHeight;
  const clientH = text.clientHeight;
  const isOverflowing = scrollH > clientH;

  let caretAtBottom = false;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    try {
      const range = sel.getRangeAt(0);
      if (text.contains(range.commonAncestorContainer)) {
        const caretRect = range.getBoundingClientRect();
        const textRect = text.getBoundingClientRect();
        if (caretRect.bottom > 0 && textRect.bottom > 0) {
          // 커서가 텍스트 박스 하단 경계(1줄 이내)에 닿았는지 확인
          caretAtBottom = caretRect.bottom >= (textRect.bottom - (oneLinePx * 0.4));
        }
      }
    } catch (e) {}
  }

  // Shift+Enter 줄바꿈으로 인해 텍스트 박스가 넘치거나 커서가 하단에 닿은 경우에만 높이 확장
  if (isOverflowing || caretAtBottom) {
    const extraPercent = isOverflowing
      ? Math.max(oneLinePercent, ((scrollH - clientH + 4) / stageH) * 100)
      : oneLinePercent;
    const maxH = Math.max(object.h || 0, 100 - (object.y || 0));
    const targetH = Math.min(maxH, Math.round(((object.h || 0) + extraPercent) * 10) / 10);
    if (targetH > (object.h || 0)) {
      object.h = targetH;
      wrapper.style.height = `${targetH}%`;
      object.isUserEdited = true;
    }
  }
}

function beginTextEdit(event, object, wrapper, text, shouldSelectAll = false) {
  if (document.fullscreenElement) return;

  // 이미 편집 모드인 상태에서 재진입 시 브라우저 기본 텍스트 선택 동작 보존
  const alreadyEditing = text.isContentEditable && wrapper.classList.contains("is-editing");

  if (event) {
    event.stopPropagation();
  }
  const isDbl = Boolean(shouldSelectAll || event?.type === "dblclick" || event?.detail === 2);

  if (alreadyEditing) {
    if (isDbl) {
      selectAllText(text);
    }
    // isDbl이 아닌 경우: preventDefault를 안 했으므로 브라우저가 자연스럽게 캐럿/드래그 선택 처리
    return;
  }

  commitActiveTextEditing();
  snapshot();
  state.activeTextObjectId = object.id;
  state.selectedIds.clear();
  state.selectedIds.add(object.id);
  renderControls();
  showTextToolbar(object, text);
  wrapper.classList.add("is-editing");

  activeEditingTextElement = text;

  // 사용자가 직접 입력한 텍스트가 아닌 기본 플레이스홀더 텍스트인 경우 편집 모드 진입 시 자동 비움
  const isPlaceholder = isObjectDefaultPlaceholder(object);
  const placeholderOriginal = object.text || "";

  if (isPlaceholder) {
    text.textContent = "";
    text.innerHTML = "";
    text.classList.remove("is-default-placeholder");
    wrapper.classList.remove("is-placeholder-object", "is-empty-placeholder");
    if (object.textColor) {
      text.style.setProperty("color", object.textColor, "important");
    } else {
      text.style.removeProperty("color");
    }
  } else if (!object.html && (STRUCTURED_LAYOUT_ROLES.has(object.role) || ["timeline-node", "side-accent-card", "card"].includes(object.role))) {
    text.textContent = object.text || "";
    if (object.textColor) {
      text.style.setProperty("color", object.textColor, "important");
    } else {
      text.style.removeProperty("color");
    }
  }
  text.setAttribute("lang", "ko");
  text.contentEditable = "true";
  try {
    document.execCommand("styleWithCSS", false, false);
  } catch (e) {}

  if (isPlaceholder) {
    text.focus({ preventScroll: true });
    try {
      const range = document.createRange();
      range.selectNodeContents(text);
      range.collapse(true);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch (e) {}
  } else if (isDbl) {
    text.focus({ preventScroll: true });
    selectAllText(text);
    if (event?.type === "pointerdown") {
      requestAnimationFrame(() => {
        if (activeEditingTextElement === text) {
          selectAllText(text);
        }
      });
    }
  } else {
    setCaretAtEventOrEnd(event, text);
  }

  // 실시간 입력 반영: 타이핑 즉시 object.text와 object.html을 동기화하여 이전 텍스트로 되돌아감 원천 차단
  const handleInput = () => {
    const rawText = text.innerText.replace(/\r\n/g, "\n").replace(/\n+$/, "");
    const trimmed = text.innerText.trim();
    if (trimmed) {
      object.text = rawText;
      object.isUserEdited = true;
      text.classList.remove("is-default-placeholder");
      wrapper.classList.remove("is-placeholder-object", "is-empty-placeholder");
      const rawHtml = text.innerHTML.trim();
      if (/<[a-z][\s\S]*>/i.test(rawHtml)) {
        object.html = rawHtml;
      } else {
        delete object.html;
      }
    } else {
      object.text = "";
      delete object.html;
    }
  };
  text.addEventListener("input", handleInput);

  // 편집 중 텍스트 더블 클릭 시 전체 선택
  const handleDblClick = (e) => {
    e.stopPropagation();
    selectAllText(text);
  };
  text.addEventListener("dblclick", handleDblClick);

  const handlePaste = () => {
    setTimeout(() => {
      syncCanvasTextInlineScale(text);
      handleInput();
      if (activeEditingTextElement === text) {
        updateSelectionToolbar();
      }
    }, 0);
  };
  text.addEventListener("paste", handlePaste);

  const finish = (blurEvent) => {
    // 서식 툴바 클릭 시 포커스 풀림 방지
    if (blurEvent?.relatedTarget && (
      $("#textSelectionToolbar")?.contains(blurEvent.relatedTarget) ||
      $("#textToolbar")?.contains(blurEvent.relatedTarget)
    )) {
      return;
    }
    text.removeEventListener("paste", handlePaste);
    text.removeEventListener("input", handleInput);
    text.removeEventListener("dblclick", handleDblClick);
    hideTextSelectionToolbar();
    activeEditingTextElement = null;
    text.removeEventListener("blur", finish);

    const rawText = text.innerText.replace(/\r\n/g, "\n").replace(/\n+$/, "");
    const trimmed = text.innerText.trim();
    if (trimmed) {
      object.text = rawText;
      object.isUserEdited = true;
      syncCanvasTextInlineScale(text);
      const rawHtml = text.innerHTML.trim();
      if (/<[a-z][\s\S]*>/i.test(rawHtml)) {
        object.html = rawHtml;
      } else {
        delete object.html;
      }
    } else {
      // 텍스트를 입력하지 않고 블러된 경우 기본 안내 텍스트 보존
      if (isPlaceholder) {
        object.text = placeholderOriginal || (["free-text", "shape-box"].includes(object.role) ? "" : "텍스트");
      } else {
        object.text = (["free-text", "shape-box"].includes(object.role) ? "" : "텍스트");
      }
      object.isUserEdited = false;
      delete object.html;
    }

    text.contentEditable = "false";
    wrapper.classList.remove("is-editing");
    renderStage();
  };

  text.addEventListener("blur", finish);
  text.addEventListener("keydown", (keyEvent) => {
    if (keyEvent.isComposing || keyEvent.keyCode === 229) return;
    if (keyEvent.key === "Escape") {
      keyEvent.preventDefault();
      text.blur();
      return;
    }
    if (keyEvent.key === "Enter" && (keyEvent.altKey || keyEvent.shiftKey)) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      insertEditableLineBreak(text);
      expandTextObjectOnLineBreak(object, wrapper, text);
      requestAnimationFrame(() => {
        expandTextObjectOnLineBreak(object, wrapper, text);
      });
      handleInput();
      return;
    }
    if (keyEvent.key === "Enter" && !keyEvent.shiftKey && !keyEvent.altKey) {
      keyEvent.preventDefault();
      text.blur();
    }
  });
}

function insertEditableLineBreak(editable) {
  if (document.execCommand?.("insertLineBreak", false)) return;
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!editable.contains(range.commonAncestorContainer)) return;
  range.deleteContents();
  const lineBreak = document.createElement("br");
  range.insertNode(lineBreak);
  if (!lineBreak.nextSibling) {
    const trailingBr = document.createElement("br");
    trailingBr.className = "trailing-br";
    editable.append(trailingBr);
  }
  range.setStartAfter(lineBreak);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

let savedSelectionRange = null;

function saveCurrentSelection() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    savedSelectionRange = sel.getRangeAt(0).cloneRange();
  }
}

function restoreCurrentSelection() {
  if (!savedSelectionRange) return;
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(savedSelectionRange);
  }
}

function hideTextSelectionToolbar() {
  const tb = $("#textSelectionToolbar");
  if (tb) {
    tb.hidden = true;
    closeSelectionPopovers();
  }
}

function closeSelectionPopovers() {
  const colorMenu = $("#selColorMenu");
  const hlMenu = $("#selHlMenu");
  if (colorMenu) colorMenu.hidden = true;
  if (hlMenu) hlMenu.hidden = true;
}

function updateSelectionToolbar() {
  const tb = $("#textSelectionToolbar");
  if (!tb) return;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    hideTextSelectionToolbar();
    return;
  }
  const textEl = document.activeElement;
  if (
    !textEl ||
    !textEl.isContentEditable ||
    (!textEl.classList.contains("canvas-text") && !textEl.closest(".table-object") && !textEl.closest(".html-content-wrapper"))
  ) {
    hideTextSelectionToolbar();
    return;
  }

  const range = sel.getRangeAt(0);
  const rangeRect = range.getBoundingClientRect();
  if (!rangeRect || rangeRect.width === 0 || rangeRect.height === 0) {
    hideTextSelectionToolbar();
    return;
  }

  const wrapper = $(".stage-canvas-wrapper");
  if (!wrapper) return;
  const wrapperRect = wrapper.getBoundingClientRect();

  tb.hidden = false;
  const tbWidth = tb.offsetWidth || 280;
  const tbHeight = tb.offsetHeight || 38;

  let left = (rangeRect.left + rangeRect.width / 2) - wrapperRect.left - (tbWidth / 2);
  let top = rangeRect.top - wrapperRect.top - tbHeight - 8;

  left = Math.max(8, Math.min(wrapperRect.width - tbWidth - 8, left));
  if (top < 4) {
    top = rangeRect.bottom - wrapperRect.top + 8;
  }

  tb.style.left = `${left}px`;
  tb.style.top = `${top}px`;
}

function syncActiveInlineEdit() {
  if (!activeEditingTextElement) return;
  const wrapper = activeEditingTextElement.closest(".canvas-object");
  const obj = currentPage()?.objects?.find((o) => o.id === wrapper?.dataset?.objectId);
  if (!obj) return;
  if (obj.isSignature || obj.signatureId) {
    const hw = wrapper?.querySelector(".html-content-wrapper");
    if (hw) obj.htmlContent = hw.innerHTML;
  } else if (obj.type === "table" && activeEditingTextElement.closest(".table-object")) {
    const cell = activeEditingTextElement.closest("th[data-cell-key], td[data-cell-key]") || activeEditingTextElement;
    const cellKey = cell.dataset?.cellKey;
    const r = Number(cell.dataset?.rowIndex);
    const c = Number(cell.dataset?.columnIndex);
    if (cellKey && !Number.isNaN(r) && !Number.isNaN(c) && obj.cells?.[r]) {
      const nextVal = cell.innerText.replace(/\r\n/g, "\n").trim();
      obj.cells[r][c] = nextVal;
      obj.userEditedCells = obj.userEditedCells || {};
      obj.userEditedCells[cellKey] = true;
      const rawHtml = cell.innerHTML.trim();
      obj.cellHtml = obj.cellHtml || {};
      if (nextVal && /<[a-z][\s\S]*>/i.test(rawHtml)) {
        obj.cellHtml[cellKey] = rawHtml;
      } else {
        delete obj.cellHtml[cellKey];
      }
      cell.classList.remove("is-default-placeholder");
    }
  } else if (activeEditingTextElement.classList.contains("canvas-text")) {
    const rawText = activeEditingTextElement.innerText.replace(/\r\n/g, "\n").replace(/\n+$/, "");
    const trimmed = activeEditingTextElement.innerText.trim();
    if (trimmed) {
      obj.text = rawText;
      obj.isUserEdited = true;
      activeEditingTextElement.classList.remove("is-default-placeholder");
      wrapper?.classList.remove("is-placeholder-object", "is-empty-placeholder");
      const rawHtml = activeEditingTextElement.innerHTML.trim();
      if (/<[a-z][\s\S]*>/i.test(rawHtml)) {
        obj.html = rawHtml;
      } else {
        delete obj.html;
      }
    }
  }
}

function applyInlineFormat(command, value = null) {
  restoreCurrentSelection();
  document.execCommand(command, false, value);
  if (activeEditingTextElement) {
    syncCanvasTextInlineScale(activeEditingTextElement);
    syncActiveInlineEdit();
  }
  saveCurrentSelection();
  if (activeEditingTextElement) {
    activeEditingTextElement.focus();
  }
  updateSelectionToolbar();
}

function applyInlineHighlight(color) {
  restoreCurrentSelection();
  if (!color || color === "transparent") {
    document.execCommand("removeFormat", false, null);
  } else {
    try {
      document.execCommand("styleWithCSS", false, true);
    } catch (e) {}
    if (!document.execCommand("hiliteColor", false, color)) {
      document.execCommand("backColor", false, color);
    }
    try {
      document.execCommand("styleWithCSS", false, false);
    } catch (e) {}
  }
  const hlBar = $("#selHlBar");
  if (hlBar) hlBar.style.background = (color === "transparent" ? "#fef08a" : color);
  if (activeEditingTextElement) {
    syncCanvasTextInlineScale(activeEditingTextElement);
    syncActiveInlineEdit();
  }
  saveCurrentSelection();
  closeSelectionPopovers();
  if (activeEditingTextElement) {
    activeEditingTextElement.focus();
  }
  updateSelectionToolbar();
}

function applyInlineColor(color) {
  restoreCurrentSelection();
  try {
    document.execCommand("styleWithCSS", false, true);
  } catch (e) {}
  document.execCommand("foreColor", false, color);
  try {
    document.execCommand("styleWithCSS", false, false);
  } catch (e) {}
  const colorBar = $("#selColorBar");
  if (colorBar) colorBar.style.background = color;
  if (activeEditingTextElement) {
    syncCanvasTextInlineScale(activeEditingTextElement);
    syncActiveInlineEdit();
  }
  saveCurrentSelection();
  closeSelectionPopovers();
  if (activeEditingTextElement) {
    activeEditingTextElement.focus();
  }
  updateSelectionToolbar();
}

function applyInlineFontSize(delta) {
  restoreCurrentSelection();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);

  let parentEl = range.commonAncestorContainer;
  if (parentEl.nodeType === Node.TEXT_NODE) parentEl = parentEl.parentElement;
  const stageScale = parseFloat(document.getElementById("presentationStage")?.style.getPropertyValue("--stage-scale")) || 1.0;
  const baseEl = parentEl.closest("[data-base-font-size]");
  const currentBase = baseEl
    ? parseFloat(baseEl.dataset.baseFontSize)
    : (parseFloat(window.getComputedStyle(parentEl).fontSize) || 28) / (stageScale || 1.0);
  const newBaseSize = Math.max(9, Math.min(140, Math.round(currentBase + delta)));

  document.execCommand("fontSize", false, "7");
  const container = parentEl.closest(".canvas-text") || parentEl.closest(".sig-comp") || parentEl.closest("th, td") || parentEl;
  const fontTags = container.querySelectorAll('font[size="7"]');
  fontTags.forEach((fontTag) => {
    const span = document.createElement("span");
    span.dataset.baseFontSize = String(newBaseSize);
    span.style.setProperty("--inline-font-size", `${newBaseSize}px`);
    span.style.setProperty("font-size", `calc(${newBaseSize}px * var(--stage-scale, 1))`, "important");
    span.innerHTML = fontTag.innerHTML;
    fontTag.parentNode.replaceChild(span, fontTag);
  });
  syncCanvasTextInlineScale(container, stageScale);
  syncActiveInlineEdit();

  saveCurrentSelection();
  if (activeEditingTextElement) {
    activeEditingTextElement.focus();
  }
  updateSelectionToolbar();
}

function initTextSelectionToolbar() {
  const tb = $("#textSelectionToolbar");
  if (!tb) return;

  tb.addEventListener("mousedown", (e) => {
    if (e.target.tagName !== "INPUT") {
      e.preventDefault();
    }
    saveCurrentSelection();
  });

  $("#selBoldBtn")?.addEventListener("click", () => applyInlineFormat("bold"));
  $("#selItalicBtn")?.addEventListener("click", () => applyInlineFormat("italic"));
  $("#selUnderlineBtn")?.addEventListener("click", () => applyInlineFormat("underline"));
  $("#selClearFormatBtn")?.addEventListener("click", () => applyInlineFormat("removeFormat"));

  $("#selSizeUpBtn")?.addEventListener("click", () => applyInlineFontSize(3));
  $("#selSizeDownBtn")?.addEventListener("click", () => applyInlineFontSize(-3));

  $("#selColorTriggerBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = $("#selColorMenu");
    if (!menu) return;
    const isHidden = menu.hidden;
    closeSelectionPopovers();
    menu.hidden = !isHidden;
  });

  document.querySelectorAll("#selColorSwatches .sel-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color || "#151515";
      applyInlineColor(color);
    });
  });

  $("#selColorCustomPicker")?.addEventListener("input", (e) => {
    applyInlineColor(e.target.value);
  });

  $("#selHlTriggerBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = $("#selHlMenu");
    if (!menu) return;
    const isHidden = menu.hidden;
    closeSelectionPopovers();
    menu.hidden = !isHidden;
  });

  document.querySelectorAll("#selHlSwatches .sel-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hl = btn.dataset.hl || "#fef08a";
      applyInlineHighlight(hl);
    });
  });

  const bindToolbarBtn = (id, action) => {
    const btn = $(id);
    if (!btn) return;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      saveCurrentSelection();
    });
    btn.addEventListener("click", action);
  };

  bindToolbarBtn("#toolbarBoldBtn", () => applyInlineFormat("bold"));
  bindToolbarBtn("#toolbarItalicBtn", () => applyInlineFormat("italic"));
  bindToolbarBtn("#toolbarUnderlineBtn", () => applyInlineFormat("underline"));
  bindToolbarBtn("#toolbarHighlightBtn", () => applyInlineHighlight("#fef08a"));

  document.addEventListener("selectionchange", () => {
    const activeEl = document.activeElement;
    if (
      activeEl?.isContentEditable &&
      (activeEl.classList.contains("canvas-text") || activeEl.closest(".table-object") || activeEl.closest(".html-content-wrapper"))
    ) {
      saveCurrentSelection();
      updateSelectionToolbar();
    } else if (!$("#textSelectionToolbar")?.contains(activeEl)) {
      hideTextSelectionToolbar();
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".sel-popover-anchor")) {
      closeSelectionPopovers();
    }
  });
}
initTextSelectionToolbar();

function showTextToolbar(object, textElement, selectedObjectsParam = null) {
  if (!object) return;
  const toolbar = $("#textToolbar");
  if (!toolbar) return;
  toolbar.hidden = false;
  state.activeTextObjectId = object.id;

  const page = currentPage();
  const selectedObjects = selectedObjectsParam || page.objects.filter((obj) => state.selectedIds.has(obj.id));

  const isTimer = object.type === "timer";
  const isTable = object.type === "table";
  if ($("#borderToolbarGroup")) $("#borderToolbarGroup").hidden = isTimer;
  if ($("#alignToolbarGroup")) $("#alignToolbarGroup").hidden = isTimer;
  if ($("#textSizeGroup")) $("#textSizeGroup").hidden = isTimer;
  if ($("#rotateToolbarGroup")) $("#rotateToolbarGroup").hidden = isTable || isTimer;
  if ($("#tableMergeToolbarGroup")) {
    $("#tableMergeToolbarGroup").hidden = !isTable;
    $("#tableMergeToolbarGroup").style.display = isTable ? "flex" : "none";
    if (isTable) {
      const canM = canMergeSelectedTableCells(object);
      const canU = canUnmergeSelectedTableCells(object);
      if ($("#toolbarMergeCellsBtn")) $("#toolbarMergeCellsBtn").disabled = !canM;
      if ($("#toolbarUnmergeCellsBtn")) $("#toolbarUnmergeCellsBtn").disabled = !canU;
    }
  }

  const rot = (object.rotation !== undefined && object.rotation !== null) ? Number(object.rotation) : 0;
  const rotInput = $("#objectRotationInput");
  if (rotInput) rotInput.value = rot;
  const arrowPresets = $("#arrowDirectionPresets");
  if (arrowPresets) {
    arrowPresets.style.display = (object.shapeType === "arrow") ? "flex" : "none";
  }

  try {
    const themeDefaults = getThemeDefaultTimerColors();

    if (object.type === "table" && state.selectedCell && state.selectedCell.objectId === object.id) {
      const { rowIndex, columnIndex } = state.selectedCell;
      const cellKey = `${rowIndex},${columnIndex}`;
      const cellStyle = object.cellStyles?.[cellKey];
      const isHeader = rowIndex === 0;
      const domCellEl = stage?.querySelector(`[data-object-id="${object.id}"] table [data-cell-key="${cellKey}"]`);
      if ($("#textColorInput") && document.activeElement !== $("#textColorInput")) {
        let textColor = cellStyle?.textColor || "";
        if (!textColor && domCellEl) textColor = getComputedStyle(domCellEl).color;
        $("#textColorInput").value = normalizeColor(textColor || (isHeader ? "#ffffff" : "#0f172a"));
      }
      if ($("#bgColorInput") && document.activeElement !== $("#bgColorInput")) {
        let bgColor = (cellStyle?.bgColor && cellStyle.bgColor !== "transparent" && cellStyle.bgColor !== "none")
          ? cellStyle.bgColor
          : "";
        if (!bgColor && domCellEl) {
          const compBg = getComputedStyle(domCellEl).backgroundColor;
          if (compBg && compBg !== "rgba(0, 0, 0, 0)" && compBg !== "transparent") bgColor = compBg;
        }
        $("#bgColorInput").value = normalizeColor(bgColor || (isHeader ? "#2563eb" : "#ffffff"));
      }
      if ($("#noBgColorButton")) {
        const isNoBg = cellStyle?.bgColor === "transparent" || cellStyle?.bgColor === "none";
        $("#noBgColorButton").classList.toggle("is-active", isNoBg);
      }
    } else {
      if ($("#textColorInput") && document.activeElement !== $("#textColorInput")) {
        let textColor = object.textColor;
        if (!textColor && (object.isSignature || object.signatureId) && textElement) {
          const sigEl = textElement.querySelector(".sig-comp strong, .sig-comp p, .sig-comp span, .sig-comp div, .sig-comp") || textElement;
          textColor = getComputedStyle(sigEl).color;
        }
        if (!textColor) {
          const canvasTextEl = textElement
            ? (textElement.classList?.contains("canvas-text") ? textElement : textElement.querySelector?.(".canvas-text") || textElement)
            : stage?.querySelector(`[data-object-id="${object.id}"] .canvas-text`);
          textColor = object.type === "timer" && (!object.isCustomTextColor || !object.textColor)
            ? themeDefaults.textColor
            : (object.textColor || (canvasTextEl ? getComputedStyle(canvasTextEl).color : "#151515") || "#151515");
        }
        $("#textColorInput").value = normalizeColor(textColor);
      }
      if ($("#bgColorInput") && document.activeElement !== $("#bgColorInput")) {
        let bgColor = object.bgColor;
        if (!bgColor && (object.isSignature || object.signatureId) && textElement) {
          const sigEl = textElement.querySelector(".sig-comp") || textElement;
          const compBg = getComputedStyle(sigEl).backgroundColor;
          if (compBg && compBg !== "rgba(0, 0, 0, 0)" && compBg !== "transparent") {
            bgColor = compBg;
          }
        }
        if (!bgColor) {
          const wrapperEl = textElement?.classList?.contains("canvas-object")
            ? textElement
            : (textElement?.closest?.(".canvas-object") || stage?.querySelector(`[data-object-id="${object.id}"]`) || textElement);
          bgColor = object.type === "timer" && (!object.isCustomBgColor || !object.bgColor)
            ? themeDefaults.bgColor
            : (object.bgColor || (wrapperEl ? getComputedStyle(wrapperEl).backgroundColor : "#ffffff") || "#ffffff");
        }
        $("#bgColorInput").value = normalizeColor(bgColor);
      }
      if ($("#noBgColorButton")) {
        const isNoBg = object.bgColor === "transparent" || object.bgColor === "none";
        $("#noBgColorButton").classList.toggle("is-active", isNoBg);
      }
    }

    if ($("#borderColorInput") && document.activeElement !== $("#borderColorInput")) {
      let borderColor = object.borderColor;
      if (!borderColor && (object.isSignature || object.signatureId) && textElement) {
        const sigEl = textElement.querySelector(".sig-comp") || textElement;
        const compBc = getComputedStyle(sigEl).borderColor;
        if (compBc && compBc !== "rgba(0, 0, 0, 0)" && compBc !== "transparent") {
          borderColor = compBc;
        }
      }
      $("#borderColorInput").value = normalizeColor(borderColor || "#0f172a");
    }
    if ($("#borderWidthInput")) {
      let borderWidth = object.borderWidth;
      if (borderWidth === undefined && (object.isSignature || object.signatureId) && textElement) {
        const sigEl = textElement.querySelector(".sig-comp") || textElement;
        const compBw = parseFloat(getComputedStyle(sigEl).borderWidth);
        if (!isNaN(compBw)) borderWidth = Math.round(compBw);
      }
      $("#borderWidthInput").value = borderWidth !== undefined ? borderWidth : 0;
    }
    if ($("#borderStyleSelect")) {
      let borderStyle = object.borderStyle;
      if (!borderStyle && (object.isSignature || object.signatureId) && textElement) {
        const sigEl = textElement.querySelector(".sig-comp") || textElement;
        const compBs = getComputedStyle(sigEl).borderStyle;
        if (compBs && compBs !== "none") {
          borderStyle = compBs;
        }
      }
      $("#borderStyleSelect").value = borderStyle || (object.borderWidth ? "solid" : "none");
    }
    if ($("#textSizeInput")) {
      let displaySize;
      if (object.type === "table" && state.selectedCell && state.selectedCell.objectId === object.id) {
        const { rowIndex, columnIndex } = state.selectedCell;
        const cellKey = `${rowIndex},${columnIndex}`;
        const cellStyle = object.cellStyles?.[cellKey];
        if (cellStyle && cellStyle.fontSize) {
          displaySize = cellStyle.fontSize;
        } else {
          const selectedCellEl = stage.querySelector(`[data-object-id="${object.id}"] table .is-cell-selected`);
          const computedSize = selectedCellEl ? Number.parseFloat(getComputedStyle(selectedCellEl).fontSize) : null;
          displaySize = computedSize || object.fontSize || 16;
        }
      } else if ((object.isSignature || object.signatureId) && textElement) {
        const sigEl = textElement.querySelector(".sig-comp strong, .sig-comp p, .sig-comp span, .sig-comp div, .sig-comp") || textElement;
        const computedSize = sigEl ? Number.parseFloat(getComputedStyle(sigEl).fontSize) : null;
        displaySize = object.fontSize || computedSize || 16;
      } else {
        const canvasTextEl = textElement
          ? (textElement.classList.contains("canvas-text") ? textElement : textElement.querySelector(".canvas-text") || textElement)
          : stage.querySelector(`[data-object-id="${object.id}"] .canvas-text`);
        const computedSize = canvasTextEl ? Number.parseFloat(getComputedStyle(canvasTextEl).fontSize) : null;
        displaySize = object.fontSize || computedSize || 28;
      }
      const roundedSize = Math.round(displaySize);
      $("#textSizeInput").value = roundedSize;
      $("#textSizeInput").dataset.lastCommittedValue = String(roundedSize);
    }
    toolbar.querySelectorAll("[data-text-align]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.textAlign === getTextAlign(object));
    });

    updateColorSwatches();
  } catch (e) {}
}

function getTargetColorSlots(target) {
  const palette = getCurrentPalette();
  const defaultSlots = [
    palette[0] || "#2563eb",
    palette[1] || "#d97706",
    palette[2] || "#059669"
  ];
  if (!state.customColorSlots) {
    state.customColorSlots = { bg: [...defaultSlots], text: [...defaultSlots], border: [...defaultSlots] };
  }
  if (!state.customColorSlots[target] || !Array.isArray(state.customColorSlots[target]) || state.customColorSlots[target].length < 3) {
    state.customColorSlots[target] = [...defaultSlots];
  }
  return state.customColorSlots[target];
}

function updateColorSwatches(targetName = null) {
  const toolbar = $("#textToolbar");
  if (!toolbar) return;
  const targets = targetName ? [targetName] : ["bg", "text", "border"];

  targets.forEach((target) => {
    const slots = getTargetColorSlots(target);
    const groupBtns = toolbar.querySelectorAll(`.theme-color-btn[data-target="${target}"]`);
    groupBtns.forEach((btn, idx) => {
      const color = slots[idx] || "#2563eb";
      btn.style.backgroundColor = color;
      btn.dataset.colorHex = color;
      const targetTitleMap = { text: "글자색", bg: "배경색", border: "테두리색" };
      btn.title = `${targetTitleMap[target] || "색상"} ${idx + 1}순위 (${color}) 적용`;
    });
  });
}

function recordCustomColor(target, color) {
  if (!color || color === "transparent" || color === "none") return;
  const hex = normalizeColor(color);
  const slots = getTargetColorSlots(target);
  if (slots[0]?.toLowerCase() === hex.toLowerCase()) {
    return;
  }
  // 3개 중 맨 앞부터 1개씩만 변경되고, 이어서 색을 바꾸면 기존의 맨 앞 색이 두번째로 이동, 이번 변경색을 맨 앞에 배치
  const newSlots = [hex, slots[0], slots[1]];
  state.customColorSlots[target] = newSlots;
  updateColorSwatches(target);
}

function previewCustomColor(target, color) {
  if (!color || color === "transparent" || color === "none") return;
  const hex = normalizeColor(color);
  const toolbar = $("#textToolbar");
  if (!toolbar) return;
  const firstBtn = toolbar.querySelector(`.theme-color-btn[data-target="${target}"][data-color-index="0"]`);
  if (firstBtn) {
    firstBtn.style.backgroundColor = hex;
    firstBtn.dataset.colorHex = hex;
  }
}

function hideTextToolbar() {
  commitActiveTextEditing();
  state.activeTextObjectId = null;
  const toolbar = $("#textToolbar");
  if (toolbar) toolbar.hidden = true;
}

function normalizeColor(value) {
  if (!value) return "#ffffff";
  if (value.startsWith("#")) return value;
  const channels = value.match(/\d+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length < 3) return "#151515";
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function updateActiveTextStyle(property, value) {
  commitActiveTextEditing();
  const page = currentPage();
  const selectedObjects = page.objects.filter((item) => state.selectedIds.has(item.id));
  const fallbackSelected = getSelectedActionObject(page);
  const targets = selectedObjects.length
    ? selectedObjects
    : (fallbackSelected ? [fallbackSelected] : []);
  if (!targets.length) return;
  snapshot();
  targets.forEach((target) => {
    if (target.type === "table") {
      const cellKeys = getSelectedTableCellKeys(target.id);
      if (cellKeys.length > 0 && ["bgColor", "textColor", "fontSize", "textAlign"].includes(property)) {
        target.cellStyles = target.cellStyles || {};
        cellKeys.forEach((cellKey) => {
          target.cellStyles[cellKey] = target.cellStyles[cellKey] || {};
          if (value === null || value === undefined) {
            delete target.cellStyles[cellKey][property];
          } else {
            target.cellStyles[cellKey][property] = value;
          }
          if (property === "textColor" && target.cellHtml?.[cellKey]) {
            const cleaned = stripInlineColorFromHtml(target.cellHtml[cellKey]);
            if (cleaned && /<[a-z][\s\S]*>/i.test(cleaned)) {
              target.cellHtml[cellKey] = cleaned;
            } else {
              delete target.cellHtml[cellKey];
            }
          }
        });
      } else if (["bgColor", "textColor", "fontSize", "textAlign"].includes(property)) {
        target.cellStyles = target.cellStyles || {};
        target.cells.forEach((row, rIdx) => {
          row.forEach((_, cIdx) => {
            const cellKey = `${rIdx},${cIdx}`;
            target.cellStyles[cellKey] = target.cellStyles[cellKey] || {};
            if (value === null || value === undefined) {
              delete target.cellStyles[cellKey][property];
            } else {
              target.cellStyles[cellKey][property] = value;
            }
            if (property === "textColor" && target.cellHtml?.[cellKey]) {
              const cleaned = stripInlineColorFromHtml(target.cellHtml[cellKey]);
              if (cleaned && /<[a-z][\s\S]*>/i.test(cleaned)) {
                target.cellHtml[cellKey] = cleaned;
              } else {
                delete target.cellHtml[cellKey];
              }
            }
          });
        });
      } else {
        target[property] = value;
      }
    } else {
      target[property] = value;
      if (property === "textColor") {
        target.isCustomTextColor = true;
        target.isUserEdited = true;
        if (target.html) {
          const cleaned = stripInlineColorFromHtml(target.html);
          if (cleaned && /<[a-z][\s\S]*>/i.test(cleaned)) {
            target.html = cleaned;
          } else {
            delete target.html;
          }
        }
        if ((target.isSignature || target.signatureId) && target.htmlContent) {
          target.htmlContent = stripInlineColorFromHtml(target.htmlContent);
        }
      }
      if (property === "bgColor") target.isCustomBgColor = true;
      if (property === "textAlign") target.isCustomTextAlign = true;
      // 레이아웃 전환/항목 수 변경 시 사용자 지정 서식을 보존하기 위한 플래그
      if (property === "borderColor") target.isCustomBorderColor = true;
      if (property === "borderWidth") target.isCustomBorderWidth = true;
      if (property === "borderStyle") target.isCustomBorderStyle = true;
      if (property === "fontSize") target.isCustomFontSize = true;
    }
  });
  renderStage();
  renderControls();
  if (targets.length >= 1 && targets[0].type !== "timer") {
    const el = stage.querySelector(`[data-object-id="${targets[0].id}"]`);
    showTextToolbar(targets[0], el, targets);
  }
}

function beginCellEdit(event, object, rowIndex, columnIndex, cell) {
  if (document.fullscreenElement) return;
  const cellKey = `${rowIndex},${columnIndex}`;
  if (cell.isContentEditable) {
    activeEditingTextElement = cell;
    if (event) {
      if (event.type === "dblclick" || event.detail === 2) {
        event.preventDefault();
        event.stopPropagation();
        selectAllText(cell);
        saveCurrentSelection();
        updateSelectionToolbar();
      } else {
        event.stopPropagation();
        setCaretAtEventOrEnd(event, cell);
      }
    }
    return;
  }
  if (event) {
    if (event.type === "dblclick") {
      event.preventDefault();
    }
    event.stopPropagation();
  }
  snapshot();

  activeEditingTextElement = cell;
  cell.setAttribute("lang", "ko");
  cell.contentEditable = "true";
  try {
    document.execCommand("styleWithCSS", false, false);
  } catch (e) {}
  cell.focus({ preventScroll: true });

  if (event?.type === "dblclick" || event?.detail === 2) {
    selectAllText(cell);
    saveCurrentSelection();
    updateSelectionToolbar();
  } else {
    setCaretAtEventOrEnd(event, cell);
  }

  const syncCellValue = () => {
    const nextValue = cell.innerText.replace(/\r\n/g, "\n").trim();
    object.cells[rowIndex][columnIndex] = nextValue;
    object.userEditedCells = object.userEditedCells || {};
    object.userEditedCells[cellKey] = true;
    object.cellHtml = object.cellHtml || {};
    const rawHtml = cell.innerHTML.trim();
    if (nextValue && /<[a-z][\s\S]*>/i.test(rawHtml)) {
      object.cellHtml[cellKey] = rawHtml;
    } else {
      delete object.cellHtml[cellKey];
    }
    cell.classList.remove("is-default-placeholder");
  };

  const handleBeforeInput = (inputEvent) => {
    const isUneditedPlaceholder = rowIndex > 0 && object.cells[rowIndex]?.[columnIndex] === "내용" && !object.userEditedCells?.[cellKey];
    if (isUneditedPlaceholder && (inputEvent.inputType === "insertText" || inputEvent.inputType === "insertCompositionText")) {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        cell.textContent = "";
        cell.classList.remove("is-default-placeholder");
      }
    }
  };

  cell.addEventListener("beforeinput", handleBeforeInput);
  cell.addEventListener("input", syncCellValue);

  const finish = (blurEvent) => {
    if (cell.dataset.ignoreBlurSync === "true" || !cell.isConnected) {
      cell.removeEventListener("beforeinput", handleBeforeInput);
      cell.removeEventListener("input", syncCellValue);
      cell.removeEventListener("blur", finish);
      hideTextSelectionToolbar();
      if (activeEditingTextElement === cell) {
        activeEditingTextElement = null;
      }
      return;
    }
    if (blurEvent?.relatedTarget && (
      $("#textSelectionToolbar")?.contains(blurEvent.relatedTarget) ||
      $("#textToolbar")?.contains(blurEvent.relatedTarget) ||
      $("#tableDimensionControls")?.contains(blurEvent.relatedTarget)
    )) {
      return;
    }
    cell.removeEventListener("beforeinput", handleBeforeInput);
    cell.removeEventListener("input", syncCellValue);
    cell.removeEventListener("blur", finish);
    hideTextSelectionToolbar();
    if (activeEditingTextElement === cell) {
      activeEditingTextElement = null;
    }

    const isUneditedPlaceholder = rowIndex > 0 && object.cells[rowIndex]?.[columnIndex] === "내용" && !object.userEditedCells?.[cellKey];
    const nextValue = cell.innerText.replace(/\r\n/g, "\n").trim();
    const rawHtml = cell.innerHTML.trim();
    const hasHtml = Boolean(nextValue && /<[a-z][\s\S]*>/i.test(rawHtml));

    if (!isUneditedPlaceholder || nextValue !== "내용" || hasHtml) {
      object.cells[rowIndex][columnIndex] = nextValue;
      object.userEditedCells = object.userEditedCells || {};
      object.userEditedCells[cellKey] = true;
      object.cellHtml = object.cellHtml || {};
      if (hasHtml) {
        object.cellHtml[cellKey] = rawHtml;
      } else {
        delete object.cellHtml[cellKey];
        cell.textContent = nextValue;
      }
      cell.classList.remove("is-default-placeholder");
    } else {
      cell.textContent = "내용";
      cell.classList.add("is-default-placeholder");
    }

    cell.contentEditable = "false";
    renderPageList();
  };
  cell.addEventListener("blur", finish);
  cell.addEventListener("keydown", (keyEvent) => {
    if (keyEvent.isComposing || keyEvent.keyCode === 229) return;
    if (keyEvent.key === "Tab") {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      cell.blur();
      moveTableCellSelectionByTab(object, keyEvent.shiftKey ? -1 : 1);
      return;
    }
    if (keyEvent.key === "Escape") {
      keyEvent.preventDefault();
      cell.blur();
      return;
    }
    const isUneditedPlaceholder = rowIndex > 0 && object.cells[rowIndex]?.[columnIndex] === "내용" && !object.userEditedCells?.[cellKey];
    if (isUneditedPlaceholder && (keyEvent.key === "Backspace" || keyEvent.key === "Delete")) {
      keyEvent.preventDefault();
      cell.textContent = "";
      syncCellValue();
      return;
    }
    if (keyEvent.key === "Enter" && keyEvent.altKey) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      insertEditableLineBreak(cell);
      syncCellValue();
      return;
    }
    if (keyEvent.key === "Enter" && !keyEvent.shiftKey) {
      keyEvent.preventDefault();
      cell.blur();
    }
  });
}

function blurActiveFormControl() {
  const active = document.activeElement;
  if (active && (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(active.tagName) || active.isContentEditable)) {
    active.blur();
  }
}

function beginDrag(event, object) {
  commitActiveTextEditing();
  if (event.button !== 0 || event.target.classList.contains("resize-handle") || event.target.classList.contains("rotate-handle") || event.target.closest(".rotate-handle") || isTextInputTarget(event.target) || document.fullscreenElement || isPresentMode) return;
  event.preventDefault();
  blurActiveFormControl();
  hideTextToolbar();

  const isCtrl = event.ctrlKey || event.metaKey;
  const wasAlreadySelected = state.selectedIds.has(object.id);

  if (isCtrl) {
    if (!wasAlreadySelected) {
      state.selectedIds.add(object.id);
    }
  } else {
    if (!wasAlreadySelected) {
      state.selectedIds.clear();
      state.selectedIds.add(object.id);
    }
  }
  updateSelectionClasses();
  renderControls();

  const start = getStagePoint(event);
  const selected = currentPage().objects.filter((item) => state.selectedIds.has(item.id));
  const origins = selected.map((item) => ({ item, x: item.x, y: item.y }));
  const bounds = selected.length > 0 ? getObjectBounds(selected) : null;
  const targets = getSnapTargets(state.selectedIds);
  const thresholdX = SNAP_DISTANCE_PX / stage.clientWidth * 100;
  const thresholdY = SNAP_DISTANCE_PX / stage.clientHeight * 100;
  let dragStarted = false;

  const move = (moveEvent) => {
    if (!bounds || !origins.length) return;
    const point = getStagePoint(moveEvent);
    const distanceX = (point.x - start.x) / 100 * stage.clientWidth;
    const distanceY = (point.y - start.y) / 100 * stage.clientHeight;
    if (!dragStarted) {
      if (Math.hypot(distanceX, distanceY) < 3) return;
      snapshot();
      dragStarted = true;
    }
    const rawDx = clamp(-bounds.left, point.x - start.x, 100 - bounds.right);
    const rawDy = clamp(-bounds.top, point.y - start.y, 100 - bounds.bottom);
    const horizontalSnap = findSnap(
      [bounds.left + rawDx, bounds.centerX + rawDx, bounds.right + rawDx], targets.x, thresholdX
    );
    const verticalSnap = findSnap(
      [bounds.top + rawDy, bounds.centerY + rawDy, bounds.bottom + rawDy], targets.y, thresholdY
    );
    const dx = clamp(-bounds.left, rawDx + (horizontalSnap?.correction || 0), 100 - bounds.right);
    const dy = clamp(-bounds.top, rawDy + (verticalSnap?.correction || 0), 100 - bounds.bottom);
    state.guides = [
      ...(horizontalSnap ? [{ axis: "x", position: horizontalSnap.target }] : []),
      ...(verticalSnap ? [{ axis: "y", position: verticalSnap.target }] : [])
    ];
    origins.forEach(({ item, x, y }) => {
      item.x = x + dx;
      item.y = y + dy;
    });
    renderStage();
  };
  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (dragStarted) {
      state.guides = [];
      renderStage();
    } else {
      if (isCtrl && wasAlreadySelected) {
        state.selectedIds.delete(object.id);
        updateSelectionClasses();
        renderControls();
      } else if (!isCtrl && wasAlreadySelected && state.selectedIds.size > 1) {
        state.selectedIds.clear();
        state.selectedIds.add(object.id);
        updateSelectionClasses();
        renderControls();
      }
    }
    if (state.selectedIds.size === 1) {
      const singleId = [...state.selectedIds][0];
      const singleObj = currentPage()?.objects?.find((o) => o.id === singleId);
      const singleEl = stage.querySelector(`[data-object-id="${singleId}"]`);
      if (singleObj && singleEl && singleObj.type !== "timer") {
        showTextToolbar(singleObj, singleEl);
      }
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

function updateSelectionClasses() {
  stage.querySelectorAll(".canvas-object").forEach((element) => {
    element.classList.toggle("is-selected", state.selectedIds.has(element.dataset.objectId));
  });
}

function beginResize(event, object) {
  if (document.fullscreenElement) return;
  event.preventDefault();
  event.stopPropagation();
  blurActiveFormControl();
  hideTextToolbar();
  snapshot();
  const start = getStagePoint(event);
  const startWidth = object.w;
  const startHeight = object.h;
  const targets = getSnapTargets(new Set([object.id]));
  const thresholdX = SNAP_DISTANCE_PX / stage.clientWidth * 100;
  const thresholdY = SNAP_DISTANCE_PX / stage.clientHeight * 100;

  const move = (moveEvent) => {
    const point = getStagePoint(moveEvent);
    let targetW = clamp(5, startWidth + point.x - start.x, 100 - object.x);
    let targetH = clamp(4, startHeight + point.y - start.y, 100 - object.y);
    if (moveEvent.shiftKey) {
      if (object.role === "shape-box" && ["circle", "triangle", "star", "rectangle"].includes(object.shapeType)) {
        const ratio = 16 / 9;
        if (targetW * ratio <= 100 - object.y) {
          targetH = targetW * ratio;
        } else {
          targetW = targetH / ratio;
        }
      } else {
        const aspect = startHeight / (startWidth || 1);
        targetH = targetW * aspect;
      }
    }
    const rawRight = object.x + targetW;
    const rawBottom = object.y + targetH;
    const horizontalSnap = findSnap([rawRight], targets.x, thresholdX);
    const verticalSnap = findSnap([rawBottom], targets.y, thresholdY);
    const right = clamp(object.x + 5, rawRight + (horizontalSnap?.correction || 0), 100);
    const bottom = clamp(object.y + 4, rawBottom + (verticalSnap?.correction || 0), 100);
    object.w = right - object.x;
    object.h = bottom - object.y;
    state.guides = [
      ...(horizontalSnap ? [{ axis: "x", position: horizontalSnap.target }] : []),
      ...(verticalSnap ? [{ axis: "y", position: verticalSnap.target }] : [])
    ];
    renderStage();
  };
  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    state.guides = [];
    renderStage();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

function beginRotate(event, object, element) {
  if (event.button !== 0 || document.fullscreenElement) return;
  event.preventDefault();
  event.stopPropagation();
  blurActiveFormControl();

  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  snapshot();
  let currentRotation = Number(object.rotation || 0);

  let badge = document.querySelector("#rotateAngleTooltip");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "rotateAngleTooltip";
    badge.className = "rotate-angle-tooltip";
    document.body.appendChild(badge);
  }
  badge.style.display = "block";
  document.body.style.cursor = "grabbing";

  const updateBadge = (deg, clientX, clientY) => {
    badge.textContent = `${deg}°`;
    badge.style.left = `${clientX + 14}px`;
    badge.style.top = `${clientY - 26}px`;
  };
  updateBadge(currentRotation, event.clientX, event.clientY);

  const move = (e) => {
    e.preventDefault();
    const dx = e.clientX - centerX;
    const dy = e.clientY - centerY;
    let deg = Math.round((Math.atan2(dy, dx) * 180 / Math.PI) + 90);
    deg = (deg % 360 + 360) % 360;

    if (e.shiftKey) {
      deg = Math.round(deg / 15) * 15 % 360;
    }

    currentRotation = deg;
    object.rotation = deg;
    element.style.setProperty("--object-rotation", `${deg}deg`);

    const rotInput = $("#objectRotationInput");
    if (rotInput) rotInput.value = deg;

    updateBadge(deg, e.clientX, e.clientY);
  };

  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    document.body.style.cursor = "";
    if (badge) badge.style.display = "none";
    render();
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function getObjectBounds(objects) {
  const left = Math.min(...objects.map((item) => item.x));
  const top = Math.min(...objects.map((item) => item.y));
  const right = Math.max(...objects.map((item) => item.x + item.w));
  const bottom = Math.max(...objects.map((item) => item.y + item.h));
  return { left, top, right, bottom, centerX: (left + right) / 2, centerY: (top + bottom) / 2 };
}

function getSnapTargets(excludedIds) {
  const x = new Set();
  const y = new Set();
  for (let position = 0; position <= 100; position += GRID_SIZE) {
    x.add(position);
    y.add(position);
  }
  currentPage().objects.filter((item) => !excludedIds.has(item.id)).forEach((item) => {
    x.add(item.x);
    x.add(item.x + item.w / 2);
    x.add(item.x + item.w);
    y.add(item.y);
    y.add(item.y + item.h / 2);
    y.add(item.y + item.h);
  });
  return { x: [...x], y: [...y] };
}

function findSnap(movingPoints, targets, threshold) {
  let best = null;
  movingPoints.forEach((point) => {
    targets.forEach((target) => {
      const correction = target - point;
      if (Math.abs(correction) <= threshold && (!best || Math.abs(correction) < Math.abs(best.correction))) {
        best = { correction, target };
      }
    });
  });
  return best;
}

function renderConnections(page) {
  if (page.template === "mindmap") {
    const root = page.objects.find((object) => object.root);
    page.objects.filter((object) => object.role === "mind-node").forEach((node) => {
      let parent = page.objects.find((object) => object.id === node.parentId);
      if (!parent && node.mindLevel === 2) {
        parent = root;
      }
      if (parent) {
        drawConnection(parent, node, stage);
      }
    });
    return;
  }

  const variant = page.variant;
  if (variant === "timeline") {
    renderTimelinePath(page, stage);
  }

  if (["process", "cycle", "chain"].includes(variant)) {
    const nodes = page.objects.filter((object) => object.item || object.node || object.role === "diagram-node" || object.role === "chain-node" || object.role === "cycle-node").sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    nodes.forEach((node, index) => {
      const next = nodes[index + 1] || (variant === "cycle" ? nodes[0] : null);
      if (next) drawConnection(node, next, stage);
    });
  }

  if (variant === "connectedCircles") {
    const nodes = page.objects.filter((object) => object.role === "connected-circle" || (object.node && !object.role)).sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    const center = nodes[0];
    if (center) {
      nodes.slice(1).forEach((node) => drawConnection(center, node, stage));
    }
  }
}

function renderTimelinePath(page, targetContainer = $("#pageCanvas") || stage) {
  const nodes = page.objects.filter((object) => object.role === "timeline-node" || object.node).sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  if (!nodes.length) return;
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("timeline-path");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");

  const definitions = document.createElementNS(namespace, "defs");
  const marker = document.createElementNS(namespace, "marker");
  marker.setAttribute("id", "timeline-arrow");
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "8");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "7");
  marker.setAttribute("markerHeight", "7");
  marker.setAttribute("orient", "auto-start-reverse");
  const arrow = document.createElementNS(namespace, "path");
  arrow.setAttribute("d", "M 1 1 L 9 5 L 1 9");
  arrow.setAttribute("class", "timeline-arrow-head");
  marker.append(arrow);
  definitions.append(marker);
  svg.append(definitions);

  const centers = nodes.map((node) => node.x + node.w / 2);
  const baseline = 52;
  nodes.forEach((node, index) => {
    const previousCenter = centers[index - 1];
    const nextCenter = centers[index + 1];
    const startX = index === 0 ? Math.max(3, centers[index] - (nextCenter ? (nextCenter - centers[index]) / 2 : 8)) : (previousCenter + centers[index]) / 2;
    const endX = index === nodes.length - 1 ? Math.min(97, centers[index] + (previousCenter ? (centers[index] - previousCenter) / 2 : 8)) : (centers[index] + nextCenter) / 2;
    const apex = index % 2 === 0 ? node.y - 3 : node.y + node.h + 3;
    const controlY = 2 * apex - baseline;
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", `M ${startX} ${baseline} Q ${centers[index]} ${controlY} ${endX} ${baseline}`);
    path.setAttribute("class", "timeline-curve");
    path.setAttribute("marker-end", "url(#timeline-arrow)");
    const nodeAnim = getObjectAnim(node);
    if (nodeAnim.animIn) path.dataset.animIn = nodeAnim.animIn;
    if (nodeAnim.animOut) path.dataset.animOut = nodeAnim.animOut;
    svg.append(path);
  });

  const startDot = document.createElementNS(namespace, "circle");
  const firstGap = centers[1] ? (centers[1] - centers[0]) / 2 : 8;
  startDot.setAttribute("cx", `${Math.max(3, centers[0] - firstGap)}`);
  startDot.setAttribute("cy", `${baseline}`);
  startDot.setAttribute("r", "1");
  startDot.setAttribute("class", "timeline-start-dot");
  svg.append(startDot);
  targetContainer.append(svg);
}

function drawConnection(from, to, targetContainer = stage) {
  if (!from || !to) return;
  const container = targetContainer || stage;
  const containerWidth = container.clientWidth || 1600;
  const containerHeight = container.clientHeight || 900;

  const fromX = Number(from.x) + Number(from.w) / 2;
  const fromY = Number(from.y) + Number(from.h) / 2;
  const toX = Number(to.x) + Number(to.w) / 2;
  const toY = Number(to.y) + Number(to.h) / 2;

  const dx = (toX - fromX) / 100 * containerWidth;
  const dy = (toY - fromY) / 100 * containerHeight;
  const length = Math.hypot(dx, dy) / containerWidth * 100;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;

  const line = document.createElement("div");
  line.className = "connection";
  line.style.left = `${fromX}%`;
  line.style.top = `${fromY}%`;
  line.style.width = `${length}%`;
  line.style.transform = `rotate(${angle}deg)`;
  line.style.zIndex = "1";

  const toAnim = getObjectAnim(to);
  const fromAnim = getObjectAnim(from);
  const targetAnim = (toAnim.animIn || toAnim.animOut) ? toAnim : fromAnim;
  if (targetAnim.animIn) line.dataset.animIn = targetAnim.animIn;
  if (targetAnim.animOut) line.dataset.animOut = targetAnim.animOut;

  container.append(line);
}

function fitAllText() {
  updateStageScale();
  const mindTexts = new Set(stage.querySelectorAll(".mind-root .canvas-text, .mind-node .canvas-text"));
  const bulletTexts = new Set(stage.querySelectorAll(".bullet-item .canvas-text, .cover-item .canvas-text"));
  const grouped = new Map();
  stage.querySelectorAll(".canvas-text").forEach((text) => {
    const object = getTextObjectForElement(text);
    if (object && object.fontSize) {
      text.style.setProperty("--object-font-size", `${object.fontSize}px`, "important");
      text.style.setProperty("font-size", `calc(${object.fontSize}px * var(--stage-scale, 1))`, "important");
      text.querySelectorAll("strong, span, p, h1, h2, h3, div").forEach((child) => {
        if (child.dataset.baseFontSize) {
          const baseSize = parseFloat(child.dataset.baseFontSize) || object.fontSize;
          child.style.setProperty("--inline-font-size", `${baseSize}px`);
          child.style.setProperty("font-size", `calc(${baseSize}px * var(--stage-scale, 1))`, "important");
        } else {
          child.style.removeProperty("font-size");
        }
      });
      syncCanvasTextInlineScale(text);
      return;
    }
    if (mindTexts.has(text) || bulletTexts.has(text)) return;
    if (!object) return;
    const key = getTextStageKey(object);
    const texts = grouped.get(key) || [];
    texts.push(text);
    grouped.set(key, texts);
  });
  grouped.forEach((texts, key) => {
    let defaultMax = 96;
    if (key && key.startsWith("page-title")) defaultMax = 46;
    else if (key && key.startsWith("cover-title")) defaultMax = 76;
    else if (key && key.startsWith("cover-subtitle")) defaultMax = 28;
    fitTextGroupToCommonSize(texts, 8, getTextGroupMaximum(texts, defaultMax));
  });
  fitBulletTextByLevel(bulletTexts);
  fitMindmapTextByLevel(mindTexts);
  fitTablesToCommonSize([...stage.querySelectorAll(".table-object")]);
  stage.querySelectorAll(".canvas-text").forEach((text) => {
    syncCanvasTextInlineScale(text);
  });
}

function getTextObjectForElement(text) {
  const objectId = text.closest(".canvas-object")?.dataset.objectId;
  return currentPage().objects.find((object) => object.id === objectId) || null;
}

function getTextStageKey(object) {
  if (object.mindLevel) return `mind:${clamp(1, Number(object.mindLevel) || 1, 4)}`;
  if (["bullet-item", "cover-item"].includes(object.role)) {
    return `${object.role}:level:${clamp(1, Number(object.bulletLevel) || 1, 4)}`;
  }
  return `${object.role || "text"}:${object.rootNode ? "root" : "item"}`;
}

function getTextGroupMaximum(texts, fallback) {
  const manualSizes = texts
    .map((text) => getTextObjectForElement(text)?.fontSize)
    .filter((size) => Number.isFinite(Number(size)) && Number(size) > 0)
    .map(Number);
  return manualSizes.length ? Math.min(fallback, ...manualSizes) : fallback;
}

function fitBulletTextByLevel(bulletTexts) {
  if (!bulletTexts || !bulletTexts.size) return;
  const list = [...bulletTexts].filter((text) => {
    const object = getTextObjectForElement(text);
    if (object && object.fontSize) {
      text.style.setProperty("--object-font-size", `${object.fontSize}px`, "important");
      text.style.setProperty("font-size", `calc(${object.fontSize}px * var(--stage-scale, 1))`, "important");
      text.querySelectorAll("strong, span, p, h1, h2, h3, div").forEach((child) => {
        if (child.dataset.baseFontSize) {
          const baseSize = parseFloat(child.dataset.baseFontSize) || object.fontSize;
          child.style.setProperty("--inline-font-size", `${baseSize}px`);
          child.style.setProperty("font-size", `calc(${baseSize}px * var(--stage-scale, 1))`, "important");
        } else {
          child.style.removeProperty("font-size");
        }
      });
      syncCanvasTextInlineScale(text);
      return false;
    }
    return true;
  });
  if (!list.length) return;
  if (list.some((text) => text.clientWidth === 0 || text.clientHeight === 0)) return;
  const maxCap = getTextGroupMaximum(list, 72);

  const savedAlign = list.map((text) => text.style.alignContent);
  list.forEach((text) => { text.style.alignContent = "flex-start"; });

  const levelScales = { 1: 1.0, 2: 0.82, 3: 0.68, 4: 0.56, 5: 0.46 };

  let low = 8;
  let high = maxCap;

  for (let attempt = 0; attempt < 9; attempt++) {
    const baseSize = (low + high) / 2;
    let allFit = true;

    list.forEach((text) => {
      const wrapper = text.closest(".canvas-object");
      const object = currentPage().objects.find((item) => item.id === wrapper?.dataset.objectId);
      const level = object ? clamp(1, Number(object.bulletLevel) || 1, 5) : 1;
      const scale = levelScales[level] || 0.46;
      const computedSize = Math.max(8, baseSize * scale);

      text.style.setProperty("--object-font-size", `${computedSize}px`);
      if (text.scrollWidth > text.clientWidth + 1 || text.scrollHeight > text.clientHeight + 1) {
        allFit = false;
      }
    });

    if (allFit) low = baseSize;
    else high = baseSize;
  }

  list.forEach((text, idx) => {
    const wrapper = text.closest(".canvas-object");
    const object = currentPage().objects.find((item) => item.id === wrapper?.dataset.objectId);
    const level = object ? clamp(1, Number(object.bulletLevel) || 1, 5) : 1;
    const scale = levelScales[level] || 0.46;
    const finalSize = Math.max(8, low * scale);
    text.style.setProperty("--object-font-size", `${finalSize}px`);
    text.style.alignContent = savedAlign[idx];
  });
}

function fitTextGroupToCommonSize(texts, minimum, maximum) {
  if (!texts.length) return;
  if (texts.some((text) => text.clientWidth === 0 || text.clientHeight === 0)) return;
  const savedStyles = texts.map((text) => ({
    alignContent: text.style.alignContent,
    overflowWrap: text.style.overflowWrap,
    isTitle: (() => {
      const role = getTextObjectForElement(text)?.role;
      return role === "cover-title" || role === "page-title";
    })()
  }));
  texts.forEach((text, idx) => {
    text.style.alignContent = "flex-start";
    if (savedStyles[idx].isTitle) {
      text.style.overflowWrap = "normal";
    }
  });
  let low = minimum;
  let high = maximum;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const size = (low + high) / 2;
    texts.forEach((text) => text.style.setProperty("--object-font-size", `${size}px`));
    const fits = texts.every((text) => text.scrollWidth <= text.clientWidth && text.scrollHeight <= text.clientHeight);
    if (fits) low = size;
    else high = size;
  }
  texts.forEach((text, idx) => {
    text.style.setProperty("--object-font-size", `${low}px`);
    text.style.alignContent = savedStyles[idx].alignContent;
    text.style.overflowWrap = savedStyles[idx].overflowWrap;
  });
}

function fitMindmapTextByLevel(mindTexts) {
  if (!mindTexts.size) return;
  const list = [...mindTexts].filter((text) => {
    const object = getTextObjectForElement(text);
    if (object && object.fontSize) {
      text.style.setProperty("--object-font-size", `${object.fontSize}px`, "important");
      text.style.setProperty("font-size", `calc(${object.fontSize}px * var(--stage-scale, 1))`, "important");
      text.querySelectorAll("strong, span, p, h1, h2, h3, div").forEach((child) => {
        if (child.dataset.baseFontSize) {
          const baseSize = parseFloat(child.dataset.baseFontSize) || object.fontSize;
          child.style.setProperty("--inline-font-size", `${baseSize}px`);
          child.style.setProperty("font-size", `calc(${baseSize}px * var(--stage-scale, 1))`, "important");
        } else {
          child.style.removeProperty("font-size");
        }
      });
      syncCanvasTextInlineScale(text);
      return false;
    }
    return true;
  });
  if (!list.length) return;
  const levelRatios = { 1: 1.65, 2: 1.32, 3: 1.08, 4: .88 };
  const grouped = { 1: [], 2: [], 3: [], 4: [] };
  mindTexts.forEach((text) => {
    const wrapper = text.closest(".canvas-object");
    const levelClass = [...wrapper.classList].find((name) => name.startsWith("mind-level-"));
    const level = Number(levelClass?.replace("mind-level-", ""));
    if (grouped[level]) grouped[level].push(text);
  });

  const stageScale = updateStageScale();
  let baseSize = 32;
  Object.entries(grouped).forEach(([level, texts]) => {
    if (!texts.length) return;
    const available = Math.min(...texts.map(getTextFitSize)) / Math.max(0.1, stageScale);
    baseSize = Math.min(baseSize, available / levelRatios[level]);
    const manualMaximum = getTextGroupMaximum(texts, Number.POSITIVE_INFINITY);
    if (Number.isFinite(manualMaximum)) baseSize = Math.min(baseSize, manualMaximum / levelRatios[level]);
  });
  baseSize = Math.max(8, baseSize);
  Object.entries(grouped).forEach(([level, texts]) => {
    if (!texts.length) return;
    const manualMaximum = getTextGroupMaximum(texts, Number.POSITIVE_INFINITY);
    if (Number.isFinite(manualMaximum)) baseSize = Math.min(baseSize, manualMaximum / levelRatios[level]);
  });
  Object.entries(grouped).forEach(([level, texts]) => {
    const size = baseSize * levelRatios[level];
    texts.forEach((text) => text.style.setProperty("--object-font-size", `${size}px`));
  });
}

function fitTablesToCommonSize(tables) {
  if (!tables.length) return;
  let low = 8;
  let high = 30;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const size = (low + high) / 2;
    tables.forEach((table) => table.style.setProperty("--table-font-size", `${size}px`));
    const fits = tables.every((table) => {
      const cells = [...table.querySelectorAll("th,td")];
      return table.scrollWidth <= table.clientWidth + 1
        && table.scrollHeight <= table.clientHeight + 1
        && cells.every((cell) => cell.scrollWidth <= cell.clientWidth + 1 && cell.scrollHeight <= cell.clientHeight + 1);
    });
    if (fits) low = size;
    else high = size;
  }
  tables.forEach((table) => table.style.setProperty("--table-font-size", `${low}px`));
}

function getTextFitSize(text) {
  const rect = text.getBoundingClientRect();
  const lines = (text.dataset.fitText || text.textContent || "").split("\n");
  const longest = Math.max(...lines.map((line) => line.length), 1);
  return Math.max(1, Math.min((rect.width - 12) / longest * 1.55, (rect.height - 10) / (lines.length * 1.15)));
}

function getStagePoint(event) {
  const rect = stage.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width * 100, y: (event.clientY - rect.top) / rect.height * 100 };
}

function clamp(min, value, max) {
  return Math.max(min, Math.min(max, value));
}

function populateVariantSelects() {
  const textGrid = $("#catGrid_text");
  const cardGrid = $("#catGrid_card");
  const compareGrid = $("#catGrid_compare");
  const diagramGrid = $("#catGrid_diagram");
  const chartGrid = $("#catGrid_chart");

  if (!textGrid) return;

  textGrid.innerHTML = `
    <button class="layout-variant-button" type="button" data-template-id="bullet" aria-pressed="false" aria-label="개조식">
      <span class="layout-thumbnail"><span></span><span></span><span></span></span>
      <span class="layout-variant-name">개조식</span>
    </button>
    <button class="layout-variant-button" type="button" data-template-id="mindmap" aria-pressed="false" aria-label="마인드맵">
      <span class="diagram-thumbnail mindmap-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <line x1="38" y1="25" x2="28" y2="14" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="2" stroke-linecap="round"/>
        <line x1="15" y1="11" x2="9" y2="7" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="15" y1="14" x2="9" y2="17" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="38" y1="31" x2="28" y2="42" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="2" stroke-linecap="round"/>
        <line x1="15" y1="43" x2="9" y2="47" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="50" y1="21" x2="50" y2="11" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="2" stroke-linecap="round"/>
        <line x1="62" y1="25" x2="72" y2="14" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="2" stroke-linecap="round"/>
        <line x1="85" y1="11" x2="91" y2="7" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="62" y1="31" x2="72" y2="42" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="2" stroke-linecap="round"/>
        <line x1="85" y1="40" x2="91" y2="37" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="85" y1="44" x2="91" y2="48" stroke="var(--thumb-accent-1, #e11d48)" stroke-width="1.5" stroke-linecap="round"/>
        <rect x="38" y="21" width="24" height="14" rx="3.5" fill="var(--thumb-accent-1, #e11d48)"/>
        <rect x="43" y="27" width="14" height="2" rx="1" fill="#ffffff" opacity="0.9"/>
        <rect x="43" y="4" width="14" height="8" rx="2.5" fill="var(--thumb-accent-1, #2563eb)"/>
        <rect x="15" y="8" width="14" height="9" rx="2.5" fill="var(--thumb-accent-1, #2563eb)"/>
        <rect x="15" y="38" width="14" height="9" rx="2.5" fill="var(--thumb-accent-1, #2563eb)"/>
        <rect x="71" y="8" width="14" height="9" rx="2.5" fill="var(--thumb-accent-1, #2563eb)"/>
        <rect x="71" y="38" width="14" height="9" rx="2.5" fill="var(--thumb-accent-1, #2563eb)"/>
        <rect x="2" y="4" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
        <rect x="2" y="15" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
        <rect x="2" y="45" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
        <rect x="90" y="4" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
        <rect x="90" y="34" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
        <rect x="90" y="46" width="8" height="5" rx="1.5" fill="var(--thumb-accent-3, #f59e0b)"/>
      </svg></span>
      <span class="layout-variant-name">마인드맵</span>
    </button>
  `;

  cardGrid.innerHTML = [
    ["cards_1col", "sideAccent_1col"],
    ["cards_2col", "sideAccent_2col"],
    ["cards_3col", "sideAccent_3col"],
    ["cards_4col", "sideAccent_4col"]
  ].flat().map((key) => `
    <button class="layout-variant-button" type="button" data-layout-variant="${key}" aria-pressed="false" aria-label="${layouts[key].name}">
      ${getLayoutThumbnailMarkup(key)}
      <span class="layout-variant-name">${layouts[key].name}</span>
    </button>
  `).join("");

  compareGrid.innerHTML = ["summaryLeft", "summaryRight", "summaryTop", "summaryBottom"].map((key) => `
    <button class="layout-variant-button" type="button" data-layout-variant="${key}" aria-pressed="false" aria-label="${layouts[key].name}">
      ${getLayoutThumbnailMarkup(key)}
      <span class="layout-variant-name">${layouts[key].name}</span>
    </button>
  `).join("");

  diagramGrid.innerHTML = Object.entries(diagrams).map(([value, item]) => `
    <button class="layout-variant-button" type="button" data-diagram-variant="${value}" aria-pressed="false" aria-label="${item.name}">
      ${getDiagramThumbnailMarkup(value)}
      <span class="layout-variant-name">${item.name}</span>
    </button>
  `).join("");

  renderChartCategoryGrid();
  populateChartQuickSelect();

  const imageGrid = $("#catGrid_image");
  if (imageGrid) {
    imageGrid.innerHTML = ["image_full", "image_center", "image_left", "image_right", "image_top", "image_bottom"].map((key) => `
      <button class="layout-variant-button" type="button" data-layout-variant="${key}" aria-pressed="false" aria-label="${layouts[key]?.name || key}">
        ${getLayoutThumbnailMarkup(key)}
        <span class="layout-variant-name">${layouts[key]?.name || key}</span>
      </button>
    `).join("");
  }
}

function getLayoutThumbnailMarkup(variant) {
  // 1. Basic Card Grids (기본 카드 1~4열)
  if (variant === "cards_1col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-single"><i></i><i></i></span></span>';
  if (variant === "cards_2col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-2"><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "cards_3col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-3"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "cards_4col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-4"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span></span>';

  // 2. Side Accent Card Grids (측면 강조 카드 1~4열)
  if (variant === "sideAccent_1col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-single side-accent"><i></i><i></i></span></span>';
  if (variant === "sideAccent_2col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-2 side-accent"><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "sideAccent_3col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-3 side-accent"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "sideAccent_4col") return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-grid col-4 side-accent"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span></span>';

  // 3. Summary & Highlight Layouts (요약 및 강조 4종)
  if (variant === "summaryLeft") return '<span class="layout-thumbnail summary-thumb-left"><span class="t-dark-panel">요약</span><span class="t-card-cols"><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "summaryRight") return '<span class="layout-thumbnail summary-thumb-right"><span class="t-card-cols"><span class="t-card"></span><span class="t-card"></span></span><span class="t-dark-panel">요약</span></span>';
  if (variant === "summaryTop") return '<span class="layout-thumbnail summary-thumb-top"><span class="t-dark-banner">요약</span><span class="t-card-cols"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "summaryBottom") return '<span class="layout-thumbnail summary-thumb-bottom"><span class="t-card-cols"><span class="t-card"></span><span class="t-card"></span><span class="t-card"></span></span><span class="t-dark-banner">요약</span></span>';

  // 4. Image Layouts (이미지 레이아웃 6종)
  if (variant === "image_full") return '<span class="layout-thumbnail img-thumb-full"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></span>';
  if (variant === "image_center") return '<span class="layout-thumbnail img-thumb-center"><span class="t-line"></span><span class="t-img-hero"></span><span class="t-line"></span></span>';
  if (variant === "image_left") return '<span class="layout-thumbnail img-thumb-left"><span class="t-img-box"></span><span class="t-text-cols"><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "image_right") return '<span class="layout-thumbnail img-thumb-right"><span class="t-text-cols"><span class="t-card"></span><span class="t-card"></span></span><span class="t-img-box"></span></span>';
  if (variant === "image_top") return '<span class="layout-thumbnail img-thumb-top"><span class="t-img-banner"></span><span class="t-text-row"><span class="t-card"></span><span class="t-card"></span></span></span>';
  if (variant === "image_bottom") return '<span class="layout-thumbnail img-thumb-bottom"><span class="t-text-row"><span class="t-card"></span><span class="t-card"></span></span><span class="t-img-banner"></span></span>';

  if (variant === "table") return '<span class="layout-thumbnail table-thumb-grid"><span class="t-table-header"></span><span class="t-table-row"><span></span><span></span><span></span></span><span class="t-table-row"><span></span><span></span><span></span></span><span class="t-table-row"><span></span><span></span><span></span></span></span>';
  if (variant === "tableStats") return '<span class="layout-thumbnail table-stats-thumb"><span class="t-table-col"><span class="t-table-header"></span><span class="t-table-row"><span></span><span></span></span><span class="t-table-row"><span></span><span></span></span></span><span class="t-dark-panel">지표</span></span>';

  return '<span class="layout-thumbnail card-thumb-box"><span class="thumb-card-single"><i></i></span></span>';
}

function getDiagramThumbnailMarkup(variant) {
  const node = '<span></span>';
  const previews = {
    process: `<span class="diagram-thumbnail process-thumb">${node.repeat(4)}</span>`,
    timeline: `<span class="diagram-thumbnail timeline-thumb">${node.repeat(5)}</span>`,
    pyramid: `<span class="diagram-thumbnail pyramid-thumb">${node.repeat(4)}</span>`,
    cycle: `<span class="diagram-thumbnail cycle-thumb">${node.repeat(4)}</span>`,
    chain: `<span class="diagram-thumbnail chain-thumb">${node.repeat(4)}</span>`,
    ribbonArrow: `<span class="diagram-thumbnail ribbon-thumb">${node.repeat(4)}</span>`,
    funnel: `<span class="diagram-thumbnail funnel-thumb">${node.repeat(4)}</span>`,
    venn: `<span class="diagram-thumbnail venn-thumb">${node.repeat(3)}</span>`,
    target: `<span class="diagram-thumbnail target-thumb">${node.repeat(4)}</span>`,
    connectedCircles: `<span class="diagram-thumbnail connected-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><line x1="50" y1="28" x2="23" y2="15" stroke="var(--thumb-accent-2, #3b82f6)" stroke-width="2.5" stroke-linecap="round"/><line x1="50" y1="28" x2="77" y2="15" stroke="var(--thumb-accent-2, #3b82f6)" stroke-width="2.5" stroke-linecap="round"/><line x1="50" y1="28" x2="23" y2="41" stroke="var(--thumb-accent-2, #3b82f6)" stroke-width="2.5" stroke-linecap="round"/><line x1="50" y1="28" x2="77" y2="41" stroke="var(--thumb-accent-2, #3b82f6)" stroke-width="2.5" stroke-linecap="round"/><circle cx="50" cy="28" r="11" fill="var(--thumb-accent-1, #2563eb)" stroke="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 18%, #ffffff)" stroke-width="2"/><circle cx="50" cy="28" r="4.5" fill="#ffffff"/><circle cx="23" cy="15" r="8" fill="#ffffff" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2.5"/><circle cx="77" cy="15" r="8" fill="#ffffff" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2.5"/><circle cx="23" cy="41" r="8" fill="#ffffff" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2.5"/><circle cx="77" cy="41" r="8" fill="#ffffff" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2.5"/></svg></span>`,
    quadrant: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="14" y="6" width="36" height="22" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 18%, #ffffff)"/><rect x="50" y="6" width="36" height="22" fill="color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)"/><rect x="14" y="28" width="36" height="22" fill="#f8fafc"/><rect x="50" y="28" width="36" height="22" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 10%, #ffffff)"/><line x1="14" y1="28" x2="88" y2="28" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="1.8"/><line x1="50" y1="50" x2="50" y2="4" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="1.8"/><circle cx="72" cy="14" r="3" fill="var(--thumb-accent-1, #1e3a8a)"/><circle cx="30" cy="17" r="3" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="68" cy="39" r="3" fill="var(--thumb-accent-2, #60a5fa)"/><circle cx="28" cy="41" r="3" fill="color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)"/></svg></span>`,
    vs: `<span class="diagram-thumbnail vs-thumb">${node}<b>VS</b>${node}</span>`,
    flowchart: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><line x1="22" y1="28" x2="36" y2="28" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="1.8"/><line x1="58" y1="28" x2="76" y2="16" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.6"/><line x1="58" y1="28" x2="76" y2="40" stroke="#64748b" stroke-width="1.6" stroke-dasharray="3 2"/><rect x="4" y="21" width="18" height="14" rx="7" fill="var(--thumb-accent-1, #1d4ed8)"/><polygon points="47,14 61,28 47,42 33,28" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 18%, #ffffff)" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="1.8"/><rect x="74" y="9" width="22" height="13" rx="3" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 10%, #ffffff)" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.6"/><rect x="74" y="34" width="22" height="13" rx="6.5" fill="#1e293b"/></svg></span>`,
    mindmapSvg: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path d="M50 28 C36 28 32 14 20 14 M50 28 C36 28 32 42 20 42 M50 28 C64 28 68 14 80 14 M50 28 C64 28 68 42 80 42" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2" stroke-linecap="round"/><rect x="37" y="21" width="26" height="14" rx="5" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="6" y="9" width="18" height="10" rx="3" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="6" y="37" width="18" height="10" rx="3" fill="var(--thumb-accent-2, #60a5fa)"/><rect x="76" y="9" width="18" height="10" rx="3" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="76" y="37" width="18" height="10" rx="3" fill="var(--thumb-accent-2, #60a5fa)"/></svg></span>`,
    swimlane: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="4" y="6" width="92" height="14" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 10%, #ffffff)" stroke="#cbd5e1"/><rect x="4" y="20" width="92" height="15" fill="#ffffff" stroke="#cbd5e1"/><rect x="4" y="35" width="92" height="15" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 10%, #ffffff)" stroke="#cbd5e1"/><rect x="4" y="6" width="18" height="44" fill="var(--thumb-accent-1, #1e3a8a)"/><path d="M40 13 L50 27 L70 27 L78 42" fill="none" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="1.6"/><rect x="26" y="9" width="16" height="8" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><rect x="48" y="23" width="22" height="8" rx="2" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="72" y="38" width="19" height="8" rx="2" fill="var(--thumb-accent-1, #1d4ed8)"/></svg></span>`,
    gantt: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="4" y="6" width="92" height="44" rx="3" fill="#f8fafc" stroke="#cbd5e1"/><line x1="26" y1="6" x2="26" y2="50" stroke="#cbd5e1"/><line x1="49" y1="6" x2="49" y2="50" stroke="#e2e8f0"/><line x1="72" y1="6" x2="72" y2="50" stroke="#e2e8f0"/><rect x="30" y="13" width="24" height="6" rx="3" fill="var(--thumb-accent-1, #1d4ed8)"/><rect x="42" y="25" width="32" height="6" rx="3" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="60" y="37" width="28" height="6" rx="3" fill="var(--thumb-accent-2, #60a5fa)"/><line x1="56" y1="4" x2="56" y2="52" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="3 2"/></svg></span>`,
    fishbone: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><line x1="8" y1="28" x2="76" y2="28" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="2.4"/><line x1="22" y1="10" x2="34" y2="28" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.8"/><line x1="44" y1="10" x2="56" y2="28" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.8"/><line x1="26" y1="46" x2="38" y2="28" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.8"/><line x1="50" y1="46" x2="62" y2="28" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="1.8"/><line x1="16" y1="18" x2="27" y2="18" stroke="var(--thumb-accent-2, #60a5fa)" stroke-width="1.4"/><line x1="40" y1="38" x2="55" y2="38" stroke="var(--thumb-accent-2, #60a5fa)" stroke-width="1.4"/><rect x="74" y="18" width="22" height="20" rx="5" fill="var(--thumb-accent-1, #1e3a8a)"/></svg></span>`,
    treemap: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="4" y="4" width="52" height="48" rx="3" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="58" y="4" width="38" height="26" rx="3" fill="var(--thumb-accent-1, #2563eb)"/><rect x="58" y="32" width="22" height="20" rx="3" fill="var(--thumb-accent-2, #60a5fa)"/><rect x="82" y="32" width="14" height="20" rx="3" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)"/></svg></span>`,
    sankey: `<span class="diagram-thumbnail svg-diagram-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path d="M14 8 C42 8 42 16 86 10 L86 24 C42 28 42 22 14 22 Z" fill="var(--thumb-accent-1, #2563eb)" opacity="0.45"/><path d="M14 24 C44 24 46 28 86 26 L86 38 C46 40 44 36 14 36 Z" fill="var(--thumb-accent-2, #3b82f6)" opacity="0.45"/><path d="M14 38 C44 38 46 42 86 40 L86 48 C46 50 44 48 14 48 Z" fill="var(--thumb-accent-2, #60a5fa)" opacity="0.55"/><rect x="6" y="8" width="8" height="40" rx="2" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="86" y="10" width="8" height="14" rx="2" fill="var(--thumb-accent-1, #1d4ed8)"/><rect x="86" y="26" width="8" height="12" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><rect x="86" y="40" width="8" height="8" rx="2" fill="var(--thumb-accent-2, #60a5fa)"/></svg></span>`
  };
  return previews[variant] || `<span class="diagram-thumbnail">${node}</span>`;
}

function renderChartCategoryGrid() {
  const chartGrid = $("#catGrid_chart");
  if (!chartGrid) return;
  document.querySelectorAll("[data-chart-tab]").forEach((btn) => {
    const active = btn.dataset.chartTab === activeChartTab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  if (activeChartTab === "basic") {
    chartGrid.innerHTML = [
      ...["table", "tableStats"].map((key) => `
        <button class="layout-variant-button" type="button" data-layout-variant="${key}" aria-pressed="false" aria-label="${layouts[key].name}">
          ${getLayoutThumbnailMarkup(key)}
          <span class="layout-variant-name">${layouts[key].name}</span>
        </button>
      `),
      ...Object.entries(charts)
        .filter(([, item]) => item.group === "basic")
        .map(([value, item]) => `
          <button class="layout-variant-button" type="button" data-chart-variant="${value}" aria-pressed="false" aria-label="${item.name}">
            ${getChartThumbnailMarkup(value)}
            <span class="layout-variant-name">${item.name}</span>
          </button>
        `)
    ].join("");
    return;
  }

  chartGrid.innerHTML = Object.entries(charts)
    .filter(([, item]) => item.group === activeChartTab)
    .map(([value, item]) => `
      <button class="layout-variant-button" type="button" data-chart-variant="${value}" aria-pressed="false" aria-label="${item.name}">
        ${getChartThumbnailMarkup(value)}
        <span class="layout-variant-name">${item.name}</span>
      </button>
    `).join("");
}

function populateChartQuickSelect() {
  const sel = $("#chartQuickTypeSelect");
  if (!sel) return;
  const groups = [
    ["progress", "🎯 얼마나 했어 (목표·진행)"],
    ["trend", "📈 언제부터·누가 (추이·비교)"],
    ["breakdown", "🧩 안을 쪼개 보면 (비중·원인)"]
  ];
  sel.innerHTML = groups.map(([gid, gLabel]) => {
    const opts = Object.entries(charts)
      .filter(([k, item]) => item.group === gid && REPORT_CHART_VARIANTS.has(k))
      .map(([k, item]) => `<option value="${k}">${item.name}</option>`)
      .join("");
    return `<optgroup label="${gLabel}">${opts}</optgroup>`;
  }).join("");
}

function getChartThumbnailMarkup(variant) {
  const bars = '<i></i><i></i><i></i><i></i><i></i>';
  const s = (inner) => `<span class="chart-thumbnail chart-svg-thumb"><svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${inner}</svg></span>`;
  const previews = {
    column: `<span class="chart-thumbnail chart-thumb-column">${bars}</span>`,
    bar: `<span class="chart-thumbnail chart-thumb-bar">${bars}</span>`,
    pie: '<span class="chart-thumbnail chart-thumb-pie"><i></i></span>',
    // 1. progress (8)
    semiGauge: s(`<path d="M16 46 A34 34 0 0 1 36 16" fill="none" stroke="#fee2e2" stroke-width="9"/><path d="M36 16 A34 34 0 0 1 64 16" fill="none" stroke="#fef3c7" stroke-width="9"/><path d="M64 16 A34 34 0 0 1 84 46" fill="none" stroke="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)" stroke-width="9"/><line x1="50" y1="46" x2="72" y2="22" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="46" r="4" fill="#0f172a"/>`),
    bulletChart: s(`<rect x="12" y="13" width="76" height="10" fill="#e2e8f0"/><rect x="12" y="15.5" width="56" height="5" fill="var(--thumb-accent-1, #2563eb)"/><line x1="62" y1="10" x2="62" y2="26" stroke="#0f172a" stroke-width="2"/><polygon points="50,24 53,29 47,29" fill="#dc2626"/><rect x="12" y="34" width="76" height="10" fill="#e2e8f0"/><rect x="12" y="36.5" width="42" height="5" fill="var(--thumb-accent-1, #1e3a8a)"/><line x1="54" y1="31" x2="54" y2="47" stroke="#0f172a" stroke-width="2"/>`),
    concentricRings: s(`<circle cx="50" cy="28" r="22" fill="none" stroke="#e2e8f0" stroke-width="5"/><path d="M50 6 A22 22 0 1 1 30 37" fill="none" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="28" r="14" fill="none" stroke="#e2e8f0" stroke-width="5"/><path d="M50 14 A14 14 0 1 1 39 36" fill="none" stroke="var(--thumb-accent-2, #3b82f6)" stroke-width="5" stroke-linecap="round"/>`),
    stepChart: s(`<rect x="10" y="36" width="20" height="14" fill="var(--thumb-accent-2, #60a5fa)"/><rect x="30" y="26" width="20" height="24" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="50" y="18" width="20" height="32" fill="var(--thumb-accent-1, #2563eb)"/><rect x="70" y="12" width="20" height="38" fill="var(--thumb-accent-1, #1e3a8a)"/><path d="M10 38 H30 V29 H50 V21 H70 V14 H90" fill="none" stroke="#0f172a" stroke-width="2" stroke-dasharray="3 2"/>`),
    milestoneBar: s(`<rect x="10" y="25" width="80" height="10" rx="5" fill="#e2e8f0"/><rect x="10" y="25" width="60" height="10" rx="5" fill="var(--thumb-accent-1, #2563eb)"/><line x1="30" y1="12" x2="30" y2="30" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="2"/><polygon points="30,11 38,14 30,17" fill="var(--thumb-accent-1, #1e3a8a)"/><line x1="56" y1="30" x2="56" y2="46" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="2"/><polygon points="56,40 64,43 56,46" fill="var(--thumb-accent-1, #1e3a8a)"/>`),
    batteryChart: s(`<rect x="17" y="10" width="8" height="3" rx="1" fill="#475569"/><rect x="12" y="13" width="18" height="34" rx="3" fill="#f8fafc" stroke="#334155" stroke-width="2"/><rect x="15" y="18" width="12" height="26" rx="1.5" fill="#059669"/><rect x="46" y="10" width="8" height="3" rx="1" fill="#475569"/><rect x="41" y="13" width="18" height="34" rx="3" fill="#f8fafc" stroke="#334155" stroke-width="2"/><rect x="44" y="26" width="12" height="18" rx="1.5" fill="var(--thumb-accent-1, #2563eb)"/><rect x="75" y="10" width="8" height="3" rx="1" fill="#475569"/><rect x="70" y="13" width="18" height="34" rx="3" fill="#f8fafc" stroke="#334155" stroke-width="2"/><rect x="73" y="34" width="12" height="10" rx="1.5" fill="#d97706"/>`),
    waffleChart: s(`<g>${Array.from({ length: 25 }, (_, i) => { const r = 4 - Math.floor(i / 5); const c = i % 5; const fill = i < 16 ? "var(--thumb-accent-1, #2563eb)" : i < 20 ? "color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)" : "#e2e8f0"; return `<rect x="${28 + c * 9}" y="${6 + r * 9}" width="7.5" height="7.5" rx="1.5" fill="${fill}"/>`; }).join("")}</g>`),
    thermometerChart: s(`<rect x="44" y="8" width="12" height="30" rx="6" fill="#e2e8f0" stroke="#334155" stroke-width="2"/><circle cx="50" cy="42" r="9" fill="var(--thumb-accent-1, #2563eb)" stroke="#334155" stroke-width="2"/><rect x="47" y="18" width="6" height="20" rx="3" fill="var(--thumb-accent-1, #2563eb)"/><line x1="60" y1="10" x2="72" y2="10" stroke="#0f172a" stroke-width="2"/>`),
    // 2. trend (8)
    line: s(`<rect x="52" y="8" width="40" height="40" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 18%, #ffffff)" opacity="0.7"/><polyline points="10,40 30,36 52,32" fill="none" stroke="#94a3b8" stroke-width="2.5"/><polyline points="52,32 72,18 90,10" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="3"/><circle cx="52" cy="32" r="3" fill="#ffffff" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2"/>`),
    area: s(`<polygon points="10,46 10,36 34,29 56,22 90,12 90,46" fill="color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)" opacity="0.65"/><polyline points="10,36 34,29 56,22 90,12" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2.6"/><line x1="10" y1="24" x2="90" y2="24" stroke="#0f172a" stroke-width="1.6" stroke-dasharray="4 2"/><line x1="56" y1="8" x2="56" y2="46" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="3 2"/>`),
    divergingBar: s(`<line x1="8" y1="28" x2="92" y2="28" stroke="#0f172a" stroke-width="1.8"/><rect x="14" y="12" width="12" height="16" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><rect x="34" y="28" width="12" height="13" rx="2" fill="#dc2626"/><rect x="54" y="8" width="12" height="20" rx="2" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="74" y="28" width="12" height="18" rx="2" fill="#dc2626"/>`),
    groupedBar: s(`<rect x="12" y="24" width="10" height="24" rx="1.5" fill="#94a3b8"/><rect x="24" y="14" width="10" height="34" rx="1.5" fill="var(--thumb-accent-1, #2563eb)"/><rect x="44" y="20" width="10" height="28" rx="1.5" fill="#94a3b8"/><rect x="56" y="10" width="10" height="38" rx="1.5" fill="var(--thumb-accent-1, #2563eb)"/><rect x="76" y="28" width="10" height="20" rx="1.5" fill="#94a3b8"/><rect x="88" y="18" width="10" height="30" rx="1.5" fill="var(--thumb-accent-1, #2563eb)"/>`),
    slopeChart: s(`<line x1="24" y1="8" x2="24" y2="48" stroke="#cbd5e1" stroke-width="2"/><line x1="76" y1="8" x2="76" y2="48" stroke="#cbd5e1" stroke-width="2"/><line x1="24" y1="36" x2="76" y2="16" stroke="#94a3b8" stroke-width="2"/><line x1="24" y1="16" x2="76" y2="40" stroke="#dc2626" stroke-width="2.8"/><circle cx="24" cy="16" r="3" fill="#dc2626"/><circle cx="76" cy="40" r="3" fill="#dc2626"/>`),
    dumbbellChart: s(`<line x1="26" y1="16" x2="76" y2="16" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="3"/><circle cx="26" cy="16" r="4.5" fill="#fff" stroke="#334155" stroke-width="2"/><circle cx="76" cy="16" r="4.5" fill="var(--thumb-accent-1, #2563eb)"/><line x1="68" y1="38" x2="34" y2="38" stroke="#dc2626" stroke-width="3"/><circle cx="68" cy="38" r="4.5" fill="#fff" stroke="#334155" stroke-width="2"/><circle cx="34" cy="38" r="4.5" fill="#dc2626"/>`),
    scatterPlot: s(`<line x1="12" y1="44" x2="88" y2="12" stroke="color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)" stroke-width="1.5" stroke-dasharray="3 2"/><circle cx="20" cy="40" r="3.5" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="38" cy="34" r="3.5" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="56" cy="26" r="3.5" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="78" cy="16" r="3.5" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="32" cy="12" r="5" fill="#dc2626" stroke="#fff" stroke-width="1.5"/>`),
    funnelChart: s(`<polygon points="12,8 88,8 78,20 22,20" fill="var(--thumb-accent-1, #1e3a8a)"/><polygon points="22,22 78,22 66,34 34,34" fill="var(--thumb-accent-1, #2563eb)"/><polygon points="34,36 66,36 58,48 42,48" fill="var(--thumb-accent-2, #60a5fa)"/><circle cx="84" cy="30" r="4" fill="#dc2626"/>`),
    // 3. breakdown (8)
    donut: s(`<circle cx="34" cy="28" r="18" fill="none" stroke="var(--thumb-accent-1, #1e3a8a)" stroke-width="9" stroke-dasharray="56 120"/><circle cx="34" cy="28" r="18" fill="none" stroke="var(--thumb-accent-2, #60a5fa)" stroke-width="9" stroke-dasharray="34 120" stroke-dashoffset="-56"/><circle cx="34" cy="28" r="18" fill="none" stroke="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)" stroke-width="9" stroke-dasharray="25 120" stroke-dashoffset="-90"/><rect x="62" y="14" width="28" height="4" rx="2" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="62" y="26" width="24" height="4" rx="2" fill="var(--thumb-accent-2, #60a5fa)"/><rect x="62" y="38" width="20" height="4" rx="2" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)"/>`),
    stacked100Bar: s(`<rect x="14" y="8" width="16" height="14" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="14" y="22" width="16" height="16" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="14" y="38" width="16" height="10" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)"/><rect x="42" y="8" width="16" height="20" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="42" y="28" width="16" height="12" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="42" y="40" width="16" height="8" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)"/><rect x="70" y="8" width="16" height="26" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="70" y="34" width="16" height="8" fill="var(--thumb-accent-2, #3b82f6)"/><rect x="70" y="42" width="16" height="6" fill="color-mix(in srgb, var(--thumb-accent-1, #2563eb) 28%, #ffffff)"/>`),
    smallMultiples: s(`<rect x="8" y="6" width="38" height="20" rx="3" fill="#f1f5f9"/><polyline points="12,22 22,17 34,13 42,9" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2"/><rect x="54" y="6" width="38" height="20" rx="3" fill="#f1f5f9"/><polyline points="58,20 70,18 82,19 88,16" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2"/><rect x="8" y="30" width="38" height="20" rx="3" fill="#f1f5f9"/><polyline points="12,44 24,42 36,41 42,40" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2"/><rect x="54" y="30" width="38" height="20" rx="3" fill="#f1f5f9"/><polyline points="58,42 70,36 82,42 88,34" fill="none" stroke="var(--thumb-accent-1, #2563eb)" stroke-width="2"/>`),
    butterflyChart: s(`<rect x="20" y="10" width="22" height="9" rx="2" fill="#94a3b8"/><rect x="58" y="10" width="30" height="9" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><rect x="12" y="24" width="30" height="9" rx="2" fill="#94a3b8"/><rect x="58" y="24" width="24" height="9" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><rect x="28" y="38" width="14" height="9" rx="2" fill="#94a3b8"/><rect x="58" y="38" width="18" height="9" rx="2" fill="var(--thumb-accent-1, #2563eb)"/>`),
    pictogramChart: s(`<circle cx="20" cy="18" r="4" fill="var(--thumb-accent-1, #2563eb)"/><rect x="15" y="23" width="10" height="10" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="38" cy="18" r="4" fill="var(--thumb-accent-1, #2563eb)"/><rect x="33" y="23" width="10" height="10" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="56" cy="18" r="4" fill="var(--thumb-accent-1, #2563eb)"/><rect x="51" y="23" width="10" height="10" rx="2" fill="var(--thumb-accent-1, #2563eb)"/><circle cx="74" cy="18" r="4" fill="none" stroke="#94a3b8" stroke-dasharray="2 1"/><rect x="69" y="23" width="10" height="10" rx="2" fill="none" stroke="#94a3b8" stroke-dasharray="2 1"/>`),
    paretoChart: s(`<rect x="12" y="12" width="14" height="36" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="30" y="22" width="14" height="26" fill="var(--thumb-accent-1, #2563eb)"/><rect x="48" y="32" width="14" height="16" fill="var(--thumb-accent-2, #60a5fa)"/><rect x="66" y="40" width="14" height="8" fill="#cbd5e1"/><polyline points="19,28 37,16 55,10 73,8" fill="none" stroke="#0f172a" stroke-width="2"/><line x1="8" y1="15" x2="90" y2="15" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="3 2"/>`),
    histogramChart: s(`<rect x="10" y="38" width="16" height="10" fill="var(--thumb-accent-2, #60a5fa)" stroke="#fff"/><rect x="26" y="26" width="16" height="22" fill="var(--thumb-accent-2, #3b82f6)" stroke="#fff"/><rect x="42" y="10" width="16" height="38" fill="var(--thumb-accent-1, #1e3a8a)" stroke="#fff"/><rect x="58" y="20" width="16" height="28" fill="var(--thumb-accent-1, #2563eb)" stroke="#fff"/><rect x="74" y="36" width="16" height="12" fill="color-mix(in srgb, var(--thumb-accent-2, #3b82f6) 45%, #ffffff)" stroke="#fff"/>`),
    waterfallChart: s(`<rect x="8" y="26" width="14" height="22" fill="var(--thumb-accent-1, #1e3a8a)"/><rect x="26" y="14" width="14" height="12" fill="var(--thumb-accent-1, #2563eb)"/><rect x="44" y="14" width="14" height="10" fill="#dc2626"/><rect x="62" y="16" width="14" height="8" fill="var(--thumb-accent-1, #2563eb)"/><rect x="80" y="16" width="14" height="32" fill="#0f172a"/><line x1="22" y1="26" x2="26" y2="26" stroke="#94a3b8" stroke-dasharray="2 1"/><line x1="40" y1="14" x2="44" y2="14" stroke="#94a3b8" stroke-dasharray="2 1"/>`)
  };
  return previews[variant] || previews.column;
}

function sanitizePagesData(pages) {
  if (!Array.isArray(pages)) return [];
  return pages.map((page, pIdx) => {
    if (!page) return { id: `page_${pIdx}`, type: "bullet", title: "", objects: [] };
    const cleanObjects = Array.isArray(page.objects) ? page.objects.map((obj, oIdx) => {
      if (!obj) return null;
      return {
        ...obj,
        id: obj.id || `obj_${pIdx}_${oIdx}_${Date.now()}`,
        type: obj.type || "textbox",
        x: Number.isFinite(Number(obj.x)) ? Number(obj.x) : 10,
        y: Number.isFinite(Number(obj.y)) ? Number(obj.y) : 10,
        w: Number.isFinite(Number(obj.w)) ? Number(obj.w) : 20,
        h: Number.isFinite(Number(obj.h)) ? Number(obj.h) : 20
      };
    }).filter(Boolean) : [];

    const cleanBgm = sanitizeBgmConfig(page.bgm, true);
    const normalizedPage = {
      ...page,
      objects: cleanObjects
    };
    if (cleanBgm) normalizedPage.bgm = cleanBgm;
    else delete normalizedPage.bgm;
    return normalizedPage;
  });
}

function serializeProject() {
  const cleanPages = sanitizePagesData(state.pages);
  const cleanGlobalBgm = sanitizeBgmConfig(state.bgm, false);
  const referencedIds = new Set();
  if (cleanGlobalBgm?.assetId) referencedIds.add(cleanGlobalBgm.assetId);
  cleanPages.forEach((p) => {
    if (p?.bgm?.assetId) referencedIds.add(p.bgm.assetId);
  });
  const audioAssets = {};
  referencedIds.forEach((id) => {
    const entry = audioAssetStore.get(id);
    if (entry && entry.dataUrl) {
      audioAssets[id] = {
        id: entry.id,
        fileName: entry.fileName,
        mimeType: entry.mimeType || "audio/mpeg",
        size: entry.size,
        dataUrl: entry.dataUrl
      };
    }
  });
  return JSON.stringify({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    presentation: {
      design: state.design,
      customPalette: state.customPalette,
      fixedOverlays: state.fixedOverlays,
      bgm: cleanGlobalBgm,
      audioAssets,
      pages: cleanPages,
      currentPageIndex: state.currentPageIndex
    }
  });
}

function parseProject(text) {
  if (!text || typeof text !== "string") {
    throw new Error("파일 내용이 비어 있거나 읽을 수 없습니다.");
  }
  const cleaned = text.trim().replace(/^\uFEFF/, "");
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error("유효한 JSON 텍스트 형식이 아닙니다.");
  }

  // presentation 데이터 위치 확인 (다양한 과거 버전 및 구조 포용)
  let presentation = null;
  if (parsed.presentation && typeof parsed.presentation === "object" && Array.isArray(parsed.presentation.pages)) {
    presentation = parsed.presentation;
  } else if (Array.isArray(parsed.pages)) {
    presentation = parsed;
  } else if (parsed.data && Array.isArray(parsed.data.pages)) {
    presentation = parsed.data;
  } else {
    for (const key of Object.keys(parsed)) {
      if (parsed[key] && typeof parsed[key] === "object" && Array.isArray(parsed[key].pages)) {
        presentation = parsed[key];
        break;
      }
    }
  }

  if (!presentation || !Array.isArray(presentation.pages) || !presentation.pages.length) {
    throw new Error("슬라이드(페이지) 데이터가 포함되어 있지 않습니다.");
  }

  const sanitizedPages = sanitizePagesData(presentation.pages);

  const designName = designs[presentation.design]
    ? presentation.design
    : (window.PptDesigns?.[presentation.design] ? presentation.design : "bauhaus");

  return {
    design: designName,
    customPalette: Array.isArray(presentation.customPalette) && presentation.customPalette.length === 3 ? presentation.customPalette : null,
    fixedOverlays: presentation.fixedOverlays ? { ...defaultFixedOverlays(), ...presentation.fixedOverlays } : defaultFixedOverlays(),
    bgm: sanitizeBgmConfig(presentation.bgm, false),
    audioAssets: presentation.audioAssets && typeof presentation.audioAssets === "object" ? presentation.audioAssets : {},
    pages: sanitizedPages,
    currentPageIndex: clamp(0, Number(presentation.currentPageIndex) || 0, sanitizedPages.length - 1)
  };
}

function closeIntakeScreen() {
  const intakeEl = $("#aiIntake");
  if (!intakeEl) return;
  intakeEl.hidden = true;
  // present 모드 등에서 inline display:none 이 남아 있어도 다시 열 수 있게 정리
  if (intakeEl.style.display === "none") intakeEl.style.display = "";
}

async function loadProjectFile(file, handle = null, serverMeta = null) {
  try {
    if (!file) throw new Error("선택된 파일이 없습니다.");
    let text = "";
    if (typeof file.text === "function") {
      text = await file.text();
    } else {
      text = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("파일 읽기 실패"));
        reader.readAsText(file, "utf-8");
      });
    }

    const loaded = parseProject(text);
    // html-card 스크립트: 신뢰한 파일(경로 + 스크립트 서명 일치)이면 바로 실행, 아니면 실행 여부를 묻는다.
    const trustFileKey = serverMeta?.filePath || file.path || `name:${file.name || "local-ppt.txt"}`;
    await resolveHtmlScriptPolicyForPages(loaded.pages, trustFileKey, serverMeta?.filePath || file.path || file.name || "");
    bgmController.stopAll();
    clearAudioAssetStore();
    Object.values(loaded.audioAssets || {}).forEach((asset) => {
      registerAudioAsset(asset);
    });
    state.design = loaded.design;
    state.customPalette = loaded.customPalette;
    state.fixedOverlays = loaded.fixedOverlays ? { ...defaultFixedOverlays(), ...loaded.fixedOverlays } : defaultFixedOverlays();
    state.bgm = loaded.bgm || null;
    state.pages = loaded.pages;
    state.currentPageIndex = loaded.currentPageIndex;
    state.selectedPageIndices = new Set([state.currentPageIndex]);
    state.pageSelectionAnchor = state.currentPageIndex;
    state.history = [];
    state.redoStack = [];
    state.customColorSlots = null;
    state.selectedCell = null;
    state.selectedCells = null;
    if (typeof isAnimMode !== "undefined" && isAnimMode) {
      isAnimMode = false;
      setAnimType(currentAnimType);
    }
    state.selectedIds.clear();
    state.guides = [];
    hideTextToolbar();
    currentProjectFileHandle = handle;
    currentServerFilePath = serverMeta?.filePath ? String(serverMeta.filePath) : "";
    if (handle) {
      lastProjectFileHandle = handle;
      saveLastFileHandleToDB(handle);
    }
    currentProjectFileName = file.name || "local-ppt.txt";
    if (serverMeta?.folderPath) {
      currentFolderPath = serverMeta.folderPath;
    } else if (file.path) {
      const lastSep = Math.max(file.path.lastIndexOf("\\"), file.path.lastIndexOf("/"));
      if (lastSep > 0) currentFolderPath = file.path.substring(0, lastSep + 1);
    } else if (!handle) {
      currentFolderPath = "";
    }
    document.title = `Local PPT 2 — ${currentProjectFileName}`;
    updateFilePathDisplay();
    if (window.LocalPptAiIntake?.syncOptionsUI) {
      window.LocalPptAiIntake.syncOptionsUI();
    }

    // 무거운 render/snapshot 전에 Intake를 먼저 닫아 화면이 즉시 전환되도록 함
    closeIntakeScreen();
    showSaveToast(`📂 파일 불러오기 완료 (${currentProjectFileName})`);

    // 한 프레임 yield → 브라우저가 Intake 닫힘을 먼저 페인트
    await new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 0);
    });

    try {
      render();
      // snapshot()은 '변경 직전'에 호출하는 구조라 불러온 직후에는 호출하지 않는다(첫 Undo가 무동작이 되는 문제).
      updateUndoButton();
    } catch (renderError) {
      console.error("loadProjectFile render error:", renderError);
      window.alert(`파일은 불러왔지만 화면 표시 중 오류가 발생했습니다.\n${renderError.message}`);
    }
    return true;
  } catch (error) {
    window.alert(`파일을 불러올 수 없습니다.\n${error.message}`);
    console.error("loadProjectFile error:", error);
    return false;
  }
}

async function verifyHandlePermission(fileHandle, readWrite = true) {
  if (!fileHandle) return false;
  const options = {};
  if (readWrite) {
    options.mode = "readwrite";
  }
  try {
    if (typeof fileHandle.queryPermission === "function") {
      if ((await fileHandle.queryPermission(options)) === "granted") {
        return true;
      }
      if (typeof fileHandle.requestPermission === "function") {
        const state = await fileHandle.requestPermission(options);
        return state === "granted";
      }
    }
  } catch (err) {
    console.warn("파일 권한 확인/요청 오류:", err);
  }
  return true;
}

async function writeProjectToHandle(handle) {
  try {
    const hasPerm = await verifyHandlePermission(handle, true);
    if (!hasPerm) {
      const permErr = new Error("파일 쓰기 권한이 허용되지 않았습니다.");
      permErr.name = "NotAllowedError";
      throw permErr;
    }
    const writable = await handle.createWritable();
    await writable.write(serializeProject());
    await writable.close();
    currentProjectFileHandle = handle;
    currentServerFilePath = "";
    if (handle) {
      lastProjectFileHandle = handle;
      saveLastFileHandleToDB(handle);
    }
    currentProjectFileName = handle.name || currentProjectFileName;
    document.title = `Local PPT 2 — ${currentProjectFileName}`;
    updateFilePathDisplay();
  } catch (error) {
    if (error.name !== "AbortError") {
      currentProjectFileHandle = null;
    }
    throw error;
  }
}

function canUseNativeFileSystemPicker() {
  if (typeof window === "undefined") return false;
  if (window.location?.protocol === "file:") return false;
  if (fsPickerBlockedInSession) return false;
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "";
  return /\bEdg\//.test(ua);
}

function downloadProject(filename = currentProjectFileName) {
  const blob = new Blob([serializeProject()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.toLowerCase().endsWith(".txt") ? filename : `${filename}.txt`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  currentProjectFileName = anchor.download;
  document.title = `Local PPT 2 — ${currentProjectFileName}`;
  updateFilePathDisplay();
}

function suggestedProjectName() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  return `local-ppt_${year}-${month}-${day}_${hours}-${minutes}-${seconds}.txt`;
}

function getDefaultSaveProjectName() {
  return (currentProjectFileName && currentProjectFileName !== "local-ppt.txt")
    ? currentProjectFileName
    : suggestedProjectName();
}

function getNewImagePlacement(page, index) {
  if (page.template === "object" && page.objectCategory === "layout") {
    if (page.variant === "stepsMedia") return { x: 8 + index, y: 58 + index, w: 84 - index * 2, h: 27 - index * 2 };
    if (page.variant === "mediaFeatures") return { x: 7 + index, y: 25 + index, w: 21, h: 61 - index * 2 };
  }
  return { x: 62 + (index % 3) * 5, y: 55 + (index % 3) * 5, w: 25, h: 28 };
}

async function runPickerWithBlockDetection(pickerFn) {
  let didWindowBlur = false;
  let timerId = null;
  const onBlur = () => {
    didWindowBlur = true;
  };
  window.addEventListener("blur", onBlur, { once: true });
  const startedAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

  try {
    // 반드시 await 이전에 동기 호출해야 사용자 제스처(Transient User Activation) 유지
    const pickerPromise = pickerFn();
    pickerPromise.catch(() => {});

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        const stillFocused = typeof document === "undefined" ? true : document.hasFocus();
        if (!didWindowBlur && stillFocused) {
          const hangErr = new Error("파일 대화상자 응답이 지연되어 브라우저 기본 방식으로 전환합니다.");
          hangErr.name = "PickerBlockedError";
          reject(hangErr);
        }
      }, 2500);
    });

    return await Promise.race([pickerPromise, timeoutPromise]);
  } catch (error) {
    if (error?.name === "PickerBlockedError") {
      throw error;
    }
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const elapsedMs = now - startedAt;
    const stillFocused = typeof document === "undefined" ? true : document.hasFocus();
    const isInstantSilentAbort =
      error?.name === "AbortError" &&
      !didWindowBlur &&
      stillFocused &&
      elapsedMs < 250;
    const isPermissionOrSecurityBlock = [
      "SecurityError",
      "NotAllowedError",
      "NotSupportedError"
    ].includes(error?.name);

    if (isInstantSilentAbort || isPermissionOrSecurityBlock) {
      const blockedErr = new Error(error?.message || "브라우저에서 파일 시스템 대화상자 호출이 차단되었습니다.");
      blockedErr.name = "PickerBlockedError";
      blockedErr.originalError = error;
      throw blockedErr;
    }
    throw error;
  } finally {
    if (timerId) clearTimeout(timerId);
    window.removeEventListener("blur", onBlur);
  }
}

async function openProjectPickerDialog() {
  const options = {
    id: PROJECT_PICKER_ID,
    multiple: false,
    types: [
      {
        description: "Local PPT 파일 (*.txt, *.json)",
        accept: {
          "text/plain": [".txt"],
          "application/json": [".json"]
        }
      }
    ],
    excludeAcceptAllOption: false
  };
  const startIn = currentProjectFileHandle || lastProjectFileHandle;
  const hadStartIn = Boolean(startIn && typeof startIn === "object");
  if (hadStartIn) options.startIn = startIn;
  const hadActivationAtStart = (typeof navigator !== "undefined" && navigator.userActivation) ? navigator.userActivation.isActive : true;

  try {
    const [handle] = await runPickerWithBlockDetection(() => window.showOpenFilePicker(options));
    if (handle) {
      lastProjectFileHandle = handle;
      saveLastFileHandleToDB(handle);
    }
    return handle;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (hadStartIn) {
      currentProjectFileHandle = null;
      void clearLastFileHandleFromDB();
    } else if (error?.name === "PickerBlockedError" && hadActivationAtStart) {
      fsPickerBlockedInSession = true;
    }
    throw error;
  }
}

async function saveProjectPickerDialog(suggestedName) {
  const options = {
    id: PROJECT_PICKER_ID,
    suggestedName,
    types: [
      {
        description: "Local PPT 파일 (*.txt)",
        accept: { "text/plain": [".txt"] }
      }
    ],
    excludeAcceptAllOption: false
  };
  const startIn = currentProjectFileHandle || lastProjectFileHandle;
  const hadStartIn = Boolean(startIn && typeof startIn === "object");
  if (hadStartIn) options.startIn = startIn;
  const hadActivationAtStart = (typeof navigator !== "undefined" && navigator.userActivation) ? navigator.userActivation.isActive : true;

  try {
    const handle = await runPickerWithBlockDetection(() => window.showSaveFilePicker(options));
    if (handle) {
      lastProjectFileHandle = handle;
      saveLastFileHandleToDB(handle);
    }
    return handle;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (hadStartIn) {
      currentProjectFileHandle = null;
      void clearLastFileHandleFromDB();
    } else if (error?.name === "PickerBlockedError" && hadActivationAtStart) {
      fsPickerBlockedInSession = true;
    }
    throw error;
  }
}

async function postLocalFsJson(endpoint, payload) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Local-Ppt-Client": "1"
    },
    body: JSON.stringify(payload || {})
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function openProjectViaServerDialog() {
  let res;
  let data;
  try {
    ({ res, data } = await postLocalFsJson("/api/fs/open", {
      initialDir: currentFolderPath || ""
    }));
  } catch (networkErr) {
    console.warn("openProjectViaServerDialog network error:", networkErr);
    hasLocalFsApi = false;
    alertLocalServerRequired("txt 불러오기");
    return null;
  }

  if (res.status === 404 || res.status === 405) {
    hasLocalFsApi = false;
    alertLocalServerRequired("txt 불러오기");
    return null;
  }
  if (res.status === 409) {
    window.alert(data.error || "이미 파일 선택 창이 열려 있습니다. 작업 표시줄이나 브라우저 뒤의 파일 창을 확인해 주세요.");
    return null;
  }

  try {
    if (!res.ok) {
      throw new Error(data.error || "파일 열기 대화상자를 실행할 수 없습니다.");
    }
    if (data.cancelled) return null;
    if (!data.ok) {
      throw new Error(data.error || "선택된 파일을 읽지 못했습니다.");
    }
    hasLocalFsApi = true;
    const virtualFile = {
      name: data.fileName || "local-ppt.txt",
      text: async () => String(data.content ?? "")
    };
    await loadProjectFile(virtualFile, null, {
      filePath: data.filePath,
      folderPath: data.folderPath
    });
    return data;
  } catch (error) {
    window.alert(`파일을 불러올 수 없습니다.\n${error.message}`);
    return null;
  }
}

function alertLocalServerRequired(actionLabel = "저장") {
  const isFileProtocol = typeof window !== "undefined" && window.location?.protocol === "file:";
  if (typeof window !== "undefined" && typeof window.alert === "function") {
    if (isFileProtocol) {
      window.alert(
        `현재 index.html을 파일(file://)로 직접 열어 '${actionLabel}' 기능을 사용할 수 없습니다.\n\n` +
        "브라우저 보안 정책상 file:// 경로에서는 기존 .txt 파일 덮어쓰기나 저장 폴더 선택창을 열 수 없으며, 다운로드 폴더로만 내려받아집니다.\n\n" +
        "해결 방법:\n" +
        "• 프로젝트 폴더의 'start-local-ppt.cmd'를 더블클릭해 http://127.0.0.1:8765/ 주소로 실행한 뒤 이용해 주세요."
      );
    } else {
      window.alert(
        `로컬 파일 서버(server.js)에 연결할 수 없어 '${actionLabel}' 작업을 실행할 수 없습니다.\n\n` +
        "• 현재 브라우저 창은 닫거나 새로고침하지 마세요.\n" +
        "• 프로젝트 폴더의 'start-local-ppt.cmd'를 한 번 더블클릭해 서버를 실행(또는 갱신)한 뒤 다시 버튼을 누르시면 정상 작동합니다."
      );
    }
  }
  return false;
}

async function saveProjectAsViaServerDialog(defaultName) {
  let res;
  let data;
  try {
    ({ res, data } = await postLocalFsJson("/api/fs/save-as", {
      suggestedName: defaultName,
      initialDir: currentFolderPath || "",
      content: serializeProject()
    }));
  } catch (networkErr) {
    console.warn("saveProjectAsViaServerDialog network error:", networkErr);
    hasLocalFsApi = false;
    return alertLocalServerRequired("다른 이름 txt로 저장");
  }

  if (res.status === 404 || res.status === 405) {
    hasLocalFsApi = false;
    return alertLocalServerRequired("다른 이름 txt로 저장");
  }
  if (res.status === 409) {
    window.alert(data.error || "이미 파일 선택 창이 열려 있습니다. 작업 표시줄이나 브라우저 뒤의 파일 창을 확인해 주세요.");
    return false;
  }
  if (!res.ok) {
    throw new Error(data.error || "파일 저장 대화상자를 실행할 수 없습니다.");
  }
  if (data.cancelled) return false;
  if (!data.ok) {
    throw new Error(data.error || "파일을 저장하지 못했습니다.");
  }

  hasLocalFsApi = true;
  currentProjectFileHandle = null;
  currentServerFilePath = data.filePath || "";
  currentProjectFileName = data.fileName || defaultName;
  rememberHtmlScriptTrustAfterSave(currentServerFilePath);
  if (data.folderPath) currentFolderPath = data.folderPath;
  document.title = `Local PPT 2 — ${currentProjectFileName}`;
  updateFilePathDisplay();
  return true;
}

async function saveProjectDirectViaServer(filePath) {
  try {
    const { res, data } = await postLocalFsJson("/api/fs/save-direct", {
      filePath,
      content: serializeProject()
    });
    if (res.status === 404 || res.status === 405) {
      hasLocalFsApi = false;
      return { ok: false, reason: "server-unavailable" };
    }
    if (res.status === 409 || data.needSaveAs) {
      return { ok: false, reason: "need-save-as" };
    }
    if (!res.ok || !data.ok) {
      return { ok: false, reason: "error", message: data.error || "파일을 저장하지 못했습니다." };
    }
    hasLocalFsApi = true;
    currentServerFilePath = data.filePath || filePath;
    currentProjectFileName = data.fileName || currentProjectFileName;
    rememberHtmlScriptTrustAfterSave(currentServerFilePath);
    if (data.folderPath) currentFolderPath = data.folderPath;
    document.title = `Local PPT 2 — ${currentProjectFileName}`;
    updateFilePathDisplay();
    return { ok: true };
  } catch (error) {
    console.warn("saveProjectDirectViaServer failed:", error);
    hasLocalFsApi = false;
    return { ok: false, reason: "server-unavailable" };
  }
}

async function saveProjectAs() {
  const defaultName = getDefaultSaveProjectName();
  if (canUseNativeFileSystemPicker() && window.showSaveFilePicker) {
    try {
      const handle = await saveProjectPickerDialog(defaultName);
      await writeProjectToHandle(handle);
      return true;
    } catch (error) {
      if (error?.name === "AbortError") return false;
      if (
        error?.name === "PickerBlockedError" ||
        ["SecurityError", "NotSupportedError", "NotAllowedError", "TypeError", "InvalidStateError", "NotFoundError"].includes(error?.name)
      ) {
        if (hasLocalFsApi || isHttpOrigin()) return await saveProjectAsViaServerDialog(defaultName);
        return alertLocalServerRequired("다른 이름 txt로 저장");
      }
      window.alert(`파일을 저장할 수 없습니다.\n${error.message}`);
      return false;
    }
  }
  if (hasLocalFsApi || isHttpOrigin()) {
    try {
      return await saveProjectAsViaServerDialog(defaultName);
    } catch (error) {
      window.alert(`파일을 저장할 수 없습니다.\n${error.message}`);
      return false;
    }
  }
  return alertLocalServerRequired("다른 이름 txt로 저장");
}

async function saveCurrentProject() {
  const btn = $("#saveProjectButton");
  const originalText = btn ? btn.textContent : "txt에 저장";

  if (btn) {
    btn.classList.add("is-saving");
    btn.textContent = "💾 저장 중...";
  }

  try {
    let saved = false;
    if (currentProjectFileHandle) {
      try {
        await writeProjectToHandle(currentProjectFileHandle);
        saved = true;
      } catch (handleError) {
        if (handleError.name === "AbortError") {
          if (btn) {
            btn.classList.remove("is-saving");
            btn.textContent = originalText;
          }
          return;
        }
        console.warn("기존 파일 핸들 저장 실패, 다른 이름으로 저장으로 전환합니다:", handleError);
        window.alert("현재 파일에 직접 쓰기 권한이 확인되지 않아 저장 폴더 선택 창을 엽니다.");
        currentProjectFileHandle = null;
        saved = await saveProjectAs();
      }
    } else if ((hasLocalFsApi || isHttpOrigin()) && currentServerFilePath) {
      const directRes = await saveProjectDirectViaServer(currentServerFilePath);
      if (directRes.ok) {
        saved = true;
      } else if (directRes.reason === "server-unavailable") {
        saved = alertLocalServerRequired("txt에 저장");
      } else if (directRes.reason === "need-save-as") {
        currentServerFilePath = "";
        saved = await saveProjectAs();
      } else {
        window.alert(`파일을 저장할 수 없습니다.\n${directRes.message || "알 수 없는 오류"}`);
        saved = false;
      }
    } else if (!canUseNativeFileSystemPicker() && !hasLocalFsApi && !isHttpOrigin()) {
      saved = alertLocalServerRequired("txt에 저장");
    } else {
      saved = await saveProjectAs();
    }

    if (saved) {
      triggerSaveSuccessEvent(currentProjectFileName);
    } else if (btn) {
      btn.classList.remove("is-saving");
      btn.textContent = originalText;
    }
  } catch (error) {
    if (btn) {
      btn.classList.remove("is-saving");
      btn.textContent = originalText;
    }
    if (error.name !== "AbortError") window.alert(`파일을 저장할 수 없습니다.\n${error.message}`);
  }
}

function triggerSaveSuccessEvent(filename = currentProjectFileName) {
  const btn = $("#saveProjectButton");
  if (btn) {
    btn.classList.remove("is-saving");
    btn.classList.add("is-saved", "save-success-pulse");
    btn.textContent = "✅ 저장 완료!";
    setTimeout(() => {
      btn.classList.remove("is-saved", "save-success-pulse");
      btn.textContent = "txt에 저장";
    }, 1800);
  }

  showSaveToast(`💾 저장 완료! 파일이 성공적으로 저장되었습니다. (${filename})`);
}

async function saveProjectAsNew() {
  const btn = $("#saveProjectAsButton");
  const originalText = btn ? btn.textContent : "다른 이름 txt로 저장";

  if (btn) {
    btn.classList.add("is-saving");
    btn.textContent = "💾 저장 중...";
  }

  try {
    const saved = await saveProjectAs();
    if (saved) {
      triggerSaveAsSuccessEvent(currentProjectFileName);
    } else if (btn) {
      btn.classList.remove("is-saving");
      btn.textContent = originalText;
    }
  } catch (error) {
    if (btn) {
      btn.classList.remove("is-saving");
      btn.textContent = originalText;
    }
    if (error.name !== "AbortError") window.alert(`파일을 저장할 수 없습니다.\n${error.message}`);
  }
}

function triggerSaveAsSuccessEvent(filename = currentProjectFileName) {
  const btn = $("#saveProjectAsButton");
  if (btn) {
    btn.classList.remove("is-saving");
    btn.classList.add("is-saved", "save-success-pulse");
    btn.textContent = "✅ 저장 완료!";
    setTimeout(() => {
      btn.classList.remove("is-saved", "save-success-pulse");
      btn.textContent = "다른 이름 txt로 저장";
    }, 1800);
  }

  showSaveToast(`💾 다른 이름으로 저장 완료! (${filename})`);
}

function showSaveToast(message) {
  let toast = document.querySelector(".save-toast-notification");
  if (toast) toast.remove();

  toast = document.createElement("div");
  toast.className = "save-toast-notification";
  const toastText = document.createElement("span");
  toastText.textContent = String(message ?? "");
  toast.append(toastText);
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("is-hiding");
    setTimeout(() => toast.remove(), 300);
  }, 2200);
}

function openFallbackProjectFileInput() {
  const input = $("#projectFileInput");
  if (!input) {
    window.alert("파일 선택 입력란을 찾을 수 없습니다. 페이지를 새로고침한 뒤 다시 시도하세요.");
    return false;
  }
  input.value = "";
  input.click();
  return true;
}

async function pickAndLoadProjectFileViaNativePicker() {
  try {
    const handle = await openProjectPickerDialog();
    if (!handle) return;
    await loadProjectFile(await handle.getFile(), handle);
  } catch (error) {
    if (error?.name === "AbortError") return;
    console.warn("showOpenFilePicker failed:", error);
    fsPickerBlockedInSession = true;
    if (hasLocalFsApi || isHttpOrigin()) {
      await openProjectViaServerDialog();
      return;
    }
    const canClickInputNow = (typeof navigator !== "undefined" && navigator.userActivation) ? navigator.userActivation.isActive : true;
    if (canClickInputNow && openFallbackProjectFileInput()) {
      return;
    }
    showSaveToast("⚠️ 브라우저 권한 제한으로 기본 열기 모드로 전환했습니다. 'txt 불러오기'를 한 번 더 눌러주세요.");
  }
}

function pickAndLoadProjectFile() {
  if (canUseNativeFileSystemPicker() && window.showOpenFilePicker) {
    void pickAndLoadProjectFileViaNativePicker();
    return;
  }
  if (hasLocalFsApi || isHttpOrigin()) {
    void openProjectViaServerDialog();
    return;
  }
  openFallbackProjectFileInput();
}

$("#loadProjectButton").addEventListener("click", () => {
  pickAndLoadProjectFile();
});

$("#projectFileInput").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) void loadProjectFile(file);
});

// 전역 파일 드래그 앤 드롭으로 .txt / .json 프로젝트 불러오기 지원
window.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types && Array.from(event.dataTransfer.types).includes("Files")) {
    event.preventDefault();
  }
});

window.addEventListener("drop", async (event) => {
  const files = Array.from(event.dataTransfer?.files || []);
  const fileItems = Array.from(event.dataTransfer?.items || []).filter((item) => item.kind === "file");
  const projectIndex = files.findIndex((f) => {
    const name = (f.name || "").toLowerCase();
    return name.endsWith(".txt") || name.endsWith(".json");
  });
  if (projectIndex < 0) return;

  const projectFile = files[projectIndex];
  const matchingItem = fileItems[projectIndex];
  event.preventDefault();
  event.stopPropagation();

  const canTryHandle = typeof window !== "undefined" && window.location?.protocol !== "file:";
  const handlePromise = (canTryHandle && matchingItem && typeof matchingItem.getAsFileSystemHandle === "function")
    ? matchingItem.getAsFileSystemHandle().catch(() => null)
    : null;

  let handle = null;
  if (handlePromise) {
    const resolvedHandle = await handlePromise;
    if (resolvedHandle && resolvedHandle.kind === "file" && /\.(txt|json)$/i.test(resolvedHandle.name || "")) {
      handle = resolvedHandle;
    }
  }

  const fileToLoad = handle ? await handle.getFile().catch(() => projectFile) : projectFile;
  await loadProjectFile(fileToLoad, handle);
});

$("#saveProjectButton")?.addEventListener("click", saveCurrentProject);
$("#saveProjectAsButton")?.addEventListener("click", saveProjectAsNew);

$("#designSelect")?.addEventListener("change", (event) => {
  if (currentPage()?.type !== "cover") return;
  snapshot();
  state.design = event.target.value;
  state.customPalette = null;
  state.customColorSlots = null;
  render();
});

$("#resetPaletteButton")?.addEventListener("click", () => {
  snapshot();
  state.customPalette = null;
  state.customColorSlots = null;
  render();
});

[1, 2, 3].forEach((index) => {
  const picker = $(`#colorPicker${index}`);
  const hexInput = $(`#colorHex${index}`);

  picker?.addEventListener("input", (event) => {
    const current = [...getCurrentPalette()];
    current[index - 1] = event.target.value;
    state.customPalette = current;
    render();
  });
  picker?.addEventListener("change", () => snapshot());

  hexInput?.addEventListener("input", (event) => {
    let hex = event.target.value.trim();
    if (!hex.startsWith("#")) hex = "#" + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      const current = [...getCurrentPalette()];
      current[index - 1] = hex;
      state.customPalette = current;
      render();
    }
  });
  hexInput?.addEventListener("change", (event) => {
    let hex = event.target.value.trim();
    if (!hex.startsWith("#")) hex = "#" + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      snapshot();
      const current = [...getCurrentPalette()];
      current[index - 1] = hex;
      state.customPalette = current;
      render();
    } else {
      event.target.value = getCurrentPalette()[index - 1];
    }
  });
});

["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
  const textInput = $(`#overlayText_${pos}`);
  const sizeSelect = $(`#overlaySize_${pos}`);
  const weightSelect = $(`#overlayWeight_${pos}`);

  textInput?.addEventListener("input", (event) => {
    if (!state.fixedOverlays[pos]) state.fixedOverlays[pos] = { text: "", size: "13px", weight: "700" };
    state.fixedOverlays[pos].text = event.target.value;
    renderStage();
  });
  textInput?.addEventListener("change", () => snapshot());

  sizeSelect?.addEventListener("change", (event) => {
    if (!state.fixedOverlays[pos]) state.fixedOverlays[pos] = { text: "", size: "13px", weight: "700" };
    snapshot();
    state.fixedOverlays[pos].size = event.target.value;
    renderStage();
  });

  weightSelect?.addEventListener("change", (event) => {
    if (!state.fixedOverlays[pos]) state.fixedOverlays[pos] = { text: "", size: "13px", weight: "700" };
    snapshot();
    state.fixedOverlays[pos].weight = event.target.value;
    renderStage();
  });
});

$("#unifiedTemplateContainer")?.addEventListener("click", (event) => {
  const btnText = event.target.closest("[data-template-id]");
  const btnLayout = event.target.closest("[data-layout-variant]");
  const btnDiagram = event.target.closest("[data-diagram-variant]");
  const btnChart = event.target.closest("[data-chart-variant]");

  const page = currentPage();
  if (page.type !== "content") return;

  if (btnText) {
    snapshot();
    const templateId = btnText.dataset.templateId;
    if (templateId === "bullet") {
      applyBulletTemplatePreservingContent(page);
    } else if (templateId === "mindmap") {
      applyMindmapTemplatePreservingContent(page);
    } else {
      buildTemplate(page, templateId);
    }
    state.selectedIds.clear();
    hideTextToolbar();
    render();
    return;
  }
  if (btnLayout) {
    snapshot();
    changeLayoutVariantPreservingContent(page, btnLayout.dataset.layoutVariant);
    state.selectedIds.clear();
    hideTextToolbar();
    render();
    return;
  }
  if (btnDiagram) {
    snapshot();
    changeDiagramVariantPreservingContent(page, btnDiagram.dataset.diagramVariant);
    state.selectedIds.clear();
    hideTextToolbar();
    render();
    return;
  }
  if (btnChart) {
    snapshot();
    changeChartVariantPreservingContent(page, btnChart.dataset.chartVariant);
    state.selectedIds.clear();
    hideTextToolbar();
    render();
    return;
  }
});

$("#templateSectionToggle")?.addEventListener("click", () => {
  const toggleBtn = $("#templateSectionToggle");
  const container = $("#unifiedTemplateContainer");
  if (!toggleBtn || !container) return;
  const isExpanded = toggleBtn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  toggleBtn.setAttribute("aria-expanded", String(nextExpanded));
  container.hidden = !nextExpanded;
});

// 배경음악 (BGM) 아코디언 및 컨트롤 이벤트 바인딩
$("#bgmSectionToggle")?.addEventListener("click", () => {
  const toggleBtn = $("#bgmSectionToggle");
  const body = $("#bgmSectionBody");
  if (!toggleBtn || !body) return;
  const nextExpanded = toggleBtn.getAttribute("aria-expanded") !== "true";
  toggleBtn.setAttribute("aria-expanded", String(nextExpanded));
  body.hidden = !nextExpanded;
});

async function handleBgmFileSelection(scope, file) {
  if (!file) return;
  try {
    await validateMp3File(file);
    const prevCfg = scope === "slide" ? currentPage()?.bgm : state.bgm;
    const projectedBytes = getTotalReferencedAudioBytes(prevCfg?.assetId || null) + file.size;
    if (projectedBytes > MAX_TOTAL_BGM_BYTES) {
      throw new Error(`프로젝트 내 MP3 합산 용량이 권장 한도(${formatBytes(MAX_TOTAL_BGM_BYTES)})를 초과합니다.`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    const assetId = `bgm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    registerAudioAsset({
      id: assetId,
      fileName: file.name,
      mimeType: "audio/mpeg",
      size: file.size,
      dataUrl
    });

    snapshot();
    if (scope === "slide") {
      const page = currentPage();
      if (!page) return;
      page.bgm = {
        assetId,
        fileName: file.name,
        size: file.size,
        volume: page.bgm?.volume ?? 0.85,
        loop: page.bgm?.loop !== false,
        enabled: true,
        muteGlobal: Boolean(page.bgm?.muteGlobal)
      };
      showSaveToast(`🎵 슬라이드 배경음악 추가: ${file.name}`);
    } else {
      state.bgm = {
        assetId,
        fileName: file.name,
        size: file.size,
        volume: state.bgm?.volume ?? 0.7,
        loop: state.bgm?.loop !== false,
        enabled: true
      };
      showSaveToast(`🎼 전체 배경음악 추가: ${file.name}`);
    }

    if (presenterWindowRef && !presenterWindowRef.closed) {
      pushAudioAssetToPresenter(assetId);
    }
    bgmController.stopPreview();
    render();
  } catch (err) {
    window.alert(`배경음악을 추가할 수 없습니다.\n${err.message}`);
  }
}

$("#globalBgmUploadBtn")?.addEventListener("click", () => {
  const input = $("#globalBgmInput");
  if (input) {
    input.value = "";
    input.click();
  }
});
$("#globalBgmInput")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) void handleBgmFileSelection("global", file);
  e.target.value = "";
});
$("#globalBgmPreviewBtn")?.addEventListener("click", () => bgmController.togglePreview("global"));
$("#globalBgmRemoveBtn")?.addEventListener("click", () => {
  if (!state.bgm) return;
  snapshot();
  bgmController.stopPreview();
  state.bgm = null;
  render();
  showSaveToast("🗑️ 전체 배경음악이 제거되었습니다.");
});
$("#globalBgmVolume")?.addEventListener("input", (e) => {
  const pct = clamp(0, Number(e.target.value) || 0, 100);
  const valEl = $("#globalBgmVolumeVal");
  if (valEl) valEl.textContent = `${pct}%`;
  if (state.bgm) {
    state.bgm.volume = pct / 100;
    if (bgmController.previewScope === "global" && bgmController.previewAudio) {
      bgmController.previewAudio.volume = state.bgm.volume;
    }
  }
});
$("#globalBgmVolume")?.addEventListener("change", (e) => {
  if (!state.bgm) return;
  const pct = clamp(0, Number(e.target.value) || 0, 100);
  snapshot();
  state.bgm.volume = pct / 100;
  render();
});
$("#globalBgmLoop")?.addEventListener("change", (e) => {
  if (!state.bgm) return;
  snapshot();
  state.bgm.loop = Boolean(e.target.checked);
  if (bgmController.previewScope === "global" && bgmController.previewAudio) {
    bgmController.previewAudio.loop = state.bgm.loop;
  }
  render();
});
$("#globalBgmEnabled")?.addEventListener("change", (e) => {
  if (!state.bgm) return;
  snapshot();
  state.bgm.enabled = Boolean(e.target.checked);
  render();
});

$("#slideBgmUploadBtn")?.addEventListener("click", () => {
  const input = $("#slideBgmInput");
  if (input) {
    input.value = "";
    input.click();
  }
});
$("#slideBgmInput")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) void handleBgmFileSelection("slide", file);
  e.target.value = "";
});
$("#slideBgmPreviewBtn")?.addEventListener("click", () => bgmController.togglePreview("slide"));
$("#slideBgmRemoveBtn")?.addEventListener("click", () => {
  const page = currentPage();
  if (!page?.bgm) return;
  snapshot();
  bgmController.stopPreview();
  if (page.bgm.muteGlobal) {
    page.bgm = { assetId: "", fileName: "", size: 0, volume: 0.85, loop: true, enabled: true, muteGlobal: true };
  } else {
    delete page.bgm;
  }
  render();
  showSaveToast("🗑️ 현재 슬라이드 배경음악이 제거되었습니다.");
});
$("#slideBgmVolume")?.addEventListener("input", (e) => {
  const page = currentPage();
  const pct = clamp(0, Number(e.target.value) || 0, 100);
  const valEl = $("#slideBgmVolumeVal");
  if (valEl) valEl.textContent = `${pct}%`;
  if (page?.bgm) {
    page.bgm.volume = pct / 100;
    if (bgmController.previewScope === "slide" && bgmController.previewAudio) {
      bgmController.previewAudio.volume = page.bgm.volume;
    }
  }
});
$("#slideBgmVolume")?.addEventListener("change", (e) => {
  const page = currentPage();
  if (!page?.bgm) return;
  const pct = clamp(0, Number(e.target.value) || 0, 100);
  snapshot();
  page.bgm.volume = pct / 100;
  render();
});
$("#slideBgmLoop")?.addEventListener("change", (e) => {
  const page = currentPage();
  if (!page?.bgm) return;
  snapshot();
  page.bgm.loop = Boolean(e.target.checked);
  if (bgmController.previewScope === "slide" && bgmController.previewAudio) {
    bgmController.previewAudio.loop = page.bgm.loop;
  }
  render();
});
$("#slideBgmEnabled")?.addEventListener("change", (e) => {
  const page = currentPage();
  if (!page?.bgm) return;
  snapshot();
  page.bgm.enabled = Boolean(e.target.checked);
  render();
});
$("#slideBgmMuteGlobal")?.addEventListener("change", (e) => {
  const page = currentPage();
  if (!page) return;
  snapshot();
  const checked = Boolean(e.target.checked);
  if (checked) {
    page.bgm = page.bgm
      ? { ...page.bgm, muteGlobal: true }
      : { assetId: "", fileName: "", size: 0, volume: 0.85, loop: true, enabled: true, muteGlobal: true };
  } else if (page.bgm) {
    if (page.bgm.assetId) {
      page.bgm.muteGlobal = false;
    } else {
      delete page.bgm;
    }
  }
  render();
});

$("#goHomeButton")?.addEventListener("click", () => {
  bgmController.stopPreview();
});

const categoryToggles = [
  { toggle: "#catToggle_text", grid: "#catGrid_text" },
  { toggle: "#catToggle_card", grid: "#catGrid_card" },
  { toggle: "#catToggle_compare", grid: "#catGrid_compare" },
  { toggle: "#catToggle_diagram", grid: "#catGrid_diagram" },
  { toggle: "#catToggle_chart", grid: "#catChartPanel" },
  { toggle: "#catToggle_image", grid: "#catGrid_image" }
];

$("#chartCategoryTabs")?.addEventListener("click", (event) => {
  const tabBtn = event.target.closest("[data-chart-tab]");
  if (!tabBtn) return;
  activeChartTab = tabBtn.dataset.chartTab || "progress";
  renderChartCategoryGrid();
  const page = currentPage();
  if (page) {
    document.querySelectorAll("[data-chart-variant]").forEach((button) => {
      const selected = page.template === "object" && page.objectCategory === "chart" && button.dataset.chartVariant === page.variant;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    document.querySelectorAll("#catGrid_chart [data-layout-variant]").forEach((button) => {
      const selected = page.template === "object" && page.objectCategory === "layout" && button.dataset.layoutVariant === page.variant;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }
});

categoryToggles.forEach(({ toggle, grid }) => {
  $(toggle)?.addEventListener("click", () => {
    categoryToggles.forEach(({ toggle: t, grid: g }) => {
      const isTarget = t === toggle;
      const toggleEl = $(t);
      const gridEl = $(g);
      if (toggleEl && gridEl) {
        const expand = isTarget ? gridEl.hidden : false;
        gridEl.hidden = !expand;
        toggleEl.setAttribute("aria-expanded", String(expand));
      }
    });
  });
});

$("#addPageButton").addEventListener("click", () => {
  snapshot();
  const newPage = createContentPage();
  const hasValidSelection = typeof state.currentPageIndex === "number" &&
    state.currentPageIndex >= 0 &&
    state.currentPageIndex < state.pages.length;

  if (hasValidSelection) {
    const insertIndex = state.currentPageIndex + 1;
    state.pages.splice(insertIndex, 0, newPage);
    state.currentPageIndex = insertIndex;
  } else {
    state.pages.push(newPage);
    state.currentPageIndex = state.pages.length - 1;
  }
  state.selectedPageIndices = new Set([state.currentPageIndex]);
  state.pageSelectionAnchor = state.currentPageIndex;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
});

function parseHtmlToSlideObjects(htmlString, applyThemeColors = true) {
  if (!htmlString || !htmlString.trim()) return [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, "text/html");

  // 1. Remove non-visual & script/style tags to prevent code leakage
  doc.querySelectorAll("script, style, link, meta, noscript, iframe, svg").forEach(el => el.remove());

  const body = doc.body;
  if (!body) return [];

  const objects = [];

  // 2. Smart Title Extraction
  let titleText = "";
  const headTitle = doc.querySelector("head title")?.textContent?.trim();
  const titleEl = body.querySelector("h1, h2, .title, .header-title, header h1, header h2, .heading");

  if (titleEl && titleEl.textContent.trim()) {
    titleText = titleEl.textContent.trim();
    titleEl.remove();
  } else if (headTitle && headTitle !== "Document" && headTitle.length < 80) {
    titleText = headTitle;
  } else {
    const firstH = body.querySelector("h3, h4, strong");
    if (firstH && firstH.textContent.trim() && firstH.textContent.trim().length < 60) {
      titleText = firstH.textContent.trim();
      firstH.remove();
    }
  }

  // Only create title object if a valid title was found
  if (titleText) {
    const titleObj = createTextObject("page-title", titleText, 7, 6, 86, 15, { textAlign: "left" });
    if (!applyThemeColors && titleEl && titleEl.style?.color) {
      titleObj.textColor = titleEl.style.color;
    }
    objects.push(titleObj);
  }

  const startY = titleText ? 24 : 10;

  // 3. Card / Box / Section Grid Detection
  const cardElements = Array.from(body.querySelectorAll(".card, .box, .item, .card-item, article, section, fieldset")).filter(el => {
    const text = el.textContent.trim();
    return text.length > 0 && !el.querySelector(".card, .box, article, section");
  });

  if (cardElements.length >= 1) {
    const count = Math.min(cardElements.length, 6);
    const availableW = 86;
    const gap = count > 3 ? 2 : 3;
    const cardW = (availableW - (count - 1) * gap) / count;
    const cardH = titleText ? 62 : 76;

    cardElements.slice(0, count).forEach((cardEl, idx) => {
      const x = 7 + idx * (cardW + gap);
      const h3El = cardEl.querySelector("h2, h3, h4, h5, strong, .card-title, header");
      const cardTitleText = h3El ? h3El.textContent.trim() : (cardEl.dataset.title || `항목 ${idx + 1}`);
      if (h3El) h3El.remove();

      const textNodes = Array.from(cardEl.querySelectorAll("p, li, span, td, div"))
        .map(el => el.textContent.trim())
        .filter(t => t.length > 0);

      const uniqueText = textNodes.length > 0 ? Array.from(new Set(textNodes)).join("\n") : cardEl.textContent.trim();
      const fullCardText = cardTitleText ? (uniqueText && uniqueText !== cardTitleText ? `${cardTitleText}\n${uniqueText}` : cardTitleText) : uniqueText;

      const extra = {
        item: true,
        sequence: idx,
        textAlign: "left"
      };

      if (!applyThemeColors) {
        if (cardEl.style?.backgroundColor) extra.bgColor = cardEl.style.backgroundColor;
        if (cardEl.style?.color) extra.textColor = cardEl.style.color;
        if (cardEl.style?.borderColor) extra.borderColor = cardEl.style.borderColor;
      }

      objects.push(createTextObject("card-title", fullCardText, x, startY, cardW, cardH, extra));
    });
  } else {
    // 4. General Block Element Parsing with Dynamic Spacing
    const blockElements = Array.from(body.children).filter(el => {
      return el.textContent.trim().length > 0 || el.querySelector("img");
    });

    if (blockElements.length === 0) {
      const rawText = body.textContent.trim();
      if (rawText) {
        objects.push(createTextObject("bullet-item", rawText, 10, startY, 80, 50, { item: true, textAlign: "left" }));
      }
    } else {
      let currentY = startY;

      blockElements.forEach((el) => {
        if (currentY > 84) return;

        const tagName = el.tagName.toLowerCase();

        // Image Tag
        if (tagName === "img" || el.querySelector("img")) {
          const imgEl = tagName === "img" ? el : el.querySelector("img");
          const src = imgEl.getAttribute("src") || "";
          if (src) {
            objects.push({
              id: createId("image"),
              type: "image",
              role: "image-object",
              src: src,
              x: 10,
              y: currentY,
              w: 42,
              h: 30,
              objectFit: "contain"
            });
            currentY += 34;
            return;
          }
        }

        // List Tags
        if (tagName === "ul" || tagName === "ol") {
          const listItems = Array.from(el.querySelectorAll("li"))
            .map(li => li.textContent.trim())
            .filter(t => t.length > 0);

          listItems.forEach((itemText) => {
            if (currentY > 84) return;
            const lineCount = Math.ceil(itemText.length / 45);
            const boxH = Math.max(8, lineCount * 7);
            objects.push(createTextObject("bullet-item", itemText, 10, currentY, 80, boxH, { item: true, bulletLevel: 1, textAlign: "left" }));
            currentY += boxH + 3;
          });
        }
        // Table Tag
        else if (tagName === "table") {
          const rows = Array.from(el.querySelectorAll("tr"));
          const rowTexts = rows
            .map(r => Array.from(r.querySelectorAll("th, td")).map(c => c.textContent.trim()).join("  |  "))
            .filter(t => t.length > 0);
          const tableText = rowTexts.join("\n");
          const boxH = Math.min(45, rows.length * 8 + 6);
          objects.push(createTextObject("free-text", tableText, 10, currentY, 80, boxH, { item: true, textAlign: "left" }));
          currentY += boxH + 4;
        }
        // Paragraph / Heading / Generic Block
        else {
          const text = el.textContent.trim();
          if (text) {
            const lineCount = Math.ceil(text.length / 50);
            const boxH = Math.max(9, lineCount * 7.5);
            const isHeading = ["h3", "h4", "h5", "h6"].includes(tagName);

            const extra = {
              item: true,
              textAlign: "left"
            };

            if (isHeading) {
              extra.bulletLevel = 0;
              if (!applyThemeColors && el.style?.color) extra.textColor = el.style.color;
            } else {
              extra.bulletLevel = 1;
            }

            objects.push(createTextObject(isHeading ? "card-title" : "bullet-item", text, 10, currentY, 80, boxH, extra));
            currentY += boxH + 3;
          }
        }
      });
    }
  }

  // Fallback if no objects created
  if (objects.length === 0 && body.textContent.trim()) {
    objects.push(createTextObject("bullet-item", body.textContent.trim(), 10, 20, 80, 50, { item: true }));
  }

  return objects;
}

// HTML Import Modal handlers
$("#openHtmlImportButton")?.addEventListener("click", () => {
  const modal = $("#htmlImportModal");
  if (!modal) return;
  modal.hidden = false;
  const textarea = $("#htmlImportText");
  if (textarea) textarea.focus();
  const statusEl = $("#htmlImportStatus");
  if (statusEl) statusEl.textContent = "";
});

$("#cancelHtmlImportButton")?.addEventListener("click", () => {
  const modal = $("#htmlImportModal");
  if (modal) modal.hidden = true;
});

// File upload handler for HTML file
$("#htmlFileInput")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    const text = event.target.result;
    const textarea = $("#htmlImportText");
    if (textarea) textarea.value = text;
    const statusEl = $("#htmlImportStatus");
    if (statusEl) statusEl.textContent = `📂 파일 '${file.name}'을(를) 불러왔습니다.`;
  };
  reader.readAsText(file);
});

// Confirm HTML Import
$("#confirmHtmlImportButton")?.addEventListener("click", () => {
  const htmlText = $("#htmlImportText")?.value || "";
  const selectedMode = document.querySelector('input[name="htmlImportMode"]:checked')?.value || "raw-layout";
  const statusEl = $("#htmlImportStatus");

  if (!htmlText.trim()) {
    if (statusEl) statusEl.textContent = "⚠️ HTML 코드를 입력하거나 파일을 선택해 주세요.";
    return;
  }

  if (selectedMode === "raw-layout") {
    // Mode A: 100% Visual Render & Interactive JS Execution (Sanitize unsafe iframes/meta only)
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, "text/html");
    doc.querySelectorAll("iframe, noscript").forEach(el => el.remove());

    // Preserve full <head> styles, links, and scripts with viewport fit override
    let headHtml = `<style>
      html, body, .app, .frame {
        width: 100% !important;
        height: 100% !important;
        max-width: 100% !important;
        max-height: 100% !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
      }
      ::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
      * { scrollbar-width: none !important; -ms-overflow-style: none !important; }
    </style>\n`;
    doc.head.querySelectorAll("style, script, link").forEach(el => {
      headHtml += el.outerHTML + "\n";
    });

    const sanitizedHtml = headHtml + (doc.body.innerHTML || htmlText);

    snapshot();
    const newPage = createContentPage();
    newPage.template = "html-custom";
    newPage.objects = [
      {
        id: createId("html-card"),
        type: "html-card",
        role: "html-container",
        htmlContent: sanitizedHtml,
        x: 0,
        y: 0,
        w: 100,
        h: 100
      }
    ];
    state.pages.push(newPage);
    state.currentPageIndex = state.pages.length - 1;
    state.selectedIds.clear();
    hideTextToolbar();
    render();
  } else {
    // Mode B: Convert to PPT objects
    const objects = parseHtmlToSlideObjects(htmlText, true);
    if (objects.length === 0) {
      if (statusEl) statusEl.textContent = "⚠️ HTML 코드에서 변환 가능한 유효한 요소를 찾지 못했습니다.";
      return;
    }

    snapshot();
    const newPage = createContentPage();
    newPage.objects = objects;
    state.pages.push(newPage);
    state.currentPageIndex = state.pages.length - 1;
    state.selectedIds.clear();
    hideTextToolbar();
    render();
  }

  const modal = $("#htmlImportModal");
  if (modal) modal.hidden = true;
  if ($("#htmlImportText")) $("#htmlImportText").value = "";
  if (statusEl) statusEl.textContent = "";
});

$("#addItemButton").addEventListener("click", addItem);
$("#removeItemButton").addEventListener("click", removeItem);
$("#addTableColButton")?.addEventListener("click", addTableColumn);
$("#removeTableColButton")?.addEventListener("click", removeTableColumn);
$("#bringToFrontBtn")?.addEventListener("click", bringToFrontSelectedObjects);
$("#bringForwardBtn")?.addEventListener("click", bringForwardSelectedObjects);
$("#sendBackwardBtn")?.addEventListener("click", sendBackwardSelectedObjects);
$("#sendToBackBtn")?.addEventListener("click", sendToBackSelectedObjects);
$("#addTimerObjectButton")?.addEventListener("click", addTimerObject);

$("#timerModeSelect")?.addEventListener("change", (event) => {
  const page = currentPage();
  const selectedTimer = page.objects.find((o) => state.selectedIds.has(o.id) && o.type === "timer");
  if (!selectedTimer) return;
  snapshot();
  selectedTimer.mode = event.target.value;
  selectedTimer.isRunning = false;
  if (selectedTimer.mode === "loop") {
    selectedTimer.remainingSeconds = selectedTimer.duration || 300;
    selectedTimer.currentRepeat = 1;
  } else {
    selectedTimer.elapsedSeconds = 0;
  }
  if ($("#timerRepeatLabel")) $("#timerRepeatLabel").hidden = (selectedTimer.mode === "stopwatch");
  renderStage();
});

$("#timerRepeatInput")?.addEventListener("change", (event) => {
  const page = currentPage();
  const selectedTimer = page.objects.find((o) => state.selectedIds.has(o.id) && o.type === "timer");
  if (!selectedTimer) return;
  snapshot();
  const val = Math.max(1, Number(event.target.value) || 1);
  selectedTimer.repeatCount = val;
  selectedTimer.currentRepeat = 1;
  renderStage();
});

document.querySelectorAll(".timer-preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const sec = Number(btn.dataset.sec) || 300;
    const page = currentPage();
    const selectedTimer = page.objects.find((o) => state.selectedIds.has(o.id) && o.type === "timer");
    if (!selectedTimer) return;
    snapshot();
    selectedTimer.duration = sec;
    selectedTimer.remainingSeconds = sec;
    selectedTimer.currentRepeat = 1;
    selectedTimer.isRunning = false;
    renderStage();
  });
});
$("#tableAxisSelect").addEventListener("change", (event) => {
  tableManagementAxis = event.target.value;
  renderControls();
});
function resolveActiveTableObject() {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (selected?.type === "table") return selected;
  return page.objects.find((obj) => state.selectedIds.has(obj.id) && obj.type === "table") || null;
}

$("#tableCellBgColorInput")?.addEventListener("input", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  state.selectedIds.add(table.id);
  updateActiveTextStyle("bgColor", event.target.value);
  previewCustomColor("bg", event.target.value);
});
$("#tableCellBgColorInput")?.addEventListener("change", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  state.selectedIds.add(table.id);
  updateActiveTextStyle("bgColor", event.target.value);
  recordCustomColor("bg", event.target.value);
});
document.querySelectorAll(".table-cell-bg-swatch").forEach((btn) => {
  btn.addEventListener("click", () => {
    const color = btn.dataset.bgColor;
    const table = resolveActiveTableObject();
    if (!table || !color) return;
    state.selectedIds.add(table.id);
    if ($("#tableCellBgColorInput")) $("#tableCellBgColorInput").value = normalizeColor(color);
    updateActiveTextStyle("bgColor", color);
    recordCustomColor("bg", color);
  });
});
$("#tableCellTextColorInput")?.addEventListener("input", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  state.selectedIds.add(table.id);
  updateActiveTextStyle("textColor", event.target.value);
  previewCustomColor("text", event.target.value);
});
$("#tableCellTextColorInput")?.addEventListener("change", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  state.selectedIds.add(table.id);
  updateActiveTextStyle("textColor", event.target.value);
  recordCustomColor("text", event.target.value);
});
document.querySelectorAll(".table-cell-text-swatch").forEach((btn) => {
  btn.addEventListener("click", () => {
    const color = btn.dataset.textColor;
    const table = resolveActiveTableObject();
    if (!table || !color) return;
    state.selectedIds.add(table.id);
    if ($("#tableCellTextColorInput")) $("#tableCellTextColorInput").value = normalizeColor(color);
    updateActiveTextStyle("textColor", color);
    recordCustomColor("text", color);
  });
});

$("#tableColWidthInput")?.addEventListener("input", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  const selectedKeys = getSelectedTableCellKeys(table.id);
  const colIndices = selectedKeys.length > 0
    ? [...new Set(selectedKeys.map((k) => Number(k.split(",")[1])).filter((n) => !Number.isNaN(n)))]
    : [((state.selectedCell && state.selectedCell.objectId === table.id) ? state.selectedCell.columnIndex : 0)];
  const val = Number(event.target.value) || 10;
  snapshot();
  colIndices.forEach((colIdx) => setTableColumnWidth(table, colIdx, val));
  renderStage();
});
$("#tableRowHeightInput")?.addEventListener("input", (event) => {
  const table = resolveActiveTableObject();
  if (!table) return;
  const selectedKeys = getSelectedTableCellKeys(table.id);
  const rowIndices = selectedKeys.length > 0
    ? [...new Set(selectedKeys.map((k) => Number(k.split(",")[0])).filter((n) => !Number.isNaN(n)))]
    : [((state.selectedCell && state.selectedCell.objectId === table.id) ? state.selectedCell.rowIndex : 0)];
  const val = Number(event.target.value) || 30;
  snapshot();
  rowIndices.forEach((rowIdx) => setTableRowHeight(table, rowIdx, val));
  renderStage();
});
$("#resetCellStylesBtn")?.addEventListener("click", () => {
  const table = resolveActiveTableObject();
  if (!table) return;
  snapshot();
  const selectedKeys = getSelectedTableCellKeys(table.id);
  if (selectedKeys.length > 0 && table.cellStyles) {
    selectedKeys.forEach((k) => delete table.cellStyles[k]);
  } else {
    delete table.cellStyles;
  }
  renderControls();
  renderStage();
});
$("#equalRowHeightBtn")?.addEventListener("click", () => {
  equalizeTableRowHeights();
});
$("#equalColWidthBtn")?.addEventListener("click", () => {
  equalizeTableColWidths();
});
$("#toolbarEqualRowHeightBtn")?.addEventListener("click", () => {
  equalizeTableRowHeights();
});
$("#toolbarEqualColWidthBtn")?.addEventListener("click", () => {
  equalizeTableColWidths();
});
$("#resetTableSizesBtn")?.addEventListener("click", () => {
  const table = resolveActiveTableObject();
  if (!table) return;
  snapshot();
  const cols = table.cells?.[0]?.length || 1;
  const rows = table.cells?.length || 1;
  table.colWidths = Array(cols).fill(Math.round((100 / cols) * 100) / 100);
  table.rowHeights = Array(rows).fill(32);
  renderControls();
  renderStage();
  renderPages();
  showSaveToast("📐 표의 모든 행 높이와 열 너비를 균등하게 초기화했습니다.");
});
$("#mergeTableCellsBtn")?.addEventListener("click", () => {
  mergeSelectedTableCells();
});
$("#unmergeTableCellsBtn")?.addEventListener("click", () => {
  unmergeSelectedTableCells();
});
$("#toolbarMergeCellsBtn")?.addEventListener("click", () => {
  mergeSelectedTableCells();
});
$("#toolbarUnmergeCellsBtn")?.addEventListener("click", () => {
  unmergeSelectedTableCells();
});
$("#mergeCardsButton")?.addEventListener("click", () => {
  const table = resolveActiveTableObject();
  if (table && state.selectedIds.has(table.id)) {
    if (mergeSelectedTableCells(table) || unmergeSelectedTableCells(table)) return;
  }
  mergeSelectedCards();
});
$("#undoButton")?.addEventListener("click", () => undo());
$("#redoButton")?.addEventListener("click", () => redo());
updateUndoButton();

function hasPartialInlineSelection() {
  if (!activeEditingTextElement || !activeEditingTextElement.isConnected) return false;
  const sel = window.getSelection();
  const range = (sel && sel.rangeCount > 0 && !sel.isCollapsed && activeEditingTextElement.contains(sel.getRangeAt(0).commonAncestorContainer))
    ? sel.getRangeAt(0)
    : (savedSelectionRange && !savedSelectionRange.collapsed && activeEditingTextElement.contains(savedSelectionRange.commonAncestorContainer)
      ? savedSelectionRange
      : null);
  if (!range) return false;
  const selectedText = range.toString().replace(/\s+/g, "");
  const fullText = (activeEditingTextElement.innerText || "").replace(/\s+/g, "");
  return Boolean(selectedText && fullText && selectedText.length < fullText.length);
}

$("#textToolbar")?.addEventListener("mousedown", (event) => {
  if (activeEditingTextElement) {
    saveCurrentSelection();
    if (!["INPUT", "SELECT", "TEXTAREA", "LABEL"].includes(event.target.tagName)) {
      event.preventDefault();
    }
  }
});

$("#textColorInput")?.addEventListener("change", (event) => {
  const color = event.target.value;
  if (hasPartialInlineSelection()) {
    applyInlineColor(color);
  } else {
    updateActiveTextStyle("textColor", color);
  }
  recordCustomColor("text", color);
});
$("#textColorInput")?.addEventListener("input", (event) => {
  const color = event.target.value;
  if (hasPartialInlineSelection()) {
    applyInlineColor(color);
  } else {
    updateActiveTextStyle("textColor", color);
  }
  previewCustomColor("text", color);
});

$("#bgColorInput")?.addEventListener("change", (event) => {
  updateActiveTextStyle("bgColor", event.target.value);
  recordCustomColor("bg", event.target.value);
});
$("#bgColorInput")?.addEventListener("input", (event) => {
  updateActiveTextStyle("bgColor", event.target.value);
  previewCustomColor("bg", event.target.value);
});
$("#noBgColorButton")?.addEventListener("click", () => updateActiveTextStyle("bgColor", "transparent"));

$("#borderColorInput")?.addEventListener("change", (event) => {
  updateActiveTextStyle("borderColor", event.target.value);
  recordCustomColor("border", event.target.value);
});
$("#borderColorInput")?.addEventListener("input", (event) => {
  updateActiveTextStyle("borderColor", event.target.value);
  previewCustomColor("border", event.target.value);
});
$("#borderWidthInput")?.addEventListener("change", (event) => {
  const val = Number(event.target.value) || 0;
  updateActiveTextStyle("borderWidth", val);
  const page = currentPage();
  const obj = page.objects.find((item) => item.id === state.activeTextObjectId);
  if (obj && val > 0 && (!obj.borderStyle || obj.borderStyle === "none")) {
    updateActiveTextStyle("borderStyle", "solid");
  }
});
$("#borderWidthInput")?.addEventListener("input", (event) => {
  const val = Number(event.target.value) || 0;
  updateActiveTextStyle("borderWidth", val);
  const page = currentPage();
  const obj = page.objects.find((item) => item.id === state.activeTextObjectId);
  if (obj && val > 0 && (!obj.borderStyle || obj.borderStyle === "none")) {
    updateActiveTextStyle("borderStyle", "solid");
  }
});
$("#borderStyleSelect")?.addEventListener("change", (event) => {
  updateActiveTextStyle("borderStyle", event.target.value);
  const page = currentPage();
  const obj = page.objects.find((item) => item.id === state.activeTextObjectId);
  if (obj && event.target.value !== "none" && (!obj.borderWidth || Number(obj.borderWidth) === 0)) {
    updateActiveTextStyle("borderWidth", 2);
  }
});

function isTextInputTarget(target) {
  const tagName = target?.tagName;
  return Boolean(
    target?.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(tagName) ||
    target?.closest?.("[contenteditable='true']") ||
    target?.closest?.(".is-editing")
  );
}

function navigateFullscreenPage(direction, initialStep = 0) {
  let nextIndex = state.currentPageIndex;
  while (true) {
    nextIndex += direction;
    if (nextIndex < 0 || nextIndex >= state.pages.length) return false;
    if (!state.pages[nextIndex]?.hidden) break;
  }
  state.currentPageIndex = nextIndex;
  clearPresentTextNotes();
  resetPresentZoom();
  if (initialStep === "max") {
    fullscreenAnimStep = getMaxAnimOrder(state.pages[nextIndex]);
  } else if (typeof initialStep === "number") {
    fullscreenAnimStep = initialStep;
  } else {
    fullscreenAnimStep = 0;
  }
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  if (bgmController.isPresentationActive) {
    bgmController.syncForPresentation();
  }
  return true;
}
document.querySelectorAll(".theme-color-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const color = btn.dataset.colorHex || getCurrentPalette()[Number(btn.dataset.colorIndex) || 0];
    if (!color) return;
    const page = currentPage();
    const target = btn.dataset.target || "bg";

    if (target === "text") {
      if (hasPartialInlineSelection()) {
        applyInlineColor(color);
      } else {
        updateActiveTextStyle("textColor", color);
      }
      if ($("#textColorInput")) $("#textColorInput").value = normalizeColor(color);
    } else if (target === "border") {
      updateActiveTextStyle("borderColor", color);
      if ($("#borderColorInput")) $("#borderColorInput").value = normalizeColor(color);
      const pageObj = page.objects.find((item) => item.id === state.activeTextObjectId);
      if (pageObj && (!pageObj.borderWidth || Number(pageObj.borderWidth) === 0)) {
        updateActiveTextStyle("borderWidth", 2);
        if ($("#borderWidthInput")) $("#borderWidthInput").value = 2;
        updateActiveTextStyle("borderStyle", "solid");
        if ($("#borderStyleSelect")) $("#borderStyleSelect").value = "solid";
      }
    } else {
      updateActiveTextStyle("bgColor", color);
      if ($("#bgColorInput")) $("#bgColorInput").value = normalizeColor(color);
    }
  });
});
function commitTextSizeInput(input) {
  const parsed = Number(input.value);
  if (!Number.isFinite(parsed)) {
    let displaySize;
    const page = currentPage();
    const activeObj = page.objects.find((item) => item.id === state.activeTextObjectId);
    if (activeObj && activeObj.type === "table" && state.selectedCell && state.selectedCell.objectId === activeObj.id) {
      const { rowIndex, columnIndex } = state.selectedCell;
      const cellKey = `${rowIndex},${columnIndex}`;
      const cellStyle = activeObj.cellStyles?.[cellKey];
      if (cellStyle && cellStyle.fontSize) {
        displaySize = cellStyle.fontSize;
      } else {
        const selectedCellEl = stage.querySelector(`[data-object-id="${activeObj.id}"] table .is-cell-selected`);
        const computedSize = selectedCellEl ? Number.parseFloat(getComputedStyle(selectedCellEl).fontSize) : null;
        displaySize = computedSize || activeObj.fontSize || 16;
      }
    } else {
      const canvasTextEl = stage.querySelector(`[data-object-id="${state.activeTextObjectId}"] .canvas-text`);
      const computedSize = canvasTextEl ? Number.parseFloat(getComputedStyle(canvasTextEl).fontSize) : null;
      displaySize = activeObj?.fontSize || computedSize || 28;
    }
    const resetSize = Math.round(displaySize);
    input.value = resetSize;
    input.dataset.lastCommittedValue = String(resetSize);
    return;
  }
  const size = clamp(8, Math.round(parsed), 160);
  input.value = size;
  if (input.dataset.lastCommittedValue === String(size)) {
    return;
  }
  input.dataset.lastCommittedValue = String(size);
  updateActiveTextStyle("fontSize", size);
}

$("#textSizeInput")?.addEventListener("input", (event) => {
  if (!event.inputType) {
    commitTextSizeInput(event.currentTarget);
  }
});
$("#textSizeInput")?.addEventListener("change", (event) => {
  commitTextSizeInput(event.currentTarget);
});
$("#textSizeInput")?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  commitTextSizeInput(event.currentTarget);
  event.currentTarget.select();
});
$("#textSizeInput")?.addEventListener("blur", (event) => {
  commitTextSizeInput(event.currentTarget);
});
document.querySelectorAll("[data-text-align]").forEach((button) => {
  button.addEventListener("click", () => updateActiveTextStyle("textAlign", button.dataset.textAlign));
});
$("#autoTextSizeButton").addEventListener("click", () => updateActiveTextStyle("fontSize", null));
$("#closeTextToolbarButton").addEventListener("click", hideTextToolbar);

$("#objectRotationInput")?.addEventListener("input", (e) => {
  let val = parseInt(e.target.value, 10);
  if (isNaN(val)) return;
  val = ((val % 360) + 360) % 360;
  const page = currentPage();
  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (!selectedObjects.length) return;
  selectedObjects.forEach((obj) => {
    obj.rotation = val;
    const el = stage.querySelector(`[data-object-id="${obj.id}"]`);
    if (el) el.style.setProperty("--object-rotation", `${val}deg`);
  });
});
$("#objectRotationInput")?.addEventListener("change", (e) => {
  let val = parseInt(e.target.value, 10);
  if (isNaN(val)) val = 0;
  val = ((val % 360) + 360) % 360;
  e.target.value = val;
  const page = currentPage();
  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (!selectedObjects.length) return;
  snapshot();
  selectedObjects.forEach((obj) => { obj.rotation = val; });
  render();
});
$("#rotateLeft90Btn")?.addEventListener("click", () => {
  const page = currentPage();
  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (!selectedObjects.length) return;
  snapshot();
  selectedObjects.forEach((obj) => {
    const cur = Number(obj.rotation || 0);
    obj.rotation = ((cur - 90) % 360 + 360) % 360;
  });
  render();
});
$("#rotateRight90Btn")?.addEventListener("click", () => {
  const page = currentPage();
  const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
  if (!selectedObjects.length) return;
  snapshot();
  selectedObjects.forEach((obj) => {
    const cur = Number(obj.rotation || 0);
    obj.rotation = (cur + 90) % 360;
  });
  render();
});
document.querySelectorAll(".arrow-dir-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const angle = Number(btn.dataset.angle || 0);
    const page = currentPage();
    const selectedObjects = page.objects.filter((obj) => state.selectedIds.has(obj.id));
    if (!selectedObjects.length) return;
    snapshot();
    selectedObjects.forEach((obj) => {
      obj.rotation = angle;
    });
    render();
  });
});

$("#addTextObjectButton")?.addEventListener("click", () => {
  const page = currentPage();
  if (page.type === "cover") return;
  snapshot();
  page.objects.push(createTextObject("free-text", "새 텍스트 개체", 40, 45, 24, 12, { item: false, textAlign: "center" }));
  render();
});
$("#addImageObjectButton")?.addEventListener("click", () => {
  $("#imageInput")?.click();
});
$("#addTableObjectButton")?.addEventListener("click", addTableObject);
document.querySelectorAll(".shape-select-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const shapeType = btn.dataset.shapeType || "rectangle";
    const page = currentPage();
    if (page.type === "cover") return;
    snapshot();
    const configMap = {
      rectangle: { bg: "#3b82f6", text: "#ffffff", w: 18, h: 32 },
      circle: { bg: "#f43f5e", text: "#ffffff", w: 18, h: 32 },
      triangle: { bg: "#10b981", text: "#ffffff", w: 18, h: 32 },
      star: { bg: "#f59e0b", text: "#ffffff", w: 18, h: 32 },
      arrow: { bg: "#6366f1", text: "#ffffff", w: 24, h: 16 },
      plus: { bg: "#3b82f6", text: "#ffffff", w: 15, h: 27 },
      minus: { bg: "#64748b", text: "#ffffff", w: 20, h: 12 },
      multiply: { bg: "#64748b", text: "#ffffff", w: 15, h: 27 },
      divide: { bg: "#64748b", text: "#ffffff", w: 15, h: 27 },
      "double-arrow": { bg: "#6366f1", text: "#ffffff", w: 26, h: 16 },
      gt: { bg: "#3b82f6", text: "#ffffff", w: 15, h: 27 },
      lt: { bg: "#3b82f6", text: "#ffffff", w: 15, h: 27 },
      equal: { bg: "#64748b", text: "#ffffff", w: 18, h: 20 },
      "not-equal": { bg: "#64748b", text: "#ffffff", w: 18, h: 22 },
      "vertical-arrow": { bg: "#6366f1", text: "#ffffff", w: 14, h: 32 }
    };
    const config = configMap[shapeType] || configMap.rectangle;
    const w = config.w || 18;
    const h = config.h || 32;
    const x = Math.round(50 - w / 2);
    const y = Math.round(50 - h / 2);
    page.objects.push(createTextObject("shape-box", "", x, y, w, h, {
      item: false,
      textAlign: "center",
      shapeType,
      bgColor: config.bg,
      textColor: config.text,
      borderWidth: 0,
      borderStyle: "none"
    }));
    render();
  });
});

function renderThemeSignaturePalette() {
  const grid = $("#themeSignatureGrid");
  const badge = $("#themeSignatureBadge");
  const title = $("#themeSignatureTitle");
  if (!grid) return;

  const currentDesignKey = state.design || "bauhaus";
  const designInfo = (typeof designs !== "undefined" && designs[currentDesignKey]) ? designs[currentDesignKey] : {};
  const designName = designInfo.koreanName || designInfo.name || currentDesignKey;

  if (badge) {
    badge.textContent = designName;
  }
  if (title) {
    title.textContent = `${designName} 시그니처`;
  }

  // Only re-render grid if design changed or grid is empty
  if (grid.dataset.currentDesign === currentDesignKey && grid.children.length > 0) {
    return;
  }

  grid.dataset.currentDesign = currentDesignKey;
  grid.innerHTML = "";

  const components = (typeof window.getThemeSignatureComponents === "function")
    ? window.getThemeSignatureComponents(currentDesignKey)
    : (window.PptThemeComponents?.[currentDesignKey] || []);

  if (!components || components.length === 0) {
    grid.innerHTML = '<p class="guide" style="grid-column: 1 / -1; margin: 4px 0; font-size: 11px;">등록된 시그니처 개체가 없습니다.</p>';
    return;
  }

  components.forEach((comp) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "button theme-sig-btn";
    btn.dataset.sigId = comp.id;
    btn.title = `${comp.name} 본문에 삽입`;
    btn.innerHTML = `
      <span class="theme-sig-icon">${comp.icon || "✨"}</span>
      <span class="theme-sig-name">${comp.name}</span>
    `;
    btn.addEventListener("click", () => {
      insertSignatureComponent(comp);
    });
    grid.appendChild(btn);
  });
}

function insertSignatureComponent(component) {
  const page = currentPage();
  if (page.type === "cover") {
    alert("테마 시그니처 개체는 본문 슬라이드에서 추가할 수 있습니다. 상단 '+ 본문 페이지' 버튼을 눌러 본문 페이지를 추가해 보세요.");
    return;
  }

  snapshot();
  const w = component.w || 30;
  const h = component.h || 18;
  const x = Math.round(50 - w / 2);
  const y = Math.round(50 - h / 2);

  const newObj = {
    id: createId("sig"),
    type: "html-card",
    role: "html-container",
    isSignature: true,
    signatureId: component.id,
    htmlContent: component.html,
    x,
    y,
    w,
    h
  };

  page.objects.push(newObj);
  state.selectedIds.clear();
  state.selectedIds.add(newObj.id);
  render();
}
$("#cardImageInsertButton")?.addEventListener("click", () => {
  $("#imageInput").click();
});
$("#cardImageRemoveButton")?.addEventListener("click", () => {
  const page = currentPage();
  const selected = getSelectedActionObject(page);
  if (selected && selected.imageSrc) {
    snapshot();
    delete selected.imageSrc;
    render();
  }
});

$("#imageInput").addEventListener("change", (event) => {
  const files = [...event.target.files];
  if (!files.length) return;
  const targetPage = currentPage();
  const selected = getSelectedActionObject(targetPage);
  if (selected && selected.type !== "image" && selected.type !== "table" && selected.type !== "chart") {
    const file = files[0];
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      snapshot();
      selected.imageSrc = String(reader.result);
      event.target.value = "";
      render();
    });
    reader.readAsDataURL(file);
    return;
  }
  snapshot();
  let completed = 0;
  files.forEach((file, index) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const placement = getNewImagePlacement(targetPage, index);
      targetPage.objects.push({
        id: createId("image"), type: "image", role: "image", src: String(reader.result), name: file.name,
        ...placement
      });
      completed += 1;
      if (completed === files.length) {
        event.target.value = "";
        render();
      }
    });
    reader.readAsDataURL(file);
  });
});

let fullscreenAnimStep = 0;
let isAnimMode = false;
let currentAnimType = "in"; // "in": 나타나기, "out": 사라지기

function setAnimType(type) {
  currentAnimType = type === "out" ? "out" : "in";
  const inBtn = $("#animTypeInBtn");
  const outBtn = $("#animTypeOutBtn");
  if (inBtn) inBtn.classList.toggle("is-active", currentAnimType === "in");
  if (outBtn) outBtn.classList.toggle("is-active", currentAnimType === "out");
}

$("#animTypeInBtn")?.addEventListener("click", () => setAnimType("in"));
$("#animTypeOutBtn")?.addEventListener("click", () => setAnimType("out"));

function toggleAnimMode(active) {
  isAnimMode = Boolean(active);
  if (isAnimMode) {
    state.selectedIds.clear();
    state.guides = [];
    hideTextToolbar();
  }
  setAnimType(currentAnimType);
  render();
}

function reorderAnimOrders(page, deletedOrder) {
  if (!page || !Array.isArray(page.objects)) return;
  // 같은 순번(Ctrl+클릭 동시 실행)을 쓰는 개체가 남아 있으면 순번이 비지 않았으므로 당기지 않는다.
  const orderStillUsed = page.objects.some((obj) => {
    const { animIn, animOut } = getObjectAnim(obj);
    return animIn === deletedOrder || animOut === deletedOrder;
  });
  if (orderStillUsed) return;
  page.objects.forEach((obj) => {
    if (typeof obj.animIn === "number" && obj.animIn > deletedOrder) {
      obj.animIn -= 1;
    }
    if (typeof obj.animOut === "number" && obj.animOut > deletedOrder) {
      obj.animOut -= 1;
    }
    if (typeof obj.animOrder === "number" && obj.animOrder > deletedOrder) {
      obj.animOrder -= 1;
    }
  });
}

function handleAnimModeClick(event, object) {
  const page = currentPage();
  const anims = getObjectAnim(object);
  snapshot();

  // Alt 키를 누르면 현재 선택된 모드와 반대 유형(나타나기/사라지기) 적용
  const targetType = event.altKey ? (currentAnimType === "in" ? "out" : "in") : currentAnimType;

  if (targetType === "out") {
    // 사라지기 (Out)
    if (anims.animOut) {
      // 이미 사라지기가 지정되어 있으면 사라지기 번호 삭제 및 재정렬
      const deletedOrder = anims.animOut;
      delete object.animOut;
      if (object.animType === "out") {
        delete object.animOrder;
        delete object.animType;
      }
      reorderAnimOrders(page, deletedOrder);
    } else {
      // 사라지기 번호 새로 부여 (한 개체에 나타나기+사라지기 동시 지정 가능!)
      const maxOrder = getMaxAnimOrder(page);
      const nextOrder = (event.ctrlKey || event.metaKey) ? (maxOrder > 0 ? maxOrder : 1) : (maxOrder + 1);
      object.animOut = nextOrder;
    }
  } else {
    // 나타나기 (In)
    if (anims.animIn) {
      // 이미 나타나기가 지정되어 있으면 나타나기 번호 삭제 및 재정렬
      const deletedOrder = anims.animIn;
      delete object.animIn;
      if (object.animType !== "out") {
        delete object.animOrder;
        delete object.animType;
      }
      reorderAnimOrders(page, deletedOrder);
    } else {
      // 나타나기 번호 새로 부여
      const maxOrder = getMaxAnimOrder(page);
      const nextOrder = (event.ctrlKey || event.metaKey) ? (maxOrder > 0 ? maxOrder : 1) : (maxOrder + 1);
      object.animIn = nextOrder;
    }
  }
  render();
}

$("#toggleAnimModeButton")?.addEventListener("click", () => {
  toggleAnimMode(!isAnimMode);
});

function getMaxAnimOrder(page = currentPage()) {
  let max = 0;
  if (!page || !Array.isArray(page.objects)) return max;
  page.objects.forEach((object) => {
    const { animIn, animOut } = getObjectAnim(object);
    if (typeof animIn === "number" && animIn > max) max = animIn;
    if (typeof animOut === "number" && animOut > max) max = animOut;
  });
  return max;
}

function isPresentationOrFullscreenActive() {
  return Boolean(
    isPresentMode ||
    document.fullscreenElement === stage ||
    document.fullscreenElement === document.documentElement ||
    stage?.classList.contains("is-fullscreen") ||
    document.body.classList.contains("is-fullscreen")
  );
}

/* ==========================================================================
   Presentation Mode Spotlight Magnifier (Z + Ctrl+Wheel) & Live Text (T)
   ========================================================================== */
const presentZoomState = {
  active: false,
  pinned: false,
  scale: 2.0,
  minScale: 1.3,
  maxScale: 4.5,
  step: 0.2,
  focusX: null,
  focusY: null,
  lastClientX: null,
  lastClientY: null
};

const presentTextState = {
  pageIndex: null,
  notes: [],
  activeNoteId: null,
  suppressNextStageClickUntil: 0
};

function resetLayoutScrollPositions() {
  if (window.scrollX !== 0 || window.scrollY !== 0) {
    window.scrollTo(0, 0);
  }
  const selectors = [".workspace", ".stage-panel", ".stage-canvas-row", ".stage-canvas-wrapper", "#presentationStage"];
  if (document.documentElement) {
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
  }
  if (document.body) {
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
  }
  selectors.forEach((sel) => {
    const el = document.querySelector(sel);
    if (el) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
  });
}

function getBasePresentationStageRect() {
  if (stage) {
    const r = stage.getBoundingClientRect();
    if (r.width > 10 && r.height > 10) {
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  }
  const winW = window.innerWidth || 1200;
  const winH = window.innerHeight || 675;
  const ratio = 16 / 9;
  const width = Math.min(winW, winH * ratio);
  const height = Math.min(winH, winW / ratio);
  return {
    left: (winW - width) / 2,
    top: (winH - height) / 2,
    width: width || 1,
    height: height || 1
  };
}

function clientToStageNormalized(clientX, clientY) {
  const rect = getBasePresentationStageRect();
  const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  return { nx, ny };
}

function clientToStageLocal(clientX, clientY) {
  const rect = getBasePresentationStageRect();
  const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
  const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
  return { x, y, width: rect.width, height: rect.height };
}

function getMagnifierLensDiameter(stageW, stageH, scale) {
  const minDim = Math.min(stageW, stageH);
  const factor = Math.min(0.62, Math.max(0.32, 0.34 + (scale - 1.3) * 0.08));
  return Math.round(minDim * factor);
}

function renderPresentMagnifierOverlay() {
  if (!stage) return null;
  let overlay = stage.querySelector("#presentMagnifierOverlay");
  if (!isPresentationOrFullscreenActive() || !presentZoomState.active) {
    if (overlay) overlay.remove();
    return null;
  }
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "presentMagnifierOverlay";
    overlay.className = "present-magnifier-overlay";
    overlay.innerHTML = `<div class="present-magnifier-dim"></div><div id="presentMagnifierLens" class="present-magnifier-lens"></div>`;
    stage.append(overlay);
  }
  return overlay;
}

function rebuildPresentMagnifierClone() {
  if (!stage || !presentZoomState.active || !isPresentationOrFullscreenActive()) return;
  const overlay = renderPresentMagnifierOverlay();
  const lens = overlay?.querySelector("#presentMagnifierLens");
  if (!lens) return;

  const rect = getBasePresentationStageRect();
  const clone = document.createElement("div");
  clone.className = "presentation-stage is-fullscreen present-magnifier-stage-clone";
  clone.style.width = `${rect.width}px`;
  clone.style.height = `${rect.height}px`;
  clone.style.setProperty("--stage-scale", stage.style.getPropertyValue("--stage-scale") || String(rect.width / 1200));
  clone.style.setProperty("--stage-width", `${rect.width}px`);

  const skipIds = new Set(["presentMagnifierOverlay", "presentZoomHud", "bgmPresentControl"]);
  const sourceTextareas = [];
  const clonedTextareas = [];

  Array.from(stage.childNodes).forEach((node) => {
    if (node.nodeType === 1 && skipIds.has(node.id)) return;
    if (node.nodeType === 1) {
      node.querySelectorAll("textarea").forEach((ta) => sourceTextareas.push(ta));
    }
    const nodeClone = node.cloneNode(true);
    if (nodeClone.nodeType === 1) {
      if (nodeClone.id) nodeClone.removeAttribute("id");
      nodeClone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      nodeClone.querySelectorAll("textarea").forEach((ta) => clonedTextareas.push(ta));
    }
    clone.append(nodeClone);
  });

  clonedTextareas.forEach((ta, i) => {
    if (sourceTextareas[i]) {
      ta.value = sourceTextareas[i].value;
      ta.textContent = sourceTextareas[i].value;
    }
  });

  lens.innerHTML = "";
  lens.append(clone);
  updatePresentMagnifierPosition();
}

function updatePresentMagnifierPosition() {
  if (!stage || !presentZoomState.active || !isPresentationOrFullscreenActive()) return;
  const overlay = stage.querySelector("#presentMagnifierOverlay");
  const lens = overlay?.querySelector("#presentMagnifierLens");
  const clone = lens?.querySelector(".present-magnifier-stage-clone");
  if (!lens) return;

  const rect = getBasePresentationStageRect();
  const s = presentZoomState.scale || 2.0;
  const mx = typeof presentZoomState.focusX === "number" ? Math.max(0, Math.min(rect.width, presentZoomState.focusX)) : rect.width / 2;
  const my = typeof presentZoomState.focusY === "number" ? Math.max(0, Math.min(rect.height, presentZoomState.focusY)) : rect.height / 2;
  const d = getMagnifierLensDiameter(rect.width, rect.height, s);
  const r = d / 2;

  lens.classList.toggle("is-pinned", Boolean(presentZoomState.pinned));
  lens.style.width = `${d}px`;
  lens.style.height = `${d}px`;
  lens.style.left = `${mx - r}px`;
  lens.style.top = `${my - r}px`;

  if (clone) {
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.setProperty("--stage-scale", stage.style.getPropertyValue("--stage-scale") || String(rect.width / 1200));
    clone.style.setProperty("--stage-width", `${rect.width}px`);
    clone.style.transform = `translate3d(${r - mx * s}px, ${r - my * s}px, 0) scale(${s})`;
  }

  updatePresentZoomHud();
}

function updatePresentZoomHud() {
  const hud = stage?.querySelector("#presentZoomHud");
  if (!hud || !presentZoomState.active) return;
  const scaleEl = hud.querySelector(".present-zoom-hud-scale");
  if (scaleEl) scaleEl.textContent = `🔍 ${(presentZoomState.scale || 2.0).toFixed(1)}×`;
  const pinEl = hud.querySelector(".present-zoom-hud-pin");
  if (pinEl) pinEl.hidden = !presentZoomState.pinned;
}

function renderPresentZoomHud() {
  if (!stage) return;
  const existing = stage.querySelector("#presentZoomHud");
  if (!isPresentationOrFullscreenActive() || !presentZoomState.active) {
    if (existing) existing.remove();
    return;
  }
  let hud = existing;
  if (!hud) {
    hud = document.createElement("div");
    hud.id = "presentZoomHud";
    hud.className = "present-zoom-hud";
    hud.innerHTML = `<span class="present-zoom-hud-scale"></span><span class="present-zoom-hud-pin" hidden>📌 고정</span><span class="present-zoom-hud-hint">Ctrl+휠 크기 · 클릭 고정 · Z/Esc 해제</span><button type="button" class="present-zoom-hud-close" title="돋보기 해제 (Z / Esc)">✕</button>`;
    hud.addEventListener("click", (e) => e.stopPropagation());
    hud.addEventListener("pointerdown", (e) => e.stopPropagation());
    hud.querySelector(".present-zoom-hud-close")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetPresentZoom();
    });
    stage.append(hud);
  }
  updatePresentZoomHud();
}

function resetPresentZoom() {
  presentZoomState.active = false;
  presentZoomState.pinned = false;
  if (stage) {
    stage.classList.remove("is-present-zoom");
    const overlay = stage.querySelector("#presentMagnifierOverlay");
    if (overlay) overlay.remove();
    const hud = stage.querySelector("#presentZoomHud");
    if (hud) hud.remove();
  }
}

function togglePresentZoom(forceState) {
  if (!isPresentationOrFullscreenActive()) return false;
  const nextActive = typeof forceState === "boolean" ? forceState : !presentZoomState.active;
  if (nextActive) {
    const rect = getBasePresentationStageRect();
    if (typeof presentZoomState.lastClientX === "number" && typeof presentZoomState.lastClientY === "number") {
      const local = clientToStageLocal(presentZoomState.lastClientX, presentZoomState.lastClientY);
      presentZoomState.focusX = local.x;
      presentZoomState.focusY = local.y;
    } else {
      presentZoomState.focusX = rect.width / 2;
      presentZoomState.focusY = rect.height / 2;
    }
    presentZoomState.active = true;
    presentZoomState.pinned = false;
    stage.classList.add("is-present-zoom");
    renderPresentMagnifierOverlay();
    rebuildPresentMagnifierClone();
    renderPresentZoomHud();
  } else {
    resetPresentZoom();
  }
  return presentZoomState.active;
}

function adjustPresentZoomScale(delta) {
  if (!isPresentationOrFullscreenActive() || !presentZoomState.active) return;
  const next = Math.round((presentZoomState.scale + delta) * 10) / 10;
  presentZoomState.scale = Math.max(presentZoomState.minScale, Math.min(presentZoomState.maxScale, next));
  updatePresentMagnifierPosition();
}

function clearPresentTextNotes() {
  presentTextState.notes = [];
  presentTextState.activeNoteId = null;
  presentTextState.pageIndex = state.currentPageIndex;
  const existing = stage?.querySelector("#presentTextLayer");
  if (existing) existing.remove();
  if (presentZoomState.active) rebuildPresentMagnifierClone();
}

function removePresentTextNote(noteId) {
  presentTextState.notes = presentTextState.notes.filter((n) => n.id !== noteId);
  if (presentTextState.activeNoteId === noteId) presentTextState.activeNoteId = null;
  const noteEl = stage?.querySelector(`.present-text-note[data-note-id="${noteId}"]`);
  if (noteEl) noteEl.remove();
  if (presentTextState.notes.length === 0) {
    const layer = stage?.querySelector("#presentTextLayer");
    if (layer) layer.remove();
  }
  if (presentZoomState.active) rebuildPresentMagnifierClone();
}

function buildPresentTextNoteElement(note) {
  const noteEl = document.createElement("div");
  noteEl.className = `present-text-note theme-${note.theme || "dark"}`;
  noteEl.dataset.noteId = note.id;
  noteEl.style.left = `${note.xPct}%`;
  noteEl.style.top = `${note.yPct}%`;
  noteEl.style.setProperty("--present-note-font-size", `${note.fontSize || 44}px`);

  const toolbar = document.createElement("div");
  toolbar.className = "present-text-toolbar";

  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "present-text-drag-handle";
  dragHandle.textContent = "⠿ 이동";
  dragHandle.title = "드래그하여 위치 이동";

  const sizeDownBtn = document.createElement("button");
  sizeDownBtn.type = "button";
  sizeDownBtn.className = "present-text-tool-btn";
  sizeDownBtn.textContent = "A-";
  sizeDownBtn.title = "글자 작게";

  const sizeUpBtn = document.createElement("button");
  sizeUpBtn.type = "button";
  sizeUpBtn.className = "present-text-tool-btn";
  sizeUpBtn.textContent = "A+";
  sizeUpBtn.title = "글자 크게";

  const themes = [
    { id: "dark", label: "어두운 배경 + 흰 글씨" },
    { id: "yellow", label: "노란 배경 + 검정 글씨" },
    { id: "light", label: "흰 배경 + 검정 글씨" }
  ];
  const themeBtns = themes.map((t) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `present-text-tool-btn present-theme-dot dot-${t.id}${(note.theme || "dark") === t.id ? " is-active" : ""}`;
    btn.title = t.label;
    btn.dataset.themeId = t.id;
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      note.theme = t.id;
      noteEl.classList.remove("theme-dark", "theme-yellow", "theme-light");
      noteEl.classList.add(`theme-${t.id}`);
      themeBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.themeId === t.id));
    });
    return btn;
  });

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "present-text-tool-btn is-delete";
  deleteBtn.textContent = "✕";
  deleteBtn.title = "텍스트 창 삭제";

  [dragHandle, sizeDownBtn, sizeUpBtn, deleteBtn].forEach((btn) => {
    btn.addEventListener("mousedown", (e) => e.preventDefault());
  });

  toolbar.append(dragHandle, sizeDownBtn, sizeUpBtn, ...themeBtns, deleteBtn);

  const growWrap = document.createElement("div");
  growWrap.className = "present-text-grow-wrap";
  growWrap.dataset.replicatedValue = note.text || "";

  const textarea = document.createElement("textarea");
  textarea.className = "present-text-input";
  textarea.rows = 1;
  textarea.placeholder = "내용을 입력하세요...";
  textarea.spellcheck = false;
  textarea.value = note.text || "";

  growWrap.append(textarea);
  noteEl.append(toolbar, growWrap);

  // Event isolation so stage click / presentation shortcuts never misfire
  noteEl.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!e.target.closest(".present-text-toolbar") && document.activeElement !== textarea) {
      textarea.focus({ preventScroll: true });
    }
  });
  noteEl.addEventListener("pointerdown", (e) => e.stopPropagation());

  textarea.addEventListener("input", (e) => {
    e.stopPropagation();
    note.text = textarea.value;
    growWrap.dataset.replicatedValue = textarea.value;
    resetLayoutScrollPositions();
    if (presentZoomState.active) rebuildPresentMagnifierClone();
  });
  textarea.addEventListener("focus", () => {
    noteEl.classList.add("is-editing");
    presentTextState.activeNoteId = note.id;
    resetLayoutScrollPositions();
  });
  textarea.addEventListener("blur", () => {
    noteEl.classList.remove("is-editing");
    presentTextState.suppressNextStageClickUntil = Date.now() + 260;
    if (presentTextState.activeNoteId === note.id) presentTextState.activeNoteId = null;
    if (!String(note.text || "").trim()) {
      removePresentTextNote(note.id);
    }
    resetLayoutScrollPositions();
  });
  textarea.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      clearPresentTextNotes();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      textarea.blur();
    }
  });

  sizeDownBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    note.fontSize = Math.max(28, (note.fontSize || 44) - 4);
    noteEl.style.setProperty("--present-note-font-size", `${note.fontSize}px`);
  });
  sizeUpBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    note.fontSize = Math.min(84, (note.fontSize || 44) + 4);
    noteEl.style.setProperty("--present-note-font-size", `${note.fontSize}px`);
  });
  deleteBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    removePresentTextNote(note.id);
  });

  // Drag handle
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOrigXPct = 0;
  let dragOrigYPct = 0;

  dragHandle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragOrigXPct = note.xPct;
    dragOrigYPct = note.yPct;
    try {
      dragHandle.setPointerCapture(e.pointerId);
    } catch (err) {}
  });
  dragHandle.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    e.stopPropagation();
    const rect = getBasePresentationStageRect();
    const dxPct = ((e.clientX - dragStartX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragStartY) / rect.height) * 100;
    note.xPct = Math.max(0, Math.min(92, dragOrigXPct + dxPct));
    note.yPct = Math.max(0, Math.min(92, dragOrigYPct + dyPct));
    noteEl.style.left = `${note.xPct}%`;
    noteEl.style.top = `${note.yPct}%`;
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    e.stopPropagation();
    presentTextState.suppressNextStageClickUntil = Date.now() + 260;
    try {
      dragHandle.releasePointerCapture(e.pointerId);
    } catch (err) {}
  };
  dragHandle.addEventListener("pointerup", endDrag);
  dragHandle.addEventListener("pointercancel", endDrag);

  return noteEl;
}

function renderPresentTextLayer() {
  if (!stage) return;
  const existing = stage.querySelector("#presentTextLayer");
  if (!isPresentationOrFullscreenActive() || presentTextState.notes.length === 0) {
    if (existing) existing.remove();
    return;
  }
  const layer = existing || document.createElement("div");
  layer.id = "presentTextLayer";
  layer.className = "present-text-layer";
  layer.innerHTML = "";
  presentTextState.notes.forEach((note) => {
    layer.append(buildPresentTextNoteElement(note));
  });
  if (!existing) stage.append(layer);
}

function createPresentTextNoteAtMouse() {
  if (!isPresentationOrFullscreenActive() || !stage) return;
  let nx = 0.25;
  let ny = 0.35;
  if (typeof presentZoomState.lastClientX === "number" && typeof presentZoomState.lastClientY === "number") {
    const norm = clientToStageNormalized(presentZoomState.lastClientX, presentZoomState.lastClientY);
    nx = norm.nx;
    ny = norm.ny;
  }
  const xPct = Math.max(2, Math.min(76, nx * 100));
  const yPct = Math.max(3, Math.min(82, ny * 100));
  const note = {
    id: `ptn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    xPct,
    yPct,
    text: "",
    theme: "dark",
    fontSize: 44
  };
  presentTextState.pageIndex = state.currentPageIndex;
  presentTextState.notes.push(note);

  let layer = stage.querySelector("#presentTextLayer");
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "presentTextLayer";
    layer.className = "present-text-layer";
    stage.append(layer);
  }
  const noteEl = buildPresentTextNoteElement(note);
  layer.append(noteEl);
  const textarea = noteEl.querySelector(".present-text-input");
  requestAnimationFrame(() => {
    textarea?.focus({ preventScroll: true });
    resetLayoutScrollPositions();
  });
}

window.addEventListener("pointermove", (e) => {
  presentZoomState.lastClientX = e.clientX;
  presentZoomState.lastClientY = e.clientY;
  if (presentZoomState.active && !presentZoomState.pinned && isPresentationOrFullscreenActive()) {
    const local = clientToStageLocal(e.clientX, e.clientY);
    presentZoomState.focusX = local.x;
    presentZoomState.focusY = local.y;
    updatePresentMagnifierPosition();
  }
}, { passive: true });

window.addEventListener("wheel", (e) => {
  if (!isPresentationOrFullscreenActive() || !presentZoomState.active) return;
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  e.stopPropagation();
  const delta = e.deltaY < 0 ? presentZoomState.step : -presentZoomState.step;
  adjustPresentZoomScale(delta);
}, { passive: false, capture: true });

function updateFullscreenAnimState({ immediate = false } = {}) {
  if (!isPresentationOrFullscreenActive()) return;
  const page = currentPage();
  if (!page || !Array.isArray(page.objects)) return;

  page.objects.forEach((object) => {
    const element = stage.querySelector(`[data-object-id="${object.id}"]`);
    if (!element) return;
    const { animIn, animOut } = getObjectAnim(object);
    if (animIn || animOut) {
      let isVisible = true;
      if (animIn && fullscreenAnimStep < animIn) {
        isVisible = false;
      }
      if (animOut && fullscreenAnimStep >= animOut) {
        isVisible = false;
      }

      if (immediate) {
        element.classList.add("fullscreen-anim-instant");
      } else {
        element.classList.remove("fullscreen-anim-instant");
      }

      if (isVisible) {
        element.classList.add("fullscreen-anim-visible");
        element.classList.remove("fullscreen-anim-hidden");
      } else {
        element.classList.add("fullscreen-anim-hidden");
        element.classList.remove("fullscreen-anim-visible");
      }
    } else {
      element.classList.remove("fullscreen-anim-hidden", "fullscreen-anim-visible", "fullscreen-anim-instant");
    }
  });

  stage.querySelectorAll(".connection, .timeline-curve").forEach((element) => {
    const animIn = Number(element.dataset.animIn);
    const animOut = Number(element.dataset.animOut);
    const hasIn = Number.isFinite(animIn) && animIn > 0;
    const hasOut = Number.isFinite(animOut) && animOut > 0;

    if (hasIn || hasOut) {
      let isVisible = true;
      if (hasIn && fullscreenAnimStep < animIn) isVisible = false;
      if (hasOut && fullscreenAnimStep >= animOut) isVisible = false;

      if (immediate) {
        element.classList.add("fullscreen-anim-instant");
      } else {
        element.classList.remove("fullscreen-anim-instant");
      }

      if (isVisible) {
        element.classList.add("fullscreen-anim-visible");
        element.classList.remove("fullscreen-anim-hidden");
      } else {
        element.classList.add("fullscreen-anim-hidden");
        element.classList.remove("fullscreen-anim-visible");
      }
    }
  });
  if (presentZoomState.active) {
    rebuildPresentMagnifierClone();
  }
}

function navigateFullscreenNext() {
  const maxOrder = getMaxAnimOrder();
  if (fullscreenAnimStep < maxOrder) {
    fullscreenAnimStep += 1;
    updateFullscreenAnimState({ immediate: false });
    broadcastState();
    return true;
  }
  const moved = navigateFullscreenPage(1, 0);
  if (moved) {
    broadcastState();
  }
  return moved;
}

function navigateFullscreenPrev() {
  if (fullscreenAnimStep > 0) {
    fullscreenAnimStep -= 1;
    updateFullscreenAnimState({ immediate: false });
    broadcastState();
    return true;
  }
  const moved = navigateFullscreenPage(-1, "max");
  if (moved) {
    broadcastState();
  }
  return moved;
}

function openPresenterWindow() {
  // 이중 창 발표 실행 시 편집 창의 미리듣기/오디오를 정지해 에코 방지
  bgmController.stopAll();
  const screenW = window.screen?.availWidth || 1920;
  const screenH = window.screen?.availHeight || 1080;
  const features = `width=${screenW},height=${screenH},left=0,top=0,menubar=no,toolbar=no,location=no,status=no,resizable=yes`;
  const targetPage = typeof state.currentPageIndex === "number" ? state.currentPageIndex : 0;
  const sessParam = currentSessionId ? `&sessionId=${encodeURIComponent(currentSessionId)}` : "";
  const url = window.location.origin + window.location.pathname + `?mode=present&page=${targetPage}${sessParam}`;
  const windowName = currentSessionId ? `LocalPptPresenterWindow_${currentSessionId}` : "LocalPptPresenterWindow";
  if (presenterWindowRef && !presenterWindowRef.closed) {
    presenterWindowRef.focus();
    if (syncChannel) {
      syncChannel.postMessage({ action: "SET_PAGE", pageIndex: targetPage, sessionId: currentSessionId });
    }
  } else {
    presenterWindowRef = window.open(url, windowName, features);
  }
  showSaveToast("🖥️ 이중 창 발표 모드가 실행되었습니다!");
  setTimeout(() => broadcastState(), 100);
}

$("#presenterWindowButton")?.addEventListener("click", openPresenterWindow);

function hasOpenDialogModal() {
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).some((el) => {
    if (el.hidden) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

function toggleFullscreenPresentation() {
  if (document.fullscreenElement) {
    document.exitFullscreen()?.catch?.(() => {});
    return;
  }
  // 전체 화면 확장 직후 편집 화면의 개체가 1~2프레임 번쩍이며 사라지지 않도록 사전 즉시 숨김 적용
  fullscreenAnimStep = 0;
  stage.classList.add("is-fullscreen");
  document.body.classList.add("is-fullscreen");
  updateFullscreenAnimState({ immediate: true });
  const req = stage.requestFullscreen?.();
  if (req && typeof req.catch === "function") {
    req.catch((err) => {
      console.warn("Fullscreen request rejected:", err);
      stage.classList.remove("is-fullscreen");
      document.body.classList.remove("is-fullscreen");
      stage.querySelectorAll(".fullscreen-anim-hidden, .fullscreen-anim-visible, .fullscreen-anim-instant").forEach((element) => {
        element.classList.remove("fullscreen-anim-hidden", "fullscreen-anim-visible", "fullscreen-anim-instant");
      });
      if (typeof showSaveToast === "function") {
        showSaveToast("⚠️ 전체 화면 전환이 차단되었습니다. 상단 '전체 화면 F' 버튼을 눌러 주세요.");
      }
    });
  }
}

$("#fullscreenButton")?.addEventListener("click", toggleFullscreenPresentation);

let isPresentPageInitialized = false;

if (syncChannel) {
  syncChannel.onmessage = (event) => {
    const data = event.data;
    if (!data) return;

    if (isPresentMode) {
      if (data.sessionId && currentSessionId && data.sessionId !== currentSessionId) {
        return;
      }
      if (data.action === "SYNC_STATE") {
        htmlScriptPolicy.allowed = data.htmlScriptsAllowed !== false;
        htmlScriptPolicy.mode = htmlScriptPolicy.allowed ? "session" : "deny";
        state.design = data.design || state.design;
        state.customPalette = data.customPalette || null;
        state.fixedOverlays = data.fixedOverlays || defaultFixedOverlays();
        state.bgm = sanitizeBgmConfig(data.bgm, false);

        // 이중창(발표) 모드에서 진행 중이거나 조작된 타이머 객체의 런타임 상태 보존
        const runningTimers = new Map();
        if (Array.isArray(state.pages)) {
          state.pages.forEach((page) => {
            if (page && Array.isArray(page.objects)) {
              page.objects.forEach((obj) => {
                if (obj && obj.type === "timer") {
                  runningTimers.set(obj.id, {
                    isRunning: !!obj.isRunning,
                    remainingSeconds: obj.remainingSeconds,
                    elapsedSeconds: obj.elapsedSeconds,
                    currentRepeat: obj.currentRepeat,
                    inRest: obj.inRest,
                    restRemainingSeconds: obj.restRemainingSeconds,
                  });
                }
              });
            }
          });
        }

        // 수신된 data.pages에 이중창 타이머 진행 상태 복원
        if (Array.isArray(data.pages)) {
          data.pages.forEach((page) => {
            if (page && Array.isArray(page.objects)) {
              page.objects.forEach((obj) => {
                if (obj && obj.type === "timer" && runningTimers.has(obj.id)) {
                  const preserved = runningTimers.get(obj.id);
                  if (preserved.isRunning || typeof preserved.remainingSeconds === "number" || typeof preserved.elapsedSeconds === "number") {
                    obj.isRunning = preserved.isRunning;
                    if (typeof preserved.remainingSeconds === "number") obj.remainingSeconds = preserved.remainingSeconds;
                    if (typeof preserved.elapsedSeconds === "number") obj.elapsedSeconds = preserved.elapsedSeconds;
                    if (typeof preserved.currentRepeat === "number") obj.currentRepeat = preserved.currentRepeat;
                    if (typeof preserved.inRest === "boolean") obj.inRest = preserved.inRest;
                    if (typeof preserved.restRemainingSeconds === "number") obj.restRemainingSeconds = preserved.restRemainingSeconds;
                  }
                }
              });
            }
          });
        }

        state.pages = data.pages || state.pages;

        // 편집 모드에서 슬라이드를 이동하더라도 이중창 모드 화면의 슬라이드 번호는 이동하지 않음
        // (최초 1회 시작 슬라이드 인덱스만 동기화하고, 이후에는 이중창 자체의 슬라이드 위치 유지)
        const prevPresentPageIndex = state.currentPageIndex;
        if (!isPresentPageInitialized) {
          const urlParams = new URLSearchParams(window.location.search);
          const pageFromUrl = parseInt(urlParams.get("page"), 10);
          const targetIdx = !isNaN(pageFromUrl) ? pageFromUrl : (typeof data.currentPageIndex === "number" ? data.currentPageIndex : 0);
          state.currentPageIndex = Math.min(Math.max(0, targetIdx), (data.pages?.length || 1) - 1);
          if (typeof data.fullscreenAnimStep === "number") {
            fullscreenAnimStep = data.fullscreenAnimStep;
          }
          isPresentPageInitialized = true;
        } else {
          // 슬라이드 삭제 등으로 인덱스가 전체 페이지 수를 초과한 경우만 안전하게 보정
          if (Array.isArray(state.pages) && state.pages.length > 0) {
            state.currentPageIndex = Math.min(state.currentPageIndex, state.pages.length - 1);
          }
        }
        if (state.currentPageIndex !== prevPresentPageIndex) {
          clearPresentTextNotes();
          resetPresentZoom();
        }

        document.body.dataset.design = state.design;
        applyThemePalette();
        renderStage();
        requestMissingAudioAssets();
        if (!bgmController.isPresentationActive) {
          bgmController.enterPresentation();
        } else {
          bgmController.syncForPresentation();
        }

        // 복원된 타이머 중 실행 중(isRunning)인 것이 있다면 타이머 인터벌 재가동 보장
        let hasRunningTimer = false;
        if (Array.isArray(state.pages)) {
          state.pages.forEach((page) => {
            if (page && Array.isArray(page.objects)) {
              if (page.objects.some((o) => o.type === "timer" && o.isRunning)) {
                hasRunningTimer = true;
              }
            }
          });
        }
        if (hasRunningTimer) {
          ensureTimerTicker();
        }
      } else if (data.action === "SYNC_AUDIO_ASSET") {
        if (data.asset?.id && data.asset?.dataUrl) {
          registerAudioAsset(data.asset);
          requestedAudioAssetIds.delete(data.asset.id);
          if (bgmController.isPresentationActive) {
            bgmController.syncForPresentation();
          }
        }
      } else if (data.action === "SET_PAGE") {
        if (typeof data.pageIndex === "number" && data.pageIndex >= 0 && Array.isArray(state.pages) && data.pageIndex < state.pages.length) {
          state.currentPageIndex = data.pageIndex;
          clearPresentTextNotes();
          resetPresentZoom();
          fullscreenAnimStep = 0;
          renderStage();
          if (bgmController.isPresentationActive) {
            bgmController.syncForPresentation();
          }
        }
      }
    } else {
      if (data.sessionId && currentSessionId && data.sessionId !== currentSessionId) {
        return;
      }
      if (data.action === "REQUEST_INITIAL_STATE") {
        broadcastState();
      } else if (data.action === "REQUEST_AUDIO_ASSET") {
        if (Array.isArray(data.assetIds)) {
          data.assetIds.forEach((id) => pushAudioAssetToPresenter(id));
        }
      } else if (data.action === "NAVIGATE_PAGE") {
        if (data.direction) {
          navigateFullscreenPage(data.direction);
        }
      } else if (data.action === "SET_PAGE") {
        if (typeof data.pageIndex === "number" && data.pageIndex >= 0 && data.pageIndex < state.pages.length) {
          state.currentPageIndex = data.pageIndex;
          render();
        }
      } else if (data.action === "SYNC_TIMER_FROM_PRESENT") {
        let found = false;
        if (Array.isArray(state.pages)) {
          state.pages.forEach((p) => {
            if (p && Array.isArray(p.objects)) {
              p.objects.forEach((obj) => {
                if (obj && obj.type === "timer" && obj.id === data.timerId) {
                  if (data.mode) obj.mode = data.mode;
                  if (typeof data.duration === "number") obj.duration = data.duration;
                  if (typeof data.remainingSeconds === "number") obj.remainingSeconds = data.remainingSeconds;
                  if (typeof data.elapsedSeconds === "number") obj.elapsedSeconds = data.elapsedSeconds;
                  if (typeof data.isRunning === "boolean") obj.isRunning = data.isRunning;
                  if (typeof data.currentRepeat === "number") obj.currentRepeat = data.currentRepeat;
                  if (typeof data.repeatCount === "number") obj.repeatCount = data.repeatCount;
                  if (typeof data.restSeconds === "number") obj.restSeconds = data.restSeconds;
                  if (typeof data.inRest === "boolean") obj.inRest = data.inRest;
                  if (typeof data.restRemainingSeconds === "number") obj.restRemainingSeconds = data.restRemainingSeconds;
                  if (typeof data.timerFontSizeScale === "number") obj.timerFontSizeScale = data.timerFontSizeScale;
                  found = true;
                }
              });
            }
          });
        }
        if (found) {
          // 발표 창의 타이머 조작은 편집 실행 취소 기록에 남기지 않는다.
          updateRunningTimerDisplays();
          renderStage();
          if (data.isRunning) {
            ensureTimerTicker();
          }
        }
      }
    }
  };
}

if (isPresentMode) {
  document.body.classList.add("is-present-mode");
  stage?.classList.add("is-fullscreen");

  const intakeEl = $("#aiIntake");
  if (intakeEl) {
    intakeEl.style.display = "none";
    intakeEl.hidden = true;
  }
  const modalEl = $("#styleConfigModal");
  if (modalEl) {
    modalEl.style.display = "none";
    modalEl.hidden = true;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const pageFromUrl = parseInt(urlParams.get("page"), 10);
  if (!isNaN(pageFromUrl) && pageFromUrl >= 0) {
    // SYNC_STATE가 도착하기 전 기본 상태에서도 범위를 벗어난 인덱스가 되지 않도록 제한
    state.currentPageIndex = Math.min(pageFromUrl, Math.max(0, (state.pages?.length || 1) - 1));
  }

  try {
    if (window.opener && window.opener.state && Array.isArray(window.opener.state.pages)) {
      state.design = window.opener.state.design || state.design;
      state.customPalette = window.opener.state.customPalette || null;
      state.fixedOverlays = window.opener.state.fixedOverlays || defaultFixedOverlays();
      state.bgm = sanitizeBgmConfig(window.opener.state.bgm, false);
      state.pages = window.opener.state.pages;
      const targetIdx = !isNaN(pageFromUrl) ? pageFromUrl : (typeof window.opener.state.currentPageIndex === "number" ? window.opener.state.currentPageIndex : 0);
      state.currentPageIndex = Math.min(Math.max(0, targetIdx), state.pages.length - 1);
      document.body.dataset.design = state.design;
      applyThemePalette();
      renderStage();
      isPresentPageInitialized = true;
      requestMissingAudioAssets();
      bgmController.enterPresentation();
    }
  } catch (e) {
    console.warn("Opener sync fallback:", e);
  }

  setTimeout(() => {
    try {
      if (!document.fullscreenElement) {
        (document.documentElement.requestFullscreen?.() || stage?.requestFullscreen?.())?.catch(() => {});
      }
    } catch (e) {}
  }, 150);

  setTimeout(() => {
    if (syncChannel) syncChannel.postMessage({ action: "REQUEST_INITIAL_STATE", sessionId: currentSessionId });
  }, 100);

  window.addEventListener("keydown", (e) => {
    if (!isPresentMode) return;
    if (isTextInputTarget(e.target) || isTextInputTarget(document.activeElement)) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(e.key)) {
      e.preventDefault();
      navigateFullscreenNext();
    } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
      e.preventDefault();
      navigateFullscreenPrev();
    } else if (e.key === "Escape") {
      if (presentTextState.notes.length > 0) {
        e.preventDefault();
        clearPresentTextNotes();
        return;
      }
      if (presentZoomState.active) {
        e.preventDefault();
        resetPresentZoom();
        return;
      }
      try { navigator.keyboard?.unlock?.(); } catch (err) {}
      window.close();
    }
  });

  // 빈 배경 클릭 진행은 아래 공통 캡처 핸들러(stage click, capture)에서 한 번만 처리한다.
  // (이전에는 여기에도 버블 핸들러가 있어 한 번 클릭에 두 단계씩 진행되었다.)

  window.addEventListener("beforeunload", () => {
    clearPresentTextNotes();
    resetPresentZoom();
    bgmController.exitPresentation();
  });
  window.addEventListener("pagehide", () => {
    clearPresentTextNotes();
    resetPresentZoom();
    bgmController.exitPresentation();
  });
}

stage?.addEventListener("input", () => {
  if (!isPresentMode) {
    broadcastState();
  }
});

document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement) {
    state.selectedIds.clear();
    // 썸네일 다중 선택이 남아 있으면 발표 중 키 입력으로 여러 슬라이드가 지워질 수 있어 초기화한다.
    state.selectedPageIndices = new Set([state.currentPageIndex]);
    state.pageSelectionAnchor = state.currentPageIndex;
    stage.classList.add("is-fullscreen");
    document.body.classList.add("is-fullscreen");
    if (!isPresentMode) fullscreenAnimStep = 0;
    try {
      if (navigator.keyboard && typeof navigator.keyboard.lock === "function") {
        navigator.keyboard.lock(["Escape"]).catch(() => {});
      }
    } catch (err) {}
    renderStage();
    if (!isPresentMode) {
      bgmController.enterPresentation();
    }
  } else {
    try {
      if (navigator.keyboard && typeof navigator.keyboard.unlock === "function") {
        navigator.keyboard.unlock();
      }
    } catch (err) {}
    clearPresentTextNotes();
    resetPresentZoom();
    if (isPresentMode) {
      // 이중 창 발표 창은 항상 발표 레이아웃(is-fullscreen)을 유지하고, 진행 단계도 보존한다.
      updateStageScale();
      requestAnimationFrame(() => {
        updateStageScale();
        fitAllText();
      });
      return;
    }
    stage.classList.remove("is-fullscreen");
    document.body.classList.remove("is-fullscreen");
    fullscreenAnimStep = 0;
    stage.querySelectorAll(".fullscreen-anim-hidden, .fullscreen-anim-visible, .fullscreen-anim-instant").forEach((element) => {
      element.classList.remove("fullscreen-anim-hidden", "fullscreen-anim-visible", "fullscreen-anim-instant");
    });
    if (!isPresentMode) {
      bgmController.exitPresentation();
    }
    resetLayoutScrollPositions();
    updateRunningTimerDisplays();
    renderStage();
    requestAnimationFrame(() => {
      resetLayoutScrollPositions();
      updateStageScale();
      fitAllText();
    });
    setTimeout(() => {
      resetLayoutScrollPositions();
      updateStageScale();
      fitAllText();
    }, 80);
  }
});

stage.addEventListener("click", (event) => {
  const isFullscreen = document.fullscreenElement === stage || document.fullscreenElement === document.documentElement;
  if (isFullscreen || isPresentMode) {
    if (Date.now() < presentTextState.suppressNextStageClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target.closest(".timer-object-card, .bgm-present-control, .present-text-layer, .present-text-note, .present-zoom-hud, button, input, select, a, .html-content-wrapper, .html-card-object")) {
      return;
    }
    if (presentZoomState.active) {
      event.preventDefault();
      event.stopPropagation();
      const local = clientToStageLocal(event.clientX, event.clientY);
      presentZoomState.focusX = local.x;
      presentZoomState.focusY = local.y;
      presentZoomState.pinned = !presentZoomState.pinned;
      updatePresentMagnifierPosition();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    navigateFullscreenNext();
  }
}, true);

function isStageBackgroundTarget(target) {
  if (!target || target === stage) return true;
  if (target.classList.contains("stage-background") || target.classList.contains("presentation-stage") || target.classList.contains("empty-page")) return true;
  if (target.closest(".canvas-object") || target.closest(".resize-handle") || target.closest(".stage-floating-actions") || target.closest("button") || target.closest("input") || target.closest("select") || target.closest("a")) {
    return false;
  }
  return true;
}

stage.addEventListener("pointerdown", (event) => {
  commitActiveTextEditing();
  if (event.button !== 0 || document.fullscreenElement === stage || isPresentMode || event.target?.closest?.(".present-text-layer, .present-zoom-hud")) return;
  if (!isStageBackgroundTarget(event.target)) return;

  event.preventDefault();
  blurActiveFormControl();
  hideTextToolbar();

  const startPoint = getStagePoint(event);
  const isCtrl = event.ctrlKey || event.metaKey;
  const initialSelectedIds = new Set(isCtrl ? state.selectedIds : []);

  if (!isCtrl) {
    state.selectedIds.clear();
    state.selectedCell = null;
    state.selectedCells = null;
    stage.querySelectorAll(".is-cell-selected").forEach((c) => c.classList.remove("is-cell-selected"));
    updateSelectionClasses();
    renderControls();
  }

  const box = document.createElement("div");
  box.className = "stage-marquee-box";
  box.style.left = `${startPoint.x}%`;
  box.style.top = `${startPoint.y}%`;
  box.style.width = "0%";
  box.style.height = "0%";
  stage.append(box);

  const move = (moveEvent) => {
    const currentPoint = getStagePoint(moveEvent);
    const minX = Math.min(startPoint.x, currentPoint.x);
    const maxX = Math.max(startPoint.x, currentPoint.x);
    const minY = Math.min(startPoint.y, currentPoint.y);
    const maxY = Math.max(startPoint.y, currentPoint.y);

    const widthPct = maxX - minX;
    const heightPct = maxY - minY;

    box.style.left = `${minX}%`;
    box.style.top = `${minY}%`;
    box.style.width = `${widthPct}%`;
    box.style.height = `${heightPct}%`;

    const page = currentPage();
    if (!page || !Array.isArray(page.objects)) return;

    const intersectedIds = new Set();
    page.objects.forEach((object) => {
      const objRight = object.x + object.w;
      const objBottom = object.y + object.h;
      if (object.x < maxX && objRight > minX && object.y < maxY && objBottom > minY) {
        intersectedIds.add(object.id);
      }
    });

    state.selectedIds = new Set([...initialSelectedIds, ...intersectedIds]);
    updateSelectionClasses();
  };

  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    box.remove();
    renderControls();
    if (state.selectedIds.size === 1) {
      const singleId = [...state.selectedIds][0];
      const singleObj = currentPage()?.objects?.find((o) => o.id === singleId);
      const singleEl = stage.querySelector(`[data-object-id="${singleId}"]`);
      if (singleObj && singleEl && singleObj.type !== "timer") {
        showTextToolbar(singleObj, singleEl);
      }
    }
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
});

$("#stageCopyBtn")?.addEventListener("click", () => executeCopy());
$("#stageCutBtn")?.addEventListener("click", () => {
  if (executeCopy()) {
    deleteSelectedObjects();
    showSaveToast("✂️ 개체 잘라내기 완료");
  }
});

function insertClipboardImage(blob) {
  const targetPage = currentPage();
  if (!targetPage) return;

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    const dataUrl = String(reader.result);

    // 1. 카드가 선택되어 있고 이미지 삽입 가능한 개체인 경우 해당 카드의 imageSrc로 설정
    const selected = getSelectedActionObject(targetPage);
    if (selected && selected.type !== "image" && selected.type !== "table" && selected.type !== "chart") {
      snapshot();
      selected.imageSrc = dataUrl;
      render();
      showSaveToast("🖼️ 선택한 개체에 클립보드 이미지가 삽입되었습니다.");
      return;
    }

    // 2. 아니면 슬라이드에 새로운 이미지 개체 추가
    snapshot();
    const existingImages = targetPage.objects.filter((obj) => obj.type === "image").length;
    const placement = getNewImagePlacement(targetPage, existingImages);
    const newImageObj = {
      id: createId("image"),
      type: "image",
      role: "image",
      src: dataUrl,
      name: `clipboard_${Date.now()}.png`,
      ...placement
    };
    targetPage.objects.push(newImageObj);
    state.selectedIds.clear();
    state.selectedIds.add(newImageObj.id);
    render();
    showSaveToast("🖼️ 클립보드 이미지가 슬라이드에 추가되었습니다.");
  });
  reader.readAsDataURL(blob);
}

let internalCopyType = null; // "page" | "objects" | null
let lastInternalCopyTime = 0;

window.addEventListener("focus", () => {
  // 사용자가 외부 창(캡처 도구 등)을 다녀왔을 경우를 위해 3초 이상 경과 시 내부 복사 우선권 리셋
  if (Date.now() - lastInternalCopyTime > 3000) {
    internalCopyType = null;
  }
});

async function executePasteWithImageFallback() {
  if (internalCopyType && (copiedPage || (copiedObjects && copiedObjects.length > 0))) {
    return executePaste();
  }

  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          insertClipboardImage(blob);
          return true;
        }
      }
    } catch (e) {
      // 권한 미허용 또는 이미지 미존재 시 내부 클립보드로 진행
    }
  }
  return executePaste();
}

$("#stagePasteBtn")?.addEventListener("click", () => executePasteWithImageFallback());

let lastPasteEventHandledTime = 0;

window.addEventListener("paste", (event) => {
  const activeEl = document.activeElement;
  const isEditingInput = activeEl && (
    activeEl.tagName === "INPUT" ||
    activeEl.tagName === "TEXTAREA"
  );
  const isEditingEditable = activeEl?.isContentEditable || activeEl?.closest?.("[contenteditable='true']");

  if (isEditingInput || isEditingEditable) {
    return;
  }
  // 발표/전체 화면 중에는 슬라이드·개체 붙여넣기를 허용하지 않는다.
  if (isPresentationOrFullscreenActive()) {
    return;
  }

  // 1. 앱 내부에서 슬라이드나 개체를 복사한 경우: 내부 복사본 붙여넣기 최우선!
  if (internalCopyType && (copiedPage || (copiedObjects && copiedObjects.length > 0))) {
    const handled = executePaste();
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
      lastPasteEventHandledTime = Date.now();
      return;
    }
  }

  // 2. 외부 클립보드 아이템에서 이미지 확인
  const items = event.clipboardData?.items;
  if (items && items.length > 0) {
    for (const item of items) {
      if (item.type && item.type.indexOf("image") !== -1) {
        const blob = item.getAsFile();
        if (blob) {
          event.preventDefault();
          event.stopPropagation();
          lastPasteEventHandledTime = Date.now();
          insertClipboardImage(blob);
          return;
        }
      }
    }
  }

  // 3. 이미지가 없는 경우 내부 개체/슬라이드 붙여넣기
  const handled = executePaste();
  if (handled) {
    event.preventDefault();
    event.stopPropagation();
    lastPasteEventHandledTime = Date.now();
  }
});

const SHARED_CLIPBOARD_STORAGE_KEY = "local_ppt_shared_clipboard";

function saveToSharedClipboard(type, payload = {}) {
  try {
    const data = {
      type,
      version: 1,
      timestamp: Date.now(),
      sourceDesign: state.design,
      sourcePalette: getCurrentPalette(),
      ...payload
    };
    localStorage.setItem(SHARED_CLIPBOARD_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    // 저장 공간 초과(큰 이미지 등)로 실패하면 이전 복사본이 붙여넣어지지 않도록 공유 클립보드를 비운다.
    console.warn("Shared clipboard write warning:", err);
    try { localStorage.removeItem(SHARED_CLIPBOARD_STORAGE_KEY); } catch (removeErr) {}
  }
}

function readFromSharedClipboard() {
  try {
    const raw = localStorage.getItem(SHARED_CLIPBOARD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && (parsed.type === "objects" || parsed.type === "page" || parsed.type === "pages")) {
      return parsed;
    }
  } catch (err) {
    console.warn("Shared clipboard read warning:", err);
  }
  return null;
}

function adaptObjectToTargetTheme(object, sourcePalette, targetPalette) {
  if (!object) return;
  if (!Array.isArray(sourcePalette) || !Array.isArray(targetPalette)) return;

  const norm = (c) => String(c || "").trim().toLowerCase();
  const mapColor = (val) => {
    if (!val || typeof val !== "string") return val;
    const nVal = norm(val);
    for (let i = 0; i < Math.min(sourcePalette.length, targetPalette.length); i++) {
      if (nVal === norm(sourcePalette[i])) {
        return targetPalette[i];
      }
    }
    return val;
  };

  if (object.bgColor) object.bgColor = mapColor(object.bgColor);
  if (object.textColor) object.textColor = mapColor(object.textColor);
  if (object.borderColor) object.borderColor = mapColor(object.borderColor);

  if (object.type === "table" && object.cellStyles && typeof object.cellStyles === "object") {
    Object.values(object.cellStyles).forEach((cStyle) => {
      if (!cStyle) return;
      if (cStyle.bgColor) cStyle.bgColor = mapColor(cStyle.bgColor);
      if (cStyle.textColor) cStyle.textColor = mapColor(cStyle.textColor);
      if (cStyle.borderColor) cStyle.borderColor = mapColor(cStyle.borderColor);
    });
  }
}

window.addEventListener("storage", (event) => {
  if (event.key === SHARED_CLIPBOARD_STORAGE_KEY && event.newValue) {
    try {
      const data = JSON.parse(event.newValue);
      if (data && data.type === "objects" && Array.isArray(data.objects)) {
        copiedObjects = data.objects;
        copiedFromPageId = data.sourcePageId || null;
        copiedPage = null;
        pasteOffsetCount = 0;
      } else if (data && data.type === "page" && data.page) {
        copiedPage = data.page;
        copiedPages = [data.page];
        copiedObjects = [];
        copiedFromPageId = null;
        pasteOffsetCount = 0;
      } else if (data && data.type === "pages" && Array.isArray(data.pages) && data.pages.length) {
        copiedPages = data.pages;
        copiedPage = data.pages[0];
        copiedObjects = [];
        copiedFromPageId = null;
        pasteOffsetCount = 0;
      }
    } catch (err) {
      console.warn("Storage sync error:", err);
    }
  }
});

function copySelectedObjects() {
  const page = currentPage();
  if (!page || !Array.isArray(page.objects)) return false;
  const selected = page.objects.filter((object) => state.selectedIds.has(object.id));
  if (!selected.length) return false;
  copiedObjects = JSON.parse(JSON.stringify(selected));
  copiedFromPageId = page.id;
  pasteOffsetCount = 0;
  copiedPage = null;
  internalCopyType = "objects";
  lastInternalCopyTime = Date.now();

  saveToSharedClipboard("objects", {
    objects: copiedObjects,
    sourcePageId: page.id
  });

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText("LOCAL_PPT_INTERNAL_OBJECTS_COPY").catch(() => {});
  }

  showSaveToast(`📋 개체 ${copiedObjects.length}개 복사 완료`);
  return true;
}

function copyCurrentPage() {
  const page = currentPage();
  if (!page) return false;
  copiedPage = JSON.parse(JSON.stringify(page));
  copiedPages = [copiedPage];
  copiedObjects = [];
  copiedFromPageId = null;
  pasteOffsetCount = 0;
  internalCopyType = "page";
  lastInternalCopyTime = Date.now();

  saveToSharedClipboard("page", {
    page: copiedPage
  });

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText("LOCAL_PPT_INTERNAL_PAGE_COPY").catch(() => {});
  }

  showSaveToast(`📋 현재 슬라이드 복사 완료 (페이지 ${state.currentPageIndex + 1})`);
  return true;
}

function copySelectedPages() {
  const selIndices = getSelectedPageIndices();
  if (selIndices.length === 0) return false;
  if (selIndices.length === 1) {
    return copyCurrentPage();
  }

  const pagesToCopy = selIndices.map((idx) => state.pages[idx]).filter(Boolean);
  if (pagesToCopy.length === 0) return false;

  copiedPages = JSON.parse(JSON.stringify(pagesToCopy));
  copiedPage = copiedPages[0];
  copiedObjects = [];
  copiedFromPageId = null;
  pasteOffsetCount = 0;
  internalCopyType = "pages";
  lastInternalCopyTime = Date.now();

  saveToSharedClipboard("pages", {
    pages: copiedPages,
    sourcePalette: getCurrentPalette()
  });

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText("LOCAL_PPT_INTERNAL_PAGES_COPY").catch(() => {});
  }

  showSaveToast(`📋 슬라이드 ${copiedPages.length}개 복사 완료`);
  return true;
}

function executeCopy() {
  const selection = window.getSelection();
  const selectedText = selection ? selection.toString() : "";
  if (selectedText && selectedText.trim().length > 0 && document.activeElement?.isContentEditable) {
    return false;
  }
  if (state.selectedIds.size > 0 && copySelectedObjects()) return true;
  if (state.selectedPageIndices && state.selectedPageIndices.size > 1) {
    return copySelectedPages();
  }
  return copyCurrentPage();
}

function executePaste() {
  const shared = readFromSharedClipboard();
  // 이 탭에서 더 최근에 복사한 내용이 있으면 오래된 공유 클립보드보다 메모리 복사본을 우선한다.
  const sharedIsStale = shared && typeof lastInternalCopyTime === "number" && lastInternalCopyTime > 0
    && Number(shared.timestamp || 0) + 50 < lastInternalCopyTime;
  if (shared && !sharedIsStale) {
    if (shared.type === "objects" && Array.isArray(shared.objects) && shared.objects.length > 0) {
      return pasteCopiedObjects(shared.objects, shared.sourcePageId, shared.sourcePalette);
    }
    if (shared.type === "pages" && Array.isArray(shared.pages) && shared.pages.length > 0) {
      return pasteCopiedPages(shared.pages, shared.sourcePalette);
    }
    if (shared.type === "page" && shared.page) {
      return pasteCopiedPage(shared.page, shared.sourcePalette);
    }
  }

  if (copiedObjects && copiedObjects.length > 0) {
    return pasteCopiedObjects();
  }
  if (copiedPages && copiedPages.length > 1) {
    return pasteCopiedPages();
  }
  if (copiedPage) {
    return pasteCopiedPage();
  }
  showSaveToast("⚠️ 복사된 개체나 슬라이드가 없습니다.");
  return false;
}

function clonePageWithNewIds(sourcePage) {
  if (!sourcePage) return null;
  const clone = JSON.parse(JSON.stringify(sourcePage));
  clone.id = createId("page");
  if (clone.type === "cover") clone.type = "content";
  if (!Array.isArray(clone.objects)) clone.objects = [];
  const idMap = new Map();
  clone.objects.forEach((object) => {
    const oldId = object.id || createId("object");
    const newId = createId(object.role || object.type || "object");
    idMap.set(oldId, newId);
    object.id = newId;
  });
  clone.objects.forEach((object) => {
    if (object.parentId && idMap.has(object.parentId)) {
      object.parentId = idMap.get(object.parentId);
    }
  });
  return clone;
}

function pasteCopiedPage(sourcePage = copiedPage, sourcePalette = null) {
  const targetPage = sourcePage || copiedPage;
  if (!targetPage) return false;
  const clone = clonePageWithNewIds(targetPage);
  if (!clone) return false;

  // 옮겨지는 HTML(현재 문서)의 테마 팔레트에 맞춤
  const currentPalette = getCurrentPalette();
  if (sourcePalette && Array.isArray(clone.objects)) {
    clone.objects.forEach((obj) => adaptObjectToTargetTheme(obj, sourcePalette, currentPalette));
  }
  if (clone.design) delete clone.design;

  const insertIndex = state.currentPageIndex + 1;
  snapshot();
  state.pages.splice(insertIndex, 0, clone);
  state.currentPageIndex = insertIndex;
  state.selectedPageIndices = new Set([insertIndex]);
  state.pageSelectionAnchor = insertIndex;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  showSaveToast(`📋 슬라이드 붙여넣기 완료 (새 페이지 ${insertIndex + 1})`);
  return true;
}

function pasteCopiedPages(sourcePages = copiedPages, sourcePalette = null) {
  const targetPages = sourcePages || copiedPages;
  if (!targetPages || !Array.isArray(targetPages) || targetPages.length === 0) return false;
  if (targetPages.length === 1) {
    return pasteCopiedPage(targetPages[0], sourcePalette);
  }

  const currentPalette = getCurrentPalette();
  const clones = targetPages.map((pg) => {
    const clone = clonePageWithNewIds(pg);
    if (sourcePalette && Array.isArray(clone.objects)) {
      clone.objects.forEach((obj) => adaptObjectToTargetTheme(obj, sourcePalette, currentPalette));
    }
    if (clone.design) delete clone.design;
    return clone;
  }).filter(Boolean);

  if (clones.length === 0) return false;

  const insertIndex = state.currentPageIndex + 1;
  snapshot();
  state.pages.splice(insertIndex, 0, ...clones);

  const newIndices = [];
  for (let i = 0; i < clones.length; i++) {
    newIndices.push(insertIndex + i);
  }

  state.currentPageIndex = insertIndex;
  state.selectedPageIndices = new Set(newIndices);
  state.pageSelectionAnchor = insertIndex;
  state.selectedIds.clear();
  state.guides = [];
  hideTextToolbar();
  render();
  showSaveToast(`📋 슬라이드 ${clones.length}개 붙여넣기 완료 (페이지 ${insertIndex + 1}~${insertIndex + clones.length})`);
  return true;
}

function pasteCopiedObjects(sourceList = copiedObjects, fromPageId = copiedFromPageId, sourcePalette = null) {
  const targetList = sourceList || copiedObjects;
  if (!targetList || !Array.isArray(targetList) || !targetList.length) return false;
  const page = currentPage();
  if (!page || !Array.isArray(page.objects)) return false;

  const offset = ((pasteOffsetCount % 6) + 1) * 2;
  const idMap = new Map();
  targetList.forEach((object) => {
    const oldId = object.id || createId("object");
    const newId = createId(object.role || object.type || "object");
    idMap.set(oldId, newId);
  });

  const currentPalette = getCurrentPalette();
  const targetMindRoot = page.objects.find((object) => object.root);
  const clones = [];

  targetList.forEach((source) => {
    if (!source) return;
    const clone = JSON.parse(JSON.stringify(source));
    const newId = idMap.get(source.id) || createId(source.role || source.type || "object");
    clone.id = newId;

    // 옮겨지는 HTML(현재 문서)의 테마 팔레트 색상으로 적응
    if (sourcePalette) {
      adaptObjectToTargetTheme(clone, sourcePalette, currentPalette);
    }

    const srcX = Number(source.x);
    const srcY = Number(source.y);
    const srcW = Number(source.w);
    const srcH = Number(source.h);

    const safeX = isNaN(srcX) ? 10 : srcX;
    const safeY = isNaN(srcY) ? 10 : srcY;
    const safeW = isNaN(srcW) ? 30 : srcW;
    const safeH = isNaN(srcH) ? 20 : srcH;

    if (source.x !== undefined || source.y !== undefined) {
      clone.x = clamp(0, safeX + offset, Math.max(0, 100 - safeW));
      clone.y = clamp(0, safeY + offset, Math.max(0, 100 - safeH));
    }

    if (source.root) {
      clone.root = false;
      clone.role = "mind-node";
      clone.node = true;
      clone.item = true;
      clone.parentId = fromPageId === page.id ? source.id : targetMindRoot?.id || null;
      clone.mindLevel = clone.parentId ? 2 : 1;
    } else if (source.parentId) {
      clone.parentId = idMap.get(source.parentId)
        || (fromPageId === page.id ? source.parentId : targetMindRoot?.id || null);
      if (fromPageId !== page.id && clone.parentId === targetMindRoot?.id) clone.mindLevel = 2;
    }
    clones.push(clone);
  });

  if (!clones.length) return false;

  snapshot();
  page.objects.push(...clones);
  state.selectedIds = new Set(clones.map((object) => object.id));
  state.guides = [];
  pasteOffsetCount += 1;
  hideTextToolbar();
  render();
  showSaveToast(`📋 개체 ${clones.length}개 붙여넣기 완료`);
  return true;
}

let lastNudgeTime = 0;
let nudgeFinishTimer = null;

function moveSelectedObjectsByArrow(arrowKey, isShift, isModifier) {
  const page = currentPage();
  const selected = (page?.objects || []).filter((item) => state.selectedIds.has(item.id));
  if (!selected.length) return false;

  const bounds = getObjectBounds(selected);
  let dx = 0;
  let dy = 0;
  const step = isShift ? 5 : (isModifier ? 0.2 : 1);

  if (arrowKey === "ArrowLeft") dx = -step;
  else if (arrowKey === "ArrowRight") dx = step;
  else if (arrowKey === "ArrowUp") dy = -step;
  else if (arrowKey === "ArrowDown") dy = step;

  if (dx < 0) {
    if (bounds.left <= 0) dx = 0;
    else dx = Math.max(dx, -bounds.left);
  } else if (dx > 0) {
    if (bounds.right >= 100) dx = 0;
    else dx = Math.min(dx, 100 - bounds.right);
  }

  if (dy < 0) {
    if (bounds.top <= 0) dy = 0;
    else dy = Math.max(dy, -bounds.top);
  } else if (dy > 0) {
    if (bounds.bottom >= 100) dy = 0;
    else dy = Math.min(dy, 100 - bounds.bottom);
  }

  if (dx === 0 && dy === 0) return false;

  const now = Date.now();
  if (now - lastNudgeTime > 400) {
    snapshot();
  }
  lastNudgeTime = now;

  selected.forEach((item) => {
    const curX = typeof item.x === "number" ? item.x : 0;
    const curY = typeof item.y === "number" ? item.y : 0;
    item.x = Math.round((curX + dx) * 100) / 100;
    item.y = Math.round((curY + dy) * 100) / 100;
  });

  renderStage();

  clearTimeout(nudgeFinishTimer);
  nudgeFinishTimer = setTimeout(() => {
    renderPages();
    if (!isPresentMode) {
      broadcastState();
    }
  }, 250);

  return true;
}

function handleTimerShortcutKeys(event, modifier, presentationActive) {
  const page = currentPage();
  let targetTimers = [];
  if (presentationActive) {
    const pageTimers = (page?.objects || []).filter((o) => o.type === "timer");
    const runningTimers = pageTimers.filter((o) => o.isRunning);
    targetTimers = runningTimers.length ? runningTimers : pageTimers;
  } else {
    targetTimers = (page?.objects || []).filter((o) => state.selectedIds.has(o.id) && o.type === "timer");
  }
  if (!targetTimers.length) return false;

  if (event.shiftKey && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    let delta = 0;
    if (event.key === "ArrowRight") delta = 10;
    else if (event.key === "ArrowLeft") delta = -10;
    else if (event.key === "ArrowUp") delta = 60;
    else if (event.key === "ArrowDown") delta = -60;
    if (!isPresentMode && !presentationActive) snapshot();
    targetTimers.forEach((timer) => {
      if (timer.mode === "stopwatch") {
        timer.elapsedSeconds = Math.max(0, (timer.elapsedSeconds || 0) + delta);
      } else {
        const curRem = typeof timer.remainingSeconds === "number" ? timer.remainingSeconds : (timer.duration || 300);
        timer.remainingSeconds = Math.max(0, curRem + delta);
        timer.duration = Math.max(0, (timer.duration || 300) + delta);
      }
      if (isPresentMode) broadcastTimerUpdate(timer);
    });
    if (!isPresentMode) broadcastState();
    updateRunningTimerDisplays();
    return true;
  }

  if (modifier && ["ArrowUp", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    const scaleDelta = event.key === "ArrowUp" ? 0.1 : -0.1;
    if (!isPresentMode && !presentationActive) snapshot();
    targetTimers.forEach((timer) => {
      const curScale = typeof timer.timerFontSizeScale === "number" ? timer.timerFontSizeScale : 1.0;
      timer.timerFontSizeScale = Math.max(0.3, Math.min(3.0, Math.round((curScale + scaleDelta) * 10) / 10));
      if (isPresentMode) broadcastTimerUpdate(timer);
    });
    if (!isPresentMode) broadcastState();
    updateRunningTimerDisplays();
    return true;
  }
  return false;
}

document.addEventListener("keydown", (event) => {
  const isFullscreen = document.fullscreenElement === stage || document.fullscreenElement === document.documentElement;
  const modifier = event.ctrlKey || event.metaKey;

  const activeEl = document.activeElement;
  const targetEl = event.target;
  const inFormField = ["INPUT", "TEXTAREA", "SELECT"].includes(activeEl?.tagName) || ["INPUT", "TEXTAREA", "SELECT"].includes(targetEl?.tagName);
  const isContentEditing = Boolean(
    activeEl?.isContentEditable ||
    targetEl?.isContentEditable ||
    activeEl?.closest?.("[contenteditable='true']") ||
    targetEl?.closest?.("[contenteditable='true']") ||
    document.querySelector(".canvas-text[contenteditable='true']")
  );
  const isEditingText = inFormField || isContentEditing;

  if (isPresentMode || isFullscreen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (presentTextState.notes.length > 0) {
        clearPresentTextNotes();
        return;
      }
      if (presentZoomState.active) {
        resetPresentZoom();
        return;
      }
      try { navigator.keyboard?.unlock?.(); } catch (err) {}
      if (isPresentMode) window.close();
      else if (document.fullscreenElement) document.exitFullscreen()?.catch?.(() => {});
      return;
    }
    if (isEditingText) return;
    if (!event.isComposing && event.keyCode !== 229 && !modifier && !event.altKey) {
      const pKey = event.key ? event.key.toLowerCase() : "";
      const pCode = event.code || "";
      const pKeyCode = event.keyCode;
      if (pCode === "KeyZ" || pKey === "z" || pKey === "ㅋ" || pKeyCode === 90) {
        event.preventDefault();
        event.stopPropagation();
        togglePresentZoom();
        return;
      }
      if (pCode === "KeyT" || pKey === "t" || pKey === "ㅅ" || pKeyCode === 84) {
        event.preventDefault();
        event.stopPropagation();
        createPresentTextNoteAtMouse();
        return;
      }
    }
    if (!event.shiftKey && !modifier) {
      if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        navigateFullscreenNext();
        return;
      }
      if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        navigateFullscreenPrev();
        return;
      }
    }
    // 발표/전체 화면에서는 타이머 조절과 전체 화면 전환(F)만 허용하고,
    // 삭제·붙여넣기·실행 취소·애니메이션 삭제 등 편집 단축키는 차단한다.
    if (event.isComposing || event.keyCode === 229) return;
    if (handleTimerShortcutKeys(event, modifier, true)) return;
    const presentKey = event.key ? event.key.toLowerCase() : "";
    const isPresentFullscreenKey = !modifier && !event.altKey
      && (event.keyCode === 70 || event.code === "KeyF" || presentKey === "f" || presentKey === "ㄹ");
    if (isPresentFullscreenKey) {
      event.preventDefault();
      toggleFullscreenPresentation();
    }
    return;
  }

  if (event.isComposing || event.keyCode === 229) return;
  const key = event.key ? event.key.toLowerCase() : "";
  const code = event.code || "";
  const keyCode = event.keyCode;

  const page = currentPage();
  if (handleTimerShortcutKeys(event, modifier, false)) return;
  const isArrowKey = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key);
  if (isArrowKey && !isEditingText && state.selectedIds.size > 0 && !isPresentMode && !isFullscreen) {
    event.preventDefault();
    event.stopPropagation();
    moveSelectedObjectsByArrow(event.key, event.shiftKey, modifier);
    return;
  }

  if ((event.key === "Enter" || event.key === "F2") && !isEditingText && !modifier && state.selectedIds.size === 1) {
    const singleObjId = Array.from(state.selectedIds)[0];
    const singleObj = page?.objects?.find((o) => o.id === singleObjId);
    if (singleObj?.type === "table") {
      const targetCellCoord = (state.selectedCell && state.selectedCell.objectId === singleObj.id)
        ? state.selectedCell
        : { rowIndex: 0, columnIndex: 0 };
      const cellKey = `${targetCellCoord.rowIndex},${targetCellCoord.columnIndex}`;
      const cellEl = stage?.querySelector(`[data-object-id="${singleObj.id}"] table [data-cell-key="${cellKey}"]`);
      if (cellEl) {
        event.preventDefault();
        beginCellEdit(event, singleObj, targetCellCoord.rowIndex, targetCellCoord.columnIndex, cellEl);
        return;
      }
    } else if (singleObj && singleObj.type !== "image" && singleObj.type !== "chart" && singleObj.type !== "scale") {
      const wrapper = stage?.querySelector(`[data-object-id="${singleObj.id}"]`);
      const textEl = wrapper?.querySelector(".canvas-text") || wrapper;
      if (wrapper && textEl) {
        event.preventDefault();
        beginTextEdit(event, singleObj, wrapper, textEl);
        return;
      }
    }
  }

  const isAnimKey = (keyCode === 65 || code === "KeyA" || key === "a" || key === "ㅁ") && !modifier && !isEditingText;
  if (isAnimKey) {
    event.preventDefault();
    if (event.shiftKey) {
      snapshot();
      currentPage().objects.forEach((object) => {
        delete object.animOrder;
        delete object.animType;
        delete object.animIn;
        delete object.animOut;
      });
      render();
      return;
    }
    toggleAnimMode(!isAnimMode);
    return;
  }

  const isMergeKey = (keyCode === 77 || code === "KeyM" || key === "m" || key === "ㅡ") && !modifier && !isEditingText;
  if (isMergeKey) {
    const activeTable = resolveActiveTableObject();
    if (activeTable && state.selectedIds.has(activeTable.id)) {
      if (mergeSelectedTableCells(activeTable) || unmergeSelectedTableCells(activeTable)) {
        event.preventDefault();
        return;
      }
    }
    if (mergeSelectedCards()) {
      event.preventDefault();
      return;
    }
  }

  const isDeleteKey = ["Delete", "Del", "Backspace"].includes(event.key) || ["delete", "del", "backspace"].includes(key) || keyCode === 46 || keyCode === 8;
  if (isDeleteKey && !isEditingText) {
    const activeTable = resolveActiveTableObject();
    if (activeTable && state.selectedIds.size === 1 && state.selectedIds.has(activeTable.id)) {
      const selectedCellKeys = getSelectedTableCellKeys(activeTable.id);
      const hasNonEmptySelectedCell = selectedCellKeys.some((k) => {
        const [r, c] = k.split(",").map(Number);
        return Boolean(String(activeTable.cells?.[r]?.[c] || "").trim());
      });
      if (hasNonEmptySelectedCell) {
        event.preventDefault();
        snapshot();
        activeTable.userEditedCells = activeTable.userEditedCells || {};
        selectedCellKeys.forEach((k) => {
          const [r, c] = k.split(",").map(Number);
          if (activeTable.cells?.[r] && c >= 0 && c < activeTable.cells[r].length) {
            activeTable.cells[r][c] = "";
            if (activeTable.cellHtml) delete activeTable.cellHtml[k];
            activeTable.userEditedCells[k] = true;
          }
        });
        renderStage();
        renderPageList();
        return;
      }
    }
    if (deleteSelectedObjects()) {
      event.preventDefault();
      return;
    }
    if (state.selectedPageIndices && state.selectedPageIndices.size > 1 && state.selectedIds.size === 0) {
      if (deleteSelectedPages()) {
        event.preventDefault();
        return;
      }
    }
  }

  if (event.key === "Escape" || keyCode === 27) {
    // 사이드바 입력란·모달 textarea에서 Esc는 선택 해제/재렌더를 일으키지 않는다.
    if (inFormField) return;
    if (isAnimMode) {
      toggleAnimMode(false);
      return;
    }
    state.selectedIds.clear();
    state.guides = [];
    hideTextToolbar();
    renderStage();
    return;
  }

  if (modifier && (event.key === "]" || event.key === "}") && !isEditingText) {
    event.preventDefault();
    if (event.shiftKey) bringToFrontSelectedObjects();
    else bringForwardSelectedObjects();
    return;
  }
  if (modifier && (event.key === "[" || event.key === "{") && !isEditingText) {
    event.preventDefault();
    if (event.shiftKey) sendToBackSelectedObjects();
    else sendBackwardSelectedObjects();
    return;
  }

  const isCopyKey = modifier && (keyCode === 67 || code === "KeyC" || key === "c" || key === "ㅊ");
  const isPasteKey = modifier && (keyCode === 86 || code === "KeyV" || key === "v" || key === "ㅍ");
  const isCutKey = modifier && (keyCode === 88 || code === "KeyX" || key === "x" || key === "ㅌ");
  const isUndoKey = modifier && (keyCode === 90 || code === "KeyZ" || key === "z" || key === "ㅋ");

  if (isCopyKey && !isEditingText) {
    event.preventDefault();
    event.stopPropagation();
    executeCopy();
    return;
  }
  if (isPasteKey && !isEditingText) {
    if (internalCopyType && (copiedPage || (copiedObjects && copiedObjects.length > 0))) {
      event.preventDefault();
      event.stopPropagation();
      executePaste();
      lastPasteEventHandledTime = Date.now();
      return;
    }
    setTimeout(() => {
      if (Date.now() - lastPasteEventHandledTime > 80) {
        executePaste();
      }
    }, 40);
    return;
  }
  if (isCutKey && !isEditingText) {
    event.preventDefault();
    if (executeCopy()) {
      deleteSelectedObjects();
      showSaveToast("✂️ 개체 잘라내기 완료");
    }
    return;
  }
  if (isUndoKey && !isEditingText) {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  const isRedoKey = modifier && !event.shiftKey && (keyCode === 89 || code === "KeyY" || key === "y" || key === "ㅛ");
  if (isRedoKey && !isEditingText) {
    event.preventDefault();
    redo();
    return;
  }
  if (event.key === "Tab" && !isEditingText) {
    const activeTable = resolveActiveTableObject();
    if (activeTable && state.selectedIds.has(activeTable.id)) {
      if (moveTableCellSelectionByTab(activeTable, event.shiftKey ? -1 : 1)) {
        event.preventDefault();
        return;
      }
    }
    if (changeSelectedBulletHierarchy(event.shiftKey ? -1 : 1)) {
      event.preventDefault();
      return;
    }
  }
  const isFullscreenKey = !modifier && !event.altKey
    && (keyCode === 70 || code === "KeyF" || key === "f" || key === "ㄹ")
    && !isEditingText
    && !hasOpenDialogModal();
  if (isFullscreenKey) {
    event.preventDefault();
    toggleFullscreenPresentation();
  }
});

window.addEventListener("resize", () => {
  updateStageScale();
  if (presentZoomState.active) {
    rebuildPresentMagnifierClone();
    updatePresentMagnifierPosition();
  }
  requestAnimationFrame(fitAllText);
});
populateVariantSelects();
render();

function normalizeAiText(value, maxLength = 220) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function getAiItems(slide) {
  const source = Array.isArray(slide?.items)
    ? slide.items
    : Array.isArray(slide?.bullets)
      ? slide.bullets
      : [];
  return source
    .map((item) => normalizeAiText(item))
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
}

function getAiChartData(slide) {
  if (!Array.isArray(slide?.chartData)) return [];
  return slide.chartData
    .map((item, index) => ({
      label: normalizeAiText(item?.label || `항목 ${index + 1}`, 40),
      value: Number(item?.value)
    }))
    .filter((item) => item.label && Number.isFinite(item.value) && item.value >= 0)
    .slice(0, CHART_MAX_ITEMS);
}

function getAiTableData(slide) {
  if (!Array.isArray(slide?.tableData)) return [];
  return slide.tableData
    .filter(Array.isArray)
    .slice(0, 9)
    .map((row) => row.slice(0, 6).map((cell) => normalizeAiText(cell, 80)))
    .filter((row) => row.some(Boolean));
}

function createAiBulletPage(slide, suppliedItems) {
  const page = createContentPage();
  const items = suppliedItems || getAiItems(slide);
  buildTemplate(page, "bullet");
  const title = page.objects.find((object) => object.role === "page-title");
  if (title) title.text = normalizeAiText(slide?.title, 100) || "핵심 내용";
  page.objects = page.objects.filter((object) => object.role !== "bullet-item");
  const bulletItems = (items.length ? items : ["내용을 입력하세요."]).map((text) => (
    createTextObject("bullet-item", text, 8, 0, 84, 9, { item: true, bulletLevel: 1 })
  ));
  page.objects.push(...bulletItems);
  layoutBulletItems(page);
  return page;
}

function createAiMindmapPage(slide) {
  const page = createContentPage();
  const root = createTextObject(
    "mind-root",
    normalizeAiText(slide?.title, 70) || "핵심 주제",
    42,
    45,
    16,
    14,
    { item: false, node: true, root: true, mindLevel: 1 }
  );
  const items = getAiItems(slide);
  const branches = (items.length ? items : ["핵심 내용"])
    .slice(0, 8)
    .map((text) => createMindNode(text, root.id, 2));
  page.template = "mindmap";
  page.objectCategory = "diagram";
  page.variant = "connectedCircles";
  page.objects = [root, ...branches];
  layoutMindmapTree(page);
  return page;
}

// AI 슬라이드를 SVG 객체로 만들 때, 원본 데이터를 변환할 수 없으면 샘플을 노출하지 않도록
// 항목 텍스트를 그대로 담는 기존(레거시) 템플릿으로 대체한다.
const AI_SVG_DIAGRAM_FALLBACK = { gantt: "timeline", treemap: "connectedCircles", swimlane: "process", sankey: "process", flowchart: "process", fishbone: "connectedCircles", mindmapSvg: "connectedCircles" };

function resolveAiSvgObjectText(page, category, items, chartData, titleText) {
  const variant = page.variant;
  if (category === "diagram" && SVG_DIAGRAM_VARIANTS.has(variant)) {
    const samples = window.PptSvgDiagramSamples;
    const converted = samples?.fromBlocksToDiagramText
      ? samples.fromBlocksToDiagramText(variant, items.map((text) => ({ text })), titleText)
      : "";
    const sampleText = samples?.getDefaultText?.(variant) || "";
    if (converted && converted.trim() && converted !== sampleText) {
      return { type: "svg-diagram", rawText: converted };
    }
    if (variant === "quadrant") {
      page.quadrantLegacyMode = true;
    } else {
      page.variant = AI_SVG_DIAGRAM_FALLBACK[variant] || "process";
    }
    return null;
  }
  if (category === "chart" && REPORT_CHART_VARIANTS.has(variant)) {
    const samples = window.PptReportChartSamples;
    const canConvert = samples?.canConvertLegacyChart
      ? samples.canConvertLegacyChart(variant)
      : DUAL_MODE_CHART_VARIANTS.has(variant);
    if (canConvert && samples?.fromLegacyChartToReportText) {
      const converted = samples.fromLegacyChartToReportText(variant, chartData, titleText);
      const sampleText = samples.getDefaultText?.(variant) || "";
      if (converted && converted.trim() && converted !== sampleText) {
        return { type: "report-chart", rawText: converted };
      }
    }
    if (DUAL_MODE_CHART_VARIANTS.has(variant)) {
      page.chartLegacyMode = true;
    } else {
      page.variant = "column";
    }
    return null;
  }
  return null;
}

function createAiObjectPage(slide) {
  const requestedCategory = normalizeAiText(slide?.category, 20).toLowerCase();
  const category = Object.hasOwn(AI_OBJECT_VARIANTS, requestedCategory) ? requestedCategory : "layout";
  const requestedVariant = normalizeAiText(slide?.variant, 40);
  const variant = AI_OBJECT_VARIANTS[category].has(requestedVariant)
    ? requestedVariant
    : AI_OBJECT_DEFAULT_VARIANTS[category];
  const items = getAiItems(slide);
  const chartData = getAiChartData(slide);
  const tableData = getAiTableData(slide);

  // 숫자가 없는 응답으로 기본 예시 차트를 노출하지 않는다.
  if (category === "chart" && chartData.length < CHART_MIN_ITEMS) {
    return createAiBulletPage(slide, items);
  }

  const page = createContentPage();
  page.template = "object";
  page.objectCategory = category;
  page.variant = variant;
  const slideTitleText = normalizeAiText(slide?.title, 100) || "핵심 내용";
  const svgOverride = resolveAiSvgObjectText(page, category, items, chartData, slideTitleText);
  const requestedCount = category === "chart"
    ? chartData.length
    : tableData.length > 1
      ? tableData.length - 1
      : items.length || 3;
  buildObjectTemplate(page, requestedCount);

  const title = page.objects.find((object) => object.role === "page-title");
  if (title) title.text = slideTitleText;

  // SVG 다이어그램·리포트 차트에는 샘플 대신 AI가 보낸 원본 데이터를 넣는다.
  if (svgOverride) {
    const svgObject = page.objects.find((object) => object.type === svgOverride.type);
    if (svgObject) svgObject.rawText = svgOverride.rawText;
  }

  if (category === "chart") {
    const chart = page.objects.find((object) => object.type === "chart");
    if (chart) {
      chart.data = chartData;
      chart.x = 5;
      chart.y = 19;
      chart.w = 90;
      chart.h = 75;
    }
  }

  const table = page.objects.find((object) => object.type === "table");
  if (table && tableData.length >= 2) table.cells = tableData;

  const textTargets = page.objects.filter((object) => (
    object.type === "text"
    && object.role !== "page-title"
    && object.role !== "vs-label"
    && object.role !== "media-placeholder"
  ));
  textTargets.forEach((target, index) => {
    target.text = items[index] || "";
  });
  return page;
}

function createAiContentPage(slide) {
  const requestedTemplate = normalizeAiText(slide?.template, 20).toLowerCase();
  const template = AI_TEMPLATES.has(requestedTemplate) ? requestedTemplate : "bullet";
  if (template === "mindmap") return createAiMindmapPage(slide);
  if (template === "object") return createAiObjectPage(slide);
  return createAiBulletPage(slide);
}

window.LocalPptApp = {
  startBlank(options = {}) {
    bgmController.stopAll();
    clearAudioAssetStore();
    state.design = options.design || "bauhaus";
    state.customPalette = options.customPalette || null;
    state.fixedOverlays = options.fixedOverlays || defaultFixedOverlays();
    state.bgm = null;
    state.pages = [createCoverPage()];
    resetHtmlScriptPolicy(true);
    state.currentPageIndex = 0;
    state.selectedPageIndices = new Set([0]);
    state.pageSelectionAnchor = 0;
    state.selectedIds.clear();
    state.guides = [];
    state.history = [];
    state.redoStack = [];
    currentProjectFileHandle = null;
    currentServerFilePath = "";
    currentProjectFileName = "local-ppt.txt";
    document.title = "Local PPT 2";
    updateFilePathDisplay();
    hideTextToolbar();
    render();
  },
  loadProjectFile,
  openProjectPickerDialog,
  pickAndLoadProjectFile,
  applyAiPresentation(presentation, options = {}) {
    bgmController.stopAll();
    clearAudioAssetStore();
    const title = String(presentation?.title || "AI PRESENTATION").trim().slice(0, 90) || "AI PRESENTATION";
    const slides = Array.isArray(presentation?.slides) ? presentation.slides.slice(0, 30) : [];
    if (!slides.length) throw new Error("AI 응답에 만들 슬라이드가 없습니다.");
    state.design = options.design || "bauhaus";
    state.customPalette = options.customPalette || null;
    state.fixedOverlays = options.fixedOverlays || defaultFixedOverlays();
    state.bgm = null;
    const cover = createCoverPage();
    cover.objects.find((object) => object.role === "cover-title").text = title;
    cover.objects.find((object) => object.role === "cover-subtitle").text = String(presentation?.subtitle || "AI가 생성한 프레젠테이션 초안").trim().slice(0, 160);
    state.pages = [cover, ...slides.map(createAiContentPage)];
    resetHtmlScriptPolicy(true);
    state.currentPageIndex = 0;
    state.selectedPageIndices = new Set([0]);
    state.pageSelectionAnchor = 0;
    state.selectedIds.clear();
    state.guides = [];
    state.history = [];
    state.redoStack = [];
    currentProjectFileHandle = null;
    currentServerFilePath = "";
    currentProjectFileName = "local-ppt.txt";
    document.title = "Local PPT 2";
    updateFilePathDisplay();
    hideTextToolbar();
    render();
  },
  getOptions() {
    return {
      design: state.design,
      customPalette: getCurrentPalette(),
      fixedOverlays: state.fixedOverlays
    };
  },
  updateOptions(options = {}) {
    snapshot();
    if (options.design) state.design = options.design;
    if (options.customPalette) state.customPalette = options.customPalette;
    if (options.fixedOverlays) state.fixedOverlays = options.fixedOverlays;
    render();
  }
};

if (typeof ResizeObserver !== "undefined") {
  const stageEl = $("#presentationStage");
  if (stageEl) {
    const stageObserver = new ResizeObserver(() => {
      updateStageScale();
      requestAnimationFrame(fitAllText);
    });
    stageObserver.observe(stageEl);
  }
}
updateStageScale();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    updateStageScale();
    requestAnimationFrame(fitAllText);
  });
}
updateFilePathDisplay();
checkLocalFsApiStatus();

// 브라우저 북마크바 표시, 포커스 이동 등으로 인해 윈도우 스크롤이 발생하여 상단 헤더 버튼이 가려지는 현상 원천 방지
function enforceViewportScrollLock() {
  if (window.scrollY !== 0 || window.scrollX !== 0) {
    window.scrollTo(0, 0);
  }
  if (document.documentElement && (document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0)) {
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
  }
  if (document.body && (document.body.scrollTop !== 0 || document.body.scrollLeft !== 0)) {
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
  }
}
window.addEventListener("scroll", enforceViewportScrollLock, { passive: true });
window.addEventListener("resize", enforceViewportScrollLock);
document.addEventListener("focusin", enforceViewportScrollLock);

// ===== SVG Diagram & Report Chart Studio Controls & Shared Modal Bindings =====
let diagramInputTimer = null;
let diagramInputSnapshotted = false;
let diagramModalTargetObject = null;
let diagramModalMode = "diagram"; // "diagram" | "report-chart"

function renderModalPreviewSvg(object, textValue) {
  if (!object) return "";
  if (diagramModalMode === "report-chart" && window.PptReportChartEngine) {
    const cfg = object.chartConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
    return window.PptReportChartEngine.render(object.chartType, textValue, {
      ...cfg,
      computedAccent: getResolvedStageAccentColor(),
      themeContext: getResolvedStageTheme()
    }).svg;
  }
  if (window.PptSvgDiagramEngine) {
    const cfg = object.diagramConfig || { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
    return window.PptSvgDiagramEngine.render(object.diagramType, textValue, {
      ...cfg,
      computedAccent: getResolvedStageAccentColor(),
      themeContext: getResolvedStageTheme()
    }).svg;
  }
  return "";
}

function openDiagramEditorModal(object) {
  const modal = $("#diagramEditorModal");
  const textarea = $("#diagramModalTextarea");
  const titleEl = $("#diagramEditorModalTitle");
  const hintEl = $("#diagramEditorModalHint");
  const previewEl = $("#diagramModalPreview");
  if (!modal || !textarea || !object) return;

  diagramModalMode = "diagram";
  diagramModalTargetObject = object;
  const label = diagrams[object.diagramType]?.name || object.diagramType;
  if (titleEl) titleEl.textContent = `📊 ${label} 데이터 편집`;
  if (hintEl) hintEl.textContent = window.PptSvgDiagramSamples?.getSyntaxHint?.(object.diagramType) || "";
  textarea.value = object.rawText || "";
  modal.hidden = false;
  if (previewEl) previewEl.innerHTML = renderModalPreviewSvg(object, textarea.value);
  textarea.focus();
}

function openReportChartEditorModal(object) {
  const modal = $("#diagramEditorModal");
  const textarea = $("#diagramModalTextarea");
  const titleEl = $("#diagramEditorModalTitle");
  const hintEl = $("#diagramEditorModalHint");
  const previewEl = $("#diagramModalPreview");
  if (!modal || !textarea || !object) return;

  diagramModalMode = "report-chart";
  diagramModalTargetObject = object;
  const label = charts[object.chartType]?.name || object.chartType;
  if (titleEl) titleEl.textContent = `📈 ${label} 데이터 편집`;
  if (hintEl) hintEl.textContent = window.PptReportChartSamples?.getSyntaxHint?.(object.chartType) || "";
  textarea.value = object.rawText || "";
  modal.hidden = false;
  if (previewEl) previewEl.innerHTML = renderModalPreviewSvg(object, textarea.value);
  textarea.focus();
}

function closeDiagramEditorModal() {
  const modal = $("#diagramEditorModal");
  if (modal) modal.hidden = true;
  diagramModalTargetObject = null;
}

$("#diagramDataInput")?.addEventListener("focus", () => {
  diagramInputSnapshotted = false;
});
$("#diagramDataInput")?.addEventListener("input", (event) => {
  const page = currentPage();
  const obj = getActiveSvgDiagram(page);
  if (!obj) return;
  if (!diagramInputSnapshotted) {
    snapshot();
    diagramInputSnapshotted = true;
  }
  obj.rawText = event.target.value;
  clearTimeout(diagramInputTimer);
  diagramInputTimer = setTimeout(() => {
    updateActiveSvgDiagramViewport(obj);
    broadcastState();
  }, 180);
});
$("#diagramDataInput")?.addEventListener("blur", () => {
  diagramInputSnapshotted = false;
});

$("#diagramResetSampleBtn")?.addEventListener("click", () => {
  const page = currentPage();
  const obj = getActiveSvgDiagram(page);
  if (!obj) return;
  snapshot();
  obj.rawText = window.PptSvgDiagramSamples?.getDefaultText?.(obj.diagramType) || "";
  const dataInput = $("#diagramDataInput");
  if (dataInput) dataInput.value = obj.rawText;
  updateActiveSvgDiagramViewport(obj);
  broadcastState();
});

$("#diagramExpandEditorBtn")?.addEventListener("click", () => {
  const obj = getActiveSvgDiagram(currentPage());
  if (obj) openDiagramEditorModal(obj);
});

$("#toggleQuadrantModeBtn")?.addEventListener("click", () => {
  const page = currentPage();
  if (page) toggleQuadrantMode(page);
});

function applyDiagramFontSize(nextVal) {
  const obj = getActiveSvgDiagram(currentPage());
  if (!obj) return;
  const fs = clamp(10, Number(nextVal) || 13, 22);
  if (!obj.diagramConfig) obj.diagramConfig = { fontSize: fs, colorTheme: "theme", customColor: "#2563eb" };
  obj.diagramConfig.fontSize = fs;
  const rangeEl = $("#diagramFontSizeRange");
  const numEl = $("#diagramFontSizeInput");
  if (rangeEl && document.activeElement !== rangeEl) rangeEl.value = String(fs);
  if (numEl && document.activeElement !== numEl) numEl.value = String(fs);
  updateActiveSvgDiagramViewport(obj);
  broadcastState();
}

$("#diagramFontSizeRange")?.addEventListener("change", () => snapshot());
$("#diagramFontSizeRange")?.addEventListener("input", (e) => applyDiagramFontSize(e.target.value));
$("#diagramFontSizeInput")?.addEventListener("input", (e) => applyDiagramFontSize(e.target.value));

document.querySelectorAll(".diagram-theme-swatch:not(.chart-theme-swatch)").forEach((btn) => {
  btn.addEventListener("click", () => {
    const obj = getActiveSvgDiagram(currentPage());
    if (!obj) return;
    snapshot();
    if (!obj.diagramConfig) obj.diagramConfig = { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
    obj.diagramConfig.colorTheme = btn.dataset.diagramTheme || "theme";
    document.querySelectorAll(".diagram-theme-swatch:not(.chart-theme-swatch)").forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
    updateActiveSvgDiagramViewport(obj);
    broadcastState();
  });
});

$("#diagramCustomColorInput")?.addEventListener("input", (e) => {
  const obj = getActiveSvgDiagram(currentPage());
  if (!obj) return;
  if (!obj.diagramConfig) obj.diagramConfig = { fontSize: 13, colorTheme: "custom", customColor: "#2563eb" };
  obj.diagramConfig.colorTheme = "custom";
  obj.diagramConfig.customColor = e.target.value;
  document.querySelectorAll(".diagram-theme-swatch:not(.chart-theme-swatch)").forEach((b) => b.classList.remove("is-active"));
  updateActiveSvgDiagramViewport(obj);
  broadcastState();
});

$("#diagramExportSvgBtn")?.addEventListener("click", () => {
  const obj = getActiveSvgDiagram(currentPage());
  if (!obj) return;
  const res = getSvgDiagramRenderResult(obj);
  const label = diagrams[obj.diagramType]?.name || obj.diagramType;
  window.PptSvgDiagramEngine?.exportSvgFile?.(res.svg, `local-ppt-${label}`);
});

$("#diagramExportPngBtn")?.addEventListener("click", () => {
  const obj = getActiveSvgDiagram(currentPage());
  if (!obj) return;
  const res = getSvgDiagramRenderResult(obj);
  const label = diagrams[obj.diagramType]?.name || obj.diagramType;
  exportSvgPngSafely(window.PptSvgDiagramEngine, res.svg, `local-ppt-${label}`);
});

let modalPreviewTimer = null;
$("#diagramModalTextarea")?.addEventListener("input", () => {
  clearTimeout(modalPreviewTimer);
  modalPreviewTimer = setTimeout(() => {
    const obj = diagramModalTargetObject;
    const previewEl = $("#diagramModalPreview");
    const textarea = $("#diagramModalTextarea");
    if (!obj || !previewEl || !textarea) return;
    previewEl.innerHTML = renderModalPreviewSvg(obj, textarea.value);
  }, 160);
});

$("#diagramModalResetBtn")?.addEventListener("click", () => {
  const obj = diagramModalTargetObject;
  const textarea = $("#diagramModalTextarea");
  const previewEl = $("#diagramModalPreview");
  if (!obj || !textarea) return;
  textarea.value = diagramModalMode === "report-chart"
    ? (window.PptReportChartSamples?.getDefaultText?.(obj.chartType) || "")
    : (window.PptSvgDiagramSamples?.getDefaultText?.(obj.diagramType) || "");
  if (previewEl) previewEl.innerHTML = renderModalPreviewSvg(obj, textarea.value);
});

$("#diagramModalCancelBtn")?.addEventListener("click", closeDiagramEditorModal);
$("#diagramModalApplyBtn")?.addEventListener("click", () => {
  const obj = diagramModalTargetObject;
  const textarea = $("#diagramModalTextarea");
  if (obj && textarea) {
    snapshot();
    obj.rawText = textarea.value;
    if (diagramModalMode === "report-chart") {
      const sideInput = $("#chartDataInput");
      if (sideInput) sideInput.value = obj.rawText;
      updateActiveReportChartViewport(obj);
    } else {
      const sideInput = $("#diagramDataInput");
      if (sideInput) sideInput.value = obj.rawText;
      updateActiveSvgDiagramViewport(obj);
    }
    broadcastState();
  }
  closeDiagramEditorModal();
});
$("#diagramEditorModal")?.addEventListener("click", (e) => {
  if (e.target === $("#diagramEditorModal")) closeDiagramEditorModal();
});

// ===== Report Chart Studio Controls =====
let chartInputTimer = null;
let chartInputSnapshotted = false;

$("#chartQuickTypeSelect")?.addEventListener("change", (e) => {
  const page = currentPage();
  const nextVariant = e.target.value;
  if (!page || !nextVariant) return;
  snapshot();
  if (charts[nextVariant]?.group) activeChartTab = charts[nextVariant].group;
  changeChartVariantPreservingContent(page, nextVariant);
  state.selectedIds.clear();
  renderChartCategoryGrid();
  render();
});

$("#toggleChartModeBtn")?.addEventListener("click", () => {
  const page = currentPage();
  if (page) toggleReportChartMode(page);
});

$("#chartDataInput")?.addEventListener("focus", () => { chartInputSnapshotted = false; });
$("#chartDataInput")?.addEventListener("input", (event) => {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  if (!chartInputSnapshotted) {
    snapshot();
    chartInputSnapshotted = true;
  }
  obj.rawText = event.target.value;
  clearTimeout(chartInputTimer);
  chartInputTimer = setTimeout(() => {
    updateActiveReportChartViewport(obj);
    broadcastState();
  }, 180);
});
$("#chartDataInput")?.addEventListener("blur", () => { chartInputSnapshotted = false; });

$("#chartResetSampleBtn")?.addEventListener("click", () => {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  snapshot();
  obj.rawText = window.PptReportChartSamples?.getDefaultText?.(obj.chartType) || "";
  const input = $("#chartDataInput");
  if (input) input.value = obj.rawText;
  updateActiveReportChartViewport(obj);
  broadcastState();
});

$("#chartExpandEditorBtn")?.addEventListener("click", () => {
  const obj = getActiveReportChart(currentPage());
  if (obj) openReportChartEditorModal(obj);
});

function applyReportChartFontSize(nextVal) {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  const fs = clamp(10, Number(nextVal) || 13, 22);
  if (!obj.chartConfig) obj.chartConfig = { fontSize: fs, colorTheme: "theme", customColor: "#2563eb" };
  obj.chartConfig.fontSize = fs;
  const rEl = $("#chartFontSizeRange");
  const nEl = $("#chartFontSizeInput");
  if (rEl && document.activeElement !== rEl) rEl.value = String(fs);
  if (nEl && document.activeElement !== nEl) nEl.value = String(fs);
  updateActiveReportChartViewport(obj);
  broadcastState();
}

$("#chartFontSizeRange")?.addEventListener("change", () => snapshot());
$("#chartFontSizeRange")?.addEventListener("input", (e) => applyReportChartFontSize(e.target.value));
$("#chartFontSizeInput")?.addEventListener("input", (e) => applyReportChartFontSize(e.target.value));

document.querySelectorAll(".chart-theme-swatch").forEach((btn) => {
  btn.addEventListener("click", () => {
    const obj = getActiveReportChart(currentPage());
    if (!obj) return;
    snapshot();
    if (!obj.chartConfig) obj.chartConfig = { fontSize: 13, colorTheme: "theme", customColor: "#2563eb" };
    obj.chartConfig.colorTheme = btn.dataset.chartTheme || "theme";
    document.querySelectorAll(".chart-theme-swatch").forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
    updateActiveReportChartViewport(obj);
    broadcastState();
  });
});

$("#chartCustomColorInput")?.addEventListener("input", (e) => {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  if (!obj.chartConfig) obj.chartConfig = { fontSize: 13, colorTheme: "custom", customColor: "#2563eb" };
  obj.chartConfig.colorTheme = "custom";
  obj.chartConfig.customColor = e.target.value;
  document.querySelectorAll(".chart-theme-swatch").forEach((b) => b.classList.remove("is-active"));
  updateActiveReportChartViewport(obj);
  broadcastState();
});

$("#chartExportSvgBtn")?.addEventListener("click", () => {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  const res = getReportChartRenderResult(obj);
  const label = charts[obj.chartType]?.name || obj.chartType;
  window.PptReportChartEngine?.exportSvgFile?.(res.svg, `local-ppt-${label}`);
});

$("#chartExportPngBtn")?.addEventListener("click", () => {
  const obj = getActiveReportChart(currentPage());
  if (!obj) return;
  const res = getReportChartRenderResult(obj);
  const label = charts[obj.chartType]?.name || obj.chartType;
  exportSvgPngSafely(window.PptReportChartEngine, res.svg, `local-ppt-${label}`);
});

