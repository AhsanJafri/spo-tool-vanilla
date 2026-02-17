<?php
/**
 * Publisher Density Page
 * Analyzes how bloated publisher ads.txt files are.
 * PHP renders all HTML structure; JS handles interactivity.
 */

$geoOptions = [
    ['code' => 'US', 'label' => 'United States'],
    ['code' => 'UK', 'label' => 'United Kingdom'],
    ['code' => 'DE', 'label' => 'Germany'],
    ['code' => 'FR', 'label' => 'France'],
    ['code' => 'AU', 'label' => 'Australia'],
    ['code' => 'CA', 'label' => 'Canada'],
    ['code' => 'JP', 'label' => 'Japan'],
    ['code' => 'BR', 'label' => 'Brazil'],
    ['code' => 'IN', 'label' => 'India'],
];
?>

<div id="density-page" class="p-6 max-w-7xl mx-auto space-y-6">

    <!-- Header -->
    <div class="space-y-4">
        <div class="flex items-start justify-between">
            <div>
                <h2 class="text-xl font-bold text-gray-900 flex items-center gap-2">
                    <svg class="w-6 h-6 text-gray-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="18" y1="20" x2="18" y2="10"/>
                        <line x1="12" y1="20" x2="12" y2="4"/>
                        <line x1="6" y1="20" x2="6" y2="14"/>
                    </svg>
                    Publisher Density Score
                    <button id="density-info-btn" class="text-gray-400 hover:text-gray-600 text-lg leading-none" title="How is the density score calculated?">&#9432;</button>
                </h2>
                <p class="text-gray-500 mt-1">
                    Analyze how bloated publisher ads.txt files are &mdash; higher scores indicate denser supply chains
                    <span id="density-subtitle-count" class="text-gray-600 font-medium"></span>
                </p>
            </div>
            <div>
                <button id="density-clear-btn" class="hidden px-3 py-1.5 text-sm font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                    Clear
                </button>
            </div>
        </div>

        <!-- Tabs -->
        <div class="flex gap-1 border-b border-gray-200">
            <button class="density-tab px-4 py-2 text-sm font-medium border-b-2 transition-colors" data-tab="search">
                Search
            </button>
            <button class="density-tab px-4 py-2 text-sm font-medium border-b-2 transition-colors" data-tab="upload">
                Upload
            </button>
            <button class="density-tab px-4 py-2 text-sm font-medium border-b-2 transition-colors" data-tab="geo">
                Top by GEO
            </button>
        </div>

        <!-- Tab Panels -->
        <div id="panel-search" class="density-panel hidden flex items-center gap-3" data-tab-panel="search">
            <div class="relative flex-1">
                <input id="density-search-input" type="text"
                       class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                       placeholder="Enter domain (e.g., cnn.com)" autocomplete="off" />
                <div id="density-search-dropdown" class="hidden absolute top-full left-0 right-0 mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto"></div>
            </div>
            <button id="density-search-btn"
                    class="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                Analyze
            </button>
        </div>

        <div id="panel-upload" class="density-panel hidden" data-tab-panel="upload">
            <label id="density-file-label"
                   class="flex items-center gap-2 px-4 py-3 text-sm text-gray-600 bg-white border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-emerald-400 hover:text-emerald-600 transition-colors">
                &#x1F4C2; Choose .txt or .csv file (one domain per line, max 10k)
                <input id="density-file-input" type="file" accept=".txt,.csv" class="hidden" />
            </label>
        </div>

        <div id="panel-geo" class="density-panel hidden flex items-center gap-3" data-tab-panel="geo">
            <select id="density-geo-select"
                    class="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white">
                <?php foreach ($geoOptions as $geo): ?>
                <option value="<?= $geo['code'] ?>"><?= $geo['label'] ?> (<?= $geo['code'] ?>)</option>
                <?php endforeach; ?>
            </select>
            <button id="density-geo-btn"
                    class="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                Load Top Publishers
            </button>
        </div>

        <!-- Progress Bar -->
        <div id="density-progress" class="hidden space-y-1">
            <div class="flex items-center justify-between text-xs text-gray-500">
                <span id="density-progress-domain"></span>
                <span id="density-progress-count"></span>
            </div>
            <div class="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                <div id="density-progress-fill" class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width: 0%"></div>
            </div>
        </div>

        <!-- Sort Group -->
        <div id="density-sort-group" class="hidden flex items-center gap-2">
            <button class="density-sort-btn px-3 py-1 text-xs font-medium rounded-full border transition-colors" data-sort="densest">
                Densest First
            </button>
            <button class="density-sort-btn px-3 py-1 text-xs font-medium rounded-full border transition-colors" data-sort="leanest">
                Leanest First
            </button>
        </div>
    </div>

    <!-- Results Area -->
    <div id="density-results"></div>

    <!-- Methodology Modal -->
    <div id="density-modal-backdrop" class="hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden" onclick="event.stopPropagation()">
            <!-- Modal Header -->
            <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200">
                <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600">
                        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="20" x2="18" y2="10"/>
                            <line x1="12" y1="20" x2="12" y2="4"/>
                            <line x1="6" y1="20" x2="6" y2="14"/>
                        </svg>
                    </div>
                    <div>
                        <div class="font-semibold text-gray-900">How Density Score Works</div>
                        <div class="text-xs text-gray-500">Scoring methodology</div>
                    </div>
                </div>
                <button id="density-modal-close" class="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
            </div>
            <!-- Modal Body -->
            <div class="px-6 py-5 overflow-y-auto space-y-5 text-sm text-gray-700">
                <p>The density score (0-100) measures how <strong>bloated</strong> a publisher's ads.txt file is. A higher score means a more cluttered supply chain &mdash; more intermediaries, more fraud risk, more fees.</p>

                <div class="space-y-3">
                    <h3 class="font-semibold text-gray-900">Three Weighted Factors</h3>

                    <div class="bg-gray-50 rounded-lg p-3 space-y-1">
                        <div class="flex items-center justify-between">
                            <span class="font-medium text-gray-900">Volume</span>
                            <span class="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">40% weight</span>
                        </div>
                        <p class="text-gray-500"><code class="text-xs bg-gray-200 px-1.5 py-0.5 rounded">min(100, totalEntries / 25)</code> &mdash; Raw size of the ads.txt file. 2,500+ entries maxes this out.</p>
                    </div>

                    <div class="bg-gray-50 rounded-lg p-3 space-y-1">
                        <div class="flex items-center justify-between">
                            <span class="font-medium text-gray-900">Reseller Volume</span>
                            <span class="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">35% weight</span>
                        </div>
                        <p class="text-gray-500"><code class="text-xs bg-gray-200 px-1.5 py-0.5 rounded">min(100, resellerCount / 20)</code> &mdash; Absolute number of RESELLER lines. 2,000+ resellers maxes this out.</p>
                    </div>

                    <div class="bg-gray-50 rounded-lg p-3 space-y-1">
                        <div class="flex items-center justify-between">
                            <span class="font-medium text-gray-900">SSP Spread</span>
                            <span class="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">25% weight</span>
                        </div>
                        <p class="text-gray-500"><code class="text-xs bg-gray-200 px-1.5 py-0.5 rounded">min(100, uniqueSSPs)</code> &mdash; Count of unique SSP domains. 100+ unique SSPs maxes this out.</p>
                    </div>
                </div>

                <div class="bg-gray-100 rounded-lg px-4 py-2.5 text-center font-mono text-xs text-gray-700">
                    score = round(volume &times; 0.40 + resellerVolume &times; 0.35 + sspSpread &times; 0.25)
                </div>

                <div class="space-y-2">
                    <h3 class="font-semibold text-gray-900">Tier Classification</h3>
                    <div class="flex flex-wrap gap-2">
                        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
                            <span class="font-bold">0-20</span> Lean
                        </div>
                        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                            <span class="font-bold">21-40</span> Moderate
                        </div>
                        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                            <span class="font-bold">41-60</span> Dense
                        </div>
                        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-orange-100 text-orange-700">
                            <span class="font-bold">61-80</span> Heavy
                        </div>
                        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                            <span class="font-bold">81-100</span> Extreme
                        </div>
                    </div>
                </div>

                <div class="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
                    <h4 class="font-medium text-amber-800">Example</h4>
                    <p class="text-amber-700 text-xs">A publisher with <strong>2,465 entries</strong>, <strong>1,780 resellers</strong>, and <strong>235 unique SSPs</strong> scores: round(98.6 &times; 0.40 + 89 &times; 0.35 + 100 &times; 0.25) = <strong>96 (Extreme)</strong>. Meanwhile a lean site with 14 entries, 0 resellers, and 7 SSPs scores just <strong>2 (Lean)</strong>.</p>
                </div>
            </div>
        </div>
    </div>

</div>

<script type="module" src="js/publisher-density.js"></script>
