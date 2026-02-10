/**
 * Chain Path Diagram Component
 * Inline visualization of where a chain edge sits in the full supply chain.
 * Shows aligned positions with status-colored circles and connecting lines.
 *
 * @module components/chainPathDiagram
 */

// ── Status maps ──────────────────────────────────────────────────────────

const STATUS_LINE_COLOR = {
  VALID: '#10b981',
  ISSUE: '#ef4444',
  WARNING: '#f97316',
  UNVERIFIED: '#9ca3af',
};

const STATUS_CSS = {
  VALID: 'valid',
  ISSUE: 'issue',
  WARNING: 'warning',
  UNVERIFIED: 'unverified',
};

// ── Helpers ──────────────────────────────────────────────────────────────

function truncateDomain(domain, maxLen = 14) {
  if (domain.length <= maxLen) return domain;
  const clean = domain.replace(/^www\./, '');
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 1) + '\u2026';
}

function statusIconSvg(status) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('chain-path__status-icon', `chain-path__status-icon--${STATUS_CSS[status]}`);

  if (status === 'VALID') {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    c.setAttribute('d', 'M22 11.08V12a10 10 0 1 1-5.93-9.14');
    svg.appendChild(c);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    p.setAttribute('points', '22 4 12 14.01 9 11.01');
    svg.appendChild(p);
  } else if (status === 'ISSUE') {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '10');
    svg.appendChild(c);
    const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l1.setAttribute('x1', '15'); l1.setAttribute('y1', '9'); l1.setAttribute('x2', '9'); l1.setAttribute('y2', '15');
    svg.appendChild(l1);
    const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l2.setAttribute('x1', '9'); l2.setAttribute('y1', '9'); l2.setAttribute('x2', '15'); l2.setAttribute('y2', '15');
    svg.appendChild(l2);
  } else if (status === 'WARNING') {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z');
    svg.appendChild(p);
    const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l1.setAttribute('x1', '12'); l1.setAttribute('y1', '9'); l1.setAttribute('x2', '12'); l1.setAttribute('y2', '13');
    svg.appendChild(l1);
    const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l2.setAttribute('x1', '12'); l2.setAttribute('y1', '17'); l2.setAttribute('x2', '12.01'); l2.setAttribute('y2', '17');
    svg.appendChild(l2);
  } else {
    // UNVERIFIED: question circle
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '10');
    svg.appendChild(c);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3');
    svg.appendChild(p);
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', '12'); l.setAttribute('y1', '17'); l.setAttribute('x2', '12.01'); l.setAttribute('y2', '17');
    svg.appendChild(l);
  }

  return svg;
}

// ── Build chain entity positions ─────────────────────────────────────────

