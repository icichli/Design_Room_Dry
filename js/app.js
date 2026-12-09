(() => {
  'use strict';

  /* ========================================================================
     CONSTANTS & METADATA
     ======================================================================== */
  const STORAGE_KEY = 'electrocad_project_v1';
  const THEME_KEY = 'electrocad_theme_v1';
  const CLOUD_KEY = 'electrocad_cloud_v1';
  const BACKUPS_KEY = 'electrocad_daily_backups_v1';
  const DATA_URL = './data/project.json';
  const DEFAULT_CLOUD_URL = 'https://script.google.com/macros/s/AKfycbztYxZIoN3jbPLoemkieAETQZyM7KnDpDX0KFvDj2aBzdOPt8sBqJKS16EgC95snyeF2A/exec';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const DEFAULT_PROJECT = {
    projectName: 'Ремонт комнаты',
    version: '1.0',
    units: 'mm',
    walls: [
      {
        id: 'wall-1',
        name: 'Стена 1',
        width: 3500,
        height: 2650,
        openings: [],
        designLayers: [],
        furniture: [],
        outlets: [],
        chases: []
      }
    ]
  };

  const POINT_TYPES = {
    socket: { label: 'Розетка 220В', short: '220В', colorVar: '--pt-socket', hex: '#f59e0b', defaultY: 300 },
    utp: { label: 'Интернет (UTP)', short: 'UTP', colorVar: '--pt-utp', hex: '#06b6d4', defaultY: 300 },
    switch: { label: 'Выключатель', short: 'Выкл', colorVar: '--pt-switch', hex: '#10b981', defaultY: 900 },
    sconce: { label: 'Вывод под бра / светильник', short: 'Бра', colorVar: '--pt-sconce', hex: '#eab308', defaultY: 1600 },
    ceiling_light: { label: 'Свет под потолком / подсветка', short: 'Пот', colorVar: '--pt-ceiling', hex: '#38bdf8', defaultY: 2550 },
    tv_ac: { label: 'Вывод под ТВ / кондиционер', short: 'ТВ/К', colorVar: '--pt-tvac', hex: '#a855f7', defaultY: 1200 }
  };

  const SWITCH_VARIANTS = ['1-клавишный', '2-клавишный', 'проходной'];
  const TVAC_VARIANTS = ['ТВ', 'Кондиционер'];
  const OPENING_TYPES = {
    door: 'Дверь',
    window: 'Окно',
    niche: 'Ниша / Проём'
  };

  /* ========================================================================
     APPLICATION STATE
     ======================================================================== */
  const state = {
    project: null,
    activeTab: 'wall-1', // 'overview' | wall.id
    activeTool: 'select', // 'select' | 'pan' | 'point-<type>' | 'route' | 'furniture' | 'opening'
    newPointStatus: 'planned', // 'planned' | 'existing'
    selection: null, // { kind: 'point'|'furniture'|'opening'|'route'|'design', id: string }
    scheduleFilter: 'all',
    syncSource: 'Инициализация',
    viewBox: { x: -300, y: -250, w: 4100, h: 3150 },
    history: [],
    historyIndex: -1,
    interaction: null, // active drag/pan/resize/draw
    pendingPlacement: null, // tap/aim preview before placing on pointerup
    routeDraft: null, // { points: [{x,y}], cursor: {x,y} }
    fineSnap: false, // 1mm precision toggle for touchscreens
    spacePressed: false,
    shiftPressed: false,
    lastCursorWorld: null,
    cloud: {
      webAppUrl: '',
      editor: 'Я',
      secret: '',
      autoSync: true,
      lastRev: 0,
      status: 'disconnected', // 'disconnected' | 'synced' | 'saving' | 'conflict' | 'error'
      conflictInfo: null
    }
  };

  /* ========================================================================
     DOM REFERENCES
     ======================================================================== */
  const dom = {
    wallTabs: document.getElementById('wall-tabs'),
    syncStatus: document.getElementById('sync-status'),
    btnAddWall: document.getElementById('btn-add-wall'),
    btnTheme: document.getElementById('btn-theme'),
    iconSun: document.getElementById('icon-theme-sun'),
    iconMoon: document.getElementById('icon-theme-moon'),
    btnDownloadJson: document.getElementById('btn-download-json'),
    btnImportJson: document.getElementById('btn-import-json'),
    inputImportJson: document.getElementById('input-import-json'),
    btnRefreshRepo: document.getElementById('btn-refresh-repo'),
    btnCopyLink: document.getElementById('btn-copy-link'),
    btnCloudSync: document.getElementById('btn-cloud-sync'),
    cloudBtnLabel: document.getElementById('cloud-btn-label'),
    btnPrint: document.getElementById('btn-print'),

    leftToolbar: document.getElementById('left-toolbar'),
    rightSidebar: document.getElementById('right-sidebar'),
    overviewPanel: document.getElementById('overview-panel'),
    canvasPanel: document.getElementById('canvas-panel'),

    inputProjectName: document.getElementById('input-project-name'),
    overviewStats: document.getElementById('overview-stats'),
    overviewWallsGrid: document.getElementById('overview-walls-grid'),
    overviewSummaryTable: document.getElementById('overview-summary-table'),
    btnOverviewAddWall: document.getElementById('btn-overview-add-wall'),

    btnModePlanned: document.getElementById('btn-mode-planned'),
    btnModeExisting: document.getElementById('btn-mode-existing'),
    btnUndo: document.getElementById('btn-undo'),
    btnRedo: document.getElementById('btn-redo'),
    btnFitView: document.getElementById('btn-fit-view'),

    hudToolHint: document.getElementById('hud-tool-hint'),
    hudCoords: document.getElementById('hud-coords'),
    btnSnapToggle: document.getElementById('btn-snap-toggle'),
    btnPlaceCenter: document.getElementById('btn-place-center'),
    btnWallSettings: document.getElementById('btn-wall-settings'),
    btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
    routeTouchHud: document.getElementById('route-touch-hud'),
    routeTouchInfo: document.getElementById('route-touch-info'),
    btnRouteFinish: document.getElementById('btn-route-finish'),
    btnRouteCancel: document.getElementById('btn-route-cancel'),

    svgHost: document.getElementById('svg-host'),
    cadSvg: document.getElementById('cad-svg'),
    rulerTop: document.getElementById('ruler-top'),
    rulerLeft: document.getElementById('ruler-left'),
    layerRoomBg: document.getElementById('layer-room-bg'),
    layerGrid: document.getElementById('layer-grid'),
    layerDesign: document.getElementById('layer-design'),
    layerOpenings: document.getElementById('layer-openings'),
    layerFurniture: document.getElementById('layer-furniture'),
    layerRoutes: document.getElementById('layer-routes'),
    layerPointsExisting: document.getElementById('layer-points-existing'),
    layerPointsPlanned: document.getElementById('layer-points-planned'),
    layerDimensions: document.getElementById('layer-dimensions'),
    layerOverlay: document.getElementById('layer-overlay'),

    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    btnZoomIn: document.getElementById('btn-zoom-in'),

    scheduleDrawer: document.getElementById('schedule-drawer'),
    btnToggleSchedule: document.getElementById('btn-toggle-schedule'),
    scheduleSummary: document.getElementById('schedule-summary'),
    scheduleFilterStatus: document.getElementById('schedule-filter-status'),
    scheduleTbody: document.getElementById('schedule-tbody'),
    scheduleEmpty: document.getElementById('schedule-empty'),

    layersList: document.getElementById('layers-list'),
    designLayersList: document.getElementById('design-layers-list'),
    btnAddDesignPath: document.getElementById('btn-add-design-path'),
    btnAddDesignFile: document.getElementById('btn-add-design-file'),
    inputDesignFile: document.getElementById('input-design-file'),

    inspectorTitle: document.getElementById('inspector-title'),
    btnDeselect: document.getElementById('btn-deselect'),
    inspectorBody: document.getElementById('inspector-body'),

    printSheet: document.getElementById('print-sheet'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalClose: document.getElementById('modal-close'),
    toastContainer: document.getElementById('toast-container')
  };

  /* ========================================================================
     UTILITIES
     ======================================================================== */
  function uid(prefix = 'id') {
    return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function roundInt(val) {
    return Math.round(Number(val) || 0);
  }

  function snapVal(val, free = false) {
    if (free) return Math.round(val);
    return Math.round(val / 10) * 10;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    if (textContent !== null) el.textContent = textContent;
    return el;
  }

  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  function defaultWallLayers() {
    return {
      dimensions: { visible: true },
      pointsPlanned: { visible: true, locked: false },
      pointsExisting: { visible: true, locked: false },
      routes: { visible: true, locked: false },
      furniture: { visible: true, locked: false },
      openings: { visible: true, locked: false },
      design: { visible: true, locked: false }
    };
  }

  function normalizeWall(raw, idx) {
    const width = Math.max(300, roundInt(raw.width ?? 3500));
    const height = Math.max(300, roundInt(raw.height ?? 2650));
    const baseLayers = defaultWallLayers();
    const rawLayers = raw.layers || {};
    const layers = {};
    for (const key of Object.keys(baseLayers)) {
      layers[key] = { ...baseLayers[key], ...(rawLayers[key] || {}) };
    }
    return {
      id: raw.id || `wall-${idx + 1}`,
      name: raw.name || `Стена ${idx + 1} (${width}×${height})`,
      width,
      height,
      layers,
      openings: Array.isArray(raw.openings) ? raw.openings.map((o) => ({
        id: o.id || uid('op'),
        type: OPENING_TYPES[o.type] ? o.type : 'door',
        name: o.name || OPENING_TYPES[o.type] || 'Проём',
        x: roundInt(o.x ?? 200),
        y: roundInt(o.y ?? 0),
        width: Math.max(100, roundInt(o.width ?? 900)),
        height: Math.max(100, roundInt(o.height ?? 2100))
      })) : [],
      designLayers: Array.isArray(raw.designLayers) ? raw.designLayers.map((d, di) => ({
        id: d.id || uid('des'),
        name: d.name || `Дизайн ${di + 1}`,
        src: d.src || '',
        x: roundInt(d.x ?? 0),
        y: roundInt(d.y ?? 0),
        width: Math.max(50, roundInt(d.width ?? width)),
        height: Math.max(50, roundInt(d.height ?? height)),
        opacity: clamp(roundInt(d.opacity ?? 75), 0, 100),
        blendMode: d.blendMode === 'multiply' ? 'multiply' : 'normal',
        visible: d.visible !== false,
        locked: Boolean(d.locked),
        aspect: Number(d.aspect) || null
      })) : [],
      furniture: Array.isArray(raw.furniture) ? raw.furniture.map((f, fi) => ({
        id: f.id || uid('furn'),
        name: f.name || `Мебель ${fi + 1}`,
        x: roundInt(f.x ?? 200),
        y: roundInt(f.y ?? 0),
        width: Math.max(50, roundInt(f.width ?? 1200)),
        height: Math.max(50, roundInt(f.height ?? 750)),
        note: f.note || ''
      })) : [],
      cableRoutes: Array.isArray(raw.chases ?? raw.cableRoutes) ? (raw.chases ?? raw.cableRoutes).map((r) => ({
        id: r.id || uid('rt'),
        status: r.status === 'existing' ? 'existing' : 'planned',
        group: r.group || '',
        note: r.note || '',
        points: Array.isArray(r.points) ? r.points.map((p) => ({ x: roundInt(p.x), y: roundInt(p.y) })) : []
      })).filter((r) => r.points.length >= 2) : [],
      electricalPoints: Array.isArray(raw.outlets ?? raw.electricalPoints) ? (raw.outlets ?? raw.electricalPoints).map((p) => ({
        id: p.id || uid('pt'),
        type: POINT_TYPES[p.type] ? p.type : 'socket',
        status: p.status === 'existing' ? 'existing' : 'planned',
        x: roundInt(p.x ?? 500),
        y: roundInt(p.y ?? 300),
        posts: clamp(roundInt(p.posts ?? 1), 1, 5),
        variant: p.variant || (p.type === 'switch' ? SWITCH_VARIANTS[0] : p.type === 'tv_ac' ? TVAC_VARIANTS[0] : ''),
        group: p.group || '',
        note: p.note || ''
      })) : []
    };
  }

  function normalizeProject(raw) {
    const src = raw && typeof raw === 'object' ? raw : DEFAULT_PROJECT;
    const walls = Array.isArray(src.walls) && src.walls.length > 0
      ? src.walls.map((w, i) => normalizeWall(w, i))
      : DEFAULT_PROJECT.walls.map((w, i) => normalizeWall(w, i));
    return {
      projectName: src.projectName || 'Ремонт комнаты',
      version: String(src.version || '1.0'),
      units: src.units || 'mm',
      walls
    };
  }

  function serializeProject(project, stripInlineDesign = false) {
    return {
      projectName: project.projectName,
      version: project.version || '1.0',
      units: project.units || 'mm',
      walls: project.walls.map((w) => ({
        id: w.id,
        name: w.name,
        width: w.width,
        height: w.height,
        layers: w.layers,
        openings: w.openings,
        designLayers: stripInlineDesign
          ? w.designLayers.filter((d) => !(d.src && d.src.startsWith('data:')))
          : w.designLayers,
        furniture: w.furniture,
        outlets: w.electricalPoints,
        chases: w.cableRoutes
      }))
    };
  }

  function getActiveWall() {
    if (!state.project || state.activeTab === 'overview') return null;
    return state.project.walls.find((w) => w.id === state.activeTab) || state.project.walls[0] || null;
  }

  function computeRouteLengthMm(route) {
    let total = 0;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1];
      const b = route.points[i];
      total += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return Math.round(total);
  }

  function computeWallRoutesTotalMm(wall) {
    return wall.cableRoutes.reduce((sum, r) => sum + computeRouteLengthMm(r), 0);
  }

  function formatMeters(mm) {
    return `${(mm / 1000).toFixed(2)} м`;
  }

  /* ========================================================================
     PERSISTENCE, SYNC & URL HASH COMPRESSION
     ======================================================================== */
  function saveToLocalStorage(sourceLabel = 'Локально (автосохранение)') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.project));
      state.syncSource = sourceLabel;
      updateSyncBadge();
    } catch (err) {
      toast('Недостаточно места в localStorage (уменьшите число встроенных картинок)', 'warn');
    }
  }

  function updateSyncBadge() {
    dom.syncStatus.textContent = state.syncSource;
  }

  function pushHistory() {
    const snap = JSON.stringify(state.project);
    if (state.history[state.historyIndex] === snap) return;
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snap);
    if (state.history.length > 40) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateUndoRedoButtons();
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex -= 1;
    state.project = normalizeProject(JSON.parse(state.history[state.historyIndex]));
    state.selection = null;
    saveToLocalStorage('Отменено (локально)');
    renderAll();
    updateUndoRedoButtons();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex += 1;
    state.project = normalizeProject(JSON.parse(state.history[state.historyIndex]));
    state.selection = null;
    saveToLocalStorage('Повторено (локально)');
    renderAll();
    updateUndoRedoButtons();
  }

  function updateUndoRedoButtons() {
    dom.btnUndo.disabled = state.historyIndex <= 0;
    dom.btnRedo.disabled = state.historyIndex >= state.history.length - 1;
  }

  function commitChange(historyPush = true) {
    if (historyPush) pushHistory();
    saveToLocalStorage('Локальные правки');
    saveDailyLocalBackup(false);
    scheduleCloudPush();
  }

  /* ========================================================================
     DAILY LOCAL BACKUPS & GOOGLE SHEETS CLOUD SYNC
     ======================================================================== */
  function loadCloudConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(CLOUD_KEY) || '{}');
      state.cloud.webAppUrl = raw.webAppUrl !== undefined
        ? String(raw.webAppUrl || '').trim()
        : DEFAULT_CLOUD_URL;
      state.cloud.editor = String(raw.editor || 'Я');
      state.cloud.secret = String(raw.secret || '');
      state.cloud.autoSync = raw.autoSync !== false;
      state.cloud.lastRev = Number(raw.lastRev) || 0;
    } catch (_) {
      state.cloud.webAppUrl = DEFAULT_CLOUD_URL;
    }
    updateCloudBadge();
  }

  function saveCloudConfig() {
    try {
      localStorage.setItem(CLOUD_KEY, JSON.stringify({
        webAppUrl: state.cloud.webAppUrl,
        editor: state.cloud.editor,
        secret: state.cloud.secret,
        autoSync: state.cloud.autoSync,
        lastRev: state.cloud.lastRev
      }));
    } catch (_) {}
  }

  function updateCloudBadge() {
    if (!dom.btnCloudSync) return;
    dom.btnCloudSync.classList.remove('cloud-ok', 'cloud-warn');
    if (!state.cloud.webAppUrl) {
      dom.cloudBtnLabel.textContent = 'Облако / Бэкапы';
      return;
    }
    if (state.cloud.status === 'saving') {
      dom.cloudBtnLabel.textContent = 'Сохранение...';
    } else if (state.cloud.status === 'conflict') {
      dom.cloudBtnLabel.textContent = 'Конфликт версий!';
      dom.btnCloudSync.classList.add('cloud-warn');
    } else if (state.cloud.status === 'error') {
      dom.cloudBtnLabel.textContent = 'Ошибка облака';
      dom.btnCloudSync.classList.add('cloud-warn');
    } else if (state.cloud.status === 'synced') {
      dom.cloudBtnLabel.textContent = `Облако ✓ (v${state.cloud.lastRev})`;
      dom.btnCloudSync.classList.add('cloud-ok');
    } else {
      dom.cloudBtnLabel.textContent = 'Облако (подкл.)';
    }
  }

  function getLocalDailyBackups() {
    try {
      const arr = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveDailyLocalBackup(forceToday = false) {
    if (!state.project) return false;
    const today = new Date().toISOString().slice(0, 10);
    const list = getLocalDailyBackups();
    const existsToday = list.some((b) => b.date === today);
    if (existsToday && !forceToday) return false;

    const entry = {
      date: today,
      createdAt: new Date().toISOString(),
      project: serializeProject(state.project, false)
    };
    const filtered = list.filter((b) => b.date !== today);
    filtered.unshift(entry);
    while (filtered.length > 14) filtered.pop();

    try {
      localStorage.setItem(BACKUPS_KEY, JSON.stringify(filtered));
      return true;
    } catch (_) {
      // Fallback: strip inline data URLs in backup if localStorage quota is tight
      entry.project = serializeProject(state.project, true);
      try {
        localStorage.setItem(BACKUPS_KEY, JSON.stringify(filtered.slice(0, 7)));
        return true;
      } catch (__) {
        return false;
      }
    }
  }

  function buildGasUrl(params = {}) {
    const url = new URL(state.cloud.webAppUrl);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    if (state.cloud.secret) url.searchParams.set('secret', state.cloud.secret);
    return url.toString();
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 9000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function cloudPullProject(silent = false) {
    if (!state.cloud.webAppUrl) return false;
    const resp = await fetchWithTimeout(buildGasUrl({ action: 'get' }), { cache: 'no-store' });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || 'Ошибка чтения из таблицы');
    if (data.exists && data.project) {
      state.project = normalizeProject(data.project);
      if (!state.project.walls.some((w) => w.id === state.activeTab)) {
        state.activeTab = state.project.walls[0]?.id || 'overview';
      }
      state.selection = null;
      state.cloud.lastRev = Number(data.rev) || 1;
      state.cloud.status = 'synced';
      state.cloud.conflictInfo = null;
      saveCloudConfig();
      pushHistory();
      saveToLocalStorage(`Google Таблица (v${state.cloud.lastRev}${data.editor ? `, ${data.editor}` : ''})`);
      renderAll();
      updateCloudBadge();
      if (!silent) toast(`Загружено из Google Таблицы (v${state.cloud.lastRev})`, 'success');
      return true;
    }
    state.cloud.lastRev = 0;
    state.cloud.status = 'synced';
    updateCloudBadge();
    return false;
  }

  let cloudPushTimer = null;
  function scheduleCloudPush() {
    if (!state.cloud.webAppUrl || !state.cloud.autoSync) return;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => {
      cloudPushTimer = null;
      cloudPushProject(false, true).catch(() => {});
    }, 1800);
  }

  async function cloudPushProject(force = false, silent = false) {
    if (!state.cloud.webAppUrl) return null;
    state.cloud.status = 'saving';
    updateCloudBadge();
    try {
      const resp = await fetchWithTimeout(state.cloud.webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'save',
          baseRev: state.cloud.lastRev,
          force,
          editor: state.cloud.editor || 'Без имени',
          secret: state.cloud.secret || '',
          project: serializeProject(state.project, false)
        })
      }, 12000);
      const data = await resp.json();
      if (data.conflict) {
        state.cloud.status = 'conflict';
        state.cloud.conflictInfo = data;
        updateCloudBadge();
        toast(`Конфликт: в Google Таблице уже есть правка от «${data.editor || 'друга'}» (v${data.rev}). Откройте «Облако»!`, 'warn');
        return data;
      }
      if (!data.ok) throw new Error(data.error || 'Ошибка сохранения');
      state.cloud.lastRev = Number(data.rev) || (state.cloud.lastRev + 1);
      state.cloud.status = 'synced';
      state.cloud.conflictInfo = null;
      saveCloudConfig();
      state.syncSource = `Google Таблица (v${state.cloud.lastRev})`;
      updateSyncBadge();
      updateCloudBadge();
      if (!silent) toast(`Сохранено в Google Таблицу (v${state.cloud.lastRev})`, 'success');
      return data;
    } catch (err) {
      state.cloud.status = 'error';
      updateCloudBadge();
      if (!silent) toast(`Ошибка облака: ${err.message}`, 'error');
      throw err;
    }
  }

  function startCloudPolling() {
    setInterval(async () => {
      if (!state.cloud.webAppUrl || !state.cloud.autoSync) return;
      if (state.interaction || state.pendingPlacement || cloudPushTimer) return;
      if (state.cloud.status === 'saving' || state.cloud.status === 'conflict') return;
      try {
        const resp = await fetch(buildGasUrl({ action: 'meta' }), { cache: 'no-store' });
        const meta = await resp.json();
        if (meta.ok && meta.exists && Number(meta.rev) > state.cloud.lastRev) {
          await cloudPullProject(true);
          toast(`Обновлено от «${meta.editor || 'напарника'}» (v${meta.rev})`, 'info');
        }
      } catch (_) {}
    }, 12000);
  }

  function toBase64Url(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(str) {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function encodeStateToHash(project) {
    let strippedInlineCount = 0;
    for (const w of project.walls) {
      for (const d of w.designLayers) {
        if (d.src && d.src.startsWith('data:')) strippedInlineCount++;
      }
    }
    const compact = serializeProject(project, true);

    const json = JSON.stringify(compact);
    const rawBytes = new TextEncoder().encode(json);

    if (typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return { hash: `#state=z.${toBase64Url(new Uint8Array(buf))}`, strippedInlineCount };
    }
    return { hash: `#state=r.${toBase64Url(rawBytes)}`, strippedInlineCount };
  }

  async function decodeStateFromHash(hash) {
    if (!hash || !hash.startsWith('#state=')) return null;
    const payload = hash.slice(7);
    const dotIdx = payload.indexOf('.');
    if (dotIdx < 0) return null;
    const mode = payload.slice(0, dotIdx);
    const b64 = payload.slice(dotIdx + 1);
    const bytes = fromBase64Url(b64);

    if (mode === 'z') {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Браузер не поддерживает DecompressionStream для чтения сжатой ссылки');
      }
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      const json = new TextDecoder().decode(buf);
      return JSON.parse(json);
    }
    if (mode === 'r') {
      const json = new TextDecoder().decode(bytes);
      return JSON.parse(json);
    }
    return null;
  }

  async function fetchRepoProject() {
    const resp = await fetch(DATA_URL, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  }

  async function resetFromRepo() {
    if (localStorage.getItem(STORAGE_KEY) && !confirm('Сбросить локальные изменения и загрузить свежий ./data/project.json с сервера?')) {
      return;
    }
    localStorage.removeItem(STORAGE_KEY);
    if (window.location.hash.startsWith('#state=')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    try {
      const repoJson = await fetchRepoProject();
      state.project = normalizeProject(repoJson);
      state.activeTab = state.project.walls[0]?.id || 'overview';
      state.selection = null;
      state.syncSource = 'Из репозитория (обновлено)';
      pushHistory();
      updateSyncBadge();
      renderAll();
      requestAnimationFrame(() => fitWallToView(getActiveWall()));
      toast('Данные обновлены из ./data/project.json', 'success');
    } catch (err) {
      toast('Не удалось загрузить ./data/project.json', 'error');
    }
  }

  function backgroundCloudInitSync() {
    if (!state.cloud.webAppUrl) return;
    (async () => {
      try {
        if (state.cloud.lastRev > 0) {
          const resp = await fetchWithTimeout(buildGasUrl({ action: 'meta' }), { cache: 'no-store' });
          const meta = await resp.json();
          if (meta.ok && meta.exists && Number(meta.rev) > state.cloud.lastRev) {
            await cloudPullProject(true);
            toast(`Загружено обновление из облака (${meta.editor || 'напарник'}, v${meta.rev})`, 'info');
          } else if (meta.ok) {
            state.cloud.status = 'synced';
            updateCloudBadge();
          }
        } else {
          await cloudPullProject(true);
        }
      } catch (_) {
        state.cloud.status = 'error';
        updateCloudBadge();
      }
    })();
  }

  async function initProjectData() {
    loadCloudConfig();

    // 1. Check URL #state=
    if (window.location.hash && window.location.hash.startsWith('#state=')) {
      try {
        const decoded = await decodeStateFromHash(window.location.hash);
        if (decoded) {
          state.project = normalizeProject(decoded);
          state.activeTab = state.project.walls[0]?.id || 'overview';
          state.syncSource = 'Из ссылки (#state)';
          pushHistory();
          saveToLocalStorage('Из ссылки (#state)');
          toast('Проект загружен из ссылки!', 'success');
          return;
        }
      } catch (err) {
        toast(`Не удалось прочитать состояние из ссылки: ${err.message}`, 'error');
      }
    }

    // 2. Render immediately from localStorage (0 ms), then sync Google Sheets in background
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      try {
        state.project = normalizeProject(JSON.parse(cached));
        state.activeTab = state.project.walls[0]?.id || 'overview';
        state.syncSource = 'Из localStorage';
        pushHistory();
        updateSyncBadge();
        saveDailyLocalBackup(false);
        backgroundCloudInitSync();
        return;
      } catch (_) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }

    // 3. Otherwise render immediately from ./data/project.json, then sync Google Sheets in background
    try {
      const repoJson = await fetchRepoProject();
      if (repoJson?.sync?.webAppUrl && !state.cloud.webAppUrl) {
        state.cloud.webAppUrl = String(repoJson.sync.webAppUrl).trim();
        saveCloudConfig();
      }
      state.project = normalizeProject(repoJson);
      state.activeTab = state.project.walls[0]?.id || 'overview';
      state.syncSource = 'Из репозитория (./data/project.json)';
      pushHistory();
      updateSyncBadge();
      saveDailyLocalBackup(false);
      backgroundCloudInitSync();
    } catch (err) {
      state.project = normalizeProject(DEFAULT_PROJECT);
      state.activeTab = state.project.walls[0]?.id || 'overview';
      state.syncSource = 'Локальный шаблон';
      pushHistory();
      updateSyncBadge();
      backgroundCloudInitSync();
      if (window.location.protocol === 'file:') {
        toast('Открыто по file:// — использована стартовая конфигурация', 'info');
      } else {
        toast('Не удалось загрузить ./data/project.json — использована базовая конфигурация', 'warn');
      }
    }
  }

  /* ========================================================================
     IMAGE COMPRESSION (FILE UPLOAD & CTRL+V)
     ======================================================================== */
  async function compressImageBlob(blob) {
    const imgUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = imgUrl;
      });

      const maxWidth = 1800;
      const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
      const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
      const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetW, targetH);

      let dataUrl = canvas.toDataURL('image/webp', 0.82);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      }
      return {
        dataUrl,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight
      };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function addDesignImageFromBlob(blob, name = 'Дизайн-слой') {
    const wall = getActiveWall();
    if (!wall) {
      toast('Откройте вкладку конкретной стены, чтобы добавить дизайн-слой', 'warn');
      return;
    }
    try {
      const { dataUrl, naturalWidth, naturalHeight } = await compressImageBlob(blob);
      const aspect = naturalWidth / Math.max(1, naturalHeight);
      // Fit proportionally inside wall
      let w = wall.width;
      let h = Math.round(w / aspect);
      if (h > wall.height) {
        h = wall.height;
        w = Math.round(h * aspect);
      }
      const layer = {
        id: uid('des'),
        name,
        src: dataUrl,
        x: Math.round((wall.width - w) / 2),
        y: Math.round((wall.height - h) / 2),
        width: w,
        height: h,
        opacity: 80,
        blendMode: 'normal',
        visible: true,
        locked: false,
        aspect
      };
      wall.designLayers.push(layer);
      wall.layers.design.visible = true;
      state.selection = { kind: 'design', id: layer.id };
      commitChange();
      renderAll();
      toast('Изображение сжато (≤1800px) и добавлено на стену', 'success');
    } catch (err) {
      toast('Не удалось обработать изображение', 'error');
    }
  }

  /* ========================================================================
     VIEWPORT, RULERS & COORDINATE MATH
     ======================================================================== */
  function fitWallToView(wall) {
    if (!wall) return;
    const rect = dom.svgHost.getBoundingClientRect();
    const aspect = rect.width > 10 && rect.height > 10 ? rect.width / rect.height : 1.5;

    const padX = Math.max(260, wall.width * 0.14);
    const padY = Math.max(260, wall.height * 0.16);
    let vw = wall.width + padX * 2;
    let vh = wall.height + padY * 2;

    if (vw / vh > aspect) {
      vh = vw / aspect;
    } else {
      vw = vh * aspect;
    }

    state.viewBox = {
      x: (wall.width - vw) / 2,
      y: (wall.height - vh) / 2,
      w: vw,
      h: vh
    };
    applyViewBox();
  }

  function applyViewBox() {
    const { x, y, w, h } = state.viewBox;
    dom.cadSvg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    updateZoomLabel();
    renderRulers();
  }

  function updateZoomLabel() {
    const rect = dom.svgHost.getBoundingClientRect();
    if (!rect.width) return;
    // Reference scale: px per 1000mm vs fit
    const pxPerMm = rect.width / state.viewBox.w;
    const pct = Math.round(pxPerMm * 300); // intuitive engineering scale indicator
    dom.btnZoomReset.textContent = `${pct}%`;
  }

  function clientToWorld(clientX, clientY) {
    const rect = dom.cadSvg.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    // PreserveAspectRatio xMidYMid meet math
    const { x, y, w, h } = state.viewBox;
    const scaleX = rect.width / w;
    const scaleY = rect.height / h;
    const scale = Math.min(scaleX, scaleY);
    const renderedW = w * scale;
    const renderedH = h * scale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;

    const svgX = x + (clientX - rect.left - offsetX) / scale;
    const svgY = y + (clientY - rect.top - offsetY) / scale;
    return { svgX, svgY };
  }

  function svgToWallCoords(svgX, svgY, wall) {
    return {
      x: svgX,
      y: wall.height - svgY
    };
  }

  function zoomAt(factor, clientX, clientY) {
    const rect = dom.cadSvg.getBoundingClientRect();
    const cx = clientX ?? rect.left + rect.width / 2;
    const cy = clientY ?? rect.top + rect.height / 2;
    const before = clientToWorld(cx, cy);

    const newW = clamp(state.viewBox.w * factor, 180, 35000);
    const ratio = newW / state.viewBox.w;
    const newH = state.viewBox.h * ratio;

    state.viewBox.x = before.svgX - (before.svgX - state.viewBox.x) * ratio;
    state.viewBox.y = before.svgY - (before.svgY - state.viewBox.y) * ratio;
    state.viewBox.w = newW;
    state.viewBox.h = newH;
    applyViewBox();
  }

  function renderRulers() {
    const wall = getActiveWall();
    if (!wall) return;
    const rect = dom.cadSvg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const { x, y, w, h } = state.viewBox;
    const scale = Math.min(rect.width / w, rect.height / h);
    const renderedW = w * scale;
    const renderedH = h * scale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;

    // Choose nice tick step in mm
    const targetPx = 70;
    const rawMm = targetPx / scale;
    const steps = [50, 100, 200, 250, 500, 1000, 2000, 5000];
    const step = steps.find((s) => s >= rawMm) || 5000;
    const subStep = step >= 500 ? step / 5 : step / 2;

    // Top Ruler (X from left edge of wall)
    dom.rulerTop.innerHTML = '';
    const minX = Math.floor((x - offsetX / scale) / subStep) * subStep;
    const maxX = Math.ceil((x + (rect.width - offsetX) / scale) / subStep) * subStep;
    for (let mm = minX; mm <= maxX; mm += subStep) {
      const px = (mm - x) * scale + offsetX;
      if (px < -10 || px > rect.width + 10) continue;
      const isMajor = Math.abs(mm % step) < 0.01;
      dom.rulerTop.appendChild(svgEl('line', {
        x1: px, y1: isMajor ? 8 : 17, x2: px, y2: 24,
        stroke: 'var(--ruler-tick)', 'stroke-width': isMajor ? 1.2 : 0.8
      }));
      if (isMajor) {
        dom.rulerTop.appendChild(svgEl('text', {
          x: px + 3, y: 11, fill: 'var(--ruler-text)',
          'font-size': '9.5', 'font-family': 'var(--font-mono)'
        }, `${mm}`));
      }
    }

    // Left Ruler (Y height from finished floor 0mm!)
    dom.rulerLeft.innerHTML = '';
    const minSvgY = y - offsetY / scale;
    const maxSvgY = y + (rect.height - offsetY) / scale;
    const minWallY = Math.floor((wall.height - maxSvgY) / subStep) * subStep;
    const maxWallY = Math.ceil((wall.height - minSvgY) / subStep) * subStep;

    for (let wy = minWallY; wy <= maxWallY; wy += subStep) {
      const svgY = wall.height - wy;
      const py = (svgY - y) * scale + offsetY;
      if (py < -10 || py > rect.height + 10) continue;
      const isMajor = Math.abs(wy % step) < 0.01;
      dom.rulerLeft.appendChild(svgEl('line', {
        x1: isMajor ? 8 : 18, y1: py, x2: 28, y2: py,
        stroke: wy === 0 ? 'var(--floor-line)' : 'var(--ruler-tick)',
        'stroke-width': wy === 0 ? 1.8 : (isMajor ? 1.2 : 0.8)
      }));
      if (isMajor) {
        const txt = svgEl('text', {
          x: 12, y: py,
          fill: wy === 0 ? 'var(--floor-line)' : 'var(--ruler-text)',
          'font-size': '9', 'font-family': 'var(--font-mono)',
          'text-anchor': 'middle',
          transform: `rotate(-90 12 ${py})`
        }, `${wy}`);
        dom.rulerLeft.appendChild(txt);
      }
    }
  }

  /* ========================================================================
     SVG CAD RENDERING (SHARED FOR LIVE CANVAS & PRINT / THUMBNAIL)
     ======================================================================== */
  function renderElectricalSymbol(parent, pt, wall, indexNum, opts = {}) {
    const {
      isSelected = false,
      forPrint = false,
      scaleFactor = 1,
      interactive = true
    } = opts;
    const cx = pt.x;
    const cy = wall.height - pt.y;
    const meta = POINT_TYPES[pt.type] || POINT_TYPES.socket;
    const isExisting = pt.status === 'existing';
    const color = forPrint
      ? (isExisting ? '#666666' : '#000000')
      : (isExisting ? 'var(--pt-existing)' : meta.hex);

    const g = svgEl('g', {
      class: `point-group ${interactive && wall.layers[isExisting ? 'pointsExisting' : 'pointsPlanned']?.locked ? 'locked' : ''}`,
      'data-kind': 'point',
      'data-id': pt.id
    });

    const r = 42 * scaleFactor;
    const dash = isExisting ? '8 5' : null;
    const sw = (isExisting ? 2.2 : 3) * scaleFactor;

    // Expanded invisible touch/mouse hit target for easy selection on tablets/phones
    if (interactive) {
      g.appendChild(svgEl('circle', {
        cx, cy, r: r * 2.2,
        fill: 'transparent',
        'pointer-events': 'all'
      }));
    }

    // White/Wall halo behind symbol for readability over design images
    g.appendChild(svgEl('circle', {
      cx, cy, r: r + 8 * scaleFactor,
      class: 'point-halo',
      fill: forPrint ? '#ffffff' : undefined
    }));

    if (pt.type === 'socket') {
      const posts = pt.posts || 1;
      const gap = r * 1.65;
      const startX = cx - ((posts - 1) * gap) / 2;
      if (posts > 1) {
        g.appendChild(svgEl('rect', {
          x: startX - r - 6 * scaleFactor,
          y: cy - r - 6 * scaleFactor,
          width: (posts - 1) * gap + r * 2 + 12 * scaleFactor,
          height: r * 2 + 12 * scaleFactor,
          rx: 12 * scaleFactor,
          fill: 'none',
          stroke: color,
          'stroke-width': 1.8 * scaleFactor,
          'stroke-dasharray': dash
        }));
      }
      for (let i = 0; i < posts; i++) {
        const px = startX + i * gap;
        g.appendChild(svgEl('circle', {
          cx: px, cy, r: r * 0.78,
          fill: forPrint ? '#fff' : 'var(--bg-wall)',
          stroke: color,
          'stroke-width': sw,
          'stroke-dasharray': dash
        }));
        g.appendChild(svgEl('circle', { cx: px - r * 0.25, cy, r: 4.5 * scaleFactor, fill: color }));
        g.appendChild(svgEl('circle', { cx: px + r * 0.25, cy, r: 4.5 * scaleFactor, fill: color }));
      }
    } else if (pt.type === 'utp') {
      g.appendChild(svgEl('rect', {
        x: cx - r, y: cy - r, width: r * 2, height: r * 2, rx: 6 * scaleFactor,
        fill: forPrint ? '#fff' : 'var(--bg-wall)',
        stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash
      }));
      g.appendChild(svgEl('text', {
        x: cx, y: cy, fill: color,
        'font-size': 24 * scaleFactor, class: 'point-badge-text'
      }, 'LAN'));
    } else if (pt.type === 'switch') {
      g.appendChild(svgEl('circle', {
        cx, cy, r: r * 0.72,
        fill: forPrint ? '#fff' : 'var(--bg-wall)',
        stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash
      }));
      // IEC switch lever(s)
      const isDouble = (pt.variant || '').includes('2');
      g.appendChild(svgEl('path', {
        d: `M ${cx} ${cy - r * 0.72} L ${cx + r * 0.85} ${cy - r * 1.45} L ${cx + r * 1.15} ${cy - r * 1.15}`,
        fill: 'none', stroke: color, 'stroke-width': sw, 'stroke-linecap': 'round'
      }));
      if (isDouble) {
        g.appendChild(svgEl('path', {
          d: `M ${cx} ${cy - r * 0.72} L ${cx - r * 0.85} ${cy - r * 1.45} L ${cx - r * 1.15} ${cy - r * 1.15}`,
          fill: 'none', stroke: color, 'stroke-width': sw, 'stroke-linecap': 'round'
        }));
      }
    } else if (pt.type === 'sconce') {
      g.appendChild(svgEl('circle', {
        cx, cy, r: r * 0.8,
        fill: forPrint ? '#fff' : 'var(--bg-wall)',
        stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash
      }));
      const d = r * 0.56;
      g.appendChild(svgEl('line', { x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d, stroke: color, 'stroke-width': sw }));
      g.appendChild(svgEl('line', { x1: cx + d, y1: cy - d, x2: cx - d, y2: cy + d, stroke: color, 'stroke-width': sw }));
    } else if (pt.type === 'ceiling_light') {
      g.appendChild(svgEl('polygon', {
        points: `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`,
        fill: forPrint ? '#fff' : 'var(--bg-wall)',
        stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash
      }));
      g.appendChild(svgEl('circle', { cx, cy, r: r * 0.3, fill: color }));
    } else if (pt.type === 'tv_ac') {
      g.appendChild(svgEl('rect', {
        x: cx - r * 1.25, y: cy - r * 0.85, width: r * 2.5, height: r * 1.7, rx: 6 * scaleFactor,
        fill: forPrint ? '#fff' : 'var(--bg-wall)',
        stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash
      }));
      const lbl = (pt.variant || '').includes('Конд') ? 'AC' : 'TV';
      g.appendChild(svgEl('text', {
        x: cx, y: cy, fill: color,
        'font-size': 26 * scaleFactor, class: 'point-badge-text'
      }, lbl));
    }

    // Point Index Badge
    if (indexNum != null) {
      const bx = cx + r * 0.95;
      const by = cy - r * 0.95;
      g.appendChild(svgEl('circle', {
        cx: bx, cy: by, r: 22 * scaleFactor,
        fill: color
      }));
      g.appendChild(svgEl('text', {
        x: bx, y: by,
        fill: '#ffffff',
        'font-size': 22 * scaleFactor,
        class: 'point-badge-text'
      }, `${indexNum}`));
    }

    // Selection Ring
    if (isSelected) {
      g.appendChild(svgEl('circle', {
        cx, cy, r: r * 1.45,
        fill: 'none',
        stroke: 'var(--select-color)',
        'stroke-width': 3,
        'stroke-dasharray': '8 5',
        'vector-effect': 'non-scaling-stroke'
      }));
    }

    parent.appendChild(g);
  }

  function renderDimLine(parent, x1, y1, x2, y2, labelText, opts = {}) {
    const {
      extStart = null,
      extEnd = null,
      forPrint = false,
      fontSize = 36
    } = opts;
    const strokeCol = forPrint ? '#0284c7' : 'var(--dim-color)';
    const haloFill = forPrint ? '#ffffff' : 'var(--dim-halo)';

    if (extStart) {
      parent.appendChild(svgEl('line', {
        x1: extStart.x, y1: extStart.y, x2: x1, y2: y1,
        class: 'dim-ext-line', stroke: strokeCol
      }));
    }
    if (extEnd) {
      parent.appendChild(svgEl('line', {
        x1: extEnd.x, y1: extEnd.y, x2: x2, y2: y2,
        class: 'dim-ext-line', stroke: strokeCol
      }));
    }

    parent.appendChild(svgEl('line', {
      x1, y1, x2, y2,
      class: 'dim-line',
      stroke: strokeCol,
      'marker-start': forPrint ? undefined : 'url(#dim-arrow-start)',
      'marker-end': forPrint ? undefined : 'url(#dim-arrow-end)'
    }));

    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const padW = Math.max(80, labelText.length * fontSize * 0.62 + 20);
    const padH = fontSize + 14;

    parent.appendChild(svgEl('rect', {
      x: mx - padW / 2,
      y: my - padH / 2,
      width: padW,
      height: padH,
      rx: 6,
      fill: haloFill,
      class: 'dim-text-bg'
    }));
    parent.appendChild(svgEl('text', {
      x: mx, y: my,
      fill: strokeCol,
      'font-size': fontSize,
      class: 'dim-text'
    }, labelText));
  }

  function renderActiveCanvas() {
    const wall = getActiveWall();
    if (!wall) return;

    // Clear layers
    const layersToClear = [
      dom.layerRoomBg, dom.layerGrid, dom.layerDesign,
      dom.layerOpenings, dom.layerFurniture, dom.layerRoutes,
      dom.layerPointsExisting, dom.layerPointsPlanned,
      dom.layerDimensions, dom.layerOverlay
    ];
    for (const g of layersToClear) g.innerHTML = '';

    const W = wall.width;
    const H = wall.height;

    // 1. Background & Wall Rect & Floor Datum 0mm
    dom.layerRoomBg.appendChild(svgEl('rect', {
      x: -20000, y: -20000, width: 40000 + W, height: 40000 + H,
      class: 'wall-outside-rect'
    }));
    dom.layerRoomBg.appendChild(svgEl('rect', {
      x: 0, y: 0, width: W, height: H,
      class: 'wall-rect'
    }));

    // Finished Floor Line (0 mm)
    dom.layerRoomBg.appendChild(svgEl('line', {
      x1: -220, y1: H, x2: W + 220, y2: H,
      class: 'floor-datum-line'
    }));
    dom.layerRoomBg.appendChild(svgEl('polygon', {
      points: `-170,${H} -195,${H + 38} -145,${H + 38}`,
      fill: 'var(--floor-line)'
    }));
    dom.layerRoomBg.appendChild(svgEl('text', {
      x: -210, y: H + 68, 'font-size': 34, class: 'floor-datum-label'
    }, 'Чистовой пол: 0 мм'));
    dom.layerRoomBg.appendChild(svgEl('text', {
      x: 16, y: -24, 'font-size': 32, class: 'ceiling-datum-label'
    }, `Потолок: ${H} мм`));

    // 2. Grid (100mm & 500mm inside wall)
    dom.layerGrid.appendChild(svgEl('rect', {
      x: 0, y: 0, width: W, height: H,
      fill: 'url(#grid-500)',
      'pointer-events': 'none'
    }));

    // 3. Design Layers
    if (wall.layers.design.visible) {
      for (const d of wall.designLayers) {
        if (!d.visible || !d.src) continue;
        const svgY = H - d.y - d.height;
        const img = svgEl('image', {
          href: d.src,
          x: d.x,
          y: svgY,
          width: d.width,
          height: d.height,
          preserveAspectRatio: 'none',
          opacity: (d.opacity ?? 100) / 100,
          'data-kind': 'design',
          'data-id': d.id,
          style: `mix-blend-mode: ${d.blendMode || 'normal'}; cursor: ${wall.layers.design.locked || d.locked ? 'default' : 'move'};`
        });
        dom.layerDesign.appendChild(img);
      }
    }

    // 4. Openings
    if (wall.layers.openings.visible) {
      for (const o of wall.openings) {
        const svgY = H - o.y - o.height;
        const g = svgEl('g', { 'data-kind': 'opening', 'data-id': o.id, style: 'cursor: move;' });
        g.appendChild(svgEl('rect', {
          x: o.x, y: svgY, width: o.width, height: o.height,
          class: 'opening-shape'
        }));
        g.appendChild(svgEl('rect', {
          x: o.x, y: svgY, width: o.width, height: o.height,
          fill: 'url(#opening-hatch)', 'pointer-events': 'none'
        }));
        g.appendChild(svgEl('text', {
          x: o.x + o.width / 2, y: svgY + o.height / 2,
          'font-size': 40, fill: 'var(--opening-stroke)',
          'text-anchor': 'middle', 'dominant-baseline': 'central',
          'pointer-events': 'none'
        }, `${o.name} (${o.width}×${o.height})`));
        dom.layerOpenings.appendChild(g);
      }
    }

    // 5. Furniture Contours
    if (wall.layers.furniture.visible) {
      for (const f of wall.furniture) {
        const svgY = H - f.y - f.height;
        const g = svgEl('g', { 'data-kind': 'furniture', 'data-id': f.id });
        g.appendChild(svgEl('rect', {
          x: f.x, y: svgY, width: f.width, height: f.height,
          class: 'furniture-shape'
        }));
        g.appendChild(svgEl('text', {
          x: f.x + f.width / 2, y: svgY + f.height / 2,
          'font-size': clamp(Math.min(f.width, f.height) * 0.14, 28, 52),
          class: 'furniture-label'
        }, `${f.name} (${f.width}×${f.height})`));
        dom.layerFurniture.appendChild(g);
      }
    }

    // 6. Cable Routes (Штробы)
    if (wall.layers.routes.visible) {
      for (const r of wall.cableRoutes) {
        const ptsAttr = r.points.map((p) => `${p.x},${H - p.y}`).join(' ');
        const isSel = state.selection?.kind === 'route' && state.selection.id === r.id;
        dom.layerRoutes.appendChild(svgEl('polyline', {
          points: ptsAttr,
          class: `route-polyline status-${r.status} ${isSel ? 'selected' : ''}`,
          'data-kind': 'route',
          'data-id': r.id
        }));
        // Length badge at midpoint of longest segment
        const lenMm = computeRouteLengthMm(r);
        const midPt = r.points[Math.floor(r.points.length / 2)];
        if (midPt) {
          const sx = midPt.x;
          const sy = H - midPt.y - 36;
          dom.layerRoutes.appendChild(svgEl('rect', {
            x: sx - 58, y: sy - 16, width: 116, height: 32, rx: 5,
            fill: 'var(--dim-halo)', stroke: isSel ? 'var(--select-color)' : 'var(--route-color)',
            'stroke-width': 1, 'vector-effect': 'non-scaling-stroke'
          }));
          dom.layerRoutes.appendChild(svgEl('text', {
            x: sx, y: sy,
            fill: isSel ? 'var(--select-color)' : 'var(--route-color)',
            'font-size': 24, 'font-family': 'var(--font-mono)', 'font-weight': 700,
            'text-anchor': 'middle', 'dominant-baseline': 'central', 'pointer-events': 'none'
          }, formatMeters(lenMm)));
        }
      }

      // Active route drawing preview
      if (state.routeDraft && state.routeDraft.points.length > 0) {
        const pts = [...state.routeDraft.points];
        if (state.routeDraft.cursor) pts.push(state.routeDraft.cursor);
        const ptsAttr = pts.map((p) => `${p.x},${H - p.y}`).join(' ');
        dom.layerRoutes.appendChild(svgEl('polyline', {
          points: ptsAttr,
          fill: 'none',
          stroke: 'var(--route-color)',
          'stroke-width': 3,
          'stroke-dasharray': '8 4',
          'vector-effect': 'non-scaling-stroke',
          'pointer-events': 'none'
        }));
        for (const p of state.routeDraft.points) {
          dom.layerRoutes.appendChild(svgEl('circle', {
            cx: p.x, cy: H - p.y, r: 16,
            fill: 'var(--route-color)', 'pointer-events': 'none'
          }));
        }
      }
    }

    // 7. Electrical Points (Existing & Planned on separate layers)
    wall.electricalPoints.forEach((pt, idx) => {
      const isExisting = pt.status === 'existing';
      if (isExisting && !wall.layers.pointsExisting.visible) return;
      if (!isExisting && !wall.layers.pointsPlanned.visible) return;
      const targetLayer = isExisting ? dom.layerPointsExisting : dom.layerPointsPlanned;
      const isSel = state.selection?.kind === 'point' && state.selection.id === pt.id;
      renderElectricalSymbol(targetLayer, pt, wall, idx + 1, { isSelected: isSel });
    });

    // 8. Dimensions & Dynamic Snap Callouts
    if (wall.layers.dimensions.visible) {
      // Overall wall width (top) & height (right)
      renderDimLine(dom.layerDimensions, 0, -110, W, -110, `${W} мм`, {
        extStart: { x: 0, y: 0 },
        extEnd: { x: W, y: 0 }
      });
      renderDimLine(dom.layerDimensions, W + 120, 0, W + 120, H, `${H} мм`, {
        extStart: { x: W, y: 0 },
        extEnd: { x: W, y: H }
      });

      // Dynamic dimensions for selected point
      if (state.selection?.kind === 'point') {
        const pt = wall.electricalPoints.find((p) => p.id === state.selection.id);
        if (pt) {
          const sx = pt.x;
          const sy = H - pt.y;
          // Left corner -> point
          if (sx > 10) {
            renderDimLine(dom.layerDimensions, 0, sy, sx, sy, `← ${pt.x} мм`, { fontSize: 32 });
          }
          // Point -> right corner
          const rightDist = W - pt.x;
          if (rightDist > 10) {
            renderDimLine(dom.layerDimensions, sx, sy, W, sy, `${rightDist} мм →`, { fontSize: 32 });
          }
          // Floor -> point (h=...)
          if (pt.y > 10) {
            renderDimLine(dom.layerDimensions, sx, sy, sx, H, `h=${pt.y}`, { fontSize: 32 });
          }
        }
      } else if (state.selection && (state.selection.kind === 'furniture' || state.selection.kind === 'opening')) {
        const list = state.selection.kind === 'furniture' ? wall.furniture : wall.openings;
        const box = list.find((item) => item.id === state.selection.id);
        if (box) {
          const sy = H - box.y - box.height / 2;
          if (box.x > 10) {
            renderDimLine(dom.layerDimensions, 0, sy, box.x, sy, `${box.x}`, { fontSize: 30 });
          }
          const rightDist = W - (box.x + box.width);
          if (rightDist > 10) {
            renderDimLine(dom.layerDimensions, box.x + box.width, sy, W, sy, `${rightDist}`, { fontSize: 30 });
          }
          if (box.y > 10) {
            renderDimLine(dom.layerDimensions, box.x + box.width / 2, H - box.y, box.x + box.width / 2, H, `h=${box.y}`, { fontSize: 30 });
          }
        }
      }
    }

    // 9. Selection Overlay & Resize Handles (for design layers, furniture, openings)
    if (state.selection && ['design', 'furniture', 'opening'].includes(state.selection.kind)) {
      const list = state.selection.kind === 'design'
        ? wall.designLayers
        : state.selection.kind === 'furniture' ? wall.furniture : wall.openings;
      const item = list.find((it) => it.id === state.selection.id);
      if (item) {
        const rx = item.x;
        const ry = H - item.y - item.height;
        dom.layerOverlay.appendChild(svgEl('rect', {
          x: rx, y: ry, width: item.width, height: item.height,
          class: 'selection-rect'
        }));

        const isLocked = state.selection.kind === 'design'
          ? (wall.layers.design.locked || item.locked)
          : wall.layers[state.selection.kind === 'furniture' ? 'furniture' : 'openings'].locked;

        if (!isLocked) {
          const hs = Math.max(24, state.viewBox.w * 0.012);
          const corners = [
            { pos: 'nw', hx: rx, hy: ry },
            { pos: 'ne', hx: rx + item.width, hy: ry },
            { pos: 'sw', hx: rx, hy: ry + item.height },
            { pos: 'se', hx: rx + item.width, hy: ry + item.height }
          ];
          for (const c of corners) {
            dom.layerOverlay.appendChild(svgEl('rect', {
              x: c.hx - hs / 2, y: c.hy - hs / 2, width: hs, height: hs,
              class: 'resize-handle',
              'data-handle': c.pos,
              'data-kind': state.selection.kind,
              'data-id': item.id
            }));
          }
        }
      }
    }

    // 10. Touch / Aiming Crosshair Preview (before pointerup placement)
    if (state.pendingPlacement) {
      const tw = state.pendingPlacement.targetWc;
      const sx = tw.x;
      const sy = H - tw.y;
      const crossR = Math.max(70, state.viewBox.w * 0.03);
      dom.layerOverlay.appendChild(svgEl('line', {
        x1: sx - crossR, y1: sy, x2: sx + crossR, y2: sy,
        stroke: 'var(--accent)', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'
      }));
      dom.layerOverlay.appendChild(svgEl('line', {
        x1: sx, y1: sy - crossR, x2: sx, y2: sy + crossR,
        stroke: 'var(--accent)', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'
      }));
      dom.layerOverlay.appendChild(svgEl('circle', {
        cx: sx, cy: sy, r: Math.max(36, state.viewBox.w * 0.014),
        fill: 'rgba(59, 130, 246, 0.16)', stroke: 'var(--accent)',
        'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'
      }));
      const lbl = `${Math.round(tw.x)}, ${Math.round(tw.y)} мм`;
      dom.layerOverlay.appendChild(svgEl('rect', {
        x: sx - 110, y: sy - 95, width: 220, height: 38, rx: 6,
        fill: 'var(--dim-halo)', stroke: 'var(--accent)', 'stroke-width': 1.2,
        'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'
      }));
      dom.layerOverlay.appendChild(svgEl('text', {
        x: sx, y: sy - 76, fill: 'var(--accent)',
        'font-size': 26, 'font-family': 'var(--font-mono)', 'font-weight': 700,
        'text-anchor': 'middle', 'dominant-baseline': 'central', 'pointer-events': 'none'
      }, lbl));
    }

    // Update floating route touch HUD
    if (dom.routeTouchHud) {
      const showRouteHud = state.activeTool === 'route' && state.routeDraft && state.routeDraft.points.length >= 1;
      dom.routeTouchHud.classList.toggle('hidden', !showRouteHud);
      if (showRouteHud) {
        const previewPts = state.routeDraft.cursor
          ? [...state.routeDraft.points, state.routeDraft.cursor]
          : state.routeDraft.points;
        const lenMm = computeRouteLengthMm({ points: previewPts });
        dom.routeTouchInfo.textContent = `Штроба: ${formatMeters(lenMm)} (${state.routeDraft.points.length} т.)`;
      }
    }
  }

  /* ========================================================================
     UI RENDERING: TABS, OVERVIEW, LAYERS, INSPECTOR, SCHEDULE
     ======================================================================== */
  function renderTabs() {
    dom.wallTabs.innerHTML = '';

    // Overview Tab
    const ovBtn = document.createElement('button');
    ovBtn.type = 'button';
    ovBtn.className = `wall-tab ${state.activeTab === 'overview' ? 'active' : ''}`;
    ovBtn.textContent = 'План комнаты (обзор)';
    ovBtn.addEventListener('click', () => switchTab('overview'));
    dom.wallTabs.appendChild(ovBtn);

    // Wall Tabs
    for (const wall of state.project.walls) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wall-tab ${state.activeTab === wall.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${escapeHtml(wall.name)}</span><span class="wall-tab-count">${wall.electricalPoints.length}</span>`;
      btn.addEventListener('click', () => switchTab(wall.id));
      btn.addEventListener('dblclick', () => openWallModal(wall));
      dom.wallTabs.appendChild(btn);
    }
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    state.selection = null;
    state.routeDraft = null;
    renderAll();
    if (tabId !== 'overview') {
      requestAnimationFrame(() => fitWallToView(getActiveWall()));
    }
  }

  function renderOverview() {
    const walls = state.project.walls;
    dom.inputProjectName.value = state.project.projectName;

    let totalExisting = 0;
    let totalPlanned = 0;
    let totalRoutesMm = 0;
    for (const w of walls) {
      for (const p of w.electricalPoints) {
        if (p.status === 'existing') totalExisting++;
        else totalPlanned++;
      }
      totalRoutesMm += computeWallRoutesTotalMm(w);
    }

    dom.overviewStats.innerHTML = `
      <div class="stat-card"><div class="stat-label">Стен в проекте</div><div class="stat-value">${walls.length}</div></div>
      <div class="stat-card"><div class="stat-label">Новые точки (После)</div><div class="stat-value">${totalPlanned}</div></div>
      <div class="stat-card"><div class="stat-label">Существующие (До)</div><div class="stat-value">${totalExisting}</div></div>
      <div class="stat-card"><div class="stat-label">Общий метраж штроб</div><div class="stat-value">${formatMeters(totalRoutesMm)}</div></div>
    `;

    dom.overviewWallsGrid.innerHTML = '';
    for (const wall of walls) {
      const card = document.createElement('div');
      card.className = 'wall-card';

      const existingCount = wall.electricalPoints.filter((p) => p.status === 'existing').length;
      const plannedCount = wall.electricalPoints.filter((p) => p.status === 'planned').length;
      const routesM = formatMeters(computeWallRoutesTotalMm(wall));

      card.innerHTML = `
        <div class="wall-card-preview">${buildWallMiniatureSvg(wall)}</div>
        <div class="wall-card-body">
          <div class="wall-card-title">
            <h3>${escapeHtml(wall.name)}</h3>
            <span class="wall-card-dims">${wall.width}×${wall.height} мм</span>
          </div>
          <div class="wall-card-metrics">
            <span>После: <b>${plannedCount}</b></span>
            <span>• До: <b>${existingCount}</b></span>
            <span>• Штробы: <b>${routesM}</b></span>
            <span>• Мебель: <b>${wall.furniture.length}</b></span>
          </div>
          <div class="wall-card-actions">
            <button type="button" class="btn btn-xs btn-primary" data-act="open">Открыть чертёж</button>
            <div style="display:flex;gap:4px;">
              <button type="button" class="btn btn-xs" data-act="edit">⚙</button>
              <button type="button" class="btn btn-xs btn-danger" data-act="del" ${walls.length <= 1 ? 'disabled' : ''}>Удалить</button>
            </div>
          </div>
        </div>
      `;

      card.querySelector('.wall-card-preview').addEventListener('click', () => switchTab(wall.id));
      card.querySelector('[data-act="open"]').addEventListener('click', () => switchTab(wall.id));
      card.querySelector('[data-act="edit"]').addEventListener('click', () => openWallModal(wall));
      card.querySelector('[data-act="del"]').addEventListener('click', () => {
        if (walls.length <= 1) return;
        if (!confirm(`Удалить стену «${wall.name}»?`)) return;
        state.project.walls = state.project.walls.filter((w) => w.id !== wall.id);
        commitChange();
        renderAll();
      });

      dom.overviewWallsGrid.appendChild(card);
    }

    // Room Summary Table by Point Type
    const typeCounts = {};
    for (const k of Object.keys(POINT_TYPES)) typeCounts[k] = { planned: 0, existing: 0, posts: 0 };
    for (const w of walls) {
      for (const p of w.electricalPoints) {
        const entry = typeCounts[p.type] || typeCounts.socket;
        if (p.status === 'existing') entry.existing++;
        else {
          entry.planned++;
          if (p.type === 'socket') entry.posts += (p.posts || 1);
        }
      }
    }

    const pluralPosts = (n) => {
      const m10 = n % 10;
      const m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return `${n} пост`;
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} поста`;
      return `${n} постов`;
    };

    let rowsHtml = '';
    for (const [k, meta] of Object.entries(POINT_TYPES)) {
      const c = typeCounts[k];
      rowsHtml += `<tr>
        <td>${escapeHtml(meta.label)}</td>
        <td class="input-mono">${c.planned}${k === 'socket' && c.posts ? ` (${pluralPosts(c.posts)})` : ''}</td>
        <td class="input-mono">${c.existing}</td>
      </tr>`;
    }

    dom.overviewSummaryTable.innerHTML = `
      <h3>Сводная ведомость точек по комнате</h3>
      <table class="schedule-table">
        <thead><tr><th>Тип точки</th><th>Новые (После)</th><th>Существующие (До)</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function buildWallMiniatureSvg(wall) {
    const W = wall.width;
    const H = wall.height;
    let inner = `<rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg-wall)" stroke="var(--wall-stroke)" stroke-width="12"/>`;
    for (const o of wall.openings) {
      inner += `<rect x="${o.x}" y="${H - o.y - o.height}" width="${o.width}" height="${o.height}" fill="var(--opening-fill)" stroke="var(--opening-stroke)" stroke-width="8"/>`;
    }
    for (const f of wall.furniture) {
      inner += `<rect x="${f.x}" y="${H - f.y - f.height}" width="${f.width}" height="${f.height}" fill="var(--furniture-fill)" stroke="var(--furniture-stroke)" stroke-width="8" stroke-dasharray="25 15"/>`;
    }
    for (const r of wall.cableRoutes) {
      const pts = r.points.map((p) => `${p.x},${H - p.y}`).join(' ');
      inner += `<polyline points="${pts}" fill="none" stroke="${r.status === 'existing' ? 'var(--pt-existing)' : 'var(--route-color)'}" stroke-width="12"/>`;
    }
    for (const p of wall.electricalPoints) {
      const col = p.status === 'existing' ? 'var(--pt-existing)' : (POINT_TYPES[p.type]?.hex || '#f59e0b');
      inner += `<circle cx="${p.x}" cy="${H - p.y}" r="42" fill="${col}"/>`;
    }
    return `<svg viewBox="-60 -60 ${W + 120} ${H + 120}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
  }

  function eyeIcon(visible) {
    return visible
      ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
      : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  }

  function lockIcon(locked) {
    return locked
      ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
      : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
  }

  function renderLayersPanel() {
    const wall = getActiveWall();
    if (!wall) return;

    const plannedCount = wall.electricalPoints.filter((p) => p.status === 'planned').length;
    const existingCount = wall.electricalPoints.filter((p) => p.status === 'existing').length;
    const routesM = formatMeters(computeWallRoutesTotalMm(wall));

    const stackDefs = [
      { key: 'dimensions', label: 'Размеры и привязки', color: 'var(--dim-color)', meta: '', hasLock: false },
      { key: 'pointsPlanned', label: 'Новая электрика (После)', color: 'var(--accent)', meta: `${plannedCount} шт`, hasLock: true },
      { key: 'pointsExisting', label: 'Текущая электрика (До)', color: 'var(--pt-existing)', meta: `${existingCount} шт`, hasLock: true },
      { key: 'routes', label: 'Штробы и трассы', color: 'var(--route-color)', meta: routesM, hasLock: true },
      { key: 'furniture', label: 'Мебель (контуры)', color: 'var(--furniture-stroke)', meta: `${wall.furniture.length} шт`, hasLock: true },
      { key: 'openings', label: 'Проёмы (двери/окна)', color: 'var(--opening-stroke)', meta: `${wall.openings.length} шт`, hasLock: true },
      { key: 'design', label: 'Слои дизайна', color: '#c084fc', meta: `${wall.designLayers.length} шт`, hasLock: true }
    ];

    dom.layersList.innerHTML = '';
    for (const def of stackDefs) {
      const layerState = wall.layers[def.key];
      const row = document.createElement('div');
      row.className = 'layer-row';
      row.innerHTML = `
        <div class="layer-row-left">
          <span class="layer-dot" style="background:${def.color};"></span>
          <span class="layer-name" title="${escapeHtml(def.label)}">${escapeHtml(def.label)}</span>
          ${def.meta ? `<span class="layer-meta">${escapeHtml(def.meta)}</span>` : ''}
        </div>
        <div class="layer-controls">
          <button type="button" class="icon-toggle ${layerState.visible ? '' : 'off'}" data-act="vis" title="Показать / скрыть слой">${eyeIcon(layerState.visible)}</button>
          ${def.hasLock ? `<button type="button" class="icon-toggle ${layerState.locked ? 'locked' : ''}" data-act="lock" title="Заблокировать / разблокировать">${lockIcon(layerState.locked)}</button>` : ''}
        </div>
      `;

      row.querySelector('[data-act="vis"]').addEventListener('click', () => {
        layerState.visible = !layerState.visible;
        commitChange(false);
        renderLayersPanel();
        renderActiveCanvas();
      });
      if (def.hasLock) {
        row.querySelector('[data-act="lock"]').addEventListener('click', () => {
          layerState.locked = !layerState.locked;
          commitChange(false);
          renderLayersPanel();
          renderActiveCanvas();
        });
      }
      dom.layersList.appendChild(row);
    }

    // Design Layers List
    dom.designLayersList.innerHTML = '';
    if (wall.designLayers.length === 0) {
      dom.designLayersList.innerHTML = '<div class="panel-hint">Нет дизайн-подложек. Нажмите «+ Путь», «+ Файл» или вставьте картинку через Ctrl+V.</div>';
      return;
    }

    wall.designLayers.forEach((d, idx) => {
      const isSel = state.selection?.kind === 'design' && state.selection.id === d.id;
      const card = document.createElement('div');
      card.className = `design-layer-card ${isSel ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="design-layer-top">
          <span class="design-layer-name" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</span>
          <div class="layer-controls">
            <button type="button" class="icon-toggle ${d.visible ? '' : 'off'}" data-act="vis" title="Видимость">${eyeIcon(d.visible)}</button>
            <button type="button" class="icon-toggle ${d.locked ? 'locked' : ''}" data-act="lock" title="Блокировка">${lockIcon(d.locked)}</button>
            <button type="button" class="icon-toggle" data-act="del" title="Удалить слой">✕</button>
          </div>
        </div>
        <div class="design-layer-controls-row">
          <span>Прозр:</span>
          <input type="range" min="0" max="100" value="${d.opacity}" data-act="opacity">
          <span class="input-mono" data-ref="op-val">${d.opacity}%</span>
        </div>
        <div class="design-layer-controls-row">
          <select class="select select-xs" data-act="blend" title="Режим наложения">
            <option value="normal" ${d.blendMode === 'normal' ? 'selected' : ''}>normal</option>
            <option value="multiply" ${d.blendMode === 'multiply' ? 'selected' : ''}>multiply</option>
          </select>
          <button type="button" class="btn btn-xs" data-act="fit-wall" title="Растянуть точно по размеру стены">Растянуть по стене</button>
        </div>
      `;

      card.querySelector('.design-layer-name').addEventListener('click', () => {
        state.selection = { kind: 'design', id: d.id };
        renderLayersPanel();
        renderInspector();
        renderActiveCanvas();
      });
      card.querySelector('[data-act="vis"]').addEventListener('click', () => {
        d.visible = !d.visible;
        commitChange(false);
        renderLayersPanel();
        renderActiveCanvas();
      });
      card.querySelector('[data-act="lock"]').addEventListener('click', () => {
        d.locked = !d.locked;
        commitChange(false);
        renderLayersPanel();
        renderActiveCanvas();
      });
      card.querySelector('[data-act="del"]').addEventListener('click', () => {
        wall.designLayers.splice(idx, 1);
        if (state.selection?.id === d.id) state.selection = null;
        commitChange();
        renderAll();
      });
      const opSlider = card.querySelector('[data-act="opacity"]');
      opSlider.addEventListener('input', (e) => {
        d.opacity = roundInt(e.target.value);
        card.querySelector('[data-ref="op-val"]').textContent = `${d.opacity}%`;
        renderActiveCanvas();
      });
      opSlider.addEventListener('change', () => commitChange());

      card.querySelector('[data-act="blend"]').addEventListener('change', (e) => {
        d.blendMode = e.target.value;
        commitChange();
        renderActiveCanvas();
      });
      card.querySelector('[data-act="fit-wall"]').addEventListener('click', () => {
        d.x = 0;
        d.y = 0;
        d.width = wall.width;
        d.height = wall.height;
        commitChange();
        renderInspector();
        renderActiveCanvas();
      });

      dom.designLayersList.appendChild(card);
    });
  }

  function renderInspector() {
    const wall = getActiveWall();
    if (!wall) return;

    dom.btnDeselect.classList.toggle('hidden', !state.selection);

    if (!state.selection) {
      dom.inspectorTitle.textContent = 'Свойства стены';
      dom.inspectorBody.innerHTML = `
        <div class="field">
          <label>Название стены</label>
          <input id="insp-wall-name" type="text" class="input" value="${escapeHtml(wall.name)}">
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Длина стены (мм)</label>
            <input id="insp-wall-w" type="number" min="300" step="10" class="input input-mono" value="${wall.width}">
          </div>
          <div class="field">
            <label>Потолок (мм)</label>
            <input id="insp-wall-h" type="number" min="300" step="10" class="input input-mono" value="${wall.height}">
          </div>
        </div>
        <div class="tips-box">
          <b>Подсказки CAD:</b>
          <ul>
            <li><b>Колёсико</b> — зум к курсору; <b>Пробел</b> / средняя кнопка / «Рука» — перемещение.</li>
            <li><b>Shift</b> при перетаскивании — точный шаг <b>1 мм</b> вместо 10 мм.</li>
            <li><b>Ctrl+V</b> — вставка дизайн-картинки из буфера обмена.</li>
            <li><b>Del</b> — удалить выделенный объект.</li>
          </ul>
        </div>
      `;

      dom.inspectorBody.querySelector('#insp-wall-name').addEventListener('change', (e) => {
        wall.name = e.target.value.trim() || wall.name;
        commitChange();
        renderTabs();
      });
      dom.inspectorBody.querySelector('#insp-wall-w').addEventListener('change', (e) => {
        wall.width = Math.max(300, roundInt(e.target.value));
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-wall-h').addEventListener('change', (e) => {
        wall.height = Math.max(300, roundInt(e.target.value));
        commitChange();
        renderAll();
      });
      return;
    }

    const { kind, id } = state.selection;

    if (kind === 'point') {
      const pt = wall.electricalPoints.find((p) => p.id === id);
      if (!pt) { state.selection = null; renderInspector(); return; }
      dom.inspectorTitle.textContent = 'Точка электрики';

      const typeOpts = Object.entries(POINT_TYPES)
        .map(([k, m]) => `<option value="${k}" ${pt.type === k ? 'selected' : ''}>${escapeHtml(m.label)}</option>`)
        .join('');

      let extraHtml = '';
      if (pt.type === 'socket') {
        extraHtml = `
          <div class="field">
            <label>Число постов (1–5)</label>
            <select id="insp-pt-posts" class="select">
              ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${pt.posts === n ? 'selected' : ''}>${n} ${n === 1 ? 'пост' : n < 5 ? 'поста' : 'постов'}</option>`).join('')}
            </select>
          </div>
        `;
      } else if (pt.type === 'switch' || pt.type === 'tv_ac') {
        const variants = pt.type === 'switch' ? SWITCH_VARIANTS : TVAC_VARIANTS;
        extraHtml = `
          <div class="field">
            <label>Исполнение</label>
            <select id="insp-pt-variant" class="select">
              ${variants.map((v) => `<option value="${v}" ${pt.variant === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}
            </select>
          </div>
        `;
      }

      dom.inspectorBody.innerHTML = `
        <div class="field">
          <label>Статус точки (слой)</label>
          <select id="insp-pt-status" class="select">
            <option value="planned" ${pt.status === 'planned' ? 'selected' : ''}>Новая / переносимая (После)</option>
            <option value="existing" ${pt.status === 'existing' ? 'selected' : ''}>Существующая / откуда тянем (До)</option>
          </select>
        </div>
        <div class="field">
          <label>Тип точки</label>
          <select id="insp-pt-type" class="select">${typeOpts}</select>
        </div>
        ${extraHtml}
        <div class="form-grid-2">
          <div class="field">
            <label>X от левого угла (мм)</label>
            <input id="insp-pt-x" type="number" step="10" class="input input-mono" value="${pt.x}">
          </div>
          <div class="field">
            <label>Отступ справа (мм)</label>
            <input id="insp-pt-rx" type="number" step="10" class="input input-mono" value="${wall.width - pt.x}">
          </div>
        </div>
        <div class="field">
          <label>Y — высота от чистового пола (мм)</label>
          <input id="insp-pt-y" type="number" step="10" class="input input-mono" value="${pt.y}">
        </div>
        <div class="field">
          <label>Группа кабеля</label>
          <input id="insp-pt-group" type="text" class="input" placeholder="Напр.: Гр. 1 — Розетки" value="${escapeHtml(pt.group)}">
        </div>
        <div class="field">
          <label>Примечание</label>
          <textarea id="insp-pt-note" rows="2" class="textarea" placeholder="Комментарий к точке...">${escapeHtml(pt.note)}</textarea>
        </div>
        <div class="inspector-actions">
          <button id="insp-pt-dup" type="button" class="btn btn-sm" style="flex:1;">Дублировать</button>
          <button id="insp-pt-del" type="button" class="btn btn-sm btn-danger" style="flex:1;">Удалить</button>
        </div>
      `;

      dom.inspectorBody.querySelector('#insp-pt-status').addEventListener('change', (e) => {
        pt.status = e.target.value;
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-type').addEventListener('change', (e) => {
        pt.type = e.target.value;
        if (pt.type === 'switch' && !SWITCH_VARIANTS.includes(pt.variant)) pt.variant = SWITCH_VARIANTS[0];
        if (pt.type === 'tv_ac' && !TVAC_VARIANTS.includes(pt.variant)) pt.variant = TVAC_VARIANTS[0];
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-posts')?.addEventListener('change', (e) => {
        pt.posts = clamp(roundInt(e.target.value), 1, 5);
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-variant')?.addEventListener('change', (e) => {
        pt.variant = e.target.value;
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-x').addEventListener('change', (e) => {
        pt.x = roundInt(e.target.value);
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-rx').addEventListener('change', (e) => {
        pt.x = wall.width - roundInt(e.target.value);
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-y').addEventListener('change', (e) => {
        pt.y = roundInt(e.target.value);
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-group').addEventListener('change', (e) => {
        pt.group = e.target.value;
        commitChange();
        renderSchedule();
      });
      dom.inspectorBody.querySelector('#insp-pt-note').addEventListener('change', (e) => {
        pt.note = e.target.value;
        commitChange();
        renderSchedule();
      });
      dom.inspectorBody.querySelector('#insp-pt-dup').addEventListener('click', () => {
        const copy = { ...pt, id: uid('pt'), x: Math.min(wall.width, pt.x + 150) };
        wall.electricalPoints.push(copy);
        state.selection = { kind: 'point', id: copy.id };
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-pt-del').addEventListener('click', () => deleteSelected());
      return;
    }

    if (kind === 'furniture' || kind === 'opening') {
      const isFurn = kind === 'furniture';
      const list = isFurn ? wall.furniture : wall.openings;
      const item = list.find((it) => it.id === id);
      if (!item) { state.selection = null; renderInspector(); return; }
      dom.inspectorTitle.textContent = isFurn ? 'Контур мебели' : 'Проём на стене';

      const typeHtml = isFurn ? '' : `
        <div class="field">
          <label>Тип проёма</label>
          <select id="insp-box-type" class="select">
            ${Object.entries(OPENING_TYPES).map(([k, l]) => `<option value="${k}" ${item.type === k ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
      `;

      dom.inspectorBody.innerHTML = `
        ${typeHtml}
        <div class="field">
          <label>Название</label>
          <input id="insp-box-name" type="text" class="input" value="${escapeHtml(item.name)}">
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Отступ слева X (мм)</label>
            <input id="insp-box-x" type="number" step="10" class="input input-mono" value="${item.x}">
          </div>
          <div class="field">
            <label>Высота от пола Y (мм)</label>
            <input id="insp-box-y" type="number" step="10" class="input input-mono" value="${item.y}">
          </div>
          <div class="field">
            <label>Ширина (мм)</label>
            <input id="insp-box-w" type="number" min="50" step="10" class="input input-mono" value="${item.width}">
          </div>
          <div class="field">
            <label>Высота (мм)</label>
            <input id="insp-box-h" type="number" min="50" step="10" class="input input-mono" value="${item.height}">
          </div>
        </div>
        <div class="inspector-actions">
          <button id="insp-box-del" type="button" class="btn btn-sm btn-danger" style="flex:1;">Удалить</button>
        </div>
      `;

      dom.inspectorBody.querySelector('#insp-box-type')?.addEventListener('change', (e) => {
        item.type = e.target.value;
        commitChange();
        renderActiveCanvas();
      });
      dom.inspectorBody.querySelector('#insp-box-name').addEventListener('change', (e) => {
        item.name = e.target.value;
        commitChange();
        renderActiveCanvas();
      });
      for (const [sel, prop, min] of [
        ['#insp-box-x', 'x', -5000],
        ['#insp-box-y', 'y', -2000],
        ['#insp-box-w', 'width', 50],
        ['#insp-box-h', 'height', 50]
      ]) {
        dom.inspectorBody.querySelector(sel).addEventListener('change', (e) => {
          item[prop] = Math.max(min, roundInt(e.target.value));
          commitChange();
          renderActiveCanvas();
        });
      }
      dom.inspectorBody.querySelector('#insp-box-del').addEventListener('click', () => deleteSelected());
      return;
    }

    if (kind === 'design') {
      const d = wall.designLayers.find((it) => it.id === id);
      if (!d) { state.selection = null; renderInspector(); return; }
      dom.inspectorTitle.textContent = 'Слой дизайна';
      dom.inspectorBody.innerHTML = `
        <div class="field">
          <label>Название</label>
          <input id="insp-des-name" type="text" class="input" value="${escapeHtml(d.name)}">
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>X от левого угла (мм)</label>
            <input id="insp-des-x" type="number" step="10" class="input input-mono" value="${d.x}">
          </div>
          <div class="field">
            <label>Y от пола (мм)</label>
            <input id="insp-des-y" type="number" step="10" class="input input-mono" value="${d.y}">
          </div>
          <div class="field">
            <label>Ширина (мм)</label>
            <input id="insp-des-w" type="number" min="50" step="10" class="input input-mono" value="${d.width}">
          </div>
          <div class="field">
            <label>Высота (мм)</label>
            <input id="insp-des-h" type="number" min="50" step="10" class="input input-mono" value="${d.height}">
          </div>
        </div>
        <div class="inspector-actions">
          <button id="insp-des-fit" type="button" class="btn btn-sm" style="flex:1;">Растянуть по стене</button>
          <button id="insp-des-del" type="button" class="btn btn-sm btn-danger">Удалить</button>
        </div>
      `;
      dom.inspectorBody.querySelector('#insp-des-name').addEventListener('change', (e) => {
        d.name = e.target.value;
        commitChange();
        renderLayersPanel();
      });
      for (const [sel, prop, min] of [
        ['#insp-des-x', 'x', -10000],
        ['#insp-des-y', 'y', -10000],
        ['#insp-des-w', 'width', 50],
        ['#insp-des-h', 'height', 50]
      ]) {
        dom.inspectorBody.querySelector(sel).addEventListener('change', (e) => {
          d[prop] = Math.max(min, roundInt(e.target.value));
          commitChange();
          renderActiveCanvas();
        });
      }
      dom.inspectorBody.querySelector('#insp-des-fit').addEventListener('click', () => {
        d.x = 0; d.y = 0; d.width = wall.width; d.height = wall.height;
        commitChange();
        renderInspector();
        renderActiveCanvas();
      });
      dom.inspectorBody.querySelector('#insp-des-del').addEventListener('click', () => deleteSelected());
      return;
    }

    if (kind === 'route') {
      const r = wall.cableRoutes.find((it) => it.id === id);
      if (!r) { state.selection = null; renderInspector(); return; }
      const lenMm = computeRouteLengthMm(r);
      dom.inspectorTitle.textContent = 'Трасса / Штроба';
      dom.inspectorBody.innerHTML = `
        <div class="field">
          <label>Длина трассы</label>
          <input type="text" class="input input-mono" readonly value="${lenMm} мм (${formatMeters(lenMm)})">
        </div>
        <div class="field">
          <label>Статус трассы</label>
          <select id="insp-rt-status" class="select">
            <option value="planned" ${r.status === 'planned' ? 'selected' : ''}>Новая штроба (После)</option>
            <option value="existing" ${r.status === 'existing' ? 'selected' : ''}>Существующая трасса (До)</option>
          </select>
        </div>
        <div class="field">
          <label>Группа / Кабель</label>
          <input id="insp-rt-group" type="text" class="input" placeholder="ВВГнг-LS 3×2.5" value="${escapeHtml(r.group)}">
        </div>
        <div class="field">
          <label>Примечание</label>
          <textarea id="insp-rt-note" rows="2" class="textarea">${escapeHtml(r.note)}</textarea>
        </div>
        <div class="inspector-actions">
          <button id="insp-rt-del" type="button" class="btn btn-sm btn-danger" style="flex:1;">Удалить трассу</button>
        </div>
      `;
      dom.inspectorBody.querySelector('#insp-rt-status').addEventListener('change', (e) => {
        r.status = e.target.value;
        commitChange();
        renderAll();
      });
      dom.inspectorBody.querySelector('#insp-rt-group').addEventListener('change', (e) => {
        r.group = e.target.value;
        commitChange();
      });
      dom.inspectorBody.querySelector('#insp-rt-note').addEventListener('change', (e) => {
        r.note = e.target.value;
        commitChange();
      });
      dom.inspectorBody.querySelector('#insp-rt-del').addEventListener('click', () => deleteSelected());
    }
  }

  function renderSchedule() {
    const wall = getActiveWall();
    if (!wall) return;

    const existingCount = wall.electricalPoints.filter((p) => p.status === 'existing').length;
    const plannedCount = wall.electricalPoints.filter((p) => p.status === 'planned').length;
    const routesMm = computeWallRoutesTotalMm(wall);

    dom.scheduleSummary.innerHTML = `
      <span>После: <b>${plannedCount}</b></span>
      <span>До: <b>${existingCount}</b></span>
      <span>Штробы: <b>${formatMeters(routesMm)}</b></span>
    `;

    const indexed = wall.electricalPoints.map((pt, idx) => ({ pt, num: idx + 1 }));
    const filtered = indexed.filter(({ pt }) => (
      state.scheduleFilter === 'all' ? true : pt.status === state.scheduleFilter
    ));

    dom.scheduleTbody.innerHTML = '';
    dom.scheduleEmpty.classList.toggle('hidden', filtered.length > 0);

    for (const { pt, num } of filtered) {
      const meta = POINT_TYPES[pt.type] || POINT_TYPES.socket;
      const isSel = state.selection?.kind === 'point' && state.selection.id === pt.id;
      const rightOffset = wall.width - pt.x;
      const extraInfo = [
        pt.type === 'socket' ? `${pt.posts || 1} п.` : (pt.variant || ''),
        pt.group
      ].filter(Boolean).join(' • ');

      const tr = document.createElement('tr');
      if (isSel) tr.className = 'selected';
      tr.innerHTML = `
        <td class="input-mono"><b>#${num}</b></td>
        <td><span class="badge-status ${pt.status}">${pt.status === 'existing' ? 'До' : 'После'}</span></td>
        <td>${escapeHtml(meta.label)}</td>
        <td class="input-mono">${pt.x}</td>
        <td class="input-mono">${rightOffset}</td>
        <td class="input-mono">${pt.y}</td>
        <td>${escapeHtml(extraInfo || '—')}</td>
        <td>${escapeHtml(pt.note || '—')}</td>
        <td><button type="button" class="btn btn-xs btn-danger" data-act="del" title="Удалить">✕</button></td>
      `;

      tr.addEventListener('click', (e) => {
        if (e.target.closest('[data-act="del"]')) {
          wall.electricalPoints = wall.electricalPoints.filter((p) => p.id !== pt.id);
          if (state.selection?.id === pt.id) state.selection = null;
          commitChange();
          renderAll();
          return;
        }
        state.selection = { kind: 'point', id: pt.id };
        renderInspector();
        renderSchedule();
        renderActiveCanvas();
      });

      dom.scheduleTbody.appendChild(tr);
    }
  }

  function renderAll() {
    renderTabs();
    const isOverview = state.activeTab === 'overview';
    dom.overviewPanel.classList.toggle('hidden', !isOverview);
    dom.canvasPanel.classList.toggle('hidden', isOverview);
    dom.leftToolbar.classList.toggle('hidden', isOverview);
    dom.rightSidebar.classList.toggle('hidden', isOverview);

    if (isOverview) {
      renderOverview();
    } else {
      renderLayersPanel();
      renderInspector();
      renderSchedule();
      renderActiveCanvas();
      renderRulers();
    }
  }

  /* ========================================================================
     INTERACTION & CANVAS TOOLS
     ======================================================================== */
  function setActiveTool(tool) {
    state.activeTool = tool;
    if (tool !== 'route') state.routeDraft = null;

    document.querySelectorAll('.left-toolbar .tool-btn[data-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });

    const hints = {
      select: 'Выбор: клик — свойства, перетаскивание — шаг 10 мм (Shift: 1 мм)',
      pan: 'Рука: перетаскивайте холст мышью или пальцем',
      route: 'Штроба: кликайте узлы (строго гор./верт.); двойной клик или Enter завершает, Esc отменяет',
      furniture: 'Мебель: кликните по стене для добавления контура мебели',
      opening: 'Проём: кликните по стене для добавления двери, окна или ниши'
    };
    if (tool.startsWith('point-')) {
      const pType = tool.slice(6);
      const label = POINT_TYPES[pType]?.label || 'Точка';
      const st = state.newPointStatus === 'existing' ? 'Существующая (До)' : 'Новая (После)';
      dom.hudToolHint.textContent = `Добавление «${label}» [${st}] — тап или зажмите и наведите прицел`;
      dom.btnPlaceCenter.classList.remove('hidden');
    } else {
      dom.hudToolHint.textContent = hints[tool] || '';
      dom.btnPlaceCenter.classList.add('hidden');
    }

    updateCanvasCursor();
    renderActiveCanvas();
  }

  function updateCanvasCursor() {
    dom.cadSvg.classList.remove('cursor-pan', 'cursor-panning', 'cursor-crosshair');
    if (state.interaction?.mode === 'pan') {
      dom.cadSvg.classList.add('cursor-panning');
    } else if (state.activeTool === 'pan' || state.spacePressed) {
      dom.cadSvg.classList.add('cursor-pan');
    } else if (state.activeTool !== 'select') {
      dom.cadSvg.classList.add('cursor-crosshair');
    }
  }

  function deleteSelected() {
    const wall = getActiveWall();
    if (!wall || !state.selection) return;
    const { kind, id } = state.selection;
    if (kind === 'point') wall.electricalPoints = wall.electricalPoints.filter((x) => x.id !== id);
    if (kind === 'furniture') wall.furniture = wall.furniture.filter((x) => x.id !== id);
    if (kind === 'opening') wall.openings = wall.openings.filter((x) => x.id !== id);
    if (kind === 'route') wall.cableRoutes = wall.cableRoutes.filter((x) => x.id !== id);
    if (kind === 'design') wall.designLayers = wall.designLayers.filter((x) => x.id !== id);
    state.selection = null;
    commitChange();
    renderAll();
  }

  function snapToNearestPointOrGrid(wx, wy, wall, free) {
    // Soft snap within 35mm to existing electrical points when drawing cable routes
    for (const p of wall.electricalPoints) {
      if (Math.hypot(p.x - wx, p.y - wy) <= 35) {
        return { x: p.x, y: p.y };
      }
    }
    return { x: snapVal(wx, free), y: snapVal(wy, free) };
  }

  function constrainOrthogonal(prev, target) {
    const dx = Math.abs(target.x - prev.x);
    const dy = Math.abs(target.y - prev.y);
    if (dx >= dy) return { x: target.x, y: prev.y };
    return { x: prev.x, y: target.y };
  }

  function finishRouteDraft() {
    const wall = getActiveWall();
    if (!wall || !state.routeDraft || state.routeDraft.points.length < 2) {
      state.routeDraft = null;
      renderActiveCanvas();
      return;
    }
    const route = {
      id: uid('rt'),
      status: state.newPointStatus,
      group: '',
      note: '',
      points: state.routeDraft.points
    };
    wall.cableRoutes.push(route);
    wall.layers.routes.visible = true;
    state.routeDraft = null;
    state.selection = { kind: 'route', id: route.id };
    commitChange();
    renderAll();
  }

  function bindCanvasEvents() {
    // Wheel zoom toward cursor
    dom.cadSvg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      zoomAt(factor, e.clientX, e.clientY);
    }, { passive: false });

    // Prevent browser context menu when finishing routes via right-click
    dom.cadSvg.addEventListener('contextmenu', (e) => {
      if (state.activeTool === 'route' && state.routeDraft) {
        e.preventDefault();
        finishRouteDraft();
      }
    });

    dom.cadSvg.addEventListener('dblclick', () => {
      if (state.activeTool === 'route' && state.routeDraft) {
        finishRouteDraft();
      }
    });

    const activeTouches = new Map();
    let pinchLastDist = null;
    let pinchLastMid = null;

    const placePointAt = (wall, type, x, y) => {
      const pt = {
        id: uid('pt'),
        type,
        status: state.newPointStatus,
        x: clamp(x, -200, wall.width + 200),
        y: clamp(y, -100, wall.height + 300),
        posts: 1,
        variant: type === 'switch' ? SWITCH_VARIANTS[0] : type === 'tv_ac' ? TVAC_VARIANTS[0] : '',
        group: '',
        note: ''
      };
      wall.electricalPoints.push(pt);
      wall.layers[pt.status === 'existing' ? 'pointsExisting' : 'pointsPlanned'].visible = true;
      state.selection = { kind: 'point', id: pt.id };
      commitChange();
      renderAll();
    };

    dom.cadSvg.addEventListener('pointerdown', (e) => {
      const wall = getActiveWall();
      if (!wall) return;
      if (e.pointerType !== 'touch') {
        dom.cadSvg.focus();
      }

      if (e.pointerType === 'touch') {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size >= 2) {
          // Cancel any single-finger placement or drag immediately when 2nd finger lands
          state.pendingPlacement = null;
          const pts = [...activeTouches.values()];
          pinchLastDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pinchLastMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
          state.interaction = { mode: 'pinch' };
          renderActiveCanvas();
          return;
        }
      }

      // Middle mouse or Space or Pan tool -> Pan
      if (e.button === 1 || state.spacePressed || state.activeTool === 'pan') {
        e.preventDefault();
        dom.cadSvg.setPointerCapture(e.pointerId);
        state.interaction = {
          mode: 'pan',
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startVb: { ...state.viewBox }
        };
        updateCanvasCursor();
        return;
      }

      if (e.button !== 0 && e.pointerType !== 'touch') return;

      const world = clientToWorld(e.clientX, e.clientY);
      const wc = svgToWallCoords(world.svgX, world.svgY, wall);
      const free = e.shiftKey || state.fineSnap;
      const sx = snapVal(wc.x, free);
      const sy = snapVal(wc.y, free);

      // Tools that place on pointerup (prevents accidental drops on 2-finger pinch & enables touch aiming)
      if (
        state.activeTool.startsWith('point-') ||
        state.activeTool === 'route' ||
        state.activeTool === 'furniture' ||
        state.activeTool === 'opening'
      ) {
        try { dom.cadSvg.setPointerCapture(e.pointerId); } catch (_) {}
        let targetWc = { x: sx, y: sy };
        if (state.activeTool === 'route') {
          const snapped = snapToNearestPointOrGrid(wc.x, wc.y, wall, free);
          targetWc = state.routeDraft
            ? constrainOrthogonal(state.routeDraft.points[state.routeDraft.points.length - 1], snapped)
            : snapped;
        }
        state.pendingPlacement = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          tool: state.activeTool,
          startClientX: e.clientX,
          startClientY: e.clientY,
          targetWc,
          dragged: false
        };
        renderActiveCanvas();
        return;
      }

      // Tool: Select / Move / Resize
      const handleEl = e.target.closest('[data-handle]');
      if (handleEl) {
        const kind = handleEl.dataset.kind;
        const id = handleEl.dataset.id;
        const list = kind === 'design' ? wall.designLayers : kind === 'furniture' ? wall.furniture : wall.openings;
        const item = list.find((it) => it.id === id);
        if (item) {
          dom.cadSvg.setPointerCapture(e.pointerId);
          state.interaction = {
            mode: 'resize',
            pointerId: e.pointerId,
            kind,
            id,
            handle: handleEl.dataset.handle,
            startWc: wc,
            orig: { x: item.x, y: item.y, width: item.width, height: item.height },
            moved: false
          };
          return;
        }
      }

      const targetEl = e.target.closest('[data-kind][data-id]');
      if (targetEl) {
        const kind = targetEl.dataset.kind;
        const id = targetEl.dataset.id;
        state.selection = { kind, id };
        renderLayersPanel();
        renderInspector();
        renderSchedule();
        renderActiveCanvas();

        if (kind === 'route') return;

        // Check if layer is locked
        let locked = false;
        let item = null;
        if (kind === 'point') {
          item = wall.electricalPoints.find((p) => p.id === id);
          if (item) locked = wall.layers[item.status === 'existing' ? 'pointsExisting' : 'pointsPlanned'].locked;
        } else if (kind === 'furniture') {
          item = wall.furniture.find((f) => f.id === id);
          locked = wall.layers.furniture.locked;
        } else if (kind === 'opening') {
          item = wall.openings.find((o) => o.id === id);
          locked = wall.layers.openings.locked;
        } else if (kind === 'design') {
          item = wall.designLayers.find((d) => d.id === id);
          locked = wall.layers.design.locked || item?.locked;
        }

        if (item && !locked) {
          dom.cadSvg.setPointerCapture(e.pointerId);
          state.interaction = {
            mode: 'drag',
            pointerId: e.pointerId,
            kind,
            id,
            startWc: wc,
            origX: item.x,
            origY: item.y,
            moved: false
          };
        }
        return;
      }

      // Clicked empty space -> Deselect
      if (state.selection) {
        state.selection = null;
        renderLayersPanel();
        renderInspector();
        renderSchedule();
        renderActiveCanvas();
      }
    });

    dom.cadSvg.addEventListener('pointermove', (e) => {
      const wall = getActiveWall();
      if (!wall) return;

      if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size >= 2 && state.interaction?.mode === 'pinch') {
          const pts = [...activeTouches.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };

          // Two-finger pan by midpoint movement
          if (pinchLastMid) {
            const rect = dom.cadSvg.getBoundingClientRect();
            const scale = Math.min(rect.width / state.viewBox.w, rect.height / state.viewBox.h);
            state.viewBox.x -= (mid.x - pinchLastMid.x) / scale;
            state.viewBox.y -= (mid.y - pinchLastMid.y) / scale;
            applyViewBox();
          }
          // Two-finger pinch zoom around midpoint
          if (pinchLastDist > 0 && dist > 0) {
            zoomAt(pinchLastDist / dist, mid.x, mid.y);
          }
          pinchLastDist = dist;
          pinchLastMid = mid;
          return;
        }
      }

      const free = e.shiftKey || state.fineSnap;

      // Update live aiming crosshair if user is placing via tap/drag
      if (state.pendingPlacement && state.pendingPlacement.pointerId === e.pointerId) {
        const moveDist = Math.hypot(
          e.clientX - state.pendingPlacement.startClientX,
          e.clientY - state.pendingPlacement.startClientY
        );
        if (moveDist >= 10) state.pendingPlacement.dragged = true;
        // On touch drag, aim 48px above finger so finger never hides the target
        const aimY = (e.pointerType === 'touch' && state.pendingPlacement.dragged)
          ? e.clientY - 48
          : e.clientY;
        const aimWorld = clientToWorld(e.clientX, aimY);
        const aimWc = svgToWallCoords(aimWorld.svgX, aimWorld.svgY, wall);
        let targetWc = { x: snapVal(aimWc.x, free), y: snapVal(aimWc.y, free) };
        if (state.pendingPlacement.tool === 'route') {
          const snapped = snapToNearestPointOrGrid(aimWc.x, aimWc.y, wall, free);
          targetWc = state.routeDraft
            ? constrainOrthogonal(state.routeDraft.points[state.routeDraft.points.length - 1], snapped)
            : snapped;
          if (state.routeDraft) state.routeDraft.cursor = targetWc;
        }
        state.pendingPlacement.targetWc = targetWc;
        dom.hudCoords.textContent = `X: ${Math.round(targetWc.x)} мм | Y (пол): ${Math.round(targetWc.y)} мм`;
        renderActiveCanvas();
        return;
      }

      const world = clientToWorld(e.clientX, e.clientY);
      const wc = svgToWallCoords(world.svgX, world.svgY, wall);
      state.lastCursorWorld = wc;
      dom.hudCoords.textContent = `X: ${Math.round(wc.x)} мм | Y (пол): ${Math.round(wc.y)} мм`;

      if (state.activeTool === 'route' && state.routeDraft) {
        const prev = state.routeDraft.points[state.routeDraft.points.length - 1];
        const snapped = snapToNearestPointOrGrid(wc.x, wc.y, wall, free);
        state.routeDraft.cursor = constrainOrthogonal(prev, snapped);
        renderActiveCanvas();
      }

      if (!state.interaction) return;

      if (state.interaction.mode === 'pan') {
        const rect = dom.cadSvg.getBoundingClientRect();
        const scale = Math.min(rect.width / state.interaction.startVb.w, rect.height / state.interaction.startVb.h);
        const dx = (e.clientX - state.interaction.startClientX) / scale;
        const dy = (e.clientY - state.interaction.startClientY) / scale;
        state.viewBox.x = state.interaction.startVb.x - dx;
        state.viewBox.y = state.interaction.startVb.y - dy;
        applyViewBox();
        return;
      }

      if (state.interaction.mode === 'drag') {
        const dx = wc.x - state.interaction.startWc.x;
        const dy = wc.y - state.interaction.startWc.y;
        const { kind, id } = state.interaction;

        let item = null;
        if (kind === 'point') item = wall.electricalPoints.find((p) => p.id === id);
        else if (kind === 'furniture') item = wall.furniture.find((f) => f.id === id);
        else if (kind === 'opening') item = wall.openings.find((o) => o.id === id);
        else if (kind === 'design') item = wall.designLayers.find((d) => d.id === id);

        if (item) {
          item.x = snapVal(state.interaction.origX + dx, free);
          item.y = snapVal(state.interaction.origY + dy, free);
          state.interaction.moved = true;
          renderActiveCanvas();
          renderInspector();
        }
        return;
      }

      if (state.interaction.mode === 'resize') {
        const dx = wc.x - state.interaction.startWc.x;
        const dy = wc.y - state.interaction.startWc.y;
        const { kind, id, handle, orig } = state.interaction;
        const list = kind === 'design' ? wall.designLayers : kind === 'furniture' ? wall.furniture : wall.openings;
        const item = list.find((it) => it.id === id);
        if (!item) return;

        let nx = orig.x;
        let ny = orig.y;
        let nw = orig.width;
        let nh = orig.height;

        if (handle.includes('e')) nw = Math.max(50, snapVal(orig.width + dx, free));
        if (handle.includes('w')) {
          const right = orig.x + orig.width;
          nx = Math.min(right - 50, snapVal(orig.x + dx, free));
          nw = right - nx;
        }
        if (handle.includes('n')) nh = Math.max(50, snapVal(orig.height + dy, free));
        if (handle.includes('s')) {
          const top = orig.y + orig.height;
          ny = Math.min(top - 50, snapVal(orig.y + dy, free));
          nh = top - ny;
        }

        item.x = nx;
        item.y = ny;
        item.width = nw;
        item.height = nh;
        state.interaction.moved = true;
        renderActiveCanvas();
        renderInspector();
      }
    });

    const endPointer = (e) => {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) {
        pinchLastDist = null;
        pinchLastMid = null;
      }

      if (state.pendingPlacement && state.pendingPlacement.pointerId === e.pointerId) {
        const pending = state.pendingPlacement;
        state.pendingPlacement = null;
        const wall = getActiveWall();
        if (e.type === 'pointerup' && wall && activeTouches.size === 0) {
          const { x, y } = pending.targetWc;
          if (pending.tool.startsWith('point-')) {
            placePointAt(wall, pending.tool.slice(6), x, y);
            return;
          }
          if (pending.tool === 'route') {
            if (!state.routeDraft) {
              state.routeDraft = { points: [{ x, y }], cursor: { x, y } };
            } else {
              const prev = state.routeDraft.points[state.routeDraft.points.length - 1];
              if (x !== prev.x || y !== prev.y) {
                state.routeDraft.points.push({ x, y });
              }
            }
            renderActiveCanvas();
            return;
          }
          if (pending.tool === 'furniture') {
            openFurnitureModal(x, y);
            renderActiveCanvas();
            return;
          }
          if (pending.tool === 'opening') {
            openOpeningModal(x, y);
            renderActiveCanvas();
            return;
          }
        }
        renderActiveCanvas();
      }

      if (!state.interaction) return;
      if (state.interaction.moved) {
        commitChange();
        renderSchedule();
      }
      state.interaction = null;
      updateCanvasCursor();
    };

    dom.cadSvg.addEventListener('pointerup', endPointer);
    dom.cadSvg.addEventListener('pointercancel', endPointer);

    // Quick place in center of visible wall for tiny screens
    dom.btnPlaceCenter.addEventListener('click', () => {
      const wall = getActiveWall();
      if (!wall || !state.activeTool.startsWith('point-')) return;
      const cx = snapVal(state.viewBox.x + state.viewBox.w / 2, state.fineSnap);
      const cy = snapVal(wall.height - (state.viewBox.y + state.viewBox.h / 2), state.fineSnap);
      placePointAt(wall, state.activeTool.slice(6), cx, cy);
    });
  }

  /* ========================================================================
     MODALS (ADD/EDIT WALL, ADD DESIGN PATH, ADD FURNITURE/OPENING)
     ======================================================================== */
  function openModal(title, html, onMount) {
    dom.modalTitle.textContent = title;
    dom.modalBody.innerHTML = html;
    dom.modalBackdrop.classList.remove('hidden');
    if (onMount) onMount(dom.modalBody);
  }

  function closeModal() {
    dom.modalBackdrop.classList.add('hidden');
    dom.modalBody.closest('.modal-card')?.classList.remove('modal-card-wide');
    dom.modalBody.innerHTML = '';
  }

  function openCloudSyncModal() {
    const localBackups = getLocalDailyBackups();
    const conflictHtml = state.cloud.conflictInfo
      ? `<div class="tips-box" style="border-color:#f59e0b;color:#f59e0b;">
           <b>Обнаружен конфликт версий!</b> В таблице уже есть версия <b>v${state.cloud.conflictInfo.rev}</b> от «${escapeHtml(state.cloud.conflictInfo.editor || 'друга')}».
           <div style="display:flex;gap:6px;margin-top:6px;">
             <button type="button" id="mc-pull-conflict" class="btn btn-xs btn-primary">Загрузить из таблицы</button>
             <button type="button" id="mc-force-push" class="btn btn-xs btn-danger">Перезаписать своими</button>
           </div>
         </div>`
      : '';

    const localBackupsHtml = localBackups.length
      ? localBackups.map((b, idx) => `
          <div class="backup-item">
            <span><b>${escapeHtml(b.date)}</b> (${new Date(b.createdAt).toLocaleTimeString('ru-RU')})</span>
            <button type="button" class="btn btn-xs" data-restore-local="${idx}">Восстановить</button>
          </div>
        `).join('')
      : '<div class="panel-hint">Локальных снимков пока нет.</div>';

    openModal('Облачная синхронизация (Google Таблица) и Бэкапы', `
      ${conflictHtml}
      <div class="field">
        <label>URL веб-приложения Google Apps Script (Web App)</label>
        <input id="mc-url" type="url" class="input input-mono" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(state.cloud.webAppUrl)}">
      </div>
      <div class="form-grid-2">
        <div class="field">
          <label>Ваше имя (кто редактирует)</label>
          <input id="mc-editor" type="text" class="input" placeholder="Я / Друг" value="${escapeHtml(state.cloud.editor)}">
        </div>
        <div class="field">
          <label>Секретный ключ (если задан)</label>
          <input id="mc-secret" type="password" class="input" placeholder="Необязательно" value="${escapeHtml(state.cloud.secret)}">
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
        <input id="mc-autosync" type="checkbox" ${state.cloud.autoSync ? 'checked' : ''}>
        <span>Автосинхронизация (сохранять изменения и проверять правки друга каждые 12 сек)</span>
      </label>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        <button id="mc-save-cfg" type="button" class="btn btn-sm btn-primary">Подключить</button>
        <button id="mc-push" type="button" class="btn btn-sm" ${!state.cloud.webAppUrl ? 'disabled' : ''}>Отправить в таблицу</button>
        <button id="mc-pull" type="button" class="btn btn-sm" ${!state.cloud.webAppUrl ? 'disabled' : ''}>Загрузить из таблицы</button>
        <button id="mc-cloud-backup" type="button" class="btn btn-sm" ${!state.cloud.webAppUrl ? 'disabled' : ''}>Бэкап в таблицу сейчас</button>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <b style="font-size:12px;">Облачные бэкапы (лист «Бэкапы» в Google Таблице)</b>
          <button id="mc-load-cloud-backups" type="button" class="btn btn-xs" ${!state.cloud.webAppUrl ? 'disabled' : ''}>Обновить список</button>
        </div>
        <div id="mc-cloud-backups-list" class="backup-list">
          <div class="panel-hint">${state.cloud.webAppUrl ? 'Нажмите «Обновить список», чтобы увидеть бэкапы из таблицы.' : 'Сначала подключите URL Apps Script.'}</div>
        </div>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <b style="font-size:12px;">Локальные суточные снимки (в браузере)</b>
          <button id="mc-local-backup-now" type="button" class="btn btn-xs">+ Снимок сейчас</button>
        </div>
        <div class="backup-list">${localBackupsHtml}</div>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span class="panel-hint">Сбросить локальные правки и перечитать шаблон репозитория:</span>
        <button id="mc-reset-repo" type="button" class="btn btn-xs">Сбросить кэш (project.json)</button>
      </div>
    `, (body) => {
      const modalCard = body.closest('.modal-card');
      modalCard?.classList.add('modal-card-wide');

      const readFields = () => {
        state.cloud.webAppUrl = body.querySelector('#mc-url').value.trim();
        state.cloud.editor = body.querySelector('#mc-editor').value.trim() || 'Я';
        state.cloud.secret = body.querySelector('#mc-secret').value.trim();
        state.cloud.autoSync = body.querySelector('#mc-autosync').checked;
        saveCloudConfig();
        updateCloudBadge();
      };

      body.querySelector('#mc-save-cfg').addEventListener('click', async () => {
        readFields();
        if (!state.cloud.webAppUrl) {
          state.cloud.status = 'disconnected';
          updateCloudBadge();
          toast('Облако отключено', 'info');
          closeModal();
          return;
        }
        try {
          const pulled = await cloudPullProject(false);
          if (!pulled) {
            await cloudPushProject(true, false);
          }
          closeModal();
        } catch (err) {
          toast(`Не удалось подключиться: ${err.message}`, 'error');
        }
      });

      body.querySelector('#mc-push').addEventListener('click', async () => {
        readFields();
        await cloudPushProject(false, false);
      });
      body.querySelector('#mc-pull').addEventListener('click', async () => {
        readFields();
        await cloudPullProject(false);
        closeModal();
      });
      body.querySelector('#mc-pull-conflict')?.addEventListener('click', async () => {
        await cloudPullProject(false);
        closeModal();
      });
      body.querySelector('#mc-force-push')?.addEventListener('click', async () => {
        await cloudPushProject(true, false);
        closeModal();
      });

      body.querySelector('#mc-cloud-backup').addEventListener('click', async () => {
        readFields();
        try {
          const resp = await fetch(state.cloud.webAppUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'backup', secret: state.cloud.secret || '' })
          });
          const data = await resp.json();
          if (!data.ok) throw new Error(data.error || 'Ошибка');
          toast(data.created ? `Бэкап за ${data.date} сохранён в лист «Бэкапы»!` : (data.reason || 'Готово'), 'success');
        } catch (err) {
          toast(`Ошибка бэкапа: ${err.message}`, 'error');
        }
      });

      const loadCloudBackupsList = async () => {
        readFields();
        if (!state.cloud.webAppUrl) return;
        const box = body.querySelector('#mc-cloud-backups-list');
        box.innerHTML = '<div class="panel-hint">Загрузка...</div>';
        try {
          const resp = await fetch(buildGasUrl({ action: 'backups' }), { cache: 'no-store' });
          const data = await resp.json();
          if (!data.ok) throw new Error(data.error || 'Ошибка');
          if (!data.backups.length) {
            box.innerHTML = '<div class="panel-hint">В листе «Бэкапы» пока нет записей.</div>';
            return;
          }
          box.innerHTML = data.backups.map((b) => `
            <div class="backup-item">
              <span><b>${escapeHtml(b.date)}</b> · v${b.rev} (${escapeHtml(b.editor || '—')})</span>
              <button type="button" class="btn btn-xs" data-restore-cloud="${b.rowIndex}">Восстановить</button>
            </div>
          `).join('');
          box.querySelectorAll('[data-restore-cloud]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              if (!confirm('Восстановить проект из этой резервной копии?')) return;
              const rResp = await fetch(buildGasUrl({ action: 'getBackup', row: btn.dataset.restoreCloud }), { cache: 'no-store' });
              const rData = await rResp.json();
              if (!rData.ok || !rData.backup?.project) return toast('Не удалось прочитать бэкап', 'error');
              state.project = normalizeProject(rData.backup.project);
              state.activeTab = state.project.walls[0]?.id || 'overview';
              state.selection = null;
              commitChange();
              renderAll();
              closeModal();
              toast(`Восстановлена копия от ${rData.backup.date}`, 'success');
            });
          });
        } catch (err) {
          box.innerHTML = `<div class="panel-hint">Ошибка: ${escapeHtml(err.message)}</div>`;
        }
      };

      body.querySelector('#mc-load-cloud-backups').addEventListener('click', loadCloudBackupsList);
      if (state.cloud.webAppUrl) {
        loadCloudBackupsList();
      }

      body.querySelector('#mc-reset-repo').addEventListener('click', async () => {
        await resetFromRepo();
        closeModal();
      });

      body.querySelector('#mc-local-backup-now').addEventListener('click', () => {
        saveDailyLocalBackup(true);
        toast('Локальный снимок сохранён', 'success');
        openCloudSyncModal();
      });

      body.querySelectorAll('[data-restore-local]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = localBackups[Number(btn.dataset.restoreLocal)];
          if (!b || !confirm(`Восстановить локальный снимок от ${b.date}?`)) return;
          state.project = normalizeProject(b.project);
          state.activeTab = state.project.walls[0]?.id || 'overview';
          state.selection = null;
          commitChange();
          renderAll();
          closeModal();
          toast(`Восстановлен локальный снимок от ${b.date}`, 'success');
        });
      });
    });
  }

  function openWallModal(existingWall = null) {
    const isEdit = Boolean(existingWall);
    const num = state.project.walls.length + 1;
    openModal(isEdit ? 'Настройки стены' : 'Добавить стену', `
      <form id="modal-wall-form">
        <div class="field">
          <label>Название стены</label>
          <input id="mw-name" type="text" class="input" required value="${escapeHtml(isEdit ? existingWall.name : `Стена ${num} (3500×2650)`)}">
        </div>
        <div class="form-grid-2" style="margin-top:8px;">
          <div class="field">
            <label>Длина (мм)</label>
            <input id="mw-w" type="number" min="300" step="10" class="input input-mono" required value="${isEdit ? existingWall.width : 3500}">
          </div>
          <div class="field">
            <label>Высота потолка (мм)</label>
            <input id="mw-h" type="number" min="300" step="10" class="input input-mono" required value="${isEdit ? existingWall.height : 2650}">
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm" id="mw-cancel">Отмена</button>
          <button type="submit" class="btn btn-sm btn-primary">${isEdit ? 'Сохранить' : 'Создать стену'}</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#mw-cancel').addEventListener('click', closeModal);
      body.querySelector('#modal-wall-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#mw-name').value.trim();
        const width = Math.max(300, roundInt(body.querySelector('#mw-w').value));
        const height = Math.max(300, roundInt(body.querySelector('#mw-h').value));
        if (isEdit) {
          existingWall.name = name || existingWall.name;
          existingWall.width = width;
          existingWall.height = height;
        } else {
          const nw = normalizeWall({ id: uid('wall'), name, width, height }, state.project.walls.length);
          state.project.walls.push(nw);
          state.activeTab = nw.id;
        }
        commitChange();
        closeModal();
        renderAll();
        if (!isEdit) requestAnimationFrame(() => fitWallToView(getActiveWall()));
      });
    });
  }

  function openDesignPathModal() {
    const wall = getActiveWall();
    if (!wall) return;
    openModal('Добавить слой дизайна из репозитория', `
      <form id="modal-des-form">
        <div class="field">
          <label>Относительный путь к файлу (хранится в Git без раздувания JSON)</label>
          <input id="md-src" type="text" class="input input-mono" required placeholder="./assets/wall1-design.jpg" value="./assets/">
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Название слоя</label>
          <input id="md-name" type="text" class="input" placeholder="Рендер / Эскиз 1">
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm" id="md-cancel">Отмена</button>
          <button type="submit" class="btn btn-sm btn-primary">Добавить слой</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#md-cancel').addEventListener('click', closeModal);
      body.querySelector('#modal-des-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const src = body.querySelector('#md-src').value.trim();
        const name = body.querySelector('#md-name').value.trim() || src.split('/').pop() || 'Дизайн-слой';
        const layer = {
          id: uid('des'),
          name,
          src,
          x: 0,
          y: 0,
          width: wall.width,
          height: wall.height,
          opacity: 80,
          blendMode: 'normal',
          visible: true,
          locked: false
        };
        wall.designLayers.push(layer);
        wall.layers.design.visible = true;
        state.selection = { kind: 'design', id: layer.id };
        commitChange();
        closeModal();
        renderAll();
      });
    });
  }

  function openFurnitureModal(defaultX = 200, defaultY = 0) {
    const wall = getActiveWall();
    if (!wall) return;
    openModal('Добавить контур мебели', `
      <form id="modal-furn-form">
        <div class="field">
          <label>Название мебели</label>
          <input id="mf-name" type="text" class="input" required value="Тумба / Стол">
        </div>
        <div class="form-grid-2" style="margin-top:8px;">
          <div class="field"><label>Отступ слева X (мм)</label><input id="mf-x" type="number" step="10" class="input input-mono" value="${clamp(defaultX, 0, wall.width)}"></div>
          <div class="field"><label>От пола Y (мм)</label><input id="mf-y" type="number" step="10" class="input input-mono" value="${Math.max(0, defaultY)}"></div>
          <div class="field"><label>Ширина (мм)</label><input id="mf-w" type="number" min="50" step="10" class="input input-mono" value="1200"></div>
          <div class="field"><label>Высота (мм)</label><input id="mf-h" type="number" min="50" step="10" class="input input-mono" value="750"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm" id="mf-cancel">Отмена</button>
          <button type="submit" class="btn btn-sm btn-primary">Добавить</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#mf-cancel').addEventListener('click', closeModal);
      body.querySelector('#modal-furn-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const item = {
          id: uid('furn'),
          name: body.querySelector('#mf-name').value.trim() || 'Мебель',
          x: roundInt(body.querySelector('#mf-x').value),
          y: roundInt(body.querySelector('#mf-y').value),
          width: Math.max(50, roundInt(body.querySelector('#mf-w').value)),
          height: Math.max(50, roundInt(body.querySelector('#mf-h').value)),
          note: ''
        };
        wall.furniture.push(item);
        wall.layers.furniture.visible = true;
        state.selection = { kind: 'furniture', id: item.id };
        commitChange();
        closeModal();
        setActiveTool('select');
        renderAll();
      });
    });
  }

  function openOpeningModal(defaultX = 200, defaultY = 0) {
    const wall = getActiveWall();
    if (!wall) return;
    openModal('Добавить проём', `
      <form id="modal-op-form">
        <div class="field">
          <label>Тип проёма</label>
          <select id="mo-type" class="select">
            <option value="door">Дверь</option>
            <option value="window">Окно</option>
            <option value="niche">Ниша / Проём</option>
          </select>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Название</label>
          <input id="mo-name" type="text" class="input" value="Дверь">
        </div>
        <div class="form-grid-2" style="margin-top:8px;">
          <div class="field"><label>Отступ слева X (мм)</label><input id="mo-x" type="number" step="10" class="input input-mono" value="${clamp(defaultX, 0, wall.width)}"></div>
          <div class="field"><label>От пола Y (мм)</label><input id="mo-y" type="number" step="10" class="input input-mono" value="${Math.max(0, defaultY)}"></div>
          <div class="field"><label>Ширина (мм)</label><input id="mo-w" type="number" min="100" step="10" class="input input-mono" value="900"></div>
          <div class="field"><label>Высота (мм)</label><input id="mo-h" type="number" min="100" step="10" class="input input-mono" value="2100"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm" id="mo-cancel">Отмена</button>
          <button type="submit" class="btn btn-sm btn-primary">Добавить</button>
        </div>
      </form>
    `, (body) => {
      const selType = body.querySelector('#mo-type');
      const nameIn = body.querySelector('#mo-name');
      const yIn = body.querySelector('#mo-y');
      const wIn = body.querySelector('#mo-w');
      const hIn = body.querySelector('#mo-h');
      selType.addEventListener('change', () => {
        if (selType.value === 'window') {
          nameIn.value = 'Окно'; yIn.value = 850; wIn.value = 1400; hIn.value = 1450;
        } else if (selType.value === 'door') {
          nameIn.value = 'Дверь'; yIn.value = 0; wIn.value = 900; hIn.value = 2100;
        } else {
          nameIn.value = 'Ниша';
        }
      });
      body.querySelector('#mo-cancel').addEventListener('click', closeModal);
      body.querySelector('#modal-op-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const item = {
          id: uid('op'),
          type: selType.value,
          name: nameIn.value.trim() || OPENING_TYPES[selType.value],
          x: roundInt(body.querySelector('#mo-x').value),
          y: roundInt(yIn.value),
          width: Math.max(100, roundInt(wIn.value)),
          height: Math.max(100, roundInt(hIn.value))
        };
        wall.openings.push(item);
        wall.layers.openings.visible = true;
        state.selection = { kind: 'opening', id: item.id };
        commitChange();
        closeModal();
        setActiveTool('select');
        renderAll();
      });
    });
  }

  /* ========================================================================
     A4 LANDSCAPE PRINT SHEET BUILDER
     ======================================================================== */
  function buildPrintSheet() {
    const wall = getActiveWall() || state.project.walls[0];
    if (!wall) return;

    const W = wall.width;
    const H = wall.height;
    const svg = svgEl('svg', {
      xmlns: SVG_NS,
      viewBox: `-260 -180 ${W + 520} ${H + 300}`,
      preserveAspectRatio: 'xMidYMid meet'
    });

    // Subtle 500mm print grid
    for (let gx = 500; gx < W; gx += 500) {
      svg.appendChild(svgEl('line', { x1: gx, y1: 0, x2: gx, y2: H, stroke: '#e2e8f0', 'stroke-width': 2 }));
    }
    for (let gy = 500; gy < H; gy += 500) {
      svg.appendChild(svgEl('line', { x1: 0, y1: H - gy, x2: W, y2: H - gy, stroke: '#e2e8f0', 'stroke-width': 2 }));
    }

    // Wall outline & floor line
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#ffffff', stroke: '#000000', 'stroke-width': 4 }));
    svg.appendChild(svgEl('line', { x1: -180, y1: H, x2: W + 180, y2: H, stroke: '#16a34a', 'stroke-width': 5 }));
    svg.appendChild(svgEl('text', { x: -170, y: H + 48, 'font-size': 32, fill: '#16a34a', 'font-weight': 'bold' }, 'Пол 0 мм'));

    // Design images if visible
    if (wall.layers.design.visible) {
      for (const d of wall.designLayers) {
        if (!d.visible || !d.src) continue;
        svg.appendChild(svgEl('image', {
          href: d.src, x: d.x, y: H - d.y - d.height, width: d.width, height: d.height,
          preserveAspectRatio: 'none', opacity: (d.opacity ?? 100) / 100
        }));
      }
    }

    // Openings
    if (wall.layers.openings.visible) {
      for (const o of wall.openings) {
        const sy = H - o.y - o.height;
        svg.appendChild(svgEl('rect', { x: o.x, y: sy, width: o.width, height: o.height, fill: '#f1f5f9', stroke: '#475569', 'stroke-width': 3 }));
        svg.appendChild(svgEl('text', {
          x: o.x + o.width / 2, y: sy + o.height / 2, 'font-size': 36, fill: '#334155',
          'text-anchor': 'middle', 'dominant-baseline': 'central'
        }, `${o.name} (${o.width}×${o.height})`));
      }
    }

    // Furniture
    if (wall.layers.furniture.visible) {
      for (const f of wall.furniture) {
        const sy = H - f.y - f.height;
        svg.appendChild(svgEl('rect', {
          x: f.x, y: sy, width: f.width, height: f.height,
          fill: 'rgba(2,132,199,0.06)', stroke: '#0284c7', 'stroke-width': 3, 'stroke-dasharray': '16 10'
        }));
        svg.appendChild(svgEl('text', {
          x: f.x + f.width / 2, y: sy + f.height / 2, 'font-size': 34, fill: '#0284c7',
          'text-anchor': 'middle', 'dominant-baseline': 'central'
        }, f.name));
      }
    }

    // Routes
    if (wall.layers.routes.visible) {
      for (const r of wall.cableRoutes) {
        const ptsAttr = r.points.map((p) => `${p.x},${H - p.y}`).join(' ');
        svg.appendChild(svgEl('polyline', {
          points: ptsAttr, fill: 'none',
          stroke: r.status === 'existing' ? '#64748b' : '#dc2626',
          'stroke-width': r.status === 'existing' ? 4 : 6,
          'stroke-dasharray': r.status === 'existing' ? '14 10' : null
        }));
      }
    }

    // Points + coordinate callouts
    wall.electricalPoints.forEach((pt, idx) => {
      if (pt.status === 'existing' && !wall.layers.pointsExisting.visible) return;
      if (pt.status === 'planned' && !wall.layers.pointsPlanned.visible) return;
      renderElectricalSymbol(svg, pt, wall, idx + 1, { forPrint: true, interactive: false });
    });

    // Overall Wall Dimensions
    renderDimLine(svg, 0, -90, W, -90, `${W} мм`, { forPrint: true, extStart: { x: 0, y: 0 }, extEnd: { x: W, y: 0 } });
    renderDimLine(svg, W + 110, 0, W + 110, H, `${H} мм`, { forPrint: true, extStart: { x: W, y: 0 }, extEnd: { x: W, y: H } });

    const routesM = formatMeters(computeWallRoutesTotalMm(wall));
    const dateStr = new Date().toLocaleDateString('ru-RU');

    let tableRows = '';
    wall.electricalPoints.forEach((pt, idx) => {
      const meta = POINT_TYPES[pt.type] || POINT_TYPES.socket;
      const extra = [pt.type === 'socket' ? `${pt.posts || 1} п.` : pt.variant, pt.group].filter(Boolean).join(' / ');
      tableRows += `
        <tr>
          <td><b>#${idx + 1}</b></td>
          <td>${pt.status === 'existing' ? 'Сущ. (До)' : 'Новая (После)'}</td>
          <td>${escapeHtml(meta.label)}</td>
          <td>${pt.x}</td>
          <td>${W - pt.x}</td>
          <td>${pt.y}</td>
          <td>${escapeHtml(extra || '—')}</td>
          <td>${escapeHtml(pt.note || '—')}</td>
        </tr>
      `;
    });

    dom.printSheet.innerHTML = `
      <div class="print-header">
        <div>
          <p class="print-title">${escapeHtml(state.project.projectName)} — ${escapeHtml(wall.name)}</p>
          <div style="font-size:9pt;margin-top:2px;">Габариты стены: ${W} × ${H} мм | Штробы: ${routesM} | Точек: ${wall.electricalPoints.length}</div>
        </div>
        <div class="print-meta">
          <div>Лист А4 (альбомная)</div>
          <div>Дата: ${dateStr}</div>
        </div>
      </div>
      <div class="print-drawing-box">
        <div id="print-svg-slot"></div>
        <div class="print-legend">
          <span>● <b>Сплошной контур</b> — Новая точка (После)</span>
          <span>◌ <b>Пунктирный серый</b> — Существующая (До)</span>
          <span>▬ <b>Красная линия</b> — Штроба / трасса</span>
          <span>▭ <b>Синий пунктир</b> — Мебель</span>
        </div>
      </div>
      <div class="print-table-title">Экспликация точек электрики (${escapeHtml(wall.name)})</div>
      <table class="print-table">
        <thead>
          <tr>
            <th>№</th><th>Статус</th><th>Тип</th><th>Отступ слева (мм)</th>
            <th>Отступ справа (мм)</th><th>Высота от пола (мм)</th><th>Посты / Группа</th><th>Примечание</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows || '<tr><td colspan="8" style="text-align:center;">Нет точек электрики</td></tr>'}
        </tbody>
      </table>
    `;
    dom.printSheet.querySelector('#print-svg-slot').appendChild(svg);
  }

  /* ========================================================================
     GLOBAL CONTROLS & EVENTS
     ======================================================================== */
  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    dom.iconSun.classList.toggle('hidden', theme === 'light');
    dom.iconMoon.classList.toggle('hidden', theme === 'dark');
  }

  function bindGlobalEvents() {
    // Theme
    const savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
    setTheme(savedTheme);
    dom.btnTheme.addEventListener('click', () => {
      const curr = document.documentElement.getAttribute('data-theme');
      setTheme(curr === 'dark' ? 'light' : 'dark');
    });

    // Wall management
    dom.btnAddWall.addEventListener('click', () => openWallModal(null));
    dom.btnOverviewAddWall.addEventListener('click', () => openWallModal(null));
    dom.btnWallSettings.addEventListener('click', () => {
      const wall = getActiveWall();
      if (wall) openWallModal(wall);
    });
    dom.inputProjectName.addEventListener('change', (e) => {
      state.project.projectName = e.target.value.trim() || state.project.projectName;
      commitChange();
    });

    // Download project.json
    dom.btnDownloadJson.addEventListener('click', () => {
      const json = JSON.stringify(serializeProject(state.project, false), null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'project.json';
      a.click();
      URL.revokeObjectURL(url);
      toast('Файл project.json скачан — замените им data/project.json в репозитории', 'success');
    });

    // Import JSON
    dom.btnImportJson.addEventListener('click', () => dom.inputImportJson.click());
    dom.inputImportJson.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        state.project = normalizeProject(JSON.parse(text));
        state.activeTab = state.project.walls[0]?.id || 'overview';
        state.selection = null;
        commitChange();
        renderAll();
        requestAnimationFrame(() => fitWallToView(getActiveWall()));
        toast('Конфигурация JSON импортирована', 'success');
      } catch (_) {
        toast('Ошибка чтения JSON файла', 'error');
      } finally {
        e.target.value = '';
      }
    });

    dom.btnRefreshRepo?.addEventListener('click', resetFromRepo);

    // Copy shareable link (#state=...)
    dom.btnCopyLink.addEventListener('click', async () => {
      try {
        const { hash, strippedInlineCount } = await encodeStateToHash(state.project);
        const fullUrl = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
        window.location.hash = hash;
        await navigator.clipboard.writeText(fullUrl);
        if (strippedInlineCount > 0) {
          toast(`Ссылка скопирована! (${strippedInlineCount} встроенных картинок исключены — для ссылки используйте пути ./assets/...)`, 'warn');
        } else {
          toast('Ссылка со сжатым состоянием (#state=...) скопирована в буфер!', 'success');
        }
      } catch (_) {
        toast('Ссылка обновлена в адресной строке — скопируйте её из браузера', 'info');
      }
    });

    // Cloud sync & backups
    dom.btnCloudSync.addEventListener('click', openCloudSyncModal);

    // Print A4
    dom.btnPrint.addEventListener('click', () => {
      buildPrintSheet();
      window.print();
    });
    window.addEventListener('beforeprint', buildPrintSheet);

    // Toolbar buttons
    document.querySelectorAll('.left-toolbar .tool-btn[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => setActiveTool(btn.dataset.tool));
    });

    const setNewStatus = (status) => {
      state.newPointStatus = status;
      dom.btnModePlanned.classList.toggle('active', status === 'planned');
      dom.btnModeExisting.classList.toggle('active', status === 'existing');
      setActiveTool(state.activeTool);
    };
    dom.btnModePlanned.addEventListener('click', () => setNewStatus('planned'));
    dom.btnModeExisting.addEventListener('click', () => setNewStatus('existing'));

    dom.btnUndo.addEventListener('click', undo);
    dom.btnRedo.addEventListener('click', redo);
    dom.btnFitView.addEventListener('click', () => fitWallToView(getActiveWall()));

    // Touch-friendly HUD controls (Snap 10mm/1mm, Sidebar toggle, Route Finish/Cancel)
    dom.btnSnapToggle.addEventListener('click', () => {
      state.fineSnap = !state.fineSnap;
      dom.btnSnapToggle.textContent = state.fineSnap ? 'Шаг: 1 мм' : 'Шаг: 10 мм';
      dom.btnSnapToggle.classList.toggle('btn-snap-fine', state.fineSnap);
    });
    dom.btnToggleSidebar.addEventListener('click', () => {
      const collapsed = dom.rightSidebar.classList.toggle('collapsed');
      dom.btnToggleSidebar.textContent = collapsed ? 'Панель +' : 'Панель';
      requestAnimationFrame(() => {
        renderRulers();
        updateZoomLabel();
      });
    });
    dom.btnRouteFinish.addEventListener('click', finishRouteDraft);
    dom.btnRouteCancel.addEventListener('click', () => {
      state.routeDraft = null;
      renderActiveCanvas();
    });

    // Zoom pill
    dom.btnZoomIn.addEventListener('click', () => zoomAt(1 / 1.25));
    dom.btnZoomOut.addEventListener('click', () => zoomAt(1.25));
    dom.btnZoomReset.addEventListener('click', () => fitWallToView(getActiveWall()));

    // Schedule collapse & filter
    dom.btnToggleSchedule.addEventListener('click', () => {
      const collapsed = dom.scheduleDrawer.classList.toggle('collapsed');
      dom.btnToggleSchedule.setAttribute('aria-expanded', String(!collapsed));
    });
    dom.scheduleFilterStatus.addEventListener('change', (e) => {
      state.scheduleFilter = e.target.value;
      renderSchedule();
    });

    // Design Layers Add
    dom.btnAddDesignPath.addEventListener('click', openDesignPathModal);
    dom.btnAddDesignFile.addEventListener('click', () => dom.inputDesignFile.click());
    dom.inputDesignFile.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (file) await addDesignImageFromBlob(file, file.name);
      e.target.value = '';
    });

    // Ctrl+V paste image
    window.addEventListener('paste', async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            await addDesignImageFromBlob(blob, `Буфер ${new Date().toLocaleTimeString('ru-RU')}`);
          }
          break;
        }
      }
    });

    // Inspector Deselect
    dom.btnDeselect.addEventListener('click', () => {
      state.selection = null;
      renderLayersPanel();
      renderInspector();
      renderSchedule();
      renderActiveCanvas();
    });

    // Modal close
    dom.modalClose.addEventListener('click', closeModal);
    dom.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.modalBackdrop) closeModal();
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') state.shiftPressed = true;
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        state.spacePressed = true;
        updateCanvasCursor();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key.toLowerCase() === 'v') {
        setActiveTool('select');
      } else if (e.key.toLowerCase() === 'h') {
        setActiveTool('pan');
      } else if (e.key.toLowerCase() === 'f') {
        fitWallToView(getActiveWall());
      } else if (e.key === 'Enter' && state.activeTool === 'route' && state.routeDraft) {
        finishRouteDraft();
      } else if (e.key === 'Escape') {
        if (!dom.modalBackdrop.classList.contains('hidden')) closeModal();
        else if (state.routeDraft) { state.routeDraft = null; renderActiveCanvas(); }
        else setActiveTool('select');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selection) {
          e.preventDefault();
          deleteSelected();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') state.shiftPressed = false;
      if (e.code === 'Space') {
        state.spacePressed = false;
        updateCanvasCursor();
      }
    });

    window.addEventListener('resize', () => {
      if (state.activeTab !== 'overview') {
        renderRulers();
        updateZoomLabel();
      }
    });
  }

  /* ========================================================================
     BOOTSTRAP
     ======================================================================== */
  async function init() {
    bindGlobalEvents();
    bindCanvasEvents();
    await initProjectData();
    startCloudPolling();
    // Auto-collapse schedule drawer on touch / narrow screens so canvas stays spacious
    if (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 1024) {
      dom.scheduleDrawer.classList.add('collapsed');
      dom.btnToggleSchedule.setAttribute('aria-expanded', 'false');
    }
    renderAll();
    setActiveTool('select');
    if (state.activeTab !== 'overview') {
      requestAnimationFrame(() => fitWallToView(getActiveWall()));
    }
  }

  init();
})();
