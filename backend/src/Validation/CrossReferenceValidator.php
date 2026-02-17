<?php

declare(strict_types=1);

namespace SPO\Validation;

use SPO\Core\ElasticClient;

/**
 * Cross-validates ads.txt entries against sellers.json entries for a
 * publisher-SSP pair.
 *
 * This is the core compliance check: given a publisher domain and an SSP
 * domain, do the ads.txt authorizations match what the SSP declares in
 * its sellers.json?
 *
 * References:
 *   - IAB ads.txt v1.1, Section 3.1 (entry fields, relationship semantics)
 *   - IAB sellers.json v1.0, Section 3.1 (seller fields, seller_type semantics)
 *   - Break types defined in IABSpecReference::BREAK_TYPES
 */
class CrossReferenceValidator
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Cross-validate a publisher ↔ SSP pair.
     *
     * Returns a structured result with per-entry classification and an
     * overall summary of the supply-path health between the two entities.
     *
     * @return array{
     *   publisher: string,
     *   ssp: string,
     *   entries: array<int, array<string, mixed>>,
     *   summary: array<string, int>,
     *   valid: bool,
     *   validatedAt: string
     * }
     */
    public function validate(string $publisherDomain, string $sspDomain): array
    {
        $publisherDomain = strtolower(trim($publisherDomain));
        $sspDomain = strtolower(trim($sspDomain));

        // Also check if this SSP has a known alias
        // (e.g., rubiconproject.com -> magnite.com)
        $canonicalSsp = IABSpecReference::resolveAlias($sspDomain);

        // Step 1: Fetch ads.txt entries for this publisher-SSP pair
        // IAB ads.txt v1.1, Section 3.1:
        //   Each entry authorizes a specific SSP (domain) + account (seller_id)
        $adsTxtEntries = $this->fetchAdsTxtEntries($publisherDomain, $sspDomain, $canonicalSsp);

        // Step 2: Fetch all sellers.json entries for this SSP
        // IAB sellers.json v1.0, Section 2:
        //   SSP publishes a list of all sellers in their sellers.json
        $sellersJsonEntries = $this->fetchSellersJsonEntries($sspDomain, $canonicalSsp);

        // Build a lookup: seller_id -> sellers.json entry
        $sellersLookup = [];
        foreach ($sellersJsonEntries as $sellerEntry) {
            $sid = $sellerEntry['seller_id'] ?? '';
            if ($sid !== '') {
                $sellersLookup[$sid] = $sellerEntry;
            }
        }

        // Build a lookup: seller_id -> ads.txt entry (for reverse check)
        $adsTxtLookup = [];
        foreach ($adsTxtEntries as $adsTxtEntry) {
            $sid = $adsTxtEntry['seller_id'] ?? '';
            if ($sid !== '') {
                $adsTxtLookup[$sid] = $adsTxtEntry;
            }
        }

        // Extract OWNERDOMAIN from ads.txt entries (if available)
        $ownerDomain = null;
        foreach ($adsTxtEntries as $entry) {
            if (!empty($entry['owner_domain'])) {
                $ownerDomain = strtolower($entry['owner_domain']);
                break;
            }
        }

        // Step 3: Forward check — each ads.txt entry matched against sellers.json
        $results = [];
        $statusCounts = [
            'VALID' => 0,
            'MISSING_IN_SELLERS_JSON' => 0,
            'RELATIONSHIP_MISMATCH' => 0,
            'DOMAIN_MISMATCH' => 0,
            'CONFIDENTIAL' => 0,
        ];

        foreach ($adsTxtEntries as $adsTxtEntry) {
            $classified = $this->classifyForward(
                $adsTxtEntry,
                $sellersLookup,
                $ownerDomain
            );
            $results[] = $classified;
            $breakType = $classified['breakType'];
            if (isset($statusCounts[$breakType])) {
                $statusCounts[$breakType]++;
            }
        }

        // Step 4: Reverse check — sellers.json entries with no matching ads.txt
        // IAB ads.txt v1.1, Section 2:
        //   "Publishers should list all authorized accounts in their ads.txt"
        $reverseResults = [];
        $missingInAdsTxtCount = 0;
        foreach ($sellersJsonEntries as $sellerEntry) {
            $sid = $sellerEntry['seller_id'] ?? '';
            if ($sid !== '' && !isset($adsTxtLookup[$sid])) {
                $reverseResults[] = [
                    'seller_id'  => $sid,
                    'breakType'  => 'MISSING_IN_ADS_TXT',
                    'severity'   => IABSpecReference::BREAK_TYPES['MISSING_IN_ADS_TXT']['severity'],
                    'responsibility' => IABSpecReference::BREAK_TYPES['MISSING_IN_ADS_TXT']['responsibility'],
                    'specRef'    => IABSpecReference::BREAK_TYPES['MISSING_IN_ADS_TXT']['specRef'],
                    'message'    => "SSP sellers.json lists seller_id '{$sid}' but publisher ads.txt has no matching entry for {$sspDomain}.",
                    'sellerEntry' => [
                        'seller_type' => $sellerEntry['seller_type'] ?? null,
                        'name'        => $sellerEntry['name'] ?? null,
                        'domain'      => $sellerEntry['domain'] ?? null,
                    ],
                ];
                $missingInAdsTxtCount++;
            }
        }

        $hasErrors = ($statusCounts['MISSING_IN_SELLERS_JSON'] > 0)
            || ($statusCounts['RELATIONSHIP_MISMATCH'] > 0)
            || ($statusCounts['DOMAIN_MISMATCH'] > 0)
            || ($missingInAdsTxtCount > 0);

        return [
            'publisher'    => $publisherDomain,
            'ssp'          => $sspDomain,
            'entries'      => $results,
            'reverseEntries' => $reverseResults,
            'summary'      => array_merge($statusCounts, ['MISSING_IN_ADS_TXT' => $missingInAdsTxtCount]),
            'adsTxtCount'  => count($adsTxtEntries),
            'sellersJsonCount' => count($sellersJsonEntries),
            'valid'        => !$hasErrors,
            'validatedAt'  => gmdate('Y-m-d\TH:i:s\Z'),
        ];
    }

    /**
     * Classify a single ads.txt entry against sellers.json data (forward check).
     *
     * Classification logic per IAB cross-reference rules:
     *
     * 1. No matching seller_id in sellers.json
     *    -> MISSING_IN_SELLERS_JSON (Critical, SSP responsibility)
     *
     * 2. Matching seller_id found, but is_confidential=1
     *    -> CONFIDENTIAL (Info, External)
     *
     * 3. DIRECT + INTERMEDIARY seller_type
     *    -> RELATIONSHIP_MISMATCH (Warning, SSP responsibility)
     *
     * 4. DIRECT + domain != OWNERDOMAIN
     *    -> DOMAIN_MISMATCH (Warning, Publisher responsibility)
     *
     * 5. DIRECT + PUBLISHER/BOTH -> VALID
     *
     * 6. RESELLER + PUBLISHER -> RELATIONSHIP_MISMATCH (Warning, SSP)
     *
     * 7. RESELLER + INTERMEDIARY/BOTH -> VALID
     *
     * @param array<string, mixed>              $adsTxtEntry
     * @param array<string, array<string,mixed>> $sellersLookup  seller_id -> entry
     * @param string|null                        $ownerDomain    Publisher OWNERDOMAIN
     *
     * @return array<string, mixed>
     */
    private function classifyForward(
        array $adsTxtEntry,
        array $sellersLookup,
        ?string $ownerDomain
    ): array {
        $sellerId = $adsTxtEntry['seller_id'] ?? '';
        $relationship = strtoupper(trim($adsTxtEntry['relationship'] ?? ''));

        $base = [
            'seller_id'     => $sellerId,
            'relationship'  => $relationship,
            'line_number'   => $adsTxtEntry['line_number'] ?? null,
        ];

        // ---------------------------------------------------------------
        // Case 1: No matching seller_id in sellers.json
        // IAB sellers.json v1.0, Section 2:
        //   "Exchanges/SSPs should list all seller accounts in their sellers.json"
        // ---------------------------------------------------------------
        if (!isset($sellersLookup[$sellerId])) {
            return array_merge($base, [
                'breakType'      => 'MISSING_IN_SELLERS_JSON',
                'severity'       => IABSpecReference::BREAK_TYPES['MISSING_IN_SELLERS_JSON']['severity'],
                'responsibility' => IABSpecReference::BREAK_TYPES['MISSING_IN_SELLERS_JSON']['responsibility'],
                'specRef'        => IABSpecReference::BREAK_TYPES['MISSING_IN_SELLERS_JSON']['specRef'],
                'message'        => "No matching seller_id '{$sellerId}' in SSP's sellers.json.",
                'sellerEntry'    => null,
            ]);
        }

        $sellerEntry = $sellersLookup[$sellerId];
        $sellerType = strtoupper(trim($sellerEntry['seller_type'] ?? ''));
        $isConfidential = ($sellerEntry['is_confidential'] ?? false);
        $isConfidential = ($isConfidential === true || $isConfidential === 1 || $isConfidential === '1');
        $sellerDomain = strtolower(trim($sellerEntry['domain'] ?? ''));

        $sellerInfo = [
            'seller_type'    => $sellerType,
            'name'           => $sellerEntry['name'] ?? null,
            'domain'         => $sellerEntry['domain'] ?? null,
            'is_confidential' => $isConfidential,
        ];

        // ---------------------------------------------------------------
        // Case 2: Seller is confidential — cannot verify identity
        // IAB sellers.json v1.0, Section 3.1:
        //   "If is_confidential is 1, the name and domain of the seller
        //    will not be shared by the exchange."
        // ---------------------------------------------------------------
        if ($isConfidential && $relationship === 'DIRECT') {
            return array_merge($base, [
                'breakType'      => 'CONFIDENTIAL',
                'severity'       => IABSpecReference::BREAK_TYPES['CONFIDENTIAL']['severity'],
                'responsibility' => IABSpecReference::BREAK_TYPES['CONFIDENTIAL']['responsibility'],
                'specRef'        => IABSpecReference::BREAK_TYPES['CONFIDENTIAL']['specRef'],
                'message'        => "Seller '{$sellerId}' is marked confidential. DIRECT relationship cannot be verified.",
                'sellerEntry'    => $sellerInfo,
            ]);
        }

        // ---------------------------------------------------------------
        // Case 3 & 6: Relationship vs seller_type compatibility
        // IAB ads.txt v1.1, Section 3.1 + sellers.json v1.0, Section 3.1:
        //   DIRECT = publisher controls the account -> expects PUBLISHER or BOTH
        //   RESELLER = intermediary manages the account -> expects INTERMEDIARY or BOTH
        // ---------------------------------------------------------------
        $breakType = IABSpecReference::crossReferenceBreakType($relationship, $sellerType);

        if ($breakType === 'RELATIONSHIP_MISMATCH') {
            return array_merge($base, [
                'breakType'      => 'RELATIONSHIP_MISMATCH',
                'severity'       => IABSpecReference::BREAK_TYPES['RELATIONSHIP_MISMATCH']['severity'],
                'responsibility' => IABSpecReference::BREAK_TYPES['RELATIONSHIP_MISMATCH']['responsibility'],
                'specRef'        => IABSpecReference::BREAK_TYPES['RELATIONSHIP_MISMATCH']['specRef'],
                'message'        => "ads.txt relationship={$relationship} conflicts with sellers.json seller_type={$sellerType} for seller_id '{$sellerId}'.",
                'sellerEntry'    => $sellerInfo,
            ]);
        }

        // ---------------------------------------------------------------
        // Case 4: DIRECT + domain mismatch with OWNERDOMAIN
        // IAB ads.txt v1.1, Section 3.2:
        //   "OWNERDOMAIN … identifies the entity that owns this ads.txt file."
        //   For DIRECT relationships, sellers.json domain should match OWNERDOMAIN.
        // ---------------------------------------------------------------
        if ($relationship === 'DIRECT' && $ownerDomain !== null && $sellerDomain !== '' && $sellerDomain !== $ownerDomain) {
            return array_merge($base, [
                'breakType'      => 'DOMAIN_MISMATCH',
                'severity'       => IABSpecReference::BREAK_TYPES['DOMAIN_MISMATCH']['severity'],
                'responsibility' => IABSpecReference::BREAK_TYPES['DOMAIN_MISMATCH']['responsibility'],
                'specRef'        => IABSpecReference::BREAK_TYPES['DOMAIN_MISMATCH']['specRef'],
                'message'        => "DIRECT entry for seller_id '{$sellerId}': sellers.json domain='{$sellerDomain}' does not match OWNERDOMAIN='{$ownerDomain}'.",
                'sellerEntry'    => $sellerInfo,
            ]);
        }

        // ---------------------------------------------------------------
        // Case 5 & 7: VALID
        // ads.txt v1.1 Section 3.1 + sellers.json v1.0 Section 3.1:
        //   Mutual authorization confirmed with compatible relationship/seller_type.
        // ---------------------------------------------------------------
        return array_merge($base, [
            'breakType'      => 'VALID',
            'severity'       => IABSpecReference::BREAK_TYPES['VALID']['severity'],
            'responsibility' => IABSpecReference::BREAK_TYPES['VALID']['responsibility'],
            'specRef'        => IABSpecReference::BREAK_TYPES['VALID']['specRef'],
            'message'        => "Valid: ads.txt {$relationship} matches sellers.json {$sellerType} for seller_id '{$sellerId}'.",
            'sellerEntry'    => $sellerInfo,
        ]);
    }

    /**
     * Fetch ads.txt entries for a publisher-SSP pair.
     *
     * Queries both the raw SSP domain and its canonical alias (if different)
     * to handle SSP rebrands (e.g., rubiconproject.com -> magnite.com).
     *
     * @return array<int, array<string, mixed>>
     */
    private function fetchAdsTxtEntries(string $publisherDomain, string $sspDomain, string $canonicalSsp): array
    {
        $domains = array_unique([$sspDomain, $canonicalSsp]);

        $body = [
            'query' => [
                'bool' => [
                    'must' => [
                        ['term' => ['publisher_domain' => $publisherDomain]],
                    ],
                    'filter' => [
                        ['terms' => ['ssp_domain' => $domains]],
                    ],
                ],
            ],
            'size' => 10000,
            'sort' => [
                ['line_number' => 'asc'],
            ],
        ];

        $response = $this->es->search('spo_ads_txt_entries', $body);

        $entries = [];
        foreach (($response['hits']['hits'] ?? []) as $hit) {
            $entries[] = $hit['_source'] ?? [];
        }

        return $entries;
    }

    /**
     * Fetch sellers.json entries for an SSP domain.
     *
     * Queries both the raw SSP domain and its canonical alias.
     *
     * @return array<int, array<string, mixed>>
     */
    private function fetchSellersJsonEntries(string $sspDomain, string $canonicalSsp): array
    {
        $domains = array_unique([$sspDomain, $canonicalSsp]);

        $body = [
            'query' => [
                'terms' => [
                    'ssp_domain' => $domains,
                ],
            ],
            'size' => 10000,
        ];

        $response = $this->es->search('spo_sellers_json_entries', $body);

        $entries = [];
        foreach (($response['hits']['hits'] ?? []) as $hit) {
            $entries[] = $hit['_source'] ?? [];
        }

        return $entries;
    }
}
