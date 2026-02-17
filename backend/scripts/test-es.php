#!/usr/bin/env php
<?php

declare(strict_types=1);

/**
 * Test Elasticsearch connection using config/elasticsearch.php.
 *
 * Run from backend root: php scripts/test-es.php
 * Or: php /var/www/html/httpdocs/backend/scripts/test-es.php
 */

$backendRoot = dirname(__DIR__);
$autoload   = $backendRoot . '/vendor/autoload.php';

if (!file_exists($autoload)) {
    fwrite(STDERR, "Composer autoload not found. Run: composer install\n");
    exit(1);
}

require_once $autoload;

use SPO\Core\ElasticClient;

echo "PHP " . PHP_VERSION . "\n";
echo "Testing ES connection (config: config/elasticsearch.php)...\n";

try {
    $es = ElasticClient::getInstance();
    $es->getClient()->ping();
    echo "OK — Elasticsearch is reachable.\n";

    // Small query: count documents in ads_txt index
    $count = $es->count('spo_density', []);
    echo "Document count (ads_txt): " . number_format($count) . "\n";

    exit(0);
} catch (\Throwable $e) {
    fwrite(STDERR, "FAIL — " . $e->getMessage() . "\n");
    exit(1);
}
