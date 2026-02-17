<?php

declare(strict_types=1);

/** GET /api/health — Service health check */
require __DIR__ . '/../../lib/bootstrap.php';

res_json([
    'status' => 'ok',
    'service' => 'spo-backend',
    'time' => gmdate('Y-m-d\TH:i:s\Z'),
]);
