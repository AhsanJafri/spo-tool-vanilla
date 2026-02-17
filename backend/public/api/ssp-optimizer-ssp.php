<?php

declare(strict_types=1);

/**
 * GET /api/ssp-optimizer/ssp/:ssp — SSP detail/stats
 */
require __DIR__ . '/../../lib/bootstrap.php';

use SPO\SSPOptimizer\DomainAliases;

if (req_method() !== 'GET') {
    res_error('Method not allowed', 405);
}

$ssp = $GLOBALS['_route_params']['ssp'] ?? '';
if ($ssp === '') {
    res_error('SSP domain parameter is required', 400);
}

$ssp = strtolower(trim($ssp));
$canonical = DomainAliases::resolve($ssp);
$accessType = DomainAliases::getAccessType($canonical);
$isAlias = ($canonical !== $ssp);

res_json([
    'ssp' => $canonical,
    'inputDomain' => $ssp,
    'isAlias' => $isAlias,
    'accessType' => $accessType,
    'aliases' => DomainAliases::getAllAliases(),
]);
