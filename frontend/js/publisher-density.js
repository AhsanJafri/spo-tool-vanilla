/**
 * Publisher Density - Page JS
 * Simple JS for the publisher-density.php page.
 * Manages state with local variables, calls fetchLiveAdsTxt directly.
 */

import { fetchLiveAdsTxt, GEO_OPTIONS } from './services/liveAdsTxtFetcher.js';
import { DENSITY_TIER_CONFIG, getDensityTier } from './types/constants.js';
import { downloadDensityResults } from './utils/densityExport.js';

// -- GEO publishers mapping (from densityState.js) --

const GEO_PUBLISHERS = {
  US: [
    'nytimes.com', 'washingtonpost.com', 'cnn.com', 'foxnews.com',
    'usatoday.com', 'nbcnews.com', 'abcnews.go.com', 'cbsnews.com',
    'huffpost.com', 'buzzfeed.com',
  ],
  UK: [
    'bbc.co.uk', 'theguardian.com', 'telegraph.co.uk', 'dailymail.co.uk',
    'independent.co.uk', 'mirror.co.uk', 'express.co.uk', 'thesun.co.uk',
    'metro.co.uk', 'standard.co.uk',
  ],
  DE: [
    'bild.de', 'spiegel.de', 'faz.net', 'welt.de', 'zeit.de',
    'sueddeutsche.de', 'focus.de', 'stern.de', 't-online.de', 'heise.de',
  ],
  FR: [
    'lemonde.fr', 'lefigaro.fr', 'liberation.fr', 'leparisien.fr',
    'france24.com', 'bfmtv.com', '20minutes.fr', 'lexpress.fr',
    'nouvelobs.com', 'huffingtonpost.fr',
  ],
  GLOBAL: [
    'nytimes.com', 'theguardian.com', 'bbc.co.uk', 'cnn.com',
    'reuters.com', 'bild.de', 'lemonde.fr', 'washingtonpost.com',
    'foxnews.com', 'dailymail.co.uk',
  ],
};

// -- Column definitions --

const COLUMNS = [
  { id: 'domain',        label: 'Domain',         sortable: true, accessor: r => r.domain },
  { id: 'score',         label: 'Density Score',   sortable: true, accessor: r => r.score?.score ?? 0, wide: true },
  { id: 'directCount',   label: 'DIRECT',          sortable: true, accessor: r => r.score?.metrics.directCount ?? 0 },
  { id: 'resellerCount', label: 'Resellers',       sortable: true, accessor: r => r.score?.metrics.resellerCount ?? 0 },
  { id: 'directPct',     label: 'Direct %',        sortable: true, accessor: r => r.score?.metrics.directPct ?? 0 },
  { id: 'uniqueSSPs',    label: 'Unique Sellers',  sortable: true, accessor: r => r.score?.metrics.uniqueSSPs ?? 0 },
  { id: 'totalEntries',  label: 'ads.txt Lines',   sortable: true, accessor: r => r.score?.metrics.totalEntries ?? 0 },
];

// -- State --

let results = [];
let isLoading = false;
let progress = null;
let sortState = { id: 'score', desc: true };
let sortOption = 'densest';
let activeTab = 'geo';
let expandedDomain = null;

// -- DOM references --

const $subtitleCount   = document.getElementById('density-subtitle-count');
const $clearBtn        = document.getElementById('density-clear-btn');
const $searchInput     = document.getElementById('density-search-input');
const $searchBtn       = document.getElementById('density-search-btn');
const $fileLabel       = document.getElementById('density-file-label');
const $fileInput       = document.getElementById('density-file-input');
const $geoSelect       = document.getElementById('density-geo-select');
const $geoBtn          = document.getElementById('density-geo-btn');
const $progressWrap    = document.getElementById('density-progress');
const $progressDomain  = document.getElementById('density-progress-domain');
const $progressCount   = document.getElementById('density-progress-count');
const $progressFill    = document.getElementById('density-progress-fill');
const $sortGroup       = document.getElementById('density-sort-group');
const $resultsArea     = document.getElementById('density-results');
const $infoBtn         = document.getElementById('density-info-btn');
const $modalBackdrop   = document.getElementById('density-modal-backdrop');
const $modalClose      = document.getElementById('density-modal-close');
const $tabs            = document.querySelectorAll('.density-tab');
const $tabPanels       = document.querySelectorAll('.density-panel');
const $sortBtns        = document.querySelectorAll('.density-sort-btn');

