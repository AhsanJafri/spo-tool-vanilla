/**
 * Publisher Density — Publisher Density Score dashboard
 * Search, upload, and GEO tabs for analyzing ads.txt density from ES + live fallback.
 */

import { fetchLiveAdsTxt } from './services/liveAdsTxtFetcher.js';
import { apiGet, apiPost } from './services/api.js';
import { DENSITY_TIER_CONFIG, getDensityTier } from './types/constants.js';
import { downloadDensityResults } from './utils/densityExport.js';

// ─── Constants ─────────────────────────────────────────────────────────────

const GEO_PUBLISHERS = {
  US: ['nytimes.com', 'washingtonpost.com', 'cnn.com', 'foxnews.com', 'usatoday.com', 'nbcnews.com', 'abcnews.go.com', 'cbsnews.com', 'huffpost.com', 'buzzfeed.com'],
  UK: ['bbc.co.uk', 'theguardian.com', 'telegraph.co.uk', 'dailymail.co.uk', 'independent.co.uk', 'mirror.co.uk', 'express.co.uk', 'thesun.co.uk', 'metro.co.uk', 'standard.co.uk'],
  DE: ['bild.de', 'spiegel.de', 'faz.net', 'welt.de', 'zeit.de', 'sueddeutsche.de', 'focus.de', 'stern.de', 't-online.de', 'heise.de'],
  FR: ['lemonde.fr', 'lefigaro.fr', 'liberation.fr', 'leparisien.fr', 'france24.com', 'bfmtv.com', '20minutes.fr', 'lexpress.fr', 'nouvelobs.com', 'huffingtonpost.fr'],
  GLOBAL: ['nytimes.com', 'theguardian.com', 'bbc.co.uk', 'cnn.com', 'reuters.com', 'bild.de', 'lemonde.fr', 'washingtonpost.com', 'foxnews.com', 'dailymail.co.uk'],
};

const COLUMNS = [
  { id: 'domain', label: 'Domain', sortable: true, accessor: r => r.domain },
  { id: 'score', label: 'Density Score', sortable: true, accessor: r => r.score?.score ?? 0, wide: true },
  { id: 'directCount', label: 'DIRECT', sortable: true, accessor: r => r.score?.metrics.directCount ?? 0 },
  { id: 'resellerCount', label: 'Resellers', sortable: true, accessor: r => r.score?.metrics.resellerCount ?? 0 },
  { id: 'directPct', label: 'Direct %', sortable: true, accessor: r => r.score?.metrics.directPct ?? 0 },
  { id: 'uniqueSSPs', label: 'Unique Sellers', sortable: true, accessor: r => r.score?.metrics.uniqueSSPs ?? 0 },
  { id: 'totalEntries', label: 'ads.txt Lines', sortable: true, accessor: r => r.score?.metrics.totalEntries ?? 0 },
];

