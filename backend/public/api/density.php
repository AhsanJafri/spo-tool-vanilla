<?php

declare(strict_types=1);

/**
 * GET /api/density — Paginated density list
 * Query: page, per_page, url (optional filter)
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Density\DensityService;

if (req_method() !== 'GET') {
    res_error('Method not allowed', 405);
}

$es = ElasticClient::getInstance();
$service = new DensityService($es);
$p = pagination_params(50, 500);
$url = req_query('url', null);
$url = ($url !== null && $url !== '') ? (string) $url : null;

$result = $service->getRecords($p['page'], $p['per_page'], $url);
res_paginated($result['items'], $result['total'], $p['page'], $p['per_page']);
