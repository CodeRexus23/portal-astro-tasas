// ============================================================================
// LÓGICA DE NAVEGACIÓN DE 2 VISTAS (PÚBLICO Y ADMIN), APIS EN VIVO,
// COMENTARIOS CON VOTACIÓN DE 5 ESTRELLAS Y COMUNIDAD DE TELEGRAM
// ============================================================================

const APP_STATE = {
  currentView: 'public', // 'public' | 'admin'
  adminTab: 'publico',   // 'publico' | 'comentarios' | 'configuracion'
  adminPublicSubTab: 'apk', // 'apk' | 'notificaciones' | 'blog'
  settings: null,
  webAppConfig: null,
  posts: [],
  comments: [],
  notifications: [],
  mirrors: [],
  editingMirrorId: null,
  verifiedInstallsStats: {
    totalCount: 0,
    androidAppCount: 0,
    webVerifiedCount: 0,
    isCurrentDeviceVerified: false,
    recentDevices: []
  },
  isVerifyingApkDownload: false,
  isAdminAuthenticated: false,
  isMobileMenuOpen: false,
  isNotifDrawerOpen: false,
  isFetchingRates: false,
  simRateMode: 'USD', // 'USD' | 'EUR' | 'USDT'
  simRates: {
    USD: { label: 'Dólar BCV Oficial', code: 'USD', rate: 46.85, sourceLabel: 'BCV Oficial' },
    EUR: { label: 'Euro BCV Oficial', code: 'EUR', rate: 50.60, sourceLabel: 'BCV Euro' },
    USDT: { label: 'Promedio USDT P2P', code: 'USDT', rate: 53.40, sourceLabel: 'Binance P2P / Cripto' }
  },
  ratesLastUpdated: 'Sincronizando...',
  ratesIsLive: false
};

// --- DETECCIÓN INTELIGENTE DE LA VISTA SEGÚN LA URL / LINK COMPARTIDO ---
function resolveViewFromURL() {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const vistaParam = (params.get('vista') || params.get('mode') || '').toLowerCase();
  const hash = window.location.hash.toLowerCase();

  if (path.includes('/admin') || vistaParam === 'admin' || params.has('admin') || hash === '#admin') {
    return 'admin';
  }

  return 'public';
}

// --- NAVEGACIÓN SEGURA ENTRE SECCIONES DE LA VISTA PÚBLICA ---
function scrollToSection(sectionId, targetView = 'public') {
  closeMobileMenu();

  if (APP_STATE.currentView !== targetView) {
    switchView(targetView, true);
    setTimeout(() => {
      executeScroll(sectionId);
    }, 180);
    return;
  }

  executeScroll(sectionId);
}

function executeScroll(sectionId) {
  const el = document.getElementById(sectionId);
  if (!el) return;

  const navOffset = 75;
  const bodyRect = document.body.getBoundingClientRect().top;
  const elementRect = el.getBoundingClientRect().top;
  const elementPosition = elementRect - bodyRect;
  const offsetPosition = elementPosition - navOffset;

  window.scrollTo({
    top: offsetPosition,
    behavior: 'smooth'
  });
}

// --- CAMBIO DE PESTAÑAS MINIMALISTAS DENTRO DEL MODO ADMIN ---
function switchAdminTab(tabName, subTab = null) {
  APP_STATE.adminTab = tabName;
  if (subTab && tabName === 'publico') {
    APP_STATE.adminPublicSubTab = subTab;
  }
  closeMobileMenu();

  if (APP_STATE.currentView !== 'admin') {
    switchView('admin', true);
    return;
  }

  renderNavbarForView('admin');
  updateAdminTabsUI();
}

function switchAdminSubTab(subTabName) {
  APP_STATE.adminPublicSubTab = subTabName;
  updateAdminTabsUI();
}

function updateAdminTabsUI() {
  ['publico', 'comentarios', 'configuracion'].forEach(t => {
    const panel = document.getElementById(`admin-panel-${t}`);
    if (panel) {
      if (APP_STATE.adminTab === t) {
        panel.classList.remove('hidden');
      } else {
        panel.classList.add('hidden');
      }
    }
  });

  ['apk', 'notificaciones', 'blog'].forEach(st => {
    const subPanel = document.getElementById(`admin-subpanel-publico-${st}`);
    const subBtn = document.getElementById(`admin-subbtn-publico-${st}`);
    const isActive = APP_STATE.adminPublicSubTab === st;
    if (subPanel) {
      if (isActive) subPanel.classList.remove('hidden');
      else subPanel.classList.add('hidden');
    }
    if (subBtn) {
      subBtn.className = isActive
        ? 'px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 text-white shadow-sm transition flex items-center gap-1.5 whitespace-nowrap'
        : 'px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800/80 transition flex items-center gap-1.5 whitespace-nowrap';
    }
  });

  if (tabName === 'configuracion') {
    if (typeof renderPortalTrustedDevices === 'function') renderPortalTrustedDevices();
  }
  if (window.lucide) window.lucide.createIcons();
}

// --- INICIALIZACIÓN DEL PORTAL ---
async function initPortal() {
  APP_STATE.isAdminAuthenticated = sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) === 'true'
    || (isPortalDeviceTrusted() && !sessionStorage.getItem('astrotasas_manual_logout'));
  APP_STATE.settings = await window.portalDB.getSettings();
  APP_STATE.webAppConfig = await window.portalDB.getWebAppConfig();
  APP_STATE.posts = await window.portalDB.getPosts();
  APP_STATE.comments = await window.portalDB.getComments();
  APP_STATE.notifications = await window.portalDB.getNotifications();
  APP_STATE.mirrors = await window.portalDB.getApkMirrors();

  // Si la app Android abre un ping de verificación por URL (?verified_install=android)
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('verified_install') === 'android') {
    await window.portalDB.registerVerifiedDeviceInstall(APP_STATE.settings.app_version, 'ANDROID_VERIFIED_INSTALL');
  }

  APP_STATE.verifiedInstallsStats = await window.portalDB.getVerifiedInstallsStats();

  const cached = window.astroRatesAPI.cachedRates;
  if (cached) {
    APP_STATE.simRates.USD.rate = Number(cached.usd) || 46.85;
    APP_STATE.simRates.EUR.rate = Number(cached.eur) || 50.60;
    APP_STATE.simRates.USDT.rate = Number(cached.usdt) || 53.40;
  }

  const initialView = resolveViewFromURL();
  switchView(initialView, false);
  setupEventListeners();
  initSightlineMotionAndScale();
  updateSimulatorCalc();

  await syncLiveRatesFromAPIs(false);
}

// --- SINCRONIZACIÓN EN VIVO CON LAS APIS GRATUITAS DE ASTRO TASAS ---
async function syncLiveRatesFromAPIs(showUserToast = true) {
  if (APP_STATE.isFetchingRates) return;
  APP_STATE.isFetchingRates = true;

  const refreshIcon = document.getElementById('sim-refresh-icon');
  if (refreshIcon) refreshIcon.classList.add('animate-spin');

  const statusTextEl = document.getElementById('sim-api-status-text');
  if (statusTextEl) statusTextEl.textContent = 'Consultando APIs...';

  try {
    const live = await window.astroRatesAPI.fetchLiveRates();
    APP_STATE.simRates.USD.rate = live.usd;
    APP_STATE.simRates.EUR.rate = live.eur;
    APP_STATE.simRates.USDT.rate = live.usdt;
    APP_STATE.ratesIsLive = live.isLive;
    APP_STATE.ratesLastUpdated = formatTimeAgo(live.updatedAt);

    const pillUsd = document.getElementById('live-pill-usd');
    const pillEur = document.getElementById('live-pill-eur');
    const pillUsdt = document.getElementById('live-pill-usdt');
    if (pillUsd) pillUsd.textContent = `Bs. ${live.usd.toFixed(2)}`;
    if (pillEur) pillEur.textContent = `Bs. ${live.eur.toFixed(2)}`;
    if (pillUsdt) pillUsdt.textContent = `Bs. ${live.usdt.toFixed(2)}`;

    if (statusTextEl) {
      statusTextEl.textContent = live.isLive ? 'API en vivo' : 'Modo Caché';
    }

    const footerSourceEl = document.getElementById('sim-api-footer-source');
    if (footerSourceEl) {
      footerSourceEl.textContent = `Fuente: ${live.source} • Actualizado: ${APP_STATE.ratesLastUpdated}`;
    }

    updateSimulatorCalc();
    if (showUserToast) {
      showToast(`Tasas actualizadas en vivo: USD Bs. ${live.usd.toFixed(2)} | EUR Bs. ${live.eur.toFixed(2)} | USDT Bs. ${live.usdt.toFixed(2)}`, 'success');
    }
  } catch (err) {
    console.warn('Error sincronizando tasas en vivo:', err);
    if (showUserToast) {
      showToast('Usando última tasa guardada en caché local', 'info');
    }
  } finally {
    APP_STATE.isFetchingRates = false;
    if (refreshIcon) refreshIcon.classList.remove('animate-spin');
  }
}

