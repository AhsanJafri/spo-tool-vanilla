/**
 * Duplicate Paths View
 * Renders the duplicate supply path detection view.
 *
 * Two modes:
 * - Publisher mode: Shows SSPs reachable via multiple paths from a publisher
 * - SSP mode: Shows publishers reachable via multiple paths from an SSP
 *
 * @module views/duplicatePaths
 */

import { getMockPublisherAnalysis, getMockSSPAnalysis } from '../utils/mockDuplicateData.js';
import { downloadDuplicateAll } from '../utils/duplicateExport.js';
import { createDuplicatePathRow } from '../components/duplicatePathRow.js';

/* ---------- SVG icon strings ---------- */

const GIT_FORK_SVG = `<svg class="duplicate-paths__title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`;

const GLOBE_SVG = `<svg class="duplicate-paths__mode-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;

const BUILDING_SVG = `<svg class="duplicate-paths__mode-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`;

const DOWNLOAD_SVG = `<svg class="duplicate-paths__export-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

const EMPTY_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`;

/* ---------- Descriptions per mode ---------- */
const MODE_DESCRIPTIONS = {
  publisher: 'Find SSPs reachable via multiple paths from a publisher (supply chain redundancy).',
  ssp: 'Find publishers reachable via multiple paths from an SSP (potential double-bidding).',
};

const EMPTY_DESCRIPTIONS = {
  publisher: 'All SSPs in this supply chain are reachable via single paths.',
  ssp: 'All publishers are reachable via single paths from this SSP.',
};

/**
 * Create the Duplicate Paths view.
 * @returns {{ element: HTMLElement, destroy: Function }}
 */
export function createDuplicatePathsView() {
  const container = document.createElement('div');
  container.className = 'duplicate-paths';

  // --- State ---
  let searchMode = 'publisher';
  let domainInput = 'wooga.com';
  /** @type {import('../types/constants.js').LiveDuplicateAnalysis | null} */
  let analysis = null;

  // --- Build static DOM structure ---
  container.innerHTML = buildShell();

  // --- Cache DOM references ---
  const subtitleEl = container.querySelector('[data-ref="subtitle"]');
  const publisherBtn = container.querySelector('[data-ref="mode-publisher"]');
  const sspBtn = container.querySelector('[data-ref="mode-ssp"]');
  const domainInputEl = container.querySelector('[data-ref="domain-input"]');
  const summaryRow = container.querySelector('[data-ref="summary-row"]');
  const summaryText = container.querySelector('[data-ref="summary-text"]');
  const statsRow = container.querySelector('[data-ref="stats-row"]');
  const bodyEl = container.querySelector('[data-ref="body"]');

  // --- Event handlers ---
  publisherBtn.addEventListener('click', () => {
    searchMode = 'publisher';
    domainInput = 'wooga.com';
    analysis = getMockPublisherAnalysis();
    render();
  });

  sspBtn.addEventListener('click', () => {
    searchMode = 'ssp';
    domainInput = 'openx.com';
    analysis = getMockSSPAnalysis();
    render();
  });

  // --- Initial load ---
  analysis = getMockPublisherAnalysis();
  render();

  /**
   * Full re-render of dynamic content.
   */
  function render() {
    // Update subtitle
    subtitleEl.textContent = MODE_DESCRIPTIONS[searchMode];

    // Update mode toggle
    publisherBtn.classList.toggle('duplicate-paths__mode-btn--active', searchMode === 'publisher');
    sspBtn.classList.toggle('duplicate-paths__mode-btn--active', searchMode === 'ssp');

    // Update domain input
    domainInputEl.value = domainInput;

    // Summary & stats
    if (analysis && analysis.duplicates.length > 0) {
      renderSummary();
      renderStats();
      summaryRow.style.display = '';
      statsRow.style.display = '';
    } else {
      summaryRow.style.display = 'none';
      statsRow.style.display = 'none';
    }

    // Body content
    renderBody();
  }

  function renderSummary() {
    const entityLabel = analysis.mode === 'publisher' ? 'SSPs' : 'publishers';
    summaryText.innerHTML = `Found <strong>${analysis.duplicates.length}</strong> ${entityLabel} with multiple paths`;
  }

  function renderStats() {
    const dupes = analysis.duplicates;
    const criticalCount = dupes.filter(d => d.severity === 'critical').length;
    const warningCount = dupes.filter(d => d.severity === 'warning').length;
    const infoCount = dupes.filter(d => d.severity === 'info').length;

    statsRow.innerHTML = '';

    const cards = [
      { value: dupes.length, label: 'Total', modifier: '' },
      { value: criticalCount, label: 'Critical', modifier: '--critical' },
      { value: warningCount, label: 'Warning', modifier: '--warning' },
      { value: infoCount, label: 'Info', modifier: '--info' },
    ];

    for (const card of cards) {
      const el = document.createElement('div');
      el.className = `duplicate-paths__stat-card${card.modifier ? ' duplicate-paths__stat-card' + card.modifier : ''}`;
      el.innerHTML = `<span class="duplicate-paths__stat-value">${card.value}</span><span class="duplicate-paths__stat-label">${card.label}</span>`;
      statsRow.appendChild(el);
    }
  }

  function renderBody() {
    bodyEl.innerHTML = '';

    if (!analysis) {
      bodyEl.innerHTML = `<div class="duplicate-paths__loading"><span class="spinner"></span>Loading analysis...</div>`;
      return;
    }

    if (analysis.duplicates.length === 0) {
      bodyEl.innerHTML = `
        <div class="duplicate-paths__empty">
          <div class="duplicate-paths__empty-icon">${EMPTY_ICON_SVG}</div>
          <p class="duplicate-paths__empty-title">No duplicate paths found</p>
          <p class="duplicate-paths__empty-desc">${EMPTY_DESCRIPTIONS[searchMode]}</p>
        </div>`;
      return;
    }

    // Export button
    const exportRow = document.createElement('div');
    exportRow.className = 'duplicate-paths__export-row';
    const exportBtn = document.createElement('button');
    exportBtn.className = 'duplicate-paths__export-btn';
    exportBtn.innerHTML = `${DOWNLOAD_SVG} Export All`;
    exportBtn.addEventListener('click', () => downloadDuplicateAll(analysis));
    exportRow.appendChild(exportBtn);
    bodyEl.appendChild(exportRow);

    // Results container
    const results = document.createElement('div');
    results.className = 'duplicate-paths__results';

    for (const duplicate of analysis.duplicates) {
      results.appendChild(createDuplicatePathRow(duplicate, searchMode === 'ssp'));
    }

    bodyEl.appendChild(results);
  }

  function destroy() {
    container.innerHTML = '';
  }

  return { element: container, destroy };
}

