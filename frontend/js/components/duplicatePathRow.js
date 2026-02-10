/**
 * Duplicate Path Row Component
 * Expandable row showing a duplicate entity with multiple paths.
 *
 * @module components/duplicatePathRow
 */

/**
 * SVG icon helpers (inline, no external deps).
 */
const CHEVRON_RIGHT_SVG = `<svg class="duplicate-row__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;

const ALERT_TRIANGLE_SVG = `<svg class="duplicate-row__fault-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

const ARROW_RIGHT_SVG = `<svg class="path-row__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;

const ARROW_LEFT_SVG = `<svg class="path-row__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`;

/**
 * Get seller ID CSS class based on break type.
 * @param {string} [breakType]
 * @returns {{ className: string, title: string }}
 */
function getSellerIdStyle(breakType) {
  if (!breakType || breakType === 'VALID') {
    return { className: 'path-row__seller-id--valid', title: 'Valid authorization' };
  }
  if (breakType === 'MISSING_IN_SELLERS_JSON' || breakType === 'MISSING_IN_ADS_TXT' || breakType === 'CHAIN_BROKEN') {
    return { className: 'path-row__seller-id--issue', title: `Issue: ${breakType.replace(/_/g, ' ').toLowerCase()}` };
  }
  if (breakType === 'CONFIDENTIAL') {
    return { className: 'path-row__seller-id--confidential', title: 'Confidential: seller identity intentionally hidden' };
  }
  if (breakType === 'RELATIONSHIP_MISMATCH' || breakType === 'DOMAIN_MISMATCH') {
    return { className: 'path-row__seller-id--warning', title: `Warning: ${breakType.replace(/_/g, ' ').toLowerCase()}` };
  }
  if (breakType === 'SELLERS_JSON_UNAVAILABLE') {
    return { className: 'path-row__seller-id--unverified', title: 'Unverified: sellers.json unavailable' };
  }
  return { className: 'path-row__seller-id--valid', title: 'Unknown status' };
}

/**
 * Render a single path visualization row.
 * @param {import('../types/constants.js').DuplicatePath} path
 * @param {string} duplicateDomain
 * @param {boolean} isShort
 * @param {boolean} isSspMode
 * @returns {HTMLElement}
 */
function renderPathRow(path, duplicateDomain, isShort, isSspMode) {
  const nodes = path.pathNodes || path.pathDomains.map(d => ({ domain: d }));

  const row = document.createElement('div');
  row.className = 'path-row';

  const chain = document.createElement('div');
  chain.className = 'path-row__chain';

  nodes.forEach((node, nodeIndex) => {
    const isDuplicateNode = node.domain.toLowerCase() === duplicateDomain.toLowerCase();
    const isLastNode = nodeIndex === nodes.length - 1;
    const isFirstNode = nodeIndex === 0;
    const prevNode = nodeIndex > 0 ? nodes[nodeIndex - 1] : null;
    const incomingSellerId = prevNode?.sellerId;
    const prevBreakType = prevNode?.breakType;

    const nodeWrap = document.createElement('div');
    nodeWrap.className = 'path-row__node';

    // Seller ID badge (from previous node)
    if (!isFirstNode && incomingSellerId) {
      const style = getSellerIdStyle(prevBreakType);
      const sellerBadge = document.createElement('span');
      sellerBadge.className = `path-row__seller-id ${style.className}`;
      sellerBadge.title = `Seller ID: ${incomingSellerId} - ${style.title}`;
      sellerBadge.textContent = incomingSellerId.length > 12
        ? incomingSellerId.slice(0, 10) + '...'
        : incomingSellerId;
      nodeWrap.appendChild(sellerBadge);
    }

    // Node chip
    const chip = document.createElement('span');
    let chipClass = 'path-row__node-chip';
    if (isDuplicateNode) {
      chipClass += ' path-row__node-chip--duplicate';
    } else if (isFirstNode) {
      chipClass += ' path-row__node-chip--source';
    } else {
      chipClass += ' path-row__node-chip--intermediate';
    }
    chip.className = chipClass;
    chip.title = node.domain;
    chip.textContent = isDuplicateNode ? `[${node.domain}]` : node.domain;
    nodeWrap.appendChild(chip);

    // seller_type=BOTH badge
    if (node.sellerType === 'BOTH') {
      const bothBadge = document.createElement('span');
      bothBadge.className = 'path-row__seller-type-both';
      bothBadge.title = 'Dual-role: sells both owned and third-party inventory';
      bothBadge.textContent = 'BOTH';
      nodeWrap.appendChild(bothBadge);
    }

    // Relationship badge (first node only)
    if (isFirstNode && node.relationship) {
      const relBadge = document.createElement('span');
      relBadge.className = `path-row__relationship path-row__relationship--${node.relationship.toLowerCase()}`;
      relBadge.textContent = node.relationship;
      nodeWrap.appendChild(relBadge);
    }

    chain.appendChild(nodeWrap);

    // Arrow between nodes
    if (!isLastNode) {
      const arrowSpan = document.createElement('span');
      arrowSpan.innerHTML = isSspMode ? ARROW_LEFT_SVG : ARROW_RIGHT_SVG;
      chain.appendChild(arrowSpan.firstElementChild);
    }
  });

  row.appendChild(chain);

  // Hop count badge at end
  const hopBadge = document.createElement('span');
  hopBadge.className = 'path-row__hop-count';
  hopBadge.textContent = `${path.hopCount} hop${path.hopCount !== 1 ? 's' : ''}`;
  row.appendChild(hopBadge);

  return row;
}

/**
 * Group paths by hop count, sorted ascending.
 * @param {import('../types/constants.js').DuplicatePath[]} paths
 * @returns {Array<[number, import('../types/constants.js').DuplicatePath[]]>}
 */
