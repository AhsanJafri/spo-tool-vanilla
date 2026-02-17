<?php

declare(strict_types=1);

/**
 * POST /api/validation/sellers-json — Validate sellers.json for an SSP
 * Body: { domain: string }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Validation\SellersJsonValidator;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$domain = req_body()['domain'] ?? null;
if (empty($domain) || !is_string($domain)) {
    res_error('Missing or invalid "domain" parameter. Must be a non-empty string.', 400);
}

$validator = new SellersJsonValidator(ElasticClient::getInstance());
$result = $validator->validate($domain);

res_json($result->toArray());
