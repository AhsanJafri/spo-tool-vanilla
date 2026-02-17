<?php

declare(strict_types=1);

/**
 * POST /api/duplicate-paths/analyze — Find duplicate supply paths
 * Body: { domain, mode?: "publisher"|"ssp" }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\DuplicatePaths\DuplicatePathService;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$body = req_body();
$domain = (string) ($body['domain'] ?? '');
$mode = strtolower(trim((string) ($body['mode'] ?? 'publisher')));

if ($domain === '') {
    res_error('Missing required field: domain', 400);
}

$domain = normalize_domain($domain);
if ($domain === '') {
    res_error('Invalid domain: cannot be empty after normalization', 400);
}

if (!in_array($mode, ['publisher', 'ssp'], true)) {
    res_error('Invalid mode: must be "publisher" or "ssp"', 400);
}

try {
    $service = new DuplicatePathService();
    $result = $service->analyze($domain, $mode);
    res_json($result, 200);
} catch (Throwable $e) {
    res_error('Analysis failed: ' . $e->getMessage(), 500);
}
