<?php

declare(strict_types=1);

namespace SPO\Core;

use Elasticsearch\Client;
use Elasticsearch\ClientBuilder;
use Elasticsearch\Common\Exceptions\ClientErrorResponseException;
use Elasticsearch\Common\Exceptions\Missing404Exception;
use Elasticsearch\Common\Exceptions\ServerErrorResponseException;
use Generator;

/**
 * Singleton Elasticsearch Client Wrapper
 *
 * Provides a clean interface to Elasticsearch for all SPO feature modules.
 * Uses the singleton pattern because every request in this vanilla-PHP app
 * shares one ES connection — no DI container to manage lifecycle.
 *
 * Design decisions:
 * - Singleton: One TCP connection per request, reused across controllers.
 * - Index prefix: Supports multi-environment clusters (dev/staging/prod).
 * - Scroll as Generator: Memory-efficient iteration over large result sets
 *   (e.g., exporting all ads.txt entries for a domain with 50k lines).
 * - Helper methods (termQuery, boolQuery): Reduce boilerplate in feature
 *   modules where 90% of queries follow the same patterns.
 */
class ElasticClient
{
    /** @var self|null Singleton instance */
    private static $instance = null;

    /** @var Client The official Elasticsearch PHP client */
    private $client;

    /** @var array<string, mixed> Loaded configuration from config/elasticsearch.php */
    private $config;

    /**
     * Private constructor — use getInstance() instead.
     *
     * Reads config/elasticsearch.php and builds the ES client with
     * appropriate connection settings for the current environment.
     */
    private function __construct()
    {
        $configPath = dirname(__DIR__, 2) . '/config/elasticsearch.php';

        if (!file_exists($configPath)) {
            throw new \RuntimeException(
                'Elasticsearch config not found at: ' . $configPath
            );
        }

        /** @var array<string, mixed> $config */
        $this->config = require $configPath;

        // Build the ES connection URL from config components
        $scheme   = $this->config['scheme'] ?? 'http';
        $host     = $this->config['host'] ?? '127.0.0.1';
        $port     = $this->config['port'] ?? 9200;
        $hostUrl  = "{$scheme}://{$host}:{$port}";

        $builder = ClientBuilder::create()
            ->setHosts([$hostUrl])
            ->setRetries(2);

        // Basic auth — ES 8.x has security enabled by default
        $username = $this->config['username'] ?? '';
        $password = $this->config['password'] ?? '';

        if ($username !== '' && $password !== '') {
            $builder->setBasicAuthentication($username, $password);
        }

        $this->client = $builder->build();
    }

    /**
     * Get the singleton instance.
     *
     * All feature modules call ElasticClient::getInstance() to get
     * the shared connection. This avoids creating multiple TCP
     * connections per HTTP request.
     */
    public static function getInstance(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }

