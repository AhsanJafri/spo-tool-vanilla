<?php

declare(strict_types=1);

/**
 * POST /api/chain-walker/trace — Full supply chain trace
 * Body: { domain, mode?: "publisher"|"ssp" }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\ChainWalker\ChainWalkerService;
use SPO\Core\ElasticClient;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$body = req_body();
$domain = (string) ($body['domain'] ?? '');
if ($domain === '') {
    res_error('Missing required field: domain', 400);
}

$mode = strtolower(trim((string) ($body['mode'] ?? 'publisher')));
if (!in_array($mode, ['publisher', 'ssp'], true)) {
    res_error("Invalid mode '{$mode}'. Must be 'publisher' or 'ssp'.", 400);
}

$domain = normalize_domain($domain);
if ($domain === '') {
    res_error('Domain cannot be empty after normalization.', 400);
}

try {
    $es = ElasticClient::getInstance();
    $service = new ChainWalkerService($es);
    $result = $service->trace($domain, $mode);
    res_json($result);
} catch (Throwable $e) {
    res_error('Chain trace failed: ' . $e->getMessage(), 500);
}