/**
 * Build the static HTML shell for the view.
 * @returns {string}
 */
function buildShell() {
  return `
    <div class="duplicate-paths__header">
      <div class="duplicate-paths__title-row">
        <div>
          <h2 class="duplicate-paths__title">
            ${GIT_FORK_SVG}
            Duplicate Paths Detection
          </h2>
          <p class="duplicate-paths__subtitle" data-ref="subtitle"></p>
        </div>
      </div>

      <div class="duplicate-paths__controls">
        <div class="duplicate-paths__mode-toggle">
          <button class="duplicate-paths__mode-btn duplicate-paths__mode-btn--active" data-ref="mode-publisher">
            ${GLOBE_SVG}
            Publisher
          </button>
          <button class="duplicate-paths__mode-btn" data-ref="mode-ssp">
            ${BUILDING_SVG}
            SSP
          </button>
        </div>

        <div class="duplicate-paths__domain-wrap">
          <input
            type="text"
            class="duplicate-paths__domain-input"
            data-ref="domain-input"
            readonly
          />
        </div>
      </div>

      <div class="duplicate-paths__summary" data-ref="summary-row" style="display:none;">
        <span class="duplicate-paths__summary-text" data-ref="summary-text"></span>
      </div>

      <div class="duplicate-paths__stats" data-ref="stats-row" style="display:none;"></div>
    </div>

    <div class="duplicate-paths__body" data-ref="body"></div>
  `;
}

/**
 * Initialize the duplicate paths view (entry point for router).
 * Mounts the view into the provided container element.
 * @param {HTMLElement} container - The view container element from the DOM.
 * @param {Object} [store] - The application store (unused for mock mode).
 */
export function initDuplicatePathsView(container, store) {
  const view = createDuplicatePathsView();
  container.appendChild(view.element);
}
