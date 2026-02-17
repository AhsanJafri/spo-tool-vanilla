<?php

declare(strict_types=1);

/**
 * Elasticsearch Connection Configuration
 *
 * This file returns the ES connection parameters used by ElasticClient.
 * All values can be overridden via environment variables for
 * deployment flexibility (dev / staging / production).
 *
 * The index_prefix allows multiple environments to share a single
 * ES cluster without collisions (e.g., "dev_spo_ads_txt_entries").
 */

return [
    // ES host — no port here; ElasticClient builds URL as scheme://host:port
    // (Unlike setHosts(['10.135.229.231:9200']), we use host + port separately.)
    'host' => getenv('ES_HOST') ?: '10.135.229.231',

    // ES port — standard Elasticsearch HTTP port
    'port' => (int) (getenv('ES_PORT') ?: 9200),

    // Connection scheme — 'https' in production with xpack security
    'scheme' => getenv('ES_SCHEME') ?: 'http',

    // Optional basic auth credentials (ES 8.x ships with security enabled)
    'username' => getenv('ES_USERNAME') ?: '',
    'password' => getenv('ES_PASSWORD') ?: '',

    // Index prefix — prepended to all index names.
    // Allows multiple environments on the same cluster:
    //   dev_spo_ads_txt_entries, prod_spo_ads_txt_entries, etc.
    'index_prefix' => getenv('ES_INDEX_PREFIX') ?: 'spo',

    // Connection timeout in seconds
    'connect_timeout' => (int) (getenv('ES_CONNECT_TIMEOUT') ?: 5),

    // Request timeout in seconds — some SPO queries are heavy
    'request_timeout' => (int) (getenv('ES_REQUEST_TIMEOUT') ?: 30),

    // Scroll context keep-alive for bulk iteration (e.g., full domain exports)
    'scroll_timeout' => getenv('ES_SCROLL_TIMEOUT') ?: '2m',

    // Index names — centralized so feature modules don't hardcode strings.
    // Each module references these constants via ElasticClient::indexName().
    'indices' => [
        'ads_txt'      => 'ads_txt_entries',
        'sellers_json' => 'sellers_json_entries',
        'domains'      => 'domains',
        'density'      => 'density', // spo_density (prefix + _ + density)
    ],
];
