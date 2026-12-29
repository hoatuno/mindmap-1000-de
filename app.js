(() => {
  'use strict';

  const EXPLORED_KEY = 'mindmap_2d_top1000_explored_v1';
  const MASTERY_KEY = 'mindmap_2d_top1000_mastery_v1';
  const MIN_ZOOM = 0.08;
  const MAX_ZOOM = 2.2;

  const CATEGORY_META = {
    der: { label: 'der (Đực)', short: 'der', color: '#2563EB' },
    die: { label: 'die (Cái)', short: 'die', color: '#DC2626' },
    das: { label: 'das (Trung)', short: 'das', color: '#16A34A' },
    pl: { label: 'pl. (Số nhiều)', short: 'pl.', color: '#0D9488' },
    verb: { label: 'Động từ', short: 'V', color: '#D97706' },
    adjective: { label: 'Tính từ', short: 'Adj', color: '#9333EA' },
    adverb: { label: 'Trạng từ', short: 'Adv', color: '#DB2777' },
    grammar: { label: 'Chức năng', short: 'Gr', color: '#475569' },
  };

  const LINK_META = {
    family: { label: 'Họ từ / Ghép từ', color: '#D97706' },
    antonym: { label: 'Trái nghĩa / Cặp đôi', color: '#E11D48' },
    collocation: { label: 'Cụm hay đi cùng', color: '#0284C7' },
    topic: { label: 'Cùng chủ đề', color: '#94A3B8' },
  };

  const state = {
    graph: { meta: {}, clusters: [], nodes: [], links: [] },
    nodeMap: new Map(),
    clusterMap: new Map(),
    adjMap: new Map(),
    clusterPos: new Map(),
    nodePos: new Map(),
    bounds: { minX: -1600, maxX: 1600, minY: -1600, maxY: 1600 },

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
    zoom: 0.72,

    // Pointer state
    pointers: new Map(),
    isPanning: false,
    panStartX: 0,
    panStartY: 0,
    startTx: 0,
    startTy: 0,
    dragDistance: 0,
    pinchStartDist: 0,
    pinchStartZoom: 0.78,
  };

  const els = {
    viewport: document.getElementById('mindmap-viewport'),
    world: document.getElementById('mindmap-world'),
    edgesSvg: document.getElementById('mindmap-edges'),
    edgesActiveSvg: document.getElementById('mindmap-edges-active'),
    nodesLayer: document.getElementById('mindmap-nodes-layer'),

    hudTitle: document.getElementById('hud-title'),
    progressBadge: document.getElementById('progress-badge'),
    searchInput: document.getElementById('search-input'),
    searchDropdown: document.getElementById('search-dropdown'),
    clusterSelect: document.getElementById('cluster-select'),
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

  function resolveNodeIconHtml(node) {
    if (!node) return null;
    if (node.iconImg) {
      return `<img class="mm-node-img" src="${escapeHtml(node.iconImg)}" alt="" loading="lazy" draggable="false" />`;
    }
    if (!node.iconId) return null;
    const fn =
      window.COLOR_ICONS && typeof window.COLOR_ICONS.getColorIconSvg === 'function'
        ? window.COLOR_ICONS.getColorIconSvg
        : null;
    if (!fn) return null;
    const svg = fn(node.iconId);
    return svg && typeof svg === 'string' && svg.includes('<svg') ? svg : null;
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
    updateProgressUI();
  }

  function updateProgressUI() {
    const total = state.graph.nodes.length || 1000;
    const totalFormatted = total.toLocaleString('vi-VN');
    if (els.hudTitle) {
      els.hudTitle.textContent = `Mindmap 2D • Top ${totalFormatted}`;
    }
    if (els.progressBadge) {
      els.progressBadge.textContent = `Đã nghe ${state.exploredIds.size} / ${totalFormatted}`;
    }
  }

  // Scalable 2-Ring Radial Layout + Spatial-Hash Accelerated AABB Solver
  function computeMindmapLayout() {
    const clusters = state.graph.clusters || [];
    const nodes = state.graph.nodes || [];
    state.clusterPos.clear();
    state.nodePos.clear();

    const totalClusters = Math.max(clusters.length, 1);

    // 1. Place Cluster Hubs in 2 concentric rings when > 10 clusters, or 1 ring when <= 10
    if (totalClusters > 10) {
      const innerCount = 6;
      const outerCount = totalClusters - innerCount;
      clusters.forEach((cl, idx) => {
        if (idx < innerCount) {
          const angle = -Math.PI / 2 + (idx / innerCount) * Math.PI * 2;
          state.clusterPos.set(cl.id, {
            x: Math.cos(angle) * 1150,
            y: Math.sin(angle) * 1150,
            angle,
            isInner: true,
          });
        } else {
          const oIdx = idx - innerCount;
          const angle = -Math.PI / 2 + ((oIdx + 0.5) / outerCount) * Math.PI * 2;
          state.clusterPos.set(cl.id, {
            x: Math.cos(angle) * 2650,
            y: Math.sin(angle) * 2650,
            angle,
            isInner: false,
          });
        }
      });
    } else {
      clusters.forEach((cl, idx) => {
        const angle = -Math.PI / 2 + (idx / totalClusters) * Math.PI * 2;
        state.clusterPos.set(cl.id, {
          x: Math.cos(angle) * 680,
          y: Math.sin(angle) * 680,
          angle,
          isInner: false,
        });
      });
    }

    // 2. Group nodes by cluster and fan around each Cluster Hub
    const byCluster = new Map();
    for (const n of nodes) {
      if (!byCluster.has(n.cluster)) byCluster.set(n.cluster, []);
      byCluster.get(n.cluster).push(n);
    }

    const boxes = []; // { id, x, y, w, h, fixed }
    boxes.push({ id: '__root__', x: 0, y: 0, w: 250, h: 68, fixed: true });

    for (const cl of clusters) {
      const cp = state.clusterPos.get(cl.id);
      boxes.push({ id: `cl:${cl.id}`, x: cp.x, y: cp.y, w: 220, h: 70, fixed: true });

      const list = byCluster.get(cl.id) || [];
      const arcRadii = [250, 480, 710, 940, 1170, 1400];
      const perRing = [7, 13, 19, 25, 32, 40];
      let cursor = 0;

      for (let rIdx = 0; rIdx < arcRadii.length && cursor < list.length; rIdx += 1) {
        const ringCap = Math.min(perRing[rIdx], list.length - cursor);
        const radius = arcRadii[rIdx];
        // Inner clusters fan in full 360 around hub; outer clusters fan outward
        const fullCircle = cp.isInner || totalClusters > 10;
        const sectorHalf = fullCircle ? Math.PI : Math.min(0.34, 0.1 + ringCap * 0.032);

        for (let k = 0; k < ringCap; k += 1) {
          const n = list[cursor++];
          const a = fullCircle
            ? cp.angle + (k / ringCap) * Math.PI * 2
            : cp.angle + (ringCap === 1 ? 0 : k / (ringCap - 1) - 0.5) * 2 * sectorHalf;
          const x = cp.x + Math.cos(a) * radius;
          const y = cp.y + Math.sin(a) * radius;
          boxes.push({ id: n.id, x, y, w: 204, h: 78, fixed: false });
        }
      }
    }

    // 3. Spatial-Hash Grid Accelerated AABB Collision Solver (O(N) per iteration)
    const padX = 24;
    const padY = 22;
    const cellSize = 240;

    for (let iter = 0; iter < 250; iter += 1) {
      let moved = false;
      const grid = new Map();

      for (let i = 0; i < boxes.length; i += 1) {
        const b = boxes[i];
        const cx = Math.floor(b.x / cellSize);
        const cy = Math.floor(b.y / cellSize);
        const key = `${cx},${cy}`;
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
      minX: minX - 160,
      maxX: maxX + 160,
      minY: minY - 160,
      maxY: maxY + 160,
    };
  }

  // Render Infinite Mindmap World (Hubs, Word Nodes, Static Tree & Intra-Cluster SVG Edges)
  function renderMindmapWorld() {
    if (!els.nodesLayer || !els.edgesSvg) return;

    const clusters = state.graph.clusters || [];
    const nodes = state.graph.nodes || [];
    const links = state.graph.links || [];
    const totalFormatted = nodes.length.toLocaleString('vi-VN');

    const svgParts = [];

    // Trunk edges: Root (0,0) -> Cluster Hubs
    for (const cl of clusters) {
      const cp = state.clusterPos.get(cl.id);
      if (!cp) continue;
      const c1x = cp.x * 0.45;
      const c1y = cp.y * 0.15;
      const c2x = cp.x * 0.55;
      const c2y = cp.y * 0.85;
      svgParts.push(
        `<path class="mm-trunk-edge" d="M 0 0 C ${c1x} ${c1y}, ${c2x} ${c2y}, ${cp.x} ${cp.y}" />`
      );
    }

    // Branch edges: Cluster Hub -> Word Nodes
    for (const n of nodes) {
      const cp = state.clusterPos.get(n.cluster);
      const np = state.nodePos.get(n.id);
      if (!cp || !np) continue;
      const mx = (cp.x + np.x) / 2;
      const my = cp.y + (np.y - cp.y) * 0.35;
      svgParts.push(
        `<path class="mm-branch-edge" data-branch-node="${escapeHtml(n.id)}" d="M ${cp.x} ${cp.y} Q ${mx} ${my} ${np.x} ${np.y}" />`
      );
    }

    // Subtle intra-cluster semantic links (cross-cluster links render on #mindmap-edges-active when focused)
    for (const l of links) {
      const nodeA = state.nodeMap.get(l.source);
      const nodeB = state.nodeMap.get(l.target);
      if (!nodeA || !nodeB || nodeA.cluster !== nodeB.cluster) continue;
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

    const rootHtml = `<div class="mm-root-hub" style="left:0px;top:0px;">🇩🇪 Top ${totalFormatted} Tiếng Đức</div>`;

    const clusterHtml = clusters
      .map((cl) => {
        const cp = state.clusterPos.get(cl.id);
        const count = nodes.filter((n) => n.cluster === cl.id).length;
        return `
          <button
            type="button"
            class="mm-cluster-hub"
            data-cluster-id="${escapeHtml(cl.id)}"
            style="left:${cp.x}px;top:${cp.y}px;"
          >
            <div class="mm-cluster-name">${escapeHtml(cl.name)}</div>
            <div class="mm-cluster-sub">${escapeHtml(cl.nameDe)} • ${count} từ</div>
          </button>
        `;
      })
      .join('');

    const nodesHtml = nodes
      .map((n) => {
        const np = state.nodePos.get(n.id);
        const iconSvg = resolveNodeIconHtml(n);
        const noIconClass = iconSvg ? '' : 'mm-node--no-icon';
        const iconHtml = iconSvg
          ? `<span class="mm-node-icon" aria-hidden="true">${iconSvg}</span>`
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
            ${iconHtml}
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

    els.nodesLayer.innerHTML = rootHtml + clusterHtml + nodesHtml;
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
    const z = Math.max(MIN_ZOOM, Math.min(1.0, Math.min((vw - 40) / bw, (vh - 120) / bh)));
    const cx = (state.bounds.minX + state.bounds.maxX) / 2;
    const cy = (state.bounds.minY + state.bounds.maxY) / 2;
    centerOn(cx, cy, z);
  }

  // Highlighting, Dedicated Active Edge Layer & Elevated Pop-up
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
      for (const e of state.adjMap.get(selId)) neighbors.add(e.neighbor.id);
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
    const popupSvg = resolveNodeIconHtml(node);
    if (popupSvg) {
      els.popupVisualCue.innerHTML = popupSvg;
      els.popupVisualCue.hidden = false;
    } else {
      els.popupVisualCue.innerHTML = '';
      els.popupVisualCue.hidden = true;
    }
    els.popupCatBadge.textContent = cat.label;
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
        const label = e.label ? ` (${e.label})` : '';
        return `
          <button type="button" class="conn-chip" data-jump-id="${escapeHtml(e.neighbor.id)}">
            <span class="conn-chip-dot" style="background:${lMeta.color}"></span>
            <span>${escapeHtml(e.neighbor.display)}${escapeHtml(label)}</span>
          </button>
        `;
      })
      .join('');

    els.wordPopup.hidden = false;
  }

  function selectWordNode(nodeId, shouldPan = true) {
    const node = state.nodeMap.get(nodeId);
    if (!node) return;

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
    const node = state.nodeMap.get(id);
    if (node) renderPopup(node);
  }

  // Controls & Search
  function buildControls() {
    if (els.clusterSelect) {
      const opts = state.graph.clusters
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
        .join('');
      els.clusterSelect.innerHTML = `<option value="all">${state.graph.clusters.length} cụm chủ đề</option>${opts}`;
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

  function updateSearchDropdown() {
    if (!els.searchInput || !els.searchDropdown) return;
    const q = normalizeText(els.searchInput.value);
    if (!q) {
      els.searchDropdown.hidden = true;
      els.searchDropdown.innerHTML = '';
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
      .slice(0, 10);

    if (matches.length === 0) {
      els.searchDropdown.innerHTML =
        '<div class="search-item"><span class="search-item-meta">Không tìm thấy từ phù hợp</span></div>';
      els.searchDropdown.hidden = false;
      return;
    }

    els.searchDropdown.innerHTML = matches
      .map((n) => {
        const meta = CATEGORY_META[n.category] || CATEGORY_META.grammar;
        return `
          <button type="button" class="search-item" data-search-id="${escapeHtml(n.id)}">
            <span class="search-item-de" style="color:${meta.color}">#${escapeHtml(n.rank)} ${escapeHtml(
          n.display
        )}</span>
            <span class="search-item-meta">${escapeHtml(n.english)} • ${escapeHtml(n.vietnamese)}</span>
          </button>
        `;
      })
      .join('');
    els.searchDropdown.hidden = false;
  }

  // Event Binding
  function bindEvents() {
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
            const clusterEl = e.target.closest('.mm-cluster-hub');
            if (clusterEl) {
              const cp = state.clusterPos.get(clusterEl.dataset.clusterId);
              if (cp) centerOn(cp.x, cp.y, 0.85);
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

    // Keyboard activation on nodes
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
    if (els.btnZoomCenter) els.btnZoomCenter.addEventListener('click', () => centerOn(0, 0, 0.72));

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
        selectWordNode(chip.dataset.jumpId, true);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.selectedNodeId) closePopup();
    });

    // HUD Controls
    if (els.searchInput) {
      els.searchInput.addEventListener('input', updateSearchDropdown);
      els.searchInput.addEventListener('focus', updateSearchDropdown);
    }
    if (els.searchDropdown) {
      els.searchDropdown.addEventListener('click', (e) => {
        const item = e.target.closest('.search-item');
        if (!item || !item.dataset.searchId) return;
        els.searchDropdown.hidden = true;
        els.searchInput.value = '';
        selectWordNode(item.dataset.searchId, true);
      });
    }
    document.addEventListener('click', (e) => {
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
        const cid = e.target.value;
        if (cid === 'all') {
          fitAll();
          return;
        }
        const cp = state.clusterPos.get(cid);
        if (cp) centerOn(cp.x, cp.y, 0.85);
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

      computeMindmapLayout();
      renderMindmapWorld();
      buildControls();
      updateProgressUI();

      // Frame near Root & inner clusters so mindmap branches are immediately visible
      centerOn(0, 0, 0.72);
    } catch (err) {
      console.error('Failed to load data/graph.json:', err);
      showToast('Không thể tải data/graph.json.');
    }
  }

  init();
})();
