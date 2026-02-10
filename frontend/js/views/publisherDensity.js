/**
 * Publisher Density View
 * Vanilla JS port of PublisherDensityView.tsx.
 * Renders the publisher density scoring view with multi-domain input,
 * sortable results table, expandable rows, and CSV export.
 *
 * @module views/publisherDensity
 */

import {
  analyzeSingle,
  analyzeBatch,
  analyzeGeo,
  clearResults,
  subscribeDensity,
  getDensityState,
} from '../state/densityState.js';
import { GEO_OPTIONS } from '../services/liveAdsTxtFetcher.js';
import { downloadDensityResults } from '../utils/densityExport.js';
import { createDensityProgressBar } from '../components/densityProgressBar.js';
import { DENSITY_TIER_CONFIG, getDensityTier } from '../types/constants.js';

// ── Sorting helpers ─────────────────────────────────────────────────────

const COLUMNS = [
  { id: 'domain',       label: 'Domain',        sortable: true,  accessor: (r) => r.domain },
  { id: 'score',        label: 'Density Score',  sortable: true,  accessor: (r) => r.score?.score ?? 0, wide: true },
  { id: 'directCount',  label: 'DIRECT',         sortable: true,  accessor: (r) => r.score?.metrics.directCount ?? 0 },
  { id: 'resellerCount',label: 'Resellers',      sortable: true,  accessor: (r) => r.score?.metrics.resellerCount ?? 0 },
  { id: 'directPct',    label: 'Direct %',       sortable: true,  accessor: (r) => r.score?.metrics.directPct ?? 0 },
  { id: 'uniqueSSPs',   label: 'Unique Sellers', sortable: true,  accessor: (r) => r.score?.metrics.uniqueSSPs ?? 0 },
  { id: 'totalEntries', label: 'ads.txt Lines',  sortable: true,  accessor: (r) => r.score?.metrics.totalEntries ?? 0 },
];

/**
 * @param {Object[]} results - Array of DensityResult objects with status==='success'.
 * @param {{ id: string, desc: boolean }} sort
 * @returns {Object[]}
 */
function sortResults(results, sort) {
  const col = COLUMNS.find((c) => c.id === sort.id);
  if (!col) return results;

  const sorted = [...results].sort((a, b) => {
    const va = col.accessor(a);
    const vb = col.accessor(b);
    if (typeof va === 'string') return va.localeCompare(vb);
    return va - vb;
  });

  return sort.desc ? sorted.reverse() : sorted;
}

// ── Tier distribution ───────────────────────────────────────────────────

function computeTierCounts(successResults) {
  const counts = { lean: 0, moderate: 0, dense: 0, heavy: 0, extreme: 0 };
  for (const r of successResults) {
    if (r.score) counts[r.score.tier] = (counts[r.score.tier] || 0) + 1;
  }
  return counts;
}

// ── View factory ────────────────────────────────────────────────────────

/**
 * Create the Publisher Density view.
 * @returns {{ element: HTMLElement, destroy: () => void }}
 */
