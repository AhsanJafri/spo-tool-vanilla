/**
 * SSP Optimizer - Page JS
 * Handles data loading, analysis orchestration, and dynamic DOM rendering.
 */

import { downloadOptimizerResults } from './utils/sspOptimizerExport.js';

// ── Constants ──────────────────────────────────────────────────────────

const GOOGLE_DOMAINS = new Set(['google.com', 'doubleclick.net']);
const PAGE_SIZE = 25;

// ── State ──────────────────────────────────────────────────────────────

let status = 'idle'; // 'idle' | 'loading' | 'complete' | 'error'
let result = null;
let error = null;
let progress = null;

let showUpload = false;
let textInput = '';
let activeSortId = 'most-direct';
let tableSortCol = 'directCount';
let tableSortDir = 'desc';
let expandedRows = new Set();
let currentPage = 0;

// ── Lazy-loaded data & utils ───────────────────────────────────────────

let precomputed = null;
let cacheMap = null;
let optimizerUtils = null;

async function ensureLoaded() {
  if (precomputed && cacheMap && optimizerUtils) return;

  const [matrixResp, cacheResp, utils] = await Promise.all([
    fetch('js/data/sspCoverageMatrix.json'),
    fetch('js/data/adsTxtCache.json'),
    import('./utils/sspOptimizer.js'),
  ]);

  precomputed = await matrixResp.json();
  const cacheData = await cacheResp.json();
  cacheMap = new Map();
  for (const entry of cacheData) {
    cacheMap.set(entry.domain, entry.text);
  }
  optimizerUtils = utils;
}

// ── DOM references ─────────────────────────────────────────────────────

const $toggleUpload = document.getElementById('btn-toggle-upload');
const $clear = document.getElementById('btn-clear');
const $uploadPanel = document.getElementById('upload-panel');
const $textarea = document.getElementById('upload-textarea');
const $analyze = document.getElementById('btn-analyze');
const $fileUpload = document.getElementById('file-upload');
const $progressSection = document.getElementById('progress-section');
const $progressDomain = document.getElementById('progress-domain');
const $progressCount = document.getElementById('progress-count');
const $progressBar = document.getElementById('progress-bar');
const $sortBar = document.getElementById('sort-bar');
const $loadingState = document.getElementById('loading-state');
const $errorState = document.getElementById('error-state');
const $resultsContainer = document.getElementById('results-container');
const $summary = document.getElementById('summary-section');
const $uncoverable = document.getElementById('uncoverable-section');
const $recommendations = document.getElementById('recommendations-section');
const $tableSection = document.getElementById('table-section');

// ── Helpers ────────────────────────────────────────────────────────────

