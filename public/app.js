(function () {
  "use strict";

  const STORAGE_KEYS = {
    accessToken: "mt_access_token",
    refreshToken: "mt_refresh_token",
    user: "mt_user",
    theme: "mt_theme",
    photo: "mt_photo"
  };

  const state = {
    user: loadJson(STORAGE_KEYS.user),
    accessToken: localStorage.getItem(STORAGE_KEYS.accessToken) || "",
    refreshToken: localStorage.getItem(STORAGE_KEYS.refreshToken) || "",
    activeView: "feed",
    authMode: "login",
    articles: [],
    articleMeta: { page: 1, totalPages: 1, total: 0, lastSyncedAt: null },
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
    chatSearchQuery: ""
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

  function formatRelativeTime(isoDate) {
    if (!isoDate) return "Belum pernah";
    const diffMs = Date.now() - new Date(isoDate).getTime();
    const minutes = Math.max(0, Math.floor(diffMs / 60000));
    if (minutes < 1) return "Baru saja";
    if (minutes < 60) return `${minutes} menit lalu`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} jam lalu`;
    const days = Math.floor(hours / 24);
    return `${days} hari lalu`;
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

    renderAuthButton();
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
  // Theme, Real Photo Switcher & Header State
  // =========================================================================
  function initAppearance() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || "light";
    const savedPhoto = localStorage.getItem(STORAGE_KEYS.photo) || "arch";
    applyTheme(savedTheme);
    applyPhoto(savedPhoto);

    const todayLabel = new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(new Date());
    document.getElementById("greetingDateTag").textContent = `[${todayLabel.toUpperCase()}]`;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    document.getElementById("themeToggleBtn").textContent = theme === "dark" ? "Terang" : "Gelap";
  }

  function applyPhoto(photo) {
    document.documentElement.setAttribute("data-photo", photo);
    localStorage.setItem(STORAGE_KEYS.photo, photo);
    document.getElementById("photoToggleBtn").textContent = photo === "arch" ? "Latar 1" : "Latar 2";
  }

  function renderAuthButton() {
    const btn = document.getElementById("authTriggerBtn");
    if (state.user) {
      btn.textContent = `${state.user.nama} · Keluar`;
    } else {
      btn.textContent = "Masuk";
    }
  }

  // =========================================================================
  // Navigation & Responsive Drawer
  // =========================================================================
  const VIEW_META = {
    feed: {
      heading: "Berita IT Terbaru",
      subtitle: "Kumpulan artikel teknologi terkini dari Dev.to, Hacker News, dan RSS pilihan Anda."
    },
    dashboard: {
      heading: "Ringkasan Pagi",
      subtitle: "Metrik nyata dari database PostgreSQL: berita masuk, sentimen analisis Groq, dan bacaan tersimpan."
    },
    bookmarks: {
      heading: "Simpanan & Koleksi",
      subtitle: "Kelola folder bacaan pribadi, catatan singkat, dan status artikel yang sudah dibaca."
    },
    sources: {
      heading: "Sumber Berita & RSS",
      subtitle: "Pantau sumber bawaan serta tambahkan RSS feed blog teknik favorit Anda."
    }
  };

  function switchView(viewName) {
    document.body.classList.remove("mobile-chat-active");
    closeChatDrawer();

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
    document.querySelectorAll(".nav-pill").forEach((el) => {
      el.classList.toggle("active", el.dataset.view === viewName);
    });
    updateMobileNav(viewName);

    const meta = VIEW_META[viewName] || VIEW_META.feed;
    document.getElementById("viewHeading").textContent = meta.heading;
    document.getElementById("viewSubtitle").textContent = meta.subtitle;

    if (viewName === "dashboard") loadDashboard();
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
    document.getElementById("chatPanel").classList.add("drawer-open");
    document.getElementById("drawerScrim").classList.remove("hidden");
  }

  function closeChatDrawer() {
    document.getElementById("chatPanel").classList.remove("drawer-open");
    document.getElementById("drawerScrim").classList.add("hidden");
  }

  // =========================================================================
  // Auth Modal
  // =========================================================================
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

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
      // Clear local tokens even if server token already expired.
    }
    setAuthSession({});
    state.chatSessions = [];
    state.activeChatId = null;
    state.chatMessages = [];
    renderChatSessionSelect();
    renderChatMessages();
    showToast("Anda telah keluar dari akun.");
    loadArticles(1);
    if (state.activeView !== "feed") switchView(state.activeView);
  }

  // =========================================================================
  // Feed & Articles
  // =========================================================================
  async function loadArticles(page = 1) {
    const listEl = document.getElementById("articlesList");
    const bannerEl = document.getElementById("articleStatusBanner");
    bannerEl.classList.add("hidden");
    listEl.innerHTML = `<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>`;

    const q = document.getElementById("articleSearchInput").value.trim();
    const sourceId = document.getElementById("articleSourceFilter").value;
    const params = new URLSearchParams({ page: String(page), limit: "12" });
    if (q) params.set("q", q);
    if (sourceId) params.set("source_id", sourceId);

    try {
      const res = await apiFetch(`/articles?${params.toString()}`);
      state.articles = res.data || [];
      state.articleMeta = res.meta || { page: 1, totalPages: 1, total: 0, lastSyncedAt: null };

      document.getElementById("lastSyncLabel").textContent = formatRelativeTime(
        state.articleMeta.lastSyncedAt
      );
      renderArticles();
    } catch (err) {
      listEl.innerHTML = `
        <div class="empty-state-box">
          <h3>Gagal memuat daftar berita</h3>
          <p>${escapeHtml(err.message)}</p>
          <button type="button" class="btn-outline" id="retryArticlesBtn">Muat Ulang</button>
        </div>
      `;
      document.getElementById("retryArticlesBtn").addEventListener("click", () => loadArticles(page));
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
          <h3>Belum ada berita yang cocok</h3>
          <p>Tekan Sinkronkan Berita untuk menarik artikel terbaru dari Dev.to dan Hacker News.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.articles
      .map((art, idx) => {
        const numberTag = `[${String(idx + 1).padStart(2, "0")}/${String(state.articles.length).padStart(2, "0")}]`;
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
                <button type="button" class="btn-link" data-open-analysis="${analysis.id}">Lihat Detail</button>
              </div>
              <div>${escapeHtml(analysis.summary_id)}</div>
            </div>
          `
          : "";

        const bookmarkLabel = art.user_bookmark ? "Tersimpan" : "Simpan";

        return `
          <article class="article-card">
            <div class="article-meta-row">
              <span><span class="article-index">${numberTag}</span> · ${escapeHtml(sourceName)} · ${escapeHtml(art.author || "Kontributor")}</span>
              <span>${escapeHtml(formatRelativeTime(art.published_at))}</span>
            </div>
            <h2 class="article-title">
              <a href="${escapeHtml(art.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title)}</a>
            </h2>
            ${art.summary ? `<p class="article-summary">${escapeHtml(art.summary)}</p>` : ""}
            ${tagsHtml ? `<div class="tag-row">${tagsHtml}</div>` : ""}
            ${analysisPreview}
            <div class="article-actions">
              <button type="button" class="btn-outline btn-sm" data-analyze-article="${art.id}">
                ${analysis ? "Analisis Ulang" : "Analisis Groq"}
              </button>
              <button type="button" class="btn-outline btn-sm" data-bookmark-article="${art.id}">
                ${bookmarkLabel}
              </button>
              <button type="button" class="btn-outline btn-sm" data-ask-article="${art.id}">
                Tanya Asisten
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function handleManualSync() {
    if (!state.user) {
      showToast("Silakan masuk terlebih dahulu untuk menjalankan sinkronisasi manual.");
      openModal("authModal");
      return;
    }

    const btn = document.getElementById("syncNowBtn");
    btn.disabled = true;
    btn.textContent = "Menyinkronkan...";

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
      btn.textContent = "Sinkronkan Berita";
    }
  }

  // =========================================================================
  // Groq Analysis Action & Modal
  // =========================================================================
  async function handleAnalyzeArticle(articleId, buttonEl) {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menjalankan analisis Groq.");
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
      await loadArticles(state.articleMeta.page);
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
          <span class="mono-label">MODEL: ${escapeHtml(analysis.model_used || "groq")}</span>
        </div>
        <p style="margin:0;">${escapeHtml(analysis.summary_id)}</p>
        <div>
          <span class="mono-label">POIN PENTING</span>
          <ul class="key-points-list">
            ${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}
          </ul>
        </div>
        <form id="analysisNoteForm" class="stack-form">
          <div class="field-group">
            <label for="analysisUserNote">Catatan Pribadi</label>
            <textarea id="analysisUserNote" rows="3" placeholder="Tambahkan catatan Anda untuk artikel ini...">${escapeHtml(analysis.user_note || "")}</textarea>
          </div>
          <div class="list-row-actions">
            <button type="submit" class="btn-accent btn-sm">Simpan Catatan</button>
            <button type="button" class="btn-outline btn-sm btn-danger-text" id="deleteAnalysisBtn">Hapus Analisis</button>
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
        loadArticles(state.articleMeta.page);
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("deleteAnalysisBtn").addEventListener("click", async () => {
      try {
        await apiFetch(`/analyses/${analysis.id}`, { method: "DELETE" });
        showToast("Analisis dihapus.");
        closeModal("analysisModal");
        loadArticles(state.articleMeta.page);
        if (state.activeView === "dashboard") loadDashboard();
      } catch (err) {
        showToast(err.message);
      }
    });

    openModal("analysisModal");
  }

  // =========================================================================
  // Dashboard View
  // =========================================================================
  async function loadDashboard() {
    const container = document.getElementById("dashboardContent");
    if (!state.user) {
      container.innerHTML = `
        <div class="empty-state-box">
          <h3>Masuk untuk melihat Dashboard Pagi</h3>
          <p>Ringkasan berita hari ini, distribusi sentimen analisis Groq, dan status bacaan pribadi tampil setelah Anda masuk.</p>
          <button type="button" class="btn-solid-ink" id="dashLoginBtn">Masuk Sekarang</button>
        </div>
      `;
      document.getElementById("dashLoginBtn").addEventListener("click", () => openModal("authModal"));
      return;
    }

    container.innerHTML = `<div class="skeleton-card"></div>`;
    try {
      const res = await apiFetch("/dashboard/summary");
      const d = res.data;
      const totalSent =
        d.sentimentBreakdown.positive + d.sentimentBreakdown.neutral + d.sentimentBreakdown.negative || 1;
      const totalImp =
        d.impactBreakdown.high + d.impactBreakdown.medium + d.impactBreakdown.low || 1;
      const maxSourceCount = Math.max(
        1,
        ...d.sourceBreakdown.map((s) => s.articleCount || 0)
      );

      const pct = (val, total) => `${Math.round((val / total) * 100)}%`;

      const highlightsHtml =
        d.highImpactHighlights && d.highImpactHighlights.length > 0
          ? d.highImpactHighlights
              .map(
                (item) => `
              <div class="list-row">
                <div class="list-row-top">
                  <strong>${escapeHtml(item.article ? item.article.title : "Artikel")}</strong>
                  <span class="tone-badge tone-high">HIGH</span>
                </div>
                <p style="margin:0;font-size:0.86rem;color:var(--ink-muted);">${escapeHtml(item.summary_id)}</p>
                <div class="list-row-actions">
                  ${item.article ? `<a class="btn-outline btn-sm" href="${escapeHtml(item.article.url)}" target="_blank" rel="noopener noreferrer">Buka Artikel</a>` : ""}
                  ${item.article ? `<button type="button" class="btn-outline btn-sm" data-dash-ask="${item.article.id}">Tanya Asisten</button>` : ""}
                </div>
              </div>
            `
              )
              .join("")
          : `<p style="margin:0;color:var(--ink-muted);font-size:0.86rem;">Belum ada artikel ber-dampak tinggi. Jalankan Analisis Groq pada berita di tab Berita.</p>`;

      container.innerHTML = `
        <div class="metrics-grid">
          <div class="metric-tile">
            <span class="metric-label">Berita Hari Ini</span>
            <span class="metric-value accent">${d.articlesToday}</span>
          </div>
          <div class="metric-tile">
            <span class="metric-label">Dianalisis Groq</span>
            <span class="metric-value">${d.totalAnalyses}</span>
          </div>
          <div class="metric-tile">
            <span class="metric-label">Belum Dibaca</span>
            <span class="metric-value">${d.unreadBookmarks}</span>
          </div>
          <div class="metric-tile">
            <span class="metric-label">Total Sumber</span>
            <span class="metric-value">${d.totalSources}</span>
          </div>
        </div>

        <div class="dashboard-panels">
          <div class="panel-card">
            <h3>Sebaran Sentimen Analisis</h3>
            <div class="bar-row">
              <div class="bar-label-line"><span>Positif</span><span class="mono-value">${d.sentimentBreakdown.positive}</span></div>
              <div class="bar-track"><div class="bar-fill positive" style="width:${pct(d.sentimentBreakdown.positive, totalSent)}"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-line"><span>Netral</span><span class="mono-value">${d.sentimentBreakdown.neutral}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct(d.sentimentBreakdown.neutral, totalSent)}"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-line"><span>Negatif</span><span class="mono-value">${d.sentimentBreakdown.negative}</span></div>
              <div class="bar-track"><div class="bar-fill negative" style="width:${pct(d.sentimentBreakdown.negative, totalSent)}"></div></div>
            </div>
          </div>

          <div class="panel-card">
            <h3>Tingkat Dampak &amp; Sumber</h3>
            <div class="bar-row">
              <div class="bar-label-line"><span>Dampak Tinggi (High)</span><span class="mono-value">${d.impactBreakdown.high}</span></div>
              <div class="bar-track"><div class="bar-fill negative" style="width:${pct(d.impactBreakdown.high, totalImp)}"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-line"><span>Dampak Sedang (Medium)</span><span class="mono-value">${d.impactBreakdown.medium}</span></div>
              <div class="bar-track"><div class="bar-fill accent" style="width:${pct(d.impactBreakdown.medium, totalImp)}"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-line"><span>Dampak Rendah (Low)</span><span class="mono-value">${d.impactBreakdown.low}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct(d.impactBreakdown.low, totalImp)}"></div></div>
            </div>
          </div>
        </div>

        <div class="section-block">
          <div class="section-block-header">
            <h3>Sebaran Artikel per Sumber</h3>
            <span class="mono-value">Total ${d.totalArticles} artikel</span>
          </div>
          ${d.sourceBreakdown
            .map(
              (src) => `
            <div class="bar-row">
              <div class="bar-label-line">
                <span>${escapeHtml(src.name)}</span>
                <span class="mono-value">${src.articleCount}</span>
              </div>
              <div class="bar-track"><div class="bar-fill accent" style="width:${pct(src.articleCount, maxSourceCount)}"></div></div>
            </div>
          `
            )
            .join("")}
        </div>

        <div class="section-block">
          <div class="section-block-header">
            <h3>Sorotan Berita Berdampak Tinggi</h3>
          </div>
          <div class="item-list">${highlightsHtml}</div>
        </div>
      `;

      container.querySelectorAll("[data-dash-ask]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const artId = Number(btn.dataset.dashAsk);
          const found = d.highImpactHighlights.find((h) => h.article && h.article.id === artId);
          setChatArticleContext(
            artId,
            found && found.article ? found.article.title : `Artikel #${artId}`
          );
          openChatDrawer();
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="empty-state-box"><h3>Gagal memuat dashboard</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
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
      state.collections
        .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
        .join("");
  }

  async function openBookmarkModal(articleId) {
    if (!state.user) {
      showToast("Masuk terlebih dahulu untuk menyimpan bookmark.");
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
      loadArticles(state.articleMeta.page);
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
          <h3>Masuk untuk mengelola Koleksi &amp; Bookmark</h3>
          <p>Simpan berita IT favorit ke folder pribadi Anda dan tandai artikel yang sudah dibaca.</p>
          <button type="button" class="btn-solid-ink" id="bmLoginBtn">Masuk Sekarang</button>
        </div>
      `;
      document.getElementById("bmLoginBtn").addEventListener("click", () => openModal("authModal"));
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
                  <button type="button" class="btn-link" style="padding:0;text-align:left;" data-filter-col="${col.id}">
                    ${escapeHtml(col.name)} (${col.bookmark_count})
                  </button>
                </div>
                ${col.description ? `<span style="font-size:0.8rem;color:var(--ink-muted);">${escapeHtml(col.description)}</span>` : ""}
                <div class="list-row-actions">
                  <button type="button" class="btn-outline btn-sm" data-rename-col="${col.id}">Ubah</button>
                  <button type="button" class="btn-outline btn-sm btn-danger-text" data-del-col="${col.id}">Hapus</button>
                </div>
              </div>
            `
              )
              .join("")
          : `<p style="margin:0;font-size:0.84rem;color:var(--ink-muted);">Belum ada folder koleksi.</p>`;

      const bmListHtml =
        state.bookmarks.length > 0
          ? state.bookmarks
              .map(
                (bm) => `
              <div class="list-row">
                <div class="list-row-top">
                  <a href="${escapeHtml(bm.article.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;color:var(--ink);text-decoration:none;">
                    ${escapeHtml(bm.article.title)}
                  </a>
                  <span class="tone-badge ${bm.is_read ? "tone-positive" : "tone-medium"}">
                    ${bm.is_read ? "Dibaca" : "Belum"}
                  </span>
                </div>
                <span class="mono-label">
                  ${escapeHtml(bm.article.source ? bm.article.source.name : "IT")}
                  ${bm.collection ? ` · Folder: ${escapeHtml(bm.collection.name)}` : ""}
                </span>
                ${bm.note ? `<p style="margin:0;font-size:0.85rem;color:var(--ink-muted);">Catatan: ${escapeHtml(bm.note)}</p>` : ""}
                <div class="list-row-actions">
                  <button type="button" class="btn-outline btn-sm" data-toggle-read="${bm.id}" data-read-state="${bm.is_read}">
                    ${bm.is_read ? "Tandai Belum Dibaca" : "Tandai Dibaca"}
                  </button>
                  <button type="button" class="btn-outline btn-sm" data-edit-bm-note="${bm.id}">Edit Catatan</button>
                  <button type="button" class="btn-outline btn-sm btn-danger-text" data-del-bm="${bm.id}">Hapus</button>
                </div>
              </div>
            `
              )
              .join("")
          : `<div class="empty-state-box"><h3>Belum ada bookmark</h3><p>Klik Simpan pada kartu berita di tab Berita.</p></div>`;

      container.innerHTML = `
        <div class="split-management">
          <div class="section-block">
            <div class="section-block-header">
              <h3>Koleksi</h3>
              <button type="button" class="btn-link" id="clearColFilterBtn">Semua</button>
            </div>
            <form id="createCollectionForm" class="stack-form" style="margin-bottom:14px;">
              <input type="text" id="newColName" placeholder="Nama folder baru..." required>
              <input type="text" id="newColDesc" placeholder="Deskripsi singkat (opsional)">
              <button type="submit" class="btn-accent btn-sm">Tambah Koleksi</button>
            </form>
            <div class="item-list">${colListHtml}</div>
          </div>

          <div class="section-block">
            <div class="section-block-header">
              <h3>Daftar Bookmark (${state.bookmarks.length})</h3>
            </div>
            <form id="bookmarkSearchForm" class="search-form" style="margin-bottom:12px;">
              <input type="search" id="bmSearchInput" value="${escapeHtml(state.bookmarkQuery)}" placeholder="Cari judul atau catatan...">
              <button type="button" class="btn-outline btn-sm" id="toggleUnreadFilterBtn">
                ${state.bookmarkUnreadOnly ? "Tampilkan Semua" : "Belum Dibaca Saja"}
              </button>
              <button type="submit" class="btn-outline btn-sm">Cari</button>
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
        state.sources
          .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
          .join("");
    } catch (err) {
      // Ignore silent source filter errors.
    }
  }

  async function loadSourcesView(query = "") {
    const container = document.getElementById("sourcesContent");
    if (!state.user) {
      container.innerHTML = `
        <div class="empty-state-box">
          <h3>Masuk untuk mengelola Sumber Berita &amp; RSS</h3>
          <p>Tambahkan feed RSS blog teknik pilihan Anda agar ikut ditarik saat sinkronisasi pagi.</p>
          <button type="button" class="btn-solid-ink" id="srcLoginBtn">Masuk Sekarang</button>
        </div>
      `;
      document.getElementById("srcLoginBtn").addEventListener("click", () => openModal("authModal"));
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
                  <strong>${escapeHtml(src.name)}</strong>
                  <div class="mono-label">${escapeHtml(src.type.toUpperCase())} · ${isOwned ? "Kustom Anda" : "Bawaan Sistem"}</div>
                </div>
                <span class="tone-badge ${src.is_active ? "tone-positive" : "tone-neutral"}">
                  ${src.is_active ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <div style="font-size:0.82rem;color:var(--ink-muted);word-break:break-all;">${escapeHtml(src.url)}</div>
              <div class="mono-label">Sinkron terakhir: ${escapeHtml(formatRelativeTime(src.last_synced_at))}</div>
              ${
                isOwned
                  ? `
                <div class="list-row-actions">
                  <button type="button" class="btn-outline btn-sm" data-toggle-source="${src.id}" data-active-state="${src.is_active}">
                    ${src.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <button type="button" class="btn-outline btn-sm btn-danger-text" data-del-source="${src.id}">Hapus</button>
                </div>
              `
                  : ""
              }
            </div>
          `;
        })
        .join("");

      container.innerHTML = `
        <div class="section-block">
          <div class="section-block-header">
            <h3>Tambah RSS Feed Kustom</h3>
          </div>
          <form id="createSourceForm" class="search-form">
            <input type="text" id="newSourceName" placeholder="Nama sumber (mis. Go Blog)" required style="flex:1 1 180px;">
            <input type="url" id="newSourceUrl" placeholder="https://go.dev/blog/feed.atom" required style="flex:2 1 240px;">
            <select id="newSourceType" style="flex:0 1 130px;">
              <option value="rss">RSS / Atom</option>
              <option value="devto">Dev.to API</option>
              <option value="custom">Custom</option>
            </select>
            <button type="submit" class="btn-accent">Tambah</button>
          </form>
        </div>

        <div class="section-block">
          <div class="section-block-header">
            <h3>Daftar Sumber (${sources.length})</h3>
          </div>
          <form id="sourceSearchForm" class="search-form" style="margin-bottom:12px;">
            <input type="search" id="sourceSearchInput" value="${escapeHtml(query)}" placeholder="Cari nama atau URL sumber...">
            <button type="submit" class="btn-outline btn-sm">Cari</button>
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
  // Groq Chatbot Sessions & Messaging
  // =========================================================================
  function setChatArticleContext(articleId, title) {
    state.chatFocusArticle = { id: articleId, title };
    const bar = document.getElementById("chatContextBar");
    document.getElementById("chatContextText").textContent = `Fokus artikel: ${title.slice(0, 64)}`;
    bar.classList.remove("hidden");
    const input = document.getElementById("chatInput");
    if (!input.value.trim()) {
      input.value = `Jelaskan inti dan dampak dari berita "${title}" secara singkat.`;
    }
    input.focus();
  }

  function clearChatArticleContext() {
    state.chatFocusArticle = null;
    document.getElementById("chatContextBar").classList.add("hidden");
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

      if (
        state.activeChatId &&
        !state.chatSessions.some((s) => s.id === state.activeChatId)
      ) {
        state.activeChatId = null;
      }

      if (!state.activeChatId && state.chatSessions.length > 0) {
        state.activeChatId = state.chatSessions[0].id;
      }

      renderChatSessionSelect();
      if (state.activeChatId) {
        await loadChatSessionDetail(state.activeChatId);
      } else {
        state.chatMessages = [];
        renderChatMessages();
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderChatSessionSelect() {
    const sel = document.getElementById("chatSessionSelect");
    if (!state.user) {
      sel.innerHTML = `<option value="">Masuk untuk mulai obrolan Groq</option>`;
      return;
    }
    if (state.chatSessions.length === 0) {
      sel.innerHTML = `<option value="">Belum ada sesi (otomatis dibuat saat kirim)</option>`;
      return;
    }
    sel.innerHTML = state.chatSessions
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === state.activeChatId ? "selected" : ""}>${escapeHtml(s.title)} (${s.message_count || 0})</option>`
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

  function formatChatText(raw) {
    return escapeHtml(raw)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function renderChatMessages() {
    const container = document.getElementById("chatMessages");
    const emptyTemplate = document.getElementById("chatEmptyState");

    if (!state.chatMessages || state.chatMessages.length === 0) {
      container.innerHTML = "";
      if (emptyTemplate) {
        emptyTemplate.classList.remove("hidden");
        container.appendChild(emptyTemplate);
      } else {
        container.innerHTML = buildEmptyChatMarkup();
        bindQuickPrompts();
      }
      return;
    }

    container.innerHTML = state.chatMessages
      .map((msg) => {
        const refs = Array.isArray(msg.referencedArticles) && msg.referencedArticles.length > 0
          ? `<div class="msg-refs"><span class="mono-label">RUJUKAN FEED</span>${msg.referencedArticles
              .map(
                (r) =>
                  `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title)}</a>`
              )
              .join("")}</div>`
          : "";

        return `
          <div class="msg-bubble ${msg.sender === "user" ? "user" : "assistant"}">
            <span class="msg-sender">${msg.sender === "user" ? "Anda" : "Groq Asisten"}</span>
            <div>${formatChatText(msg.content)}</div>
            ${refs}
          </div>
        `;
      })
      .join("");

    container.scrollTop = container.scrollHeight;
  }

  function buildEmptyChatMarkup() {
    return `
      <div class="chat-empty-state" id="chatEmptyState">
        <p class="chat-empty-heading">Mulai baca singkat pagi ini</p>
        <p class="chat-empty-desc">
          Tanyakan ringkasan berita terbaru, penjelasan istilah teknis, atau topik yang sedang ramai di database hari ini.
        </p>
        <div class="quick-prompts">
          <button type="button" class="quick-prompt-btn" data-prompt="Rangkum 3 berita IT paling menarik pagi ini dalam poin singkat.">
            Rangkum 3 berita IT paling menarik pagi ini
          </button>
          <button type="button" class="quick-prompt-btn" data-prompt="Topik AI atau pengembangan web apa yang paling menonjol dari berita terbaru?">
            Topik AI dan web dev apa yang menonjol hari ini?
          </button>
          <button type="button" class="quick-prompt-btn" data-prompt="Saya punya waktu 5 menit. Pilih 2 artikel paling relevan untuk mahasiswa software engineering.">
            Pilih 2 artikel paling relevan untuk dibaca 5 menit
          </button>
        </div>
      </div>
    `;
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
      showToast("Silakan masuk terlebih dahulu untuk menggunakan Asisten Groq.");
      openModal("authModal");
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    const sendBtn = document.getElementById("chatSendBtn");
    const input = document.getElementById("chatInput");
    sendBtn.disabled = true;
    sendBtn.textContent = "Memproses...";

    try {
      const sessionId = await ensureActiveChatSession();
      const focusId = state.chatFocusArticle ? state.chatFocusArticle.id : null;

      state.chatMessages.push({
        sender: "user",
        content: trimmed
      });
      renderChatMessages();
      input.value = "";

      const res = await apiFetch(`/chats/${sessionId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          message: trimmed,
          article_id: focusId
        })
      });

      clearChatArticleContext();
      const assistantMessage = {
        ...res.data.assistantMessage,
        referencedArticles: res.data.referencedArticles || []
      };

      state.chatMessages.pop();
      state.chatMessages.push(res.data.userMessage, assistantMessage);
      renderChatMessages();
      await loadChatSessions(state.chatSearchQuery);
    } catch (err) {
      state.chatMessages.pop();
      renderChatMessages();
      showToast(err.message);
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = "Kirim";
    }
  }

  function bindQuickPrompts() {
    document.querySelectorAll(".quick-prompt-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sendChatPrompt(btn.dataset.prompt || btn.textContent);
      });
    });
  }

  async function refreshUserScopedData() {
    await Promise.all([loadSourcesDropdown(), loadCollectionsData(), loadChatSessions()]);
    await loadArticles(1);
    if (state.activeView === "dashboard") loadDashboard();
    if (state.activeView === "bookmarks") loadBookmarksView();
    if (state.activeView === "sources") loadSourcesView();
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    document.querySelectorAll(".nav-pill").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.mobileView));
    });

    document.getElementById("tabletChatToggle").addEventListener("click", openChatDrawer);
    document.getElementById("closeChatDrawerBtn").addEventListener("click", closeChatDrawer);
    document.getElementById("drawerScrim").addEventListener("click", closeChatDrawer);

    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      applyTheme(current === "dark" ? "light" : "dark");
    });

    document.getElementById("photoToggleBtn").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-photo");
      applyPhoto(current === "arch" ? "desk" : "arch");
    });

    document.getElementById("authTriggerBtn").addEventListener("click", () => {
      if (state.user) {
        handleLogout();
      } else {
        setAuthMode("login");
        openModal("authModal");
      }
    });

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

    // Delegated article card actions
    document.getElementById("articlesList").addEventListener("click", (e) => {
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
        const article = state.articles.find((a) => a.id === artId);
        setChatArticleContext(artId, article ? article.title : `Artikel #${artId}`);
        openChatDrawer();
      }
    });

    // Chat actions
    document.getElementById("newChatBtn").addEventListener("click", async () => {
      if (!state.user) {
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
        await loadChatSessions(state.chatSearchQuery);
        showToast("Sesi obrolan baru dibuat.");
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("chatSessionSelect").addEventListener("change", (e) => {
      const id = Number(e.target.value);
      if (id) loadChatSessionDetail(id);
    });

    document.getElementById("renameChatBtn").addEventListener("click", async () => {
      if (!state.activeChatId) return;
      const current = state.chatSessions.find((s) => s.id === state.activeChatId);
      const nextTitle = prompt("Judul baru sesi chat:", current ? current.title : "");
      if (!nextTitle || !nextTitle.trim()) return;
      try {
        await apiFetch(`/chats/${state.activeChatId}`, {
          method: "PUT",
          body: JSON.stringify({ title: nextTitle.trim() })
        });
        showToast("Judul sesi diperbarui.");
        loadChatSessions(state.chatSearchQuery);
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("deleteChatBtn").addEventListener("click", async () => {
      if (!state.activeChatId) return;
      try {
        await apiFetch(`/chats/${state.activeChatId}`, { method: "DELETE" });
        state.activeChatId = null;
        state.chatMessages = [];
        showToast("Sesi chat dihapus.");
        loadChatSessions(state.chatSearchQuery);
      } catch (err) {
        showToast(err.message);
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
  renderAuthButton();
  bindEvents();
  if (state.user) {
    refreshUserScopedData();
  } else {
    loadArticles(1);
  }
})();