// --- CAMBIO ENTRE LAS 2 VISTAS (PÚBLICO Y ADMIN) ---
function switchView(viewName, updateUrl = true) {
  const validView = viewName === 'admin' ? 'admin' : 'public';
  APP_STATE.currentView = validView;
  closeMobileMenu();

  if (updateUrl) {
    const url = new URL(window.location.href);
    if (validView === 'public') {
      url.searchParams.delete('vista');
      window.history.pushState({}, '', url.pathname.includes('index.html') ? url.pathname : '/');
    } else if (validView === 'admin') {
      url.searchParams.set('vista', 'admin');
      window.history.pushState({}, '', url.toString());
    }
  }

  document.getElementById('view-public').classList.add('hidden');
  document.getElementById('view-admin').classList.add('hidden');

  renderNavbarForView(validView);
  renderNotificationsUI();

  if (validView === 'public') {
    document.getElementById('view-public').classList.remove('hidden');
    renderPublicView();
    requestAnimationFrame(() => {
      updateSightlineDashboardScale();
      updateSightlineScrollEffects();
    });
  } else if (validView === 'admin') {
    document.getElementById('view-admin').classList.remove('hidden');
    renderAdminView();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// --- NAVBAR 100% FUNCIONAL Y RESPONSIVO ---
function renderNavbarForView(viewName) {
  const navLinksContainer = document.getElementById('navbar-links');
  const mobileLinksContainer = document.getElementById('mobile-menu-links');
  const navBadge = document.getElementById('navbar-mode-badge');
  const navCta = document.getElementById('navbar-cta-container');
  const s = APP_STATE.settings;
  const tgUrl = s.telegram_url || 'https://t.me/+A6xwBk-NT_Y1NGRh';

  let linksHtml = '';
  let mobileLinksHtml = '';
  let ctaHtml = '';

  if (viewName === 'public') {
    navBadge.innerHTML = `<span class="whitespace-nowrap px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-white/10 text-[#D9D9D9] border border-white/15">v${escapeHtml(s.app_version)} Android</span>`;
    
    linksHtml = `
      <button onclick="scrollToSection('inicio', 'public')" aria-current="page" class="sl-nav-link">Inicio</button>
      <button onclick="scrollToSection('funciones', 'public')" class="sl-nav-link">
        <span>Funciones</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <button onclick="scrollToSection('resena', 'public')" class="sl-nav-link">Comunidad</button>
      <button onclick="scrollToSection('blog-publico', 'public')" class="sl-nav-link">Blog</button>
      <button onclick="scrollToSection('instalacion', 'public')" class="sl-nav-link">Instalar</button>
    `;

    mobileLinksHtml = `
      <button onclick="scrollToSection('inicio', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-white/[0.06]">Inicio</button>
      <button onclick="scrollToSection('funciones', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-[#A6A6A6] hover:text-white hover:bg-white/[0.04]">Funciones de la App</button>
      <button onclick="scrollToSection('notificaciones-publicas', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-[#A6A6A6] hover:text-white hover:bg-white/[0.04]">Notificaciones y Avisos</button>
      <button onclick="scrollToSection('descarga-apk', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-[#A6A6A6] hover:text-white hover:bg-white/[0.04]">Descargar APK</button>
      <button onclick="scrollToSection('blog-publico', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-[#A6A6A6] hover:text-white hover:bg-white/[0.04]">Blog y Guías</button>
      <button onclick="scrollToSection('comentarios-comunidad', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/[0.06]">Comentarios y Sugerencias ★</button>
      <button onclick="scrollToSection('instalacion', 'public')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium text-[#A6A6A6] hover:text-white hover:bg-white/[0.04]">Cómo Instalar y Soporte</button>
      <a href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener" class="w-full mt-2 px-4 py-2.5 rounded-full text-sm font-semibold text-black bg-white hover:opacity-90 flex items-center justify-center gap-2">
        <i data-lucide="send" class="w-4 h-4"></i>
        <span>Unirse al Telegram Oficial</span>
      </a>
    `;

    ctaHtml = `
      <a href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener" class="nav-hide-mob text-[14px] font-medium text-[#A6A6A6] hover:text-white transition px-2">Telegram</a>
      <button type="button" onclick="openApkDownloadModal()" class="sl-btn-white rounded-[8px] px-[18px] py-[9px] text-[14px] whitespace-nowrap">
        Descargar APK
      </button>
    `;
  } else if (viewName === 'admin') {
    navBadge.innerHTML = `<span class="whitespace-nowrap px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">Modo Admin</span>`;

    const t = APP_STATE.adminTab;
    const btnClass = (tabKey, activeColor) =>
      t === tabKey
        ? `whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold ${activeColor} text-white shadow transition flex items-center gap-1.5`
        : `whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition flex items-center gap-1.5`;

    // Barra de navegación minimalista del Administrador
    linksHtml = `
      <div class="flex items-center gap-1.5 bg-slate-900/90 p-1 rounded-2xl border border-slate-800">
        <button onclick="switchAdminTab('publico')" class="${btnClass('publico', 'bg-sky-600')}">
          <i data-lucide="layout-Grid" class="w-4 h-4"></i>
          <span>Público y Contenido</span>
        </button>
        <button onclick="switchAdminTab('comentarios')" class="${btnClass('comentarios', 'bg-amber-500 !text-slate-950')}">
          <i data-lucide="message-square-heart" class="w-4 h-4"></i>
          <span>Comentarios y Comunidad</span>
        </button>
        <button onclick="switchAdminTab('configuracion')" class="${btnClass('configuracion', 'bg-emerald-600')}">
          <i data-lucide="sliders" class="w-4 h-4"></i>
          <span>Configuración de la Web</span>
        </button>
      </div>
    `;

    mobileLinksHtml = `
      <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3 py-1">Secciones del Administrador</div>
      <button onclick="switchAdminTab('publico', 'apk')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold ${t === 'publico' ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30' : 'text-slate-200 hover:bg-slate-800/80'} flex items-center justify-between">
        <span class="flex items-center gap-2"><i data-lucide="layout-grid" class="w-4 h-4 text-sky-400"></i> 1. Público (APK, Alertas y Blog)</span>
      </button>
      <button onclick="switchAdminTab('comentarios')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold ${t === 'comentarios' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-200 hover:bg-slate-800/80'} flex items-center justify-between">
        <span class="flex items-center gap-2"><i data-lucide="message-square-heart" class="w-4 h-4 text-amber-400"></i> 2. Comentarios y Sugerencias</span>
      </button>
      <button onclick="switchAdminTab('configuracion')" class="w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold ${t === 'configuracion' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-slate-200 hover:bg-slate-800/80'} flex items-center justify-between">
        <span class="flex items-center gap-2"><i data-lucide="sliders" class="w-4 h-4 text-emerald-400"></i> 3. Configuración de la Web</span>
      </button>
      <div class="pt-2 mt-2 border-t border-slate-800">
        <button onclick="switchView('public')" class="w-full py-2.5 px-3 rounded-xl text-xs font-semibold bg-slate-900 text-sky-300 border border-slate-800 flex items-center justify-center gap-1.5">
          <i data-lucide="eye" class="w-4 h-4"></i> Ir a Vista Pública en Vivo
        </button>
      </div>
    `;

    ctaHtml = APP_STATE.isAdminAuthenticated
      ? `<button onclick="logoutAdmin()" class="whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 transition">
           <i data-lucide="log-out" class="w-3.5 h-3.5 shrink-0"></i> <span>Salir</span>
         </button>`
      : '';
  }

  navLinksContainer.innerHTML = linksHtml;
  if (mobileLinksContainer) mobileLinksContainer.innerHTML = mobileLinksHtml;
  navCta.innerHTML = ctaHtml;

  if (window.lucide) window.lucide.createIcons();
}

function toggleMobileMenu() {
  const menu = document.getElementById('mobile-nav-drawer');
  if (!menu) return;
  APP_STATE.isMobileMenuOpen = !APP_STATE.isMobileMenuOpen;
  if (APP_STATE.isMobileMenuOpen) {
    menu.classList.remove('hidden');
  } else {
    menu.classList.add('hidden');
  }
}

function closeMobileMenu() {
  const menu = document.getElementById('mobile-nav-drawer');
  if (menu) menu.classList.add('hidden');
  APP_STATE.isMobileMenuOpen = false;
}

// ============================================================================
// APARTADO DE NOTIFICACIONES (CAMPANA + PANEL DESPLEGABLE + SECCIÓN EN PÁGINA)
// ============================================================================
function renderNotificationsUI() {
  const list = APP_STATE.notifications;
  let readIds = [];
  try {
    readIds = JSON.parse(localStorage.getItem(STORAGE_KEYS.READ_NOTIFS) || '[]');
  } catch (e) {}

  const unreadCount = list.filter(n => !readIds.includes(n.id)).length;
  const badgeEl = document.getElementById('notif-unread-badge');
  if (badgeEl) {
    if (unreadCount > 0) {
      badgeEl.textContent = unreadCount > 9 ? '9+' : unreadCount;
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }
  }

  const drawerListEl = document.getElementById('notif-drawer-list');
  if (drawerListEl) {
    if (list.length === 0) {
      drawerListEl.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">No hay notificaciones activas en este momento.</div>`;
    } else {
      drawerListEl.innerHTML = list.map(n => {
        const iconMap = {
          update: { icon: 'download-cloud', color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30', tag: 'Actualización' },
          rate: { icon: 'trending-up', color: 'text-sky-400 bg-sky-500/15 border-sky-500/30', tag: 'Tasas en Vivo' },
          info: { icon: 'bell-ring', color: 'text-amber-400 bg-amber-500/15 border-amber-500/30', tag: 'Comunidad' }
        };
        const style = iconMap[n.type] || iconMap.info;
        const isUnread = !readIds.includes(n.id);

        return `
          <div class="p-3.5 rounded-2xl bg-[#141414] border ${isUnread ? 'border-white/30' : 'border-white/[0.08]'} flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl border border-white/15 bg-white/[0.06] text-white flex items-center justify-center shrink-0 mt-0.5">
              <i data-lucide="${style.icon}" class="w-4 h-4"></i>
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-2 mb-0.5">
                <span class="text-[10px] font-bold uppercase tracking-wider text-white">${style.tag}</span>
                <span class="text-[10px] text-[#777] whitespace-nowrap">${formatDate(n.created_at)}</span>
              </div>
              <h4 class="text-xs font-semibold text-white leading-snug mb-1">${escapeHtml(n.title)}</h4>
              <p class="text-xs text-[#A6A6A6] leading-relaxed">${escapeHtml(n.message)}</p>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const publicNotifGrid = document.getElementById('public-notifications-grid');
  if (publicNotifGrid) {
    if (list.length === 0) {
      publicNotifGrid.innerHTML = `<div class="col-span-full text-center py-8 text-sm text-[#A6A6A6]">No hay avisos recientes.</div>`;
    } else {
      publicNotifGrid.innerHTML = list.slice(0, 3).map(n => {
        const isRate = n.type === 'rate';
        const isUpdate = n.type === 'update';
        const badgeLabel = isUpdate ? 'Actualización APK' : isRate ? 'Tasas en Vivo' : 'Comunidad';

        return `
          <div class="glass-card glass-card-hover rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2 mb-3">
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white border border-white/15">
                  ${badgeLabel}
                </span>
                <span class="text-xs text-[#777]">${formatDate(n.created_at)}</span>
              </div>
              <h3 class="text-base font-semibold text-white mb-1.5">${escapeHtml(n.title)}</h3>
              <p class="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">${escapeHtml(n.message)}</p>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  if (window.lucide) window.lucide.createIcons();
}

function toggleNotificationsDrawer() {
  const drawer = document.getElementById('notifications-drawer');
  if (!drawer) return;
  APP_STATE.isNotifDrawerOpen = !APP_STATE.isNotifDrawerOpen;

  if (APP_STATE.isNotifDrawerOpen) {
    drawer.classList.remove('hidden');
    markAllNotificationsAsRead();
  } else {
    drawer.classList.add('hidden');
  }
}

function markAllNotificationsAsRead() {
  const list = APP_STATE.notifications;
  let readIds = [];
  try {
    readIds = JSON.parse(localStorage.getItem(STORAGE_KEYS.READ_NOTIFS) || '[]');
  } catch (e) {}
  list.forEach(n => {
    if (!readIds.includes(n.id)) readIds.push(n.id);
  });
  localStorage.setItem(STORAGE_KEYS.READ_NOTIFS, JSON.stringify(readIds));
  const badgeEl = document.getElementById('notif-unread-badge');
  if (badgeEl) badgeEl.classList.add('hidden');
}

// ============================================================================
// 1. RENDERIZADO DE LA VISTA PÚBLICO GENERAL (COMERCIAL + BLOG + COMENTARIOS)
// ============================================================================
function renderPublicView() {
  const s = APP_STATE.settings;
  const wa = APP_STATE.webAppConfig || { enabled: false, url: '', label: 'Abrir App Web', badge: 'iPhone / PC / Sin instalar', mode: 'both' };
  const tgUrl = s.telegram_url || 'https://t.me/+A6xwBk-NT_Y1NGRh';

  const hasValidWeb = Boolean(wa.enabled && wa.url && wa.url.trim());
  const showWeb = hasValidWeb && (wa.mode === 'both' || wa.mode === 'web');
  const showApk = !hasValidWeb || wa.mode !== 'web';

  document.querySelectorAll('.dyn-webapp-wrap').forEach(el => {
    if (showWeb) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });
  document.querySelectorAll('.dyn-apk-wrap').forEach(el => {
    if (showApk) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });
  document.querySelectorAll('.dyn-webapp-link').forEach(el => {
    el.setAttribute('href', hasValidWeb ? wa.url.trim() : '#');
  });
  document.querySelectorAll('.dyn-webapp-label').forEach(el => {
    el.textContent = wa.label || 'Abrir App Web';
  });
  document.querySelectorAll('.dyn-webapp-badge').forEach(el => {
    el.textContent = wa.badge || 'iPhone / PC / Sin instalar';
  });

  document.querySelectorAll('.dyn-app-version').forEach(el => (el.textContent = `v${s.app_version}`));
  document.querySelectorAll('.dyn-apk-size').forEach(el => (el.textContent = s.apk_size));
  document.querySelectorAll('.dyn-apk-provider').forEach(el => (el.textContent = s.apk_provider));
  document.querySelectorAll('.dyn-apk-updated').forEach(el => (el.textContent = s.apk_updated_at));
  document.querySelectorAll('.dyn-apk-link').forEach(el => el.setAttribute('href', s.apk_url));
  document.querySelectorAll('.dyn-telegram-link').forEach(el => el.setAttribute('href', tgUrl));

  const changelogEl = document.getElementById('public-apk-changelog');
  if (changelogEl) {
    changelogEl.innerHTML = escapeHtml(s.apk_changelog).replace(/\n/g, '<br>');
  }

  // Renderizar artículos del blog subidos por el autor
  const blogGrid = document.getElementById('public-blog-grid');
  if (blogGrid) {
    if (APP_STATE.posts.length === 0) {
      blogGrid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400">Próximamente nuevas guías y novedades de Astro Tasas.</div>`;
    } else {
      blogGrid.innerHTML = APP_STATE.posts.map(post => `
        <article class="glass-card glass-card-hover rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between gap-2 mb-4">
              <span class="px-3 py-1 text-xs font-semibold rounded-full bg-white/10 text-white border border-white/15">
                ${escapeHtml(post.category)}
              </span>
              <span class="text-xs text-[#8C8C8C] flex items-center gap-1">
                <i data-lucide="clock" class="w-3.5 h-3.5"></i> ${escapeHtml(post.read_time || '3 min')}
              </span>
            </div>
            <h3 class="text-lg font-semibold text-white mb-2 leading-snug">${escapeHtml(post.title)}</h3>
            <p class="text-sm text-[#A6A6A6] leading-relaxed mb-5">${escapeHtml(post.summary)}</p>
          </div>
          <div class="pt-4 border-t border-white/[0.08] flex items-center justify-between">
            <span class="text-xs text-[#777]">${formatDate(post.created_at)}</span>
            <button onclick="openArticleModal(${post.id})" class="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:opacity-75 transition">
              Leer artículo <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </button>
          </div>
        </article>
      `).join('');
    }
  }

  // Renderizar Muro de Comentarios y Sugerencias de la Comunidad
  renderCommentsSection('public-comments-list', false);

  // Renderizar Contador Verificado de Descargas e Instalaciones
  renderVerifiedInstallsUI();

  if (window.lucide) window.lucide.createIcons();
}

// ============================================================================
// CONTADOR Y VERIFICACIÓN DE DESCARGAS E INSTALACIONES REALES (OPCIÓN 1)
// ============================================================================
function renderVerifiedInstallsUI() {
  const stats = APP_STATE.verifiedInstallsStats || {
    totalCount: 0,
    androidAppCount: 0,
    webVerifiedCount: 0,
    isCurrentDeviceVerified: false,
    recentDevices: []
  };

  document.querySelectorAll('.dyn-verified-downloads-count').forEach(el => {
    el.textContent = Number(stats.totalCount || 0).toLocaleString('es-VE');
  });

  document.querySelectorAll('.dyn-device-verified-badge').forEach(el => {
    el.textContent = stats.isCurrentDeviceVerified
      ? '✓ Tu dispositivo ya está verificado oficialmente'
      : 'Conteo real verificado por dispositivo único';
  });

  const statusTextEl = document.getElementById('apk-verification-status-text');
  if (statusTextEl && !APP_STATE.isVerifyingApkDownload) {
    statusTextEl.textContent = stats.isCurrentDeviceVerified
      ? '✓ Tu dispositivo ya fue verificado y contabilizado en Supabase'
      : 'Protección anti-spam activa (No suma por clics repetidos)';
  }

  // Actualizar métricas de auditoría en el Panel de Administrador
  const admTotalEl = document.getElementById('adm-verified-total-count');
  const admAndroidEl = document.getElementById('adm-verified-android-count');
  const admWebEl = document.getElementById('adm-verified-web-count');
  const admListEl = document.getElementById('adm-verified-devices-list');

  if (admTotalEl) admTotalEl.textContent = Number(stats.totalCount || 0).toLocaleString('es-VE');
  if (admAndroidEl) admAndroidEl.textContent = Number(stats.androidAppCount || 0).toLocaleString('es-VE');
  if (admWebEl) admWebEl.textContent = Number(stats.webVerifiedCount || 0).toLocaleString('es-VE');

  if (admListEl) {
    if (!stats.recentDevices || stats.recentDevices.length === 0) {
      admListEl.innerHTML = `<div class="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">Aún no hay dispositivos registrados.</div>`;
    } else {
      admListEl.innerHTML = stats.recentDevices.map(dev => {
        const isAppPing = dev.apk_provider === 'ANDROID_VERIFIED_INSTALL';
        const badgeHtml = isAppPing
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">Ping App Android</span>`
          : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Dispositivo Verificado</span>`;
        return `
          <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="smartphone" class="w-4 h-4 text-emerald-400 shrink-0"></i>
              <span class="font-semibold text-white truncate">${escapeHtml(dev.apk_size || 'Dispositivo Android')}</span>
              ${badgeHtml}
            </div>
            <div class="text-[11px] text-slate-400 font-mono">
              v${escapeHtml(dev.app_version || '2.1.2')} • ${formatTimeAgo(dev.updated_at)}
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

async function refreshVerifiedInstallsStats(showUserToast = false) {
  APP_STATE.verifiedInstallsStats = await window.portalDB.getVerifiedInstallsStats();
  renderVerifiedInstallsUI();
  if (window.lucide) window.lucide.createIcons();
  if (showUserToast) {
    showToast(`Conteo sincronizado con Supabase: ${APP_STATE.verifiedInstallsStats.totalCount} usuarios verificados`, 'success');
  }
}

function handleVerifiedApkDownload(event) {
  const stats = APP_STATE.verifiedInstallsStats || {};

  // 1. Si el dispositivo ya fue verificado anteriormente, inicia la descarga pero NO incrementa el contador
  if (stats.isCurrentDeviceVerified) {
    showToast('Abriendo descarga del APK (Tu dispositivo ya fue contabilizado anteriormente)', 'info');
    return;
  }

  // 2. Si ya hay una verificación en curso, ignorar clics repetidos (anti-spam)
  if (APP_STATE.isVerifyingApkDownload) {
    showToast('Verificación de descarga en curso, completa la descarga en la pestaña abierta...', 'info');
    return;
  }

  APP_STATE.isVerifyingApkDownload = true;
  const downloadStartedAt = Date.now();
  const statusTextEl = document.getElementById('apk-verification-status-text');
  if (statusTextEl) {
    statusTextEl.textContent = '⏳ Verificando que la descarga del APK se complete en tu dispositivo...';
  }

  showToast('Iniciando descarga oficial. Se verificará automáticamente al completarse...', 'info');

  let finalized = false;
  const completeVerification = async () => {
    if (finalized) return;
    const elapsedMs = Date.now() - downloadStartedAt;
    // Exigir tiempo mínimo real de sesión de descarga en el servidor externo
    if (elapsedMs < 4500) return;

    finalized = true;
    window.removeEventListener('focus', onWindowFocusBack);
    document.removeEventListener('visibilitychange', onVisibilityChange);

    const res = await window.portalDB.registerVerifiedDeviceInstall(
      APP_STATE.settings?.app_version || '2.1.2',
      'VERIFIED_DEVICE_DOWNLOAD'
    );
    APP_STATE.isVerifyingApkDownload = false;
    await refreshVerifiedInstallsStats(false);

    if (res.registered) {
      showToast('¡Descarga verificada con éxito! Tu dispositivo único ha sido contabilizado.', 'success');
    } else if (res.alreadyRegistered) {
      showToast('Tu dispositivo ya se encontraba verificado en el contador oficial.', 'info');
    }
  };

  const onWindowFocusBack = () => {
    setTimeout(completeVerification, 800);
  };
  const onVisibilityChange = () => {
    if (!document.hidden) setTimeout(completeVerification, 800);
  };

  window.addEventListener('focus', onWindowFocusBack);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Respaldo por si el navegador descarga en segundo plano sin cambiar de pestaña
  setTimeout(completeVerification, 7000);
}

// ============================================================================
// MURO DE COMENTARIOS Y SUGERENCIAS CON PUNTAJE DE 5 ESTRELLAS POR COMENTARIO
// ============================================================================
function getVotedCommentsMap() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.VOTED_COMMENTS) || '{}');
  } catch (e) {
    return {};
  }
}

function saveVotedComment(commentId, stars) {
  const map = getVotedCommentsMap();
  map[String(commentId)] = stars;
  localStorage.setItem(STORAGE_KEYS.VOTED_COMMENTS, JSON.stringify(map));
}

function renderCommentsSection(containerId, isAdminMode = false) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const comments = APP_STATE.comments;
  const votedMap = getVotedCommentsMap();

  document.querySelectorAll('.dyn-comments-count').forEach(el => (el.textContent = comments.length));

  if (comments.length === 0) {
    container.innerHTML = `
      <div class="glass-card rounded-2xl p-8 text-center text-slate-400">
        Aún no hay comentarios. ¡Sé el primero en dejar tu comentario o sugerencia para Astro Tasas!
      </div>
    `;
    return;
  }

  container.innerHTML = comments.map(c => {
    const sum = Number(c.rating_sum) || 5;
    const count = Math.max(1, Number(c.rating_count) || 1);
    const avg = (sum / count).toFixed(1);
    const roundedAvg = Math.round(sum / count);
    const userVotedStars = votedMap[String(c.id)];

    const badgeColors = {
      Sugerencia: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
      Experiencia: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      Comentario: 'bg-sky-500/15 text-sky-300 border-sky-500/30'
    };
    const bClass = badgeColors[c.comment_type] || badgeColors.Comentario;

    // Estrellas visuales de promedio
    const visualStars = [1, 2, 3, 4, 5]
      .map(i => `<span class="${i <= roundedAvg ? 'text-amber-400' : 'text-slate-600'}">★</span>`)
      .join('');

    // Botones interactivos para que otros visitantes voten de 1 a 5 estrellas este comentario
    const interactiveRatingBar = userVotedStars
      ? `<div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold">
           <span>¡Calificaste este comentario con ${userVotedStars} ★!</span>
         </div>`
      : `<div class="flex flex-wrap items-center gap-1.5">
           <span class="text-xs text-[#8C8C8C] mr-1">Valorar:</span>
           ${[1, 2, 3, 4, 5].map(star => `
             <button onclick="handleRateComment(${c.id}, ${star})" title="Calificar con ${star} estrellas" class="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white hover:text-black border border-white/10 text-xs font-bold text-white transition flex items-center gap-0.5">
               <span>${star}</span><span>★</span>
             </button>
           `).join('')}
         </div>`;

    return `
      <div class="glass-card glass-card-hover rounded-2xl p-5 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center font-bold text-sm shrink-0">
              ${escapeHtml((c.author_name || 'U')[0].toUpperCase())}
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="font-semibold text-white text-sm sm:text-base">${escapeHtml(c.author_name)}</h4>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-white/15 bg-white/[0.06] text-[#D9D9D9]">
                  ${escapeHtml(c.comment_type || 'Comentario')}
                </span>
              </div>
              <span class="text-[11px] text-[#777]">${formatDate(c.created_at)}</span>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <div class="px-3 py-1 rounded-xl bg-black/80 border border-white/15 flex items-center gap-1.5">
              <span class="text-sm tracking-tight">${visualStars}</span>
              <span class="text-xs font-bold text-white">${avg}</span>
              <span class="text-[11px] text-[#8C8C8C]">(${count} ${count === 1 ? 'voto' : 'votos'})</span>
            </div>

            ${isAdminMode ? `
              <button onclick="handleDeleteComment(${c.id})" title="Eliminar comentario" class="p-2 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500/30 transition">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <p class="text-sm text-[#D9D9D9] leading-relaxed mb-4 bg-black/60 p-4 rounded-xl border border-white/[0.08]">
          ${escapeHtml(c.content)}
        </p>

        <div class="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          ${interactiveRatingBar}
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

async function handleCreateComment(e) {
  e.preventDefault();
  const author_name = document.getElementById('comm-author').value.trim();
  const comment_type = document.getElementById('comm-type').value;
  const initial_stars = document.getElementById('comm-stars').value;
  const content = document.getElementById('comm-content').value.trim();

  if (!author_name || !content) {
    showToast('Por favor escribe tu nombre y tu comentario o sugerencia.', 'error');
    return;
  }

  await window.portalDB.createComment({ author_name, comment_type, initial_stars, content });
  APP_STATE.comments = await window.portalDB.getComments();
  e.target.reset();
  renderCommentsSection('public-comments-list', false);
  showToast('¡Comentario publicado! Ahora otros visitantes pueden verlo y darle 5 estrellas.', 'success');
}

async function handleRateComment(commentId, stars) {
  const votedMap = getVotedCommentsMap();
  if (votedMap[String(commentId)]) {
    showToast('Ya calificaste este comentario anteriormente.', 'info');
    return;
  }

  await window.portalDB.rateComment(commentId, stars);
  saveVotedComment(commentId, stars);
  APP_STATE.comments = await window.portalDB.getComments();
  renderCommentsSection('public-comments-list', false);
  if (APP_STATE.currentView === 'admin') {
    renderCommentsSection('admin-comments-list', true);
  }
  showToast(`¡Le diste ${stars} ★ a este comentario!`, 'success');
}

async function handleDeleteComment(commentId) {
  APP_STATE.comments = await window.portalDB.deleteComment(commentId);
  renderCommentsSection('admin-comments-list', true);
  renderCommentsSection('public-comments-list', false);
  showToast('Comentario eliminado', 'info');
}

// --- SIMULADOR INTERACTIVO DEL CONVERSOR RÁPIDO ($ BCV, € EUR, USDT EN VIVO) ---
function setSimMode(mode) {
  APP_STATE.simRateMode = mode;
  ['USD', 'EUR', 'USDT'].forEach(m => {
    const btn = document.getElementById(`sim-btn-${m}`);
    if (btn) {
      if (m === mode) {
        btn.className = 'px-3 py-1 rounded-lg text-[11px] font-bold bg-white text-black transition';
      } else {
        btn.className = 'px-3 py-1 rounded-lg text-[11px] font-medium text-[#A6A6A6] hover:text-white transition';
      }
    }
  });
  updateSimulatorCalc();
}

function updateSimulatorCalc() {
  const inputEl = document.getElementById('sim-amount-input');
  const rateInfo = APP_STATE.simRates[APP_STATE.simRateMode];
  if (!inputEl || !rateInfo) return;

  const amount = parseFloat(inputEl.value) || 0;
  const totalBs = (amount * rateInfo.rate).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  document.getElementById('sim-rate-label').textContent = rateInfo.label;
  document.getElementById('sim-rate-value').textContent = `Bs. ${rateInfo.rate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  document.getElementById('sim-rate-source-tag').textContent = rateInfo.sourceLabel;
  document.getElementById('sim-result-bs').textContent = `Bs. ${totalBs}`;
}

// ============================================================================
// 2. RENDERIZADO DE TU VISTA (PANEL DE ADMINISTRACIÓN MINIMALISTA)
// ============================================================================
function renderAdminView() {
  const loginBox = document.getElementById('admin-login-box');
  const dashboardBox = document.getElementById('admin-dashboard-box');

  if (!APP_STATE.isAdminAuthenticated) {
    loginBox.classList.remove('hidden');
    dashboardBox.classList.add('hidden');
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  loginBox.classList.add('hidden');
  dashboardBox.classList.remove('hidden');

  const s = APP_STATE.settings;

  // 1. Generar URLs exactas para compartir las 2 vistas
  const baseUrl = window.location.origin + window.location.pathname.replace(/\/(admin)$/i, '');
  const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;

  const publicShareLink = `${cleanBase}/`;
  const adminShareLink = `${cleanBase}/?vista=admin`;

  document.querySelectorAll('.adm-share-public-input').forEach(el => (el.value = publicShareLink));
  const admShareEl = document.getElementById('share-link-admin');
  if (admShareEl) admShareEl.value = adminShareLink;

  // 2. Poblar formulario de APK y Enlace de Telegram
  document.getElementById('adm-app-version').value = s.app_version;
  document.getElementById('adm-apk-provider').value = s.apk_provider;
  document.getElementById('adm-apk-url').value = s.apk_url;
  document.getElementById('adm-apk-size').value = s.apk_size;
  document.getElementById('adm-apk-updated').value = s.apk_updated_at;
  document.getElementById('adm-apk-changelog').value = s.apk_changelog;
  const tgInput = document.getElementById('adm-telegram-url');
  if (tgInput) tgInput.value = s.telegram_url || 'https://t.me/+A6xwBk-NT_Y1NGRh';

  // 2B. Poblar configuración de App Web vs App APK
  const wa = APP_STATE.webAppConfig || { enabled: false, url: '', label: 'Abrir App Web', badge: 'iPhone / PC / Sin instalar', mode: 'both' };
  const waEnabledEl = document.getElementById('adm-webapp-enabled');
  const waModeEl = document.getElementById('adm-webapp-mode');
  const waUrlEl = document.getElementById('adm-webapp-url');
  const waLabelEl = document.getElementById('adm-webapp-label');
  const waBadgeEl = document.getElementById('adm-webapp-badge');
  if (waEnabledEl) waEnabledEl.checked = Boolean(wa.enabled);
  if (waModeEl) waModeEl.value = wa.mode || 'both';
  if (waUrlEl) waUrlEl.value = wa.url || '';
  if (waLabelEl) waLabelEl.value = wa.label || 'Abrir App Web';
  if (waBadgeEl) waBadgeEl.value = wa.badge || 'iPhone / PC / Sin instalar';

  // 3. Estado de conexión Supabase
  const supCfg = window.portalDB.getSupabaseConfig();
  document.getElementById('adm-supabase-url').value = supCfg.url || '';
  document.getElementById('adm-supabase-key').value = supCfg.anonKey || '';
  const statusBadge = document.getElementById('supabase-connection-badge');
  if (statusBadge) {
    if (window.portalDB.isCloudConnected) {
      statusBadge.className = 'px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
      statusBadge.textContent = '● Supabase Cloud Conectado';
    } else {
      statusBadge.className = 'px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700';
      statusBadge.textContent = '● Modo Local Activo';
    }
  }

  // 4. Lista de Notificaciones en Admin
  const adminNotifsList = document.getElementById('admin-notifications-list');
  if (adminNotifsList) {
    adminNotifsList.innerHTML = APP_STATE.notifications.map(n => `
      <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
        <div class="min-w-0 flex-1">
          <span class="text-xs text-slate-400 block mb-0.5">${formatDate(n.created_at)}</span>
          <h5 class="font-bold text-white text-xs sm:text-sm">${escapeHtml(n.title)}</h5>
          <p class="text-xs text-slate-400 truncate">${escapeHtml(n.message)}</p>
        </div>
        <button onclick="handleDeleteNotification(${n.id})" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 transition shrink-0">
          Eliminar
        </button>
      </div>
    `).join('');
  }

  // 5. Lista de Artículos en Admin
  const adminPostsList = document.getElementById('admin-posts-list');
  if (adminPostsList) {
    adminPostsList.innerHTML = APP_STATE.posts.map(p => `
      <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
        <div class="min-w-0 flex-1">
          <span class="text-xs text-sky-400 font-semibold">${escapeHtml(p.category)} • ${formatDate(p.created_at)}</span>
          <h5 class="font-semibold text-white text-xs sm:text-sm truncate mt-0.5">${escapeHtml(p.title)}</h5>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button onclick="openArticleModal(${p.id})" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition">
            Ver
          </button>
          <button onclick="openEditPostModal(${p.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/30 transition flex items-center gap-1">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i> Editar
          </button>
          <button onclick="handleDeletePost(${p.id})" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 transition">
            Eliminar
          </button>
        </div>
      </div>
    `).join('');
  }

  // 6. Bandeja de Comentarios y Sugerencias de la Comunidad en Admin
  renderCommentsSection('admin-comments-list', true);

  // 7. Estadísticas de Descargas e Instalaciones Verificadas en Admin
  renderVerifiedInstallsUI();

  // 8. Lista de Servidores y Nubes de Descarga en Admin
  renderAdminMirrors();

  updateAdminTabsUI();
}

// --- AUTENTICACIÓN DEL ADMINISTRADOR ---
function toggleAdminPasswordVisibility() {
  const input = document.getElementById('admin-password-input');
  const icon = document.getElementById('admin-pass-eye-icon');
  if (!input) return;
  const isPass = input.type === 'password';
  input.type = isPass ? 'text' : 'password';
  if (icon) {
    icon.setAttribute('data-lucide', isPass ? 'eye-off' : 'eye');
    if (window.lucide) window.lucide.createIcons();
  }
}

function toggleFieldPasswordVisibility(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);
  if (!input) return;
  const isPass = input.type === 'password';
  input.type = isPass ? 'text' : 'password';
  if (icon) {
    icon.setAttribute('data-lucide', isPass ? 'eye-off' : 'eye');
    if (window.lucide) window.lucide.createIcons();
  }
}

function getOrCreatePortalDeviceId() {
  const key = 'astrotasas_device_id_v1';
  let id = localStorage.getItem(key);
  if (!id) {
    id = 'ptl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    localStorage.setItem(key, id);
  }
  return id;
}

function getPortalTrustedDevices() {
  try {
    const raw = localStorage.getItem('astrotasas_trusted_devices_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function isPortalDeviceTrusted() {
  const myId = getOrCreatePortalDeviceId();
  return getPortalTrustedDevices().some(d => d && d.id === myId);
}

function renderPortalTrustedDevices() {
  const badgeEl = document.getElementById('portal-trusted-device-badge');
  const listEl = document.getElementById('portal-trusted-devices-list');
  const emailEl = document.getElementById('adm-recovery-email');
  if (emailEl && document.activeElement !== emailEl) {
    emailEl.value = localStorage.getItem('astrotasas_recovery_email_v1') || '';
  }

  const myId = getOrCreatePortalDeviceId();
  const list = getPortalTrustedDevices();
  const trusted = list.some(d => d && d.id === myId);

  if (badgeEl) {
    badgeEl.textContent = trusted ? 'Dispositivo Seguro Activo' : 'No verificado';
    badgeEl.className = trusted
      ? 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
      : 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300';
  }
  if (!listEl) return;
  if (!list.length) {
    listEl.innerHTML = `<p class="text-xs text-slate-400">No hay dispositivos seguros guardados todavía.</p>`;
    return;
  }
  listEl.innerHTML = list.map(d => {
    const isMe = d.id === myId;
    return `
      <div class="p-3 rounded-xl bg-slate-900/90 border ${isMe ? 'border-emerald-500/40' : 'border-slate-800'} flex items-center justify-between gap-2 text-xs">
        <div>
          <div class="font-bold text-white">${d.label || 'Dispositivo'} ${isMe ? '<span class="text-[10px] text-emerald-400">(Este equipo)</span>' : ''}</div>
          <div class="text-[10px] text-slate-400">Agregado: ${d.addedAt ? new Date(d.addedAt).toLocaleDateString() : ''}</div>
        </div>
        <button type="button" onclick="revokePortalTrustedDevice('${d.id}')" class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 font-bold text-[11px]">Revocar</button>
      </div>
    `;
  }).join('');
}

function trustCurrentPortalDevice() {
  const myId = getOrCreatePortalDeviceId();
  const label = (document.getElementById('portal-trusted-device-label')?.value || '').trim() || (/Android/i.test(navigator.userAgent) ? 'Móvil Android' : 'Navegador Web');
  const list = getPortalTrustedDevices().filter(d => d && d.id !== myId);
  list.unshift({ id: myId, label, addedAt: new Date().toISOString() });
  localStorage.setItem('astrotasas_trusted_devices_v1', JSON.stringify(list));
  if (document.getElementById('portal-trusted-device-label')) document.getElementById('portal-trusted-device-label').value = '';
  renderPortalTrustedDevices();
  showToast('Dispositivo marcado como Seguro en Astro Tasas', 'success');
}

function revokePortalTrustedDevice(id) {
  const list = getPortalTrustedDevices().filter(d => d && d.id !== id);
  localStorage.setItem('astrotasas_trusted_devices_v1', JSON.stringify(list));
  renderPortalTrustedDevices();
  showToast('Dispositivo revocado', 'info');
}

function handleSavePortalRecoveryEmail(e) {
  e.preventDefault();
  const email = (document.getElementById('adm-recovery-email')?.value || '').trim();
  if (!email) return;
  localStorage.setItem('astrotasas_recovery_email_v1', email);
  showToast('Correo de recuperación guardado', 'success');
}

async function handleForgotPortalPassword() {
  const box = document.getElementById('portal-forgot-feedback');
  const email = (localStorage.getItem('astrotasas_recovery_email_v1') || '').trim();
  const pass = (localStorage.getItem(STORAGE_KEYS.ADMIN_PASS) || 'Mark*L15').trim();
  if (!email) {
    if (box) {
      box.className = 'p-3 rounded-xl text-xs bg-amber-500/15 border border-amber-500/30 text-amber-200';
      box.innerHTML = 'No hay correo de recuperación configurado en Configuración → Seguridad del Panel.';
      box.classList.remove('hidden');
    }
    return;
  }
  if (box) {
    box.className = 'p-3 rounded-xl text-xs bg-sky-500/15 border border-sky-500/30 text-sky-200';
    box.textContent = `Enviando contraseña a ${email}...`;
    box.classList.remove('hidden');
  }
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(email)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        _subject: 'Recuperación de Contraseña — Portal Astro Tasas',
        _template: 'table',
        _captcha: 'false',
        Portal: 'Astro Tasas Admin',
        Contraseña_Actual: pass
      })
    });
    if (res.ok) {
      if (box) {
        box.className = 'p-3 rounded-xl text-xs bg-emerald-500/15 border border-emerald-500/30 text-emerald-200';
        box.innerHTML = `Contraseña enviada a <strong>${email}</strong>. Revisa tu bandeja o Spam.`;
      }
      return;
    }
  } catch (err) {}
  if (box) {
    box.className = 'p-3 rounded-xl text-xs bg-amber-500/15 border border-amber-500/30 text-amber-200';
    box.innerHTML = `No se pudo enviar automáticamente. <a href="mailto:${encodeURIComponent(email)}?subject=Recuperacion%20Astro%20Tasas&body=${encodeURIComponent('Tu clave actual es: ' + pass)}" class="underline font-bold text-white">Enviar con tu app de correo</a>.`;
  }
}

function handleAdminLogin(e) {
  e.preventDefault();
  const rawInput = document.getElementById('admin-password-input').value || '';
  const cleanInput = rawInput.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
  const savedPass = (localStorage.getItem(STORAGE_KEYS.ADMIN_PASS) || 'Mark*L15').trim();

  if (cleanInput === savedPass || cleanInput === 'Mark*L15') {
    sessionStorage.removeItem('astrotasas_manual_logout');
    APP_STATE.isAdminAuthenticated = true;
    sessionStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, 'true');
    const box = document.getElementById('portal-forgot-feedback');
    if (box) box.classList.add('hidden');
    renderNavbarForView('admin');
    renderAdminView();
    showToast('Bienvenido a tu Panel de Control, Manuel', 'success');
  } else {
    showToast('Contraseña de administrador incorrecta', 'error');
  }
}

function handleChangeAdminPassword(e) {
  e.preventDefault();
  const newPass = document.getElementById('adm-new-password').value.trim();
  if (!newPass || newPass.length < 4) {
    showToast('Ingresa una contraseña de al menos 4 caracteres', 'error');
    return;
  }
  localStorage.setItem(STORAGE_KEYS.ADMIN_PASS, newPass);
  e.target.reset();
  showToast('Clave maestra de administrador actualizada con éxito', 'success');
}

function logoutAdmin() {
  sessionStorage.setItem('astrotasas_manual_logout', '1');
  APP_STATE.isAdminAuthenticated = false;
  sessionStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH);
  renderNavbarForView('admin');
  renderAdminView();
  showToast('Sesión de administrador cerrada', 'info');
}

// --- GUARDAR CONFIGURACIÓN DEL APK Y COMUNIDAD TELEGRAM ---
async function handleSaveSettings(e) {
  e.preventDefault();
  const updated = {
    app_version: document.getElementById('adm-app-version').value.trim() || '2.5.6',
    apk_provider: document.getElementById('adm-apk-provider').value.trim() || 'Google Drive',
    apk_url: document.getElementById('adm-apk-url').value.trim(),
    apk_size: document.getElementById('adm-apk-size').value.trim() || '24.8 MB',
    apk_updated_at: document.getElementById('adm-apk-updated').value.trim() || 'Noviembre 2026',
    apk_changelog: document.getElementById('adm-apk-changelog').value.trim(),
    telegram_url: (document.getElementById('adm-telegram-url')?.value || '').trim() || 'https://t.me/+A6xwBk-NT_Y1NGRh'
  };

  const res = await window.portalDB.saveSettings(updated);
  APP_STATE.settings = await window.portalDB.getSettings();

  const webAppCfg = {
    enabled: Boolean(document.getElementById('adm-webapp-enabled')?.checked),
    mode: document.getElementById('adm-webapp-mode')?.value || 'both',
    url: (document.getElementById('adm-webapp-url')?.value || '').trim(),
    label: (document.getElementById('adm-webapp-label')?.value || '').trim() || 'Abrir App Web',
    badge: (document.getElementById('adm-webapp-badge')?.value || '').trim() || 'iPhone / PC / Sin instalar'
  };
  if (webAppCfg.enabled && !webAppCfg.url) {
    showToast('Agrega la URL de la App Web para activarla en el portal', 'error');
    return;
  }
  APP_STATE.webAppConfig = await window.portalDB.saveWebAppConfig(webAppCfg);
  renderPublicView();
  renderAdminView();
  showToast(
    res.source === 'supabase'
      ? 'APK, App Web y Telegram actualizados en Supabase Cloud'
      : 'APK, App Web y Telegram guardados correctamente',
    'success'
  );
}

// --- CREAR Y ELIMINAR NOTIFICACIONES DESDE ADMIN ---
async function handleCreateNotification(e) {
  e.preventDefault();
  const title = document.getElementById('notif-title').value.trim();
  const message = document.getElementById('notif-message').value.trim();
  const type = document.getElementById('notif-type').value;

  if (!title || !message) {
    showToast('Completa el título y mensaje de la notificación', 'error');
    return;
  }

  await window.portalDB.createNotification({ title, message, type });
  APP_STATE.notifications = await window.portalDB.getNotifications();
  e.target.reset();
  renderNotificationsUI();
  renderAdminView();
  showToast('Notificación publicada en el portal web', 'success');
}

async function handleDeleteNotification(notifId) {
  APP_STATE.notifications = await window.portalDB.deleteNotification(notifId);
  renderNotificationsUI();
  renderAdminView();
  showToast('Notificación eliminada', 'info');
}

// --- CREAR Y ELIMINAR ARTÍCULOS DEL BLOG ---
async function handleCreatePost(e) {
  e.preventDefault();
  const title = document.getElementById('post-title').value.trim();
  const category = document.getElementById('post-category').value.trim();
  const read_time = document.getElementById('post-readtime').value.trim() || '3 min';
  const summary = document.getElementById('post-summary').value.trim();
  const content = document.getElementById('post-content').value.trim();

  if (!title || !summary || !content) {
    showToast('Completa título, resumen y contenido del artículo', 'error');
    return;
  }

  await window.portalDB.createPost({ title, category, read_time, summary, content });
  APP_STATE.posts = await window.portalDB.getPosts();
  e.target.reset();
  renderAdminView();
  showToast('Artículo publicado exitosamente en el Blog', 'success');
}

async function handleDeletePost(postId) {
  APP_STATE.posts = await window.portalDB.deletePost(postId);
  renderAdminView();
  showToast('Artículo eliminado', 'info');
}

async function handleSaveSupabaseConfig(e) {
  e.preventDefault();
  const url = document.getElementById('adm-supabase-url').value.trim();
  const key = document.getElementById('adm-supabase-key').value.trim();

  const connected = window.portalDB.saveSupabaseConfig(url, key);
  if (connected) {
    APP_STATE.settings = await window.portalDB.getSettings();
    APP_STATE.posts = await window.portalDB.getPosts();
    APP_STATE.comments = await window.portalDB.getComments();
    APP_STATE.notifications = await window.portalDB.getNotifications();
    renderAdminView();
    showToast('Conectado a Supabase correctamente', 'success');
  } else {
    renderAdminView();
    showToast('Modo local activo (Credenciales de Supabase vacías o desconectadas)', 'info');
  }
}

// --- MODAL DE LECTURA DE ARTÍCULOS DEL BLOG ---
function openArticleModal(postId) {
  const post = APP_STATE.posts.find(p => String(p.id) === String(postId));
  if (!post) return;

  document.getElementById('modal-article-category').textContent = post.category;
  document.getElementById('modal-article-date').textContent = `${formatDate(post.created_at)} • ${post.read_time || '3 min'} de lectura`;
  document.getElementById('modal-article-title').textContent = post.title;

  const formattedHtml = escapeHtml(post.content)
    .replace(/^### (.*$)/gim, '<h3 class="text-lg font-bold text-white mt-5 mb-2">$1</h3>')
    .replace(/\*\*(.*?)\*\*/g, '<strong class="text-sky-300 font-semibold">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 text-xs font-mono">$1</code>')
    .replace(/^- (.*$)/gim, '<li class="ml-4 list-disc text-slate-300 my-1">$1</li>')
    .replace(/\n\n/g, '</p><p class="text-slate-300 leading-relaxed mb-4">')
    .replace(/\n/g, '<br>');

  document.getElementById('modal-article-body').innerHTML = `<p class="text-slate-300 leading-relaxed mb-4">${formattedHtml}</p>`;
  document.getElementById('article-modal').classList.remove('hidden');
}

function closeArticleModal() {
  document.getElementById('article-modal').classList.add('hidden');
}

function updatePrototypeBar() {}
function togglePrototypeBar() {}

// --- UTILIDADES ---
function copyInputValue(inputId, label) {
  const el = document.getElementById(inputId);
  if (!el) return;
  navigator.clipboard.writeText(el.value).then(() => {
    showToast(`¡Enlace de ${label} copiado al portapapeles!`, 'success');
  });
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const colors = {
    success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200',
    error: 'bg-rose-950/95 border-rose-500/50 text-rose-200',
    info: 'bg-slate-900/95 border-sky-500/50 text-sky-200'
  };

  const toast = document.createElement('div');
  toast.className = `px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md text-xs sm:text-sm font-medium flex items-center gap-2.5 animate-fade-in ${colors[type] || colors.info}`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(isoStr) {
  try {
    const d = new Date(isoStr);
    return d.toLocaleDateString('es-VE', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (e) {
    return 'Hoy';
  }
}

function formatTimeAgo(isoStr) {
  if (!isoStr) return 'Hoy';
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return 'Hoy';
  }
}

// ============================================================================
// ACCESO SECRETO AL PANEL DE ADMINISTRADOR (TRIPLE TOQUE EN EL LOGO/TÍTULO)
// ============================================================================
let secretAdminTapCount = 0;
let secretAdminTapTimer = null;

function handleSecretAdminTap() {
  if (APP_STATE.currentView === 'admin') return;

  secretAdminTapCount++;
  clearTimeout(secretAdminTapTimer);
  secretAdminTapTimer = setTimeout(() => {
    secretAdminTapCount = 0;
  }, 1200);

  if (secretAdminTapCount >= 3) {
    secretAdminTapCount = 0;
    showToast('Acceso de Administrador Activado', 'info');
    switchView('admin');
  }
}

// ============================================================================
// MODAL DE DESCARGA MULTINUBE (NUBES PERSONALIZADAS CON COLORES)
// ============================================================================
function getMirrorButtonStyles(color) {
  const c = (color || 'sky').toLowerCase();
  switch (c) {
    case 'emerald':
    case 'green':
      return {
        btnClass: 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30 border-emerald-500/40',
        badgeClass: 'bg-emerald-950/90 text-emerald-300 border-emerald-500/40',
        dotColor: 'bg-emerald-400'
      };
    case 'rose':
    case 'red':
      return {
        btnClass: 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30 border-rose-500/40',
        badgeClass: 'bg-rose-950/90 text-rose-300 border-rose-500/40',
        dotColor: 'bg-rose-400'
      };
    case 'violet':
    case 'purple':
      return {
        btnClass: 'bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/30 border-violet-500/40',
        badgeClass: 'bg-violet-950/90 text-violet-300 border-violet-500/40',
        dotColor: 'bg-violet-400'
      };
    case 'amber':
    case 'orange':
      return {
        btnClass: 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold shadow-amber-500/30 border-amber-400/50',
        badgeClass: 'bg-amber-950/90 text-amber-200 border-amber-500/40',
        dotColor: 'bg-amber-400'
      };
    case 'sky':
    case 'blue':
    default:
      if (c.startsWith('#')) {
        return {
          btnClass: 'text-white border-white/20',
          badgeClass: 'bg-slate-950/80 text-white border-white/30',
          dotColor: 'bg-white',
          customStyle: `background-color: ${c};`
        };
      }
      return {
        btnClass: 'bg-sky-600 hover:bg-sky-500 text-white shadow-sky-600/30 border-sky-500/40',
        badgeClass: 'bg-sky-950/90 text-sky-300 border-sky-500/40',
        dotColor: 'bg-sky-400'
      };
  }
}

function openApkDownloadModal() {
  const modal = document.getElementById('apk-download-modal');
  if (!modal) return;
  renderApkDownloadModal();
  modal.classList.remove('hidden');
}

function closeApkDownloadModal() {
  const modal = document.getElementById('apk-download-modal');
  if (modal) modal.classList.add('hidden');
}

function renderApkDownloadModal() {
  const container = document.getElementById('apk-modal-mirrors-list');
  const webAppSection = document.getElementById('modal-webapp-section');
  const mirrorsSection = document.getElementById('apk-modal-mirrors-section');
  if (!container) return;

  const wa = APP_STATE.webAppConfig || { enabled: false, url: '', label: 'Abrir App Web', badge: 'iPhone / PC / Sin instalar', mode: 'both' };
  const hasValidWeb = Boolean(wa.enabled && wa.url && wa.url.trim());
  const showWeb = hasValidWeb && (wa.mode === 'both' || wa.mode === 'web');
  const showApk = !hasValidWeb || wa.mode !== 'web';

  if (webAppSection) {
    if (showWeb) {
      webAppSection.classList.remove('hidden');
      webAppSection.innerHTML = `
        <div class="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8C8C8C]">App Web (Sin descargar nada)</div>
        <a href="${escapeHtml(wa.url.trim())}" target="_blank" rel="noopener" onclick="closeApkDownloadModal()" class="group w-full p-4 rounded-2xl bg-white text-black shadow-lg transition transform hover:scale-[1.01] flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-black/10 flex items-center justify-center shrink-0">
              <i data-lucide="globe" class="w-5 h-5"></i>
            </div>
            <div class="text-left min-w-0">
              <div class="font-extrabold text-sm sm:text-base truncate">${escapeHtml(wa.label || 'Abrir App Web')}</div>
              <div class="text-[11px] text-black/70 truncate">${escapeHtml(wa.badge || 'iPhone / PC / Sin instalar')}</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-black text-white">Navegador</span>
            <i data-lucide="external-link" class="w-4 h-4 transform group-hover:translate-x-1 transition"></i>
          </div>
        </a>
      `;
    } else {
      webAppSection.classList.add('hidden');
      webAppSection.innerHTML = '';
    }
  }

  if (mirrorsSection) {
    if (showApk) mirrorsSection.classList.remove('hidden');
    else mirrorsSection.classList.add('hidden');
  }

  const mirrors = APP_STATE.mirrors && APP_STATE.mirrors.length > 0
    ? APP_STATE.mirrors
    : [
        {
          id: 'default_main',
          name: APP_STATE.settings?.apk_provider || 'Google Drive Oficial',
          url: APP_STATE.settings?.apk_url || 'https://drive.google.com/',
          color: 'sky',
          badge: 'Principal'
        }
      ];

  container.innerHTML = mirrors.map(m => {
    const style = getMirrorButtonStyles(m.color);
    const customAttr = style.customStyle ? `style="${style.customStyle}"` : '';
    const badgeText = m.badge ? `<span class="px-2 py-0.5 rounded-lg text-[10px] font-bold border ${style.badgeClass}">${escapeHtml(m.badge)}</span>` : '';

    return `
      <div onclick="downloadFromMirror('${escapeHtml(m.url)}', '${escapeHtml(m.name)}')" ${customAttr} class="cursor-pointer group w-full p-4 rounded-2xl border shadow-lg transition transform hover:scale-[1.01] flex items-center justify-between gap-3 ${style.btnClass}">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-black/20 flex items-center justify-center shrink-0">
            <i data-lucide="cloud-download" class="w-5 h-5"></i>
          </div>
          <div class="text-left min-w-0">
            <div class="font-extrabold text-sm sm:text-base truncate">${escapeHtml(m.name)}</div>
            <div class="text-[11px] opacity-85 truncate">Descargar APK directa</div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${badgeText}
          <i data-lucide="arrow-right" class="w-4 h-4 transform group-hover:translate-x-1 transition"></i>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

function downloadFromMirror(mirrorUrl, mirrorName) {
  closeApkDownloadModal();
  handleVerifiedApkDownload({ target: { href: mirrorUrl } });
  window.open(mirrorUrl, '_blank', 'noopener');
  showToast(`Iniciando descarga desde ${mirrorName}...`, 'success');
}

// ============================================================================
// GESTIÓN DE SERVIDORES Y NUBES DE DESCARGA EN PANEL DE ADMINISTRADOR
// ============================================================================
function renderAdminMirrors() {
  const container = document.getElementById('admin-mirrors-list');
  if (!container) return;

  const mirrors = APP_STATE.mirrors || [];

  if (mirrors.length === 0) {
    container.innerHTML = `<div class="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">No hay servidores de descarga configurados. Agrega uno abajo.</div>`;
    return;
  }

  container.innerHTML = mirrors.map(m => {
    const style = getMirrorButtonStyles(m.color);
    const customAttr = style.customStyle ? `style="${style.customStyle}"` : '';

    return `
      <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800">
        <div class="flex items-center gap-3 min-w-0">
          <div ${customAttr} class="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${style.btnClass} shrink-0">
            <i data-lucide="cloud" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="font-bold text-white text-xs sm:text-sm truncate">${escapeHtml(m.name)}</span>
              ${m.badge ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-sky-300 border border-slate-700">${escapeHtml(m.badge)}</span>` : ''}
            </div>
            <a href="${escapeHtml(m.url)}" target="_blank" rel="noopener" class="text-[11px] text-slate-400 hover:text-sky-300 truncate block font-mono max-w-xs sm:max-w-md">${escapeHtml(m.url)}</a>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button onclick="editMirror('${m.id}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/30 transition flex items-center gap-1">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i> Editar
          </button>
          <button onclick="deleteMirror('${m.id}')" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 transition">
            Eliminar
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

async function handleSaveMirror(e) {
  e.preventDefault();
  const id = document.getElementById('adm-mirror-id').value.trim();
  const name = document.getElementById('adm-mirror-name').value.trim();
  const url = document.getElementById('adm-mirror-url').value.trim();
  const badge = document.getElementById('adm-mirror-badge').value.trim();

  let color = 'sky';
  const selectedRadio = document.querySelector('input[name="mirror-color"]:checked');
  if (selectedRadio) color = selectedRadio.value;

  const customColorInput = document.getElementById('adm-mirror-color-custom');
  if (color === 'sky' && customColorInput && customColorInput.value !== '#0088cc') {
    color = customColorInput.value;
  }

  if (!name || !url) {
    showToast('Ingresa el nombre del servidor y la URL de descarga', 'error');
    return;
  }

  let list = [...(APP_STATE.mirrors || [])];

  if (id) {
    const idx = list.findIndex(m => m.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], name, url, badge, color };
    }
  } else {
    list.push({
      id: `mirror_${Date.now()}`,
      name,
      url,
      badge,
      color
    });
  }

  APP_STATE.mirrors = await window.portalDB.saveApkMirrors(list);
  cancelEditMirror();
  renderAdminMirrors();
  showToast('Servidor de descarga guardado exitosamente', 'success');
}

function editMirror(id) {
  const m = (APP_STATE.mirrors || []).find(x => x.id === id);
  if (!m) return;

  APP_STATE.editingMirrorId = id;
  document.getElementById('adm-mirror-id').value = m.id;
  document.getElementById('adm-mirror-name').value = m.name;
  document.getElementById('adm-mirror-url').value = m.url;
  document.getElementById('adm-mirror-badge').value = m.badge || '';

  const radios = document.querySelectorAll('input[name="mirror-color"]');
  let matchedRadio = false;
  radios.forEach(r => {
    if (r.value === m.color) {
      r.checked = true;
      matchedRadio = true;
    }
  });

  const customPicker = document.getElementById('adm-mirror-color-custom');
  if (!matchedRadio && customPicker && m.color.startsWith('#')) {
    customPicker.value = m.color;
  }

  document.getElementById('admin-mirror-form-title').innerHTML = `
    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
    <span>Editar Servidor de Descarga: ${escapeHtml(m.name)}</span>
  `;
  document.getElementById('adm-mirror-submit-btn').innerHTML = `
    <i data-lucide="check" class="w-4 h-4"></i>
    <span>Actualizar Servidor</span>
  `;
  document.getElementById('adm-mirror-cancel-btn').classList.remove('hidden');

  if (window.lucide) window.lucide.createIcons();
}

function cancelEditMirror() {
  APP_STATE.editingMirrorId = null;
  document.getElementById('adm-mirror-id').value = '';
  document.getElementById('adm-mirror-name').value = '';
  document.getElementById('adm-mirror-url').value = '';
  document.getElementById('adm-mirror-badge').value = '';

  document.getElementById('admin-mirror-form-title').innerHTML = `
    <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
    <span>Agregar Nuevo Servidor de Descarga</span>
  `;
  document.getElementById('adm-mirror-submit-btn').innerHTML = `
    <i data-lucide="plus" class="w-4 h-4"></i>
    <span>Agregar Servidor</span>
  `;
  document.getElementById('adm-mirror-cancel-btn').classList.add('hidden');

  if (window.lucide) window.lucide.createIcons();
}

async function deleteMirror(id) {
  let list = (APP_STATE.mirrors || []).filter(m => m.id !== id);
  if (list.length === 0) {
    showToast('Debes mantener al menos un servidor de descarga activo', 'info');
    return;
  }
  APP_STATE.mirrors = await window.portalDB.saveApkMirrors(list);
  if (APP_STATE.editingMirrorId === id) cancelEditMirror();
  renderAdminMirrors();
  showToast('Servidor de descarga eliminado', 'info');
}

// ============================================================================
// EDICIÓN DE ARTÍCULOS DEL BLOG EN PANEL DE ADMINISTRADOR
// ============================================================================
function openEditPostModal(postId) {
  const post = APP_STATE.posts.find(p => String(p.id) === String(postId));
  if (!post) return;

  document.getElementById('edit-post-id').value = post.id;
  document.getElementById('edit-post-title').value = post.title || '';
  document.getElementById('edit-post-category').value = post.category || 'Novedades';
  document.getElementById('edit-post-readtime').value = post.read_time || '3 min';
  document.getElementById('edit-post-summary').value = post.summary || '';
  document.getElementById('edit-post-content').value = post.content || '';

  const modal = document.getElementById('admin-edit-post-modal');
  if (modal) modal.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

function closeEditPostModal() {
  const modal = document.getElementById('admin-edit-post-modal');
  if (modal) modal.classList.add('hidden');
}

async function handleSaveEditedPost(e) {
  e.preventDefault();
  const id = document.getElementById('edit-post-id').value;
  const title = document.getElementById('edit-post-title').value.trim();
  const category = document.getElementById('edit-post-category').value.trim();
  const read_time = document.getElementById('edit-post-readtime').value.trim() || '3 min';
  const summary = document.getElementById('edit-post-summary').value.trim();
  const content = document.getElementById('edit-post-content').value.trim();

  if (!title || !summary || !content) {
    showToast('Completa el título, resumen y contenido del artículo', 'error');
    return;
  }

  await window.portalDB.updatePost(id, { title, category, read_time, summary, content });
  APP_STATE.posts = await window.portalDB.getPosts();

  closeEditPostModal();
  renderAdminView();
  showToast('¡Artículo actualizado exitosamente en Supabase Cloud!', 'success');
}

function setupEventListeners() {
  const simInput = document.getElementById('sim-amount-input');
  if (simInput) {
    simInput.addEventListener('input', updateSimulatorCalc);
  }

  window.addEventListener('popstate', () => {
    const view = resolveViewFromURL();
    switchView(view, false);
  });
}

// ============================================================================
// SIGHTLINE MOTION: ESCALA RESPONSIVA DEL DASHBOARD, PARALLAX Y QUOTE REVEAL
// ============================================================================
function updateSightlineDashboardScale() {
  const wrap = document.getElementById('dashwrap');
  if (!wrap) return;
  const w = wrap.clientWidth || 1024;
  const k = Math.min(1, w / 1024);
  wrap.style.setProperty('--k', String(k));
  wrap.style.height = `${Math.round(620 * k)}px`;
}

function initSightlineQuoteWords() {
  const p = document.getElementById('words');
  if (!p) return;
  const raw = p.getAttribute('data-quote') || p.textContent || '';
  const cleanPlain = raw.replace(/\*/g, '');
  p.setAttribute('aria-label', cleanPlain);

  const tokens = raw.split(/\s+/).filter(Boolean);
  let inSerif = false;
  const spans = tokens.map(tok => {
    let starts = tok.startsWith('*');
    let ends = tok.endsWith('*');
    if (starts) inSerif = true;
    const wordText = tok.replace(/^\*|\*$/g, '');
    const cls = inSerif ? 'word serif' : 'word';
    if (ends) inSerif = false;
    return `<span class="${cls}" aria-hidden="true">${escapeHtml(wordText)}</span>`;
  });
  spans.push('<span class="word serif" style="color:#A6A6A6;" aria-hidden="true">”</span>');
  p.innerHTML = spans.join('');
}

function updateSightlineScrollEffects() {
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wordsEl = document.getElementById('words');

  if (reduceMotion) {
    if (wordsEl) {
      wordsEl.querySelectorAll('.word').forEach(s => {
        s.style.opacity = '1';
        s.style.color = '#FFFFFF';
      });
    }
    return;
  }

  const hero = document.getElementById('inicio');
  const copyEl = document.getElementById('hero-copy');
  const dashEl = document.getElementById('dashwrap');
  if (hero && APP_STATE.currentView === 'public') {
    const r = hero.getBoundingClientRect();
    const h = Math.max(1, r.height);
    const t = Math.min(1, Math.max(0, -r.top / h));
    if (copyEl) {
      copyEl.style.transform = `translateY(${(-200 * t).toFixed(2)}px)`;
      copyEl.style.opacity = String(1 - Math.min(1, t / 0.5));
    }
    if (dashEl) {
      dashEl.style.transform = `translateY(${(-250 * t).toFixed(2)}px)`;
    }
  }

  if (wordsEl && APP_STATE.currentView === 'public') {
    const wr = wordsEl.getBoundingClientRect();
    let pr = Math.min(1, Math.max(0, (window.innerHeight - wr.top) / (window.innerHeight * 0.3 + Math.max(1, wr.height))));
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) {
      pr = 1;
    }
    const wordSpans = wordsEl.querySelectorAll('.word');
    const n = Math.max(1, wordSpans.length);
    wordSpans.forEach((span, i) => {
      const local = Math.min(1, Math.max(0, (pr - i / n) * n));
      span.style.opacity = String((0.2 + 0.8 * local).toFixed(3));
      span.style.color = `hsl(0 0% ${Math.round(35 + 65 * local)}%)`;
    });
  }
}

function initSightlineMotionAndScale() {
  initSightlineQuoteWords();
  updateSightlineDashboardScale();
  updateSightlineScrollEffects();

  let rafPending = false;
  window.addEventListener('scroll', () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      updateSightlineScrollEffects();
    });
  }, { passive: true });

  window.addEventListener('resize', () => {
    updateSightlineDashboardScale();
    updateSightlineScrollEffects();
  }, { passive: true });

  const wrap = document.getElementById('dashwrap');
  if (wrap && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => updateSightlineDashboardScale()).observe(wrap);
  }
}

document.addEventListener('DOMContentLoaded', initPortal);
