<?php

declare(strict_types=1);

/**
 * GET/POST /api/density/url — Fetch density records by URL(s)
 *
 * Single: GET ?url=example.com  or  POST { "url": "example.com" }
 * Batch:  GET ?url=a,b,c  or  POST { "url": "a,b,c" }  or  POST { "urls": ["a","b","c"] }
 * Limit: 1000 URLs per request (terms query).
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Density\DensityService;

$method = req_method();
if (!in_array($method, ['GET', 'POST'], true)) {
    res_error('Method not allowed', 405);
}

$urls = [];

if ($method === 'GET') {
    $raw = $GLOBALS['_route_params']['url'] ?? req_query('url', '');
    $raw = trim((string) $raw);
    if ($raw !== '') {
        $urls = array_values(array_unique(array_filter(array_map('trim', explode(',', $raw)))));
    }
} else {
    $body = req_body();
    $raw  = $body['url'] ?? $body['urls'] ?? '';
    if (is_array($raw)) {
        $urls = array_values(array_unique(array_filter(array_map('trim', $raw))));
    } elseif (is_string($raw) && $raw !== '') {
        $urls = array_values(array_unique(array_filter(array_map('trim', explode(',', $raw)))));
    }
}

if (empty($urls)) {
    res_error('URL parameter(s) required: url or urls', 400);
}

$urls = array_slice($urls, 0, 1000);

$es      = ElasticClient::getInstance();
$service = new DensityService($es);

if (count($urls) === 1) {
    $record = $service->getByUrl($urls[0]);
    if ($record === null) {
        res_error('No density record found for this URL', 404);
    }
    res_json($record);
} else {
    $records = $service->getByUrls($urls);
    res_json($records);
}
