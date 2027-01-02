(() => {
  const $ = (selector) => document.querySelector(selector);
  const intake = $("#aiIntake"), form = $("#aiGenerationForm"), sourceInput = $("#intakeSourceInput"), selectionHint = $("#intakeSelectionHint");
  const proseLabel = $("#intakeProseTextLabel"), proseInput = $("#intakeProseText");
  const outlineLabel = $("#intakeOutlineTextLabel"), outlineInput = $("#intakeOutlineText");
  const fileLabel = $("#intakeFileLabel"), fileInput = $("#intakeFile");
  const fileName = $("#intakeFileName"), fileInfo = $("#intakeFileInfo"), status = $("#aiIntakeStatus");
  const aiGenerateButton = $("#generatePresentationButton");
  const startStyleButton = $("#startPresentationWithStyleButton");
  const styleModal = $("#styleConfigModal");
  let sourceType = null;
  let progressTimer = null;
  const generateButtonLabel = "✨ AI로 슬라이드 만들기";
  const startButtonLabel = "✨ 선택한 디자인 & 스타일로 프레젠테이션 시작하기";
  const sourceLabels = { prose: "줄글 붙여넣기", outline: "개요 붙여넣기", pdf: "PDF 파일 업로드", spreadsheet: "엑셀 파일 업로드" };

  function getIntakePalette() {
    return [
      $("#intakeColorHex1")?.value || "#e11d48",
      $("#intakeColorHex2")?.value || "#2563eb",
      $("#intakeColorHex3")?.value || "#f59e0b"
    ];
  }

  function setIntakePalette(colors) {
    if (!Array.isArray(colors) || colors.length < 3) return;
    [1, 2, 3].forEach((index) => {
      const hex = colors[index - 1];
      const picker = $(`#intakeColorPicker${index}`);
      const hexInput = $(`#intakeColorHex${index}`);
      const swatch = $(`#intakeColorSwatch${index}`);
      if (picker) picker.value = hex;
      if (hexInput) hexInput.value = hex;
      if (swatch) swatch.style.background = hex;
    });
  }

  function renderDesignThumbnailHTML(design, c1, c2, c3) {
    const meta = window.PptDesigns?.[design] || {};
    const name = meta.name || design;
    const korName = meta.koreanName ? ` (${meta.koreanName})` : "";
    const group = meta.group || "디자인";
    const desc = meta.description || "";
    const deckUrl = meta.deckUrl || "";
    const rules = Array.isArray(meta.rules) && meta.rules.length ? meta.rules : [desc];
    const fontInfo = meta.fonts || (meta.kt && meta.kb ? `${meta.kt} / ${meta.kb}` : "시스템 글꼴");
    const metaTag = meta.meta || `${group} · ${meta.koreanName || name}`;
    const slideBg = meta.slideBg || "#ffffff";

    let previewHtml = "";
    if (deckUrl) {
      previewHtml = `
        <div class="theme-live-preview-box" style="background:${slideBg};">
          <iframe class="theme-live-preview-iframe" src="${deckUrl}" loading="lazy" scrolling="no" tabindex="-1" title="${name} 실물 슬라이드 미리보기"></iframe>
          <div class="preview-badge-overlay">
            <span class="preview-badge">16:9 커버 실물 미리보기</span>
            <a href="${deckUrl}" target="_blank" rel="noopener" class="preview-open-link" title="새 창에서 6장 전체 덱 열기">전체 덱 보기 ↗</a>
          </div>
        </div>
      `;
    } else {
      previewHtml = `
        <div class="theme-live-preview-box core-cover-preview design-frame-${design}" data-design="${design}" style="background:${slideBg};">
          <div class="core-cover-header">
            <span class="core-cover-page-badge" style="color:${c1}; font-weight:900;">PAGE 01 · COVER</span>
            <span class="core-cover-brand" style="color:${c2};">LOCAL PPT 2</span>
          </div>
          <div class="core-cover-center">
            <h1 class="core-cover-title" style="font-family:var(--theme-title-font, inherit); color:${c1};">${name.toUpperCase()}</h1>
            <p class="core-cover-subtitle" style="color:${c2};">${desc}</p>
          </div>
          <div class="core-cover-footer">
            <div class="core-cover-tags">
              <span class="core-tag" style="border:1.5px solid ${c1}; color:${c1};">${meta.koreanName || "테마"}</span>
              <span class="core-tag" style="border:1.5px solid ${c2}; color:${c2};">${fontInfo}</span>
            </div>
            <div class="core-cover-dots">
              <span class="thumb-color-dot" style="background:${c1};" title="1순위: ${c1}"></span>
              <span class="thumb-color-dot" style="background:${c2};" title="2순위: ${c2}"></span>
              <span class="thumb-color-dot" style="background:${c3};" title="3순위: ${c3}"></span>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="thumb-meta-wrap">
        <div class="thumb-header">
          <div class="thumb-title-area">
            <span class="thumb-title" style="color:${c1}; font-weight:950; font-size:15px;">${name}</span>
            <span class="thumb-kor-label" style="color:#64748b; font-size:12.5px; font-weight:700;">${korName}</span>
          </div>
          <span class="thumb-group-badge" style="border:1px solid ${c1}; color:${c1}; background:${c1}12; font-weight:800; font-size:11px; padding:2px 7px; border-radius:4px;">${group}</span>
        </div>
        <p class="thumb-desc" style="margin:2px 0 6px 0; font-size:12px; color:#475569; line-height:1.4;">${desc}</p>
      </div>

      ${previewHtml}

      <div class="thumb-specs-card">
        <div class="thumb-font-badge-row">
          <span class="thumb-font-icon">🖋️</span>
          <span class="thumb-font-label">글꼴 짝: <strong>${fontInfo}</strong></span>
        </div>
        <div class="thumb-rules-content">
          <strong class="thumb-rules-title">🎨 디자인 규칙 (design.md)</strong>
          <ul class="thumb-rules-list">
            ${rules.map(r => `<li>${r}</li>`).join("")}
          </ul>
        </div>
        <div class="thumb-footnote-row">
          <span class="thumb-meta-chip">📌 ${metaTag}</span>
          <div class="thumb-mini-swatches" title="기본 3색: ${c1}, ${c2}, ${c3}">
            <span class="mini-swatch" style="background:${c1};"></span>
            <span class="mini-swatch" style="background:${c2};"></span>
            <span class="mini-swatch" style="background:${c3};"></span>
          </div>
        </div>
      </div>
    `;
  }

  function renderDesignThumbnail(design) {
    const palette = getIntakePalette();
    const html = renderDesignThumbnailHTML(design, palette[0], palette[1], palette[2]);
    ["#intakeDesignThumbnail", "#modalDesignThumbnail"].forEach((selector) => {
      const box = $(selector);
      if (box) {
        box.className = `design-thumbnail-preview design-thumb-${design}`;
        box.innerHTML = html;
      }
    });
  }

  const overlayImages = {
    intake: { tl: "", tc: "", tr: "", bl: "", bc: "", br: "" },
    modal: { tl: "", tc: "", tr: "", bl: "", bc: "", br: "" }
  };

  function getIntakeFixedOverlays() {
    const overlays = {
      applyToTitle: Boolean($("#intakeOverlayApplyToTitle")?.checked)
    };
    ["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
      const img = overlayImages.intake[pos] || "";
      overlays[pos] = {
        text: $(`#intakeOverlayText_${pos}`)?.value || "",
        image: img,
        size: $(`#intakeOverlaySize_${pos}`)?.value || "13px",
        weight: $(`#intakeOverlayWeight_${pos}`)?.value || "700"
      };
    });
    return overlays;
  }

  function setIntakeFixedOverlays(overlays) {
    if (!overlays) return;
    const titleToggle = $("#intakeOverlayApplyToTitle");
    const modalTitleToggle = $("#modalOverlayApplyToTitle");
    if (titleToggle) titleToggle.checked = !!overlays.applyToTitle;
    if (modalTitleToggle) modalTitleToggle.checked = !!overlays.applyToTitle;

    function setOverlayPreviewImage(prefix, pos, dataUrl) {
      const slot = $(`#${prefix}OverlayImgSlot_${pos}`);
      if (!slot) return;
      slot.innerHTML = "";
      if (dataUrl) {
        const img = document.createElement("img");
        img.id = `${prefix}OverlayImg_${pos}`;
        img.alt = "고정 오버레이 이미지 미리보기";
        img.src = dataUrl;
        slot.appendChild(img);
      }
    }

    ["intake", "modal"].forEach((prefix) => {
      ["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
        const cfg = overlays[pos] || { text: "", image: "", size: "13px", weight: "700" };
        const textInput = $(`#${prefix}OverlayText_${pos}`);
        const sizeSelect = $(`#${prefix}OverlaySize_${pos}`);
        const weightSelect = $(`#${prefix}OverlayWeight_${pos}`);
        const prevBox = $(`#${prefix}OverlayImgPrev_${pos}`);

        if (textInput) textInput.value = cfg.text || "";
        if (sizeSelect) sizeSelect.value = cfg.size || "13px";
        if (weightSelect) weightSelect.value = cfg.weight || "700";

        if (cfg.image) {
          overlayImages[prefix][pos] = cfg.image;
          setOverlayPreviewImage(prefix, pos, cfg.image);
          if (prevBox) { prevBox.hidden = false; prevBox.style.display = "flex"; }
          if (textInput) { textInput.hidden = true; textInput.style.display = "none"; }
        } else {
          overlayImages[prefix][pos] = "";
          setOverlayPreviewImage(prefix, pos, "");
          if (prevBox) { prevBox.hidden = true; prevBox.style.display = "none"; }
          if (textInput) { textInput.hidden = false; textInput.style.display = "block"; }
        }
      });
    });
  }

  document.addEventListener("change", (e) => {
    if (e.target && e.target.classList.contains("overlay-preset-select")) {
      const prefix = e.target.dataset.prefix;
      const pos = e.target.dataset.pos;
      const val = e.target.value;
      const textInput = $(`#${prefix}OverlayText_${pos}`);
      const fileInput = $(`#${prefix}OverlayFile_${pos}`);
      const prevBox = $(`#${prefix}OverlayImgPrev_${pos}`);

      if (val === "add_image") {
        if (fileInput) fileInput.click();
      } else if (val === "") {
        if (textInput) { textInput.value = ""; textInput.hidden = false; textInput.style.display = "block"; }
        if (prevBox) { prevBox.hidden = true; prevBox.style.display = "none"; }
        overlayImages[prefix][pos] = "";
        const slot = $(`#${prefix}OverlayImgSlot_${pos}`);
        if (slot) slot.innerHTML = "";
      } else {
        if (textInput) { textInput.value = val; textInput.hidden = false; textInput.style.display = "block"; }
        if (prevBox) { prevBox.hidden = true; prevBox.style.display = "none"; }
        overlayImages[prefix][pos] = "";
        const slot = $(`#${prefix}OverlayImgSlot_${pos}`);
        if (slot) slot.innerHTML = "";
      }
    } else if (e.target && e.target.classList.contains("overlay-file-input")) {
      const file = e.target.files?.[0];
      const match = e.target.id.match(/(intake|modal)OverlayFile_(tl|tc|tr|bl|bc|br)/);
      if (file && match) {
        const prefix = match[1];
        const pos = match[2];
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target.result;
          overlayImages[prefix][pos] = dataUrl;
          const prevBox = $(`#${prefix}OverlayImgPrev_${pos}`);
          const textInput = $(`#${prefix}OverlayText_${pos}`);
          const slot = $(`#${prefix}OverlayImgSlot_${pos}`);
          if (slot) {
            slot.innerHTML = "";
            if (dataUrl) {
              const img = document.createElement("img");
              img.id = `${prefix}OverlayImg_${pos}`;
              img.alt = "고정 오버레이 이미지 미리보기";
              img.src = dataUrl;
              slot.appendChild(img);
            }
          }
          if (prevBox) { prevBox.hidden = false; prevBox.style.display = "flex"; }
          if (textInput) { textInput.value = ""; textInput.hidden = true; textInput.style.display = "none"; }
        };
        reader.readAsDataURL(file);
      }
    }
  });

  document.addEventListener("click", (e) => {
    const removeBtn = e.target.closest(".remove-overlay-img-btn");
    if (removeBtn) {
      const prefix = removeBtn.dataset.prefix;
      const pos = removeBtn.dataset.pos;
      overlayImages[prefix][pos] = "";
      const slot = $(`#${prefix}OverlayImgSlot_${pos}`);
      if (slot) slot.innerHTML = "";
      const prevBox = $(`#${prefix}OverlayImgPrev_${pos}`);
      const textInput = $(`#${prefix}OverlayText_${pos}`);
      const select = $(`select.overlay-preset-select[data-prefix="${prefix}"][data-pos="${pos}"]`);
      if (prevBox) { prevBox.hidden = true; prevBox.style.display = "none"; }
      if (textInput) { textInput.value = ""; textInput.hidden = false; textInput.style.display = "block"; }
      if (select) select.value = "";
    }
  });

  function populateDesignSelectOptions(selectEl) {
    if (!selectEl || !window.PptDesigns) return;
    const groups = {};
    for (const [key, meta] of Object.entries(window.PptDesigns)) {
      const grp = meta.group || "기타";
      if (!groups[grp]) groups[grp] = [];
      groups[grp].push({ key, name: meta.name || key, kor: meta.koreanName || "" });
    }
    selectEl.innerHTML = Object.entries(groups).map(([grpName, items]) => {
      return `<optgroup label="${grpName}">` +
        items.map(it => `<option value="${it.key}">${it.name} (${it.kor})</option>`).join("") +
        `</optgroup>`;
    }).join("");
  }

  function renderThemeThumbnailGrid(containerId, activeDesign, onSelectCallback) {
    const container = $(`#${containerId}`);
    if (!container || !window.PptDesigns) return;

    const tabsContainerId = containerId === "intakeThemeThumbGrid" ? "intakeThemeFilterTabs" : "modalThemeFilterTabs";
    const tabsContainer = $(`#${tabsContainerId}`);

    const entries = Object.entries(window.PptDesigns);
    container.innerHTML = entries.map(([key, meta]) => {
      const isSelected = key === activeDesign;
      const name = meta.name || key;
      const korName = meta.koreanName || "";
      const grp = meta.group || "";
      const c1 = meta.defaultColors?.[0] || "#e11d48";
      const c2 = meta.defaultColors?.[1] || "#2563eb";
      const c3 = meta.defaultColors?.[2] || "#f59e0b";
      const hexSummary = `${c1.toUpperCase()} · ${c2.toUpperCase()} · ${c3.toUpperCase()}`;

      return `
        <div class="theme-thumb-card ${isSelected ? "is-selected" : ""}" 
             data-theme-key="${key}" 
             data-theme-group="${grp}"
             role="radio" 
             aria-checked="${isSelected ? "true" : "false"}"
             tabindex="0"
             title="${name} (${korName}) [${grp}] — 테마색: ${hexSummary}">
          <div class="theme-thumb-mini-frame mini-frame-${key}" data-mini-design="${key}">
            <div class="mini-frame-header" style="background:${c1};"></div>
            <div class="mini-frame-card">
              <span class="mini-frame-bar" style="background:${c1};"></span>
              <span class="mini-frame-bar sub" style="background:${c2};"></span>
            </div>
            <div class="theme-thumb-active-check">✓</div>
          </div>
          <div class="theme-thumb-details">
            <div class="theme-thumb-title-line">
              <strong class="theme-thumb-title">${name}</strong>
              <span class="theme-thumb-kor">${korName}</span>
            </div>
            <div class="theme-thumb-color-chips" title="기본 테마색 (1순위, 2순위, 3순위): ${hexSummary}">
              <span class="theme-color-chip" style="background:${c1};" title="1순위: ${c1}"></span>
              <span class="theme-color-chip" style="background:${c2};" title="2순위: ${c2}"></span>
              <span class="theme-color-chip" style="background:${c3};" title="3순위: ${c3}"></span>
              <span class="theme-color-hex-tag">${c1.toUpperCase()}</span>
            </div>
          </div>
        </div>
      `;
    }).join("");

    if (tabsContainer) {
      const groupCounts = { "all": entries.length };
      entries.forEach(([_, meta]) => {
        const g = meta.group || "기타";
        groupCounts[g] = (groupCounts[g] || 0) + 1;
      });

      const tabDefs = [
        { key: "all", label: `전체 (${groupCounts["all"]})` },
        ...Object.keys(groupCounts).filter(k => k !== "all").map(g => ({
          key: g,
          label: `${g} (${groupCounts[g]})`
        }))
      ];

      tabsContainer.innerHTML = tabDefs.map((t, idx) => `
        <button type="button" class="theme-filter-tab ${idx === 0 ? "is-active" : ""}" data-group="${t.key}">
          ${t.label}
        </button>
      `).join("");

      tabsContainer.querySelectorAll(".theme-filter-tab").forEach((tabBtn) => {
        tabBtn.addEventListener("click", () => {
          tabsContainer.querySelectorAll(".theme-filter-tab").forEach(b => b.classList.remove("is-active"));
          tabBtn.classList.add("is-active");
          const targetGroup = tabBtn.dataset.group;
          container.querySelectorAll(".theme-thumb-card").forEach(card => {
            const cardGroup = card.dataset.themeGroup;
            if (targetGroup === "all" || cardGroup === targetGroup) {
              card.style.display = "";
            } else {
              card.style.display = "none";
            }
          });
        });
      });
    }

    container.querySelectorAll(".theme-thumb-card").forEach((card) => {
      const handleSelect = () => {
        const themeKey = card.dataset.themeKey;
        if (themeKey && typeof onSelectCallback === "function") {
          onSelectCallback(themeKey);
        }
      };
      card.addEventListener("click", handleSelect);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSelect();
        }
      });
    });
  }

  function updateThemeThumbGridActive(containerId, activeDesign) {
    const container = $(`#${containerId}`);
    if (!container) return;
    container.querySelectorAll(".theme-thumb-card").forEach((card) => {
      const isSelected = card.dataset.themeKey === activeDesign;
      card.classList.toggle("is-selected", isSelected);
      card.setAttribute("aria-checked", isSelected ? "true" : "false");
      if (isSelected) {
        card.style.display = "";
        card.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  }

  function syncIntakePaletteFromDesign(design) {
    const designMeta = window.PptDesigns?.[design];
    const defaultColors = designMeta?.defaultColors || ["#e11d48", "#2563eb", "#f59e0b"];
    setIntakePalette(defaultColors);
    const hint = $("#intakeDesignHint");
    if (hint) hint.textContent = designMeta?.description || "";
    if ($("#intakeDesignSelect")) $("#intakeDesignSelect").value = design;
    updateThemeThumbGridActive("intakeThemeThumbGrid", design);
    renderDesignThumbnail(design);
  }

  function getIntakeStartOptions() {
    return {
      design: $("#intakeDesignSelect")?.value || "bauhaus",
      customPalette: getIntakePalette(),
      fixedOverlays: getIntakeFixedOverlays()
    };
  }

  function scrollToStylePanel() {
    const stylePanel = $("#intakeStyleSettings");
    if (stylePanel) {
      stylePanel.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function scrollToSourceSection() {
    const sourceInput = document.querySelector("#intakeSourceInput");
    if (sourceInput && !sourceInput.hidden) {
      sourceInput.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  $("#intakeDesignSelect")?.addEventListener("change", (event) => {
    syncIntakePaletteFromDesign(event.target.value);
  });

  $("#intakeResetPaletteButton")?.addEventListener("click", () => {
    const design = $("#intakeDesignSelect")?.value || "bauhaus";
    syncIntakePaletteFromDesign(design);
  });

  [1, 2, 3].forEach((index) => {
    const picker = $(`#intakeColorPicker${index}`);
    const hexInput = $(`#intakeColorHex${index}`);
    const swatch = $(`#intakeColorSwatch${index}`);

    picker?.addEventListener("input", (event) => {
      if (hexInput) hexInput.value = event.target.value;
      if (swatch) swatch.style.background = event.target.value;
      renderDesignThumbnail($("#intakeDesignSelect")?.value || "bauhaus");
    });

    hexInput?.addEventListener("input", (event) => {
      let hex = event.target.value.trim();
      if (!hex.startsWith("#")) hex = "#" + hex;
      if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        if (picker) picker.value = hex;
        if (swatch) swatch.style.background = hex;
        renderDesignThumbnail($("#intakeDesignSelect")?.value || "bauhaus");
      }
    });

    hexInput?.addEventListener("change", (event) => {
      let hex = event.target.value.trim();
      if (!hex.startsWith("#")) hex = "#" + hex;
      if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        const fallback = picker?.value || "#151515";
        hexInput.value = fallback;
      }
      renderDesignThumbnail($("#intakeDesignSelect")?.value || "bauhaus");
    });
  });

  populateDesignSelectOptions($("#intakeDesignSelect"));
  populateDesignSelectOptions($("#modalDesignSelect"));

  renderThemeThumbnailGrid("intakeThemeThumbGrid", $("#intakeDesignSelect")?.value || "bauhaus", (selectedKey) => {
    if ($("#intakeDesignSelect")) $("#intakeDesignSelect").value = selectedKey;
    syncIntakePaletteFromDesign(selectedKey);
  });

  renderThemeThumbnailGrid("modalThemeThumbGrid", $("#modalDesignSelect")?.value || "bauhaus", (selectedKey) => {
    if ($("#modalDesignSelect")) $("#modalDesignSelect").value = selectedKey;
    syncModalPaletteFromDesign(selectedKey);
  });

  syncIntakePaletteFromDesign($("#intakeDesignSelect")?.value || "bauhaus");

  /* --- Standalone Style Editing Modal Handlers --- */
  function getModalPalette() {
    return [
      $("#modalColorHex1")?.value || "#e11d48",
      $("#modalColorHex2")?.value || "#2563eb",
      $("#modalColorHex3")?.value || "#f59e0b"
    ];
  }

  function setModalPalette(colors) {
    if (!Array.isArray(colors) || colors.length < 3) return;
    [1, 2, 3].forEach((index) => {
      const hex = colors[index - 1];
      const picker = $(`#modalColorPicker${index}`);
      const hexInput = $(`#modalColorHex${index}`);
      const swatch = $(`#modalColorSwatch${index}`);
      if (picker) picker.value = hex;
      if (hexInput) hexInput.value = hex;
      if (swatch) swatch.style.background = hex;
    });
  }

  function renderModalDesignThumbnail(design) {
    const thumbBox = $("#modalDesignThumbnail");
    if (!thumbBox) return;
    const palette = getModalPalette();
    thumbBox.className = `design-thumbnail-preview design-thumb-${design}`;
    thumbBox.innerHTML = renderDesignThumbnailHTML(design, palette[0], palette[1], palette[2]);
  }

  function syncModalPaletteFromDesign(design) {
    const designMeta = window.PptDesigns?.[design];
    const defaultColors = designMeta?.defaultColors || ["#e11d48", "#2563eb", "#f59e0b"];
    setModalPalette(defaultColors);
    const hint = $("#modalDesignHint");
    if (hint) hint.textContent = designMeta?.description || "";
    if ($("#modalDesignSelect")) $("#modalDesignSelect").value = design;
    updateThemeThumbGridActive("modalThemeThumbGrid", design);
    renderModalDesignThumbnail(design);
  }

  function getModalFixedOverlays() {
    const overlays = {
      applyToTitle: Boolean($("#modalOverlayApplyToTitle")?.checked)
    };
    ["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
      const img = overlayImages.modal[pos] || "";
      overlays[pos] = {
        text: $(`#modalOverlayText_${pos}`)?.value || "",
        image: img,
        size: $(`#modalOverlaySize_${pos}`)?.value || "13px",
        weight: $(`#modalOverlayWeight_${pos}`)?.value || "700"
      };
    });
    return overlays;
  }

  function setModalFixedOverlays(overlays) {
    if (!overlays) return;
    const modalTitleToggle = $("#modalOverlayApplyToTitle");
    if (modalTitleToggle) modalTitleToggle.checked = !!overlays.applyToTitle;

    ["tl", "tc", "tr", "bl", "bc", "br"].forEach((pos) => {
      const cfg = overlays[pos] || { text: "", image: "", size: "13px", weight: "700" };
      const textInput = $(`#modalOverlayText_${pos}`);
      const sizeSelect = $(`#modalOverlaySize_${pos}`);
      const weightSelect = $(`#modalOverlayWeight_${pos}`);
      const prevBox = $(`#modalOverlayImgPrev_${pos}`);
      const slot = $(`#modalOverlayImgSlot_${pos}`);

      if (textInput) textInput.value = cfg.text || "";
      if (sizeSelect) sizeSelect.value = cfg.size || "13px";
      if (weightSelect) weightSelect.value = cfg.weight || "700";

      if (slot) slot.innerHTML = "";
      if (cfg.image) {
        overlayImages.modal[pos] = cfg.image;
        if (slot) {
          const img = document.createElement("img");
          img.id = `modalOverlayImg_${pos}`;
          img.alt = "고정 오버레이 이미지 미리보기";
          img.src = cfg.image;
          slot.appendChild(img);
        }
        if (prevBox) { prevBox.hidden = false; prevBox.style.display = "flex"; }
        if (textInput) { textInput.hidden = true; textInput.style.display = "none"; }
      } else {
        overlayImages.modal[pos] = "";
        if (prevBox) { prevBox.hidden = true; prevBox.style.display = "none"; }
        if (textInput) { textInput.hidden = false; textInput.style.display = "block"; }
      }
    });
  }

  function openStyleModal() {
    if (!styleModal) return;
    const opts = window.LocalPptApp?.getOptions ? window.LocalPptApp.getOptions() : {};
    const design = opts.design || "bauhaus";
    if ($("#modalDesignSelect")) $("#modalDesignSelect").value = design;
    updateThemeThumbGridActive("modalThemeThumbGrid", design);
    if (opts.customPalette) setModalPalette(opts.customPalette);
    else syncModalPaletteFromDesign(design);
    if (opts.fixedOverlays) setModalFixedOverlays(opts.fixedOverlays);

    const designMeta = window.PptDesigns?.[design];
    const hint = $("#modalDesignHint");
    if (hint) hint.textContent = designMeta?.description || "";
    renderModalDesignThumbnail(design);
    styleModal.hidden = false;
  }

  function closeStyleModal() {
    if (styleModal) styleModal.hidden = true;
  }

  function applyStyleModal() {
    const design = $("#modalDesignSelect")?.value || "bauhaus";
    const customPalette = getModalPalette();
    const fixedOverlays = getModalFixedOverlays();

    if (window.LocalPptApp?.updateOptions) {
      window.LocalPptApp.updateOptions({ design, customPalette, fixedOverlays });
    }
    if ($("#intakeDesignSelect")) $("#intakeDesignSelect").value = design;
    updateThemeThumbGridActive("intakeThemeThumbGrid", design);
    setIntakePalette(customPalette);
    setIntakeFixedOverlays(fixedOverlays);
    renderDesignThumbnail(design);

    closeStyleModal();
  }

  $("#modalDesignSelect")?.addEventListener("change", (event) => {
    syncModalPaletteFromDesign(event.target.value);
  });

  $("#modalResetPaletteButton")?.addEventListener("click", () => {
    const design = $("#modalDesignSelect")?.value || "bauhaus";
    syncModalPaletteFromDesign(design);
  });

  [1, 2, 3].forEach((index) => {
    const picker = $(`#modalColorPicker${index}`);
    const hexInput = $(`#modalColorHex${index}`);
    const swatch = $(`#modalColorSwatch${index}`);

    picker?.addEventListener("input", (event) => {
      if (hexInput) hexInput.value = event.target.value;
      if (swatch) swatch.style.background = event.target.value;
      renderModalDesignThumbnail($("#modalDesignSelect")?.value || "bauhaus");
    });

    hexInput?.addEventListener("input", (event) => {
      let hex = event.target.value.trim();
      if (!hex.startsWith("#")) hex = "#" + hex;
      if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        if (picker) picker.value = hex;
        if (swatch) swatch.style.background = hex;
        renderModalDesignThumbnail($("#modalDesignSelect")?.value || "bauhaus");
      }
    });

    hexInput?.addEventListener("change", (event) => {
      let hex = event.target.value.trim();
      if (!hex.startsWith("#")) hex = "#" + hex;
      if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        const fallback = picker?.value || "#151515";
        hexInput.value = fallback;
      }
      renderModalDesignThumbnail($("#modalDesignSelect")?.value || "bauhaus");
    });
  });

  $("#openStyleModalFromPanel")?.addEventListener("click", openStyleModal);
  $("#closeStyleModalButton")?.addEventListener("click", closeStyleModal);
  $("#cancelStyleModalButton")?.addEventListener("click", closeStyleModal);
  $("#applyStyleModalButton")?.addEventListener("click", applyStyleModal);

  /* --- AI Generation & Source Handlers --- */
  function setStatus(message = "", isError = false) { status.textContent = message; status.classList.toggle("is-error", isError); }
  function setProgress(value, label) {
    const progress = Math.max(0, Math.min(100, Math.round(value)));
    if (aiGenerateButton) {
      aiGenerateButton.classList.add("is-progress");
      aiGenerateButton.style.setProperty("--generation-progress", `${progress}%`);
      aiGenerateButton.textContent = `${label} · ${progress}%`;
      aiGenerateButton.setAttribute("aria-valuenow", String(progress));
    }
  }
  function stopProgressTimer() {
    if (progressTimer) window.clearInterval(progressTimer);
    progressTimer = null;
  }
  function resetProgress() {
    stopProgressTimer();
    if (aiGenerateButton) {
      aiGenerateButton.classList.remove("is-progress");
      aiGenerateButton.style.removeProperty("--generation-progress");
      aiGenerateButton.textContent = generateButtonLabel;
      aiGenerateButton.removeAttribute("aria-valuenow");
    }
  }
  function startAiProgress() {
    stopProgressTimer();
    let progress = 35;
    setProgress(progress, "AI가 슬라이드 구성 중");
    progressTimer = window.setInterval(() => {
      progress = Math.min(90, progress + Math.max(1, Math.round((91 - progress) / 9)));
      setProgress(progress, "AI가 슬라이드 구성 중");
    }, 800);
  }
  function selectSource(type, shouldScroll = false) {
    sourceType = type;
    sourceInput.hidden = false;
    selectionHint.textContent = `${sourceLabels[type]}를 선택했습니다. 내용을 입력한 뒤 'AI로 슬라이드 만들기' 또는 하단 '프레젠테이션 시작하기'를 누르세요.`;
    document.querySelectorAll("[data-intake-action]").forEach((button) => button.classList.toggle("is-selected", button.dataset.intakeAction === type));

    const isFile = type === "pdf" || type === "spreadsheet";
    proseLabel.hidden = type !== "prose";
    outlineLabel.hidden = type !== "outline";
    fileLabel.hidden = !isFile;
    fileInfo.hidden = !isFile;
    fileInput.value = "";
    fileInfo.textContent = "";

    if (type === "spreadsheet") {
      fileInput.accept = ".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
      fileName.textContent = "엑셀 파일 선택";
    } else if (type === "pdf") {
      fileInput.accept = ".pdf,application/pdf";
      fileName.textContent = "PDF 파일 선택";
    }
    setStatus();
    if (shouldScroll) {
      scrollToSourceSection();
    }
  }
  function selectedProvider() { const openai = $("#openaiApiKey").value.trim(), anthropic = $("#anthropicApiKey").value.trim(); return openai && anthropic ? $("input[name=aiProvider]:checked")?.value || "openai" : openai ? "openai" : anthropic ? "anthropic" : null; }
  function updateProviderChoice() {
    const both = Boolean($("#openaiApiKey").value.trim() && $("#anthropicApiKey").value.trim()), choice = $("#providerChoice"); choice.hidden = !both;
    if (both) choice.innerHTML = '<span>사용할 AI</span><label><input type="radio" name="aiProvider" value="openai" checked> ChatGPT</label><label><input type="radio" name="aiProvider" value="anthropic"> Claude</label>';
  }
  async function extractPdf(file) {
    const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, pages = [];
    const pageCount = Math.min(pdf.numPages, 30);
    for (let i = 1; i <= pageCount; i += 1) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.map((item) => item.str).join(" "));
      setProgress(10 + i / pageCount * 20, `PDF ${i}/${pageCount} 분석 중`);
    }
    return pages.join("\n\n").trim();
  }
  async function extractSpreadsheet(file) {
    if (!window.XLSX) throw new Error("엑셀 파일 분석 도구를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.");
    const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const content = workbook.SheetNames.slice(0, 5).map((name) => `[시트: ${name}]\n${window.XLSX.utils.sheet_to_csv(workbook.Sheets[name], { blankrows: false }).split("\n").slice(0, 200).join("\n")}`).join("\n\n").trim();
    setProgress(30, "엑셀 데이터 분석 완료");
    return content;
  }
  async function sourceContent() {
    if (sourceType === "prose") {
      setProgress(25, "입력 내용 정리 중");
      return proseInput.value.trim();
    }
    if (sourceType === "outline") {
      setProgress(25, "입력 내용 정리 중");
      return outlineInput.value.trim();
    }
    const file = fileInput.files[0]; if (!file) return ""; setStatus(`${file.name} 분석 중…`); setProgress(8, "파일 분석 준비 중");
    const content = sourceType === "pdf" ? await extractPdf(file) : await extractSpreadsheet(file);
    fileInfo.textContent = `${file.name} · 추출된 텍스트 ${content.length.toLocaleString()}자`; return content;
  }
  let pendingAiPresentation = null;

  const reviewModal = $("#aiReviewModal");
  const reviewSlideList = $("#aiReviewSlideList");

  function openAiReviewModal(presentation) {
    if (!reviewModal || !presentation || !Array.isArray(presentation.slides)) return;
    pendingAiPresentation = presentation;
    renderAiReviewSlides();
    reviewModal.hidden = false;
  }

  function closeAiReviewModal() {
    if (reviewModal) reviewModal.hidden = true;
  }

  function getSelectedTemplateVariantKey(slide) {
    if (slide.template === "bullet") return "bullet";
    if (slide.template === "mindmap") return "mindmap";
    return slide.variant || "cards_2col";
  }

  function setSlideTemplateVariant(slide, variantKey) {
    if (variantKey === "bullet") {
      slide.template = "bullet";
      slide.category = null;
      slide.variant = null;
    } else if (variantKey === "mindmap") {
      slide.template = "mindmap";
      slide.category = null;
      slide.variant = null;
    } else if (["cards_1col", "cards_2col", "cards_3col", "cards_4col", "sideAccent_1col", "sideAccent_2col", "sideAccent_3col", "sideAccent_4col", "summaryLeft", "summaryRight", "summaryTop", "summaryBottom", "table", "tableStats"].includes(variantKey)) {
      slide.template = "object";
      slide.category = "layout";
      slide.variant = variantKey;
    } else if (["process", "timeline", "pyramid", "cycle", "chain", "ribbonArrow", "funnel", "venn", "target", "connectedCircles", "quadrant", "vs", "flowchart", "mindmapSvg", "swimlane", "gantt", "fishbone", "treemap", "sankey"].includes(variantKey)) {
      slide.template = "object";
      slide.category = "diagram";
      slide.variant = variantKey;
    } else if (["column", "bar", "line", "area", "pie", "donut", "semiGauge", "bulletChart", "concentricRings", "stepChart", "milestoneBar", "batteryChart", "waffleChart", "thermometerChart", "divergingBar", "groupedBar", "slopeChart", "dumbbellChart", "scatterPlot", "funnelChart", "stacked100Bar", "smallMultiples", "butterflyChart", "pictogramChart", "paretoChart", "histogramChart", "waterfallChart"].includes(variantKey)) {
      slide.template = "object";
      slide.category = "chart";
      slide.variant = variantKey;
    }
  }

  function renderAiReviewSlides() {
    if (!reviewSlideList || !pendingAiPresentation) return;
    const slides = pendingAiPresentation.slides;

    reviewSlideList.innerHTML = slides.map((slide, index) => {
      const currentKey = getSelectedTemplateVariantKey(slide);
      const itemsText = Array.isArray(slide.items) && slide.items.length ? slide.items.join(" · ") : "상세 내용";

      return `
        <div class="review-slide-item-card" data-slide-index="${index}" style="padding: 14px; border: 2px solid var(--ink); border-radius: 8px; background: #ffffff; box-shadow: 3px 3px 0 var(--ink); display: flex; flex-direction: column; gap: 10px;">
          <div class="review-slide-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px;">
            <span class="review-slide-badge" style="display: inline-flex; align-items: center; padding: 4px 10px; background: var(--blue, #2563eb); color: #ffffff; font-weight: 900; font-size: 12px; border-radius: 4px;">슬라이드 ${String(index + 1).padStart(2, "0")}</span>
            <div style="display: flex; align-items: center; gap: 8px;">
              <label style="font-size: 12.5px; font-weight: 850;">반영 템플릿:</label>
              <select class="review-template-select" data-slide-index="${index}" style="padding: 6px 10px; border: 2px solid var(--ink); border-radius: 6px; font-weight: 800; font-size: 13px;">
                <optgroup label="📁 텍스트 & 구조화">
                  <option value="bullet" ${currentKey === 'bullet' ? 'selected' : ''}>개조식 (bullet)</option>
                  <option value="mindmap" ${currentKey === 'mindmap' ? 'selected' : ''}>마인드맵 (mindmap)</option>
                </optgroup>
                <optgroup label="📁 카드 & 레이아웃">
                  <option value="cards_1col" ${currentKey === 'cards_1col' ? 'selected' : ''}>기본 카드 1열 그리드</option>
                  <option value="cards_2col" ${currentKey === 'cards_2col' ? 'selected' : ''}>기본 카드 2열 그리드</option>
                  <option value="cards_3col" ${currentKey === 'cards_3col' ? 'selected' : ''}>기본 카드 3열 그리드</option>
                  <option value="cards_4col" ${currentKey === 'cards_4col' ? 'selected' : ''}>기본 카드 4열 그리드</option>
                  <option value="sideAccent_1col" ${currentKey === 'sideAccent_1col' ? 'selected' : ''}>측면 강조 카드 1열 그리드</option>
                  <option value="sideAccent_2col" ${currentKey === 'sideAccent_2col' ? 'selected' : ''}>측면 강조 카드 2열 그리드</option>
                  <option value="sideAccent_3col" ${currentKey === 'sideAccent_3col' ? 'selected' : ''}>측면 강조 카드 3열 그리드</option>
                  <option value="sideAccent_4col" ${currentKey === 'sideAccent_4col' ? 'selected' : ''}>측면 강조 카드 4열 그리드</option>
                </optgroup>
                <optgroup label="📁 요약 및 강조">
                  <option value="summaryLeft" ${currentKey === 'summaryLeft' ? 'selected' : ''}>왼쪽 요약</option>
                  <option value="summaryRight" ${currentKey === 'summaryRight' ? 'selected' : ''}>오른쪽 요약</option>
                  <option value="summaryTop" ${currentKey === 'summaryTop' ? 'selected' : ''}>위쪽 요약</option>
                  <option value="summaryBottom" ${currentKey === 'summaryBottom' ? 'selected' : ''}>아래쪽 요약</option>
                </optgroup>
                <optgroup label="📁 다이어그램">
                  <option value="process" ${currentKey === 'process' ? 'selected' : ''}>프로세스 흐름</option>
                  <option value="timeline" ${currentKey === 'timeline' ? 'selected' : ''}>타임라인</option>
                  <option value="pyramid" ${currentKey === 'pyramid' ? 'selected' : ''}>피라미드</option>
                  <option value="cycle" ${currentKey === 'cycle' ? 'selected' : ''}>순환 흐름</option>
                  <option value="chain" ${currentKey === 'chain' ? 'selected' : ''}>사슬 연쇄</option>
                  <option value="ribbonArrow" ${currentKey === 'ribbonArrow' ? 'selected' : ''}>리본 화살표</option>
                  <option value="funnel" ${currentKey === 'funnel' ? 'selected' : ''}>깔때기</option>
                  <option value="venn" ${currentKey === 'venn' ? 'selected' : ''}>벤 다이어그램</option>
                  <option value="target" ${currentKey === 'target' ? 'selected' : ''}>과녁 목표</option>
                  <option value="connectedCircles" ${currentKey === 'connectedCircles' ? 'selected' : ''}>연결된 위성</option>
                  <option value="quadrant" ${currentKey === 'quadrant' ? 'selected' : ''}>사분면 · 2×2 매트릭스</option>
                  <option value="vs" ${currentKey === 'vs' ? 'selected' : ''}>VS 대조</option>
                  <option value="flowchart" ${currentKey === 'flowchart' ? 'selected' : ''}>플로차트</option>
                  <option value="mindmapSvg" ${currentKey === 'mindmapSvg' ? 'selected' : ''}>마인드맵 (SVG)</option>
                  <option value="swimlane" ${currentKey === 'swimlane' ? 'selected' : ''}>스윔레인</option>
                  <option value="gantt" ${currentKey === 'gantt' ? 'selected' : ''}>간트 차트</option>
                  <option value="fishbone" ${currentKey === 'fishbone' ? 'selected' : ''}>피시본 (이시카와)</option>
                  <option value="treemap" ${currentKey === 'treemap' ? 'selected' : ''}>트리맵</option>
                  <option value="sankey" ${currentKey === 'sankey' ? 'selected' : ''}>생키 다이어그램</option>
                </optgroup>
                <optgroup label="📁 데이터차트 (기본)">
                  <option value="table" ${currentKey === 'table' ? 'selected' : ''}>기본 데이터 테이블</option>
                  <option value="tableStats" ${currentKey === 'tableStats' ? 'selected' : ''}>테이블 & 요약 지표</option>
                  <option value="column" ${currentKey === 'column' ? 'selected' : ''}>세로 막대 차트</option>
                  <option value="bar" ${currentKey === 'bar' ? 'selected' : ''}>가로 막대 차트</option>
                  <option value="pie" ${currentKey === 'pie' ? 'selected' : ''}>파이 차트</option>
                </optgroup>
                <optgroup label="🎯 얼마나 했어 (목표·진행)">
                  <option value="semiGauge" ${currentKey === 'semiGauge' ? 'selected' : ''}>반원 게이지</option>
                  <option value="bulletChart" ${currentKey === 'bulletChart' ? 'selected' : ''}>불릿 차트</option>
                  <option value="concentricRings" ${currentKey === 'concentricRings' ? 'selected' : ''}>겹친 링</option>
                  <option value="stepChart" ${currentKey === 'stepChart' ? 'selected' : ''}>계단 그림</option>
                  <option value="milestoneBar" ${currentKey === 'milestoneBar' ? 'selected' : ''}>이정표 막대</option>
                  <option value="batteryChart" ${currentKey === 'batteryChart' ? 'selected' : ''}>배터리</option>
                  <option value="waffleChart" ${currentKey === 'waffleChart' ? 'selected' : ''}>와플 차트</option>
                  <option value="thermometerChart" ${currentKey === 'thermometerChart' ? 'selected' : ''}>온도계</option>
                </optgroup>
                <optgroup label="📈 언제부터·누가 (추이·비교)">
                  <option value="line" ${currentKey === 'line' ? 'selected' : ''}>꺾은선 그래프</option>
                  <option value="area" ${currentKey === 'area' ? 'selected' : ''}>영역 그래프</option>
                  <option value="divergingBar" ${currentKey === 'divergingBar' ? 'selected' : ''}>편차 막대</option>
                  <option value="groupedBar" ${currentKey === 'groupedBar' ? 'selected' : ''}>묶은 막대</option>
                  <option value="slopeChart" ${currentKey === 'slopeChart' ? 'selected' : ''}>기울기 그래프</option>
                  <option value="dumbbellChart" ${currentKey === 'dumbbellChart' ? 'selected' : ''}>덤벨 차트</option>
                  <option value="scatterPlot" ${currentKey === 'scatterPlot' ? 'selected' : ''}>산점도</option>
                  <option value="funnelChart" ${currentKey === 'funnelChart' ? 'selected' : ''}>깔때기 차트</option>
                </optgroup>
                <optgroup label="🧩 안을 쪼개 보면 (비중·원인)">
                  <option value="donut" ${currentKey === 'donut' ? 'selected' : ''}>도넛 차트</option>
                  <option value="stacked100Bar" ${currentKey === 'stacked100Bar' ? 'selected' : ''}>100% 누적 막대</option>
                  <option value="smallMultiples" ${currentKey === 'smallMultiples' ? 'selected' : ''}>스몰 멀티플</option>
                  <option value="butterflyChart" ${currentKey === 'butterflyChart' ? 'selected' : ''}>나비 차트</option>
                  <option value="pictogramChart" ${currentKey === 'pictogramChart' ? 'selected' : ''}>픽토그램</option>
                  <option value="paretoChart" ${currentKey === 'paretoChart' ? 'selected' : ''}>파레토 차트</option>
                  <option value="histogramChart" ${currentKey === 'histogramChart' ? 'selected' : ''}>히스토그램</option>
                  <option value="waterfallChart" ${currentKey === 'waterfallChart' ? 'selected' : ''}>폭포 차트</option>
                </optgroup>
              </select>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <input type="text" class="review-slide-title-input" data-slide-index="${index}" value="${slide.title || '핵심 주제'}" placeholder="슬라이드 제목" style="padding: 8px 10px; border: 1.5px solid var(--ink); border-radius: 6px; font-weight: 850; font-size: 14px; width: 100%;">
            <div class="review-slide-items-preview" style="font-size: 12px; color: #334155; background: #f8fafc; padding: 8px 10px; border-radius: 6px; border: 1px solid #cbd5e1; line-height: 1.4;">
              <strong>미리보기:</strong> ${itemsText}
            </div>
          </div>
        </div>
      `;
    }).join("");

    reviewSlideList.querySelectorAll(".review-template-select").forEach((select) => {
      select.addEventListener("change", (event) => {
        const idx = Number(event.target.dataset.slideIndex);
        if (slides[idx]) {
          setSlideTemplateVariant(slides[idx], event.target.value);
        }
      });
    });

    reviewSlideList.querySelectorAll(".review-slide-title-input").forEach((input) => {
      input.addEventListener("input", (event) => {
        const idx = Number(event.target.dataset.slideIndex);
        if (slides[idx]) {
          slides[idx].title = event.target.value;
        }
      });
    });
  }

  $("#confirmAiReviewButton")?.addEventListener("click", () => {
    if (pendingAiPresentation) {
      window.LocalPptApp.applyAiPresentation(pendingAiPresentation, getIntakeStartOptions());
      closeAiReviewModal();
      openStyleModal();
    }
  });

  $("#cancelAiReviewButton")?.addEventListener("click", () => {
    closeAiReviewModal();
    if (intake) intake.hidden = false;
  });

  $("#closeAiReviewModalButton")?.addEventListener("click", () => {
    closeAiReviewModal();
    if (intake) intake.hidden = false;
  });

  async function generate(event) {
    if (event) event.preventDefault();
    const provider = selectedProvider(), apiKey = provider === "openai" ? $("#openaiApiKey").value.trim() : $("#anthropicApiKey").value.trim(), model = provider === "openai" ? $("#openaiModel").value : $("#anthropicModel").value, slideCount = Number($("#aiSlideCount").value);
    if (!apiKey) return setStatus("ChatGPT 또는 Claude API 키를 하나 이상 입력하세요.", true);
    if (!Number.isInteger(slideCount) || slideCount < 2 || slideCount > 30) return setStatus("슬라이드 장수는 2~30 사이로 입력하세요.", true);
    let completed = false;
    try {
      if (aiGenerateButton) aiGenerateButton.disabled = true;
      setProgress(3, "입력 확인 중");
      const content = await sourceContent();
      if (!content) throw new Error("프레젠테이션으로 만들 텍스트 또는 파일을 입력하세요.");
      if (content.length > 120000) throw new Error("입력 내용이 너무 깁니다. 120,000자 이하의 파일 또는 텍스트를 사용하세요.");
      if (window.location.protocol === "file:") throw new Error("AI 기능을 사용하려면 start-local-ppt.cmd(또는 터미널에서 node server.js)로 로컬 서버를 실행한 뒤 안내된 http://127.0.0.1 주소로 접속하세요.");
      setStatus("AI가 슬라이드 구조를 만들고 있습니다…"); startAiProgress();
      const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json", "X-Local-Ppt-Client": "1" }, body: JSON.stringify({ provider, model, apiKey, sourceType, content, slideCount }) });
      stopProgressTimer(); setProgress(93, "AI 응답 확인 중");
      const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.error || "AI 요청에 실패했습니다.");
      setProgress(98, "생성 완료 준비 중");
      pendingAiPresentation = result.presentation;
      setProgress(100, "슬라이드 분석 완료!");
      completed = true;
      openAiReviewModal(pendingAiPresentation);
      intake.hidden = true;
    } catch (error) {
      pendingAiPresentation = null;
      const message = /failed to fetch|networkerror/i.test(String(error?.message || ""))
        ? "로컬 AI 서버에 연결할 수 없습니다. start-local-ppt.cmd(또는 터미널에서 node server.js)로 서버를 다시 실행한 뒤 이 페이지를 새로 고침하세요."
        : error.message || "AI PPT를 만들지 못했습니다.";
      setStatus(message, true);
    }
    finally {
      if (completed) { $("#openaiApiKey").value = ""; $("#anthropicApiKey").value = ""; updateProviderChoice(); }
      if (aiGenerateButton) aiGenerateButton.disabled = false;
      resetProgress();
    }
  }

  function showStartScreen() {
    pendingAiPresentation = null;
    intake.hidden = false;
    selectSource("prose", false);
    if (intake) {
      intake.scrollTop = 0;
    }
    setStatus();
    if (window.LocalPptApp?.getOptions) {
      const opts = window.LocalPptApp.getOptions();
      const design = opts.design || "bauhaus";
      if ($("#intakeDesignSelect")) $("#intakeDesignSelect").value = design;
      updateThemeThumbGridActive("intakeThemeThumbGrid", design);
      if (opts.customPalette) setIntakePalette(opts.customPalette);
      if (opts.fixedOverlays) setIntakeFixedOverlays(opts.fixedOverlays);
      const designMeta = window.PptDesigns?.[design];
      const hint = $("#intakeDesignHint");
      if (hint) hint.textContent = designMeta?.description || "";
      renderDesignThumbnail(design);
    }
  }

  document.querySelectorAll("[data-intake-action]").forEach((button) => button.addEventListener("click", () => {
    const action = button.dataset.intakeAction;
    pendingAiPresentation = null;
    if (action === "empty") {
      sourceType = null;
      sourceInput.hidden = true;
      selectionHint.textContent = "빈 슬라이드를 선택했습니다. 아래 디자인 패널에서 테마를 설정한 뒤 시작하기를 누르세요.";
      document.querySelectorAll("[data-intake-action]").forEach((b) => b.classList.toggle("is-selected", b.dataset.intakeAction === "empty"));
      scrollToStylePanel();
    } else if (action === "project") {
      // Chrome에서는 동기 <input type="file">로, Edge에서는 네이티브 피커로 분기
      if (window.LocalPptApp?.pickAndLoadProjectFile) {
        window.LocalPptApp.pickAndLoadProjectFile();
      } else {
        const intakeInput = $("#intakeProjectFile");
        if (intakeInput) {
          intakeInput.value = "";
          intakeInput.click();
        }
      }
    } else {
      selectSource(action, false);
    }
  }));

  $("#startPresentationWithStyleButton")?.addEventListener("click", async (event) => {
    if (pendingAiPresentation) {
      openAiReviewModal(pendingAiPresentation);
      intake.hidden = true;
    } else if (sourceType === "prose" || sourceType === "outline" || sourceType === "pdf" || sourceType === "spreadsheet") {
      await generate(event);
    } else {
      window.LocalPptApp.startBlank(getIntakeStartOptions());
      intake.hidden = true;
    }
  });

  $("#goHomeButton")?.addEventListener("click", showStartScreen);

  $("#intakeProjectFile")?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    // Intake 닫기는 loadProjectFile 성공 시에만 수행
    await window.LocalPptApp.loadProjectFile(file);
  });
  fileInput?.addEventListener("change", () => { const file = fileInput.files[0]; fileName.textContent = file ? file.name : (sourceType === "pdf" ? "PDF 파일 선택" : "엑셀 파일 선택"); });
  [$("#openaiApiKey"), $("#anthropicApiKey")].forEach((input) => input?.addEventListener("input", updateProviderChoice));
  form?.addEventListener("submit", generate);

  window.LocalPptAiIntake = {
    syncOptionsUI() {
      if (window.LocalPptApp?.getOptions) {
        const opts = window.LocalPptApp.getOptions();
        const design = opts.design || "bauhaus";
        if ($("#intakeDesignSelect")) $("#intakeDesignSelect").value = design;
        if ($("#modalDesignSelect")) $("#modalDesignSelect").value = design;
        updateThemeThumbGridActive("intakeThemeThumbGrid", design);
        updateThemeThumbGridActive("modalThemeThumbGrid", design);
        if (opts.customPalette) {
          setIntakePalette(opts.customPalette);
          setModalPalette(opts.customPalette);
        }
        if (opts.fixedOverlays) {
          setIntakeFixedOverlays(opts.fixedOverlays);
          setModalFixedOverlays(opts.fixedOverlays);
        }
      }
    },
    setIntakeFixedOverlays,
    setModalFixedOverlays,
    getIntakeFixedOverlays,
    getModalFixedOverlays
  };

  // Initialize intake screen with default prose selection visible at top of viewport
  selectSource("prose", false);
  if (intake) {
    intake.scrollTop = 0;
  }
})();
