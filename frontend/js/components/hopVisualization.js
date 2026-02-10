/**
 * Hop Visualization Component
 * Renders hop summary columns (Publisher mode) or SSP flow diagram (SSP mode).
 *
 * @module components/hopVisualization
 */

import { STATUS_COLOR_MAP } from '../utils/chainAnalysis.js';

// ── Constants ────────────────────────────────────────────────────────────

const COLOR_BG = { green: 'green', yellow: 'yellow', orange: 'orange', red: 'red' };

const COLOR_LABELS = {
  green: 'Verified',
  yellow: 'Unverified',
  orange: 'At Risk',
  red: 'Broken',
};

const COLOR_ORDER = ['green', 'orange', 'red'];

const STATUS_SEVERITY = { red: 0, orange: 1, yellow: 2, green: 3 };

const BREAK_LABELS = {
  VALID: 'Verified',
  MISSING_IN_SELLERS_JSON: 'Missing in sellers.json',
  MISSING_IN_ADS_TXT: 'Missing in ads.txt',
  RELATIONSHIP_MISMATCH: 'Relationship mismatch',
  DOMAIN_MISMATCH: 'Domain mismatch',
  CONFIDENTIAL: 'Confidential entry',
  SELLERS_JSON_UNAVAILABLE: 'sellers.json unavailable',
  CHAIN_BROKEN: 'Chain broken',
};

// ── SVG helpers ──────────────────────────────────────────────────────────

function arrowSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M14 5l7 7m0 0l-7 7m7-7H3');
  svg.appendChild(path);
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
  // Simplified building icon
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

function chevronSvg(direction) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  p.setAttribute('points', direction === 'down' ? '6 9 12 15 18 9' : '18 15 12 9 6 15');
  svg.appendChild(p);
  return svg;
}

function closeSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  l1.setAttribute('x1', '18'); l1.setAttribute('y1', '6'); l1.setAttribute('x2', '6'); l1.setAttribute('y2', '18');
  const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  l2.setAttribute('x1', '6'); l2.setAttribute('y1', '6'); l2.setAttribute('x2', '18'); l2.setAttribute('y2', '18');
  svg.appendChild(l1);
  svg.appendChild(l2);
  return svg;
}

function statusIconSvg(status) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('flow-popup__header-icon');
  if (status === 'VALID') {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    c.setAttribute('d', 'M22 11.08V12a10 10 0 1 1-5.93-9.14');
    svg.appendChild(c);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    p.setAttribute('points', '22 4 12 14.01 9 11.01');
    svg.appendChild(p);
  } else if (status === 'ISSUE') {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
    svg.appendChild(p);
  } else {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z');
    svg.appendChild(p);
    const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l1.setAttribute('x1', '12'); l1.setAttribute('y1', '9'); l1.setAttribute('x2', '12'); l1.setAttribute('y2', '13');
    svg.appendChild(l1);
    const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l2.setAttribute('x1', '12'); l2.setAttribute('y1', '17'); l2.setAttribute('x2', '12.01'); l2.setAttribute('y2', '17');
    svg.appendChild(l2);
  }
  return svg;
}

// ── SSP Flow helpers ─────────────────────────────────────────────────────

