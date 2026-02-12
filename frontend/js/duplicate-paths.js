/**
 * Duplicate Paths - Page Script
 * Handles interactivity for the duplicate-paths.php page.
 *
 * PHP renders the full HTML shell. This script loads mock data,
 * updates DOM content, and wires up event listeners.
 */

import { getMockPublisherAnalysis, getMockSSPAnalysis } from './utils/mockDuplicateData.js';
import { downloadDuplicateAll } from './utils/duplicateExport.js';
import { createDuplicatePathRow } from './components/duplicatePathRow.js';

/* ---------- State ---------- */

let searchMode = 'publisher';
let domainInput = 'wooga.com';
let analysis = null;

/* ---------- Mode descriptions ---------- */

const MODE_DESCRIPTIONS = {
  publisher: 'Find SSPs reachable via multiple paths from a publisher (supply chain redundancy).',
  ssp: 'Find publishers reachable via multiple paths from an SSP (potential double-bidding).',
};

const EMPTY_DESCRIPTIONS = {
  publisher: 'All SSPs in this supply chain are reachable via single paths.',
  ssp: 'All publishers are reachable via single paths from this SSP.',
};

/* ---------- DOM references ---------- */

const subtitleEl = document.getElementById('dp-subtitle');
const publisherBtn = document.getElementById('dp-mode-publisher');
const sspBtn = document.getElementById('dp-mode-ssp');
const domainInputEl = document.getElementById('dp-domain-input');
const summaryRow = document.getElementById('dp-summary-row');
const summaryText = document.getElementById('dp-summary-text');
const statsRow = document.getElementById('dp-stats-row');
const statTotalValue = document.getElementById('dp-stat-total-value');
const statCriticalValue = document.getElementById('dp-stat-critical-value');
const statWarningValue = document.getElementById('dp-stat-warning-value');
const statInfoValue = document.getElementById('dp-stat-info-value');
const bodyEl = document.getElementById('dp-body');

/* ---------- Event listeners ---------- */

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

/* ---------- Initial load ---------- */

analysis = getMockPublisherAnalysis();
render();

/* ---------- Render ---------- */

function render() {
  // Update subtitle
  subtitleEl.textContent = MODE_DESCRIPTIONS[searchMode];

  // Update mode toggle styling
  if (searchMode === 'publisher') {
    publisherBtn.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-indigo-600 text-white';
    sspBtn.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-white text-gray-700 hover:bg-gray-50';
  } else {
    publisherBtn.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-white text-gray-700 hover:bg-gray-50';
    sspBtn.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-indigo-600 text-white';
  }

  // Update domain input
  domainInputEl.value = domainInput;

  // Summary & stats
  if (analysis && analysis.duplicates.length > 0) {
    renderSummary();
    renderStats();
    summaryRow.classList.remove('hidden');
    statsRow.classList.remove('hidden');
  } else {
    summaryRow.classList.add('hidden');
    statsRow.classList.add('hidden');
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

  statTotalValue.textContent = dupes.length;
  statCriticalValue.textContent = criticalCount;
  statWarningValue.textContent = warningCount;
  statInfoValue.textContent = infoCount;
}

function renderBody() {
  bodyEl.innerHTML = '';

  if (!analysis) {
    bodyEl.innerHTML = '<div class="flex items-center justify-center py-16 text-gray-400"><span class="spinner mr-2"></span>Loading analysis...</div>';
    return;
  }

  if (analysis.duplicates.length === 0) {
    const emptyTemplate = document.getElementById('dp-empty-template');
    const emptyClone = emptyTemplate.content.cloneNode(true);
    const descEl = emptyClone.getElementById('dp-empty-desc');
    if (descEl) {
      descEl.textContent = EMPTY_DESCRIPTIONS[searchMode];
      // Remove the id so it doesn't conflict on repeat renders
      descEl.removeAttribute('id');
    }
    bodyEl.appendChild(emptyClone);
    return;
  }

  // Export button row
  const exportTemplate = document.getElementById('dp-export-template');
  const exportClone = exportTemplate.content.cloneNode(true);
  const exportBtn = exportClone.getElementById('dp-export-btn');
  exportBtn.removeAttribute('id');
  exportBtn.addEventListener('click', () => downloadDuplicateAll(analysis));
  bodyEl.appendChild(exportClone);

  // Results container
  const results = document.createElement('div');
  results.className = 'space-y-3';

  for (const duplicate of analysis.duplicates) {
    results.appendChild(createDuplicatePathRow(duplicate, searchMode === 'ssp'));
  }

  bodyEl.appendChild(results);
}
