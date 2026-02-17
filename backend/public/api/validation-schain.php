<?php

declare(strict_types=1);

/**
 * POST /api/validation/schain — Validate SupplyChain (schain) object
 * Body: { schain: object, cross_reference?: bool }
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\Core\ElasticClient;
use SPO\Validation\SchainValidator;

if (req_method() !== 'POST') {
    res_error('Method not allowed', 405);
}

$body = req_body();
$schain = $body['schain'] ?? null;
$crossReference = $body['cross_reference'] ?? true;

if (empty($schain) || !is_array($schain)) {
    res_error('Missing or invalid "schain" parameter. Must be a SupplyChain object.', 400);
}

$validator = new SchainValidator(ElasticClient::getInstance());
$result = $validator->validate($schain, (bool) $crossReference);

res_json($result->toArray());