function buildFlowEntities(flatEdges, direction) {
  const map = new Map();

  for (const ce of flatEdges) {
    if (ce.edge.direction !== direction) continue;
    const node = direction === 'upstream' ? ce.fromNode : ce.toNode;
    if (!node) continue;

    const domain = node.domain;
    const edgeStatus = STATUS_COLOR_MAP[ce.edge.status];

    let entity = map.get(domain);
    if (!entity) {
      entity = {
        domain,
        nodeType: node.type,
        name: node.name,
        relationships: [],
        worstStatus: edgeStatus,
        totalEdges: 0,
        issueEdges: 0,
        breakTypes: [],
        edges: [],
      };
      map.set(domain, entity);
    }

    entity.edges.push(ce);
    entity.totalEdges++;
    if (ce.edge.status !== 'VALID') entity.issueEdges++;

    if (STATUS_SEVERITY[edgeStatus] < STATUS_SEVERITY[entity.worstStatus]) {
      entity.worstStatus = edgeStatus;
    }
    if (!entity.relationships.includes(ce.edge.relationship)) {
      entity.relationships.push(ce.edge.relationship);
    }
    if (ce.edge.breakType && ce.edge.breakType !== 'VALID') {
      const label = BREAK_LABELS[ce.edge.breakType] || ce.edge.breakType;
      if (!entity.breakTypes.includes(label)) {
        entity.breakTypes.push(label);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const sa = STATUS_SEVERITY[a.worstStatus];
    const sb = STATUS_SEVERITY[b.worstStatus];
    if (sa !== sb) return sa - sb;
    return a.domain.localeCompare(b.domain);
  });
}

// ── Flow entity popup ────────────────────────────────────────────────────

function showFlowEntityPopup(entity) {
  const worstEdgeStatus = entity.edges.reduce((worst, ce) => {
    const order = ['VALID', 'UNVERIFIED', 'WARNING', 'ISSUE'];
    return order.indexOf(ce.edge.status) > order.indexOf(worst) ? ce.edge.status : worst;
  }, 'VALID');

  const statusKey = worstEdgeStatus.toLowerCase();
  const headerLabels = {
    VALID: 'Verified Connection',
    UNVERIFIED: 'Unverified',
    WARNING: 'Warning',
    ISSUE: 'Issue Detected',
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'flow-popup-backdrop';

  const popup = document.createElement('div');
  popup.className = 'flow-popup';

  // Header
  const header = document.createElement('div');
  header.className = `flow-popup__header flow-popup__header--${statusKey}`;

  const headerInfo = document.createElement('div');
  headerInfo.className = 'flow-popup__header-info';
  headerInfo.appendChild(statusIconSvg(worstEdgeStatus));
  const headerText = document.createElement('div');
  const hDomain = document.createElement('div');
  hDomain.className = 'flow-popup__header-domain';
  hDomain.textContent = entity.domain;
  const hMeta = document.createElement('div');
  hMeta.className = 'flow-popup__header-meta';
  hMeta.textContent = `${entity.name ? entity.name + ' \u2014 ' : ''}${entity.nodeType} \u2014 ${entity.totalEdges} connection${entity.totalEdges !== 1 ? 's' : ''}`;
  headerText.appendChild(hDomain);
  headerText.appendChild(hMeta);
  headerInfo.appendChild(headerText);
  header.appendChild(headerInfo);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'flow-popup__close';
  closeBtn.appendChild(closeSvg());
  closeBtn.addEventListener('click', () => backdrop.remove());
  header.appendChild(closeBtn);
  popup.appendChild(header);

  // Summary bar
  const summary = document.createElement('div');
  summary.className = 'flow-popup__summary';
  const relLabel = document.createElement('span');
  relLabel.className = 'flow-popup__summary-label';
  relLabel.textContent = 'Relationships:';
  summary.appendChild(relLabel);

  for (const r of entity.relationships) {
    const pill = document.createElement('span');
    pill.className = `ssp-flow__item-rel ssp-flow__item-rel--${r === 'DIRECT' ? 'direct' : 'reseller'}`;
    pill.textContent = r;
    summary.appendChild(pill);
  }
  if (entity.issueEdges > 0) {
    const issues = document.createElement('span');
    issues.className = 'flow-popup__summary-issues';
    issues.textContent = `${entity.issueEdges} issue${entity.issueEdges !== 1 ? 's' : ''}`;
    summary.appendChild(issues);
  }
  popup.appendChild(summary);

  // Connections list
  const connWrap = document.createElement('div');
  connWrap.className = 'flow-popup__connections';
  const connTitle = document.createElement('div');
  connTitle.className = 'flow-popup__conn-title';
  connTitle.textContent = `Connections (${entity.edges.length})`;
  connWrap.appendChild(connTitle);

  const connList = document.createElement('div');
  connList.className = 'flow-popup__conn-list';

  for (const ce of entity.edges) {
    const fromDomain = ce.fromNode?.domain ?? ce.edge.from;
    const toDomain = ce.toNode?.domain ?? ce.edge.to;
    const sellerId = ce.edge.sellerId ?? ce.toNode?.sellerId;
    const edgeStatus = ce.edge.status.toLowerCase();

    const card = document.createElement('div');
    card.className = `flow-popup__conn-card flow-popup__conn-card--${edgeStatus}`;

    // Path + status
    const pathRow = document.createElement('div');
    pathRow.className = 'flow-popup__conn-path';

    const fromEl = document.createElement('span');
    fromEl.className = 'flow-popup__conn-domain';
    fromEl.textContent = fromDomain;
    fromEl.title = fromDomain;
    pathRow.appendChild(fromEl);

    const arrow = document.createElement('span');
    arrow.className = 'flow-popup__conn-arrow';
    arrow.innerHTML = '&rarr;';
    pathRow.appendChild(arrow);

    const toEl = document.createElement('span');
    toEl.className = 'flow-popup__conn-domain';
    toEl.textContent = toDomain;
    toEl.title = toDomain;
    pathRow.appendChild(toEl);

    const statusWrap = document.createElement('span');
    statusWrap.className = 'flow-popup__conn-status';
    const dot = document.createElement('span');
    dot.className = `flow-popup__conn-dot flow-popup__conn-dot--${edgeStatus}`;
    statusWrap.appendChild(dot);
    const statusText = document.createElement('span');
    statusText.className = `flow-popup__conn-status-text flow-popup__conn-status-text--${edgeStatus}`;
    statusText.textContent = ce.edge.status;
    statusWrap.appendChild(statusText);
    pathRow.appendChild(statusWrap);

    card.appendChild(pathRow);

    // Details grid
    const grid = document.createElement('div');
    grid.className = 'flow-popup__conn-grid';

    function addGridRow(label, value, cls) {
      const l = document.createElement('span');
      l.className = 'flow-popup__conn-grid-label';
      l.textContent = label;
      grid.appendChild(l);
      const v = document.createElement('span');
      v.className = `flow-popup__conn-grid-value${cls ? ' ' + cls : ''}`;
      v.textContent = value;
      if (cls?.includes('mono')) v.title = value;
      grid.appendChild(v);
    }

    if (sellerId) addGridRow('Seller ID', sellerId, 'flow-popup__conn-grid-value--mono');
    addGridRow('Relationship', ce.edge.relationship);
    addGridRow('Hop', String(ce.hop));
    if (ce.edge.breakType && ce.edge.breakType !== 'VALID') {
      addGridRow('Issue', BREAK_LABELS[ce.edge.breakType] || ce.edge.breakType, 'flow-popup__conn-grid-value--error');
    }

    card.appendChild(grid);
    connList.appendChild(card);
  }

  connWrap.appendChild(connList);
  popup.appendChild(connWrap);
  backdrop.appendChild(popup);

  // Close on backdrop click
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });

  // Close on escape
  function onKey(e) {
    if (e.key === 'Escape') {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
    }
  }
  document.addEventListener('keydown', onKey);

  // Prevent popup click from closing
  popup.addEventListener('click', (e) => e.stopPropagation());

  document.body.appendChild(backdrop);
}

