/**
 * SSP Optimizer View
 * Renders the SSP optimizer / set-cover analysis view.
 * Vanilla JS port of SSPOptimizerView.tsx.
 *
 * @module views/sspOptimizer
 */

import {
  analyzeDemo,
  analyzePublishers,
  resetOptimizer,
  getOptimizerState,
  subscribeOptimizer,
} from '../state/sspOptimizerState.js';
import { downloadOptimizerResults } from '../utils/sspOptimizerExport.js';

const GOOGLE_DOMAINS = new Set(['google.com', 'doubleclick.net']);

const SORT_OPTIONS = [
  { id: 'most-direct', label: 'Most Direct', col: 'directCount', dir: 'desc' },
  { id: 'most-sites', label: 'Most Sites', col: 'totalPublishers', dir: 'desc' },
  { id: 'lowest-hop', label: 'Lowest Avg Hop', col: 'avgHop', dir: 'asc' },
  { id: 'name-asc', label: 'Name A-Z', col: 'ssp', dir: 'asc' },
];

// ── SVG icon helpers (inline, no deps) ────────────────────────────────

function iconTarget() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', '24');
  s.setAttribute('height', '24');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>';
  return s;
}

function iconUpload() {
  return svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>');
}

function iconTrash() {
  return svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>');
}

function iconDownload() {
  return svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>');
}

function iconAward() {
  return svgIcon('<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>');
}

function iconShield() {
  return svgIcon('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>');
}

function iconAlertTriangle() {
  return svgIcon('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>');
}

function iconChevronRight() {
  return svgIcon('<polyline points="9 18 15 12 9 6"/>');
}

function iconChevronDown() {
  return svgIcon('<polyline points="6 9 12 15 18 9"/>');
}

function svgIcon(innerSvg, size = 16) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = innerSvg;
  return s;
}

// ── Helpers ───────────────────────────────────────────────────────────

function el(tag, cls, children) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (typeof children === 'string') {
    e.textContent = children;
  } else if (Array.isArray(children)) {
    for (const c of children) {
      if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  } else if (children instanceof Node) {
    e.appendChild(children);
  }
  return e;
}

function elHtml(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
}

// ── View factory ──────────────────────────────────────────────────────

/**
 * Create the SSP Optimizer view.
 * @returns {{ element: HTMLElement, destroy(): void }}
 */
/**
 * Initialize the SSP Optimizer view inside a container element.
 * @param {HTMLElement} container
 */
export function initSSPOptimizerView(container) {
  const view = createSSPOptimizerView();
  container.appendChild(view.element);
}

/**
 * Create the SSP Optimizer view.
 * @returns {{ element: HTMLElement, destroy(): void }}
 */
