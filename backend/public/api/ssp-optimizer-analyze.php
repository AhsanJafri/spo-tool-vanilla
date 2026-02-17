<?php

declare(strict_types=1);

/**
 * POST /api/ssp-optimizer/analyze — Full portfolio optimization
 * Body: { publishers: string[] }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\SSPOptimizer\SSPOptimizerService;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$body = req_body();
$rawPublishers = $body['publishers'] ?? [];

if (!is_array($rawPublishers) || empty($rawPublishers)) {
    res_error('publishers must be a non-empty array of domain strings', 400);
}

if (count($rawPublishers) > 500) {
    res_error('Too many publishers. Maximum is 500.', 400);
}

$publishers = [];
$seen = [];
foreach ($rawPublishers as $raw) {
    if (!is_string($raw) || trim($raw) === '') {
        continue;
    }
    $n = normalize_domain($raw);
    if ($n !== '' && !isset($seen[$n])) {
        $seen[$n] = true;
        $publishers[] = $n;
    }
}

if (empty($publishers)) {
    res_error('No valid publisher domains provided after normalization', 400);
}

try {
    $service = new SSPOptimizerService();
    $result = $service->analyze($publishers);
    res_json($result);
} catch (Throwable $e) {
    res_error('SSP optimizer analysis failed: ' . $e->getMessage(), 500);
}
