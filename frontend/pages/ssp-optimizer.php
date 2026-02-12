<?php
/**
 * SSP Optimizer Page
 * PHP shell for the SSP optimizer / set-cover analysis.
 * JS handles data loading, analysis, and dynamic result rendering.
 */
?>

<div id="ssp-optimizer" class="p-6 max-w-7xl mx-auto space-y-6">

    <!-- Header -->
    <div class="flex flex-col gap-4">
        <div class="flex items-start justify-between flex-wrap gap-4">
            <div>
                <h2 class="text-2xl font-bold text-gray-900 flex items-center gap-2">
                    <svg class="w-6 h-6 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                         stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <circle cx="12" cy="12" r="6"/>
                        <circle cx="12" cy="12" r="2"/>
                    </svg>
                    SSP Optimizer
                </h2>
                <p class="text-gray-500 text-sm mt-1">Find the optimal SSPs to reach your target publishers with the shortest supply path</p>
            </div>
            <div class="flex items-center gap-2">
                <button id="btn-toggle-upload"
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="17 8 12 3 7 8"/>
                        <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    Analyze Your Publishers
                </button>
                <button id="btn-clear"
                        class="hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                        <line x1="10" y1="11" x2="10" y2="17"/>
                        <line x1="14" y1="11" x2="14" y2="17"/>
                    </svg>
                    Clear
                </button>
            </div>
        </div>

        <!-- Upload panel (hidden by default) -->
        <div id="upload-panel" class="hidden bg-white border border-gray-200 rounded-xl p-4 space-y-3">
            <textarea id="upload-textarea"
                      class="w-full h-32 px-3 py-2 text-sm border border-gray-300 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      placeholder="Paste publisher domains, one per line:&#10;cnn.com&#10;nytimes.com&#10;washingtonpost.com"></textarea>
            <div class="flex items-center gap-3">
                <button id="btn-analyze"
                        class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                    Analyze
                </button>
                <label class="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="17 8 12 3 7 8"/>
                        <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    Upload .txt/.csv
                    <input id="file-upload" type="file" accept=".txt,.csv" class="hidden">
                </label>
            </div>
        </div>

        <!-- Progress bar (hidden by default) -->
        <div id="progress-section" class="hidden bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <div class="flex justify-between text-sm text-gray-600">
                <span id="progress-domain">Fetching...</span>
                <span id="progress-count">0 / 0</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2">
                <div id="progress-bar" class="bg-emerald-500 h-2 rounded-full transition-all duration-300" style="width: 0%"></div>
            </div>
        </div>

        <!-- Sort bar (hidden until results) -->
        <div id="sort-bar" class="hidden flex items-center gap-2 flex-wrap">
            <button class="sort-btn px-3 py-1.5 text-xs font-medium rounded-full border transition-colors" data-sort="most-direct" data-col="directCount" data-dir="desc">Most Direct</button>
            <button class="sort-btn px-3 py-1.5 text-xs font-medium rounded-full border transition-colors" data-sort="most-sites" data-col="totalPublishers" data-dir="desc">Most Sites</button>
            <button class="sort-btn px-3 py-1.5 text-xs font-medium rounded-full border transition-colors" data-sort="lowest-hop" data-col="avgHop" data-dir="asc">Lowest Avg Hop</button>
            <button class="sort-btn px-3 py-1.5 text-xs font-medium rounded-full border transition-colors" data-sort="name-asc" data-col="ssp" data-dir="asc">Name A-Z</button>
        </div>
    </div>

    <!-- Loading state -->
    <div id="loading-state" class="hidden flex items-center justify-center gap-3 py-16 text-gray-500">
        <span class="spinner"></span>
        <span>Analyzing publisher supply chains...</span>
    </div>

    <!-- Error state -->
    <div id="error-state" class="hidden bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm"></div>

    <!-- Results container (all dynamic content goes here) -->
    <div id="results-container" class="hidden space-y-6">
        <!-- Summary -->
        <div id="summary-section" class="bg-white border border-gray-200 rounded-xl px-6 py-4"></div>

        <!-- Uncoverable publishers -->
        <div id="uncoverable-section" class="hidden"></div>

        <!-- Recommendations -->
        <div id="recommendations-section" class="hidden"></div>

        <!-- SSP Table -->
        <div id="table-section" class="hidden"></div>
    </div>
</div>

<script type="module" src="js/ssp-optimizer.js"></script>