// -- Helpers --

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cleanDomain(d) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

// -- Tier color mappings (Tailwind classes) --

const TIER_COLORS = {
  lean:     { bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', chip: 'bg-emerald-100 text-emerald-700' },
  moderate: { bar: 'bg-blue-500',    badge: 'bg-blue-100 text-blue-700',       chip: 'bg-blue-100 text-blue-700' },
  dense:    { bar: 'bg-amber-500',   badge: 'bg-amber-100 text-amber-700',     chip: 'bg-amber-100 text-amber-700' },
  heavy:    { bar: 'bg-orange-500',  badge: 'bg-orange-100 text-orange-700',   chip: 'bg-orange-100 text-orange-700' },
  extreme:  { bar: 'bg-red-500',     badge: 'bg-red-100 text-red-700',         chip: 'bg-red-100 text-red-700' },
};

// -- Sorting --

function sortResults(list, sort) {
  const col = COLUMNS.find(c => c.id === sort.id);
  if (!col) return list;
  const sorted = [...list].sort((a, b) => {
    const va = col.accessor(a);
    const vb = col.accessor(b);
    if (typeof va === 'string') return va.localeCompare(vb);
    return va - vb;
  });
  return sort.desc ? sorted.reverse() : sorted;
}

function computeTierCounts(successResults) {
  const counts = { lean: 0, moderate: 0, dense: 0, heavy: 0, extreme: 0 };
  for (const r of successResults) {
    if (r.score) counts[r.score.tier] = (counts[r.score.tier] || 0) + 1;
  }
  return counts;
}

// -- Add result (replace existing for same domain) --

function addResult(result) {
  results = results.filter(r => r.domain !== result.domain);
  results.push(result);
}

// -- Analysis actions --

async function analyzeSingle(domain) {
  const cleaned = cleanDomain(domain);
  if (!cleaned) return;

  isLoading = true;
  progress = { completed: 0, total: 1, currentDomain: cleaned };
  renderLoadingState();
  renderProgress();

  const result = await fetchLiveAdsTxt(cleaned);
  addResult(result);

  progress = null;
  isLoading = false;
  renderLoadingState();
  renderProgress();
  renderResults();
}

async function analyzeBatch(domains) {
  const cleaned = domains.map(cleanDomain).filter(Boolean);
  if (cleaned.length === 0) return;

  isLoading = true;
  progress = { completed: 0, total: cleaned.length, currentDomain: cleaned[0] };
  renderLoadingState();
  renderProgress();
  renderResults();

  for (let i = 0; i < cleaned.length; i++) {
    const domain = cleaned[i];
    progress = { completed: i, total: cleaned.length, currentDomain: domain };
    renderProgress();

    const result = await fetchLiveAdsTxt(domain);
    addResult(result);

    progress = { completed: i + 1, total: cleaned.length, currentDomain: domain };
    renderProgress();
    renderResults();
  }

  progress = null;
  isLoading = false;
  renderLoadingState();
  renderProgress();
  renderResults();
}

async function analyzeGeo(geoCode) {
  const publishers = GEO_PUBLISHERS[geoCode.toUpperCase()] || GEO_PUBLISHERS.GLOBAL;
  await analyzeBatch(publishers);
}

// -- Render: loading state --

function renderLoadingState() {
  $searchBtn.disabled = isLoading;
  $searchInput.disabled = isLoading;
  $geoBtn.disabled = isLoading;
  $geoSelect.disabled = isLoading;
  $fileInput.disabled = isLoading;
  $searchBtn.textContent = isLoading ? 'Loading...' : 'Analyze';
  $geoBtn.textContent = isLoading ? 'Loading...' : 'Load Top Publishers';

  if (isLoading) {
    $fileLabel.classList.add('opacity-50', 'pointer-events-none');
  } else {
    $fileLabel.classList.remove('opacity-50', 'pointer-events-none');
  }
}

// -- Render: progress bar --

function renderProgress() {
  if (!progress || progress.total <= 1) {
    $progressWrap.classList.add('hidden');
    return;
  }
  $progressWrap.classList.remove('hidden');
  $progressDomain.textContent = `Fetching ${progress.currentDomain}...`;
  $progressCount.textContent = `${progress.completed} / ${progress.total}`;
  const pct = (progress.completed / progress.total) * 100;
  $progressFill.style.width = `${pct}%`;
}

// -- Render: results area --

function renderResults() {
  const successResults = results.filter(r => r.status === 'success' && r.score);
  const errorResults = results.filter(r => r.status === 'error');

  // Subtitle count
  if (successResults.length > 0) {
    $subtitleCount.textContent = `(${successResults.length} publisher${successResults.length !== 1 ? 's' : ''})`;
  } else {
    $subtitleCount.textContent = '';
  }

  // Clear button
  $clearBtn.classList.toggle('hidden', results.length === 0);

  // Sort group
  $sortGroup.classList.toggle('hidden', successResults.length === 0);

  // Empty state
  if (successResults.length === 0 && !isLoading) {
    $resultsArea.innerHTML = buildEmptyState();
    return;
  }

  // Skeleton loading
  if (successResults.length === 0 && isLoading) {
    $resultsArea.innerHTML = buildSkeletonTable();
    return;
  }

  const sorted = sortResults(successResults, sortState);
  const tierCounts = computeTierCounts(successResults);

  let html = '';

  // Summary stats
  html += buildSummaryStats(successResults);

  // Tier distribution
  html += buildTierDistribution(tierCounts);

  // Error summary
  if (errorResults.length > 0) {
    html += `<div class="px-4 py-2.5 mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
      ${errorResults.length} domain${errorResults.length !== 1 ? 's' : ''} failed: ${errorResults.map(r => escapeHtml(r.domain)).join(', ')}
    </div>`;
  }

  // Export button row
  html += `<div class="flex justify-end mb-3">
    <button id="density-export-btn" class="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
      &#x21E9; Export All
    </button>
  </div>`;

  // Table
  html += buildTable(sorted);

  // Extra skeleton rows while still loading
  if (isLoading) {
    html += buildSkeletonRows(3);
  }

  $resultsArea.innerHTML = html;

  // Wire export button
  const $exportBtn = document.getElementById('density-export-btn');
  if ($exportBtn) {
    $exportBtn.addEventListener('click', () => downloadDensityResults(results));
  }

  // Wire sortable column headers
  $resultsArea.querySelectorAll('[data-col-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const colId = th.dataset.colSort;
      if (sortState.id === colId) {
        sortState = { id: colId, desc: !sortState.desc };
      } else {
        sortState = { id: colId, desc: colId !== 'domain' };
      }
      renderResults();
    });
  });

  // Wire expandable rows
  $resultsArea.querySelectorAll('[data-expand-domain]').forEach(tr => {
    tr.addEventListener('click', () => {
      const domain = tr.dataset.expandDomain;
      expandedDomain = expandedDomain === domain ? null : domain;
      renderResults();
    });
  });

  // Animate bar fills
  requestAnimationFrame(() => {
    $resultsArea.querySelectorAll('[data-bar-target]').forEach(fill => {
      fill.style.width = fill.dataset.barTarget;
    });
  });
}