// ── Flow item component ──────────────────────────────────────────────────

function createFlowItem(entity) {
  const btn = document.createElement('button');
  btn.className = `ssp-flow__item ssp-flow__item--${entity.worstStatus}`;

  const domainEl = document.createElement('span');
  domainEl.className = 'ssp-flow__item-domain';
  domainEl.textContent = entity.domain;
  btn.appendChild(domainEl);

  const badges = document.createElement('div');
  badges.className = 'ssp-flow__item-badges';
  if (entity.relationships.includes('DIRECT')) {
    const d = document.createElement('span');
    d.className = 'ssp-flow__item-rel ssp-flow__item-rel--direct';
    d.textContent = 'D';
    badges.appendChild(d);
  }
  if (entity.relationships.includes('RESELLER')) {
    const r = document.createElement('span');
    r.className = 'ssp-flow__item-rel ssp-flow__item-rel--reseller';
    r.textContent = 'R';
    badges.appendChild(r);
  }
  const typeLabel = entity.nodeType === 'PUBLISHER' ? 'PUB' :
    entity.nodeType === 'INTERMEDIARY' ? 'INT' :
    entity.nodeType === 'SSP' ? 'SSP' : '';
  if (typeLabel) {
    const t = document.createElement('span');
    t.className = 'ssp-flow__item-type';
    t.textContent = typeLabel;
    badges.appendChild(t);
  }
  btn.appendChild(badges);

  btn.addEventListener('click', () => showFlowEntityPopup(entity));

  return btn;
}

