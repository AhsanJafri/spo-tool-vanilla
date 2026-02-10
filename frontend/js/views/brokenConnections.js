/**
 * Broken Connections View (Chain Verification)
 * Main view for supply chain verification with Publisher and SSP modes.
 *
 * @module views/brokenConnections
 */

import {
  traceChain,
  getChainState,
  subscribeChain,
} from '../state/chainWalkerState.js';
import {
  traceSspChain,
  getSspChainState,
  subscribeSspChain,
} from '../state/sspChainWalkerState.js';
import { getGraphStore } from '../state/graphStore.js';
import { analyzeChains } from '../utils/chainAnalysis.js';
import { renderHopVisualization } from '../components/hopVisualization.js';
import { createSupplyChainTable } from '../components/supplyChainTable.js';
import { renderChainPathDiagram } from '../components/chainPathDiagram.js';

// ── SVG icon factories ───────────────────────────────────────────────────

function searchSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('chain-walker__title-icon');
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', '11'); c.setAttribute('cy', '11'); c.setAttribute('r', '8');
  svg.appendChild(c);
  const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  l.setAttribute('x1', '21'); l.setAttribute('y1', '21'); l.setAttribute('x2', '16.65'); l.setAttribute('y2', '16.65');
  svg.appendChild(l);
  return svg;
}

function searchSmallSvg() {
  const svg = searchSvg();
  svg.classList.remove('chain-walker__title-icon');
  svg.style.width = '1rem';
  svg.style.height = '1rem';
  return svg;
}

function spinnerSvg() {
  const el = document.createElement('span');
  el.className = 'chain-walker__spinner';
  return el;
}

function globeSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '10');
  svg.appendChild(c);
  const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  l1.setAttribute('x1', '2'); l1.setAttribute('y1', '12'); l1.setAttribute('x2', '22'); l1.setAttribute('y2', '12');
  svg.appendChild(l1);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z');
  svg.appendChild(p);
  return svg;
}

function buildingSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const paths = [
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z',
    'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2',
    'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2',
    'M10 6h4', 'M10 10h4', 'M10 14h4', 'M10 18h4',
  ];
  for (const d of paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function bannerGlobeSvg() {
  const svg = globeSvg();
  svg.classList.add('chain-walker__banner-icon');
  return svg;
}

function bannerBuildingSvg() {
  const svg = buildingSvg();
  svg.classList.add('chain-walker__banner-icon');
  return svg;
}

// ── View state ───────────────────────────────────────────────────────────

/**
 * Initialize the broken connections view.
 *
 * @param {HTMLElement} container - The view container element.
 */
export function initBrokenConnectionsView(container) {
  // Local UI state
  let searchMode = 'publisher'; // 'publisher' | 'ssp'
  let domainInput = 'wooga.com';
  let selectedHop = null;
  let selectedDirection = null;
  let expanded = false;

  // Unsubscription list for cleanup
  const unsubs = [];
  let currentTable = null; // createSupplyChainTable instance

  // ── Build DOM structure ──────────────────────────────────────────────

  const root = document.createElement('div');
  root.className = 'chain-walker';

  // -- Header --
  const header = document.createElement('div');
  header.className = 'chain-walker__header';

  const headerTop = document.createElement('div');
  headerTop.className = 'chain-walker__header-top';
  const titleArea = document.createElement('div');
  const titleRow = document.createElement('h2');
  titleRow.className = 'chain-walker__title';
  titleRow.appendChild(searchSvg());
  titleRow.appendChild(document.createTextNode('Supply Chain Verification'));
  titleArea.appendChild(titleRow);
  const subtitle = document.createElement('p');
  subtitle.className = 'chain-walker__subtitle';
  titleArea.appendChild(subtitle);
  headerTop.appendChild(titleArea);
  header.appendChild(headerTop);

  // -- Controls --
  const controls = document.createElement('div');
  controls.className = 'chain-walker__controls';

  // Mode toggle
  const modeToggle = document.createElement('div');
  modeToggle.className = 'chain-walker__mode-toggle';

  const pubBtn = document.createElement('button');
  pubBtn.className = 'chain-walker__mode-btn chain-walker__mode-btn--active';
  pubBtn.type = 'button';
  const pubIcon = globeSvg();
  pubBtn.appendChild(pubIcon);
  pubBtn.appendChild(document.createTextNode(' Publisher'));
  modeToggle.appendChild(pubBtn);

  const sspBtn = document.createElement('button');
  sspBtn.className = 'chain-walker__mode-btn';
  sspBtn.type = 'button';
  const sspIcon = buildingSvg();
  sspBtn.appendChild(sspIcon);
  sspBtn.appendChild(document.createTextNode(' SSP'));
  modeToggle.appendChild(sspBtn);

  controls.appendChild(modeToggle);

  // Domain input
  const inputWrap = document.createElement('div');
  inputWrap.className = 'chain-walker__input-wrap';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'chain-walker__input';
  input.value = domainInput;
  input.placeholder = 'e.g. wooga.com';
  inputWrap.appendChild(input);
  controls.appendChild(inputWrap);

  // Trace button
  const traceBtn = document.createElement('button');
  traceBtn.type = 'button';
  traceBtn.className = 'chain-walker__trace-btn';
  const traceBtnIcon = document.createElement('span');
  traceBtnIcon.appendChild(searchSmallSvg());
  traceBtn.appendChild(traceBtnIcon);
  traceBtn.appendChild(document.createTextNode(' Trace'));
  controls.appendChild(traceBtn);

  header.appendChild(controls);

  // Progress container
  const progressWrap = document.createElement('div');
  progressWrap.className = 'chain-walker__progress';
  progressWrap.style.display = 'none';
  const progressBar = document.createElement('div');
  progressBar.className = 'chain-walker__progress-bar';
  const progressFill = document.createElement('div');
  progressFill.className = 'chain-walker__progress-fill';
  progressBar.appendChild(progressFill);
  progressWrap.appendChild(progressBar);
  const progressText = document.createElement('p');
  progressText.className = 'chain-walker__progress-text';
  progressWrap.appendChild(progressText);
  header.appendChild(progressWrap);

  // Error container
  const errorWrap = document.createElement('div');
  errorWrap.className = 'chain-walker__error';
  errorWrap.style.display = 'none';
  const errorText = document.createElement('p');
  errorText.className = 'chain-walker__error-text';
  errorWrap.appendChild(errorText);
  header.appendChild(errorWrap);

  root.appendChild(header);

  // -- Banner --
  const banner = document.createElement('div');
  banner.className = 'chain-walker__banner';
  banner.style.display = 'none';
  root.appendChild(banner);

  // -- Content --
  const content = document.createElement('div');
  content.className = 'chain-walker__content';

  const hopVizContainer = document.createElement('div');
  content.appendChild(hopVizContainer);

  const tableContainer = document.createElement('div');
  content.appendChild(tableContainer);

  root.appendChild(content);

  container.innerHTML = '';
  container.appendChild(root);

  // ── Helper functions ─────────────────────────────────────────────────

  function getActiveState() {
    return searchMode === 'publisher' ? getChainState() : getSspChainState();
  }

  function getNodes() {
    return getGraphStore().getState().nodes;
  }

  function getEdges() {
    return getGraphStore().getState().edges;
  }

  function computeAnalysis() {
    const state = getActiveState();
    if (state.status !== 'complete') return null;

    const nodes = getNodes();
    const edges = getEdges();
    let selectedNodeId = null;

    if (searchMode === 'publisher' && state.result) {
      const pubDomain = state.result.publisherDomain;
      for (const [nodeId, node] of nodes) {
        if (node.type === 'PUBLISHER' && node.domain === pubDomain) {
          selectedNodeId = nodeId;
          break;
        }
      }
    } else if (searchMode === 'ssp' && state.result) {
      const sspDomain = state.result.sspDomain;
      for (const [nodeId, node] of nodes) {
        if (node.type === 'SSP' && node.domain === sspDomain) {
          selectedNodeId = nodeId;
          break;
        }
      }
    }

    if (!selectedNodeId) return null;
    return analyzeChains(selectedNodeId, nodes, edges, searchMode === 'ssp');
  }

  // ── UI update functions ──────────────────────────────────────────────

  function updateSubtitle() {
    subtitle.textContent = searchMode === 'publisher'
      ? 'Enter a publisher domain to trace the ads.txt + sellers.json supply chain.'
      : 'Enter an SSP domain to see upstream publishers and downstream intermediaries.';
  }

  function updateModeButtons() {
    pubBtn.classList.toggle('chain-walker__mode-btn--active', searchMode === 'publisher');
    sspBtn.classList.toggle('chain-walker__mode-btn--active', searchMode === 'ssp');
    input.placeholder = searchMode === 'publisher' ? 'e.g. wooga.com' : 'e.g. openx.com';
  }

  function updateControlsState() {
    const state = getActiveState();
    const isFetching = state.status === 'fetching';
    input.disabled = isFetching;
    traceBtn.disabled = isFetching || !input.value.trim();

    // Update button icon
    traceBtnIcon.innerHTML = '';
    if (isFetching) {
      traceBtnIcon.appendChild(spinnerSvg());
    } else {
      traceBtnIcon.appendChild(searchSmallSvg());
    }
  }

  function updateProgress() {
    const state = getActiveState();
    const isFetching = state.status === 'fetching';
    if (isFetching && state.progress) {
      progressWrap.style.display = '';
      progressText.textContent = state.progress.detail || '';
    } else {
      progressWrap.style.display = 'none';
    }
  }

  function updateError() {
    const state = getActiveState();
    if (state.status === 'error' && state.error) {
      errorWrap.style.display = '';
      errorText.textContent = state.error;
    } else {
      errorWrap.style.display = 'none';
    }
  }

  function updateBanner() {
    const state = getActiveState();
    const analysis = computeAnalysis();

    if (state.status !== 'complete' || !analysis) {
      banner.style.display = 'none';
      return;
    }

    banner.style.display = '';
    banner.innerHTML = '';
    const isPub = searchMode === 'publisher';
    banner.className = `chain-walker__banner chain-walker__banner--${isPub ? 'publisher' : 'ssp'}`;

    banner.appendChild(isPub ? bannerGlobeSvg() : bannerBuildingSvg());

    const body = document.createElement('div');
    body.className = 'chain-walker__banner-body';

    const label = document.createElement('span');
    label.className = 'chain-walker__banner-label';
    label.textContent = isPub
      ? 'Analyzing supply chain for'
      : 'Analyzing upstream & downstream for';
    body.appendChild(label);

    const domain = document.createElement('span');
    domain.className = 'chain-walker__banner-domain';
    domain.textContent = isPub
      ? (state.result?.publisherDomain ?? '')
      : (state.result?.sspDomain ?? '');
    body.appendChild(domain);
    banner.appendChild(body);

    const stats = document.createElement('div');
    stats.className = 'chain-walker__banner-stats';

    const connCount = document.createElement('span');
    connCount.textContent = `${analysis.flatEdges.length} connections`;
    stats.appendChild(connCount);

    const issueCount = analysis.flatEdges.filter(e => e.edge.status !== 'VALID').length;
    const issues = document.createElement('span');
    issues.className = 'chain-walker__banner-issues';
    issues.textContent = `${issueCount} issues`;
    stats.appendChild(issues);

    const validCount = analysis.flatEdges.filter(e => e.edge.status === 'VALID').length;
    const valid = document.createElement('span');
    valid.className = 'chain-walker__banner-valid';
    valid.textContent = `${validCount} valid`;
    stats.appendChild(valid);

    banner.appendChild(stats);
  }

  function updateResults() {
    const analysis = computeAnalysis();

    // Hop visualization
    renderHopVisualization(hopVizContainer, {
      analysis,
      selectedHop,
      onHopClick: (hop) => {
        selectedHop = hop === selectedHop ? null : hop;
        selectedDirection = null;
        updateResults();
      },
      isSspMode: searchMode === 'ssp',
      expanded,
      onExpandToggle: () => {
        expanded = !expanded;
        updateResults();
      },
    });

    // Supply chain table
    if (analysis && analysis.flatEdges.length > 0) {
      const state = getActiveState();
      const rootDomain = searchMode === 'ssp'
        ? state.result?.sspDomain
        : state.result?.publisherDomain;
      const maxHop = Math.max(...analysis.flatEdges.map(e => e.hop), 0);
      const nodes = getNodes();
      const allEdges = analysis.flatEdges;

      // Filter edges
      let filtered = analysis.flatEdges;
      if (selectedHop !== null && selectedHop !== undefined) {
        filtered = filtered.filter(ce => ce.hop === selectedHop);
      }
      if (selectedDirection) {
        filtered = filtered.filter(ce => ce.edge.direction === selectedDirection);
      }

      // Convert ChainEdge[] to flat row data for createSupplyChainTable
      const STATUS_CSS_MAP = { VALID: 'valid', ISSUE: 'issue', WARNING: 'warning', UNVERIFIED: 'unverified' };
      const BREAK_LABELS = {
        VALID: 'Valid', MISSING_IN_SELLERS_JSON: 'Missing in sellers.json',
        MISSING_IN_ADS_TXT: 'Missing in ads.txt', RELATIONSHIP_MISMATCH: 'Relationship Mismatch',
        DOMAIN_MISMATCH: 'Domain Mismatch', CONFIDENTIAL: 'Confidential',
        SELLERS_JSON_UNAVAILABLE: 'sellers.json Unavailable', CHAIN_BROKEN: 'Chain Broken',
      };

      const tableData = filtered.map(ce => {
        const e = ce.edge;
        const fn = ce.fromNode ?? nodes.get(e.from);
        const tn = ce.toNode ?? nodes.get(e.to);
        return {
          status: e.status,
          statusCss: STATUS_CSS_MAP[e.status] || 'unverified',
          from: fn?.domain ?? e.from,
          to: tn?.domain ?? e.to,
          hop: ce.hop,
          relationship: e.relationship,
          sellerId: e.sellerId ?? tn?.sellerId ?? '',
          breakType: e.breakType ?? 'VALID',
          breakLabel: BREAK_LABELS[e.breakType] || e.breakType || 'Valid',
          _chainEdge: ce,
        };
      });

      const columns = [
        {
          id: 'status', header: 'Status', width: 100,
          render(val, row) {
            const wrap = document.createElement('span');
            wrap.style.display = 'flex';
            wrap.style.alignItems = 'center';
            wrap.style.gap = '0.25rem';
            const dot = document.createElement('span');
            dot.className = `supply-table__status-dot supply-table__status-dot--${row.statusCss}`;
            wrap.appendChild(dot);
            const txt = document.createElement('span');
            txt.style.fontSize = 'var(--text-xs)';
            txt.style.fontWeight = '600';
            txt.textContent = val;
            wrap.appendChild(txt);
            return wrap;
          },
        },
        { id: 'from', header: 'From', render(v) { const s = document.createElement('span'); s.style.fontFamily = 'var(--font-mono)'; s.style.fontSize = 'var(--text-xs)'; s.textContent = v; s.title = v; return s; } },
        { id: 'to', header: 'To', render(v) { const s = document.createElement('span'); s.style.fontFamily = 'var(--font-mono)'; s.style.fontSize = 'var(--text-xs)'; s.textContent = v; s.title = v; return s; } },
        { id: 'hop', header: 'Hop', type: 'number', width: 60 },
        {
          id: 'relationship', header: 'Rel', width: 100,
          render(val) {
            const b = document.createElement('span');
            b.className = `supply-table__break-badge supply-table__break-badge--${val === 'DIRECT' ? 'valid' : 'warning'}`;
            b.textContent = val;
            return b;
          },
        },
        { id: 'sellerId', header: 'Seller ID', render(v) { const s = document.createElement('span'); s.style.fontFamily = 'var(--font-mono)'; s.style.fontSize = 'var(--text-xs)'; s.textContent = v; s.title = v; return s; } },
        {
          id: 'breakLabel', header: 'Issue',
          render(val, row) {
            const css = row.breakType === 'VALID' ? 'valid' :
              (row.status === 'ISSUE' ? 'issue' :
                (row.status === 'WARNING' ? 'warning' : 'unverified'));
            const b = document.createElement('span');
            b.className = `supply-table__break-badge supply-table__break-badge--${css}`;
            b.textContent = val;
            return b;
          },
        },
        {
          id: 'chain', header: 'Chain', sortable: false, width: 240,
          render(_val, row) {
            const td = document.createElement('div');
            td.style.minWidth = '200px';
            if (rootDomain) {
              renderChainPathDiagram(td, {
                chainEdge: row._chainEdge,
                rootDomain,
                nodes,
                maxHop,
                allEdges,
              });
            }
            return td;
          },
        },
      ];

      // Destroy previous table instance
      if (currentTable) {
        currentTable.destroy();
        currentTable = null;
      }
      tableContainer.innerHTML = '';

      currentTable = createSupplyChainTable({
        columns,
        data: tableData,
        pageSize: 25,
        pageSizes: [25, 50, 100],
      });
      tableContainer.appendChild(currentTable.element);
    } else {
      if (currentTable) {
        currentTable.destroy();
        currentTable = null;
      }
      tableContainer.innerHTML = '';
    }
  }

  function fullUpdate() {
    updateControlsState();
    updateProgress();
    updateError();
    updateBanner();
    updateResults();
  }

  // ── Event handlers ───────────────────────────────────────────────────

  function handleTrace() {
    const domain = input.value.trim();
    if (!domain) return;
    selectedHop = null;
    selectedDirection = null;
    expanded = false;

    if (searchMode === 'publisher') {
      traceChain(domain);
    } else {
      traceSspChain(domain, 'all');
    }
  }

  pubBtn.addEventListener('click', () => {
    if (searchMode === 'publisher') return;
    searchMode = 'publisher';
    input.value = 'wooga.com';
    domainInput = 'wooga.com';
    selectedHop = null;
    selectedDirection = null;
    expanded = false;
    updateModeButtons();
    updateSubtitle();
    traceChain('wooga.com');
  });

  sspBtn.addEventListener('click', () => {
    if (searchMode === 'ssp') return;
    searchMode = 'ssp';
    input.value = 'openx.com';
    domainInput = 'openx.com';
    selectedHop = null;
    selectedDirection = null;
    expanded = false;
    updateModeButtons();
    updateSubtitle();
    traceSspChain('openx.com', 'all');
  });

  input.addEventListener('input', () => {
    domainInput = input.value;
    traceBtn.disabled = !input.value.trim() || getActiveState().status === 'fetching';
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleTrace();
  });

  traceBtn.addEventListener('click', handleTrace);

  // ── State subscriptions ──────────────────────────────────────────────

  unsubs.push(subscribeChain('status', () => fullUpdate()));
  unsubs.push(subscribeChain('progress', () => updateProgress()));
  unsubs.push(subscribeChain('error', () => { updateError(); updateControlsState(); }));
  unsubs.push(subscribeChain('result', () => fullUpdate()));

  unsubs.push(subscribeSspChain('status', () => fullUpdate()));
  unsubs.push(subscribeSspChain('progress', () => updateProgress()));
  unsubs.push(subscribeSspChain('error', () => { updateError(); updateControlsState(); }));
  unsubs.push(subscribeSspChain('result', () => fullUpdate()));

  // ── Initial render ───────────────────────────────────────────────────

  updateSubtitle();
  updateModeButtons();
  fullUpdate();

  // Auto-trace on init
  traceChain('wooga.com');

  // ── Return cleanup handle ────────────────────────────────────────────

  return {
    element: root,
    destroy() {
      for (const unsub of unsubs) unsub();
      if (currentTable) {
        currentTable.destroy();
        currentTable = null;
      }
    },
  };
}