function groupPathsByHops(paths) {
  const groups = new Map();
  for (const path of paths) {
    const hops = path.hopCount;
    if (!groups.has(hops)) groups.set(hops, []);
    groups.get(hops).push(path);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => a - b);
}

/**
 * Create a duplicate path row element.
 * @param {import('../types/constants.js').DuplicateEntity} duplicate
 * @param {boolean} [isSspMode=false]
 * @returns {HTMLElement}
 */
export function createDuplicatePathRow(duplicate, isSspMode = false) {
  const wrapper = document.createElement('div');
  wrapper.className = 'duplicate-row';

  // --- Header (always visible) ---
  const header = document.createElement('button');
  header.className = 'duplicate-row__header';

  // Chevron
  const chevronSpan = document.createElement('span');
  chevronSpan.innerHTML = CHEVRON_RIGHT_SVG;
  header.appendChild(chevronSpan.firstElementChild);

  // Severity dot
  const dot = document.createElement('span');
  dot.className = `duplicate-row__severity-dot duplicate-row__severity-dot--${duplicate.severity}`;
  header.appendChild(dot);

  // Entity name + domain
  const entity = document.createElement('div');
  entity.className = 'duplicate-row__entity';
  const nameSpan = document.createElement('span');
  nameSpan.className = 'duplicate-row__name';
  nameSpan.textContent = duplicate.name;
  entity.appendChild(nameSpan);
  if (duplicate.name !== duplicate.domain) {
    const domainLabel = document.createElement('span');
    domainLabel.className = 'duplicate-row__domain-label';
    domainLabel.textContent = duplicate.domain;
    entity.appendChild(domainLabel);
  }
  header.appendChild(entity);

  // Duplicate count badge
  const countBadge = document.createElement('span');
  countBadge.className = 'duplicate-row__count-badge';
  countBadge.textContent = `${duplicate.duplicateCount} paths`;
  header.appendChild(countBadge);

  // Spacer
  const spacer = document.createElement('span');
  spacer.className = 'duplicate-row__spacer';
  header.appendChild(spacer);

  wrapper.appendChild(header);

  // --- Expanded details ---
  const details = document.createElement('div');
  details.className = 'duplicate-row__details';

  const inner = document.createElement('div');
  inner.className = 'duplicate-row__details-inner';

  // Fault entity warning
  if (duplicate.faultEntity) {
    const fault = document.createElement('div');
    fault.className = 'duplicate-row__fault';

    const iconSpan = document.createElement('span');
    iconSpan.innerHTML = ALERT_TRIANGLE_SVG;
    fault.appendChild(iconSpan.firstElementChild);

    const faultBody = document.createElement('div');
    const faultTitle = document.createElement('p');
    faultTitle.className = 'duplicate-row__fault-title';
    faultTitle.innerHTML = `Divergence Point: <strong>${escapeHtml(duplicate.faultEntity.name)}</strong>`;
    faultBody.appendChild(faultTitle);

    const faultReason = document.createElement('p');
    faultReason.className = 'duplicate-row__fault-reason';
    faultReason.textContent = duplicate.faultEntity.reason;
    faultBody.appendChild(faultReason);

    fault.appendChild(faultBody);
    inner.appendChild(fault);
  }

  // Paths header
  const pathsLabel = document.createElement('h4');
  pathsLabel.className = 'duplicate-row__paths-header';
  pathsLabel.textContent = `All Paths (${duplicate.paths.length})`;
  inner.appendChild(pathsLabel);

  // Hop groups
  const hopGroupsContainer = document.createElement('div');
  hopGroupsContainer.className = 'duplicate-row__hop-groups';

  const hopGroups = groupPathsByHops(duplicate.paths);

  for (const [hopCount, paths] of hopGroups) {
    const isShort = hopCount === 1;
    const group = document.createElement('div');
    group.className = `duplicate-row__hop-group ${isShort ? 'duplicate-row__hop-group--short' : 'duplicate-row__hop-group--long'}`;

    // Group header
    const groupHeader = document.createElement('div');
    groupHeader.className = 'duplicate-row__hop-group-header';

    const hopBadge = document.createElement('span');
    hopBadge.className = 'duplicate-row__hop-badge';
    hopBadge.textContent = `${hopCount} Hop${hopCount !== 1 ? 's' : ''}`;
    groupHeader.appendChild(hopBadge);

    const pathCountSpan = document.createElement('span');
    pathCountSpan.className = 'duplicate-row__hop-group-count';
    pathCountSpan.textContent = `${paths.length} path${paths.length !== 1 ? 's' : ''}`;
    groupHeader.appendChild(pathCountSpan);

    if (isShort) {
      const shortestLabel = document.createElement('span');
      shortestLabel.className = 'duplicate-row__hop-group-label';
      shortestLabel.textContent = 'Shortest';
      groupHeader.appendChild(shortestLabel);
    }

    group.appendChild(groupHeader);

    // Paths in this group
    const pathsContainer = document.createElement('div');
    pathsContainer.className = 'duplicate-row__hop-group-paths';

    for (const path of paths) {
      pathsContainer.appendChild(renderPathRow(path, duplicate.domain, isShort, isSspMode));
    }

    group.appendChild(pathsContainer);
    hopGroupsContainer.appendChild(group);
  }

  inner.appendChild(hopGroupsContainer);
  details.appendChild(inner);
  wrapper.appendChild(details);

  // --- Toggle expand/collapse ---
  header.addEventListener('click', () => {
    wrapper.classList.toggle('duplicate-row--expanded');
  });

  return wrapper;
}

/**
 * Escape HTML special characters to prevent XSS.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
