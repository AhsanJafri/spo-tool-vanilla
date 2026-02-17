<?php

declare(strict_types=1);

namespace SPO\Density;

use SPO\Core\ElasticClient;

/**
 * Density Data Service
 *
 * Queries the spo_density index (ES index/alias: spo_density) and returns
 * density score data for the frontend. Documents follow the mapping:
 * density_score, num_of_direct, num_of_reseller, direct_perc, unique_sellers,
 * num_of_ads_lines, volume_score, reseller_score, ssp_spread_score,
 * direct_publisher, reseller_publisher, url.
 */
class DensityService
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Fetch density records with pagination.
     *
     * @param int $page Page number (1-based)
     * @param int $perPage Items per page
     * @param string|null $url Optional filter by url (keyword match)
     * @return array{items: array, total: int}
     */
    public function getRecords(int $page, int $perPage, ?string $url = null): array
    {
        $offset = ($page - 1) * $perPage;

        $query = ['match_all' => (object) []];

        if ($url !== null && $url !== '') {
            $query = ElasticClient::termQuery('url', $url);
        }

        $body = [
            'query' => $query,
            'from'  => $offset,
            'size'  => $perPage,
            'sort'  => [['density_score' => ['order' => 'desc']]],
        ];

        $response = $this->es->search('density', $body, null);
        $items    = ElasticClient::extractHits($response);
        $total    = ElasticClient::extractTotal($response);

        return [
            'items' => $items,
            'total' => $total,
        ];
    }

    /**
     * Search unique URLs matching a prefix (for autocomplete).
     *
     * @param string $q Search prefix (min 2 chars)
     * @param int $limit Max URLs to return
     * @return array<string> Unique URLs matching the prefix
     */
    public function searchUrls(string $q, int $limit = 25): array
    {
        $q = trim($q);
        if ($q === '' || strlen($q) < 2) {
            return [];
        }

        $body = [
            'query' => [
                'prefix' => ['url' => ['value' => strtolower($q)]],
            ],
            'size'  => 10,
            '_source' => ['url'],
            'sort'  => [['density_score' => ['order' => 'desc']]],
        ];

        $response = $this->es->search('density', $body, 100);
        $hits     = ElasticClient::extractHits($response);
        $urls     = [];
        $seen     = [];

        foreach ($hits as $doc) {
            $u = $doc['url'] ?? '';
            if ($u !== '' && !isset($seen[$u])) {
                $seen[$u] = true;
                $urls[]   = $u;
                if (count($urls) >= $limit) {
                    break;
                }
            }
        }

        return $urls;
    }

    /**
     * Fetch a single density record by URL.
     *
     * @param string $url URL to look up
     * @return array|null Document or null if not found
     */
    public function getByUrl(string $url): ?array
    {
        $response = $this->es->search('density', [
            'query' => ElasticClient::termQuery('url', $url),
            'size'  => 1,
        ], 1);

        $items = ElasticClient::extractHits($response);
        return $items[0] ?? null;
    }

    /**
     * Fetch density records for multiple URLs in one query.
     *
     * @param array<string> $urls URLs/domains to look up (deduplicated, max 10k)
     * @return array<int, array> Array of records (order matches input where found)
     */
    public function getByUrls(array $urls): array
    {
        $urls = array_values(array_unique(array_filter(array_map('trim', $urls))));
        if (empty($urls)) {
            return [];
        }

        $urls = array_slice($urls, 0, 1000);

        $body = [
            'query' => ElasticClient::termsQuery('url', $urls),
            'size'  => count($urls),
            'sort'  => [['density_score' => ['order' => 'desc']]],
        ];

        $response = $this->es->search('density', $body, count($urls));
        return ElasticClient::extractHits($response);
    }
}
