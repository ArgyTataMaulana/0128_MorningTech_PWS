(function () {
  "use strict";

  const STORAGE_KEYS = {
    accessToken: "mt_access_token",
    refreshToken: "mt_refresh_token",
    user: "mt_user",
    theme: "mt_theme",
    photo: "mt_photo",
    copilotOpen: "mt_copilot_open"
  };

  const state = {
    user: loadJson(STORAGE_KEYS.user),
    accessToken: localStorage.getItem(STORAGE_KEYS.accessToken) || "",
    refreshToken: localStorage.getItem(STORAGE_KEYS.refreshToken) || "",
    activeView: "dashboard",
    authMode: "login",
    articles: [],
    highlightArticles: [],
    articleMeta: { page: 1, totalPages: 1, total: 0, lastSyncedAt: null },
    articlesError: null,
    sources: [],
    collections: [],
    bookmarks: [],
    selectedCollectionId: "",
    bookmarkUnreadOnly: false,
    bookmarkQuery: "",
    chatSessions: [],
    activeChatId: null,
    chatMessages: [],
    chatFocusArticle: null,
    chatSearchQuery: "",
    chatThinking: false
  };

  function loadJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatNumber(n) {
    return new Intl.NumberFormat("id-ID").format(Number(n) || 0);
  }

  function formatRelativeTime(isoDate) {
    if (!isoDate) return "Belum sinkron";
    const diffMs = Date.now() - new Date(isoDate).getTime();
    const minutes = Math.max(0, Math.floor(diffMs / 60000));
    if (minutes < 1) return "Baru saja";
    if (minutes < 60) return `${minutes} mnt lalu`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} jam lalu`;
    return `${Math.floor(hours / 24)} hari lalu`;
  }

  function showToast(message) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.classList.add("hidden");
    }, 3400);
  }

  function setAuthSession({ user, accessToken, refreshToken }) {
    state.user = user || null;
    state.accessToken = accessToken || "";
    state.refreshToken = refreshToken || "";

    if (user && accessToken) {
      localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
      localStorage.setItem(STORAGE_KEYS.accessToken, accessToken);
      if (refreshToken) {
        localStorage.setItem(STORAGE_KEYS.refreshToken, refreshToken);
      }
    } else {
      localStorage.removeItem(STORAGE_KEYS.user);
      localStorage.removeItem(STORAGE_KEYS.accessToken);
      localStorage.removeItem(STORAGE_KEYS.refreshToken);
    }

    renderAuthState();
  }

  async function tryRefreshAccessToken() {
    if (!state.refreshToken) return false;
    try {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: state.refreshToken })
      });
      if (!res.ok) {
        setAuthSession({});
        return false;
      }
      const payload = await res.json();
      if (payload.success && payload.data) {
        setAuthSession(payload.data);
        return true;
      }
      return false;
    } catch (err) {
      return false;
    }
  }

  async function apiFetch(path, options = {}, retried = false) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    if (state.accessToken) {
      headers.Authorization = `Bearer ${state.accessToken}`;
    }

    const res = await fetch(`/api${path}`, {
      ...options,
      headers
    });

    if (res.status === 401 && !retried && state.refreshToken && !path.startsWith("/auth/")) {
      const refreshed = await tryRefreshAccessToken();
      if (refreshed) {
        return apiFetch(path, options, true);
      }
    }

    const data = await res.json().catch(() => ({
      success: false,
      message: `HTTP ${res.status}`
    }));

    if (!res.ok) {
      const error = new Error(data.message || `Permintaan gagal (${res.status})`);
      error.status = res.status;
      throw error;
    }

    return data;
  }

  // =========================================================================
  // Appearance & Header
  // =========================================================================
  function initAppearance() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || "light";
    const rawPhoto = localStorage.getItem(STORAGE_KEYS.photo);
    const savedPhoto = rawPhoto === "map" || rawPhoto === "photo" ? rawPhoto : "map";
    applyTheme(savedTheme);
    applyPhoto(savedPhoto);

    const todayLabel = new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(new Date());
    document.getElementById("greetingDateTag").textContent = `MORNINGTECH · ${todayLabel.toUpperCase()}`;

    const savedCopilot = localStorage.getItem(STORAGE_KEYS.copilotOpen);
    const shouldOpen = savedCopilot === null ? true : savedCopilot === "true";
    setDesktopCopilotOpen(shouldOpen);
  }

  function setDesktopCopilotOpen(isOpen) {
    document.body.classList.toggle("copilot-open", isOpen);
    localStorage.setItem(STORAGE_KEYS.copilotOpen, String(isOpen));
    const fabBtn = document.getElementById("copilotFabBtn");
    const railBtn = document.getElementById("railCopilotBtn");
    if (fabBtn) fabBtn.setAttribute("aria-expanded", String(isOpen));
    if (railBtn) railBtn.classList.toggle("active", isOpen);
  }

  function toggleCopilotPane() {
    if (window.innerWidth < 700) {
      switchView("chat");
      return;
    }
    if (window.innerWidth <= 1100) {
      const panel = document.getElementById("chatPanel");
      if (panel.classList.contains("drawer-open")) {
        closeChatDrawer();
      } else {
        openChatDrawer();
      }
      return;
    }
    const isCurrentlyOpen = document.body.classList.contains("copilot-open");
    setDesktopCopilotOpen(!isCurrentlyOpen);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }

  function applyPhoto(photo) {
    document.documentElement.setAttribute("data-photo", photo);
    localStorage.setItem(STORAGE_KEYS.photo, photo);
  }

  function renderAuthState() {
    const btn = document.getElementById("authTriggerBtn");
    const initialEl = document.getElementById("railAvatarInitial");
    if (state.user) {
      btn.textContent = `${state.user.nama} · Keluar`;
      const parts = String(state.user.nama || "U").trim().split(/\s+/);
      initialEl.textContent =
        parts.length > 1
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : parts[0].slice(0, 2).toUpperCase();
    } else {
      btn.textContent = "Masuk";
      initialEl.textContent = "MT";
    }
  }

  // =========================================================================
  // Navigation & Responsive Drawer
  // =========================================================================
  const VIEW_TITLES = {
    dashboard: "Statistik Pagi",
    feed: "Berita IT Terbaru",
    bookmarks: "Simpanan & Koleksi",
    sources: "Sumber & RSS Feed"
  };

  function switchView(viewName) {
    document.body.classList.remove("mobile-chat-active");
    if (window.innerWidth <= 1100) {
      document.getElementById("chatPanel").classList.remove("drawer-open");
      document.getElementById("drawerScrim").classList.add("hidden");
      document.body.classList.remove("drawer-copilot-open");
    }

    if (viewName === "chat") {
      document.body.classList.add("mobile-chat-active");
      updateMobileNav("chat");
      if (state.user && state.chatSessions.length === 0) {
        loadChatSessions();
      }
      return;
    }

    state.activeView = viewName;
    document.querySelectorAll(".view-section").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${viewName}`);
    });
    document.querySelectorAll(".rail-item[data-view]").forEach((el) => {
      el.classList.toggle("active", el.dataset.view === viewName);
    });
    updateMobileNav(viewName);

    document.getElementById("viewHeading").textContent = VIEW_TITLES[viewName] || "MorningTech";

    if (viewName === "dashboard") loadDashboard();
    if (viewName === "feed") loadArticles(state.articleMeta.page || 1);
    if (viewName === "bookmarks") loadBookmarksView();
    if (viewName === "sources") loadSourcesView();
  }

  function updateMobileNav(activeKey) {
    document.querySelectorAll(".mobile-nav-btn").forEach((el) => {
      el.classList.toggle("active", el.dataset.mobileView === activeKey);
    });
  }

  function openChatDrawer() {
    if (window.innerWidth < 700) {
      switchView("chat");
      return;
    }
    if (window.innerWidth > 1100) {
      setDesktopCopilotOpen(true);
      return;
    }
    document.getElementById("chatPanel").classList.add("drawer-open");
    document.getElementById("drawerScrim").classList.remove("hidden");
    document.body.classList.add("drawer-copilot-open");
    const fabBtn = document.getElementById("copilotFabBtn");
    if (fabBtn) fabBtn.setAttribute("aria-expanded", "true");
  }

  function closeChatDrawer() {
    document.getElementById("chatPanel").classList.remove("drawer-open");
    document.getElementById("drawerScrim").classList.add("hidden");
    document.body.classList.remove("drawer-copilot-open");
    const fabBtn = document.getElementById("copilotFabBtn");
    if (fabBtn) fabBtn.setAttribute("aria-expanded", "false");
    if (window.innerWidth > 1100) {
      setDesktopCopilotOpen(false);
    }
  }

  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  // =========================================================================
  // Auth Modal
  // =========================================================================
  function setAuthMode(mode) {
    state.authMode = mode;
    document.querySelectorAll(".auth-tab").forEach((t) => {
      const isActive = t.dataset.authMode === mode;
      t.classList.toggle("active", isActive);
      t.setAttribute("aria-selected", String(isActive));
    });
    document.getElementById("authNameGroup").classList.toggle("hidden", mode !== "register");
    document.getElementById("authName").required = mode === "register";
    document.getElementById("authModalTitle").textContent =
      mode === "register" ? "Daftar Akun MorningTech" : "Masuk ke MorningTech";
    document.getElementById("authSubmitBtn").textContent =
      mode === "register" ? "Daftar Sekarang" : "Masuk";
    document.getElementById("authError").classList.add("hidden");
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    const errorEl = document.getElementById("authError");
    errorEl.classList.add("hidden");

    const nama = document.getElementById("authName").value.trim();
    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;

    try {
      if (state.authMode === "register") {
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({ nama, email, password })
        });
        showToast("Registrasi berhasil. Melanjutkan login...");
      }

      const loginRes = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });

      setAuthSession(loginRes.data);
      closeModal("authModal");
      document.getElementById("authForm").reset();
      showToast(`Selamat pagi, ${loginRes.data.user.nama}.`);
      await refreshUserScopedData();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove("hidden");
    }
  }

  async function handleLogout() {
    try {
      if (state.accessToken) {
        await apiFetch("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refreshToken: state.refreshToken })
        });
      }
    } catch (err) {
      // Clear local session regardless.
    }
    setAuthSession({});
    state.chatSessions = [];
    state.activeChatId = null;
    state.chatMessages = [];
    renderChatSessionSelect();
    renderChatMessages();
    showToast("Anda telah keluar dari akun.");
    switchView(state.activeView);
  }

  function getDomainLabel(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (err) {
      return "morningtech.it";
    }
  }

  function getMonogram(sourceName, domain) {
    const raw = (sourceName || domain || "IT").replace(/[^a-zA-Z0-9]/g, "");
    return raw.slice(0, 2).toUpperCase() || "IT";
  }

  function buildFallbackHtml(sourceName, url) {
    const domain = getDomainLabel(url);
    const code = getMonogram(sourceName, domain);
    return `<div class="media-fallback"><span class="media-fallback-code">${escapeHtml(code)}</span><span class="media-fallback-domain">${escapeHtml(domain)}</span></div>`;
  }

  function buildMediaInnerHtml(art, imgClass) {
    const sourceName = art.source ? art.source.name : art.badge || "IT";
    if (art.image_url) {
      return `<img class="${imgClass}" src="${escapeHtml(art.image_url)}" alt="${escapeHtml(art.title || "Cover berita IT")}" loading="lazy" decoding="async" data-fallback-source="${escapeHtml(sourceName)}" data-fallback-url="${escapeHtml(art.url || "")}">`;
    }
    return buildFallbackHtml(sourceName, art.url);
  }

  function renderHighlightCarousel() {
    const strip = document.getElementById("highlightStrip");
    const track = document.getElementById("highlightTrack");
    if (!strip || !track) return;

    const pool = state.highlightArticles.length > 0 ? state.highlightArticles : state.articles;
    if (!pool || pool.length === 0) {
      strip.classList.add("hidden");
      return;
    }

    strip.classList.remove("hidden");
    const sorted = [...pool].sort((a, b) => Number(Boolean(b.image_url)) - Number(Boolean(a.image_url)));
    const featured = sorted.slice(0, 10);

    track.innerHTML = featured
      .map((art) => {
        const sourceName = art.source ? art.source.name : "Sumber IT";
        return `
          <article class="highlight-card">
            ${buildMediaInnerHtml(art, "highlight-img")}
            <div class="highlight-scrim" aria-hidden="true"></div>
            <div class="highlight-top">
              <span class="highlight-badge">${escapeHtml(sourceName)}</span>
              <span class="highlight-time">${escapeHtml(formatRelativeTime(art.published_at))}</span>
            </div>
            <div class="highlight-bottom">
              <h3 class="highlight-title">
                <a href="${escapeHtml(art.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title)}</a>
              </h3>
              <div class="highlight-actions">
                <button type="button" class="highlight-action-btn" data-analyze-article="${art.id}">Analisis</button>
                <button type="button" class="highlight-action-btn" data-bookmark-article="${art.id}">Simpan</button>
                <button type="button" class="highlight-action-btn" data-ask-article="${art.id}">Tanya</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // =========================================================================
  // SVG Visual Builders (Rings, Sparkline, Segmented Activity Matrix)
  // =========================================================================
  function buildRingSvg(percent, colorClass) {
    const safePct = Math.max(0, Math.min(100, Math.round(percent)));
    const radius = 24;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (safePct / 100) * circumference;

    return `
      <div class="ring-wrap">
        <svg viewBox="0 0 60 60" aria-hidden="true">
          <circle class="ring-bg" cx="30" cy="30" r="${radius}"></circle>
          <circle class="ring-fg ${colorClass}" cx="30" cy="30" r="${radius}"
            stroke-dasharray="${circumference.toFixed(1)}"
            stroke-dashoffset="${offset.toFixed(1)}"></circle>
        </svg>
        <span class="ring-pct-text">${safePct}%</span>
      </div>
    `;
  }

  function buildSparklineSvg(dailyTrend) {
    const series =
      Array.isArray(dailyTrend) && dailyTrend.length >= 2
        ? dailyTrend
        : [
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 },
            { articles: 0, analyses: 0 }
          ];

    const width = 240;
    const height = 60;
    const padX = 6;
    const padTop = 8;
    const padBottom = 10;
    const usableH = height - padTop - padBottom;
    const stepX = (width - padX * 2) / (series.length - 1);

    const maxVal = Math.max(
      1,
      ...series.map((pt) => Math.max(Number(pt.articles) || 0, Number(pt.analyses) || 0))
    );

    const buildPath = (key) => {
      const coords = series.map((pt, i) => {
        const val = Number(pt[key]) || 0;
        const x = padX + i * stepX;
        const y = height - padBottom - (val / maxVal) * usableH;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
      });

      let d = `M ${coords[0].x} ${coords[0].y}`;
      for (let i = 1; i < coords.length; i += 1) {
        const prev = coords[i - 1];
        const curr = coords[i];
        const midX = Number(((prev.x + curr.x) / 2).toFixed(1));
        d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
      }
      return d;
    };

    const articlesPath = buildPath("articles");
    const analysesPath = buildPath("analyses");

    return `
      <svg class="sparkline-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-label="Tren 7 hari artikel dan analisis dari database">
        <line x1="${padX}" y1="${height - padBottom}" x2="${width - padX}" y2="${height - padBottom}" stroke="currentColor" stroke-opacity="0.12" stroke-width="1"></line>
        <path d="${articlesPath}" fill="none" stroke="#5b6bff" stroke-width="2.3" stroke-linecap="round"></path>
        <path d="${analysesPath}" fill="none" stroke="#f59e0b" stroke-width="1.9" stroke-linecap="round" opacity="0.88"></path>
      </svg>
    `;
  }

  function buildActivityMatrix(counts) {
    const maxVal = Math.max(1, ...counts.map((c) => c.value));
    const segmentsPerCol = 8;

    return `
      <div class="matrix-columns">
        ${counts
          .map((item) => {
            const filled = item.value === 0 ? 0 : Math.max(1, Math.round((item.value / maxVal) * segmentsPerCol));
            let segs = "";
            for (let i = segmentsPerCol; i >= 1; i -= 1) {
              const cls = i <= filled ? `matrix-seg filled-${item.tone}` : "matrix-seg";
              segs += `<div class="${cls}"></div>`;
            }
            return `<div class="matrix-col">${segs}<span class="matrix-col-label">${escapeHtml(item.label)}</span></div>`;
          })
          .join("")}
      </div>
    `;
  }

  // =========================================================================
  // Executive Morning Dashboard (Default View)
  // =========================================================================
  async function loadDashboard() {
    const container = document.getElementById("dashboardContent");

    let summary = null;
    let noticeMsg = "";
    let showLoginCta = false;

    if (state.user) {
      try {
        const res = await apiFetch("/dashboard/summary");
        summary = res.data;
        if (summary && summary.lastSyncedAt) {
          document.getElementById("lastSyncLabel").textContent = formatRelativeTime(summary.lastSyncedAt);
        }
      } catch (err) {
        noticeMsg = err.message;
      }
    } else {
      showLoginCta = true;
      noticeMsg = "Masuk untuk melihat metrik analisis Groq, simpanan pribadi, dan riwayat asisten Anda.";
    }

    if (state.articles.length === 0) {
      await loadArticles(1, true);
    }

    if (!summary && state.articlesError) {
      noticeMsg = "Database belum terhubung. Lengkapi POSTGRES_URL di file .env lalu muat ulang untuk menarik data live.";
    }

    const d = summary || {
      articlesToday: state.articles.length,
      totalArticles: state.articleMeta.total || state.articles.length,
      totalSources: state.sources.length || 2,
      totalAnalyses: 0,
      unreadBookmarks: 0,
      totalBookmarks: 0,
      totalCollections: 0,
      totalChatSessions: 0,
      lastSyncedAt: state.articleMeta.lastSyncedAt,
      sentimentBreakdown: { positive: 0, neutral: 0, negative: 0 },
      impactBreakdown: { high: 0, medium: 0, low: 0 },
      sourceBreakdown: [
        { name: "Dev.to", articleCount: 0, isActive: true },
        { name: "Hacker News", articleCount: 0, isActive: true }
      ],
      highImpactHighlights: []
    };

    const totalSent =
      d.sentimentBreakdown.positive + d.sentimentBreakdown.neutral + d.sentimentBreakdown.negative;
    const positivePct = totalSent > 0 ? Math.round((d.sentimentBreakdown.positive / totalSent) * 100) : 0;
    const totalImp =
      d.impactBreakdown.high + d.impactBreakdown.medium + d.impactBreakdown.low;
    const highImpactPct = totalImp > 0 ? Math.round((d.impactBreakdown.high / totalImp) * 100) : 0;
    const analyzedRatio =
      d.totalArticles > 0 ? Math.min(100, Math.round((d.totalAnalyses / d.totalArticles) * 100)) : 0;

    const totalActivity =
      d.totalArticles + d.totalAnalyses + d.totalBookmarks + d.totalChatSessions;

    const sentDenom = Math.max(1, totalSent);
    const barPct = (v) => `${Math.round((v / sentDenom) * 100)}%`;

    const previewItems =
      d.highImpactHighlights && d.highImpactHighlights.length > 0
        ? d.highImpactHighlights.map((h) => ({
            id: h.article ? h.article.id : null,
            title: h.article ? h.article.title : "Artikel IT",
            url: h.article ? h.article.url : "#",
            image_url: h.article ? h.article.image_url : null,
            sub: h.summary_id,
            badge: "HIGH IMPACT"
          }))
        : state.articles.slice(0, 4).map((a) => ({
            id: a.id,
            title: a.title,
            url: a.url,
            image_url: a.image_url || null,
            sub: a.summary || "Klik untuk membaca artikel lengkap atau jalankan analisis Groq.",
            badge: a.source ? a.source.name : "IT"
          }));

    const noticeHtml = noticeMsg
      ? `
        <div class="dash-notice">
          <span>${escapeHtml(noticeMsg)}</span>
          ${showLoginCta ? `<button type="button" class="btn-primary btn-sm" id="dashNoticeLoginBtn">Masuk / Daftar</button>` : ""}
        </div>
      `
      : "";

    container.innerHTML = `
      ${noticeHtml}

      <!-- Row 1: Balanced Hero KPI + Circular Rings -->
      <div class="dash-hero-row">
        <div class="hero-stat-header">
          <div class="hero-stat-kicker">
            <span>Total Berita IT</span>
            <button type="button" class="detail-link-btn" id="dashJumpFeedBtn">DETAIL &rsaquo;</button>
          </div>
          <div class="hero-big-number">${formatNumber(d.totalArticles)}</div>
          <div class="icon-stat-stack">
            <div class="icon-stat-row">
              <div class="stat-icon-box cobalt" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                </svg>
              </div>
              <div>
                <span class="stat-icon-label">Dianalisis Groq</span>
                <span class="stat-icon-value">${formatNumber(d.totalAnalyses)}</span>
              </div>
            </div>

            <div class="icon-stat-row">
              <div class="stat-icon-box sky" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z"></path>
                </svg>
              </div>
              <div>
                <span class="stat-icon-label">Belum Dibaca</span>
                <span class="stat-icon-value">${formatNumber(d.unreadBookmarks)}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="glass-card rings-card">
          <div class="ring-metric-row">
            ${buildRingSvg(positivePct, "cobalt")}
            <div>
              <span class="ring-info-value">${formatNumber(d.sentimentBreakdown.positive)}</span>
              <span class="ring-info-label">Berita Sentimen Positif</span>
            </div>
          </div>
          <div class="ring-metric-row">
            ${buildRingSvg(highImpactPct, "emerald")}
            <div>
              <span class="ring-info-value">${formatNumber(d.impactBreakdown.high)}</span>
              <span class="ring-info-label">Berita Dampak Tinggi</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Row 2: 3 Equal-Height Symmetrical Data Cards -->
      <div class="dash-metrics-row">
        <div class="glass-card metric-equal-card">
          <div>
            <div class="metric-card-title">Berita Hari Ini</div>
            <div class="metric-card-value-row">
              <span class="metric-card-value">${formatNumber(d.articlesToday)}</span>
              <span class="trend-up">&#9650; Aktif</span>
            </div>
            <div class="metric-card-sub">Dari ${formatNumber(d.totalSources)} sumber terhubung</div>
          </div>

          <div>
            <div class="mini-bar-item">
              <div class="mini-bar-top"><span>Positif</span><strong>${d.sentimentBreakdown.positive}</strong></div>
              <div class="mini-bar-track"><div class="mini-bar-fill emerald" style="width:${barPct(d.sentimentBreakdown.positive)}"></div></div>
            </div>
            <div class="mini-bar-item">
              <div class="mini-bar-top"><span>Netral</span><strong>${d.sentimentBreakdown.neutral}</strong></div>
              <div class="mini-bar-track"><div class="mini-bar-fill cobalt" style="width:${barPct(d.sentimentBreakdown.neutral)}"></div></div>
            </div>
            <div class="mini-bar-item">
              <div class="mini-bar-top"><span>Negatif</span><strong>${d.sentimentBreakdown.negative}</strong></div>
              <div class="mini-bar-track"><div class="mini-bar-fill coral" style="width:${barPct(d.sentimentBreakdown.negative)}"></div></div>
            </div>
          </div>
        </div>

        <div class="glass-card metric-equal-card">
          <div>
            <div class="metric-card-title">Total Aktivitas</div>
            <div class="metric-card-value-row">
              <span class="metric-card-value">${formatNumber(totalActivity)}</span>
              <span class="trend-up">&#9650; Live</span>
            </div>
            <div class="metric-card-sub">Artikel, analisis, simpanan, dan sesi chat</div>
          </div>
          ${buildActivityMatrix([
            { label: "ART", value: d.totalArticles, tone: "cobalt" },
            { label: "AI", value: d.totalAnalyses, tone: "sky" },
            { label: "SAVE", value: d.totalBookmarks, tone: "coral" },
            { label: "CHAT", value: d.totalChatSessions, tone: "cobalt" }
          ])}
        </div>

        <div class="glass-card metric-equal-card sparkline-card">
          <div>
            <div class="metric-card-title">Cakupan Analisis Groq (7 Hari)</div>
            <div class="metric-card-value-row">
              <span class="metric-card-value">${analyzedRatio}%</span>
            </div>
            <div class="metric-card-sub">${formatNumber(d.totalAnalyses)} dari ${formatNumber(d.totalArticles)} berita teranalisis</div>
          </div>
          ${buildSparklineSvg(d.dailyTrend)}
          <div class="source-table">
            ${d.sourceBreakdown
              .map(
                (src) => `
              <div class="source-table-row">
                <span class="source-table-name">${escapeHtml(src.name)}</span>
                <span class="source-table-count">${formatNumber(src.articleCount)}</span>
                <span class="status-tri ${src.isActive !== false ? "up" : "idle"}">${src.isActive !== false ? "&#9650;" : "&#9679;"}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      </div>

      <!-- Row 3: Full-Width Symmetrical News Preview -->
      <div class="glass-card dash-feed-card">
        <div class="section-head">
          <h3>${d.highImpactHighlights && d.highImpactHighlights.length > 0 ? "Sorotan Berdampak Tinggi" : "Cuplikan Berita Pagi Ini"}</h3>
          <button type="button" class="btn-text" id="dashSeeAllFeedBtn">Lihat Semua</button>
        </div>
        <div class="compact-feed-grid">
          ${
            previewItems.length > 0
              ? previewItems
                  .map(
                    (item) => `
                  <div class="compact-feed-item">
                    <div class="compact-feed-left">
                      <a class="compact-thumb" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(item.title)}">
                        ${buildMediaInnerHtml(item, "")}
                      </a>
                      <div style="min-width:0;">
                        <a class="compact-feed-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>
                        <span style="font-size:0.78rem;color:var(--ink-muted);display:block;">${escapeHtml(String(item.sub || "").slice(0, 96))}</span>
                      </div>
                    </div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;">
                      <span class="source-pill">${escapeHtml(item.badge)}</span>
                      ${item.id ? `<button type="button" class="btn-text" data-dash-ask="${item.id}">Tanya</button>` : ""}
                    </div>
                  </div>
                `
                  )
                  .join("")
              : `<p style="margin:0;font-size:0.84rem;color:var(--ink-muted);">Belum ada berita tersimpan. Klik Sinkronkan di kanan atas setelah database terhubung.</p>`
          }
        </div>
      </div>
    `;

    const loginNoticeBtn = document.getElementById("dashNoticeLoginBtn");
    if (loginNoticeBtn) {
      loginNoticeBtn.addEventListener("click", () => {
        setAuthMode("login");
        openModal("authModal");
      });
    }

    document.getElementById("dashJumpFeedBtn").addEventListener("click", () => switchView("feed"));
    document.getElementById("dashSeeAllFeedBtn").addEventListener("click", () => switchView("feed"));

    container.querySelectorAll("[data-dash-ask]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const artId = Number(btn.dataset.dashAsk);
        const found = previewItems.find((p) => p.id === artId);
        setChatArticleContext(artId, found ? found.title : `Artikel #${artId}`);
        openChatDrawer();
      });
    });
  }

  // =========================================================================
  // Feed & Articles
  // =========================================================================
  async function loadArticles(page = 1, silent = false) {
    const listEl = document.getElementById("articlesList");
    const bannerEl = document.getElementById("articleStatusBanner");
    if (!silent) {
      bannerEl.classList.add("hidden");
      listEl.innerHTML = `<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>`;
    }

    const q = document.getElementById("articleSearchInput").value.trim();
    const sourceId = document.getElementById("articleSourceFilter").value;
    const params = new URLSearchParams({ page: String(page), limit: "12" });
    if (q) params.set("q", q);
    if (sourceId) params.set("source_id", sourceId);

    try {
      const res = await apiFetch(`/articles?${params.toString()}`);
      state.articles = res.data || [];
      if (!q && !sourceId && page === 1) {
        state.highlightArticles = state.articles;
      }
      state.articleMeta = res.meta || { page: 1, totalPages: 1, total: 0, lastSyncedAt: null };
      state.articlesError = null;

      document.getElementById("lastSyncLabel").textContent = formatRelativeTime(
        state.articleMeta.lastSyncedAt
      );
      renderHighlightCarousel();
      renderArticles();
    } catch (err) {
      state.articlesError = err.message;
      document.getElementById("lastSyncLabel").textContent = "Menunggu DB";
      if (!silent) {
        listEl.innerHTML = `
          <div class="empty-state-box">
            <h3>Database belum terhubung</h3>
            <p>${escapeHtml(err.message)} — Pastikan POSTGRES_URL telah diisi di .env.</p>
            <button type="button" class="btn-soft" id="retryArticlesBtn">Coba Lagi</button>
          </div>
        `;
        document.getElementById("retryArticlesBtn").addEventListener("click", () => loadArticles(page));
      }
    }
  }

  function renderArticles() {
    const listEl = document.getElementById("articlesList");
    const { page, totalPages, total } = state.articleMeta;

    document.getElementById("pageIndicator").textContent = `Hal. ${page} / ${totalPages} (${total} berita)`;
    document.getElementById("prevPageBtn").disabled = page <= 1;
    document.getElementById("nextPageBtn").disabled = page >= totalPages;

    if (state.articles.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state-box">
          <h3>Belum ada berita ditemukan</h3>
          <p>Klik tombol Sinkronkan di bagian atas untuk menarik berita IT terbaru dari Dev.to dan Hacker News.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.articles
      .map((art) => {
        const sourceName = art.source ? art.source.name : "Sumber IT";
        const tagsHtml = Array.isArray(art.tags)
          ? art.tags.slice(0, 4).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join("")
          : "";

        const analysis = art.latest_analysis;
        const analysisPreview = analysis
          ? `
            <div class="inline-analysis-preview">
              <div class="badge-row">
                <span class="tone-badge tone-${escapeHtml(analysis.sentiment)}">Sentimen: ${escapeHtml(analysis.sentiment)}</span>
                <span class="tone-badge tone-${escapeHtml(analysis.impact_level)}">Dampak: ${escapeHtml(analysis.impact_level)}</span>
                <button type="button" class="btn-text" data-open-analysis="${analysis.id}">Detail Analisis</button>
              </div>
              <div>${escapeHtml(analysis.summary_id)}</div>
            </div>
          `
          : "";

        return `
          <article class="article-card">
            <a class="article-thumb" href="${escapeHtml(art.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(art.title)}">
              ${buildMediaInnerHtml(art, "")}
            </a>
            <div class="article-body">
              <div class="article-meta-row">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="source-pill">${escapeHtml(sourceName)}</span>
                  <span>${escapeHtml(art.author || "Kontributor")}</span>
                </div>
                <span class="mono-meta">${escapeHtml(formatRelativeTime(art.published_at))}</span>
              </div>
              <h2 class="article-title">
                <a href="${escapeHtml(art.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title)}</a>
              </h2>
              ${art.summary ? `<p class="article-summary">${escapeHtml(art.summary)}</p>` : ""}
              ${tagsHtml ? `<div class="tag-row">${tagsHtml}</div>` : ""}
              ${analysisPreview}
              <div class="article-actions">
                <button type="button" class="action-ghost" data-analyze-article="${art.id}">
                  ${analysis ? "Analisis Ulang" : "Analisis Groq"}
                </button>
                <button type="button" class="action-ghost" data-bookmark-article="${art.id}">
                  ${art.user_bookmark ? "Tersimpan" : "Simpan"}
                </button>
                <button type="button" class="action-ghost" data-ask-article="${art.id}">
                  Tanya Asisten
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function handleManualSync() {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menjalankan sinkronisasi manual.");
      setAuthMode("login");
      openModal("authModal");
      return;
    }

    const btn = document.getElementById("syncNowBtn");
    btn.disabled = true;

    try {
      const res = await apiFetch("/articles/sync", { method: "POST" });
      const added = res.data ? res.data.added : 0;
      showToast(`Sinkronisasi selesai: ${added} berita baru ditambahkan.`);
      await loadArticles(1);
      if (state.activeView === "dashboard") loadDashboard();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  // =========================================================================
  // Groq Analysis Action & Modal
  // =========================================================================
  async function handleAnalyzeArticle(articleId, buttonEl) {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menjalankan analisis Groq.");
      setAuthMode("login");
      openModal("authModal");
      return;
    }

    const originalText = buttonEl.textContent;
    buttonEl.disabled = true;
    buttonEl.textContent = "Menganalisis...";

    try {
      const res = await apiFetch("/analyses", {
        method: "POST",
        body: JSON.stringify({ article_id: Number(articleId) })
      });
      showToast("Analisis artikel selesai disimpan.");
      openAnalysisModal(res.data);
      await loadArticles(state.articleMeta.page, state.activeView !== "feed");
      if (state.activeView === "dashboard") loadDashboard();
    } catch (err) {
      showToast(err.message);
    } finally {
      buttonEl.disabled = false;
      buttonEl.textContent = originalText;
    }
  }

  async function openAnalysisById(analysisId) {
    try {
      const res = await apiFetch(`/analyses/${analysisId}`);
      openAnalysisModal(res.data);
    } catch (err) {
      showToast(err.message);
    }
  }

  function openAnalysisModal(analysis) {
    const body = document.getElementById("analysisModalBody");
    const points = Array.isArray(analysis.key_points) ? analysis.key_points : [];
    const articleTitle = analysis.article ? analysis.article.title : "Artikel IT";

    body.innerHTML = `
      <div class="stack-form">
        <p class="modal-article-preview">${escapeHtml(articleTitle)}</p>
        <div class="badge-row">
          <span class="tone-badge tone-${escapeHtml(analysis.sentiment)}">Sentimen: ${escapeHtml(analysis.sentiment)}</span>
          <span class="tone-badge tone-${escapeHtml(analysis.impact_level)}">Dampak: ${escapeHtml(analysis.impact_level)}</span>
          <span class="mono-meta">${escapeHtml(analysis.model_used || "groq")}</span>
        </div>
        <p style="margin:0;font-size:0.9rem;">${escapeHtml(analysis.summary_id)}</p>
        <div>
          <span class="topbar-eyebrow">POIN PENTING</span>
          <ul class="key-points-list">
            ${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}
          </ul>
        </div>
        <form id="analysisNoteForm" class="stack-form">
          <div class="field-group">
            <label for="analysisUserNote">Catatan Pribadi</label>
            <textarea id="analysisUserNote" rows="3" placeholder="Tambahkan catatan Anda...">${escapeHtml(analysis.user_note || "")}</textarea>
          </div>
          <div class="list-row-actions">
            <button type="submit" class="btn-primary btn-sm">Simpan Catatan</button>
            <button type="button" class="btn-soft btn-sm btn-danger-text" id="deleteAnalysisBtn">Hapus Analisis</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById("analysisNoteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const userNote = document.getElementById("analysisUserNote").value.trim();
        await apiFetch(`/analyses/${analysis.id}`, {
          method: "PUT",
          body: JSON.stringify({ user_note: userNote })
        });
        showToast("Catatan analisis diperbarui.");
        closeModal("analysisModal");
        loadArticles(state.articleMeta.page, state.activeView !== "feed");
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("deleteAnalysisBtn").addEventListener("click", async () => {
      try {
        await apiFetch(`/analyses/${analysis.id}`, { method: "DELETE" });
        showToast("Analisis dihapus.");
        closeModal("analysisModal");
        loadArticles(state.articleMeta.page, state.activeView !== "feed");
        if (state.activeView === "dashboard") loadDashboard();
      } catch (err) {
        showToast(err.message);
      }
    });

    openModal("analysisModal");
  }

  // =========================================================================
  // Bookmarks & Collections View
  // =========================================================================
  async function loadCollectionsData() {
    if (!state.user) return;
    try {
      const res = await apiFetch("/collections");
      state.collections = res.data || [];
      renderBookmarkCollectionDropdown();
    } catch (err) {
      state.collections = [];
    }
  }

  function renderBookmarkCollectionDropdown() {
    const sel = document.getElementById("bookmarkCollectionSelect");
    if (!sel) return;
    sel.innerHTML =
      `<option value="">Tanpa Koleksi</option>` +
      state.collections.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  }

  async function openBookmarkModal(articleId) {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menyimpan bookmark.");
      setAuthMode("login");
      openModal("authModal");
      return;
    }

    await loadCollectionsData();
    const article = state.articles.find((a) => a.id === Number(articleId));
    document.getElementById("bookmarkArticleId").value = String(articleId);
    document.getElementById("bookmarkArticleTitle").textContent = article
      ? article.title
      : `Artikel #${articleId}`;
    document.getElementById("bookmarkNoteInput").value = "";
    document.getElementById("bookmarkError").classList.add("hidden");
    openModal("bookmarkModal");
  }

  async function handleBookmarkSave(e) {
    e.preventDefault();
    const errEl = document.getElementById("bookmarkError");
    errEl.classList.add("hidden");

    const articleId = Number(document.getElementById("bookmarkArticleId").value);
    const colVal = document.getElementById("bookmarkCollectionSelect").value;
    const note = document.getElementById("bookmarkNoteInput").value.trim();

    try {
      await apiFetch("/bookmarks", {
        method: "POST",
        body: JSON.stringify({
          article_id: articleId,
          collection_id: colVal ? Number(colVal) : null,
          note: note || null
        })
      });
      closeModal("bookmarkModal");
      showToast("Artikel disimpan ke daftar bacaan.");
      loadArticles(state.articleMeta.page, state.activeView !== "feed");
      if (state.activeView === "dashboard") loadDashboard();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  }

  async function loadBookmarksView() {
    const container = document.getElementById("bookmarksContent");
    if (!state.user) {
      container.innerHTML = `
        <div class="empty-state-box">
          <h3>Masuk untuk mengelola Simpanan &amp; Koleksi</h3>
          <p>Kelompokkan artikel IT ke folder pribadi Anda dan pantau status bacaan.</p>
          <button type="button" class="btn-primary" id="bmLoginBtn">Masuk Sekarang</button>
        </div>
      `;
      document.getElementById("bmLoginBtn").addEventListener("click", () => {
        setAuthMode("login");
        openModal("authModal");
      });
      return;
    }

    container.innerHTML = `<div class="skeleton-card"></div>`;

    try {
      const params = new URLSearchParams();
      if (state.bookmarkQuery) params.set("q", state.bookmarkQuery);
      if (state.selectedCollectionId) params.set("collection_id", state.selectedCollectionId);
      if (state.bookmarkUnreadOnly) params.set("is_read", "false");

      const [colRes, bmRes] = await Promise.all([
        apiFetch("/collections"),
        apiFetch(`/bookmarks?${params.toString()}`)
      ]);

      state.collections = colRes.data || [];
      state.bookmarks = bmRes.data || [];
      renderBookmarkCollectionDropdown();

      const colListHtml =
        state.collections.length > 0
          ? state.collections
              .map(
                (col) => `
              <div class="list-row">
                <div class="list-row-top">
                  <button type="button" class="btn-text" style="padding:0;text-align:left;" data-filter-col="${col.id}">
                    ${escapeHtml(col.name)} (${col.bookmark_count})
                  </button>
                </div>
                ${col.description ? `<span style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(col.description)}</span>` : ""}
                <div class="list-row-actions">
                  <button type="button" class="action-ghost" data-rename-col="${col.id}">Ubah</button>
                  <button type="button" class="action-ghost btn-danger-text" data-del-col="${col.id}">Hapus</button>
                </div>
              </div>
            `
              )
              .join("")
          : `<p style="margin:0;font-size:0.82rem;color:var(--ink-muted);">Belum ada folder koleksi.</p>`;

      const bmListHtml =
        state.bookmarks.length > 0
          ? state.bookmarks
              .map(
                (bm) => `
              <div class="list-row">
                <div class="list-row-top">
                  <a href="${escapeHtml(bm.article.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;color:var(--ink-strong);text-decoration:none;font-size:0.9rem;">
                    ${escapeHtml(bm.article.title)}
                  </a>
                  <span class="tone-badge ${bm.is_read ? "tone-positive" : "tone-medium"}">
                    ${bm.is_read ? "Dibaca" : "Belum"}
                  </span>
                </div>
                <span class="mono-meta">
                  ${escapeHtml(bm.article.source ? bm.article.source.name : "IT")}
                  ${bm.collection ? ` · ${escapeHtml(bm.collection.name)}` : ""}
                </span>
                ${bm.note ? `<p style="margin:0;font-size:0.83rem;color:var(--ink-muted);">${escapeHtml(bm.note)}</p>` : ""}
                <div class="list-row-actions">
                  <button type="button" class="action-ghost" data-toggle-read="${bm.id}" data-read-state="${bm.is_read}">
                    ${bm.is_read ? "Tandai Belum" : "Tandai Dibaca"}
                  </button>
                  <button type="button" class="action-ghost" data-edit-bm-note="${bm.id}">Catatan</button>
                  <button type="button" class="action-ghost btn-danger-text" data-del-bm="${bm.id}">Hapus</button>
                </div>
              </div>
            `
              )
              .join("")
          : `<div class="empty-state-box"><h3>Belum ada bookmark</h3><p>Klik Simpan pada artikel di tab Berita.</p></div>`;

      container.innerHTML = `
        <div class="split-management">
          <div class="glass-card">
            <div class="section-head">
              <h3>Koleksi</h3>
              <button type="button" class="btn-text" id="clearColFilterBtn">Semua</button>
            </div>
            <form id="createCollectionForm" class="stack-form" style="margin-bottom:14px;">
              <input type="text" id="newColName" placeholder="Nama folder baru..." required>
              <input type="text" id="newColDesc" placeholder="Deskripsi singkat (opsional)">
              <button type="submit" class="btn-primary btn-sm">Tambah Koleksi</button>
            </form>
            <div class="item-list">${colListHtml}</div>
          </div>

          <div class="glass-card">
            <div class="section-head">
              <h3>Daftar Bookmark (${state.bookmarks.length})</h3>
            </div>
            <form id="bookmarkSearchForm" class="search-form" style="margin-bottom:14px;">
              <input type="search" id="bmSearchInput" value="${escapeHtml(state.bookmarkQuery)}" placeholder="Cari judul atau catatan..." style="flex:1 1 180px;">
              <button type="button" class="btn-soft btn-sm" id="toggleUnreadFilterBtn">
                ${state.bookmarkUnreadOnly ? "Semua" : "Belum Dibaca"}
              </button>
              <button type="submit" class="btn-primary btn-sm">Cari</button>
            </form>
            <div class="item-list">${bmListHtml}</div>
          </div>
        </div>
      `;

      document.getElementById("createCollectionForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await apiFetch("/collections", {
            method: "POST",
            body: JSON.stringify({
              name: document.getElementById("newColName").value.trim(),
              description: document.getElementById("newColDesc").value.trim() || null
            })
          });
          showToast("Koleksi dibuat.");
          loadBookmarksView();
        } catch (err) {
          showToast(err.message);
        }
      });

      document.getElementById("clearColFilterBtn").addEventListener("click", () => {
        state.selectedCollectionId = "";
        loadBookmarksView();
      });

      document.getElementById("bookmarkSearchForm").addEventListener("submit", (e) => {
        e.preventDefault();
        state.bookmarkQuery = document.getElementById("bmSearchInput").value.trim();
        loadBookmarksView();
      });

      document.getElementById("toggleUnreadFilterBtn").addEventListener("click", () => {
        state.bookmarkUnreadOnly = !state.bookmarkUnreadOnly;
        loadBookmarksView();
      });

      container.querySelectorAll("[data-filter-col]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.selectedCollectionId = btn.dataset.filterCol;
          loadBookmarksView();
        });
      });

      container.querySelectorAll("[data-rename-col]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const newName = prompt("Masukkan nama koleksi baru:");
          if (!newName || !newName.trim()) return;
          try {
            await apiFetch(`/collections/${btn.dataset.renameCol}`, {
              method: "PUT",
              body: JSON.stringify({ name: newName.trim() })
            });
            showToast("Nama koleksi diperbarui.");
            loadBookmarksView();
          } catch (err) {
            showToast(err.message);
          }
        });
      });

      container.querySelectorAll("[data-del-col]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/collections/${btn.dataset.delCol}`, { method: "DELETE" });
            if (state.selectedCollectionId === btn.dataset.delCol) state.selectedCollectionId = "";
            showToast("Koleksi dihapus.");
            loadBookmarksView();
          } catch (err) {
            showToast(err.message);
          }
        });
      });

      container.querySelectorAll("[data-toggle-read]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const nextState = btn.dataset.readState !== "true";
          try {
            await apiFetch(`/bookmarks/${btn.dataset.toggleRead}`, {
              method: "PUT",
              body: JSON.stringify({ is_read: nextState })
            });
            loadBookmarksView();
          } catch (err) {
            showToast(err.message);
          }
        });
      });

      container.querySelectorAll("[data-edit-bm-note]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const bm = state.bookmarks.find((b) => String(b.id) === btn.dataset.editBmNote);
          const nextNote = prompt("Ubah catatan pribadi:", bm && bm.note ? bm.note : "");
          if (nextNote === null) return;
          try {
            await apiFetch(`/bookmarks/${btn.dataset.editBmNote}`, {
              method: "PUT",
              body: JSON.stringify({ note: nextNote.trim() })
            });
            showToast("Catatan bookmark diperbarui.");
            loadBookmarksView();
          } catch (err) {
            showToast(err.message);
          }
        });
      });

      container.querySelectorAll("[data-del-bm]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/bookmarks/${btn.dataset.delBm}`, { method: "DELETE" });
            showToast("Bookmark dihapus.");
            loadBookmarksView();
          } catch (err) {
            showToast(err.message);
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="empty-state-box"><h3>Gagal memuat bookmark</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  // =========================================================================
  // Sources View
  // =========================================================================
  async function loadSourcesDropdown() {
    const sel = document.getElementById("articleSourceFilter");
    if (!state.user) {
      sel.innerHTML = `<option value="">Semua Sumber</option>`;
      return;
    }
    try {
      const res = await apiFetch("/sources");
      state.sources = res.data || [];
      sel.innerHTML =
        `<option value="">Semua Sumber</option>` +
        state.sources.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
    } catch (err) {
      // Ignore silent filter error.
    }
  }

  async function loadSourcesView(query = "") {
    const container = document.getElementById("sourcesContent");
    if (!state.user) {
      container.innerHTML = `
        <div class="empty-state-box">
          <h3>Masuk untuk mengelola Sumber &amp; RSS</h3>
          <p>Tambahkan feed RSS blog teknik favorit agar ikut disinkronkan setiap pagi.</p>
          <button type="button" class="btn-primary" id="srcLoginBtn">Masuk Sekarang</button>
        </div>
      `;
      document.getElementById("srcLoginBtn").addEventListener("click", () => {
        setAuthMode("login");
        openModal("authModal");
      });
      return;
    }

    container.innerHTML = `<div class="skeleton-card"></div>`;
    try {
      const qs = query ? `?q=${encodeURIComponent(query)}` : "";
      const res = await apiFetch(`/sources${qs}`);
      const sources = res.data || [];

      const rowsHtml = sources
        .map((src) => {
          const isOwned = src.user_id !== null;
          return `
            <div class="list-row">
              <div class="list-row-top">
                <div>
                  <strong style="color:var(--ink-strong);">${escapeHtml(src.name)}</strong>
                  <div class="mono-meta">${escapeHtml(src.type.toUpperCase())} · ${isOwned ? "Kustom Anda" : "Bawaan Sistem"}</div>
                </div>
                <span class="tone-badge ${src.is_active ? "tone-positive" : "tone-neutral"}">
                  ${src.is_active ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <div style="font-size:0.81rem;color:var(--ink-muted);word-break:break-all;">${escapeHtml(src.url)}</div>
              <div class="mono-meta">Sinkron terakhir: ${escapeHtml(formatRelativeTime(src.last_synced_at))}</div>
              ${
                isOwned
                  ? `
                <div class="list-row-actions">
                  <button type="button" class="action-ghost" data-toggle-source="${src.id}" data-active-state="${src.is_active}">
                    ${src.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <button type="button" class="action-ghost btn-danger-text" data-del-source="${src.id}">Hapus</button>
                </div>
              `
                  : ""
              }
            </div>
          `;
        })
        .join("");

      container.innerHTML = `
        <div class="glass-card" style="margin-bottom:16px;">
          <div class="section-head">
            <h3>Tambah RSS Feed Kustom</h3>
          </div>
          <form id="createSourceForm" class="search-form">
            <input type="text" id="newSourceName" placeholder="Nama sumber (mis. Go Blog)" required style="flex:1 1 170px;">
            <input type="url" id="newSourceUrl" placeholder="https://go.dev/blog/feed.atom" required style="flex:2 1 240px;">
            <select id="newSourceType" style="flex:0 1 130px;">
              <option value="rss">RSS / Atom</option>
              <option value="devto">Dev.to API</option>
              <option value="custom">Custom</option>
            </select>
            <button type="submit" class="btn-primary">Tambah</button>
          </form>
        </div>

        <div class="glass-card">
          <div class="section-head">
            <h3>Daftar Sumber (${sources.length})</h3>
          </div>
          <form id="sourceSearchForm" class="search-form" style="margin-bottom:14px;">
            <input type="search" id="sourceSearchInput" value="${escapeHtml(query)}" placeholder="Cari nama atau URL sumber..." style="flex:1;">
            <button type="submit" class="btn-soft btn-sm">Cari</button>
          </form>
          <div class="item-list">${rowsHtml}</div>
        </div>
      `;

      document.getElementById("createSourceForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await apiFetch("/sources", {
            method: "POST",
            body: JSON.stringify({
              name: document.getElementById("newSourceName").value.trim(),
              url: document.getElementById("newSourceUrl").value.trim(),
              type: document.getElementById("newSourceType").value
            })
          });
          showToast("Sumber berita kustom berhasil ditambahkan.");
          await loadSourcesDropdown();
          loadSourcesView();
        } catch (err) {
          showToast(err.message);
        }
      });

      document.getElementById("sourceSearchForm").addEventListener("submit", (e) => {
        e.preventDefault();
        loadSourcesView(document.getElementById("sourceSearchInput").value.trim());
      });

      container.querySelectorAll("[data-toggle-source]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const nextActive = btn.dataset.activeState !== "true";
          try {
            await apiFetch(`/sources/${btn.dataset.toggleSource}`, {
              method: "PUT",
              body: JSON.stringify({ is_active: nextActive })
            });
            showToast("Status sumber diperbarui.");
            loadSourcesView(query);
          } catch (err) {
            showToast(err.message);
          }
        });
      });

      container.querySelectorAll("[data-del-source]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/sources/${btn.dataset.delSource}`, { method: "DELETE" });
            showToast("Sumber berita dihapus.");
            await loadSourcesDropdown();
            loadSourcesView(query);
          } catch (err) {
            showToast(err.message);
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="empty-state-box"><h3>Gagal memuat sumber</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  // =========================================================================
  // PowerPoint Copilot-Style Groq Chatbot Sessions & Messaging
  // =========================================================================
  const COPILOT_FOLLOWUPS = [
    "Jelaskan lebih rinci",
    "Apa dampaknya untuk developer?",
    "Ada berita terkait lainnya?"
  ];

  function autoResizeChatInput() {
    const el = document.getElementById("chatInput");
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 120);
    el.style.height = `${Math.max(36, nextHeight)}px`;
    el.style.overflowY = el.scrollHeight > 120 ? "auto" : "hidden";
  }

  function setChatArticleContext(articleId, title) {
    state.chatFocusArticle = { id: articleId, title };
    document.getElementById("chatContextText").textContent = `Fokus: ${title.slice(0, 56)}`;
    document.getElementById("chatContextBar").classList.remove("hidden");
    const input = document.getElementById("chatInput");
    if (!input.value.trim()) {
      input.value = `Jelaskan inti dan dampak dari berita "${title}" secara singkat.`;
    }
    autoResizeChatInput();
    input.focus();
  }

  function clearChatArticleContext() {
    state.chatFocusArticle = null;
    document.getElementById("chatContextBar").classList.add("hidden");
  }

  function toggleHistoryDrawer(forceState) {
    const drawer = document.getElementById("chatHistoryDrawer");
    const btn = document.getElementById("toggleHistoryBtn");
    const nextOpen = typeof forceState === "boolean" ? forceState : drawer.classList.contains("hidden");
    drawer.classList.toggle("hidden", !nextOpen);
    btn.setAttribute("aria-expanded", String(nextOpen));
    if (nextOpen && state.user) {
      loadChatSessions(state.chatSearchQuery);
    }
  }

  function togglePromptPopover(forceState) {
    const pop = document.getElementById("promptPopover");
    const nextOpen = typeof forceState === "boolean" ? forceState : pop.classList.contains("hidden");
    pop.classList.toggle("hidden", !nextOpen);
  }

  async function loadChatSessions(query = "") {
    if (!state.user) {
      state.chatSessions = [];
      state.activeChatId = null;
      state.chatMessages = [];
      renderChatSessionSelect();
      renderChatMessages();
      return;
    }

    try {
      const qs = query ? `?q=${encodeURIComponent(query)}` : "";
      const res = await apiFetch(`/chats${qs}`);
      state.chatSessions = res.data || [];

      if (state.activeChatId && !state.chatSessions.some((s) => s.id === state.activeChatId)) {
        state.activeChatId = null;
      }
      if (!state.activeChatId && state.chatSessions.length > 0 && !query) {
        state.activeChatId = state.chatSessions[0].id;
      }

      renderChatSessionSelect();
      if (state.activeChatId && !query) {
        await loadChatSessionDetail(state.activeChatId);
      } else if (!state.activeChatId) {
        state.chatMessages = [];
        renderChatMessages();
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderChatSessionSelect() {
    const listEl = document.getElementById("chatHistoryList");
    const badgeEl = document.getElementById("activeSessionBadge");

    const active = state.chatSessions.find((s) => s.id === state.activeChatId);
    if (badgeEl) {
      badgeEl.textContent = active ? active.title : state.user ? "Obrolan baru" : "Masuk dulu";
    }

    if (!listEl) return;

    if (!state.user) {
      listEl.innerHTML = `<p class="mono-meta" style="margin:4px 6px;">Masuk terlebih dahulu untuk menyimpan riwayat obrolan.</p>`;
      return;
    }

    if (state.chatSessions.length === 0) {
      listEl.innerHTML = `<p class="mono-meta" style="margin:4px 6px;">Belum ada sesi obrolan tersimpan.</p>`;
      return;
    }

    listEl.innerHTML = state.chatSessions
      .map(
        (s) => `
        <div class="history-row ${s.id === state.activeChatId ? "active" : ""}">
          <button type="button" class="history-row-btn" data-select-session="${s.id}">
            <span class="history-row-title">${escapeHtml(s.title)}</span>
            <span class="history-row-meta">${s.message_count || 0} pesan</span>
          </button>
          <div class="history-row-actions">
            <button type="button" class="history-mini-btn" data-rename-session="${s.id}" title="Ganti judul" aria-label="Ganti judul sesi">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </button>
            <button type="button" class="history-mini-btn danger" data-delete-session="${s.id}" title="Hapus sesi" aria-label="Hapus sesi">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
              </svg>
            </button>
          </div>
        </div>
      `
      )
      .join("");
  }

  async function loadChatSessionDetail(sessionId) {
    try {
      const res = await apiFetch(`/chats/${sessionId}`);
      state.activeChatId = res.data.id;
      state.chatMessages = res.data.messages || [];
      renderChatSessionSelect();
      renderChatMessages();
    } catch (err) {
      showToast(err.message);
    }
  }

  function formatInlineMarkdown(raw) {
    let text = escapeHtml(raw);
    // Markdown links [label](https://...)
    text = text.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a class="md-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    // Inline code
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Bold (**text**)
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Italic (*text*)
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    return text;
  }

  function parseTableRow(line) {
    const cleaned = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return cleaned.split("|").map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    const trimmed = line.trim();
    return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed) && trimmed.includes("-");
  }

  function formatChatText(raw) {
    const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
    const blocks = [];
    let listType = null;

    const closeList = () => {
      if (listType) {
        blocks.push(listType === "ol" ? "</ol>" : "</ul>");
        listType = null;
      }
    };

    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();

      if (!trimmed) {
        closeList();
        continue;
      }

      // Horizontal rule (--- or ***)
      if (/^([-*_])\1{2,}$/.test(trimmed)) {
        closeList();
        blocks.push('<hr class="md-hr">');
        continue;
      }

      // Markdown table: header row + separator row
      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        closeList();
        const headers = parseTableRow(trimmed);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].trim().includes("|")) {
          bodyRows.push(parseTableRow(lines[i]));
          i += 1;
        }
        i -= 1;

        const thead = `<thead><tr>${headers
          .map((h) => `<th>${formatInlineMarkdown(h)}</th>`)
          .join("")}</tr></thead>`;
        const tbody = `<tbody>${bodyRows
          .map(
            (row) =>
              `<tr>${row
                .map((cell) => `<td>${formatInlineMarkdown(cell)}</td>`)
                .join("")}</tr>`
          )
          .join("")}</tbody>`;
        blocks.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
        continue;
      }

      // Headings (# to ####)
      const headingMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
      if (headingMatch) {
        closeList();
        blocks.push(`<h4 class="md-heading">${formatInlineMarkdown(headingMatch[1])}</h4>`);
        continue;
      }

      // Blockquote (> ...)
      const quoteMatch = trimmed.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        closeList();
        blocks.push(`<blockquote class="md-quote">${formatInlineMarkdown(quoteMatch[1])}</blockquote>`);
        continue;
      }

      // Unordered list (- , * , • )
      const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ulMatch) {
        if (listType !== "ul") {
          closeList();
          blocks.push('<ul class="md-list">');
          listType = "ul";
        }
        blocks.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
        continue;
      }

      // Ordered list (1. )
      const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (olMatch) {
        if (listType !== "ol") {
          closeList();
          blocks.push('<ol class="md-list">');
          listType = "ol";
        }
        blocks.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      blocks.push(`<p class="md-p">${formatInlineMarkdown(trimmed)}</p>`);
    }

    closeList();
    return blocks.join("");
  }

  function buildEmptyChatMarkup() {
    const greetingName = state.user ? `Halo, ${escapeHtml(state.user.nama)}` : "Selamat pagi";
    return `
      <div class="copilot-welcome" id="chatEmptyState">
        <div class="copilot-greeting-head">
          <span class="copilot-emblem" aria-hidden="true"></span>
          <h3 class="copilot-greeting-title">${greetingName}</h3>
          <p class="copilot-greeting-sub">
            Tanyakan ringkasan berita IT hari ini, penjelasan istilah teknis, atau pilih aksi cepat di bawah.
          </p>
        </div>
        <div class="copilot-prompt-grid">
          <button type="button" class="copilot-prompt-card" data-prompt="Rangkum 3 berita IT paling menarik pagi ini dalam poin singkat.">
            <span class="prompt-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>
              </svg>
            </span>
            <span class="prompt-card-text">
              <strong>Briefing 3 berita utama</strong>
              <span>Rangkum berita IT paling menarik pagi ini</span>
            </span>
          </button>

          <button type="button" class="copilot-prompt-card" data-prompt="Topik AI atau pengembangan web apa yang paling menonjol dari berita terbaru?">
            <span class="prompt-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
              </svg>
            </span>
            <span class="prompt-card-text">
              <strong>Radar tren AI &amp; Web Dev</strong>
              <span>Topik teknologi paling menonjol di feed</span>
            </span>
          </button>

          <button type="button" class="copilot-prompt-card" data-prompt="Saya punya waktu 5 menit. Pilih 2 artikel paling relevan untuk mahasiswa software engineering.">
            <span class="prompt-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline>
              </svg>
            </span>
            <span class="prompt-card-text">
              <strong>Pilihan bacaan 5 menit</strong>
              <span>2 artikel prioritas sebelum beraktivitas</span>
            </span>
          </button>

          <button type="button" class="copilot-prompt-card" data-prompt="Bandingkan peluang positif dan isu risiko teknis dari berita IT terbaru hari ini.">
            <span class="prompt-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3v18"></path><path d="M5 9l7-6 7 6"></path><path d="M5 15l7 6 7-6"></path>
              </svg>
            </span>
            <span class="prompt-card-text">
              <strong>Bandingkan peluang &amp; risiko</strong>
              <span>Sudut pandang seimbang dari berita terbaru</span>
            </span>
          </button>
        </div>
      </div>
    `;
  }

  function renderChatMessages() {
    const container = document.getElementById("chatMessages");
    if ((!state.chatMessages || state.chatMessages.length === 0) && !state.chatThinking) {
      container.innerHTML = buildEmptyChatMarkup();
      bindQuickPrompts();
      return;
    }

    const lastAssistantIdx = state.chatMessages.reduce(
      (last, msg, idx) => (msg.sender === "assistant" ? idx : last),
      -1
    );

    let html = state.chatMessages
      .map((msg, idx) => {
        if (msg.sender === "user") {
          return `
            <div class="msg-user-wrap">
              <div class="msg-bubble user">${formatChatText(msg.content)}</div>
            </div>
          `;
        }

        const refs =
          Array.isArray(msg.referencedArticles) && msg.referencedArticles.length > 0
            ? `<div class="citation-list">${msg.referencedArticles
                .map(
                  (r, rIdx) => `
                  <a class="citation-chip" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(r.title)}">
                    <span class="citation-num">[${rIdx + 1}]</span>
                    <span class="citation-title">${escapeHtml(r.title)}</span>
                  </a>
                `
                )
                .join("")}</div>`
            : "";

        const followups =
          idx === lastAssistantIdx && !state.chatThinking
            ? `<div class="followup-row">${COPILOT_FOLLOWUPS.map(
                (q) => `<button type="button" class="followup-chip" data-followup="${escapeHtml(q)}">${escapeHtml(q)}</button>`
              ).join("")}</div>`
            : "";

        return `
          <div class="msg-copilot">
            <div class="msg-copilot-head">
              <span class="msg-copilot-brand">
                <span class="copilot-mini-ring" aria-hidden="true"></span>
                <span>MorningTech AI</span>
              </span>
              <button type="button" class="msg-copy-btn" data-copy-idx="${idx}">Salin</button>
            </div>
            <div class="msg-copilot-body">${formatChatText(msg.content)}</div>
            ${refs}
          </div>
          ${followups}
        `;
      })
      .join("");

    if (state.chatThinking) {
      html += `
        <div class="copilot-thinking" aria-label="Asisten sedang menyusun jawaban">
          <div class="thinking-label">
            <span class="copilot-mini-ring" aria-hidden="true"></span>
            <span>Membaca berita IT terbaru...</span>
          </div>
          <div class="thinking-bar"></div>
          <div class="thinking-bar short"></div>
        </div>
      `;
    }

    container.innerHTML = html;
    container.scrollTop = container.scrollHeight;
  }

  async function ensureActiveChatSession() {
    if (state.activeChatId) return state.activeChatId;
    const res = await apiFetch("/chats", {
      method: "POST",
      body: JSON.stringify({ title: "Briefing Pagi" })
    });
    state.activeChatId = res.data.id;
    state.chatSessions.unshift({ ...res.data, message_count: 0 });
    renderChatSessionSelect();
    return state.activeChatId;
  }

  async function sendChatPrompt(text) {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menggunakan Asisten.");
      setAuthMode("login");
      openModal("authModal");
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    togglePromptPopover(false);
    toggleHistoryDrawer(false);

    const sendBtn = document.getElementById("chatSendBtn");
    const input = document.getElementById("chatInput");
    sendBtn.disabled = true;

    try {
      const sessionId = await ensureActiveChatSession();
      const focusId = state.chatFocusArticle ? state.chatFocusArticle.id : null;

      state.chatMessages.push({ sender: "user", content: trimmed });
      state.chatThinking = true;
      renderChatMessages();
      input.value = "";
      autoResizeChatInput();

      const res = await apiFetch(`/chats/${sessionId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: trimmed, article_id: focusId })
      });

      clearChatArticleContext();
      state.chatThinking = false;
      const assistantMessage = {
        ...res.data.assistantMessage,
        referencedArticles: res.data.referencedArticles || []
      };

      state.chatMessages.pop();
      state.chatMessages.push(res.data.userMessage, assistantMessage);
      renderChatMessages();
      await loadChatSessions(state.chatSearchQuery);
    } catch (err) {
      state.chatThinking = false;
      state.chatMessages.pop();
      renderChatMessages();
      showToast(err.message);
    } finally {
      sendBtn.disabled = false;
    }
  }

  function bindQuickPrompts() {
    document.querySelectorAll(".copilot-prompt-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        sendChatPrompt(btn.dataset.prompt || btn.textContent);
      });
    });
  }

  async function refreshUserScopedData() {
    await Promise.all([loadSourcesDropdown(), loadCollectionsData(), loadChatSessions()]);
    await loadArticles(1, state.activeView !== "feed");
    if (state.activeView === "dashboard") loadDashboard();
    if (state.activeView === "bookmarks") loadBookmarksView();
    if (state.activeView === "sources") loadSourcesView();
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.mobileView));
    });

    document.getElementById("copilotFabBtn").addEventListener("click", toggleCopilotPane);
    document.getElementById("railCopilotBtn").addEventListener("click", toggleCopilotPane);
    document.getElementById("closeChatDrawerBtn").addEventListener("click", closeChatDrawer);
    document.getElementById("drawerScrim").addEventListener("click", closeChatDrawer);

    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      applyTheme(current === "dark" ? "light" : "dark");
    });

    document.getElementById("photoToggleBtn").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-photo");
      const next = current === "map" ? "photo" : "map";
      applyPhoto(next);
      showToast(next === "map" ? "Latar Peta Dunia Vektor aktif." : "Latar Foto Peta Dunia aktif.");
    });

    const triggerAuth = () => {
      if (state.user) {
        handleLogout();
      } else {
        setAuthMode("login");
        openModal("authModal");
      }
    };

    document.getElementById("authTriggerBtn").addEventListener("click", triggerAuth);
    document.getElementById("railAuthBtn").addEventListener("click", triggerAuth);

    document.querySelectorAll(".auth-tab").forEach((tab) => {
      tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.classList.add("hidden");
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeChatDrawer();
        document.querySelectorAll(".modal-overlay").forEach((m) => m.classList.add("hidden"));
      }
    });

    document.getElementById("authForm").addEventListener("submit", handleAuthSubmit);
    document.getElementById("bookmarkForm").addEventListener("submit", handleBookmarkSave);
    document.getElementById("syncNowBtn").addEventListener("click", handleManualSync);

    document.getElementById("articleSearchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      loadArticles(1);
    });
    document.getElementById("articleSourceFilter").addEventListener("change", () => loadArticles(1));

    document.getElementById("prevPageBtn").addEventListener("click", () => {
      if (state.articleMeta.page > 1) loadArticles(state.articleMeta.page - 1);
    });
    document.getElementById("nextPageBtn").addEventListener("click", () => {
      if (state.articleMeta.page < state.articleMeta.totalPages) {
        loadArticles(state.articleMeta.page + 1);
      }
    });

    const handleArticleCardClick = (e) => {
      const analyzeBtn = e.target.closest("[data-analyze-article]");
      if (analyzeBtn) {
        handleAnalyzeArticle(analyzeBtn.dataset.analyzeArticle, analyzeBtn);
        return;
      }

      const openAnalysisBtn = e.target.closest("[data-open-analysis]");
      if (openAnalysisBtn) {
        openAnalysisById(openAnalysisBtn.dataset.openAnalysis);
        return;
      }

      const bookmarkBtn = e.target.closest("[data-bookmark-article]");
      if (bookmarkBtn) {
        openBookmarkModal(bookmarkBtn.dataset.bookmarkArticle);
        return;
      }

      const askBtn = e.target.closest("[data-ask-article]");
      if (askBtn) {
        const artId = Number(askBtn.dataset.askArticle);
        const article =
          state.articles.find((a) => a.id === artId) ||
          state.highlightArticles.find((a) => a.id === artId);
        setChatArticleContext(artId, article ? article.title : `Artikel #${artId}`);
        openChatDrawer();
      }
    };

    document.getElementById("articlesList").addEventListener("click", handleArticleCardClick);
    document.getElementById("highlightTrack").addEventListener("click", handleArticleCardClick);

    document.getElementById("carouselPrevBtn").addEventListener("click", () => {
      document.getElementById("highlightTrack").scrollBy({ left: -320, behavior: "smooth" });
    });
    document.getElementById("carouselNextBtn").addEventListener("click", () => {
      document.getElementById("highlightTrack").scrollBy({ left: 320, behavior: "smooth" });
    });

    // Global capture listener replacing broken external thumbnails with clean monogram fallback
    document.addEventListener(
      "error",
      (e) => {
        const target = e.target;
        if (target && target.tagName === "IMG" && target.dataset.fallbackUrl !== undefined) {
          const wrapper = target.parentElement;
          if (wrapper) {
            const temp = document.createElement("div");
            temp.innerHTML = buildFallbackHtml(
              target.dataset.fallbackSource || "IT",
              target.dataset.fallbackUrl || ""
            );
            wrapper.replaceChild(temp.firstElementChild, target);
          }
        }
      },
      true
    );

    document.getElementById("newChatBtn").addEventListener("click", async () => {
      if (!state.user) {
        setAuthMode("login");
        openModal("authModal");
        return;
      }
      try {
        const res = await apiFetch("/chats", {
          method: "POST",
          body: JSON.stringify({ title: "Briefing Pagi" })
        });
        state.activeChatId = res.data.id;
        state.chatMessages = [];
        toggleHistoryDrawer(false);
        await loadChatSessions("");
        showToast("Obrolan baru dimulai.");
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("toggleHistoryBtn").addEventListener("click", () => toggleHistoryDrawer());
    document.getElementById("closeHistoryBtn").addEventListener("click", () => toggleHistoryDrawer(false));

    document.getElementById("promptGalleryBtn").addEventListener("click", () => togglePromptPopover());
    document.getElementById("closePromptPopoverBtn").addEventListener("click", () => togglePromptPopover(false));

    document.querySelectorAll(".popover-prompt-item").forEach((btn) => {
      btn.addEventListener("click", () => sendChatPrompt(btn.dataset.prompt || ""));
    });

    document.getElementById("chatHistoryList").addEventListener("click", async (e) => {
      const selectBtn = e.target.closest("[data-select-session]");
      if (selectBtn) {
        const id = Number(selectBtn.dataset.selectSession);
        await loadChatSessionDetail(id);
        toggleHistoryDrawer(false);
        return;
      }

      const renameBtn = e.target.closest("[data-rename-session]");
      if (renameBtn) {
        const id = Number(renameBtn.dataset.renameSession);
        const current = state.chatSessions.find((s) => s.id === id);
        const nextTitle = prompt("Judul baru obrolan:", current ? current.title : "");
        if (!nextTitle || !nextTitle.trim()) return;
        try {
          await apiFetch(`/chats/${id}`, {
            method: "PUT",
            body: JSON.stringify({ title: nextTitle.trim() })
          });
          showToast("Judul obrolan diperbarui.");
          loadChatSessions(state.chatSearchQuery);
        } catch (err) {
          showToast(err.message);
        }
        return;
      }

      const delBtn = e.target.closest("[data-delete-session]");
      if (delBtn) {
        const id = Number(delBtn.dataset.deleteSession);
        try {
          await apiFetch(`/chats/${id}`, { method: "DELETE" });
          if (state.activeChatId === id) {
            state.activeChatId = null;
            state.chatMessages = [];
          }
          showToast("Sesi obrolan dihapus.");
          loadChatSessions(state.chatSearchQuery);
        } catch (err) {
          showToast(err.message);
        }
      }
    });

    document.getElementById("chatMessages").addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-copy-idx]");
      if (copyBtn) {
        const msg = state.chatMessages[Number(copyBtn.dataset.copyIdx)];
        if (msg && navigator.clipboard) {
          try {
            await navigator.clipboard.writeText(msg.content);
            showToast("Jawaban asisten disalin.");
          } catch (err) {
            showToast("Gagal menyalin teks.");
          }
        }
        return;
      }

      const followupBtn = e.target.closest("[data-followup]");
      if (followupBtn) {
        sendChatPrompt(followupBtn.dataset.followup || "");
      }
    });

    let searchDebounce;
    document.getElementById("chatSearchInput").addEventListener("input", (e) => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        state.chatSearchQuery = e.target.value.trim();
        loadChatSessions(state.chatSearchQuery);
      }, 280);
    });

    document.getElementById("clearChatContextBtn").addEventListener("click", clearChatArticleContext);

    document.getElementById("chatComposerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      sendChatPrompt(document.getElementById("chatInput").value);
    });

    document.getElementById("chatInput").addEventListener("input", autoResizeChatInput);

    document.getElementById("chatInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendChatPrompt(document.getElementById("chatInput").value);
      }
    });

    bindQuickPrompts();
  }

  // Boot
  initAppearance();
  renderAuthState();
  bindEvents();
  renderChatSessionSelect();
  renderChatMessages();
  if (state.user) {
    refreshUserScopedData();
  } else {
    loadDashboard();
  }
})();