function cleanDomain(d) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function svgInline(inner, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

const ICON = {
  chevronRight: svgInline('<polyline points="9 18 15 12 9 6"/>'),
  chevronDown: svgInline('<polyline points="6 9 12 15 18 9"/>'),
  download: svgInline('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
  award: svgInline('<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>'),
  shield: svgInline('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  alertTriangle: svgInline('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
};

// ── Analysis functions (ported from sspOptimizerState.js) ──────────────

async function analyzeDemo() {
  status = 'loading';
  error = null;
  progress = null;
  renderState();

  try {
    await ensureLoaded();

    const publishers = precomputed.publishers;
    const matrix = optimizerUtils.buildCoverageMatrixFromPrecomputed(precomputed, publishers);
    const analysisResult = optimizerUtils.analyzeSSPCoverage(matrix, publishers, []);

    result = analysisResult;
    status = 'complete';
    renderState();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    status = 'error';
    renderState();
  }
}

async function analyzePublishers(domains) {
  const cleaned = domains.map(cleanDomain).filter(Boolean);
  if (cleaned.length === 0) {
    error = 'No valid domains provided';
    renderState();
    return;
  }

  const unique = [...new Set(cleaned)];

  status = 'loading';
  error = null;
  progress = { completed: 0, total: unique.length, currentDomain: unique[0] };
  renderState();

  try {
    await ensureLoaded();

    const cachedPubs = [];
    const uncachedPubs = [];

    for (const domain of unique) {
      if (precomputed.publishers.includes(domain)) {
        cachedPubs.push(domain);
      } else if (cacheMap.has(domain)) {
        cachedPubs.push(domain);
      } else {
        uncachedPubs.push(domain);
      }
    }

    const matrix = new Map();

    if (cachedPubs.length > 0) {
      const precomputedMatrix = optimizerUtils.buildCoverageMatrixFromPrecomputed(precomputed, cachedPubs);
      for (const [ssp, pubMap] of precomputedMatrix) {
        if (!matrix.has(ssp)) matrix.set(ssp, new Map());
        for (const [pub, entry] of pubMap) {
          matrix.get(ssp).set(pub, entry);
        }
      }
    }

    const cachedTexts = new Map();
    for (const domain of cachedPubs) {
      if (!precomputed.publishers.includes(domain) && cacheMap.has(domain)) {
        cachedTexts.set(domain, cacheMap.get(domain));
      }
    }
    if (cachedTexts.size > 0) {
      const extraMatrix = optimizerUtils.parseAndBuildMatrix(cachedTexts);
      for (const [ssp, pubMap] of extraMatrix) {
        if (!matrix.has(ssp)) matrix.set(ssp, new Map());
        for (const [pub, entry] of pubMap) {
          matrix.get(ssp).set(pub, entry);
        }
      }
    }

    let completed = cachedPubs.length;
    progress = {
      completed,
      total: unique.length,
      currentDomain: cachedPubs.length > 0 ? cachedPubs[cachedPubs.length - 1] : unique[0],
    };
    renderState();

    const successfulPubs = [...cachedPubs];
    const uncoverableList = [];

    for (const domain of uncachedPubs) {
      uncoverableList.push({
        domain,
        reason: 'fetch-error',
        detail: 'Not available in cached data',
      });
    }
    completed += uncachedPubs.length;
    progress = {
      completed,
      total: unique.length,
      currentDomain: uncachedPubs[uncachedPubs.length - 1] || unique[0],
    };
    renderState();

    if (successfulPubs.length === 0 && uncoverableList.length > 0) {
      error = 'No ads.txt data could be retrieved for any of the provided domains';
      result = {
        publisherCount: 0,
        sspCount: 0,
        rankings: [],
        recommendations: [],
        publishers: [],
        uncoverable: uncoverableList,
      };
      status = 'complete';
      progress = null;
      renderState();
      return;
    }

    const analysisResult = optimizerUtils.analyzeSSPCoverage(matrix, successfulPubs, uncoverableList);
    result = analysisResult;
    status = 'complete';
    progress = null;
    renderState();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    status = 'error';
    progress = null;
    renderState();
  }
}

function resetAll() {
  status = 'idle';
  result = null;
  error = null;
  progress = null;
  textInput = '';
  showUpload = false;
  activeSortId = 'most-direct';
  tableSortCol = 'directCount';
  tableSortDir = 'desc';
  expandedRows.clear();
  currentPage = 0;
  $textarea.value = '';
  renderState();
}

// ── Sorting ────────────────────────────────────────────────────────────

function sortTableData(data) {
  return [...data].sort((a, b) => {
    const va = a[tableSortCol];
    const vb = b[tableSortCol];
    let cmp;
    if (typeof va === 'string') {
      cmp = va.localeCompare(vb);
    } else {
      cmp = (va || 0) - (vb || 0);
    }
    return tableSortDir === 'asc' ? cmp : -cmp;
  });
}

// ── Render functions ───────────────────────────────────────────────────

function renderState() {
  const isLoading = status === 'loading';
  const hasResult = result !== null;

  // Upload panel
  $uploadPanel.classList.toggle('hidden', !showUpload);
  $textarea.disabled = isLoading;
  $analyze.disabled = isLoading || !textInput.trim();
  if (isLoading) {
    $analyze.innerHTML = '<span class="spinner" style="width:1rem;height:1rem"></span> Analyzing...';
  } else {
    $analyze.textContent = 'Analyze';
  }

  // Clear button
  $clear.classList.toggle('hidden', !hasResult);

  // Progress
  if (isLoading && progress && progress.total > 1) {
    $progressSection.classList.remove('hidden');
    $progressDomain.textContent = `Fetching ${progress.currentDomain}...`;
    $progressCount.textContent = `${progress.completed} / ${progress.total}`;
    $progressBar.style.width = `${(progress.completed / progress.total) * 100}%`;
  } else {
    $progressSection.classList.add('hidden');
  }

  // Sort bar
  $sortBar.classList.toggle('hidden', !hasResult);
  if (hasResult) {
    $sortBar.querySelectorAll('.sort-btn').forEach(btn => {
      const isActive = btn.dataset.sort === activeSortId;
      btn.className = `sort-btn px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
        isActive
          ? 'bg-emerald-600 text-white border-emerald-600'
          : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
      }`;
    });
  }

  // Loading state
  $loadingState.classList.toggle('hidden', !(isLoading && !hasResult));

  // Error
  if (error) {
    $errorState.classList.remove('hidden');
    $errorState.textContent = error;
  } else {
    $errorState.classList.add('hidden');
  }

  // Results
  if (hasResult) {
    $resultsContainer.classList.remove('hidden');
    renderSummary();
    renderUncoverable();
    renderRecommendations();
    renderTable();
  } else {
    $resultsContainer.classList.add('hidden');
  }
}

// ── Summary ────────────────────────────────────────────────────────────

function renderSummary() {
  const topDirectSSP = result.rankings.find(r => !GOOGLE_DOMAINS.has(r.ssp)) || result.rankings[0];

  let topText = '';
  if (topDirectSSP) {
    topText = `${escHtml(topDirectSSP.ssp)} covers ${topDirectSSP.coveragePct}%`;
    if (topDirectSSP.directCount === topDirectSSP.totalPublishers) {
      topText += ' DIRECT';
    }
  }

  $summary.innerHTML = `
    <div class="flex items-center gap-6 flex-wrap text-sm">
      <div class="flex items-center gap-2">
        <span class="text-gray-500">Publishers analyzed:</span>
        <span class="font-semibold text-gray-900">${result.publisherCount}</span>
      </div>
      <div class="w-px h-5 bg-gray-200"></div>
      <div class="flex items-center gap-2">
        <span class="text-gray-500">SSPs found:</span>
        <span class="font-semibold text-gray-900">${result.sspCount}</span>
      </div>
      ${topDirectSSP ? `
        <div class="w-px h-5 bg-gray-200"></div>
        <div class="flex items-center gap-2">
          <span class="text-gray-500">Top SSP:</span>
          <span class="font-semibold text-gray-900">${topText}</span>
        </div>
      ` : ''}
    </div>
  `;
}

// ── Uncoverable ────────────────────────────────────────────────────────

function renderUncoverable() {
  const uncoverableList = result.uncoverable || [];
  if (uncoverableList.length === 0) {
    $uncoverable.classList.add('hidden');
    $uncoverable.innerHTML = '';
    return;
  }

  $uncoverable.classList.remove('hidden');

  const reasonBadge = (reason) => {
    const labels = {
      'no-ads-txt': 'No ads.txt',
      'fetch-error': 'Fetch failed',
      'parse-error': 'Parse error',
    };
    const label = labels[reason] || 'Empty file';
    const colors = {
      'no-ads-txt': 'bg-gray-100 text-gray-600',
      'fetch-error': 'bg-red-50 text-red-600',
      'parse-error': 'bg-yellow-50 text-yellow-700',
    };
    const color = colors[reason] || 'bg-gray-100 text-gray-500';
    return `<span class="inline-block px-2 py-0.5 text-xs rounded-full ${color}">${escHtml(label)}</span>`;
  };

  const items = uncoverableList.map(pub => `
    <div class="flex items-center gap-2 text-sm">
      <span class="font-mono text-gray-700">${escHtml(pub.domain)}</span>
      ${reasonBadge(pub.reason)}
      ${pub.detail ? `<span class="text-gray-400 text-xs">${escHtml(pub.detail)}</span>` : ''}
    </div>
  `).join('');

  $uncoverable.innerHTML = `
    <div class="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
      <div class="flex items-center gap-2 text-amber-700">
        ${ICON.alertTriangle}
        <span class="font-semibold">${uncoverableList.length} Uncoverable Publisher${uncoverableList.length !== 1 ? 's' : ''}</span>
        <span class="text-amber-500 text-sm"> &mdash; excluded from analysis</span>
      </div>
      <div class="space-y-1.5 pl-6">${items}</div>
    </div>
  `;
}

// ── Recommendations ────────────────────────────────────────────────────

function renderRecommendations() {
  const recs = (result.recommendations || [])
    .filter(r => !GOOGLE_DOMAINS.has(r.ssp))
    .slice(0, 10);

  if (recs.length === 0) {
    $recommendations.classList.add('hidden');
    $recommendations.innerHTML = '';
    return;
  }

  $recommendations.classList.remove('hidden');

  const items = recs.map((rec, idx) => {
    let detailText;
    if (rec.newlyCovered > 0) {
      detailText = `+${rec.newlyCovered} new site${rec.newlyCovered !== 1 ? 's' : ''} (${rec.directCount} DIRECT${rec.resellerCount > 0 ? `, ${rec.resellerCount} RESELLER` : ''})`;
    } else {
      detailText = 'Redundancy: all sites already covered';
    }

    const primaryBadge = idx === 0
      ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 rounded-full">${ICON.shield} Primary</span>`
      : '';

    const barWidth = Math.min(rec.cumulativePct, 100);

    return `
      <div class="flex items-center gap-4 py-3 ${idx > 0 ? 'border-t border-gray-100' : ''}">
        <div class="flex-shrink-0 w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm font-bold">${idx + 1}</div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-semibold text-gray-900">${escHtml(rec.ssp)}</span>
            ${primaryBadge}
          </div>
          <div class="text-xs text-gray-500 mt-0.5">${escHtml(detailText)}</div>
        </div>
        <div class="text-right flex-shrink-0 w-28">
          <div class="text-sm font-semibold text-gray-900">${rec.cumulativePct}%</div>
          <div class="text-xs text-gray-400">${rec.cumulativeCoverage}/${result.publisherCount} sites</div>
        </div>
        <div class="w-32 flex-shrink-0">
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div class="bg-emerald-500 h-2 rounded-full transition-all" style="width: ${barWidth}%"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  $recommendations.innerHTML = `
    <div class="bg-white border border-gray-200 rounded-xl p-5">
      <div class="flex items-center gap-2 mb-3 text-gray-900">
        ${ICON.award}
        <span class="font-semibold text-base">Recommended SSP Combination</span>
      </div>
      ${items}
    </div>
  `;
}

// ── SSP Table ──────────────────────────────────────────────────────────

function renderTable() {
  const tableData = (result.rankings || []).filter(r => !GOOGLE_DOMAINS.has(r.ssp));
  if (tableData.length === 0) {
    $tableSection.classList.add('hidden');
    $tableSection.innerHTML = '';
    return;
  }

  $tableSection.classList.remove('hidden');

  const sorted = sortTableData(tableData);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (currentPage >= totalPages) currentPage = 0;
  const pageRows = sorted.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const cols = [
    { id: '_expand', label: '', sortable: false, width: '40px' },
    { id: 'ssp', label: 'SSP', sortable: true },
    { id: 'totalPublishers', label: 'Sites', sortable: true },
    { id: 'directCount', label: 'DIRECT', sortable: true },
    { id: 'resellerCount', label: 'RESELLER', sortable: true },
    { id: 'avgHop', label: 'Avg Hop', sortable: true },
    { id: 'coveragePct', label: 'Coverage', sortable: true },
  ];

  const headerCells = cols.map(col => {
    if (!col.sortable) return `<th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase" style="width:${col.width}"></th>`;
    const isActive = tableSortCol === col.id;
    const arrow = isActive
      ? `<span class="text-emerald-600">${tableSortDir === 'asc' ? ' \u25B2' : ' \u25BC'}</span>`
      : `<span class="text-gray-300"> \u25B2</span>`;
    return `<th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase cursor-pointer hover:text-gray-700 select-none" data-col-id="${col.id}">${escHtml(col.label)}${arrow}</th>`;
  }).join('');

  const bodyRows = pageRows.map(ranking => {
    const isExpanded = expandedRows.has(ranking.ssp);
    const chevron = isExpanded ? ICON.chevronDown : ICON.chevronRight;
    const covWidth = Math.min(ranking.coveragePct, 100);
    const rowClass = isExpanded ? 'bg-gray-50' : 'hover:bg-gray-50';

    let row = `
      <tr class="${rowClass} cursor-pointer transition-colors" data-ssp="${escHtml(ranking.ssp)}">
        <td class="px-3 py-2.5 text-gray-400" style="width:40px">${chevron}</td>
        <td class="px-3 py-2.5 font-medium text-gray-900">${escHtml(ranking.ssp)}</td>
        <td class="px-3 py-2.5 text-gray-700">${ranking.totalPublishers}</td>
        <td class="px-3 py-2.5 text-emerald-600 font-medium">${ranking.directCount}</td>
        <td class="px-3 py-2.5 text-gray-500">${ranking.resellerCount}</td>
        <td class="px-3 py-2.5 text-gray-700">${ranking.avgHop.toFixed(2)}</td>
        <td class="px-3 py-2.5">
          <div class="flex items-center gap-2">
            <div class="w-20 bg-gray-200 rounded-full h-1.5">
              <div class="bg-emerald-500 h-1.5 rounded-full" style="width:${covWidth}%"></div>
            </div>
            <span class="text-sm text-gray-700">${ranking.coveragePct}%</span>
          </div>
        </td>
      </tr>
    `;

    if (isExpanded) {
      row += renderPublisherDetailRow(ranking.publishers, cols.length);
    }

    return row;
  }).join('');

  const paginationHtml = sorted.length > PAGE_SIZE
    ? renderPagination(totalPages, sorted.length)
    : '';

  $tableSection.innerHTML = `
    <div class="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div class="flex items-center justify-end px-4 py-3 border-b border-gray-100">
        <button id="btn-export" class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
          ${ICON.download} Export All
        </button>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b border-gray-200">${headerCells}</thead>
          <tbody class="divide-y divide-gray-100" id="ssp-table-body">${bodyRows}</tbody>
        </table>
      </div>
      ${paginationHtml}
    </div>
  `;

  // Bind export
  const $export = document.getElementById('btn-export');
  if ($export) {
    $export.addEventListener('click', () => downloadOptimizerResults(result));
  }

  // Bind table header sort
  $tableSection.querySelectorAll('th[data-col-id]').forEach(th => {
    th.addEventListener('click', () => {
      const colId = th.dataset.colId;
      if (tableSortCol === colId) {
        tableSortDir = tableSortDir === 'asc' ? 'desc' : 'asc';
      } else {
        tableSortCol = colId;
        tableSortDir = colId === 'ssp' ? 'asc' : 'desc';
      }
      currentPage = 0;
      expandedRows.clear();
      renderTable();
    });
  });

  // Bind row expansion
  $tableSection.querySelectorAll('tr[data-ssp]').forEach(tr => {
    tr.addEventListener('click', () => {
      const ssp = tr.dataset.ssp;
      if (expandedRows.has(ssp)) {
        expandedRows.delete(ssp);
      } else {
        expandedRows.add(ssp);
      }
      renderTable();
    });
  });

  // Bind pagination
  $tableSection.querySelectorAll('.page-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.page;
      if (target === 'prev') {
        if (currentPage > 0) currentPage--;
      } else if (target === 'next') {
        if (currentPage < totalPages - 1) currentPage++;
      } else {
        currentPage = parseInt(target, 10);
      }
      expandedRows.clear();
      renderTable();
    });
  });
}