// ── SSP Flow View ────────────────────────────────────────────────────────

function renderSspFlowView(container, analysis) {
  container.innerHTML = '';
  const sspDomain = analysis.publisherId.split(':')[0];

  const incoming = buildFlowEntities(analysis.flatEdges, 'upstream');
  const outgoing = buildFlowEntities(analysis.flatEdges, 'downstream');
  const inIssues = incoming.filter(e => e.worstStatus === 'red' || e.worstStatus === 'orange').length;
  const outIssues = outgoing.filter(e => e.worstStatus === 'red' || e.worstStatus === 'orange').length;

  const flow = document.createElement('div');
  flow.className = 'ssp-flow';

  // ---- Left column: Upstream ----
  const leftCol = document.createElement('div');
  leftCol.className = 'ssp-flow__column';

  const leftHeader = document.createElement('div');
  leftHeader.className = 'ssp-flow__column-header';
  const leftTitle = document.createElement('div');
  leftTitle.className = 'ssp-flow__column-title ssp-flow__column-title--upstream';
  leftTitle.textContent = 'Upstream';
  leftHeader.appendChild(leftTitle);
  const leftMeta = document.createElement('div');
  leftMeta.className = 'ssp-flow__column-meta';
  leftMeta.innerHTML = `<span>${incoming.length} entities</span>`;
  if (inIssues > 0) {
    const is = document.createElement('span');
    is.className = 'ssp-flow__column-issues';
    is.textContent = `${inIssues} issues`;
    leftMeta.appendChild(is);
  }
  leftHeader.appendChild(leftMeta);
  leftCol.appendChild(leftHeader);

  const leftList = document.createElement('div');
  leftList.className = 'ssp-flow__list ssp-flow__list--left';
  if (incoming.length > 0) {
    for (const e of incoming) leftList.appendChild(createFlowItem(e));
  } else {
    const empty = document.createElement('div');
    empty.className = 'ssp-flow__empty';
    empty.textContent = 'No upstream connections';
    leftList.appendChild(empty);
  }
  leftCol.appendChild(leftList);
  flow.appendChild(leftCol);

  // ---- Arrow left->center ----
  const arrowL = document.createElement('div');
  arrowL.className = 'ssp-flow__arrow';
  arrowL.appendChild(arrowSvg());
  flow.appendChild(arrowL);

  // ---- Center: SSP ----
  const center = document.createElement('div');
  center.className = 'ssp-flow__center';
  const centerCard = document.createElement('div');
  centerCard.className = 'ssp-flow__center-card';

  const cIcon = buildingSvg();
  cIcon.classList.add('ssp-flow__center-icon');
  centerCard.appendChild(cIcon);

  const cDomain = document.createElement('div');
  cDomain.className = 'ssp-flow__center-domain';
  cDomain.textContent = sspDomain;
  centerCard.appendChild(cDomain);

  const cType = document.createElement('div');
  cType.className = 'ssp-flow__center-type';
  cType.textContent = 'SSP';
  centerCard.appendChild(cType);

  const cStats = document.createElement('div');
  cStats.className = 'ssp-flow__center-stats';
  const cChains = document.createElement('div');
  cChains.className = 'ssp-flow__center-stat';
  cChains.textContent = `${analysis.totalChains} chains`;
  cStats.appendChild(cChains);
  if (analysis.statusCounts.red > 0) {
    const pill = document.createElement('span');
    pill.className = 'hop-viz__pill hop-viz__pill--red';
    pill.textContent = `${analysis.statusCounts.red} Broken`;
    cStats.appendChild(pill);
  }
  if (analysis.statusCounts.orange > 0) {
    const pill = document.createElement('span');
    pill.className = 'hop-viz__pill hop-viz__pill--orange';
    pill.textContent = `${analysis.statusCounts.orange} At Risk`;
    cStats.appendChild(pill);
  }
  centerCard.appendChild(cStats);
  center.appendChild(centerCard);
  flow.appendChild(center);

  // ---- Arrow center->right ----
  const arrowR = document.createElement('div');
  arrowR.className = 'ssp-flow__arrow';
  arrowR.appendChild(arrowSvg());
  flow.appendChild(arrowR);

  // ---- Right column: Downstream ----
  const rightCol = document.createElement('div');
  rightCol.className = 'ssp-flow__column';

  const rightHeader = document.createElement('div');
  rightHeader.className = 'ssp-flow__column-header';
  const rightTitle = document.createElement('div');
  rightTitle.className = 'ssp-flow__column-title ssp-flow__column-title--downstream';
  rightTitle.textContent = 'Downstream';
  rightHeader.appendChild(rightTitle);
  const rightMeta = document.createElement('div');
  rightMeta.className = 'ssp-flow__column-meta';
  rightMeta.innerHTML = `<span>${outgoing.length} entities</span>`;
  if (outIssues > 0) {
    const is = document.createElement('span');
    is.className = 'ssp-flow__column-issues';
    is.textContent = `${outIssues} issues`;
    rightMeta.appendChild(is);
  }
  rightHeader.appendChild(rightMeta);
  rightCol.appendChild(rightHeader);

  const rightList = document.createElement('div');
  rightList.className = 'ssp-flow__list ssp-flow__list--right';
  if (outgoing.length > 0) {
    for (const e of outgoing) rightList.appendChild(createFlowItem(e));
  } else {
    const empty = document.createElement('div');
    empty.className = 'ssp-flow__empty';
    empty.textContent = 'No downstream connections';
    rightList.appendChild(empty);
  }
  rightCol.appendChild(rightList);
  flow.appendChild(rightCol);

  container.appendChild(flow);
}

