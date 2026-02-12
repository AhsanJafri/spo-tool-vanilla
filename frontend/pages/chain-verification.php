<?php
/**
 * Chain Verification Page
 * Supply chain verification with Publisher and SSP modes.
 */
?>

<div class="p-6 max-w-full">

    <!-- Header -->
    <div class="mb-6">
        <div class="flex items-start justify-between mb-4">
            <div>
                <h2 class="text-xl font-semibold text-gray-900 flex items-center gap-2">
                    <svg class="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"/>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                    Supply Chain Verification
                </h2>
                <p id="subtitle" class="mt-1 text-sm text-gray-500">
                    Enter a publisher domain to trace the ads.txt + sellers.json supply chain.
                </p>
            </div>
        </div>

        <!-- Controls -->
        <div class="flex flex-wrap items-center gap-3">
            <!-- Mode Toggle -->
            <div class="inline-flex rounded-lg border border-gray-200 bg-white overflow-hidden">
                <button id="btn-publisher" type="button"
                    class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-emerald-600 text-white">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="2" y1="12" x2="22" y2="12"/>
                        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                    </svg>
                    Publisher
                </button>
                <button id="btn-ssp" type="button"
                    class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors text-gray-600 hover:bg-gray-50">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/>
                        <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>
                        <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>
                        <path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>
                    </svg>
                    SSP
                </button>
            </div>

            <!-- Domain Input -->
            <div class="flex-1 min-w-[200px] max-w-md">
                <input id="domain-input" type="text" value="wooga.com" placeholder="e.g. wooga.com"
                    class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 disabled:opacity-50 disabled:bg-gray-100">
            </div>

            <!-- Trace Button -->
            <button id="btn-trace" type="button"
                class="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                <span id="trace-btn-icon">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"/>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                </span>
                Trace
            </button>
        </div>

        <!-- Progress -->
        <div id="progress-wrap" class="mt-4 hidden">
            <div class="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                <div id="progress-fill" class="h-full bg-emerald-500 rounded-full transition-all" style="width: 100%"></div>
            </div>
            <p id="progress-text" class="mt-1 text-xs text-gray-500"></p>
        </div>

        <!-- Error -->
        <div id="error-wrap" class="mt-4 hidden">
            <div class="bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                <p id="error-text" class="text-sm text-red-700"></p>
            </div>
        </div>
    </div>

    <!-- Banner -->
    <div id="banner" class="hidden mb-6 rounded-lg px-5 py-4 flex items-center gap-4">
        <div id="banner-icon" class="flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center">
            <!-- Icon injected by JS -->
        </div>
        <div id="banner-body" class="flex-1 min-w-0">
            <span id="banner-label" class="text-sm text-gray-500"></span>
            <span id="banner-domain" class="ml-1 text-sm font-semibold text-gray-900"></span>
        </div>
        <div id="banner-stats" class="flex items-center gap-3 text-sm">
            <span id="banner-connections" class="font-medium text-gray-700"></span>
            <span id="banner-issues" class="font-medium text-red-600"></span>
            <span id="banner-valid" class="font-medium text-emerald-600"></span>
        </div>
    </div>

    <!-- Content: Hop Visualization -->
    <div id="hop-viz-container" class="mb-6"></div>

    <!-- Content: Supply Chain Table -->
    <div id="table-container"></div>

</div>

<script type="module" src="js/chain-verification.js"></script>