function renderPublisherDetailRow(publishers, colSpan) {
  const sorted = Object.entries(publishers).sort((a, b) => {
    if (a[1].relationship !== b[1].relationship) {
      return a[1].relationship === 'DIRECT' ? -1 : 1;
    }
    return a[0].localeCompare(b[0]);
  });

  const rows = sorted.map(([pub, entry]) => {
    const badgeColor = entry.relationship === 'DIRECT'
      ? 'bg-emerald-100 text-emerald-700'
      : 'bg-orange-100 text-orange-700';
    return `
      <tr class="text-xs">
        <td class="px-3 py-1.5 font-mono text-gray-600">${escHtml(pub)}</td>
        <td class="px-3 py-1.5"><span class="inline-block px-2 py-0.5 rounded-full text-xs font-medium ${badgeColor}">${escHtml(entry.relationship)}</span></td>
        <td class="px-3 py-1.5 text-gray-500">${entry.hop}</td>
        <td class="px-3 py-1.5 font-mono text-gray-500">${escHtml(entry.sellerId)}</td>
      </tr>
    `;
  }).join('');

  return `
    <tr>
      <td colspan="${colSpan}" class="p-0">
        <div class="bg-gray-50 border-t border-gray-200 px-8 py-3">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-xs text-gray-500 uppercase">
                <th class="text-left px-3 py-1.5 font-medium">Publisher</th>
                <th class="text-left px-3 py-1.5 font-medium">Relationship</th>
                <th class="text-left px-3 py-1.5 font-medium">Hop</th>
                <th class="text-left px-3 py-1.5 font-medium">Seller ID</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">${rows}</tbody>
          </table>
        </div>
      </td>
    </tr>
  `;
}