// ── Publisher mode: Hop column ───────────────────────────────────────────

function createHopColumn(hop, isSelected, onClick) {
  const total = hop.totalCount;
  if (total === 0) return null;

  const segments = COLOR_ORDER
    .map(c => ({ color: c, count: hop.statusCounts[c] }))
    .filter(s => s.count > 0);

  const btn = document.createElement('button');
  btn.className = `hop-viz__col-btn${isSelected ? ' hop-viz__col-btn--selected' : ''}`;
  btn.addEventListener('click', onClick);

  const count = document.createElement('div');
  count.className = 'hop-viz__col-count';
  count.textContent = total.toLocaleString();
  btn.appendChild(count);

  const sublabel = document.createElement('div');
  sublabel.className = 'hop-viz__col-sublabel';
  sublabel.textContent = hop.hop === 1 ? 'Direct Partners' : `Hop ${hop.hop} Partners`;
  btn.appendChild(sublabel);

  // Status bar
  const bar = document.createElement('div');
  bar.className = 'hop-viz__status-bar';
  for (const { color, count: c } of segments) {
    const seg = document.createElement('div');
    seg.className = `hop-viz__status-seg--${color}`;
    seg.style.width = `${(c / total) * 100}%`;
    bar.appendChild(seg);
  }
  btn.appendChild(bar);

  // Pills
  const pills = document.createElement('div');
  pills.className = 'hop-viz__pills';
  for (const { color, count: c } of segments) {
    const pill = document.createElement('span');
    pill.className = `hop-viz__pill hop-viz__pill--${color}`;
    pill.innerHTML = `${c.toLocaleString()} <span class="hop-viz__pill-label">${COLOR_LABELS[color]}</span>`;
    pills.appendChild(pill);
  }
  btn.appendChild(pills);

  return btn;
}

// ── Center box (Publisher) ───────────────────────────────────────────────

function createCenterBox(totalChains, statusCounts) {
  const box = document.createElement('div');
  box.className = 'hop-viz__center-box';

  const top = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'hop-viz__center-label';
  label.textContent = 'Publisher';
  top.appendChild(label);

  const cnt = document.createElement('div');
  cnt.className = 'hop-viz__center-count';
  cnt.textContent = totalChains.toLocaleString();
  top.appendChild(cnt);

  const sub = document.createElement('div');
  sub.className = 'hop-viz__center-sub';
  sub.textContent = 'Chains';
  top.appendChild(sub);
  box.appendChild(top);

  const pills = document.createElement('div');
  pills.className = 'hop-viz__center-pills';
  const pubSegments = COLOR_ORDER
    .map(c => ({ color: c, count: statusCounts[c] }))
    .filter(s => s.count > 0);
  for (const { color, count } of pubSegments) {
    const pill = document.createElement('span');
    pill.className = `hop-viz__pill hop-viz__pill--${color}`;
    pill.textContent = `${count.toLocaleString()} ${COLOR_LABELS[color]}`;
    pills.appendChild(pill);
  }
  box.appendChild(pills);

  return box;
}

