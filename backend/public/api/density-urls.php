<?php

declare(strict_types=1);

/**
 * GET /api/density/urls — Search unique URLs (autocomplete)
 * Query: q (search prefix, min 2 chars), limit (optional, default 25)
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Density\DensityService;

if (req_method() !== 'GET') {
    res_error('Method not allowed', 405);
}

$q     = trim((string) req_query('q', ''));
$limit = min(50, max(5, (int) req_query('limit', '25')));

$es      = ElasticClient::getInstance();
$service = new DensityService($es);
$urls    = $service->searchUrls($q, $limit);

res_json($urls);