function buildEntities(chainEdge, rootDomain, nodes, maxHop, allEdges) {
  const edge = chainEdge.edge;
  const hop = chainEdge.hop;
  const fromNode = chainEdge.fromNode ?? nodes.get(edge.from);
  const toNode = chainEdge.toNode ?? nodes.get(edge.to);
  const fromDomain = fromNode?.domain ?? edge.from;
  const toDomain = toNode?.domain ?? edge.to;

  const totalPositions = maxHop + 1;
  const result = [];

  // Leading status patterns
  const LEADING_STATUS_PATTERNS = {
    3: ['VALID'],
    4: ['VALID', 'VALID'],
    5: ['VALID', 'VALID', 'VALID'],
  };
  const leadingStatuses = LEADING_STATUS_PATTERNS[hop] ?? [];

  function findNodeByDomain(domain) {
    for (const [, node] of nodes) {
      if (node.domain === domain) return node;
    }
    return undefined;
  }

  if (hop === 1) {
    result.push({
      domain: fromDomain,
      type: fromNode?.type ?? 'PUBLISHER',
      sellerId: fromNode?.sellerId,
      isFocusedFrom: true, isFocusedTo: false, isTrailing: false,
    });
    result.push({
      domain: toDomain,
      type: toNode?.type ?? 'SSP',
      sellerId: edge.sellerId ?? toNode?.sellerId,
      isFocusedFrom: false, isFocusedTo: true, isTrailing: false,
    });
  } else if (hop === 2) {
    result.push({
      domain: rootDomain, type: 'PUBLISHER',
      isFocusedFrom: false, isFocusedTo: false, isTrailing: false,
    });
    result.push({
      domain: fromDomain, type: fromNode?.type ?? 'SSP',
      sellerId: fromNode?.sellerId,
      isFocusedFrom: true, isFocusedTo: false, isTrailing: false,
    });
    result.push({
      domain: toDomain, type: toNode?.type ?? 'INTERMEDIARY',
      sellerId: edge.sellerId ?? toNode?.sellerId,
      isFocusedFrom: false, isFocusedTo: true, isTrailing: false,
    });
  } else {
    // Position 1: rootDomain
    result.push({
      domain: rootDomain, type: 'PUBLISHER',
      isFocusedFrom: false, isFocusedTo: false, isTrailing: false,
    });

    const intermediaryCount = hop - 2;
    if (edge.intermediaryPath && edge.intermediaryPath.length > 0) {
      for (let i = 0; i < edge.intermediaryPath.length && i < intermediaryCount; i++) {
        const intDomain = edge.intermediaryPath[i];
        const intNode = findNodeByDomain(intDomain);
        result.push({
          domain: intDomain,
          type: intNode?.type ?? (i === 0 ? 'SSP' : 'INTERMEDIARY'),
          sellerId: intNode?.sellerId,
          isFocusedFrom: false, isFocusedTo: false, isTrailing: false,
          inboundStatus: leadingStatuses[i] ?? 'VALID',
        });
      }
      for (let i = edge.intermediaryPath.length; i < intermediaryCount; i++) {
        result.push({
          domain: 'Intermediary', type: 'INTERMEDIARY',
          isFocusedFrom: false, isFocusedTo: false, isTrailing: false,
          inboundStatus: leadingStatuses[i] ?? 'VALID',
        });
      }
    } else {
      for (let i = 0; i < intermediaryCount; i++) {
        result.push({
          domain: i === 0 ? 'SSP' : 'Intermediary',
          type: i === 0 ? 'SSP' : 'INTERMEDIARY',
          isFocusedFrom: false, isFocusedTo: false, isTrailing: false,
          inboundStatus: leadingStatuses[i] ?? 'VALID',
        });
      }
    }

    // Focused from/to
    result.push({
      domain: fromDomain, type: fromNode?.type ?? 'INTERMEDIARY',
      sellerId: fromNode?.sellerId,
      isFocusedFrom: true, isFocusedTo: false, isTrailing: false,
    });
    result.push({
      domain: toDomain, type: toNode?.type ?? 'INTERMEDIARY',
      sellerId: edge.sellerId ?? toNode?.sellerId,
      isFocusedFrom: false, isFocusedTo: true, isTrailing: false,
    });
  }

  // Trailing positions
  const MOCK_CHAINS = {
    'google.com': [
      { domain: 'admanager.google.com', type: 'INTERMEDIARY', sellerId: 'gam-001', status: 'VALID' },
      { domain: 'doubleclick.net', type: 'INTERMEDIARY', sellerId: 'dc-4421', status: 'VALID' },
      { domain: 'adsense.google.com', type: 'INTERMEDIARY', sellerId: 'as-1192', status: 'VALID' },
      { domain: 'admob.com', type: 'INTERMEDIARY', sellerId: 'mob-338', status: 'VALID' },
    ],
    'openx.com': [
      { domain: 'defusion.com', type: 'INTERMEDIARY', sellerId: 'def-712', status: 'ISSUE' },
      { domain: 'seedtag.com', type: 'INTERMEDIARY', sellerId: 'st-0091', status: 'VALID' },
      { domain: 'mediagrid.com', type: 'INTERMEDIARY', sellerId: 'mg-445', status: 'WARNING' },
      { domain: 'adtelligent.com', type: 'INTERMEDIARY', sellerId: 'at-223', status: 'VALID' },
    ],
    'appnexus.com': [
      { domain: 'yieldmo.com', type: 'INTERMEDIARY', sellerId: 'ym-8901', status: 'VALID' },
      { domain: 'prebid.org', type: 'INTERMEDIARY', sellerId: 'pb-002', status: 'VALID' },
      { domain: 'contextweb.com', type: 'INTERMEDIARY', sellerId: 'cw-556', status: 'ISSUE' },
      { domain: 'lkqd.com', type: 'INTERMEDIARY', sellerId: 'lk-119', status: 'VALID' },
    ],
    'pubmatic.com': [
      { domain: 'bidswitch.com', type: 'INTERMEDIARY', sellerId: 'bs-3341', status: 'VALID' },
      { domain: 'connatix.com', type: 'INTERMEDIARY', sellerId: 'cn-089', status: 'WARNING' },
      { domain: 'outbrain.com', type: 'INTERMEDIARY', sellerId: 'ob-772', status: 'VALID' },
      { domain: 'sonobi.com', type: 'INTERMEDIARY', sellerId: 'sn-414', status: 'VALID' },
    ],
  };

  const DEFAULT_CHAIN = [
    { domain: 'intermediary-a.com', type: 'INTERMEDIARY', sellerId: 'ia-001', status: 'VALID' },
    { domain: 'intermediary-b.com', type: 'INTERMEDIARY', sellerId: 'ib-002', status: 'ISSUE' },
    { domain: 'intermediary-c.com', type: 'INTERMEDIARY', sellerId: 'ic-003', status: 'VALID' },
    { domain: 'intermediary-d.com', type: 'INTERMEDIARY', sellerId: 'id-004', status: 'WARNING' },
  ];

  const knownCount = result.length;
  const mockChain = MOCK_CHAINS[toDomain] ?? DEFAULT_CHAIN;

  for (let i = knownCount; i < totalPositions; i++) {
    const mockIdx = i - knownCount;
    if (mockIdx < mockChain.length) {
      const mock = mockChain[mockIdx];
      result.push({
        domain: mock.domain, type: mock.type, sellerId: mock.sellerId,
        isFocusedFrom: false, isFocusedTo: false, isTrailing: true,
        inboundStatus: mock.status,
      });
    } else {
      result.push({
        domain: '', type: '',
        isFocusedFrom: false, isFocusedTo: false, isTrailing: true,
      });
    }
  }

  return result;
}