// ── Main export ──────────────────────────────────────────────────────────

/**
 * Render hop visualization into a container.
 *
 * @param {HTMLElement} container - Target element
 * @param {Object} opts
 * @param {Object|null} opts.analysis - ChainAnalysis result
 * @param {number|null} opts.selectedHop
 * @param {function} opts.onHopClick - (hop|null, direction?) => void
 * @param {boolean} opts.isSspMode
 * @param {boolean} opts.expanded
 * @param {function} opts.onExpandToggle
 */
export function renderHopVisualization(container, opts) {
  const { analysis, selectedHop, onHopClick, isSspMode, expanded, onExpandToggle } = opts;

  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'hop-viz';

  if (!analysis) {
    const empty = document.createElement('div');
    empty.className = 'hop-viz__empty';
    empty.textContent = isSspMode
      ? 'Select an SSP to view supply chain'
      : 'Select a publisher to view supply chain';
    wrap.appendChild(empty);
    container.appendChild(wrap);
    return;
  }

  // SSP mode: flow visualization
  if (isSspMode) {
    renderSspFlowView(wrap, analysis);
    container.appendChild(wrap);
    return;
  }

  // Publisher mode: hop columns
  const downstreamHops = analysis.hops
    .filter(h => h.hop > 0)
    .sort((a, b) => a.hop - b.hop);

  const cols = document.createElement('div');
  cols.className = 'hop-viz__columns';

  if (!expanded) {
    // Center box
    cols.appendChild(createCenterBox(analysis.totalChains, analysis.statusCounts));

    if (downstreamHops.length > 0) {
      const arrowDiv = document.createElement('div');
      arrowDiv.className = 'hop-viz__arrow';
      arrowDiv.appendChild(arrowSvg());
      cols.appendChild(arrowDiv);
    }
  }

  // Hop columns
  for (let i = 0; i < downstreamHops.length; i++) {
    const hop = downstreamHops[i];
    if (hop.totalCount === 0) continue;

    const colWrap = document.createElement('div');
    colWrap.className = 'hop-viz__col-wrap';

    if (i > 0) {
      const spacer = document.createElement('div');
      spacer.className = 'hop-viz__col-spacer';
      colWrap.appendChild(spacer);
    }

    const inner = document.createElement('div');
    inner.className = 'hop-viz__col-inner';

    const hopLabel = document.createElement('div');
    hopLabel.className = 'hop-viz__col-label';
    hopLabel.textContent = `Hop ${hop.hop}`;
    inner.appendChild(hopLabel);

    const isSelected = selectedHop === hop.hop;
    const colBtn = createHopColumn(hop, isSelected, () => {
      onHopClick(isSelected ? null : hop.hop);
    });
    if (colBtn) inner.appendChild(colBtn);

    colWrap.appendChild(inner);
    cols.appendChild(colWrap);
  }

  if (analysis.hops.length === 0) {
    const noData = document.createElement('div');
    noData.className = 'hop-viz__no-data';
    noData.textContent = 'No connections found';
    cols.appendChild(noData);
  }

  wrap.appendChild(cols);

  // Expand toggle
  if (onExpandToggle) {
    const toggleWrap = document.createElement('div');
    toggleWrap.className = 'hop-viz__expand-toggle';
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'hop-viz__expand-btn';
    toggleBtn.appendChild(chevronSvg(expanded ? 'up' : 'down'));
    const toggleText = document.createTextNode(expanded ? 'Collapse' : 'Explore paths');
    toggleBtn.appendChild(toggleText);
    toggleBtn.addEventListener('click', onExpandToggle);
    toggleWrap.appendChild(toggleBtn);
    wrap.appendChild(toggleWrap);
  }

  container.appendChild(wrap);
}