const TIER_COLORS = {
  lean: { bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', chip: 'bg-emerald-100 text-emerald-700' },
  moderate: { bar: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', chip: 'bg-blue-100 text-blue-700' },
  dense: { bar: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700', chip: 'bg-amber-100 text-amber-700' },
  heavy: { bar: 'bg-orange-500', badge: 'bg-orange-100 text-orange-700', chip: 'bg-orange-100 text-orange-700' },
  extreme: { bar: 'bg-red-500', badge: 'bg-red-100 text-red-700', chip: 'bg-red-100 text-red-700' },
};

// ─── State ─────────────────────────────────────────────────────────────────

let results = [];
let isLoading = false;
let progress = null;
let sortState = { id: 'score', desc: true };
let sortOption = 'densest';
let activeTab = 'geo';
let expandedDomain = null;
let searchDebounceTimer = null;

// ─── DOM References ────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);
const $subtitleCount = $('density-subtitle-count');
const $clearBtn = $('density-clear-btn');
const $searchInput = $('density-search-input');
const $searchDropdown = $('density-search-dropdown');
const $searchBtn = $('density-search-btn');
const $fileLabel = $('density-file-label');
const $fileInput = $('density-file-input');
const $geoSelect = $('density-geo-select');
const $geoBtn = $('density-geo-btn');
const $progressWrap = $('density-progress');
const $progressDomain = $('density-progress-domain');
const $progressCount = $('density-progress-count');
const $progressFill = $('density-progress-fill');
const $sortGroup = $('density-sort-group');
const $resultsArea = $('density-results');
const $infoBtn = $('density-info-btn');
const $modalBackdrop = $('density-modal-backdrop');
const $modalClose = $('density-modal-close');
const $tabs = document.querySelectorAll('.density-tab');
const $tabPanels = document.querySelectorAll('.density-panel');
const $sortBtns = document.querySelectorAll('.density-sort-btn');

// ─── Utils ─────────────────────────────────────────────────────────────────

const escapeHtml = (str) => { const d = document.createElement('div'); d.textContent = str; return d.innerHTML; };
const escapeAttr = (str) => str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cleanDomain = (d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

function transformDensityRecord(item) {
  const url = item.url || item.domain || '';
  const score = item.density_score ?? 0;
  const directDomains = Array.isArray(item.direct_publisher) ? item.direct_publisher : (item.direct_publisher ? [item.direct_publisher] : []);
  const resellerDomains = Array.isArray(item.reseller_publisher) ? item.reseller_publisher : (item.reseller_publisher ? [item.reseller_publisher] : []);
  return {
    domain: url.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || url,
    status: 'success',
    score: {
      score: Math.round(score),
      tier: getDensityTier(score),
      metrics: {
        directCount: item.num_of_direct ?? 0,
        resellerCount: item.num_of_reseller ?? 0,
        directPct: ((item.direct_perc ?? 0) * 100).toFixed(2),
        uniqueSSPs: item.unique_sellers ?? 0,
        totalEntries: item.num_of_ads_lines ?? item.num_ads_lines ?? 0,
        directDomains,
        resellerDomains,
      },
    },
  };
}

// ─── Data Fetching ─────────────────────────────────────────────────────────

function addResult(result) {
  results = results.filter(r => r.domain !== result.domain);
  results.push(result);
}

async function loadSingleFromIndex(url) {
  const trimmed = url?.trim();
  if (!trimmed) return;
  isLoading = true;
  renderLoadingState();
  $searchDropdown.classList.add('hidden');
  try {
    const resp = await apiGet(`/density/url/${encodeURIComponent(trimmed)}`);
    const item = resp?.data ?? resp;
    if (item) {
      results = [transformDensityRecord(item)];
      renderResults();
    } else {
      await analyzeSingle(trimmed);
    }
  } catch {
    await analyzeSingle(trimmed);
  } finally {
    isLoading = false;
    renderLoadingState();
  }
}

async function loadBatchFromIndex(domains) {
  if (!domains?.length) return;
  isLoading = true;
  progress = { completed: 0, total: 1, currentDomain: 'Fetching from index...' };
  renderLoadingState();
  renderProgress();
  try {
    const resp = await apiPost('/density/url', { urls: domains });
    const records = Array.isArray(resp?.data ?? resp) ? (resp?.data ?? resp) : [];
    const found = new Set(records.map(r => cleanDomain(r.url || r.domain || '')));
    const notFound = domains.filter(d => !found.has(d));

    results = records.map(transformDensityRecord);

    for (let i = 0; i < notFound.length; i++) {
      progress = { completed: i, total: notFound.length, currentDomain: notFound[i] };
      renderProgress();
      addResult(await fetchLiveAdsTxt(notFound[i]));
      progress.completed = i + 1;
      renderProgress();
      renderResults();
    }
  } catch (err) {
    console.warn('Density API unavailable, falling back to live fetch:', err.message);
    await analyzeBatch(domains);
  } finally {
    progress = null;
    isLoading = false;
    renderLoadingState();
    renderProgress();
    renderResults();
  }
}

async function fetchUrlSuggestions(q) {
  if (!q || q.length < 2) return [];
  try {
    const resp = await apiGet('/density/urls', { q, limit: 25 });
    const data = resp?.data ?? resp;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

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
  if (!cleaned.length) return;
  isLoading = true;
  progress = { completed: 0, total: cleaned.length, currentDomain: cleaned[0] };
  renderLoadingState();
  renderProgress();
  for (let i = 0; i < cleaned.length; i++) {
    progress = { completed: i, total: cleaned.length, currentDomain: cleaned[i] };
    renderProgress();
    addResult(await fetchLiveAdsTxt(cleaned[i]));
    progress.completed = i + 1;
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
  const publishers = GEO_PUBLISHERS[geoCode?.toUpperCase()] ?? GEO_PUBLISHERS.GLOBAL;
  await analyzeBatch(publishers);
}

// ─── Parsing ───────────────────────────────────────────────────────────────

function parseDomainsFromFile(text) {
  const lines = text.split(/[\r\n]+/).filter(Boolean);
  const seen = new Set();
  const domains = [];
  for (const line of lines) {
    const firstCol = line.includes(',') ? line.split(',')[0].trim() : line.trim();
    const domain = cleanDomain(firstCol);
    if (domain && !seen.has(domain)) {
      seen.add(domain);
      domains.push(domain);
    }
  }
  return domains.slice(0, 1000);
}

// ─── Sorting ───────────────────────────────────────────────────────────────

function sortResults(list, sort) {
  const col = COLUMNS.find(c => c.id === sort.id);
  if (!col) return list;
  const sorted = [...list].sort((a, b) => {
    const va = col.accessor(a), vb = col.accessor(b);
    return typeof va === 'string' ? va.localeCompare(vb) : va - vb;
  });
  return sort.desc ? sorted.reverse() : sorted;
}

function computeTierCounts(list) {
  const counts = { lean: 0, moderate: 0, dense: 0, heavy: 0, extreme: 0 };
  for (const r of list) {
    if (r.score) counts[r.score.tier] = (counts[r.score.tier] || 0) + 1;
  }
  return counts;
}

// ─── Render ────────────────────────────────────────────────────────────────

function renderLoadingState() {
  const disabled = isLoading;
  [$searchBtn, $searchInput, $geoBtn, $geoSelect, $fileInput].forEach(el => { if (el) el.disabled = disabled; });
  if ($searchBtn) $searchBtn.textContent = disabled ? 'Loading...' : 'Analyze';
  if ($geoBtn) $geoBtn.textContent = disabled ? 'Loading...' : 'Load Top Publishers';
  $fileLabel?.classList.toggle('opacity-50', disabled);
  $fileLabel?.classList.toggle('pointer-events-none', disabled);
}

function renderProgress() {
  if (!progress || progress.total <= 1) {
    $progressWrap?.classList.add('hidden');
    return;
  }
  $progressWrap?.classList.remove('hidden');
  $progressDomain.textContent = `Fetching ${progress.currentDomain}...`;
  $progressCount.textContent = `${progress.completed} / ${progress.total}`;
  $progressFill.style.width = `${(progress.completed / progress.total) * 100}%`;
}

// ─── HTML Builders ─────────────────────────────────────────────────────────

function buildEmptyState() {
  return `<div class="flex flex-col items-center justify-center py-16 text-gray-400">
    <svg class="w-12 h-12 mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
    <h3 class="text-lg font-semibold text-gray-500 mb-1">No Results Yet</h3>
    <p class="text-sm">Search for a domain, upload a list, or load top publishers by GEO.</p>
  </div>`;
}

function buildSummaryStats(list) {
  const avgScore = list.length ? Math.round(list.reduce((s, r) => s + (r.score?.score ?? 0), 0) / list.length) : 0;
  const totalEntries = list.reduce((s, r) => s + (r.score?.metrics.totalEntries ?? 0), 0);
  return `<div class="grid grid-cols-3 gap-4 mb-4">
    <div class="bg-white border border-gray-200 rounded-lg p-4 text-center"><div class="text-2xl font-bold text-gray-900">${list.length}</div><div class="text-xs text-gray-500 mt-1">Publishers Scored</div></div>
    <div class="bg-white border border-gray-200 rounded-lg p-4 text-center"><div class="text-2xl font-bold text-gray-900">${avgScore}</div><div class="text-xs text-gray-500 mt-1">Avg Density Score</div></div>
    <div class="bg-white border border-gray-200 rounded-lg p-4 text-center"><div class="text-2xl font-bold text-gray-900">${totalEntries.toLocaleString()}</div><div class="text-xs text-gray-500 mt-1">Total ads.txt Lines</div></div>
  </div>`;
}

function buildTierDistribution(counts) {
  return `<div class="flex flex-wrap gap-2 mb-4">${['lean', 'moderate', 'dense', 'heavy', 'extreme'].map(t => {
    const { chip } = TIER_COLORS[t];
    return `<div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${chip}"><span class="font-bold">${counts[t] || 0}</span><span>${DENSITY_TIER_CONFIG[t].label}</span></div>`;
  }).join('')}</div>`;
}

function buildRow(r) {
  const s = r.score;
  if (!s) return '';
  const { bar, badge } = TIER_COLORS[s.tier];
  const config = DENSITY_TIER_CONFIG[s.tier];
  const clamped = Math.min(100, Math.max(0, s.score));
  const barHtml = `<div class="flex items-center gap-2"><div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden"><div class="h-full ${bar} rounded-full transition-all duration-500" data-bar-target="${clamped}%" style="width:0%"></div></div><span class="text-sm font-semibold text-gray-900 w-8 text-right">${s.score}</span><span class="px-2 py-0.5 rounded-full text-xs font-medium ${badge}">${config.label}</span></div>`;
  let row = `<tr class="hover:bg-gray-50 cursor-pointer" data-expand-domain="${escapeAttr(r.domain)}"><td class="px-3 py-2.5 font-medium text-gray-900">${escapeHtml(r.domain)}</td><td class="px-3 py-2.5">${barHtml}</td><td class="px-3 py-2.5 text-gray-500">${s.metrics.directCount.toLocaleString()}</td><td class="px-3 py-2.5 text-gray-500">${s.metrics.resellerCount.toLocaleString()}</td><td class="px-3 py-2.5 text-gray-500">${s.metrics.directPct}%</td><td class="px-3 py-2.5 text-gray-500">${s.metrics.uniqueSSPs}</td><td class="px-3 py-2.5 text-gray-500">${s.metrics.totalEntries.toLocaleString()}</td></tr>`;
  if (expandedDomain === r.domain) {
    const direct = s.metrics.directDomains || [], reseller = s.metrics.resellerDomains || [];
    row += `<tr class="bg-gray-50"><td colspan="${COLUMNS.length}" class="px-3 py-4"><div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
      <div class="bg-white rounded-lg border p-3"><div class="text-xs text-gray-500 mb-1">Volume Score</div><div class="text-sm font-semibold">${Math.min(100, s.metrics.totalEntries / 25).toFixed(1)} / 100</div></div>
      <div class="bg-white rounded-lg border p-3"><div class="text-xs text-gray-500 mb-1">Reseller Score</div><div class="text-sm font-semibold">${Math.min(100, s.metrics.resellerCount / 20).toFixed(1)} / 100</div></div>
      <div class="bg-white rounded-lg border p-3"><div class="text-xs text-gray-500 mb-1">SSP Spread Score</div><div class="text-sm font-semibold">${Math.min(100, s.metrics.uniqueSSPs).toFixed(1)} / 100</div></div>
    </div><div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div class="bg-white rounded-lg border p-3"><div class="text-xs text-gray-500 mb-2">DIRECT Domains (${direct.length})</div><div class="text-xs max-h-32 overflow-y-auto space-y-0.5">${direct.length ? direct.map(d => `<div>${escapeHtml(d)}</div>`).join('') : '<em class="text-gray-400">None</em>'}</div></div><div class="bg-white rounded-lg border p-3"><div class="text-xs text-gray-500 mb-2">RESELLER Domains (${reseller.length})</div><div class="text-xs max-h-32 overflow-y-auto space-y-0.5">${reseller.length ? reseller.map(d => `<div>${escapeHtml(d)}</div>`).join('') : '<em class="text-gray-400">None</em>'}</div></div></div></td></tr>`;
  }
  return row;
}

function buildTable(sorted) {
  const thHtml = COLUMNS.map(col => {
    const isSorted = sortState.id === col.id;
    const arrow = isSorted ? (sortState.desc ? '▼' : '▲') : '';
    return `<th class="px-3 py-2.5 text-left text-xs font-medium uppercase ${col.wide ? 'min-w-[15rem]' : ''} ${col.sortable ? 'cursor-pointer hover:text-gray-900' : ''} ${isSorted ? 'text-gray-900' : 'text-gray-500'}" ${col.sortable ? `data-col-sort="${col.id}"` : ''}>${col.label} ${arrow}</th>`;
  }).join('');
  return `<div class="bg-white border border-gray-200 rounded-lg overflow-hidden"><div class="overflow-x-auto"><table class="w-full text-sm"><thead class="bg-gray-50 border-b"><tr>${thHtml}</tr></thead><tbody class="divide-y divide-gray-100">${sorted.map(buildRow).join('')}</tbody></table></div></div>`;
}

function buildSkeletonRows(n) {
  return Array(n).fill(null).map(() => `<tr class="animate-pulse"><td class="px-3 py-3"><div class="h-4 w-28 bg-gray-200 rounded"></div></td><td class="px-3 py-3"><div class="h-3 w-full bg-gray-200 rounded mb-1"></div><div class="h-2 w-24 bg-gray-200 rounded"></div></td>${'<td class="px-3 py-3"><div class="h-4 w-10 bg-gray-200 rounded"></div></td>'.repeat(5)}</tr>`).join('');
}

function buildSkeletonTable() {
  const th = COLUMNS.map(c => `<th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase">${c.label}</th>`).join('');
  return `<div class="bg-white border border-gray-200 rounded-lg overflow-hidden"><table class="w-full text-sm"><thead class="bg-gray-50 border-b"><tr>${th}</tr></thead><tbody class="divide-y">${buildSkeletonRows(6)}</tbody></table></div>`;
}

// ─── Render Results ────────────────────────────────────────────────────────

function renderResults() {
  const success = results.filter(r => r.status === 'success' && r.score);
  const errors = results.filter(r => r.status === 'error');

  $subtitleCount.textContent = success.length ? `(${success.length} publisher${success.length !== 1 ? 's' : ''})` : '';
  $clearBtn?.classList.toggle('hidden', !results.length);
  $sortGroup?.classList.toggle('hidden', !success.length);

  if (!success.length && !isLoading) {
    $resultsArea.innerHTML = buildEmptyState();
    return;
  }
  if (!success.length && isLoading) {
    $resultsArea.innerHTML = buildSkeletonTable();
    return;
  }

  const sorted = sortResults(success, sortState);
  let html = buildSummaryStats(success) + buildTierDistribution(computeTierCounts(success));
  if (errors.length) html += `<div class="px-4 py-2.5 mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">${errors.length} domain${errors.length !== 1 ? 's' : ''} failed: ${errors.map(r => escapeHtml(r.domain)).join(', ')}</div>`;
  html += `<div class="flex justify-end mb-3"><button id="density-export-btn" class="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">↓ Export All</button></div>`;
  html += buildTable(sorted);
  if (isLoading) html += `<div class="mt-4 bg-white border border-gray-200 rounded-lg overflow-hidden"><table class="w-full text-sm"><tbody class="divide-y">${buildSkeletonRows(3)}</tbody></table></div>`;

  $resultsArea.innerHTML = html;

  $('density-export-btn')?.addEventListener('click', () => downloadDensityResults(results));
  $resultsArea.querySelectorAll('[data-col-sort]').forEach(th => th.addEventListener('click', () => {
    const id = th.dataset.colSort;
    sortState = { id, desc: sortState.id === id ? !sortState.desc : id !== 'domain' };
    renderResults();
  }));
  $resultsArea.querySelectorAll('[data-expand-domain]').forEach(tr => tr.addEventListener('click', () => {
    expandedDomain = expandedDomain === tr.dataset.expandDomain ? null : tr.dataset.expandDomain;
    renderResults();
  }));
  requestAnimationFrame(() => $resultsArea.querySelectorAll('[data-bar-target]').forEach(el => { el.style.width = el.dataset.barTarget; }));
}

// ─── Tabs & Sort ───────────────────────────────────────────────────────────

function activateTab(tabId) {
  activeTab = tabId;
  $tabs.forEach(t => {
    const on = t.dataset.tab === activeTab;
    t.classList.toggle('border-emerald-500', on);
    t.classList.toggle('text-emerald-600', on);
    t.classList.toggle('border-transparent', !on);
    t.classList.toggle('text-gray-500', !on);
  });
  $tabPanels.forEach(p => p.classList.toggle('hidden', p.dataset.tabPanel !== activeTab));
}

function activateSortBtn() {
  $sortBtns.forEach(b => {
    const on = b.dataset.sort === sortOption;
    b.classList.toggle('bg-emerald-100', on);
    b.classList.toggle('text-emerald-700', on);
    b.classList.toggle('border-emerald-300', on);
    b.classList.toggle('bg-white', !on);
    b.classList.toggle('text-gray-500', !on);
    b.classList.toggle('border-gray-300', !on);
  });
}

// ─── Search Handlers ───────────────────────────────────────────────────────

function showSearchDropdown(urls) {
  if (!urls?.length) { $searchDropdown.classList.add('hidden'); return; }
  $searchDropdown.innerHTML = urls.map(u => `<div class="px-3 py-2 text-sm text-gray-700 hover:bg-emerald-50 cursor-pointer border-b border-gray-100 last:border-0" data-url="${escapeAttr(u)}">${escapeHtml(u)}</div>`).join('');
  $searchDropdown.classList.remove('hidden');
  $searchDropdown.querySelectorAll('[data-url]').forEach(el => el.addEventListener('click', () => {
    $searchInput.value = el.dataset.url;
    $searchDropdown.classList.add('hidden');
    loadSingleFromIndex(el.dataset.url);
  }));
}

function handleSearchInput() {
  const val = $searchInput.value.trim();
  if (val.length < 2) { $searchDropdown.classList.add('hidden'); return; }
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => fetchUrlSuggestions(val).then(showSearchDropdown), 200);
}

function handleSearch() {
  const val = $searchInput.value.trim();
  if (!val) return;
  $searchDropdown.classList.add('hidden');
  const domains = [...new Set(val.split(/[\r\n,]+/).map(d => cleanDomain(d.trim())).filter(Boolean))];
  if (domains.length > 1) loadBatchFromIndex(domains);
  else if (domains.length === 1) loadSingleFromIndex(domains[0]);
  $searchInput.value = '';
}

// ─── Event Bindings ────────────────────────────────────────────────────────

$tabs.forEach(btn => btn.addEventListener('click', () => activateTab(btn.dataset.tab)));
$sortBtns.forEach(btn => btn.addEventListener('click', () => {
  sortOption = btn.dataset.sort;
  sortState = { id: 'score', desc: sortOption === 'densest' };
  activateSortBtn();
  renderResults();
}));
$searchBtn?.addEventListener('click', handleSearch);
$searchInput?.addEventListener('input', handleSearchInput);
$searchInput?.addEventListener('keydown', e => { if (e.key === 'Enter') handleSearch(); });
$searchInput?.addEventListener('focus', () => { if ($searchInput.value.trim().length >= 2) handleSearchInput(); });
$searchInput?.addEventListener('blur', () => setTimeout(() => $searchDropdown?.classList.add('hidden'), 150));
$fileInput?.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => { const domains = parseDomainsFromFile(ev.target.result); if (domains.length) loadBatchFromIndex(domains); };
  reader.readAsText(file);
  $fileInput.value = '';
});
$geoBtn?.addEventListener('click', () => analyzeGeo($geoSelect?.value));
$clearBtn?.addEventListener('click', () => { results = []; expandedDomain = null; renderResults(); });
$infoBtn?.addEventListener('click', () => $modalBackdrop?.classList.remove('hidden'));
$modalClose?.addEventListener('click', () => $modalBackdrop?.classList.add('hidden'));
$modalBackdrop?.addEventListener('click', e => { if (e.target === $modalBackdrop) $modalBackdrop.classList.add('hidden'); });

// ─── Init ──────────────────────────────────────────────────────────────────

activateTab('search');
activateSortBtn();
renderResults();