export function createPublisherDensityView() {
  const container = document.createElement('div');
  container.className = 'view-publisher-density';

  // Local UI state
  let activeTab = 'geo';     // 'search' | 'upload' | 'geo'
  let sortState = { id: 'score', desc: true };
  let sortOption = 'densest'; // 'densest' | 'leanest'
  let expandedDomain = null;
  const unsubs = [];

  // ── Build static skeleton ───────────────────────────────────────────

  container.innerHTML = buildShell();

  // ── Grab references ─────────────────────────────────────────────────

  const $header          = container.querySelector('.density__header');
  const $subtitleCount   = container.querySelector('.density__subtitle-count');
  const $clearBtn        = container.querySelector('[data-action="clear"]');
  const $tabs            = container.querySelectorAll('.density__tab');
  const $tabPanels       = container.querySelectorAll('[data-tab-panel]');
  const $searchInput     = container.querySelector('[data-input="search"]');
  const $searchBtn       = container.querySelector('[data-action="search"]');
  const $fileLabel       = container.querySelector('.density__file-label');
  const $fileInput       = container.querySelector('.density__file-input');
  const $geoSelect       = container.querySelector('[data-input="geo"]');
  const $geoBtn          = container.querySelector('[data-action="geo"]');
  const $progressWrap    = container.querySelector('.density__progress');
  const $progressDomain  = container.querySelector('[data-progress="domain"]');
  const $progressCount   = container.querySelector('[data-progress="count"]');
  const $progressFill    = container.querySelector('.density__progress-fill');
  const $sortGroup       = container.querySelector('.density__sort-group');
  const $sortBtns        = container.querySelectorAll('.density__sort-btn');
  const $resultsArea     = container.querySelector('.density__results');
  const $infoBtn         = container.querySelector('.density__info-btn');

  // ── Methodology modal ───────────────────────────────────────────────

  const $modalBackdrop = container.querySelector('.modal-backdrop');
  const $modalClose    = container.querySelector('.density__modal-close');

  $infoBtn.addEventListener('click', () => $modalBackdrop.classList.add('open'));
  $modalClose.addEventListener('click', () => $modalBackdrop.classList.remove('open'));
  $modalBackdrop.addEventListener('click', (e) => {
    if (e.target === $modalBackdrop) $modalBackdrop.classList.remove('open');
  });

  // ── Tab switching ───────────────────────────────────────────────────

  $tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      $tabs.forEach((t) => t.classList.toggle('density__tab--active', t.dataset.tab === activeTab));
      $tabPanels.forEach((p) => (p.hidden = p.dataset.tabPanel !== activeTab));
    });
  });

  // Activate default tab
  $tabs.forEach((t) => t.classList.toggle('density__tab--active', t.dataset.tab === activeTab));
  $tabPanels.forEach((p) => (p.hidden = p.dataset.tabPanel !== activeTab));

  // ── Search tab ──────────────────────────────────────────────────────

  function handleSearch() {
    const val = $searchInput.value.trim();
    if (val) {
      // Support multi-line pasting in the single input too
      const domains = val.split(/[\r\n,]+/).map((d) => d.trim()).filter(Boolean);
      if (domains.length > 1) {
        analyzeBatch(domains);
      } else {
        analyzeSingle(val);
      }
      $searchInput.value = '';
    }
  }

  $searchBtn.addEventListener('click', handleSearch);
  $searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSearch();
  });

  // ── Upload tab ──────────────────────────────────────────────────────

  $fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target.result;
      const domains = text.split(/[\r\n,]+/).map((d) => d.trim()).filter(Boolean).slice(0, 10000);
      if (domains.length > 0) analyzeBatch(domains);
    };
    reader.readAsText(file);
    $fileInput.value = '';
  });

  // ── Geo tab ─────────────────────────────────────────────────────────

  $geoBtn.addEventListener('click', () => analyzeGeo($geoSelect.value));

  // ── Clear button ────────────────────────────────────────────────────

  $clearBtn.addEventListener('click', () => {
    clearResults();
    expandedDomain = null;
  });

  // ── Sort buttons ────────────────────────────────────────────────────

  $sortBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sortOption = btn.dataset.sort;
      if (sortOption === 'densest') sortState = { id: 'score', desc: true };
      else sortState = { id: 'score', desc: false };
      $sortBtns.forEach((b) => b.classList.toggle('density__sort-btn--active', b.dataset.sort === sortOption));
      renderResults();
    });
  });

  // Activate default sort
  $sortBtns.forEach((b) => b.classList.toggle('density__sort-btn--active', b.dataset.sort === sortOption));

  // ── Auto-load US GEO on mount ───────────────────────────────────────

  analyzeGeo('US');

  // ── Subscribe to state ──────────────────────────────────────────────

  unsubs.push(subscribeDensity('results', renderResults));
  unsubs.push(subscribeDensity('isLoading', renderLoadingState));
  unsubs.push(subscribeDensity('progress', renderProgress));

  // Initial render
  renderResults();
  renderLoadingState(getDensityState().isLoading);
  renderProgress(getDensityState().progress);

  // ── Render functions ────────────────────────────────────────────────

  function renderLoadingState(isLoading) {
    $searchBtn.disabled = isLoading;
    $searchInput.disabled = isLoading;
    $geoBtn.disabled = isLoading;
    $geoSelect.disabled = isLoading;
    $fileLabel.classList.toggle('density__file-label--disabled', isLoading);
    $fileInput.disabled = isLoading;
    $searchBtn.textContent = isLoading ? 'Loading...' : 'Analyze';
    $geoBtn.textContent = isLoading ? 'Loading...' : 'Load Top Publishers';
  }

  function renderProgress(progress) {
    if (!progress || progress.total <= 1) {
      $progressWrap.hidden = true;
      return;
    }
    $progressWrap.hidden = false;
    $progressDomain.textContent = `Fetching ${progress.currentDomain}...`;
    $progressCount.textContent = `${progress.completed} / ${progress.total}`;
    const pct = (progress.completed / progress.total) * 100;
    $progressFill.style.width = `${pct}%`;
  }

  function renderResults() {
    const { results, isLoading } = getDensityState();
    const successResults = results.filter((r) => r.status === 'success' && r.score);
    const errorResults = results.filter((r) => r.status === 'error');

    // Update subtitle count
    if (successResults.length > 0) {
      $subtitleCount.textContent = `(${successResults.length} publisher${successResults.length !== 1 ? 's' : ''})`;
    } else {
      $subtitleCount.textContent = '';
    }

    // Show/hide clear button
    $clearBtn.hidden = results.length === 0;

    // Show/hide sort group
    $sortGroup.hidden = successResults.length === 0;

    // Build results area content
    if (successResults.length === 0 && !isLoading) {
      $resultsArea.innerHTML = buildEmptyState();
      return;
    }

    if (successResults.length === 0 && isLoading) {
      $resultsArea.innerHTML = buildSkeletonTable();
      return;
    }

    const sorted = sortResults(successResults, sortState);
    const tierCounts = computeTierCounts(successResults);

    let html = '';

    // Summary stats
    html += buildSummaryStats(successResults, tierCounts);

    // Tier distribution chips
    html += buildTierDistribution(tierCounts);

    // Error summary
    if (errorResults.length > 0) {
      html += `<div class="density__error-summary">${errorResults.length} domain${errorResults.length !== 1 ? 's' : ''} failed: ${errorResults.map((r) => r.domain).join(', ')}</div>`;
    }

    // Export row
    html += `<div class="density__export-row"><button class="density__export-btn" data-action="export">&#x21E9; Export All</button></div>`;

    // Table
    html += buildTable(sorted);

    // Skeleton rows if still loading
    if (isLoading) {
      html += buildSkeletonRows(3);
    }

    $resultsArea.innerHTML = html;

    // Wire up export button
    const $exportBtn = $resultsArea.querySelector('[data-action="export"]');
    if ($exportBtn) {
      $exportBtn.addEventListener('click', () => downloadDensityResults(results));
    }

    // Wire up sortable column headers
    $resultsArea.querySelectorAll('.density__th--sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const colId = th.dataset.col;
        if (sortState.id === colId) {
          sortState = { id: colId, desc: !sortState.desc };
        } else {
          sortState = { id: colId, desc: colId !== 'domain' };
        }
        renderResults();
      });
    });

    // Wire up expandable rows
    $resultsArea.querySelectorAll('.density__row--expandable').forEach((tr) => {
      tr.addEventListener('click', () => {
        const domain = tr.dataset.domain;
        expandedDomain = expandedDomain === domain ? null : domain;
        renderResults();
      });
    });

    // Animate progress bar fills after DOM insert
    requestAnimationFrame(() => {
      $resultsArea.querySelectorAll('.density-bar__fill').forEach((fill) => {
        const target = fill.dataset.target;
        if (target) fill.style.width = target;
      });
    });
  }

  // ── HTML Builders ───────────────────────────────────────────────────

  function buildShell() {
    return `
      <div class="density__header">
        <div class="density__header-top">
          <div>
            <h2 class="density__title">
              <svg class="density__title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              Publisher Density Score
              <button class="density__info-btn" title="How is the density score calculated?">&#9432;</button>
            </h2>
            <p class="density__subtitle">
              Analyze how bloated publisher ads.txt files are — higher scores indicate denser supply chains
              <span class="density__subtitle-count"></span>
            </p>
          </div>
          <div class="density__header-actions">
            <button class="btn btn-secondary btn-sm" data-action="clear" hidden>Clear</button>
          </div>
        </div>

        <!-- Tabs -->
        <div class="density__tabs">
          <button class="density__tab" data-tab="search">Search</button>
          <button class="density__tab" data-tab="upload">Upload</button>
          <button class="density__tab" data-tab="geo">Top by GEO</button>
        </div>

        <!-- Tab panels -->
        <div class="density__tab-content" data-tab-panel="search" hidden>
          <input class="density__input" type="text" data-input="search" placeholder="Enter domain (e.g., cnn.com)" />
          <button class="density__score-btn" data-action="search">Analyze</button>
        </div>

        <div class="density__tab-content" data-tab-panel="upload" hidden>
          <label class="density__file-label">
            &#x1F4C2; Choose .txt or .csv file (one domain per line, max 10k)
            <input type="file" class="density__file-input" accept=".txt,.csv" />
          </label>
        </div>

        <div class="density__tab-content" data-tab-panel="geo">
          <select class="density__select" data-input="geo">
            ${GEO_OPTIONS.map((g) => `<option value="${g.code}">${g.label} (${g.code})</option>`).join('')}
          </select>
          <button class="density__score-btn" data-action="geo">Load Top Publishers</button>
        </div>

        <!-- Progress -->
        <div class="density__progress" hidden>
          <div class="density__progress-info">
            <span data-progress="domain"></span>
            <span data-progress="count"></span>
          </div>
          <div class="density__progress-track">
            <div class="density__progress-fill" style="width:0%"></div>
          </div>
        </div>

        <!-- Sort -->
        <div class="density__sort-group" hidden>
          <button class="density__sort-btn" data-sort="densest">Densest First</button>
          <button class="density__sort-btn" data-sort="leanest">Leanest First</button>
        </div>
      </div>

      <div class="density__results"></div>

      <!-- Methodology modal -->
      ${buildMethodologyModal()}
    `;
  }

  function buildEmptyState() {
    return `
      <div class="density__empty">
        <div class="density__empty-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
        </div>
        <h3>No Results Yet</h3>
        <p>Search for a domain, upload a list, or load top publishers by GEO to get started.</p>
      </div>`;
  }

  function buildSummaryStats(successResults, tierCounts) {
    const avgScore = successResults.length > 0
      ? Math.round(successResults.reduce((s, r) => s + (r.score?.score ?? 0), 0) / successResults.length)
      : 0;
    const totalEntries = successResults.reduce((s, r) => s + (r.score?.metrics.totalEntries ?? 0), 0);

    return `
      <div class="density__summary">
        <div class="density__stat-card">
          <div class="density__stat-value">${successResults.length}</div>
          <div class="density__stat-label">Publishers Scored</div>
        </div>
        <div class="density__stat-card">
          <div class="density__stat-value">${avgScore}</div>
          <div class="density__stat-label">Avg Density Score</div>
        </div>
        <div class="density__stat-card">
          <div class="density__stat-value">${totalEntries.toLocaleString()}</div>
          <div class="density__stat-label">Total ads.txt Lines</div>
        </div>
      </div>`;
  }

  function buildTierDistribution(tierCounts) {
    const tiers = ['lean', 'moderate', 'dense', 'heavy', 'extreme'];
    return `
      <div class="density__tier-dist">
        ${tiers.map((t) => `
          <div class="density__tier-chip density__tier-chip--${t}">
            <span class="density__tier-chip-count">${tierCounts[t] || 0}</span>
            <span>${DENSITY_TIER_CONFIG[t].label}</span>
          </div>
        `).join('')}
      </div>`;
  }

  function buildTable(sorted) {
    const thHtml = COLUMNS.map((col) => {
      const isSorted = sortState.id === col.id;
      const arrow = isSorted ? (sortState.desc ? '&#x25BC;' : '&#x25B2;') : '&#x25B4;';
      const sortedClass = isSorted ? ' density__th--sorted' : '';
      const sortableClass = col.sortable ? ' density__th--sortable' : '';
      const width = col.wide ? ' style="width:15rem"' : '';
      return `<th class="${sortableClass}${sortedClass}" data-col="${col.id}"${width}>${col.label}${col.sortable ? `<span class="density__sort-arrow">${arrow}</span>` : ''}</th>`;
    }).join('');

    const rowsHtml = sorted.map((r) => buildRow(r)).join('');

    return `
      <div class="density__table-wrap">
        <table class="density__table">
          <thead><tr>${thHtml}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
  }

  function buildRow(r) {
    const s = r.score;
    if (!s) return '';

    const tier = s.tier;
    const tierMod = tier;

    // Progress bar (rendered inline as HTML)
    const barHtml = `
      <div class="density-bar density-bar--sm">
        <div class="density-bar__track">
          <div class="density-bar__fill density-bar__fill--${tierMod}" data-target="${Math.min(100, Math.max(0, s.score))}%" style="width:0%"></div>
        </div>
        <span class="density-bar__score">${s.score}</span>
        <span class="density-bar__badge density-bar__badge--${tierMod}">${DENSITY_TIER_CONFIG[tier].label}</span>
      </div>`;

    const isExpanded = expandedDomain === r.domain;

    let html = `<tr class="density__row--expandable" data-domain="${escapeAttr(r.domain)}">
      <td class="density__cell-domain">${escapeHtml(r.domain)}</td>
      <td>${barHtml}</td>
      <td class="density__cell-muted">${s.metrics.directCount.toLocaleString()}</td>
      <td class="density__cell-muted">${s.metrics.resellerCount.toLocaleString()}</td>
      <td class="density__cell-muted">${s.metrics.directPct}%</td>
      <td class="density__cell-muted">${s.metrics.uniqueSSPs}</td>
      <td class="density__cell-muted">${s.metrics.totalEntries.toLocaleString()}</td>
    </tr>`;

    if (isExpanded) {
      html += buildDetailRow(s);
    }

    return html;
  }

  function buildDetailRow(s) {
    const directDomains = s.metrics.directDomains || [];
    const resellerDomains = s.metrics.resellerDomains || [];

    return `
      <tr class="density__detail-row">
        <td colspan="${COLUMNS.length}">
          <div class="density__detail-content">
            <div class="density__detail-grid">
              <div class="density__detail-item">
                <span class="density__detail-label">Volume Score</span>
                <span class="density__detail-value">${Math.min(100, s.metrics.totalEntries / 25).toFixed(1)} / 100 (40% weight)</span>
              </div>
              <div class="density__detail-item">
                <span class="density__detail-label">Reseller Score</span>
                <span class="density__detail-value">${Math.min(100, s.metrics.resellerCount / 20).toFixed(1)} / 100 (35% weight)</span>
              </div>
              <div class="density__detail-item">
                <span class="density__detail-label">SSP Spread Score</span>
                <span class="density__detail-value">${Math.min(100, s.metrics.uniqueSSPs).toFixed(1)} / 100 (25% weight)</span>
              </div>
              <div class="density__detail-item">
                <span class="density__detail-label">DIRECT Domains (${directDomains.length})</span>
                <div class="density__detail-domains">${directDomains.length > 0 ? directDomains.map(escapeHtml).join('<br>') : '<em>None</em>'}</div>
              </div>
              <div class="density__detail-item">
                <span class="density__detail-label">RESELLER Domains (${resellerDomains.length})</span>
                <div class="density__detail-domains">${resellerDomains.length > 0 ? resellerDomains.map(escapeHtml).join('<br>') : '<em>None</em>'}</div>
              </div>
            </div>
          </div>
        </td>
      </tr>`;
  }

  function buildSkeletonTable() {
    return `
      <div class="density__table-wrap">
        <table class="density__table">
          <thead><tr>${COLUMNS.map((c) => `<th>${c.label}</th>`).join('')}</tr></thead>
          <tbody>${buildSkeletonRows(6)}</tbody>
        </table>
      </div>`;
  }

  function buildSkeletonRows(count) {
    let rows = '';
    for (let i = 0; i < count; i++) {
      rows += `<tr class="density__skeleton-row">
        <td><div class="density__skeleton density__skeleton--medium"></div></td>
        <td><div class="density__skeleton density__skeleton--long"></div><div class="density__skeleton density__skeleton--bar"></div></td>
        <td><div class="density__skeleton density__skeleton--short"></div></td>
        <td><div class="density__skeleton density__skeleton--short"></div></td>
        <td><div class="density__skeleton density__skeleton--short"></div></td>
        <td><div class="density__skeleton density__skeleton--short"></div></td>
        <td><div class="density__skeleton density__skeleton--short"></div></td>
      </tr>`;
    }
    return rows;
  }

  function buildMethodologyModal() {
    return `
      <div class="modal-backdrop">
        <div class="modal" style="max-width:36rem;max-height:85vh;display:flex;flex-direction:column;overflow:hidden;" onclick="event.stopPropagation()">
          <div class="density__modal-header">
            <div class="density__modal-header-left">
              <div class="density__modal-header-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              </div>
              <div>
                <div class="density__modal-header-title">How Density Score Works</div>
                <div class="density__modal-header-sub">Scoring methodology</div>
              </div>
            </div>
            <button class="density__modal-close">&times;</button>
          </div>
          <div class="density__modal-body">
            <p>The density score (0-100) measures how <strong>bloated</strong> a publisher's ads.txt file is. A higher score means a more cluttered supply chain — more intermediaries, more fraud risk, more fees.</p>

            <div>
              <h3>Three Weighted Factors</h3>
              <div class="density__modal-factor">
                <div class="density__modal-factor-header">
                  <span class="density__modal-factor-name">Volume</span>
                  <span class="density__modal-factor-weight">40% weight</span>
                </div>
                <p class="density__modal-factor-desc"><code>min(100, totalEntries / 25)</code> — Raw size of the ads.txt file. 2,500+ entries maxes this out.</p>
              </div>
              <div class="density__modal-factor">
                <div class="density__modal-factor-header">
                  <span class="density__modal-factor-name">Reseller Volume</span>
                  <span class="density__modal-factor-weight">35% weight</span>
                </div>
                <p class="density__modal-factor-desc"><code>min(100, resellerCount / 20)</code> — Absolute number of RESELLER lines. 2,000+ resellers maxes this out.</p>
              </div>
              <div class="density__modal-factor">
                <div class="density__modal-factor-header">
                  <span class="density__modal-factor-name">SSP Spread</span>
                  <span class="density__modal-factor-weight">25% weight</span>
                </div>
                <p class="density__modal-factor-desc"><code>min(100, uniqueSSPs)</code> — Count of unique SSP domains. 100+ unique SSPs maxes this out.</p>
              </div>
            </div>

            <div class="density__modal-formula">score = round(volume x 0.40 + resellerVolume x 0.35 + sspSpread x 0.25)</div>

            <div>
              <h3>Tier Classification</h3>
              <div class="density__modal-tiers">
                <div class="density__modal-tier density__tier-chip--lean"><div class="density__modal-tier-score">0-20</div><div>Lean</div></div>
                <div class="density__modal-tier density__tier-chip--moderate"><div class="density__modal-tier-score">21-40</div><div>Moderate</div></div>
                <div class="density__modal-tier density__tier-chip--dense"><div class="density__modal-tier-score">41-60</div><div>Dense</div></div>
                <div class="density__modal-tier density__tier-chip--heavy"><div class="density__modal-tier-score">61-80</div><div>Heavy</div></div>
                <div class="density__modal-tier density__tier-chip--extreme"><div class="density__modal-tier-score">81-100</div><div>Extreme</div></div>
              </div>
            </div>

            <div class="density__modal-example">
              <h4>Example</h4>
              <p>A publisher with <strong>2,465 entries</strong>, <strong>1,780 resellers</strong>, and <strong>235 unique SSPs</strong> scores: round(98.6 x 0.40 + 89 x 0.35 + 100 x 0.25) = <strong>96 (Extreme)</strong>. Meanwhile a lean site with 14 entries, 0 resellers, and 7 SSPs scores just <strong>2 (Lean)</strong>.</p>
            </div>
          </div>
        </div>
      </div>`;
  }

  // ── Helpers ─────────────────────────────────────────────────────────

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function escapeAttr(str) {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── Cleanup ─────────────────────────────────────────────────────────

  function destroy() {
    unsubs.forEach((fn) => fn());
  }

  return { element: container, destroy };
}

/**
 * Legacy init function for backward compatibility.
 * @param {HTMLElement} container
 */
export function initPublisherDensityView(container) {
  const view = createPublisherDensityView();
  container.appendChild(view.element);
  return view;
}