export function createSSPOptimizerView() {
  const root = el('div', 'ssp-optimizer');
  const unsubs = [];

  // ── Local UI state ──────────────────────────────────────────────
  let showUpload = false;
  let textInput = '';
  let activeSortId = 'most-direct';
  let tableSortCol = 'directCount';
  let tableSortDir = 'desc';
  let expandedRows = new Set();
  let currentPage = 0;
  const PAGE_SIZE = 25;

  // ── Header ──────────────────────────────────────────────────────

  function renderHeader() {
    const state = getOptimizerState();
    const isLoading = state.status === 'loading';

    const header = el('div', 'ssp-optimizer__header');

    // Title row
    const titleRow = el('div', 'ssp-optimizer__header-row');

    const titleInfo = el('div', '');
    const title = el('h2', 'ssp-optimizer__title');
    const tIcon = iconTarget();
    tIcon.classList.add('ssp-optimizer__title-icon');
    title.appendChild(tIcon);
    title.appendChild(document.createTextNode(' SSP Optimizer'));
    titleInfo.appendChild(title);

    const subtitle = el('p', 'ssp-optimizer__subtitle',
      'Find the optimal SSPs to reach your target publishers with the shortest supply path');
    titleInfo.appendChild(subtitle);
    titleRow.appendChild(titleInfo);

    // Header actions
    const actions = el('div', 'ssp-optimizer__header-actions');

    const uploadBtn = el('button', 'btn btn-secondary btn-sm');
    uploadBtn.appendChild(iconUpload());
    uploadBtn.appendChild(document.createTextNode(' Analyze Your Publishers'));
    uploadBtn.addEventListener('click', () => {
      showUpload = !showUpload;
      fullRender();
    });
    actions.appendChild(uploadBtn);

    if (state.result) {
      const clearBtn = el('button', 'btn btn-secondary btn-sm');
      clearBtn.appendChild(iconTrash());
      clearBtn.appendChild(document.createTextNode(' Clear'));
      clearBtn.addEventListener('click', () => {
        resetOptimizer();
        textInput = '';
        showUpload = false;
        expandedRows.clear();
        currentPage = 0;
        fullRender();
      });
      actions.appendChild(clearBtn);
    }

    titleRow.appendChild(actions);
    header.appendChild(titleRow);

    // Upload panel
    if (showUpload) {
      const panel = el('div', 'ssp-optimizer__upload-panel');

      const textarea = document.createElement('textarea');
      textarea.className = 'ssp-optimizer__textarea';
      textarea.value = textInput;
      textarea.placeholder = 'Paste publisher domains, one per line:\ncnn.com\nnytimes.com\nwashingtonpost.com';
      textarea.disabled = isLoading;
      textarea.addEventListener('input', (e) => {
        textInput = e.target.value;
      });
      panel.appendChild(textarea);

      const uploadActions = el('div', 'ssp-optimizer__upload-actions');

      const analyzeBtn = el('button', 'btn btn-primary btn-sm');
      analyzeBtn.disabled = isLoading || !textInput.trim();
      if (isLoading) {
        const spinner = el('span', 'spinner');
        spinner.style.width = '1rem';
        spinner.style.height = '1rem';
        analyzeBtn.appendChild(spinner);
        analyzeBtn.appendChild(document.createTextNode(' Analyzing...'));
      } else {
        analyzeBtn.textContent = 'Analyze';
      }
      analyzeBtn.addEventListener('click', () => {
        const domains = textInput
          .split(/[\r\n,]+/)
          .map((d) => d.trim())
          .filter(Boolean);
        if (domains.length > 0) {
          analyzePublishers(domains);
        }
      });
      uploadActions.appendChild(analyzeBtn);

      // File upload
      const fileLabel = document.createElement('label');
      fileLabel.className = 'ssp-optimizer__file-label' + (isLoading ? ' ssp-optimizer__file-label--disabled' : '');
      fileLabel.appendChild(iconUpload());
      fileLabel.appendChild(document.createTextNode(' Upload .txt/.csv'));

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.txt,.csv';
      fileInput.className = 'ssp-optimizer__file-input';
      fileInput.disabled = isLoading;
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const text = ev.target.result;
          const domains = text
            .split(/[\r\n,]+/)
            .map((d) => d.trim())
            .filter(Boolean)
            .slice(0, 10000);
          if (domains.length > 0) analyzePublishers(domains);
        };
        reader.readAsText(file);
        fileInput.value = '';
      });
      fileLabel.appendChild(fileInput);
      uploadActions.appendChild(fileLabel);

      panel.appendChild(uploadActions);
      header.appendChild(panel);
    }

    // Progress bar
    if (isLoading && state.progress && state.progress.total > 1) {
      const prog = el('div', 'ssp-optimizer__progress');

      const info = el('div', 'ssp-optimizer__progress-info');
      info.appendChild(el('span', '', `Fetching ${state.progress.currentDomain}...`));
      info.appendChild(el('span', '', `${state.progress.completed} / ${state.progress.total}`));
      prog.appendChild(info);

      const bar = el('div', 'ssp-optimizer__progress-bar');
      const fill = el('div', 'ssp-optimizer__progress-fill');
      fill.style.width = `${(state.progress.completed / state.progress.total) * 100}%`;
      bar.appendChild(fill);
      prog.appendChild(bar);

      header.appendChild(prog);
    }

    // Sort buttons (only when we have results)
    if (state.result) {
      const sortBar = el('div', 'ssp-optimizer__sort-bar');
      for (const opt of SORT_OPTIONS) {
        const btn = el('button',
          'ssp-optimizer__sort-btn' + (activeSortId === opt.id ? ' ssp-optimizer__sort-btn--active' : ''),
          opt.label);
        btn.addEventListener('click', () => {
          activeSortId = opt.id;
          tableSortCol = opt.col;
          tableSortDir = opt.dir;
          currentPage = 0;
          expandedRows.clear();
          fullRender();
        });
        sortBar.appendChild(btn);
      }
      header.appendChild(sortBar);
    }

    return header;
  }

  // ── Content: results or loading ─────────────────────────────────

  function renderContent() {
    const state = getOptimizerState();
    const content = el('div', 'ssp-optimizer__content');

    // Loading state (no result yet)
    if (state.status === 'loading' && !state.result) {
      const loading = el('div', 'ssp-optimizer__loading');
      loading.appendChild(el('span', 'spinner'));
      loading.appendChild(document.createTextNode('Analyzing publisher supply chains...'));
      content.appendChild(loading);
      return content;
    }

    // Error
    if (state.error) {
      content.appendChild(el('div', 'ssp-optimizer__error', state.error));
    }

    // No results
    if (!state.result) {
      return content;
    }

    const result = state.result;
    const sections = el('div', 'ssp-optimizer__sections');

    // ── Summary ──
    sections.appendChild(renderSummary(result));

    // ── Uncoverable ──
    if (result.uncoverable && result.uncoverable.length > 0) {
      sections.appendChild(renderUncoverable(result.uncoverable));
    }

    // ── Recommendations ──
    if (result.recommendations && result.recommendations.length > 0) {
      sections.appendChild(renderRecommendations(result));
    }

    // ── Full SSP table ──
    const tableData = (result.rankings || []).filter((r) => !GOOGLE_DOMAINS.has(r.ssp));
    if (tableData.length > 0) {
      sections.appendChild(renderSSPTable(tableData, result));
    }

    content.appendChild(sections);
    return content;
  }

  // ── Summary section ─────────────────────────────────────────────

  function renderSummary(result) {
    const topDirectSSP = result.rankings.find((r) => !GOOGLE_DOMAINS.has(r.ssp)) || result.rankings[0];

    const summary = el('div', 'ssp-optimizer__summary');
    const row = el('div', 'ssp-optimizer__summary-row');

    row.appendChild(summaryItem('Publishers analyzed:', String(result.publisherCount)));
    row.appendChild(el('div', 'ssp-optimizer__summary-divider'));
    row.appendChild(summaryItem('SSPs found:', String(result.sspCount)));

    if (topDirectSSP) {
      row.appendChild(el('div', 'ssp-optimizer__summary-divider'));
      let topText = `${topDirectSSP.ssp} covers ${topDirectSSP.coveragePct}%`;
      if (topDirectSSP.directCount === topDirectSSP.totalPublishers) {
        topText += ' DIRECT';
      }
      row.appendChild(summaryItem('Top SSP:', topText));
    }

    summary.appendChild(row);
    return summary;
  }

  function summaryItem(label, value) {
    const item = el('div', 'ssp-optimizer__summary-item');
    item.appendChild(el('span', 'ssp-optimizer__summary-label', label));
    item.appendChild(el('span', 'ssp-optimizer__summary-value', value));
    return item;
  }

  // ── Uncoverable publishers ──────────────────────────────────────

  function renderUncoverable(uncoverable) {
    const wrap = el('div', 'ssp-optimizer__uncoverable');

    const header = el('div', 'ssp-optimizer__uncoverable-header');
    header.appendChild(iconAlertTriangle());
    header.appendChild(el('span', 'ssp-optimizer__uncoverable-title',
      `${uncoverable.length} Uncoverable Publisher${uncoverable.length !== 1 ? 's' : ''}`));
    header.appendChild(el('span', 'ssp-optimizer__uncoverable-note', ' \u2014 excluded from analysis'));
    wrap.appendChild(header);

    const list = el('div', 'ssp-optimizer__uncoverable-list');
    for (const pub of uncoverable) {
      const item = el('div', 'ssp-optimizer__uncoverable-item');
      item.appendChild(el('span', 'ssp-optimizer__uncoverable-domain', pub.domain));

      const reasonLabel = pub.reason === 'no-ads-txt' ? 'No ads.txt'
        : pub.reason === 'fetch-error' ? 'Fetch failed'
        : pub.reason === 'parse-error' ? 'Parse error'
        : 'Empty file';
      const reasonCls = 'ssp-optimizer__uncoverable-reason ssp-optimizer__uncoverable-reason--' + pub.reason;
      item.appendChild(el('span', reasonCls, reasonLabel));

      if (pub.detail) {
        item.appendChild(el('span', 'ssp-optimizer__uncoverable-detail', pub.detail));
      }
      list.appendChild(item);
    }
    wrap.appendChild(list);
    return wrap;
  }

  // ── Recommended combination ─────────────────────────────────────

  function renderRecommendations(result) {
    const wrap = el('div', 'ssp-optimizer__recommendations');

    const header = el('div', 'ssp-optimizer__recommendations-header');
    header.appendChild(iconAward());
    header.appendChild(el('span', 'ssp-optimizer__recommendations-title', 'Recommended SSP Combination'));
    wrap.appendChild(header);

    const recs = result.recommendations
      .filter((r) => !GOOGLE_DOMAINS.has(r.ssp))
      .slice(0, 10);

    for (let idx = 0; idx < recs.length; idx++) {
      const rec = recs[idx];
      const item = el('div', 'ssp-optimizer__rec-item');

      // Rank number
      item.appendChild(el('div', 'ssp-optimizer__rec-rank', String(idx + 1)));

      // Info
      const info = el('div', 'ssp-optimizer__rec-info');
      const nameRow = el('div', 'ssp-optimizer__rec-name-row');
      nameRow.appendChild(el('span', 'ssp-optimizer__rec-name', rec.ssp));

      if (idx === 0) {
        const badge = el('span', 'ssp-optimizer__rec-primary-badge');
        badge.appendChild(iconShield());
        badge.appendChild(document.createTextNode(' Primary'));
        nameRow.appendChild(badge);
      }
      info.appendChild(nameRow);

      let detailText;
      if (rec.newlyCovered > 0) {
        detailText = `+${rec.newlyCovered} new site${rec.newlyCovered !== 1 ? 's' : ''} (${rec.directCount} DIRECT${rec.resellerCount > 0 ? `, ${rec.resellerCount} RESELLER` : ''})`;
      } else {
        detailText = 'Redundancy: all sites already covered';
      }
      info.appendChild(el('div', 'ssp-optimizer__rec-detail', detailText));
      item.appendChild(info);

      // Stats
      const stats = el('div', 'ssp-optimizer__rec-stats');
      stats.appendChild(el('div', 'ssp-optimizer__rec-pct', `${rec.cumulativePct}%`));
      stats.appendChild(el('div', 'ssp-optimizer__rec-count', `${rec.cumulativeCoverage}/${result.publisherCount} sites`));
      item.appendChild(stats);

      // Bar
      const barWrap = el('div', 'ssp-optimizer__rec-bar-wrap');
      const bar = el('div', 'ssp-optimizer__rec-bar');
      const fill = el('div', 'ssp-optimizer__rec-bar-fill');
      fill.style.width = `${Math.min(rec.cumulativePct, 100)}%`;
      bar.appendChild(fill);
      barWrap.appendChild(bar);
      item.appendChild(barWrap);

      wrap.appendChild(item);
    }

    return wrap;
  }

  // ── Full SSP ranking table ──────────────────────────────────────

  function renderSSPTable(tableData, result) {
    const section = el('div', 'ssp-optimizer__table-section');

    // Export button toolbar
    const toolbar = el('div', 'ssp-optimizer__table-toolbar');
    const exportBtn = el('button', 'ssp-optimizer__export-btn');
    exportBtn.appendChild(iconDownload());
    exportBtn.appendChild(document.createTextNode(' Export All'));
    exportBtn.addEventListener('click', () => {
      downloadOptimizerResults(result);
    });
    toolbar.appendChild(exportBtn);
    section.appendChild(toolbar);

    // Sort data
    const sorted = sortTableData(tableData);

    // Paginate
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    if (currentPage >= totalPages) currentPage = 0;
    const pageRows = sorted.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

    // Table wrapper
    const wrap = el('div', 'ssp-optimizer__table-wrap');

    const table = document.createElement('table');
    table.className = 'ssp-optimizer__ranking-table';

    // Thead
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');

    const cols = [
      { id: '_expand', label: '', sortable: false, width: 40 },
      { id: 'ssp', label: 'SSP', sortable: true },
      { id: 'totalPublishers', label: 'Sites', sortable: true },
      { id: 'directCount', label: 'DIRECT', sortable: true },
      { id: 'resellerCount', label: 'RESELLER', sortable: true },
      { id: 'avgHop', label: 'Avg Hop', sortable: true },
      { id: 'coveragePct', label: 'Coverage', sortable: true },
    ];

    for (const col of cols) {
      const th = document.createElement('th');
      if (col.width) th.style.width = `${col.width}px`;

      if (col.sortable) {
        th.textContent = col.label;
        const arrow = document.createElement('span');
        if (tableSortCol === col.id) {
          arrow.className = 'sort-arrow sort-arrow--active';
          arrow.textContent = tableSortDir === 'asc' ? ' \u25B2' : ' \u25BC';
        } else {
          arrow.className = 'sort-arrow';
          arrow.textContent = ' \u25B2';
        }
        th.appendChild(arrow);
        th.addEventListener('click', () => {
          if (tableSortCol === col.id) {
            tableSortDir = tableSortDir === 'asc' ? 'desc' : 'asc';
          } else {
            tableSortCol = col.id;
            tableSortDir = col.id === 'ssp' ? 'asc' : 'desc';
          }
          currentPage = 0;
          expandedRows.clear();
          fullRender();
        });
      }
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Tbody
    const tbody = document.createElement('tbody');
    const globalStart = currentPage * PAGE_SIZE;

    pageRows.forEach((ranking, localIdx) => {
      const globalIdx = globalStart + localIdx;
      const isExpanded = expandedRows.has(ranking.ssp);

      const tr = document.createElement('tr');
      if (isExpanded) tr.classList.add('ssp-optimizer__row--expanded');
      tr.addEventListener('click', () => {
        if (expandedRows.has(ranking.ssp)) {
          expandedRows.delete(ranking.ssp);
        } else {
          expandedRows.add(ranking.ssp);
        }
        fullRender();
      });

      // Expand icon
      const tdExp = document.createElement('td');
      tdExp.style.width = '40px';
      const chevron = isExpanded ? iconChevronDown() : iconChevronRight();
      chevron.style.color = 'var(--neutral-400)';
      tdExp.appendChild(chevron);
      tr.appendChild(tdExp);

      // SSP name
      const tdSsp = document.createElement('td');
      tdSsp.className = 'cell-ssp';
      tdSsp.textContent = ranking.ssp;
      tr.appendChild(tdSsp);

      // Sites
      const tdSites = document.createElement('td');
      tdSites.className = 'cell-sites';
      tdSites.textContent = String(ranking.totalPublishers);
      tr.appendChild(tdSites);

      // DIRECT
      const tdDirect = document.createElement('td');
      tdDirect.className = 'cell-direct';
      tdDirect.textContent = String(ranking.directCount);
      tr.appendChild(tdDirect);

      // RESELLER
      const tdReseller = document.createElement('td');
      tdReseller.className = 'cell-reseller';
      tdReseller.textContent = String(ranking.resellerCount);
      tr.appendChild(tdReseller);

      // Avg Hop
      const tdHop = document.createElement('td');
      tdHop.className = 'cell-hop';
      tdHop.textContent = ranking.avgHop.toFixed(2);
      tr.appendChild(tdHop);

      // Coverage
      const tdCov = document.createElement('td');
      const covCell = el('div', 'ssp-optimizer__coverage-cell');
      const covBar = el('div', 'ssp-optimizer__coverage-bar');
      const covFill = el('div', 'ssp-optimizer__coverage-fill');
      covFill.style.width = `${Math.min(ranking.coveragePct, 100)}%`;
      covBar.appendChild(covFill);
      covCell.appendChild(covBar);
      covCell.appendChild(el('span', 'ssp-optimizer__coverage-pct', `${ranking.coveragePct}%`));
      tdCov.appendChild(covCell);
      tr.appendChild(tdCov);

      tbody.appendChild(tr);

      // Expanded detail row
      if (isExpanded) {
        const detailTr = document.createElement('tr');
        const detailTd = document.createElement('td');
        detailTd.colSpan = cols.length;
        detailTd.style.padding = '0';
        detailTd.appendChild(renderPublisherDetail(ranking.publishers));
        detailTr.appendChild(detailTd);
        tbody.appendChild(detailTr);
      }
    });

    table.appendChild(tbody);
    wrap.appendChild(table);

    // Pagination
    if (sorted.length > PAGE_SIZE) {
      wrap.appendChild(renderPagination(totalPages, sorted.length));
    }

    section.appendChild(wrap);
    return section;
  }

  function sortTableData(data) {
    return [...data].sort((a, b) => {
      let va = a[tableSortCol];
      let vb = b[tableSortCol];
      let cmp;

      if (typeof va === 'string') {
        cmp = va.localeCompare(vb);
      } else {
        cmp = (va || 0) - (vb || 0);
      }

      return tableSortDir === 'asc' ? cmp : -cmp;
    });
  }

  // ── Publisher detail sub-table ──────────────────────────────────

  function renderPublisherDetail(publishers) {
    const wrap = el('div', 'ssp-optimizer__pub-detail');
    const table = document.createElement('table');

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    for (const h of ['Publisher', 'Relationship', 'Hop', 'Seller ID']) {
      headerRow.appendChild(el('th', '', h));
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const sorted = Object.entries(publishers).sort((a, b) => {
      if (a[1].relationship !== b[1].relationship) {
        return a[1].relationship === 'DIRECT' ? -1 : 1;
      }
      return a[0].localeCompare(b[0]);
    });

    for (const [pub, entry] of sorted) {
      const tr = document.createElement('tr');

      const tdPub = el('td', 'ssp-optimizer__pub-domain', pub);
      tr.appendChild(tdPub);

      const tdRel = document.createElement('td');
      const badge = el('span',
        'ssp-optimizer__rel-badge ssp-optimizer__rel-badge--' + (entry.relationship === 'DIRECT' ? 'direct' : 'reseller'),
        entry.relationship);
      tdRel.appendChild(badge);
      tr.appendChild(tdRel);

      tr.appendChild(el('td', 'ssp-optimizer__pub-hop', String(entry.hop)));
      tr.appendChild(el('td', 'ssp-optimizer__pub-seller', entry.sellerId));

      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  // ── Pagination ──────────────────────────────────────────────────

  function renderPagination(totalPages, totalItems) {
    const pag = el('div', 'ssp-optimizer__pagination');

    const start = currentPage * PAGE_SIZE + 1;
    const end = Math.min((currentPage + 1) * PAGE_SIZE, totalItems);
    pag.appendChild(el('span', 'ssp-optimizer__pagination-info', `Showing ${start}-${end} of ${totalItems}`));

    // Prev
    const prevBtn = el('button', 'ssp-optimizer__page-btn', '\u2190');
    prevBtn.disabled = currentPage === 0;
    prevBtn.addEventListener('click', () => {
      if (currentPage > 0) {
        currentPage--;
        expandedRows.clear();
        fullRender();
      }
    });
    pag.appendChild(prevBtn);

    // Page numbers (max 7 visible)
    const maxVisible = 7;
    let startPage = 0;
    let endPage = totalPages;
    if (totalPages > maxVisible) {
      startPage = Math.max(0, currentPage - 3);
      endPage = startPage + maxVisible;
      if (endPage > totalPages) {
        endPage = totalPages;
        startPage = endPage - maxVisible;
      }
    }

    for (let i = startPage; i < endPage; i++) {
      const btn = el('button',
        'ssp-optimizer__page-btn' + (currentPage === i ? ' ssp-optimizer__page-btn--active' : ''),
        String(i + 1));
      btn.addEventListener('click', () => {
        currentPage = i;
        expandedRows.clear();
        fullRender();
      });
      pag.appendChild(btn);
    }

    // Next
    const nextBtn = el('button', 'ssp-optimizer__page-btn', '\u2192');
    nextBtn.disabled = currentPage >= totalPages - 1;
    nextBtn.addEventListener('click', () => {
      if (currentPage < totalPages - 1) {
        currentPage++;
        expandedRows.clear();
        fullRender();
      }
    });
    pag.appendChild(nextBtn);

    return pag;
  }

  // ── Full render ─────────────────────────────────────────────────

  function fullRender() {
    root.innerHTML = '';
    root.appendChild(renderHeader());
    root.appendChild(renderContent());
  }

  // ── Subscriptions ───────────────────────────────────────────────

  unsubs.push(subscribeOptimizer('status', () => fullRender()));
  unsubs.push(subscribeOptimizer('result', () => fullRender()));
  unsubs.push(subscribeOptimizer('error', () => fullRender()));
  unsubs.push(subscribeOptimizer('progress', () => {
    // Only re-render progress bar portion during loading
    const state = getOptimizerState();
    if (state.status === 'loading') {
      fullRender();
    }
  }));

  // ── Initial load ────────────────────────────────────────────────
  fullRender();
  analyzeDemo();

  return {
    element: root,
    destroy() {
      for (const unsub of unsubs) unsub();
      root.innerHTML = '';
    },
  };
}