// ── Tooltip management ───────────────────────────────────────────────────

let tooltipEl = null;

function showTooltip(target, entity) {
  if (!tooltipEl) {
    tooltipEl = document.createElement('div');
    tooltipEl.className = 'chain-path__tooltip';
    document.body.appendChild(tooltipEl);
  }

  tooltipEl.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'chain-path__tooltip-domain';
  d.textContent = entity.domain;
  tooltipEl.appendChild(d);

  const t = document.createElement('div');
  t.className = 'chain-path__tooltip-type';
  t.textContent = entity.type;
  tooltipEl.appendChild(t);

  if (entity.sellerId) {
    const s = document.createElement('div');
    s.className = 'chain-path__tooltip-id';
    s.textContent = `ID: ${entity.sellerId}`;
    tooltipEl.appendChild(s);
  }

  const rect = target.getBoundingClientRect();
  tooltipEl.style.left = `${rect.left + rect.width / 2}px`;
  tooltipEl.style.top = `${rect.top - 8}px`;
  tooltipEl.style.display = 'block';
}

function hideTooltip() {
  if (tooltipEl) tooltipEl.style.display = 'none';
}

// ── Main render ──────────────────────────────────────────────────────────

/**
 * Render a chain path diagram.
 *
 * @param {HTMLElement} container - Target element
 * @param {Object} opts
 * @param {Object} opts.chainEdge - ChainEdge object
 * @param {string} opts.rootDomain
 * @param {Map} opts.nodes - Map<NodeId, SupplyNode>
 * @param {number} opts.maxHop
 * @param {Object[]} opts.allEdges - All ChainEdge objects
 * @returns {HTMLElement} The diagram element
 */
