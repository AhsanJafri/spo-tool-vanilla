/**
 * Chain Verification Page JS
 * Handles interactivity for the chain-verification.php page.
 * No reactive stores -- simple let variables + direct DOM updates.
 */

import { walkChain } from './services/chainWalker.js';
import { walkSspChain } from './services/sspChainWalker.js';
import { buildGraphFromChain } from './services/graphBuilder.js';
import { buildSspGraph } from './services/sspGraphBuilder.js';
import { buildGraphMaps } from './lib/graphData.js';
import { analyzeChains } from './utils/chainAnalysis.js';
import { renderHopVisualization } from './components/hopVisualization.js';
import { createSupplyChainTable } from './components/supplyChainTable.js';
import { renderChainPathDiagram } from './components/chainPathDiagram.js';

// ── State ────────────────────────────────────────────────────────────────

let searchMode = 'publisher'; // 'publisher' | 'ssp'
let status = 'idle'; // 'idle' | 'fetching' | 'complete' | 'error'
let progressDetail = '';
let errorMessage = '';
let chainResult = null; // raw result from walkChain / walkSspChain
let graphNodes = null; // Map from buildGraphMaps
let graphEdges = null; // Map from buildGraphMaps
let selectedHop = null;
let selectedDirection = null;
let expanded = false;
let currentTable = null;

// ── DOM references ───────────────────────────────────────────────────────

const subtitle = document.getElementById('subtitle');
const btnPublisher = document.getElementById('btn-publisher');
const btnSsp = document.getElementById('btn-ssp');
const domainInput = document.getElementById('domain-input');
const btnTrace = document.getElementById('btn-trace');
const traceBtnIcon = document.getElementById('trace-btn-icon');
const progressWrap = document.getElementById('progress-wrap');
const progressText = document.getElementById('progress-text');
const errorWrap = document.getElementById('error-wrap');
const errorText = document.getElementById('error-text');
const banner = document.getElementById('banner');
const bannerIcon = document.getElementById('banner-icon');
const bannerLabel = document.getElementById('banner-label');
const bannerDomain = document.getElementById('banner-domain');
const bannerConnections = document.getElementById('banner-connections');
const bannerIssues = document.getElementById('banner-issues');
const bannerValid = document.getElementById('banner-valid');
const hopVizContainer = document.getElementById('hop-viz-container');
const tableContainer = document.getElementById('table-container');

// ── SVG HTML strings ─────────────────────────────────────────────────────

const SEARCH_ICON_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
</svg>`;

const SPINNER_HTML = '<span class="spinner"></span>';

const GLOBE_ICON_SVG = `<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
</svg>`;

const BUILDING_ICON_SVG = `<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/>
    <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>
    <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>
    <path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>
