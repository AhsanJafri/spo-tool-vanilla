<?php
/**
 * SPO Tool - Entry Point
 * Routes to the correct page based on ?page= parameter.
 */

$validPages = [
    'chain-verification',
    'duplicate-paths',
    'publisher-density',
    'ssp-optimizer',
];

$page = $_GET['page'] ?? 'chain-verification';

if (!in_array($page, $validPages, true)) {
    $page = 'chain-verification';
}

include __DIR__ . '/includes/header.php';
include __DIR__ . '/includes/sidebar.php';
?>

<main class="flex-1 overflow-y-auto bg-gray-50">
    <?php include __DIR__ . "/pages/{$page}.php"; ?>
</main>

<?php include __DIR__ . '/includes/footer.php'; ?>
