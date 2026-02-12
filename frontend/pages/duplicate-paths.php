<?php
/**
 * Duplicate Paths Detection Page
 * Finds SSPs/publishers reachable via multiple supply chain paths.
 */
?>

<div id="duplicate-paths-page" class="p-6 max-w-6xl mx-auto space-y-6">

    <!-- Header -->
    <div class="space-y-1">
        <h2 class="text-xl font-bold text-gray-900 flex items-center gap-2">
            <svg class="w-6 h-6 text-indigo-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="6" y1="3" x2="6" y2="15"/>
                <circle cx="18" cy="6" r="3"/>
                <circle cx="6" cy="18" r="3"/>
                <path d="M18 9a9 9 0 0 1-9 9"/>
            </svg>
            Duplicate Paths Detection
        </h2>
        <p id="dp-subtitle" class="text-sm text-gray-500">
            Find SSPs reachable via multiple paths from a publisher (supply chain redundancy).
        </p>
    </div>

    <!-- Controls: Mode Toggle + Domain Input -->
    <div class="flex flex-wrap items-center gap-4">
        <!-- Mode Toggle -->
        <div class="inline-flex rounded-lg border border-gray-300 overflow-hidden">
            <button id="dp-mode-publisher"
                    class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-indigo-600 text-white">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="2" y1="12" x2="22" y2="12"/>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                </svg>
                Publisher
            </button>
            <button id="dp-mode-ssp"
                    class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors bg-white text-gray-700 hover:bg-gray-50">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                </svg>
                SSP
            </button>
        </div>

        <!-- Domain Input -->
        <input id="dp-domain-input"
               type="text"
               readonly
               value="wooga.com"
               class="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-gray-50 text-gray-600 w-56 font-mono" />
    </div>

    <!-- Summary Row (hidden by default) -->
    <div id="dp-summary-row" class="hidden rounded-lg bg-indigo-50 border border-indigo-200 px-4 py-3">
        <span id="dp-summary-text" class="text-sm text-indigo-800"></span>
    </div>

    <!-- Stats Cards (hidden by default) -->
    <div id="dp-stats-row" class="hidden grid grid-cols-4 gap-4">
        <div id="dp-stat-total" class="rounded-lg border border-gray-200 bg-white p-4 text-center">
            <span id="dp-stat-total-value" class="block text-2xl font-bold text-gray-900">0</span>
            <span class="text-xs text-gray-500 uppercase tracking-wide">Total</span>
        </div>
        <div id="dp-stat-critical" class="rounded-lg border border-red-200 bg-red-50 p-4 text-center">
            <span id="dp-stat-critical-value" class="block text-2xl font-bold text-red-700">0</span>
            <span class="text-xs text-red-600 uppercase tracking-wide">Critical</span>
        </div>
        <div id="dp-stat-warning" class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-center">
            <span id="dp-stat-warning-value" class="block text-2xl font-bold text-amber-700">0</span>
            <span class="text-xs text-amber-600 uppercase tracking-wide">Warning</span>
        </div>
        <div id="dp-stat-info" class="rounded-lg border border-blue-200 bg-blue-50 p-4 text-center">
            <span id="dp-stat-info-value" class="block text-2xl font-bold text-blue-700">0</span>
            <span class="text-xs text-blue-600 uppercase tracking-wide">Info</span>
        </div>
    </div>

    <!-- Body: export row + results or empty state -->
    <div id="dp-body" class="space-y-4">
        <!-- JS fills this: export button row, result rows, or empty state -->
    </div>

</div>

<!-- Empty State Template (hidden, cloned by JS) -->
<template id="dp-empty-template">
    <div class="flex flex-col items-center justify-center py-16 text-center">
        <svg class="w-16 h-16 text-gray-300 mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="6" y1="3" x2="6" y2="15"/>
            <circle cx="18" cy="6" r="3"/>
            <circle cx="6" cy="18" r="3"/>
            <path d="M18 9a9 9 0 0 1-9 9"/>
        </svg>
        <p class="text-gray-500 font-medium">No duplicate paths found</p>
        <p id="dp-empty-desc" class="text-gray-400 text-sm mt-1"></p>
    </div>
</template>

<!-- Export Button Template -->
<template id="dp-export-template">
    <div class="flex justify-end">
        <button id="dp-export-btn"
                class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            Export All
        </button>
    </div>
</template>

<script type="module" src="js/duplicate-paths.js"></script>