// -- HTML builders --

function buildEmptyState() {
  return `
    <div class="flex flex-col items-center justify-center py-16 text-gray-400">
      <svg class="w-12 h-12 mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="20" x2="18" y2="10"/>
        <line x1="12" y1="20" x2="12" y2="4"/>
        <line x1="6" y1="20" x2="6" y2="14"/>
      </svg>
      <h3 class="text-lg font-semibold text-gray-500 mb-1">No Results Yet</h3>
      <p class="text-sm text-gray-400">Search for a domain, upload a list, or load top publishers by GEO to get started.</p>
    </div>`;
}

function buildSummaryStats(successResults) {
  const avgScore = successResults.length > 0
    ? Math.round(successResults.reduce((s, r) => s + (r.score?.score ?? 0), 0) / successResults.length)
    : 0;
  const totalEntries = successResults.reduce((s, r) => s + (r.score?.metrics.totalEntries ?? 0), 0);

  return `
    <div class="grid grid-cols-3 gap-4 mb-4">
      <div class="bg-white border border-gray-200 rounded-lg p-4 text-center">
        <div class="text-2xl font-bold text-gray-900">${successResults.length}</div>
        <div class="text-xs text-gray-500 mt-1">Publishers Scored</div>
      </div>
      <div class="bg-white border border-gray-200 rounded-lg p-4 text-center">
        <div class="text-2xl font-bold text-gray-900">${avgScore}</div>
        <div class="text-xs text-gray-500 mt-1">Avg Density Score</div>
      </div>
      <div class="bg-white border border-gray-200 rounded-lg p-4 text-center">
        <div class="text-2xl font-bold text-gray-900">${totalEntries.toLocaleString()}</div>
        <div class="text-xs text-gray-500 mt-1">Total ads.txt Lines</div>
      </div>
    </div>`;
}

