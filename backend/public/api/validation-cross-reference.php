<?php

declare(strict_types=1);

/**
 * POST /api/validation/cross-reference — Cross-validate ads.txt ↔ sellers.json
 * Body: { publisher_domain: string, ssp_domain: string }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Validation\CrossReferenceValidator;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$body = req_body();
$publisherDomain = $body['publisher_domain'] ?? null;
$sspDomain = $body['ssp_domain'] ?? null;

if (empty($publisherDomain) || !is_string($publisherDomain)) {
    res_error('Missing or invalid "publisher_domain" parameter.', 400);
}
if (empty($sspDomain) || !is_string($sspDomain)) {
    res_error('Missing or invalid "ssp_domain" parameter.', 400);
}

$validator = new CrossReferenceValidator(ElasticClient::getInstance());
$result = $validator->validate($publisherDomain, $sspDomain);

res_json($result);