function renderPagination(totalPages, totalItems) {
  const start = currentPage * PAGE_SIZE + 1;
  const end = Math.min((currentPage + 1) * PAGE_SIZE, totalItems);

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

  let pageButtons = '';
  for (let i = startPage; i < endPage; i++) {
    const activeClass = currentPage === i
      ? 'bg-emerald-600 text-white border-emerald-600'
      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50';
    pageButtons += `<button class="page-btn px-3 py-1.5 text-sm border rounded-lg ${activeClass}" data-page="${i}">${i + 1}</button>`;
  }

  return `
    <div class="flex items-center justify-between px-4 py-3 border-t border-gray-100">
      <span class="text-sm text-gray-500">Showing ${start}-${end} of ${totalItems}</span>
      <div class="flex items-center gap-1">
        <button class="page-btn px-3 py-1.5 text-sm border rounded-lg bg-white text-gray-700 border-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed" data-page="prev" ${currentPage === 0 ? 'disabled' : ''}>&larr;</button>
        ${pageButtons}
        <button class="page-btn px-3 py-1.5 text-sm border rounded-lg bg-white text-gray-700 border-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed" data-page="next" ${currentPage >= totalPages - 1 ? 'disabled' : ''}>&rarr;</button>
      </div>
    </div>
  `;
}