function buildTierDistribution(tierCounts) {
  const tiers = ['lean', 'moderate', 'dense', 'heavy', 'extreme'];
  const chips = tiers.map(t => {
    const colors = TIER_COLORS[t];
    const config = DENSITY_TIER_CONFIG[t];
    return `<div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${colors.chip}">
      <span class="font-bold">${tierCounts[t] || 0}</span>
      <span>${config.label}</span>
    </div>`;
  }).join('');

  return `<div class="flex flex-wrap gap-2 mb-4">${chips}</div>`;
}

function buildTable(sorted) {
  const thHtml = COLUMNS.map(col => {
    const isSorted = sortState.id === col.id;
    const arrow = isSorted ? (sortState.desc ? '&#x25BC;' : '&#x25B2;') : '';
    const widthClass = col.wide ? 'min-w-[15rem]' : '';
    const sortableClass = col.sortable
      ? 'cursor-pointer hover:text-gray-900 select-none'
      : '';
    const sortAttr = col.sortable ? `data-col-sort="${col.id}"` : '';
    const sortedClass = isSorted ? 'text-gray-900' : 'text-gray-500';
    return `<th class="px-3 py-2.5 text-left text-xs font-medium uppercase tracking-wider ${widthClass} ${sortableClass} ${sortedClass}" ${sortAttr}>
      ${col.label}${arrow ? `<span class="ml-1">${arrow}</span>` : ''}
    </th>`;
  }).join('');

  const rowsHtml = sorted.map(r => buildRow(r)).join('');

  return `
    <div class="bg-white border border-gray-200 rounded-lg overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b border-gray-200">
            <tr>${thHtml}</tr>
          </thead>
          <tbody class="divide-y divide-gray-100">${rowsHtml}</tbody>
        </table>
      </div>
    </div>`;
}

