(() => {
  'use strict';

  const EXPLORED_KEY = 'mindmap_2d_top1000_explored_v1';
  const MASTERY_KEY = 'mindmap_2d_top1000_mastery_v1';
  const MIN_ZOOM = 0.2;
  const MAX_ZOOM = 2.2;

  const CATEGORY_META = {
    der: { label: 'Danh từ Đực (der)', short: 'der', color: '#2563EB' },
    die: { label: 'Danh từ Cái (die)', short: 'die', color: '#DC2626' },
    das: { label: 'Danh từ Trung (das)', short: 'das', color: '#16A34A' },
    pl: { label: 'Số nhiều (pl.)', short: 'pl.', color: '#0D9488' },
    verb: { label: 'Động từ', short: 'V', color: '#D97706' },
    adjective: { label: 'Tính từ', short: 'Adj', color: '#9333EA' },
    adverb: { label: 'Trạng từ', short: 'Adv', color: '#DB2777' },
    grammar: { label: 'Từ chức năng', short: 'Gr', color: '#475569' },
  };

  const CEFR_META = {
    A1: { label: 'A1 • Cốt lõi', color: '#16A34A' },
    A2: { label: 'A2 • Mở rộng', color: '#2563EB' },
    B1: { label: 'B1 • Trung cấp', color: '#9333EA' },
    B2: { label: 'B2 • Nâng cao', color: '#D97706' },
  };

  const LINK_META = {
    family: { label: 'Họ từ / Ghép từ', color: '#D97706' },
    antonym: { label: 'Trái nghĩa / Cặp đôi', color: '#E11D48' },
    collocation: { label: 'Cụm hay đi cùng', color: '#0284C7' },
    topic: { label: 'Cùng chủ đề', color: '#94A3B8' },
  };

  const state = {
    graph: { meta: {}, categories: [], clusters: [], nodes: [], links: [] },
    nodeMap: new Map(),
    clusterMap: new Map(),
    clusterNodesMap: new Map(),
    adjMap: new Map(),
    subBranchPos: new Map(),
    nodePos: new Map(),
    bounds: { minX: -1200, maxX: 1200, minY: -1200, maxY: 1200 },

    screen: 'hub', // 'hub' | 'mindmap'
    hubCategoryFilter: 'all',
    activeClusterId: null,
    branchMode: 'pos', // 'pos' | 'cefr'

    exploredIds: new Set(),
    masteryMap: new Map(),
    soundEffectsEnabled: true,
    activeRecallMode: false,
    activeCategory: 'all',
    activeCefr: 'all',
    selectedNodeId: null,

    // Pan & Zoom Camera
    tx: 0,
    ty: 0,
    zoom: 0.88,

    // Pointer state
    pointers: new Map(),
    isPanning: false,
    panStartX: 0,
    panStartY: 0,
    startTx: 0,
    startTy: 0,
    dragDistance: 0,
    pinchStartDist: 0,
    pinchStartZoom: 0.88,
  };

  const els = {
    // Screen 1: Topic Hub
    topicHub: document.getElementById('topic-hub'),
    hubProgressBadge: document.getElementById('hub-progress-badge'),
    hubProgressFill: document.getElementById('hub-progress-fill'),
    hubSearchInput: document.getElementById('hub-search-input'),
    hubSearchDropdown: document.getElementById('hub-search-dropdown'),
    hubCatTabs: document.getElementById('hub-cat-tabs'),
    hubTopicsContainer: document.getElementById('hub-topics-container'),

    // Screen 2: Mindmap Screen
    mindmapScreen: document.getElementById('mindmap-screen'),
    viewport: document.getElementById('mindmap-viewport'),
    world: document.getElementById('mindmap-world'),
    edgesSvg: document.getElementById('mindmap-edges'),
    edgesActiveSvg: document.getElementById('mindmap-edges-active'),
    nodesLayer: document.getElementById('mindmap-nodes-layer'),

    btnBackHub: document.getElementById('btn-back-hub'),
    clusterSelect: document.getElementById('cluster-select'),
    topicProgressBadge: document.getElementById('topic-progress-badge'),
    searchInput: document.getElementById('search-input'),
    searchDropdown: document.getElementById('search-dropdown'),
    btnBranchMode: document.getElementById('btn-branch-mode'),
    btnToggleSfx: document.getElementById('btn-toggle-sfx'),
    btnToggleRecall: document.getElementById('btn-toggle-recall'),
    btnToggleLegend: document.getElementById('btn-toggle-legend'),
    legendPopover: document.getElementById('legend-popover'),
    cefrFilterGroup: document.getElementById('cefr-filter-group'),
    legendCats: document.getElementById('legend-cats'),

    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    zoomLabel: document.getElementById('zoom-label'),
    btnZoomFit: document.getElementById('btn-zoom-fit'),
    btnZoomCenter: document.getElementById('btn-zoom-center'),

    wordPopup: document.getElementById('word-popup'),
    popupCard: document.getElementById('popup-card'),
    popupVisualCue: document.getElementById('popup-visual-cue'),
    popupCatBadge: document.getElementById('popup-cat-badge'),
    popupRankBadge: document.getElementById('popup-rank-badge'),
    popupCefrBadge: document.getElementById('popup-cefr-badge'),
    btnClosePopup: document.getElementById('btn-close-popup'),
    popupGerman: document.getElementById('popup-german'),
    btnPopupReplay: document.getElementById('btn-popup-replay'),
    popupIpa: document.getElementById('popup-ipa'),
    popupEnglish: document.getElementById('popup-english'),
    popupVietnamese: document.getElementById('popup-vietnamese'),
    popupMemoryHook: document.getElementById('popup-memory-hook'),
    btnPopupMastered: document.getElementById('btn-popup-mastered'),
    btnPopupReview: document.getElementById('btn-popup-review'),
    popupConnChips: document.getElementById('popup-conn-chips'),

    toast: document.getElementById('toast'),
  };

  // Single shared Audio + monotonic playbackToken + Web Audio SFX
  const sharedAudio = new Audio();
  sharedAudio.preload = 'auto';
  let playbackToken = 0;
  let activeSpeakingEl = null;
  let pendingSfxTimer = null;
  let audioCtx = null;

  function getAudioContext() {
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playTone(ctx, freq, startOffset, duration, type = 'sine', gainPeak = 0.14, endFreq = null) {
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playSemanticSfx(sfxType) {
    if (!state.soundEffectsEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      switch (sfxType) {
        case 'clock':
          playTone(ctx, 880, 0, 0.07, 'triangle', 0.12);
          playTone(ctx, 660, 0.1, 0.08, 'triangle', 0.12);
          break;
        case 'night':
          playTone(ctx, 330, 0, 0.22, 'sine', 0.12);
          playTone(ctx, 247, 0.08, 0.24, 'sine', 0.1);
          break;
        case 'coin':
          playTone(ctx, 988, 0, 0.09, 'sine', 0.13);
          playTone(ctx, 1319, 0.08, 0.18, 'sine', 0.13);
          break;
        case 'door':
          playTone(ctx, 220, 0, 0.08, 'triangle', 0.14);
          playTone(ctx, 180, 0.09, 0.1, 'triangle', 0.12);
          break;
        case 'positive':
          playTone(ctx, 523, 0, 0.1, 'sine', 0.12);
          playTone(ctx, 659, 0.07, 0.12, 'sine', 0.12);
          playTone(ctx, 784, 0.14, 0.16, 'sine', 0.12);
          break;
        case 'negative':
          playTone(ctx, 311, 0, 0.12, 'sawtooth', 0.07);
          playTone(ctx, 233, 0.11, 0.16, 'sawtooth', 0.07);
          break;
        case 'question':
          playTone(ctx, 440, 0, 0.18, 'sine', 0.13, 680);
          break;
        case 'voice':
          playTone(ctx, 392, 0, 0.09, 'triangle', 0.11);
          playTone(ctx, 494, 0.08, 0.12, 'triangle', 0.11);
          break;
        case 'eye':
          playTone(ctx, 740, 0, 0.14, 'sine', 0.11, 920);
          break;
        case 'water':
          playTone(ctx, 520, 0, 0.16, 'sine', 0.11, 780);
          playTone(ctx, 640, 0.09, 0.14, 'sine', 0.09, 960);
          break;
        case 'motion':
          playTone(ctx, 330, 0, 0.16, 'triangle', 0.11, 660);
          break;
        case 'big':
          playTone(ctx, 146, 0, 0.22, 'triangle', 0.16);
          playTone(ctx, 220, 0.04, 0.22, 'sine', 0.12);
          break;
        case 'small':
          playTone(ctx, 1046, 0, 0.12, 'sine', 0.1);
          break;
        case 'heart':
          playTone(ctx, 261, 0, 0.11, 'sine', 0.14, 196);
          playTone(ctx, 329, 0.12, 0.15, 'sine', 0.12);
          break;
        case 'gender_der':
          playTone(ctx, 196, 0, 0.2, 'triangle', 0.13);
          playTone(ctx, 294, 0.03, 0.2, 'sine', 0.1);
          break;
        case 'gender_die':
          playTone(ctx, 523, 0, 0.18, 'sine', 0.11);
          playTone(ctx, 659, 0.03, 0.18, 'sine', 0.1);
          break;
        case 'gender_das':
          playTone(ctx, 330, 0, 0.18, 'sine', 0.11);
          playTone(ctx, 440, 0.03, 0.18, 'sine', 0.1);
          break;
        default:
          playTone(ctx, 440, 0, 0.14, 'sine', 0.1);
          break;
      }
    } catch (_) {
      // ignore
    }
  }

  function stopAudio() {
    playbackToken += 1;
    if (pendingSfxTimer) {
      clearTimeout(pendingSfxTimer);
      pendingSfxTimer = null;
    }
    sharedAudio.onended = null;
    sharedAudio.onerror = null;
    try {
      sharedAudio.pause();
      sharedAudio.currentTime = 0;
    } catch (_) {
      // ignore
    }
    if (activeSpeakingEl) {
      activeSpeakingEl.classList.remove('is-speaking');
      activeSpeakingEl = null;
    }
  }

  function playNodeAudio(src, el, sfxType = null) {
    stopAudio();
    if (!src) return;
    const token = playbackToken;

    if (el) {
      el.classList.add('is-speaking');
      activeSpeakingEl = el;
    }

    const startMp3 = () => {
      if (token !== playbackToken) return;
      const clear = () => {
        if (token !== playbackToken) return;
        if (el) el.classList.remove('is-speaking');
        if (activeSpeakingEl === el) activeSpeakingEl = null;
      };

      sharedAudio.onended = clear;
      sharedAudio.onerror = () => {
        if (token !== playbackToken) return;
        clear();
        showToast('Không tải được file âm thanh.');
      };

      try {
        sharedAudio.src = src;
        sharedAudio.currentTime = 0;
      } catch (_) {
        // ignore
      }

      const p = sharedAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          if (token !== playbackToken || (err && err.name === 'AbortError')) return;
          clear();
        });
      }
    };

    if (state.soundEffectsEnabled && sfxType) {
      playSemanticSfx(sfxType);
      pendingSfxTimer = setTimeout(() => {
        pendingSfxTimer = null;
        startMp3();
      }, 140);
    } else {
      startMp3();
    }
  }

  // Utilities
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(str) {
    return String(str ?? '')
      .trim()
      .replace(/[Ää]/g, 'a')
      .replace(/[Öö]/g, 'o')
      .replace(/[Üü]/g, 'u')
      .replace(/ß/g, 's')
      .replace(/[Đđ]/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function getSvgByIconId(iconId) {
    if (!iconId) return null;
    const fn =
      window.COLOR_ICONS && typeof window.COLOR_ICONS.getColorIconSvg === 'function'
        ? window.COLOR_ICONS.getColorIconSvg
        : null;
    if (!fn) return null;
    const svg = fn(iconId);
    return svg && typeof svg === 'string' && svg.includes('<svg') ? svg : null;
  }

  function resolveNodeIconHtml(node) {
    if (!node) return null;
    if (node.iconImg) {
      return `<img class="mm-node-img" src="${escapeHtml(node.iconImg)}" alt="" loading="lazy" draggable="false" />`;
    }
    return getSvgByIconId(node.iconId);
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(EXPLORED_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) state.exploredIds = new Set(arr);
      }
      const rawM = localStorage.getItem(MASTERY_KEY);
      if (rawM) {
        const obj = JSON.parse(rawM);
        if (obj && typeof obj === 'object') state.masteryMap = new Map(Object.entries(obj));
      }
    } catch (_) {
      // ignore
    }
  }

  function markExplored(id) {
    if (!id || state.exploredIds.has(id)) return;
    state.exploredIds.add(id);
    try {
      localStorage.setItem(EXPLORED_KEY, JSON.stringify(Array.from(state.exploredIds)));
    } catch (_) {
      // ignore
    }
  }

  function getMasteredCount(list) {
    let count = 0;
    for (const n of list) {
      if (state.masteryMap.get(n.id) === 'mastered') count += 1;
    }
    return count;
  }

  function updateProgressBadges() {
    const allNodes = state.graph.nodes || [];
    const totalAll = allNodes.length || 1000;
    const masteredAll = getMasteredCount(allNodes);

    if (els.hubProgressBadge) {
      els.hubProgressBadge.textContent = `Đã thuộc ${masteredAll} / ${totalAll.toLocaleString('vi-VN')} từ`;
    }
    if (els.hubProgressFill) {
      const pct = totalAll > 0 ? Math.round((masteredAll / totalAll) * 100) : 0;
      els.hubProgressFill.style.width = `${pct}%`;
    }

    if (state.activeClusterId && els.topicProgressBadge) {
      const topicNodes = state.clusterNodesMap.get(state.activeClusterId) || [];
      const masteredTopic = getMasteredCount(topicNodes);
      els.topicProgressBadge.textContent = `Đã thuộc ${masteredTopic} / ${topicNodes.length}`;
    }
  }

  // SCREEN 1: 17-Topic Library Hub
  function renderHubCategoryTabs() {
    if (!els.hubCatTabs) return;
    const categories = state.graph.categories || [];
    const clusters = state.graph.clusters || [];

    const tabs = [
      `<button type="button" class="hub-cat-tab ${
        state.hubCategoryFilter === 'all' ? 'is-active' : ''
      }" role="tab" aria-selected="${state.hubCategoryFilter === 'all'}" data-hub-cat="all">Tất cả (${
        clusters.length
      })</button>`,
    ];

    for (const cat of categories) {
      const count = clusters.filter((c) => c.category === cat.id).length;
      const isAct = state.hubCategoryFilter === cat.id;
      tabs.push(
        `<button type="button" class="hub-cat-tab ${
          isAct ? 'is-active' : ''
        }" role="tab" aria-selected="${isAct}" data-hub-cat="${escapeHtml(cat.id)}">${escapeHtml(
          cat.name
        )} (${count})</button>`
      );
    }

    els.hubCatTabs.innerHTML = tabs.join('');
  }

  function renderTopicCardHtml(cl) {
    const list = state.clusterNodesMap.get(cl.id) || [];
    const mastered = getMasteredCount(list);
    const pct = list.length > 0 ? Math.round((mastered / list.length) * 100) : 0;
    const iconSvg = getSvgByIconId(cl.iconId) || '';

    const cefrCounts = { A1: 0, A2: 0, B1: 0, B2: 0 };
    for (const n of list) {
      if (cefrCounts[n.cefr] !== undefined) cefrCounts[n.cefr] += 1;
    }
    const cefrText = Object.entries(cefrCounts)
      .filter(([, cnt]) => cnt > 0)
      .map(([lvl, cnt]) => `${lvl}: ${cnt}`)
      .join(' · ');

    const previewWords = list
      .slice(0, 5)
      .map((n) => n.display)
      .join(', ');

    return `
      <button type="button" class="topic-card" data-topic-id="${escapeHtml(cl.id)}">
        <div class="topic-card-top">
          <span class="topic-card-icon" aria-hidden="true">${iconSvg}</span>
          <div class="topic-card-titles">
            <div class="topic-card-name">${escapeHtml(cl.name)}</div>
            <div class="topic-card-de">${escapeHtml(cl.nameDe)}</div>
          </div>
          <span class="topic-card-count">${list.length} từ</span>
        </div>
        <div class="topic-card-cefr">${escapeHtml(cefrText)}</div>
        <div class="topic-card-preview">${escapeHtml(previewWords)}...</div>
        <div class="topic-card-progress">
          <span class="topic-card-progress-label">Đã thuộc ${mastered} / ${list.length}</span>
          <div class="hub-progress-track">
            <div class="hub-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
      </button>
    `;
  }

  function renderTopicHub() {
    updateProgressBadges();
    renderHubCategoryTabs();
    if (!els.hubTopicsContainer) return;

    const categories = state.graph.categories || [];
    const clusters = state.graph.clusters || [];

    const visibleCats =
      state.hubCategoryFilter === 'all'
        ? categories
        : categories.filter((c) => c.id === state.hubCategoryFilter);

    els.hubTopicsContainer.innerHTML = visibleCats
      .map((cat) => {
        const catClusters = clusters.filter((cl) => cl.category === cat.id);
        if (catClusters.length === 0) return '';
        const cardsHtml = catClusters.map(renderTopicCardHtml).join('');
        return `
          <section class="hub-category-section">
            <h2 class="hub-category-heading">${escapeHtml(cat.name)}</h2>
            <div class="topic-cards-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join('');
  }

  function showTopicHub() {
    state.screen = 'hub';
    state.selectedNodeId = null;
    stopAudio();
    if (els.wordPopup) els.wordPopup.hidden = true;
    document.body.classList.remove('is-mindmap-mode');
    if (els.mindmapScreen) els.mindmapScreen.hidden = true;
    if (els.topicHub) els.topicHub.hidden = false;
    renderTopicHub();
  }

  // SCREEN 2: Dedicated Single-Topic 2D Mindmap Layout & Rendering
  function getSubBranches(topicNodes) {
    const groups = new Map();
    if (state.branchMode === 'cefr') {
      for (const lvl of ['A1', 'A2', 'B1', 'B2']) {
        const list = topicNodes.filter((n) => n.cefr === lvl);
        if (list.length > 0) {
          const meta = CEFR_META[lvl] || { label: lvl, color: '#475569' };
          groups.set(lvl, { id: lvl, label: meta.label, color: meta.color, nodes: list });
        }
      }
    } else {
      for (const catKey of Object.keys(CATEGORY_META)) {
        const list = topicNodes.filter((n) => n.category === catKey);
        if (list.length > 0) {
          const meta = CATEGORY_META[catKey];
          groups.set(catKey, { id: catKey, label: meta.label, color: meta.color, nodes: list });
        }
      }
    }
    return Array.from(groups.values());
  }

  function computeTopicLayout(clusterId) {
    const topicNodes = state.clusterNodesMap.get(clusterId) || [];
    const subBranches = getSubBranches(topicNodes);
    state.subBranchPos.clear();
    state.nodePos.clear();

    const boxes = [];
    boxes.push({ id: '__topic_root__', x: 0, y: 0, w: 250, h: 72, fixed: true });

    const sbCount = Math.max(subBranches.length, 1);
    const sbRadius = sbCount <= 3 ? 380 : 460;

    subBranches.forEach((sb, idx) => {
      const angle = -Math.PI / 2 + (idx / sbCount) * Math.PI * 2;
      const sx = Math.cos(angle) * sbRadius;
      const sy = Math.sin(angle) * sbRadius;
      state.subBranchPos.set(sb.id, { x: sx, y: sy, angle, sb });
      boxes.push({ id: `sb:${sb.id}`, x: sx, y: sy, w: 205, h: 58, fixed: true });

      const list = sb.nodes;
      const arcRadii = [280, 500, 720, 940];
      const perRing = [6, 10, 14, 18];
      let cursor = 0;

      for (let rIdx = 0; rIdx < arcRadii.length && cursor < list.length; rIdx += 1) {
        const ringCap = Math.min(perRing[rIdx], list.length - cursor);
        const radius = arcRadii[rIdx];
        const sectorHalf = sbCount <= 2 ? Math.PI * 0.45 : Math.min(0.55, 0.14 + ringCap * 0.04);

        for (let k = 0; k < ringCap; k += 1) {
          const n = list[cursor++];
          const frac = ringCap === 1 ? 0 : k / (ringCap - 1) - 0.5;
          const a = angle + frac * 2 * sectorHalf;
          const x = sx + Math.cos(a) * radius;
          const y = sy + Math.sin(a) * radius;
          boxes.push({ id: n.id, x, y, w: 204, h: 78, fixed: false });
        }
      }
    });

    // Spatial-Hash Grid Accelerated AABB Collision Solver (0 overlaps!)
    const padX = 24;
    const padY = 22;
    const cellSize = 240;

    for (let iter = 0; iter < 250; iter += 1) {
      let moved = false;
      const grid = new Map();

      for (let i = 0; i < boxes.length; i += 1) {
        const b = boxes[i];
        const key = `${Math.floor(b.x / cellSize)},${Math.floor(b.y / cellSize)}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(i);
      }

      for (let i = 0; i < boxes.length; i += 1) {
        const a = boxes[i];
        const acx = Math.floor(a.x / cellSize);
        const acy = Math.floor(a.y / cellSize);

        for (let ox = -1; ox <= 1; ox += 1) {
          for (let oy = -1; oy <= 1; oy += 1) {
            const bucket = grid.get(`${acx + ox},${acy + oy}`);
            if (!bucket) continue;

            for (let bi = 0; bi < bucket.length; bi += 1) {
              const j = bucket[bi];
              if (j <= i) continue;
              const b = boxes[j];

              const minDx = (a.w + b.w) / 2 + padX;
              const minDy = (a.h + b.h) / 2 + padY;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const absDx = Math.abs(dx);
              const absDy = Math.abs(dy);

              if (absDx < minDx && absDy < minDy) {
                moved = true;
                const overlapX = minDx - absDx;
                const overlapY = minDy - absDy;

                if (overlapX < overlapY) {
                  const sign = dx >= 0 ? 1 : -1;
                  const shift = overlapX * 0.55;
                  if (!a.fixed && !b.fixed) {
                    a.x -= sign * shift;
                    b.x += sign * shift;
                  } else if (a.fixed && !b.fixed) {
                    b.x += sign * overlapX;
                  } else if (!a.fixed && b.fixed) {
                    a.x -= sign * overlapX;
                  }
                } else {
                  const sign = dy >= 0 ? 1 : -1;
                  const shift = overlapY * 0.55;
                  if (!a.fixed && !b.fixed) {
                    a.y -= sign * shift;
                    b.y += sign * shift;
                  } else if (a.fixed && !b.fixed) {
                    b.y += sign * overlapY;
                  } else if (!a.fixed && b.fixed) {
                    a.y -= sign * overlapY;
                  }
                }
              }
            }
          }
        }
      }
      if (!moved) break;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const box of boxes) {
      minX = Math.min(minX, box.x - box.w / 2);
      maxX = Math.max(maxX, box.x + box.w / 2);
      minY = Math.min(minY, box.y - box.h / 2);
      maxY = Math.max(maxY, box.y + box.h / 2);
      if (!box.fixed) {
        state.nodePos.set(box.id, { x: Math.round(box.x), y: Math.round(box.y) });
      }
    }

    state.bounds = {
      minX: minX - 140,
      maxX: maxX + 140,
      minY: minY - 140,
      maxY: maxY + 140,
    };

    return subBranches;
  }

  function renderTopicMindmap(clusterId, subBranches) {
    if (!els.nodesLayer || !els.edgesSvg || !els.edgesActiveSvg) return;
    const cl = state.clusterMap.get(clusterId);
    const topicNodes = state.clusterNodesMap.get(clusterId) || [];
    if (!cl) return;

    els.edgesActiveSvg.innerHTML = '';
    const svgParts = [];

    // 1. Trunk edges: Topic Root (0,0) -> Sub-branch Hubs
    for (const sb of subBranches) {
      const sp = state.subBranchPos.get(sb.id);
      if (!sp) continue;
      const c1x = sp.x * 0.45;
      const c1y = sp.y * 0.15;
      const c2x = sp.x * 0.55;
      const c2y = sp.y * 0.85;
      svgParts.push(
        `<path class="mm-trunk-edge" style="stroke:${sb.color}" d="M 0 0 C ${c1x} ${c1y}, ${c2x} ${c2y}, ${sp.x} ${sp.y}" />`
      );
    }

    // 2. Branch edges: Sub-branch Hub -> Word Nodes
    for (const n of topicNodes) {
      const sbKey = state.branchMode === 'cefr' ? n.cefr : n.category;
      const sp = state.subBranchPos.get(sbKey);
      const np = state.nodePos.get(n.id);
      if (!sp || !np) continue;
      const mx = (sp.x + np.x) / 2;
      const my = sp.y + (np.y - sp.y) * 0.35;
      svgParts.push(
        `<path class="mm-branch-edge" data-branch-node="${escapeHtml(n.id)}" d="M ${sp.x} ${sp.y} Q ${mx} ${my} ${np.x} ${np.y}" />`
      );
    }

    // 3. Subtle intra-topic semantic links
    const topicNodeIds = new Set(topicNodes.map((n) => n.id));
    for (const l of state.graph.links || []) {
      if (!topicNodeIds.has(l.source) || !topicNodeIds.has(l.target)) continue;
      const a = state.nodePos.get(l.source);
      const b = state.nodePos.get(l.target);
      if (!a || !b) continue;
      const color = (LINK_META[l.type] && LINK_META[l.type].color) || '#94A3B8';
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const cx = (a.x + b.x) / 2 - dy * 0.12;
      const cy = (a.y + b.y) / 2 + dx * 0.12;
      svgParts.push(
        `<path class="mm-link-edge" stroke="${color}" d="M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}" />`
      );
    }

    els.edgesSvg.innerHTML = svgParts.join('');

    // 4. Render Topic Root Hub, Sub-branch Hubs, and Topic Word Nodes
    const topicIconSvg = getSvgByIconId(cl.iconId) || '';
    const rootHtml = `
      <div class="mm-root-hub" style="left:0px;top:0px;">
        <span class="mm-root-icon" aria-hidden="true">${topicIconSvg}</span>
        <span>${escapeHtml(cl.name)} (${topicNodes.length} từ)</span>
      </div>
    `;

    const sbHtml = subBranches
      .map((sb) => {
        const sp = state.subBranchPos.get(sb.id);
        return `
          <button
            type="button"
            class="mm-cluster-hub"
            data-subbranch-id="${escapeHtml(sb.id)}"
            style="left:${sp.x}px;top:${sp.y}px;border-color:${sb.color};"
          >
            <div class="mm-cluster-name" style="color:${sb.color}">${escapeHtml(sb.label)}</div>
            <div class="mm-cluster-sub">${sb.nodes.length} từ</div>
          </button>
        `;
      })
      .join('');

    const nodesHtml = topicNodes
      .map((n) => {
        const np = state.nodePos.get(n.id);
        const iconHtml = resolveNodeIconHtml(n);
        const noIconClass = iconHtml ? '' : 'mm-node--no-icon';
        const iconWrap = iconHtml
          ? `<span class="mm-node-icon" aria-hidden="true">${iconHtml}</span>`
          : '';
        const hideEn = state.activeRecallMode;
        const enHtml = hideEn
          ? '<div class="mm-node-en mm-node-en--hidden">Chạm để nhớ...</div>'
          : `<div class="mm-node-en">${escapeHtml(n.english)}</div>`;

        return `
          <article
            class="mm-node cat--${escapeHtml(n.category)} ${noIconClass}"
            data-node-id="${escapeHtml(n.id)}"
            style="left:${np.x}px;top:${np.y}px;"
            tabindex="0"
            role="button"
            aria-label="${escapeHtml(n.display)} (${escapeHtml(n.english)})"
          >
            ${iconWrap}
            <div class="mm-node-body">
              <div class="mm-node-top">
                <span class="mm-node-de">${escapeHtml(n.display)}</span>
              </div>
              ${enHtml}
            </div>
          </article>
        `;
      })
      .join('');

    els.nodesLayer.innerHTML = rootHtml + sbHtml + nodesHtml;
  }

  function openTopicMindmap(clusterId, targetNodeId = null) {
    if (!state.clusterMap.has(clusterId)) return;
    state.screen = 'mindmap';
    state.activeClusterId = clusterId;
    state.selectedNodeId = null;
    stopAudio();
    if (els.wordPopup) els.wordPopup.hidden = true;

    document.body.classList.add('is-mindmap-mode');
    if (els.topicHub) els.topicHub.hidden = true;
    if (els.mindmapScreen) els.mindmapScreen.hidden = false;

    if (els.clusterSelect) els.clusterSelect.value = clusterId;
    updateProgressBadges();

    const subBranches = computeTopicLayout(clusterId);
    renderTopicMindmap(clusterId, subBranches);
    updateCanvasHighlight();

    if (targetNodeId && state.nodePos.has(targetNodeId)) {
      centerOn(0, 0, 0.88);
      selectWordNode(targetNodeId, true);
    } else {
      centerOn(0, 0, 0.88);
    }
  }

  // Camera Pan & Zoom
  function applyTransform() {
    if (!els.world || !els.viewport) return;
    els.world.style.transform = `translate(${state.tx.toFixed(1)}px, ${state.ty.toFixed(
      1
    )}px) scale(${state.zoom.toFixed(4)})`;

    const gridSize = Math.max(10, 24 * state.zoom);
    els.viewport.style.setProperty('--grid-size', `${gridSize.toFixed(2)}px`);
    els.viewport.style.setProperty('--grid-x', `${(state.tx % gridSize).toFixed(2)}px`);
    els.viewport.style.setProperty('--grid-y', `${(state.ty % gridSize).toFixed(2)}px`);

    if (els.zoomLabel) {
      els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
    }
  }

  function centerOn(worldX, worldY, targetZoom = state.zoom, offsetY = 0) {
    state.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom));
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    state.tx = vw / 2 - worldX * state.zoom;
    state.ty = (vh - offsetY) / 2 - worldY * state.zoom;
    applyTransform();
  }

  function zoomAtPoint(newZoom, clientX, clientY) {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
    const worldX = (clientX - state.tx) / state.zoom;
    const worldY = (clientY - state.ty) / state.zoom;
    state.zoom = clamped;
    state.tx = clientX - worldX * clamped;
    state.ty = clientY - worldY * clamped;
    applyTransform();
  }

  function fitAll() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bw = state.bounds.maxX - state.bounds.minX;
    const bh = state.bounds.maxY - state.bounds.minY;
    const z = Math.max(MIN_ZOOM, Math.min(1.05, Math.min((vw - 40) / bw, (vh - 140) / bh)));
    const cx = (state.bounds.minX + state.bounds.maxX) / 2;
    const cy = (state.bounds.minY + state.bounds.maxY) / 2;
    centerOn(cx, cy, z);
  }

  // Highlighting, Active Edge Layer & Elevated Pop-up
  function renderActiveEdges(selId) {
    if (!els.edgesActiveSvg) return;
    if (!selId) {
      els.edgesActiveSvg.innerHTML = '';
      return;
    }

    const a = state.nodePos.get(selId);
    const edges = state.adjMap.get(selId) || [];
    if (!a || edges.length === 0) {
      els.edgesActiveSvg.innerHTML = '';
      return;
    }

    const parts = [];
    for (const e of edges) {
      if (e.neighbor.cluster !== state.activeClusterId) continue;
      const b = state.nodePos.get(e.neighbor.id);
      if (!b) continue;
      const color = (LINK_META[e.type] && LINK_META[e.type].color) || '#94A3B8';
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const cx = (a.x + b.x) / 2 - dy * 0.14;
      const cy = (a.y + b.y) / 2 + dx * 0.14;
      parts.push(
        `<path class="mm-active-edge" stroke="${color}" d="M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}" />`
      );
    }
    els.edgesActiveSvg.innerHTML = parts.join('');
  }

  function updateCanvasHighlight() {
    const selId = state.selectedNodeId;
    const catFilter = state.activeCategory;
    const cefrFilter = state.activeCefr;
    const hasFilter = catFilter !== 'all' || cefrFilter !== 'all';

    const neighbors = new Set();
    if (selId && state.adjMap.has(selId)) {
      for (const e of state.adjMap.get(selId)) {
        if (e.neighbor.cluster === state.activeClusterId) neighbors.add(e.neighbor.id);
      }
    }

    renderActiveEdges(selId);

    els.nodesLayer.querySelectorAll('.mm-node').forEach((el) => {
      const id = el.dataset.nodeId;
      const node = state.nodeMap.get(id);
      if (!node) return;

      const matchesCat = catFilter === 'all' || node.category === catFilter;
      const matchesCefr = cefrFilter === 'all' || node.cefr === cefrFilter;
      const isSelected = id === selId;
      const isNeighbor = neighbors.has(id);

      el.classList.toggle('is-selected', isSelected);
      el.classList.toggle('is-neighbor', isNeighbor);

      let dimmed = false;
      if (selId) {
        dimmed = !isSelected && !isNeighbor;
      } else if (hasFilter) {
        dimmed = !(matchesCat && matchesCefr);
      }
      el.classList.toggle('is-dimmed', dimmed);
    });

    els.edgesSvg.querySelectorAll('.mm-branch-edge').forEach((path) => {
      if (!selId) {
        path.classList.remove('is-dimmed');
        return;
      }
      const nid = path.dataset.branchNode;
      path.classList.toggle('is-dimmed', nid !== selId && !neighbors.has(nid));
    });
  }

  function renderPopup(node) {
    if (!els.wordPopup || !els.popupCard) return;
    const cat = CATEGORY_META[node.category] || CATEGORY_META.grammar;

    els.popupCard.className = `popup-card cat--${node.category}`;
    const popupIcon = resolveNodeIconHtml(node);
    if (popupIcon) {
      els.popupVisualCue.innerHTML = popupIcon;
      els.popupVisualCue.hidden = false;
    } else {
      els.popupVisualCue.innerHTML = '';
      els.popupVisualCue.hidden = true;
    }
    els.popupCatBadge.textContent = cat.short;
    els.popupRankBadge.textContent = `#${node.rank}`;
    els.popupCefrBadge.textContent = node.cefr || 'A1';
    els.popupGerman.textContent = node.display;
    els.popupIpa.textContent = node.ipa;
    els.popupEnglish.textContent = node.english;
    els.popupVietnamese.textContent = node.vietnamese;

    if (node.memoryHook) {
      els.popupMemoryHook.textContent = `💡 ${node.memoryHook}`;
      els.popupMemoryHook.hidden = false;
    } else {
      els.popupMemoryHook.hidden = true;
    }

    const mastery = state.masteryMap.get(node.id) || '';
    els.btnPopupMastered.classList.toggle('is-active--mastered', mastery === 'mastered');
    els.btnPopupReview.classList.toggle('is-active--review', mastery === 'review');

    const edges = state.adjMap.get(node.id) || [];
    els.popupConnChips.innerHTML = edges
      .map((e) => {
        const lMeta = LINK_META[e.type] || LINK_META.topic;
        const isPortal = e.neighbor.cluster !== state.activeClusterId;
        const targetCluster = state.clusterMap.get(e.neighbor.cluster);
        const portalTag =
          isPortal && targetCluster ? ` ↗ ${targetCluster.name}` : e.label ? ` (${e.label})` : '';
        return `
          <button
            type="button"
            class="conn-chip ${isPortal ? 'conn-chip--portal' : ''}"
            data-jump-id="${escapeHtml(e.neighbor.id)}"
            data-jump-cluster="${escapeHtml(e.neighbor.cluster)}"
          >
            <span class="conn-chip-dot" style="background:${lMeta.color}"></span>
            <span>${escapeHtml(e.neighbor.display)}${escapeHtml(portalTag)}</span>
          </button>
        `;
      })
      .join('');

    els.wordPopup.hidden = false;
  }

  function selectWordNode(nodeId, shouldPan = true) {
    const node = state.nodeMap.get(nodeId);
    if (!node) return;

    if (node.cluster !== state.activeClusterId) {
      openTopicMindmap(node.cluster, node.id);
      return;
    }

    state.selectedNodeId = node.id;
    markExplored(node.id);
    updateCanvasHighlight();
    renderPopup(node);

    if (shouldPan) {
      const pos = state.nodePos.get(node.id);
      if (pos) {
        const popupOffset = window.innerWidth >= 768 ? 140 : 200;
        centerOn(pos.x, pos.y, state.zoom, popupOffset);
      }
    }

    const nodeEl = els.nodesLayer.querySelector(`.mm-node[data-node-id="${node.id}"]`);
    playNodeAudio(node.audio, nodeEl, node.sfx);
  }

  function closePopup() {
    state.selectedNodeId = null;
    if (els.wordPopup) els.wordPopup.hidden = true;
    updateCanvasHighlight();
    stopAudio();
  }

  function setMastery(status) {
    const id = state.selectedNodeId;
    if (!id) return;
    const cur = state.masteryMap.get(id);
    if (cur === status) state.masteryMap.delete(id);
    else state.masteryMap.set(id, status);
    try {
      localStorage.setItem(MASTERY_KEY, JSON.stringify(Object.fromEntries(state.masteryMap)));
    } catch (_) {
      // ignore
    }
    updateProgressBadges();
    const node = state.nodeMap.get(id);
    if (node) renderPopup(node);
  }

  // Controls & Global 1,000-Word Search
  function buildControls() {
    if (els.clusterSelect) {
      const categories = state.graph.categories || [];
      const clusters = state.graph.clusters || [];
      els.clusterSelect.innerHTML = categories
        .map((cat) => {
          const opts = clusters
            .filter((cl) => cl.category === cat.id)
            .map((cl) => `<option value="${escapeHtml(cl.id)}">${escapeHtml(cl.name)}</option>`)
            .join('');
          return `<optgroup label="${escapeHtml(cat.name)}">${opts}</optgroup>`;
        })
        .join('');
    }

    if (els.legendCats) {
      els.legendCats.innerHTML = Object.entries(CATEGORY_META)
        .map(
          ([key, meta]) => `
          <button type="button" class="legend-cat-btn" data-cat="${escapeHtml(key)}">
            <span class="legend-dot" style="background:${meta.color}"></span>
            <span>${escapeHtml(meta.label)}</span>
          </button>
        `
        )
        .join('');
    }
  }

  function renderGlobalSearchDropdown(inputEl, dropdownEl) {
    if (!inputEl || !dropdownEl) return;
    const q = normalizeText(inputEl.value);
    if (!q) {
      dropdownEl.hidden = true;
      dropdownEl.innerHTML = '';
      return;
    }

    const matches = state.graph.nodes
      .filter(
        (n) =>
          `#${n.rank}` === q ||
          String(n.rank) === q ||
          normalizeText(n.display).includes(q) ||
          normalizeText(n.word).includes(q) ||
          normalizeText(n.english).includes(q) ||
          normalizeText(n.vietnamese).includes(q)
      )
      .slice(0, 12);

    if (matches.length === 0) {
      dropdownEl.innerHTML =
        '<div class="search-item"><span class="search-item-meta">Không tìm thấy từ phù hợp</span></div>';
      dropdownEl.hidden = false;
      return;
    }

    dropdownEl.innerHTML = matches
      .map((n) => {
        const meta = CATEGORY_META[n.category] || CATEGORY_META.grammar;
        const cl = state.clusterMap.get(n.cluster);
        const clName = cl ? cl.name : n.cluster;
        return `
          <button
            type="button"
            class="search-item"
            data-search-id="${escapeHtml(n.id)}"
            data-search-cluster="${escapeHtml(n.cluster)}"
          >
            <span class="search-item-de" style="color:${meta.color}">#${escapeHtml(n.rank)} ${escapeHtml(
          n.display
        )}</span>
            <span class="search-item-meta">${escapeHtml(n.english)} • ${escapeHtml(clName)}</span>
          </button>
        `;
      })
      .join('');
    dropdownEl.hidden = false;
  }

  // Event Binding
  function bindEvents() {
    // Screen 1: Hub Events
    if (els.hubCatTabs) {
      els.hubCatTabs.addEventListener('click', (e) => {
        const tab = e.target.closest('.hub-cat-tab');
        if (!tab) return;
        state.hubCategoryFilter = tab.dataset.hubCat || 'all';
        renderTopicHub();
      });
    }

    if (els.hubTopicsContainer) {
      els.hubTopicsContainer.addEventListener('click', (e) => {
        const card = e.target.closest('.topic-card');
        if (!card || !card.dataset.topicId) return;
        openTopicMindmap(card.dataset.topicId);
      });
    }

    if (els.hubSearchInput && els.hubSearchDropdown) {
      els.hubSearchInput.addEventListener('input', () =>
        renderGlobalSearchDropdown(els.hubSearchInput, els.hubSearchDropdown)
      );
      els.hubSearchInput.addEventListener('focus', () =>
        renderGlobalSearchDropdown(els.hubSearchInput, els.hubSearchDropdown)
      );
      els.hubSearchDropdown.addEventListener('click', (e) => {
        const item = e.target.closest('.search-item');
        if (!item || !item.dataset.searchId) return;
        els.hubSearchDropdown.hidden = true;
        els.hubSearchInput.value = '';
        openTopicMindmap(item.dataset.searchCluster, item.dataset.searchId);
      });
    }

    // Screen 2: Back to Hub & Branch Mode
    if (els.btnBackHub) {
      els.btnBackHub.addEventListener('click', showTopicHub);
    }

    if (els.btnBranchMode) {
      els.btnBranchMode.addEventListener('click', () => {
        state.branchMode = state.branchMode === 'pos' ? 'cefr' : 'pos';
        els.btnBranchMode.textContent =
          state.branchMode === 'pos' ? 'Nhánh: Giống/Loại' : 'Nhánh: Cấp độ CEFR';
        if (state.activeClusterId) {
          const prevSel = state.selectedNodeId;
          const subBranches = computeTopicLayout(state.activeClusterId);
          renderTopicMindmap(state.activeClusterId, subBranches);
          updateCanvasHighlight();
          if (prevSel && state.nodePos.has(prevSel)) {
            const pos = state.nodePos.get(prevSel);
            const popupOffset = window.innerWidth >= 768 ? 140 : 200;
            centerOn(pos.x, pos.y, state.zoom, popupOffset);
          } else {
            centerOn(0, 0, state.zoom);
          }
        }
      });
    }

    // Viewport Pan & Pinch-Zoom
    if (els.viewport) {
      els.viewport.addEventListener('pointerdown', (e) => {
        state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (state.pointers.size === 1) {
          state.isPanning = true;
          state.panStartX = e.clientX;
          state.panStartY = e.clientY;
          state.startTx = state.tx;
          state.startTy = state.ty;
          state.dragDistance = 0;
          els.viewport.classList.add('is-panning');
        } else if (state.pointers.size === 2) {
          state.isPanning = false;
          const pts = Array.from(state.pointers.values());
          state.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          state.pinchStartZoom = state.zoom;
        }
      });

      els.viewport.addEventListener('pointermove', (e) => {
        if (!state.pointers.has(e.pointerId)) return;
        state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (state.pointers.size === 2) {
          const pts = Array.from(state.pointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          zoomAtPoint(state.pinchStartZoom * (dist / state.pinchStartDist), midX, midY);
          return;
        }

        if (state.isPanning && state.pointers.size === 1) {
          const dx = e.clientX - state.panStartX;
          const dy = e.clientY - state.panStartY;
          state.dragDistance = Math.hypot(dx, dy);
          if (state.dragDistance > 3) {
            state.tx = state.startTx + dx;
            state.ty = state.startTy + dy;
            applyTransform();
          }
        }
      });

      const handlePointerUp = (e) => {
        state.pointers.delete(e.pointerId);
        if (state.pointers.size === 0) {
          const wasClick = state.isPanning && state.dragDistance <= 5;
          state.isPanning = false;
          els.viewport.classList.remove('is-panning');

          if (wasClick) {
            const nodeEl = e.target.closest('.mm-node');
            if (nodeEl) {
              selectWordNode(nodeEl.dataset.nodeId, true);
              return;
            }
            const subEl = e.target.closest('.mm-cluster-hub');
            if (subEl && subEl.dataset.subbranchId) {
              const sp = state.subBranchPos.get(subEl.dataset.subbranchId);
              if (sp) centerOn(sp.x, sp.y, state.zoom);
              return;
            }
            if (state.selectedNodeId) {
              closePopup();
            }
          }
        }
      };

      els.viewport.addEventListener('pointerup', handlePointerUp);
      els.viewport.addEventListener('pointercancel', handlePointerUp);

      els.viewport.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          zoomAtPoint(state.zoom * factor, e.clientX, e.clientY);
        },
        { passive: false }
      );
    }

    if (els.nodesLayer) {
      els.nodesLayer.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const nodeEl = e.target.closest('.mm-node');
        if (!nodeEl) return;
        e.preventDefault();
        selectWordNode(nodeEl.dataset.nodeId, true);
      });
    }

    // Zoom Controls
    if (els.btnZoomIn) {
      els.btnZoomIn.addEventListener('click', () =>
        zoomAtPoint(state.zoom + 0.18, window.innerWidth / 2, window.innerHeight / 2)
      );
    }
    if (els.btnZoomOut) {
      els.btnZoomOut.addEventListener('click', () =>
        zoomAtPoint(state.zoom - 0.18, window.innerWidth / 2, window.innerHeight / 2)
      );
    }
    if (els.btnZoomFit) els.btnZoomFit.addEventListener('click', fitAll);
    if (els.btnZoomCenter) els.btnZoomCenter.addEventListener('click', () => centerOn(0, 0, 0.88));

    // Pop-up events
    if (els.btnClosePopup) els.btnClosePopup.addEventListener('click', closePopup);
    if (els.btnPopupReplay) {
      els.btnPopupReplay.addEventListener('click', () => {
        const node = state.nodeMap.get(state.selectedNodeId);
        if (node) playNodeAudio(node.audio, els.btnPopupReplay, node.sfx);
      });
    }
    if (els.btnPopupMastered) {
      els.btnPopupMastered.addEventListener('click', () => setMastery('mastered'));
    }
    if (els.btnPopupReview) {
      els.btnPopupReview.addEventListener('click', () => setMastery('review'));
    }
    if (els.popupConnChips) {
      els.popupConnChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.conn-chip');
        if (!chip) return;
        const jumpId = chip.dataset.jumpId;
        const jumpCluster = chip.dataset.jumpCluster;
        if (jumpCluster && jumpCluster !== state.activeClusterId) {
          openTopicMindmap(jumpCluster, jumpId);
        } else if (jumpId) {
          selectWordNode(jumpId, true);
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.selectedNodeId) closePopup();
    });

    // Mindmap HUD Controls
    if (els.searchInput && els.searchDropdown) {
      els.searchInput.addEventListener('input', () =>
        renderGlobalSearchDropdown(els.searchInput, els.searchDropdown)
      );
      els.searchInput.addEventListener('focus', () =>
        renderGlobalSearchDropdown(els.searchInput, els.searchDropdown)
      );
      els.searchDropdown.addEventListener('click', (e) => {
        const item = e.target.closest('.search-item');
        if (!item || !item.dataset.searchId) return;
        els.searchDropdown.hidden = true;
        els.searchInput.value = '';
        selectWordNode(item.dataset.searchId, true);
      });
    }

    document.addEventListener('click', (e) => {
      if (els.hubSearchDropdown && !e.target.closest('.hub-search-wrap')) {
        els.hubSearchDropdown.hidden = true;
      }
      if (els.searchDropdown && !e.target.closest('.hud-search-wrap')) {
        els.searchDropdown.hidden = true;
      }
      if (
        els.legendPopover &&
        !els.legendPopover.hidden &&
        !e.target.closest('#legend-popover') &&
        !e.target.closest('#btn-toggle-legend')
      ) {
        els.legendPopover.hidden = true;
        els.btnToggleLegend.setAttribute('aria-expanded', 'false');
      }
    });

    if (els.clusterSelect) {
      els.clusterSelect.addEventListener('change', (e) => {
        openTopicMindmap(e.target.value);
      });
    }

    if (els.btnToggleSfx) {
      els.btnToggleSfx.addEventListener('click', () => {
        state.soundEffectsEnabled = !state.soundEffectsEnabled;
        els.btnToggleSfx.classList.toggle('is-active', state.soundEffectsEnabled);
        els.btnToggleSfx.setAttribute('aria-pressed', String(state.soundEffectsEnabled));
      });
    }

    if (els.btnToggleRecall) {
      els.btnToggleRecall.addEventListener('click', () => {
        state.activeRecallMode = !state.activeRecallMode;
        els.btnToggleRecall.classList.toggle('is-active', state.activeRecallMode);
        els.btnToggleRecall.setAttribute('aria-pressed', String(state.activeRecallMode));
        els.nodesLayer.querySelectorAll('.mm-node').forEach((el) => {
          const node = state.nodeMap.get(el.dataset.nodeId);
          const enEl = el.querySelector('.mm-node-en');
          if (!node || !enEl) return;
          if (state.activeRecallMode) {
            enEl.classList.add('mm-node-en--hidden');
            enEl.textContent = 'Chạm để nhớ...';
          } else {
            enEl.classList.remove('mm-node-en--hidden');
            enEl.textContent = node.english;
          }
        });
      });
    }

    if (els.btnToggleLegend && els.legendPopover) {
      els.btnToggleLegend.addEventListener('click', () => {
        const isHidden = els.legendPopover.hidden;
        els.legendPopover.hidden = !isHidden;
        els.btnToggleLegend.setAttribute('aria-expanded', String(isHidden));
      });
    }

    if (els.cefrFilterGroup) {
      els.cefrFilterGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('.legend-cat-btn');
        if (!btn) return;
        state.activeCefr = btn.dataset.cefr || 'all';
        els.cefrFilterGroup.querySelectorAll('.legend-cat-btn').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.cefr === state.activeCefr);
        });
        if (state.selectedNodeId) {
          state.selectedNodeId = null;
          els.wordPopup.hidden = true;
        }
        updateCanvasHighlight();
      });
    }

    if (els.legendCats) {
      els.legendCats.addEventListener('click', (e) => {
        const btn = e.target.closest('.legend-cat-btn');
        if (!btn) return;
        const cat = btn.dataset.cat;
        state.activeCategory = state.activeCategory === cat ? 'all' : cat;
        els.legendCats.querySelectorAll('.legend-cat-btn').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.cat === state.activeCategory);
        });
        if (state.selectedNodeId) {
          state.selectedNodeId = null;
          els.wordPopup.hidden = true;
        }
        updateCanvasHighlight();
      });
    }
  }

  async function init() {
    loadStorage();
    bindEvents();

    try {
      const res = await fetch('data/graph.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.graph = data;

      state.nodeMap = new Map((data.nodes || []).map((n) => [n.id, n]));
      state.clusterMap = new Map((data.clusters || []).map((c) => [c.id, c]));
      state.clusterNodesMap = new Map((data.clusters || []).map((c) => [c.id, []]));
      for (const n of data.nodes || []) {
        if (state.clusterNodesMap.has(n.cluster)) {
          state.clusterNodesMap.get(n.cluster).push(n);
        }
      }

      state.adjMap = new Map();
      for (const link of data.links || []) {
        const a = state.nodeMap.get(link.source);
        const b = state.nodeMap.get(link.target);
        if (!a || !b) continue;
        if (!state.adjMap.has(a.id)) state.adjMap.set(a.id, []);
        if (!state.adjMap.has(b.id)) state.adjMap.set(b.id, []);
        state.adjMap.get(a.id).push({ neighbor: b, type: link.type || 'topic', label: link.label || '' });
        state.adjMap.get(b.id).push({ neighbor: a, type: link.type || 'topic', label: link.label || '' });
      }

      buildControls();
      showTopicHub();
    } catch (err) {
      console.error('Failed to load data/graph.json:', err);
      showToast('Không thể tải data/graph.json.');
    }
  }

  init();
})();