// ── Event listeners ────────────────────────────────────────────────────

$toggleUpload.addEventListener('click', () => {
  showUpload = !showUpload;
  $uploadPanel.classList.toggle('hidden', !showUpload);
});

$clear.addEventListener('click', () => {
  resetAll();
  analyzeDemo();
});

$textarea.addEventListener('input', (e) => {
  textInput = e.target.value;
  $analyze.disabled = status === 'loading' || !textInput.trim();
});

$analyze.addEventListener('click', () => {
  const domains = textInput
    .split(/[\r\n,]+/)
    .map(d => d.trim())
    .filter(Boolean);
  if (domains.length > 0) {
    analyzePublishers(domains);
  }
});

$fileUpload.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const text = ev.target.result;
    const domains = text
      .split(/[\r\n,]+/)
      .map(d => d.trim())
      .filter(Boolean)
      .slice(0, 10000);
    if (domains.length > 0) analyzePublishers(domains);
  };
  reader.readAsText(file);
  $fileUpload.value = '';
});

$sortBar.addEventListener('click', (e) => {
  const btn = e.target.closest('.sort-btn');
  if (!btn) return;
  activeSortId = btn.dataset.sort;
  tableSortCol = btn.dataset.col;
  tableSortDir = btn.dataset.dir;
  currentPage = 0;
  expandedRows.clear();
  renderState();
});

// ── Init ───────────────────────────────────────────────────────────────

analyzeDemo();
