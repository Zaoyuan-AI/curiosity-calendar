(() => {
  "use strict";

  const PREFS_KEY = "curiosity_prefs_v1";
  const TOLD_KEY = "curiosity_told_v1";
  const CACHE_PREFIX = "curiosity_day_v1_";
  const THEME_COLORS = {
    paper: "#FAF7F0",
    sepia: "#F2E9D8",
    night: "#15181C",
  };

  const CLUSTERS = [
    { id: "all", label: "全部" },
    { id: "world", label: "看世界" },
    { id: "nature", label: "探自然" },
    { id: "humanities", label: "读人文" },
    { id: "society", label: "懂社会" },
    { id: "untold", label: "未讲" },
  ];

  const state = {
    index: null,
    currentDate: null,
    currentDay: null,
    activeFilter: "all",
    toldMap: loadJSON(TOLD_KEY, {}),
    prefs: loadJSON(PREFS_KEY, { theme: "paper", font: "sans", size: "md" }),
  };

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const elLoading = $("loading-state");
  const elError = $("error-state");
  const elErrorDesc = $("error-desc");
  const elDayView = $("day-view");
  const elTopDate = $("topbar-date-label");
  const elSeriesTag = $("series-tag");
  const elToldCounter = $("told-counter");
  const elDayTitle = $("day-title");
  const elDaySubtitle = $("day-subtitle");
  const elQuotesSection = $("quotes-section");
  const elQuotesMeta = $("quotes-meta");
  const elQuotesGrid = $("quotes-grid");
  const elClusterFilters = $("cluster-filters");
  const elStoriesList = $("stories-list");
  const elProgressBar = $("progress-bar");
  const elSettingsPopover = $("settings-popover");
  const elBtnSettings = $("btn-settings");
  const elBtnPrev = $("btn-prev-day");
  const elBtnNext = $("btn-next-day");
  const elBackdrop = $("archive-backdrop");
  const elDrawer = $("archive-drawer");
  const elDrawerCount = $("drawer-count");
  const elArchiveList = $("archive-list");
  const elArchiveSearch = $("archive-search");

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore storage quota issues
    }
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderInlineMarkdown(text) {
    if (!text) return "";
    // Escape HTML first, then convert safe markdown constructs
    let out = escapeHTML(text);
    // Links: [label](https://...)
    out = out.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    // Bold: **text**
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Inline code: `text`
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Line breaks
    out = out.replace(/\n/g, "<br />");
    return out;
  }

  function formatDateCN(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || "");
    if (!m) return dateStr || "";
    return `${m[1]}年${parseInt(m[2], 10)}月${parseInt(m[3], 10)}日`;
  }

  function formatShortDate(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || "");
    if (!m) return dateStr || "";
    return `${parseInt(m[2], 10)}月${parseInt(m[3], 10)}日`;
  }

  function applyPrefs() {
    const html = document.documentElement;
    html.dataset.theme = state.prefs.theme || "paper";
    html.dataset.font = state.prefs.font || "sans";
    html.dataset.size = state.prefs.size || "md";

    const metaTheme = $("meta-theme-color");
    if (metaTheme) {
      metaTheme.setAttribute("content", THEME_COLORS[state.prefs.theme] || THEME_COLORS.paper);
    }

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setTheme === state.prefs.theme);
    });
    document.querySelectorAll("[data-set-size]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setSize === state.prefs.size);
    });
    document.querySelectorAll("[data-set-font]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setFont === state.prefs.font);
    });
  }

  function getToldSet(dateStr) {
    const arr = state.toldMap[dateStr];
    return new Set(Array.isArray(arr) ? arr : []);
  }

  function toggleTold(dateStr, itemIndex) {
    const set = getToldSet(dateStr);
    if (set.has(itemIndex)) {
      set.delete(itemIndex);
    } else {
      set.add(itemIndex);
    }
    state.toldMap[dateStr] = Array.from(set);
    saveJSON(TOLD_KEY, state.toldMap);
    updateToldCounter();
    renderStories();
  }

  function updateToldCounter() {
    if (!state.currentDay) return;
    const total = state.currentDay.items.length;
    const toldCount = getToldSet(state.currentDay.date).size;
    elToldCounter.textContent = toldCount > 0 ? `已聊 ${toldCount} / ${total}` : `共 ${total} 条故事`;
  }

  async function fetchJSON(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.json();
  }

  async function loadIndex() {
    const data = await fetchJSON(`./data/index.json?t=${Date.now()}`);
    state.index = data;
    return data;
  }

  async function loadDay(dateStr, pushHash = true) {
    state.currentDate = dateStr;
    state.activeFilter = "all";

    // Instant render from local cache if available, then revalidate
    const cached = loadJSON(CACHE_PREFIX + dateStr, null);
    if (cached && cached.date === dateStr) {
      state.currentDay = cached;
      renderDay();
    } else {
      elLoading.hidden = false;
      elError.hidden = true;
      elDayView.hidden = true;
    }

    try {
      const fresh = await fetchJSON(`./data/days/${dateStr}.json?t=${Date.now()}`);
      saveJSON(CACHE_PREFIX + dateStr, fresh);
      if (state.currentDate === dateStr) {
        state.currentDay = fresh;
        renderDay();
      }
      if (pushHash) {
        const targetHash = `#${dateStr}`;
        if (window.location.hash !== targetHash) {
          history.replaceState(null, "", targetHash);
        }
      }
    } catch (err) {
      if (!cached) {
        elLoading.hidden = true;
        elDayView.hidden = true;
        elError.hidden = false;
        elErrorDesc.textContent = `加载 ${dateStr} 失败（${err.message}），请点击重试。`;
      }
    }
  }

  function renderDay() {
    const day = state.currentDay;
    if (!day) return;

    elLoading.hidden = true;
    elError.hidden = true;
    elDayView.hidden = false;

    elTopDate.textContent = formatShortDate(day.date);
    document.title = `${formatShortDate(day.date)} · 好奇心日历`;

    if (day.series && day.day_num) {
      elSeriesTag.textContent = `${day.series} · 第 ${day.day_num} 天`;
    } else if (day.series) {
      elSeriesTag.textContent = day.series;
    } else {
      elSeriesTag.textContent = "";
    }

    elDayTitle.textContent = `${formatDateCN(day.date)} ${day.weekday || ""}`.trim();
    elDaySubtitle.textContent = day.subtitle || "每日好奇心菜单";
    updateToldCounter();

    // Prev / Next day nav (index.days is sorted newest-first)
    const days = state.index ? state.index.days : [];
    const pos = days.findIndex((d) => d.date === day.date);
    elBtnPrev.disabled = pos === -1 || pos >= days.length - 1;
    elBtnNext.disabled = pos <= 0;

    // Quotes
    if (day.quotes && day.quotes.length > 0) {
      elQuotesSection.hidden = false;
      elQuotesMeta.textContent = day.series && day.day_num ? `${day.series} · 第 ${day.day_num} 天` : "";
      elQuotesGrid.innerHTML = day.quotes
        .map(
          (q) => `
          <div class="quote-card">
            <span class="quote-label">${escapeHTML(q.label)}</span>
            <p class="quote-text">${renderInlineMarkdown(q.quote)}</p>
            ${q.source ? `<p class="quote-source">—— ${escapeHTML(q.source)}</p>` : ""}
            ${q.note ? `<p class="quote-note">${renderInlineMarkdown(q.note)}</p>` : ""}
          </div>
        `
        )
        .join("");
    } else {
      elQuotesSection.hidden = true;
    }

    renderClusterFilters();
    renderStories();
    renderArchiveList(elArchiveSearch.value);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderClusterFilters() {
    const day = state.currentDay;
    if (!day) return;
    const toldSet = getToldSet(day.date);

    const counts = {
      all: day.items.length,
      world: 0,
      nature: 0,
      humanities: 0,
      society: 0,
      untold: 0,
    };
    day.items.forEach((it) => {
      if (counts[it.cluster] !== undefined) counts[it.cluster] += 1;
      if (!toldSet.has(it.index)) counts.untold += 1;
    });

    elClusterFilters.innerHTML = CLUSTERS.filter((c) => c.id === "all" || c.id === "untold" || counts[c.id] > 0)
      .map(
        (c) => `
        <button
          type="button"
          class="filter-chip ${state.activeFilter === c.id ? "active" : ""}"
          data-filter="${c.id}"
        >
          ${c.label} (${counts[c.id]})
        </button>
      `
      )
      .join("");
  }

  function renderStories() {
    const day = state.currentDay;
    if (!day) return;
    const toldSet = getToldSet(day.date);

    // Put featured item first when viewing "all"
    let list = day.items.slice();
    if (state.activeFilter === "untold") {
      list = list.filter((it) => !toldSet.has(it.index));
    } else if (state.activeFilter !== "all") {
      list = list.filter((it) => it.cluster === state.activeFilter);
    } else {
      list.sort((a, b) => (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0) || a.index - b.index);
    }

    if (list.length === 0) {
      elStoriesList.innerHTML = `<div class="empty-filter">这一组的故事都讲完啦！换个星群看看吧。</div>`;
      renderClusterFilters();
      return;
    }

    elStoriesList.innerHTML = list
      .map((item) => {
        const isTold = toldSet.has(item.index);
        const classicalHTML = item.classical
          ? `
          <div class="classical-box">
            ${item.classical.original ? `<p class="classical-original">${renderInlineMarkdown(item.classical.original)}</p>` : ""}
            ${item.classical.pinyin ? `<p class="classical-pinyin"><strong>注音：</strong>${renderInlineMarkdown(item.classical.pinyin)}</p>` : ""}
            ${item.classical.explanation ? `<p class="classical-exp"><strong>译解与彩蛋：</strong>${renderInlineMarkdown(item.classical.explanation)}</p>` : ""}
          </div>`
          : "";

        const paragraphsHTML = (item.paragraphs || [])
          .map((p) => `<p>${renderInlineMarkdown(p)}</p>`)
          .join("");

        const questionHTML = item.question
          ? `
          <div class="question-box">
            <span class="question-icon" aria-hidden="true">?</span>
            <p class="question-text"><span class="question-label">聊聊看：</span>${renderInlineMarkdown(item.question)}</p>
          </div>`
          : "";

        return `
        <section class="story-card ${item.is_featured ? "is-featured" : ""} ${isTold ? "is-told" : ""}" data-item-index="${item.index}">
          <div class="story-head">
            <div class="story-badges">
              <span class="story-num">${String(item.index).padStart(2, "0")}</span>
              <span class="cat-badge" data-cluster="${escapeHTML(item.cluster)}">${escapeHTML(item.badge)}</span>
              ${item.is_featured ? `<span class="featured-flag">今日头牌深读</span>` : ""}
            </div>
            <button type="button" class="told-btn ${isTold ? "checked" : ""}" data-toggle-told="${item.index}" aria-pressed="${isTold}">
              ${isTold ? "✓ 已聊过" : "打卡已聊"}
            </button>
          </div>
          <h2 class="story-title">${escapeHTML(item.title)}</h2>
          <div class="story-body">
            ${classicalHTML}
            ${paragraphsHTML}
          </div>
          ${questionHTML}
        </section>`;
      })
      .join("");

    renderClusterFilters();
  }

  function renderArchiveList(query = "") {
    if (!state.index) return;
    const q = (query || "").trim().toLowerCase();
    const days = state.index.days.filter((d) => {
      if (!q) return true;
      const hay = `${d.date} ${d.weekday} ${d.subtitle} ${d.series} ${d.featured_title} ${d.quote_preview}`.toLowerCase();
      return hay.includes(q);
    });

    elDrawerCount.textContent = `已收录 ${state.index.total_days} 期 · 最新 ${state.index.updated_at}`;

    if (days.length === 0) {
      elArchiveList.innerHTML = `<div class="empty-filter">没有找到匹配的往期日历</div>`;
      return;
    }

    elArchiveList.innerHTML = days
      .map((d) => {
        const isCurrent = d.date === state.currentDate;
        const toldCount = getToldSet(d.date).size;
        const metaParts = [];
        if (d.day_num) metaParts.push(`第 ${d.day_num} 天`);
        metaParts.push(`${d.item_count} 条`);
        if (toldCount > 0) metaParts.push(`已聊 ${toldCount}`);
        return `
        <button type="button" class="archive-item ${isCurrent ? "active" : ""}" data-select-date="${d.date}">
          <div class="archive-row-top">
            <span class="archive-date">${formatDateCN(d.date)} · ${escapeHTML(d.weekday)}</span>
            <span class="archive-meta">${metaParts.join(" · ")}</span>
          </div>
          <div class="archive-preview">${escapeHTML(d.featured_title || d.quote_preview || d.subtitle)}</div>
        </button>`;
      })
      .join("");
  }

  function openArchive() {
    elBackdrop.hidden = false;
    elDrawer.hidden = false;
    document.body.style.overflow = "hidden";
    renderArchiveList(elArchiveSearch.value);
  }

  function closeArchive() {
    elBackdrop.hidden = true;
    elDrawer.hidden = true;
    document.body.style.overflow = "";
  }

  function toggleSettings(forceOpen) {
    const shouldOpen = forceOpen !== undefined ? forceOpen : elSettingsPopover.hidden;
    elSettingsPopover.hidden = !shouldOpen;
    elBtnSettings.setAttribute("aria-expanded", String(shouldOpen));
  }

  function updateProgress() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    elProgressBar.style.width = `${pct}%`;
  }

  // Event wiring
  $("btn-home").addEventListener("click", () => {
    if (state.index && state.index.days.length > 0) {
      loadDay(state.index.days[0].date);
    }
  });

  $("btn-archive").addEventListener("click", () => {
    toggleSettings(false);
    openArchive();
  });
  $("btn-open-archive-mid").addEventListener("click", openArchive);
  $("btn-footer-archive").addEventListener("click", openArchive);
  $("btn-close-archive").addEventListener("click", closeArchive);
  elBackdrop.addEventListener("click", closeArchive);

  elArchiveSearch.addEventListener("input", (e) => {
    renderArchiveList(e.target.value);
  });

  elArchiveList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-date]");
    if (!btn) return;
    closeArchive();
    loadDay(btn.dataset.selectDate);
  });

  elBtnPrev.addEventListener("click", () => {
    if (!state.index) return;
    const pos = state.index.days.findIndex((d) => d.date === state.currentDate);
    if (pos !== -1 && pos < state.index.days.length - 1) {
      loadDay(state.index.days[pos + 1].date);
    }
  });

  elBtnNext.addEventListener("click", () => {
    if (!state.index) return;
    const pos = state.index.days.findIndex((d) => d.date === state.currentDate);
    if (pos > 0) {
      loadDay(state.index.days[pos - 1].date);
    }
  });

  elClusterFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    state.activeFilter = btn.dataset.filter;
    renderStories();
  });

  elStoriesList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-toggle-told]");
    if (!btn || !state.currentDay) return;
    const idx = parseInt(btn.dataset.toggleTold, 10);
    if (!Number.isNaN(idx)) {
      toggleTold(state.currentDay.date, idx);
    }
  });

  elBtnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSettings();
  });

  elSettingsPopover.addEventListener("click", (e) => {
    const themeBtn = e.target.closest("[data-set-theme]");
    const sizeBtn = e.target.closest("[data-set-size]");
    const fontBtn = e.target.closest("[data-set-font]");
    if (themeBtn) state.prefs.theme = themeBtn.dataset.setTheme;
    if (sizeBtn) state.prefs.size = sizeBtn.dataset.setSize;
    if (fontBtn) state.prefs.font = fontBtn.dataset.setFont;
    if (themeBtn || sizeBtn || fontBtn) {
      saveJSON(PREFS_KEY, state.prefs);
      applyPrefs();
    }
  });

  document.addEventListener("click", (e) => {
    if (!elSettingsPopover.hidden && !elSettingsPopover.contains(e.target) && e.target !== elBtnSettings) {
      toggleSettings(false);
    }
  });

  $("btn-scroll-top").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  $("btn-retry").addEventListener("click", boot);
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("hashchange", () => {
    const hashDate = window.location.hash.replace(/^#/, "").trim();
    if (hashDate && state.index && state.index.days.some((d) => d.date === hashDate) && hashDate !== state.currentDate) {
      loadDay(hashDate, false);
    }
  });

  async function boot() {
    applyPrefs();
    elLoading.hidden = false;
    elError.hidden = true;
    elDayView.hidden = true;

    try {
      const idx = await loadIndex();
      if (!idx.days || idx.days.length === 0) {
        throw new Error("暂无已发布期数");
      }
      const hashDate = window.location.hash.replace(/^#/, "").trim();
      const target = idx.days.some((d) => d.date === hashDate) ? hashDate : idx.days[0].date;
      await loadDay(target);
    } catch (err) {
      elLoading.hidden = true;
      elError.hidden = false;
      elErrorDesc.textContent = `无法读取目录索引（${err.message}），请稍后重试。`;
    }
  }

  boot();
})();