function buildRow(r) {
  const s = r.score;
  if (!s) return '';

  const tier = s.tier;
  const colors = TIER_COLORS[tier];
  const config = DENSITY_TIER_CONFIG[tier];
  const clamped = Math.min(100, Math.max(0, s.score));

  const barHtml = `
    <div class="flex items-center gap-2">
      <div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
        <div class="h-full ${colors.bar} rounded-full transition-all duration-500" data-bar-target="${clamped}%" style="width:0%"></div>
      </div>
      <span class="text-sm font-semibold text-gray-900 w-8 text-right">${s.score}</span>
      <span class="px-2 py-0.5 rounded-full text-xs font-medium ${colors.badge}">${config.label}</span>
    </div>`;

  const isExpanded = expandedDomain === r.domain;

  let html = `<tr class="hover:bg-gray-50 cursor-pointer transition-colors" data-expand-domain="${escapeAttr(r.domain)}">
    <td class="px-3 py-2.5 font-medium text-gray-900">${escapeHtml(r.domain)}</td>
    <td class="px-3 py-2.5">${barHtml}</td>
    <td class="px-3 py-2.5 text-gray-500">${s.metrics.directCount.toLocaleString()}</td>
    <td class="px-3 py-2.5 text-gray-500">${s.metrics.resellerCount.toLocaleString()}</td>
    <td class="px-3 py-2.5 text-gray-500">${s.metrics.directPct}%</td>
    <td class="px-3 py-2.5 text-gray-500">${s.metrics.uniqueSSPs}</td>
    <td class="px-3 py-2.5 text-gray-500">${s.metrics.totalEntries.toLocaleString()}</td>
  </tr>`;

  if (isExpanded) {
    html += buildDetailRow(s);
  }

  return html;
}

function buildDetailRow(s) {
  const directDomains = s.metrics.directDomains || [];
  const resellerDomains = s.metrics.resellerDomains || [];

  const volumeScore = Math.min(100, s.metrics.totalEntries / 25).toFixed(1);
  const resellerScore = Math.min(100, s.metrics.resellerCount / 20).toFixed(1);
  const sspScore = Math.min(100, s.metrics.uniqueSSPs).toFixed(1);

  return `
    <tr class="bg-gray-50">
      <td colspan="${COLUMNS.length}" class="px-3 py-4">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div class="bg-white rounded-lg border border-gray-200 p-3">
            <div class="text-xs font-medium text-gray-500 mb-1">Volume Score</div>
            <div class="text-sm font-semibold text-gray-900">${volumeScore} / 100 <span class="text-xs font-normal text-gray-400">(40% weight)</span></div>
          </div>
          <div class="bg-white rounded-lg border border-gray-200 p-3">
            <div class="text-xs font-medium text-gray-500 mb-1">Reseller Score</div>
            <div class="text-sm font-semibold text-gray-900">${resellerScore} / 100 <span class="text-xs font-normal text-gray-400">(35% weight)</span></div>
          </div>
          <div class="bg-white rounded-lg border border-gray-200 p-3">
            <div class="text-xs font-medium text-gray-500 mb-1">SSP Spread Score</div>
            <div class="text-sm font-semibold text-gray-900">${sspScore} / 100 <span class="text-xs font-normal text-gray-400">(25% weight)</span></div>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="bg-white rounded-lg border border-gray-200 p-3">
            <div class="text-xs font-medium text-gray-500 mb-2">DIRECT Domains (${directDomains.length})</div>
            <div class="text-xs text-gray-600 max-h-32 overflow-y-auto space-y-0.5">
              ${directDomains.length > 0 ? directDomains.map(d => `<div>${escapeHtml(d)}</div>`).join('') : '<em class="text-gray-400">None</em>'}
            </div>
          </div>
          <div class="bg-white rounded-lg border border-gray-200 p-3">
            <div class="text-xs font-medium text-gray-500 mb-2">RESELLER Domains (${resellerDomains.length})</div>
            <div class="text-xs text-gray-600 max-h-32 overflow-y-auto space-y-0.5">
              ${resellerDomains.length > 0 ? resellerDomains.map(d => `<div>${escapeHtml(d)}</div>`).join('') : '<em class="text-gray-400">None</em>'}
            </div>
          </div>
        </div>
      </td>
    </tr>`;
}

