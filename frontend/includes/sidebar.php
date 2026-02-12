<?php
/**
 * SPO Tool - Sidebar Navigation
 * Dark sidebar with nav links. Active state determined by $page variable.
 */

$navItems = [
    [
        'page'  => 'chain-verification',
        'label' => 'Chain Verification',
        'icon'  => '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    ],
    [
        'page'  => 'duplicate-paths',
        'label' => 'Duplicate Paths',
        'icon'  => '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    ],
    [
        'page'  => 'publisher-density',
        'label' => 'Publisher Density',
        'icon'  => '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    ],
    [
        'page'  => 'ssp-optimizer',
        'label' => 'SSP Optimizer',
        'icon'  => '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    ],
];
?>

<aside class="w-64 flex-shrink-0 bg-gray-900 text-gray-300 flex flex-col h-full">
    <!-- Brand -->
    <div class="px-5 py-5 flex items-center gap-3 border-b border-gray-800">
        <div class="w-9 h-9 bg-emerald-600 rounded-lg flex items-center justify-center text-white">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="5" r="2"/>
                <circle cx="5" cy="19" r="2"/>
                <circle cx="19" cy="19" r="2"/>
                <line x1="12" y1="7" x2="5" y2="17"/>
                <line x1="12" y1="7" x2="19" y2="17"/>
                <line x1="5" y1="19" x2="19" y2="19"/>
            </svg>
        </div>
        <div>
            <h2 class="text-white font-semibold text-base leading-tight">SPO Tool</h2>
            <span class="text-gray-500 text-xs">Supply Chain</span>
        </div>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 px-3 py-4 overflow-y-auto">
        <p class="px-3 mb-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">Supply Chain Explorer</p>
        <ul class="space-y-1">
            <?php foreach ($navItems as $item):
                $isActive = ($page === $item['page']);
                $activeClasses = $isActive
                    ? 'bg-gray-800 text-white'
                    : 'hover:bg-gray-800/50 hover:text-white';
            ?>
            <li>
                <a href="?page=<?= $item['page'] ?>"
                   class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors <?= $activeClasses ?>">
                    <svg class="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                         stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <?= $item['icon'] ?>
                    </svg>
                    <span><?= $item['label'] ?></span>
                </a>
            </li>
            <?php endforeach; ?>
        </ul>
    </nav>

    <!-- Footer -->
    <div class="px-5 py-4 border-t border-gray-800 text-xs text-gray-600">
        v2.4.0 — Red Volcano
    </div>
</aside>