export function renderChainPathDiagram(container, opts) {
  const { chainEdge, rootDomain, nodes, maxHop, allEdges } = opts;
  const edge = chainEdge.edge;
  const status = edge.status;

  const entities = buildEntities(chainEdge, rootDomain, nodes, maxHop, allEdges);
  const focusFromIdx = entities.findIndex(e => e.isFocusedFrom);

  const wrap = document.createElement('div');
  wrap.className = 'chain-path';

  for (let idx = 0; idx < entities.length; idx++) {
    const entity = entities[idx];
    const isFocused = entity.isFocusedFrom || entity.isFocusedTo;
    const isConnectionToFocus = idx === focusFromIdx;
    const hasData = entity.domain !== '';

    const entityWrap = document.createElement('div');
    entityWrap.className = 'chain-path__entity';

    // Circle
    if (entity.isTrailing) {
      if (hasData) {
        const circle = document.createElement('div');
        const statusCss = entity.inboundStatus ? STATUS_CSS[entity.inboundStatus] : '';
        circle.className = `chain-path__circle chain-path__circle--compact${statusCss ? ' chain-path__circle--' + statusCss : ''}`;
        const num = document.createElement('span');
        num.className = 'chain-path__circle-num';
        num.textContent = idx + 1;
        circle.appendChild(num);
        circle.addEventListener('mouseenter', () => showTooltip(circle, entity));
        circle.addEventListener('mouseleave', hideTooltip);
        entityWrap.appendChild(circle);
      } else {
        const circle = document.createElement('div');
        circle.className = 'chain-path__circle chain-path__circle--empty';
        const num = document.createElement('span');
        num.className = 'chain-path__circle-num';
        num.textContent = idx + 1;
        circle.appendChild(num);
        entityWrap.appendChild(circle);
      }
    } else if (isFocused) {
      // Expanded node with label
      const expanded = document.createElement('div');
      expanded.className = 'chain-path__expanded';

      const circle = document.createElement('div');
      circle.className = `chain-path__circle chain-path__circle--focused chain-path__circle--${STATUS_CSS[status]}`;
      const num = document.createElement('span');
      num.className = 'chain-path__circle-num';
      num.textContent = idx + 1;
      circle.appendChild(num);
      expanded.appendChild(circle);

      const label = document.createElement('span');
      label.className = 'chain-path__domain-label';
      label.textContent = truncateDomain(entity.domain);
      label.title = entity.domain;
      expanded.appendChild(label);

      expanded.addEventListener('mouseenter', () => showTooltip(expanded, entity));
      expanded.addEventListener('mouseleave', hideTooltip);
      entityWrap.appendChild(expanded);
    } else {
      // Compact circle
      const circle = document.createElement('div');
      const statusCss = entity.inboundStatus ? STATUS_CSS[entity.inboundStatus] : '';
      circle.className = `chain-path__circle chain-path__circle--compact${statusCss ? ' chain-path__circle--' + statusCss : ''}`;
      const num = document.createElement('span');
      num.className = 'chain-path__circle-num';
      num.textContent = idx + 1;
      circle.appendChild(num);
      circle.addEventListener('mouseenter', () => showTooltip(circle, entity));
      circle.addEventListener('mouseleave', hideTooltip);
      entityWrap.appendChild(circle);
    }

    // Connecting line (except after last)
    if (idx < entities.length - 1) {
      const connector = document.createElement('div');
      connector.className = 'chain-path__connector';

      if (isConnectionToFocus) {
        // Focused connection: colored line + status icon + colored line
        const line1 = document.createElement('div');
        line1.className = `chain-path__line chain-path__line--${STATUS_CSS[status]}`;
        connector.appendChild(line1);

        connector.appendChild(statusIconSvg(status));

        const line2 = document.createElement('div');
        line2.className = `chain-path__line chain-path__line--${STATUS_CSS[status]}`;
        connector.appendChild(line2);
      } else {
        const nextEntity = entities[idx + 1];
        if (nextEntity?.inboundStatus) {
          const line = document.createElement('div');
          line.className = 'chain-path__line chain-path__line--status';
          line.style.backgroundColor = STATUS_LINE_COLOR[nextEntity.inboundStatus];
          connector.appendChild(line);
        } else if (entity.isTrailing || nextEntity?.isTrailing) {
          const line = document.createElement('div');
          line.className = 'chain-path__line chain-path__line--dashed';
          connector.appendChild(line);
        } else {
          const line = document.createElement('div');
          line.className = 'chain-path__line chain-path__line--gray';
          connector.appendChild(line);
        }
      }

      entityWrap.appendChild(connector);
    }

    wrap.appendChild(entityWrap);
  }

  container.innerHTML = '';
  container.appendChild(wrap);
  return wrap;
}