        return self::$instance;
    }

    /**
     * Reset the singleton — used in tests to inject a mock client.
     */
    public static function resetInstance(): void
    {
        self::$instance = null;
    }

    /**
     * Get the underlying Elasticsearch client for advanced operations.
     *
     * Feature modules should prefer the wrapper methods below, but
     * can access the raw client for edge cases (e.g., index management,
     * cluster health checks).
     */
    public function getClient(): Client
    {
        return $this->client;
    }

    // ─── Index Name Resolution ───────────────────────────────────────

    /**
     * Resolve a logical index name to the full prefixed name.
     *
     * Example: indexName('ads_txt') → 'spo_ads_txt_entries'
     *
     * The prefix comes from config (defaults to 'spo'). This lets us
     * run dev_ and prod_ indices on the same cluster.
     *
     * @param string $logicalName One of: 'ads_txt', 'sellers_json', 'domains'
     * @return string Full index name including prefix
     */
    public function indexName(string $logicalName): string
    {
        $prefix  = $this->config['index_prefix'] ?? 'spo';
        $indices = $this->config['indices'] ?? [];

        // If the logical name is registered in config, use the mapped suffix
        if (isset($indices[$logicalName])) {
            return $prefix . '_' . $indices[$logicalName];
        }

        // Fallback: treat the input as a raw index name (already prefixed)
        return $logicalName;
    }

    // ─── Core Query Methods ──────────────────────────────────────────

    /**
     * Execute a search query and return the full response body.
     *
     * This is the workhorse method. Feature modules build their ES
     * query body and pass it here. Returns the raw ES response so
     * callers can access hits, aggregations, _scroll_id, etc.
     *
     * @param string $index Logical index name (e.g., 'ads_txt')
     * @param array<string, mixed> $body ES query body
     * @param int|null $size Number of results (null = ES default of 10)
     * @return array<string, mixed> Full ES response body
     * @throws \RuntimeException On ES client or server errors
     */
    public function search(string $index, array $body, ?int $size = null): array
    {
        $params = [
            'index' => $this->indexName($index),
            'body'  => $body,
        ];

        if ($size !== null) {
            $params['size'] = $size;
        }

        try {
            return $this->client->search($params);
        } catch (ClientErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch search failed (client error): " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        } catch (ServerErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch search failed (server error): " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    /**
     * Get a single document by ID.
     *
     * @param string $index Logical index name
     * @param string $id Document ID
     * @return array<string, mixed> Document _source with _id included
     * @throws \RuntimeException If document not found or ES error
     */
    public function get(string $index, string $id): array
    {
        try {
            $response = $this->client->get([
                'index' => $this->indexName($index),
                'id'    => $id,
            ]);

            // ES 7.x client returns array directly
            $doc = $response;
            $source = $doc['_source'] ?? [];
            $source['_id'] = $doc['_id'];

            return $source;
        } catch (Missing404Exception $e) {
            throw new \RuntimeException(
                "Document not found: {$index}/{$id}",
                404,
                $e
            );
        } catch (ClientErrorResponseException $e) {
            if ($e->getCode() === 404) {
                throw new \RuntimeException(
                    "Document not found: {$index}/{$id}",
                    404,
                    $e
                );
            }
            throw new \RuntimeException(
                "Elasticsearch get failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    /**
     * Multi-get: fetch multiple documents by ID in a single request.
     *
     * Useful for chain-walker where we need to look up many seller
     * entries at once (e.g., all seller_ids for a given SSP).
     *
     * @param string $index Logical index name
     * @param array<string> $ids Document IDs to fetch
     * @return array<string, array<string, mixed>> Map of id => _source
     */
    public function mget(string $index, array $ids): array
    {
        if (empty($ids)) {
            return [];
        }

        $docs = array_map(function ($id) {
            return ['_id' => $id];
        }, $ids);

        try {
            $response = $this->client->mget([
                'index' => $this->indexName($index),
                'body'  => ['docs' => $docs],
            ]);

            $results = [];
            $docs = $response['docs'] ?? [];
            foreach ($docs as $doc) {
                if (($doc['found'] ?? false) === true) {
                    $source = $doc['_source'] ?? [];
                    $source['_id'] = $doc['_id'];
                    $results[$doc['_id']] = $source;
                }
            }

            return $results;
        } catch (ClientErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch mget failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        } catch (ServerErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch mget failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    /**
     * Count documents matching a query.
     *
     * Lightweight alternative to search() when you only need the total.
     * Used by density scoring to count ads.txt entries per domain.
     *
     * @param string $index Logical index name
     * @param array<string, mixed> $body Optional query body (empty = count all)
     * @return int Number of matching documents
     */
    public function count(string $index, array $body = []): int
    {
        $params = [
            'index' => $this->indexName($index),
        ];

        if (!empty($body)) {
            $params['body'] = $body;
        }

        try {
            $response = $this->client->count($params);
            $data = $response;
            return (int) ($data['count'] ?? 0);
        } catch (ClientErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch count failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        } catch (ServerErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch count failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    /**
     * Scroll through all matching documents using a Generator.
     *
     * Memory-efficient iteration over large result sets. The Generator
     * pattern means we only hold one page of results in memory at a time.
     *
     * Usage:
     *   foreach ($es->scroll('ads_txt', $query) as $doc) {
     *       // Process one document at a time
     *   }
     *
     * ES scroll context is automatically cleared when iteration completes
     * or when the Generator is garbage-collected.
     *
     * @param string $index Logical index name
     * @param array<string, mixed> $body ES query body
     * @param int $size Documents per scroll page (default 1000)
     * @return Generator<int, array<string, mixed>> Yields individual documents
     */
    public function scroll(string $index, array $body, int $size = 1000): Generator
    {
        $scrollTimeout = $this->config['scroll_timeout'] ?? '2m';

        try {
            // Initial search with scroll parameter to open a scroll context
            $response = $this->client->search([
                'index'  => $this->indexName($index),
                'body'   => $body,
                'size'   => $size,
                'scroll' => $scrollTimeout,
            ]);

            $data     = $response;
            $scrollId = $data['_scroll_id'] ?? null;
            $hits     = $data['hits']['hits'] ?? [];

            // Yield first page
            foreach ($hits as $hit) {
                $doc = $hit['_source'] ?? [];
                $doc['_id'] = $hit['_id'];
                yield $doc;
            }

            // Continue scrolling until no more hits
            while (!empty($hits) && $scrollId !== null) {
                $response = $this->client->scroll([
                    'scroll_id' => $scrollId,
                    'scroll'    => $scrollTimeout,
                ]);

                $data     = $response;
                $scrollId = $data['_scroll_id'] ?? null;
                $hits     = $data['hits']['hits'] ?? [];

                foreach ($hits as $hit) {
                    $doc = $hit['_source'] ?? [];
                    $doc['_id'] = $hit['_id'];
                    yield $doc;
                }
            }

            // Clean up: clear the scroll context to free ES resources
            if ($scrollId !== null) {
                try {
                    $this->client->clearScroll(['scroll_id' => $scrollId]);
                } catch (\Throwable $e) {
                    throw new \RuntimeException(
                        "Elasticsearch scroll cleanup failed: " . $e->getMessage(),
                        $e->getCode(),
                        $e
                    );
                }
            }
        } catch (ClientErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch scroll failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        } catch (ServerErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch scroll failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    /**
     * Bulk index/update/delete operations.
     *
     * Accepts an array of bulk action lines in ES bulk format.
     * Returns the response for error checking.
     *
     * @param array<int, array<string, mixed>> $operations Bulk operation lines
     * @return array<string, mixed> ES bulk response
     */
    public function bulk(array $operations): array
    {
        if (empty($operations)) {
            return ['errors' => false, 'items' => []];
        }

        try {
            $response = $this->client->bulk([
                'body' => $operations,
            ]);

            return $response;
        } catch (ClientErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch bulk operation failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        } catch (ServerErrorResponseException $e) {
            throw new \RuntimeException(
                "Elasticsearch bulk operation failed: " . $e->getMessage(),
                $e->getCode(),
                $e
            );
        }
    }

    // ─── Query Builder Helpers ───────────────────────────────────────
    //
    // These helpers reduce boilerplate in feature modules. SPO queries
    // follow repetitive patterns: "find all ads.txt entries for domain X",
    // "find all sellers.json entries for SSP Y with seller_id Z", etc.

    /**
     * Build a term query clause.
     *
     * Most SPO lookups are exact-match on keyword fields:
     *   - publisher_domain = "example.com"
     *   - seller_id = "pub-1234567890"
     *   - relationship = "DIRECT"
     *
     * @param string $field ES field name
     * @param string|int|bool $value Exact value to match
     * @return array<string, mixed> ES term query clause
     */
    public static function termQuery(string $field, $value): array
    {
        return ['term' => [$field => $value]];
    }

    /**
     * Build a terms query clause (match any of multiple values).
     *
     * Used for batch lookups, e.g., "find entries for these 50 domains".
     *
     * @param string $field ES field name
     * @param array<string|int|bool> $values Values to match (OR logic)
     * @return array<string, mixed> ES terms query clause
     */
    public static function termsQuery(string $field, array $values): array
    {
        return ['terms' => [$field => array_values($values)]];
    }

    /**
     * Build a bool query with must/filter/should/must_not clauses.
     *
     * Fluent-ish builder for the most common ES query structure.
     * All SPO multi-condition queries use bool queries:
     *   - "ads.txt entries WHERE publisher_domain=X AND relationship=DIRECT"
     *   - "sellers.json WHERE ssp_domain=Y AND seller_id IN [...]"
     *
     * Usage:
     *   $query = ElasticClient::boolQuery()
     *       ->filter(ElasticClient::termQuery('publisher_domain', 'example.com'))
     *       ->filter(ElasticClient::termQuery('relationship', 'DIRECT'))
     *       ->build();
     *
     * @return BoolQueryBuilder
     */
    public static function boolQuery(): BoolQueryBuilder
    {
        return new BoolQueryBuilder();
    }

    /**
     * Convenience: search for documents matching a single field value.
     *
     * Covers the most common SPO pattern — "give me all X where field = value".
     *
     * @param string $index Logical index name
     * @param string $field Field to match
     * @param string|int|bool $value Value to match
     * @param int $size Max results
     * @return array<string, mixed> ES search response
     */
    public function searchByField(string $index, string $field, $value, int $size = 1000): array
    {
        return $this->search($index, [
            'query' => self::termQuery($field, $value),
        ], $size);
    }

    /**
     * Extract just the _source documents from a search response.
     *
     * Strips the ES envelope (hits.hits[]._source) so callers get
     * a clean array of documents. Includes _id in each document.
     *
     * @param array<string, mixed> $response Raw ES search response
     * @return array<int, array<string, mixed>> Array of documents
     */
    public static function extractHits(array $response): array
    {
        $docs = [];
        foreach ($response['hits']['hits'] ?? [] as $hit) {
            $doc = $hit['_source'] ?? [];
            $doc['_id'] = $hit['_id'];
            $docs[] = $doc;
        }

        return $docs;
    }

    /**
     * Get the total hit count from a search response.
     *
     * Handles both exact and lower-bound totals (ES 7+ returns
     * {"value": N, "relation": "eq"|"gte"}).
     *
     * @param array<string, mixed> $response Raw ES search response
     * @return int Total document count
     */
    public static function extractTotal(array $response): int
    {
        $total = $response['hits']['total'] ?? 0;

        // ES 7+ returns total as object: {"value": N, "relation": "eq"}
        if (is_array($total)) {
            return (int) ($total['value'] ?? 0);
        }

        return (int) $total;
    }
}

// ─── BoolQueryBuilder ────────────────────────────────────────────────
//
// Defined in the same file to avoid file proliferation for a simple
// builder. This is an internal utility — feature modules use it via
// ElasticClient::boolQuery().

/**
 * Fluent builder for Elasticsearch bool queries.
 *
 * Simplifies the construction of multi-clause queries that are
 * ubiquitous in SPO (e.g., "domain = X AND relationship = DIRECT
 * AND seller_type != INTERMEDIARY").
 */
class BoolQueryBuilder
{
    /** @var array<string, array<int, array<string, mixed>>> */
    private $clauses = [
        'must'     => [],
        'filter'   => [],
        'should'   => [],
        'must_not' => [],
    ];

    /** @var int */
    private $minimumShouldMatch = 0;

    /**
     * Add a must clause (participates in scoring).
     *
     * Use for full-text search where relevance matters.
     */
    public function must(array $clause): self
    {
        $this->clauses['must'][] = $clause;
        return $this;
    }

    /**
     * Add a filter clause (no scoring, cached by ES).
     *
     * Use for exact-match conditions on keyword fields — this is
     * the correct choice for 95% of SPO queries where we filter
     * by domain, seller_id, relationship, etc.
     */
    public function filter(array $clause): self
    {
        $this->clauses['filter'][] = $clause;
        return $this;
    }

    /**
     * Add a should clause (optional match, boosts score).
     *
     * Use with minimumShouldMatch for "match at least N of these".
     */
    public function should(array $clause): self
    {
        $this->clauses['should'][] = $clause;
        return $this;
    }

    /**
     * Add a must_not clause (exclusion).
     *
     * Use to exclude confidential sellers, known test domains, etc.
     */
    public function mustNot(array $clause): self
    {
        $this->clauses['must_not'][] = $clause;
        return $this;
    }

    /**
     * Set minimum_should_match for should clauses.
     */
    public function minimumShouldMatch(int $count): self
    {
        $this->minimumShouldMatch = $count;
        return $this;
    }

    /**
     * Build the final bool query body (the 'query' portion of an ES request).
     *
     * @return array<string, mixed> ES query object: {'query': {'bool': {...}}}
     */
    public function build(): array
    {
        $bool = [];

        foreach ($this->clauses as $type => $clauses) {
            if (!empty($clauses)) {
                $bool[$type] = $clauses;
            }
        }

        if ($this->minimumShouldMatch > 0) {
            $bool['minimum_should_match'] = $this->minimumShouldMatch;
        }

        return ['query' => ['bool' => $bool]];
    }
}