function buildSkeletonTable() {
  const thHtml = COLUMNS.map(c => `<th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">${c.label}</th>`).join('');
  return `
    <div class="bg-white border border-gray-200 rounded-lg overflow-hidden">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 border-b border-gray-200">
          <tr>${thHtml}</tr>
        </thead>
        <tbody class="divide-y divide-gray-100">${buildSkeletonRows(6)}</tbody>
      </table>
    </div>`;
}

function buildSkeletonRows(count) {
  let rows = '';
  for (let i = 0; i < count; i++) {
    rows += `<tr class="animate-pulse">
      <td class="px-3 py-3"><div class="h-4 w-28 bg-gray-200 rounded"></div></td>
      <td class="px-3 py-3">
        <div class="h-3 w-full bg-gray-200 rounded mb-1"></div>
        <div class="h-2 w-24 bg-gray-200 rounded"></div>
      </td>
      <td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>
      <td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>
      <td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>
      <td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>
      <td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>
    </tr>`;
  }
  return rows;
}

// -- Tab switching --

function activateTab(tabId) {
  activeTab = tabId;
  $tabs.forEach(t => {
    const isActive = t.dataset.tab === activeTab;
    t.classList.toggle('border-emerald-500', isActive);
    t.classList.toggle('text-emerald-600', isActive);
    t.classList.toggle('border-transparent', !isActive);
    t.classList.toggle('text-gray-500', !isActive);
    t.classList.toggle('hover:text-gray-700', !isActive);
  });
  $tabPanels.forEach(p => {
    p.classList.toggle('hidden', p.dataset.tabPanel !== activeTab);
  });
}

$tabs.forEach(btn => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

// -- Sort buttons --

function activateSortBtn() {
  $sortBtns.forEach(b => {
    const isActive = b.dataset.sort === sortOption;
    b.classList.toggle('bg-emerald-100', isActive);
    b.classList.toggle('text-emerald-700', isActive);
    b.classList.toggle('border-emerald-300', isActive);
    b.classList.toggle('bg-white', !isActive);
    b.classList.toggle('text-gray-500', !isActive);
    b.classList.toggle('border-gray-300', !isActive);
    b.classList.toggle('hover:bg-gray-50', !isActive);
  });
}

$sortBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    sortOption = btn.dataset.sort;
    if (sortOption === 'densest') sortState = { id: 'score', desc: true };
    else sortState = { id: 'score', desc: false };
    activateSortBtn();
    renderResults();
  });
});

// -- Search tab --

function handleSearch() {
  const val = $searchInput.value.trim();
  if (!val) return;
  const domains = val.split(/[\r\n,]+/).map(d => d.trim()).filter(Boolean);
  if (domains.length > 1) {
    analyzeBatch(domains);
  } else {
    analyzeSingle(val);
  }
  $searchInput.value = '';
}

$searchBtn.addEventListener('click', handleSearch);
$searchInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') handleSearch();
});

// -- Upload tab --

$fileInput.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const text = ev.target.result;
    const domains = text.split(/[\r\n,]+/).map(d => d.trim()).filter(Boolean).slice(0, 10000);
    if (domains.length > 0) analyzeBatch(domains);
  };
  reader.readAsText(file);
  $fileInput.value = '';
});

// -- GEO tab --

$geoBtn.addEventListener('click', () => analyzeGeo($geoSelect.value));

// -- Clear button --

$clearBtn.addEventListener('click', () => {
  results = [];
  expandedDomain = null;
  renderResults();
});

// -- Methodology modal --

$infoBtn.addEventListener('click', () => $modalBackdrop.classList.remove('hidden'));
$modalClose.addEventListener('click', () => $modalBackdrop.classList.add('hidden'));
$modalBackdrop.addEventListener('click', e => {
  if (e.target === $modalBackdrop) $modalBackdrop.classList.add('hidden');
});

// -- Initialize --

activateTab('geo');
activateSortBtn();
renderResults();

// Auto-load US GEO on mount
analyzeGeo('US');