</svg>`;

// ── Status maps ──────────────────────────────────────────────────────────

const STATUS_CSS_MAP = { VALID: 'valid', ISSUE: 'issue', WARNING: 'warning', UNVERIFIED: 'unverified' };

const BREAK_LABELS = {
    VALID: 'Valid',
    MISSING_IN_SELLERS_JSON: 'Missing in sellers.json',
    MISSING_IN_ADS_TXT: 'Missing in ads.txt',
    RELATIONSHIP_MISMATCH: 'Relationship Mismatch',
    DOMAIN_MISMATCH: 'Domain Mismatch',
    CONFIDENTIAL: 'Confidential',
    SELLERS_JSON_UNAVAILABLE: 'sellers.json Unavailable',
    CHAIN_BROKEN: 'Chain Broken',
};

// ── Analysis helper ──────────────────────────────────────────────────────

function computeAnalysis() {
    if (status !== 'complete' || !chainResult || !graphNodes || !graphEdges) return null;

    let selectedNodeId = null;

    if (searchMode === 'publisher' && chainResult.publisherDomain) {
        const pubDomain = chainResult.publisherDomain;
        for (const [nodeId, node] of graphNodes) {
            if (node.type === 'PUBLISHER' && node.domain === pubDomain) {
                selectedNodeId = nodeId;
                break;
            }
        }
    } else if (searchMode === 'ssp' && chainResult.sspDomain) {
        const sspDomain = chainResult.sspDomain;
        for (const [nodeId, node] of graphNodes) {
            if (node.type === 'SSP' && node.domain === sspDomain) {
                selectedNodeId = nodeId;
                break;
            }
        }
    }

    if (!selectedNodeId) return null;
    return analyzeChains(selectedNodeId, graphNodes, graphEdges, searchMode === 'ssp');
}

// ── UI update functions ──────────────────────────────────────────────────

function updateSubtitle() {
    subtitle.textContent = searchMode === 'publisher'
        ? 'Enter a publisher domain to trace the ads.txt + sellers.json supply chain.'
        : 'Enter an SSP domain to see upstream publishers and downstream intermediaries.';
}

function updateModeButtons() {
    if (searchMode === 'publisher') {
        btnPublisher.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-emerald-600 text-white';
        btnSsp.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors text-gray-600 hover:bg-gray-50';
    } else {
        btnPublisher.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors text-gray-600 hover:bg-gray-50';
        btnSsp.className = 'flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-emerald-600 text-white';
    }
    domainInput.placeholder = searchMode === 'publisher' ? 'e.g. wooga.com' : 'e.g. openx.com';
}

function updateControlsState() {
    const isFetching = status === 'fetching';
    domainInput.disabled = isFetching;
    btnTrace.disabled = isFetching || !domainInput.value.trim();

    if (isFetching) {
        traceBtnIcon.innerHTML = SPINNER_HTML;
    } else {
        traceBtnIcon.innerHTML = SEARCH_ICON_SVG;
    }
}

function updateProgress() {
    if (status === 'fetching' && progressDetail) {
        progressWrap.classList.remove('hidden');
        progressText.textContent = progressDetail;
    } else {
        progressWrap.classList.add('hidden');
    }
}

function updateError() {
    if (status === 'error' && errorMessage) {
        errorWrap.classList.remove('hidden');
        errorText.textContent = errorMessage;
    } else {
        errorWrap.classList.add('hidden');
    }
}

function updateBanner() {
    const analysis = computeAnalysis();

    if (status !== 'complete' || !analysis) {
        banner.classList.add('hidden');
        return;
    }

    banner.classList.remove('hidden');

    const isPub = searchMode === 'publisher';

    // Banner styling
    if (isPub) {
        banner.className = 'mb-6 rounded-lg px-5 py-4 flex items-center gap-4 bg-blue-50 border border-blue-200';
        bannerIcon.className = 'flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center bg-blue-100 text-blue-600';
        bannerIcon.innerHTML = GLOBE_ICON_SVG;
    } else {
        banner.className = 'mb-6 rounded-lg px-5 py-4 flex items-center gap-4 bg-purple-50 border border-purple-200';
        bannerIcon.className = 'flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center bg-purple-100 text-purple-600';
        bannerIcon.innerHTML = BUILDING_ICON_SVG;
    }

    bannerLabel.textContent = isPub
        ? 'Analyzing supply chain for'
        : 'Analyzing upstream & downstream for';

    bannerDomain.textContent = isPub
        ? (chainResult?.publisherDomain ?? '')
        : (chainResult?.sspDomain ?? '');

    const connCount = analysis.flatEdges.length;
    const issueCount = analysis.flatEdges.filter(e => e.edge.status !== 'VALID').length;
    const validCount = analysis.flatEdges.filter(e => e.edge.status === 'VALID').length;

    bannerConnections.textContent = `${connCount} connections`;
    bannerIssues.textContent = `${issueCount} issues`;
    bannerValid.textContent = `${validCount} valid`;
}

function updateResults() {
    const analysis = computeAnalysis();

    // Hop visualization (uses existing component that creates DOM elements)
    renderHopVisualization(hopVizContainer, {
        analysis,
        selectedHop,
        onHopClick: (hop) => {
            selectedHop = hop === selectedHop ? null : hop;
            selectedDirection = null;
            updateResults();
        },
        isSspMode: searchMode === 'ssp',
        expanded,
        onExpandToggle: () => {
            expanded = !expanded;
            updateResults();
        },
    });

    // Supply chain table
    if (analysis && analysis.flatEdges.length > 0) {
        const rootDomain = searchMode === 'ssp'
            ? chainResult?.sspDomain
            : chainResult?.publisherDomain;
        const maxHop = Math.max(...analysis.flatEdges.map(e => e.hop), 0);
        const nodes = graphNodes;
        const allEdges = analysis.flatEdges;

        // Filter edges
        let filtered = analysis.flatEdges;
        if (selectedHop !== null && selectedHop !== undefined) {
            filtered = filtered.filter(ce => ce.hop === selectedHop);
        }
        if (selectedDirection) {
            filtered = filtered.filter(ce => ce.edge.direction === selectedDirection);
        }

        // Convert ChainEdge[] to flat row data for createSupplyChainTable
        const tableData = filtered.map(ce => {
            const e = ce.edge;
            const fn = ce.fromNode ?? nodes.get(e.from);
            const tn = ce.toNode ?? nodes.get(e.to);
            return {
                status: e.status,
                statusCss: STATUS_CSS_MAP[e.status] || 'unverified',
                from: fn?.domain ?? e.from,
                to: tn?.domain ?? e.to,
                hop: ce.hop,
                relationship: e.relationship,
                sellerId: e.sellerId ?? tn?.sellerId ?? '',
                breakType: e.breakType ?? 'VALID',
                breakLabel: BREAK_LABELS[e.breakType] || e.breakType || 'Valid',
                _chainEdge: ce,
            };
        });

        const columns = [
            {
                id: 'status', header: 'Status', width: 100,
                render(val, row) {
                    const wrap = document.createElement('span');
                    wrap.style.display = 'flex';
                    wrap.style.alignItems = 'center';
                    wrap.style.gap = '0.25rem';
                    const dot = document.createElement('span');
                    dot.className = `supply-table__status-dot supply-table__status-dot--${row.statusCss}`;
                    wrap.appendChild(dot);
                    const txt = document.createElement('span');
                    txt.style.fontSize = '0.75rem';
                    txt.style.fontWeight = '600';
                    txt.textContent = val;
                    wrap.appendChild(txt);
                    return wrap;
                },
            },
            {
                id: 'from', header: 'From',
                render(v) {
                    const s = document.createElement('span');
                    s.className = 'font-mono text-xs';
                    s.textContent = v;
                    s.title = v;
                    return s;
                },
            },
            {
                id: 'to', header: 'To',
                render(v) {
                    const s = document.createElement('span');
                    s.className = 'font-mono text-xs';
                    s.textContent = v;
                    s.title = v;
                    return s;
                },
            },
            { id: 'hop', header: 'Hop', type: 'number', width: 60 },
            {
                id: 'relationship', header: 'Rel', width: 100,
                render(val) {
                    const b = document.createElement('span');
                    b.className = `supply-table__break-badge supply-table__break-badge--${val === 'DIRECT' ? 'valid' : 'warning'}`;
                    b.textContent = val;
                    return b;
                },
            },
            {
                id: 'sellerId', header: 'Seller ID',
                render(v) {
                    const s = document.createElement('span');
                    s.className = 'font-mono text-xs';
                    s.textContent = v;
                    s.title = v;
                    return s;
                },
            },
            {
                id: 'breakLabel', header: 'Issue',
                render(val, row) {
                    const css = row.breakType === 'VALID' ? 'valid' :
                        (row.status === 'ISSUE' ? 'issue' :
                            (row.status === 'WARNING' ? 'warning' : 'unverified'));
                    const b = document.createElement('span');
                    b.className = `supply-table__break-badge supply-table__break-badge--${css}`;
                    b.textContent = val;
                    return b;
                },
            },
            {
                id: 'chain', header: 'Chain', sortable: false, width: 240,
                render(_val, row) {
                    const td = document.createElement('div');
                    td.style.minWidth = '200px';
                    if (rootDomain) {
                        renderChainPathDiagram(td, {
                            chainEdge: row._chainEdge,
                            rootDomain,
                            nodes,
                            maxHop,
                            allEdges,
                        });
                    }
                    return td;
                },
            },
        ];

        // Destroy previous table instance
        if (currentTable) {
            currentTable.destroy();
            currentTable = null;
        }
        tableContainer.innerHTML = '';

        currentTable = createSupplyChainTable({
            columns,
            data: tableData,
            pageSize: 25,
            pageSizes: [25, 50, 100],
        });
        tableContainer.appendChild(currentTable.element);
    } else {
        if (currentTable) {
            currentTable.destroy();
            currentTable = null;
        }
        tableContainer.innerHTML = '';
    }
}

function fullUpdate() {
    updateControlsState();
    updateProgress();
    updateError();
    updateBanner();
    updateResults();
}

// ── Trace action ─────────────────────────────────────────────────────────

async function handleTrace() {
    const domain = domainInput.value.trim();
    if (!domain) return;

    // Reset state
    selectedHop = null;
    selectedDirection = null;
    expanded = false;
    status = 'fetching';
    progressDetail = '';
    errorMessage = '';
    chainResult = null;
    graphNodes = null;
    graphEdges = null;

    fullUpdate();

    try {
        let rawResult;
        let graphData;

        if (searchMode === 'publisher') {
            rawResult = await walkChain(domain, (p) => {
                progressDetail = p.detail || '';
                updateProgress();
            });

            // Check for errors with no hops
            if (rawResult.hops.length === 0 && rawResult.errors.length > 0) {
                status = 'error';
                errorMessage = rawResult.errors.join('; ');
                fullUpdate();
                return;
            }

            graphData = buildGraphFromChain(rawResult);
        } else {
            rawResult = await walkSspChain(domain, 'all', (p) => {
                progressDetail = p.detail || '';
                updateProgress();
            });

            // Check for errors with no hops
            const totalHops = rawResult.upstream.length + rawResult.downstream.length;
            if (totalHops === 0 && rawResult.errors.length > 0) {
                status = 'error';
                errorMessage = rawResult.errors.join('; ');
                fullUpdate();
                return;
            }

            graphData = buildSspGraph(rawResult);
        }

        // Build graph maps for analysis
        const maps = buildGraphMaps(graphData.nodes, graphData.edges);
        graphNodes = maps.nodes;
        graphEdges = maps.edges;
        chainResult = rawResult;
        status = 'complete';
    } catch (err) {
        status = 'error';
        errorMessage = err instanceof Error ? err.message : String(err);
    }

    fullUpdate();
}

// ── Event listeners ──────────────────────────────────────────────────────

btnPublisher.addEventListener('click', () => {
    if (searchMode === 'publisher') return;
    searchMode = 'publisher';
    domainInput.value = 'wooga.com';
    selectedHop = null;
    selectedDirection = null;
    expanded = false;
    updateModeButtons();
    updateSubtitle();
    handleTrace();
});

btnSsp.addEventListener('click', () => {
    if (searchMode === 'ssp') return;
    searchMode = 'ssp';
    domainInput.value = 'openx.com';
    selectedHop = null;
    selectedDirection = null;
    expanded = false;
    updateModeButtons();
    updateSubtitle();
    handleTrace();
});

domainInput.addEventListener('input', () => {
    btnTrace.disabled = !domainInput.value.trim() || status === 'fetching';
});

domainInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleTrace();
});

btnTrace.addEventListener('click', handleTrace);

// ── Init ─────────────────────────────────────────────────────────────────

updateSubtitle();
updateModeButtons();
fullUpdate();

// Auto-trace on page load
handleTrace();
