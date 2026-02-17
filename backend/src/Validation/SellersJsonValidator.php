<?php

declare(strict_types=1);

namespace SPO\Validation;

use SPO\Core\ElasticClient;

/**
 * Validates sellers.json entries against IAB Tech Lab sellers.json Specification v1.0.
 *
 * Reference: https://iabtechlab.com/sellers-json/
 *
 * This validator fetches all sellers.json entries for a given SSP domain
 * from Elasticsearch and checks each entry against the IAB specification.
 */
class SellersJsonValidator
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Validate all sellers.json entries for an SSP domain.
     *
     * Checks each seller entry against IAB sellers.json v1.0 field requirements,
     * then runs file-level checks (duplicate seller_ids, confidentiality ratio).
     */
    public function validate(string $domain): ValidationResult
    {
        $domain = strtolower(trim($domain));
        $result = new ValidationResult($domain, IABSpecReference::SELLERS_JSON_VERSION);

        // IAB sellers.json v1.0, Section 2:
        //   "The sellers.json file MUST be located at /{domain}/sellers.json"
        if (!IABSpecReference::isValidDomain($domain)) {
            $result->addError(
                'domain',
                "Invalid domain format: '{$domain}'. Must be a bare domain with no protocol, path, or port.",
                'sellers.json v1.0, Section 2: "sellers.json file MUST be located at /{domain}/sellers.json"'
            );
            return $result;
        }

        // Fetch all sellers.json entries for this SSP from Elasticsearch
        $entries = $this->fetchEntries($domain);
        $result->entryCount = count($entries);

        if ($result->entryCount === 0) {
            $result->addInfo('entries', "No sellers.json entries found for SSP domain '{$domain}'.");
            return $result;
        }

        // Track seller_ids for duplicate detection and confidential count
        $seenSellerIds = []; // seller_id => count
        $confidentialCount = 0;

        foreach ($entries as $entry) {
            $this->validateEntry($entry, $result, $seenSellerIds, $confidentialCount);
        }

        // File-level validations
        $this->validateFileLevelRules($result, $seenSellerIds, $confidentialCount);

        return $result;
    }

    /**
     * Validate a single sellers.json entry against IAB sellers.json v1.0, Section 3.1.
     *
     * @param array<string, mixed>  $entry            Elasticsearch document
     * @param ValidationResult      $result           Accumulates errors/warnings
     * @param array<string, int>    $seenSellerIds    Tracks duplicate seller_ids (by reference)
     * @param int                   $confidentialCount Tracks confidential entries (by reference)
     */
    private function validateEntry(
        array $entry,
        ValidationResult $result,
        array &$seenSellerIds,
        int &$confidentialCount
    ): void {
        $sellerId = $entry['seller_id'] ?? '';
        $entryRef = $sellerId !== '' ? " (seller_id: {$sellerId})" : '';
        $isConfidential = $this->isTruthy($entry['is_confidential'] ?? false);

        if ($isConfidential) {
            $confidentialCount++;
        }

        // ---------------------------------------------------------------
        // Field: seller_id (REQUIRED)
        // IAB sellers.json v1.0, Section 3.1:
        //   "seller_id … REQUIRED. The seller_id is a unique identifier
        //    within the exchange."
        // ---------------------------------------------------------------
        if ($sellerId === '') {
            $result->addError(
                'seller_id',
                "seller_id is empty. Every seller entry must have a seller_id.",
                'sellers.json v1.0, Section 3.1: "seller_id … REQUIRED"'
            );
        } else {
            // Track for duplicate detection
            if (!isset($seenSellerIds[$sellerId])) {
                $seenSellerIds[$sellerId] = 0;
            }
            $seenSellerIds[$sellerId]++;
        }

        // ---------------------------------------------------------------
        // Field: seller_type (REQUIRED)
        // IAB sellers.json v1.0, Section 3.1:
        //   "seller_type … REQUIRED. An enumeration of the type of seller.
        //    Allowed values: PUBLISHER, INTERMEDIARY, BOTH"
        // ---------------------------------------------------------------
        $sellerType = $entry['seller_type'] ?? '';
        if ($sellerType === '') {
            $result->addError(
                'seller_type',
                "seller_type is empty{$entryRef}. Must be PUBLISHER, INTERMEDIARY, or BOTH.",
                'sellers.json v1.0, Section 3.1: "seller_type … REQUIRED. Allowed values: PUBLISHER, INTERMEDIARY, BOTH"'
            );
        } elseif (!IABSpecReference::isValidSellerType($sellerType)) {
            $result->addError(
                'seller_type',
                "Invalid seller_type: '{$sellerType}'{$entryRef}. Must be PUBLISHER, INTERMEDIARY, or BOTH.",
                'sellers.json v1.0, Section 3.1: "seller_type … Allowed values: PUBLISHER, INTERMEDIARY, BOTH"'
            );
        }

        // ---------------------------------------------------------------
        // Field: name (REQUIRED unless is_confidential=1)
        // IAB sellers.json v1.0, Section 3.1:
        //   "name … REQUIRED unless is_confidential is 1. The display name
        //    of the seller."
        // ---------------------------------------------------------------
        $name = $entry['name'] ?? '';
        if ($name === '' && !$isConfidential) {
            $result->addError(
                'name',
                "name is empty{$entryRef} and is_confidential is not set. Name is required for non-confidential sellers.",
                'sellers.json v1.0, Section 3.1: "name … REQUIRED unless is_confidential is 1"'
            );
        }

        // ---------------------------------------------------------------
        // Field: domain (REQUIRED unless is_confidential=1)
        // IAB sellers.json v1.0, Section 3.1:
        //   "domain … REQUIRED unless is_confidential is 1. The business
        //    domain of the entity that is the seller."
        // ---------------------------------------------------------------
        $domain = $entry['domain'] ?? '';
        if ($domain === '' && !$isConfidential) {
            $result->addError(
                'domain',
                "domain is empty{$entryRef} and is_confidential is not set. Domain is required for non-confidential sellers.",
                'sellers.json v1.0, Section 3.1: "domain … REQUIRED unless is_confidential is 1"'
            );
        } elseif ($domain !== '' && !IABSpecReference::isValidDomain($domain)) {
            $result->addWarning(
                'domain',
                "Invalid domain format: '{$domain}'{$entryRef}.",
                'sellers.json v1.0, Section 3.1: "domain … The business domain of the entity"'
            );
        }

        // ---------------------------------------------------------------
        // Field: is_confidential (must be boolean/0/1)
        // IAB sellers.json v1.0, Section 3.1:
        //   "is_confidential … An integer (0 or 1) indicating whether the
        //    seller is confidential."
        // ---------------------------------------------------------------
        if (isset($entry['is_confidential'])) {
            if (!$this->isValidBooleanField($entry['is_confidential'])) {
                $result->addError(
                    'is_confidential',
                    "is_confidential must be a boolean, 0, or 1{$entryRef}. Got: " . json_encode($entry['is_confidential']),
                    'sellers.json v1.0, Section 3.1: "is_confidential … an integer (0 or 1)"'
                );
            }
        }

        // ---------------------------------------------------------------
        // Field: is_passthrough (optional, if present must be boolean/0/1)
        // IAB sellers.json v1.0, Section 3.1:
        //   "is_passthrough … OPTIONAL. An integer (0 or 1) indicating
        //    whether the seller is a passthrough partner."
        // ---------------------------------------------------------------
        if (isset($entry['is_passthrough']) && $entry['is_passthrough'] !== null) {
            if (!$this->isValidBooleanField($entry['is_passthrough'])) {
                $result->addError(
                    'is_passthrough',
                    "is_passthrough must be a boolean, 0, or 1{$entryRef}. Got: " . json_encode($entry['is_passthrough']),
                    'sellers.json v1.0, Section 3.1: "is_passthrough … OPTIONAL. An integer (0 or 1)"'
                );
            }
        }
    }

    /**
     * Validate file-level rules across all entries.
     *
     * @param ValidationResult   $result
     * @param array<string, int> $seenSellerIds  seller_id => occurrence count
     * @param int                $confidentialCount
     */
    private function validateFileLevelRules(
        ValidationResult $result,
        array $seenSellerIds,
        int $confidentialCount
    ): void {
        // ---------------------------------------------------------------
        // Duplicate seller_ids
        // IAB sellers.json v1.0, Section 3.1:
        //   "seller_id … a unique identifier within the exchange."
        //   Duplicates indicate SSP data quality issues.
        // ---------------------------------------------------------------
        foreach ($seenSellerIds as $sid => $count) {
            if ($count > 1) {
                $result->addWarning(
                    'seller_id',
                    "Duplicate seller_id: '{$sid}' appears {$count} times. Each seller_id should be unique within the exchange.",
                    'sellers.json v1.0, Section 3.1: "seller_id … a unique identifier within the exchange"'
                );
            }
        }

        // ---------------------------------------------------------------
        // Confidentiality ratio
        // sellers.json v1.0, Section 3.1:
        //   High confidentiality rates reduce supply-path transparency.
        // ---------------------------------------------------------------
        if ($result->entryCount > 0) {
            $confidentialPct = $confidentialCount / $result->entryCount;
            if ($confidentialPct > IABSpecReference::SELLERS_JSON_CONFIDENTIAL_THRESHOLD) {
                $result->addWarning(
                    'is_confidential',
                    sprintf(
                        '%d of %d sellers (%.0f%%) are confidential (threshold: %.0f%%). High confidentiality reduces supply-path transparency.',
                        $confidentialCount,
                        $result->entryCount,
                        $confidentialPct * 100,
                        IABSpecReference::SELLERS_JSON_CONFIDENTIAL_THRESHOLD * 100
                    ),
                    'sellers.json v1.0, Section 3.1: "is_confidential … reduces the transparency of the supply path"'
                );
            }
        }
    }

    /**
     * Check whether a value is a valid boolean-like field (boolean, 0, 1).
     *
     * @param mixed $value
     */
    private function isValidBooleanField(mixed $value): bool
    {
        return $value === true || $value === false
            || $value === 0 || $value === 1
            || $value === '0' || $value === '1';
    }

    /**
     * Interpret a value as truthy (boolean true, 1, or "1").
     *
     * @param mixed $value
     */
    private function isTruthy(mixed $value): bool
    {
        return $value === true || $value === 1 || $value === '1';
    }

    /**
     * Fetch all sellers.json entries for an SSP domain from Elasticsearch.
     *
     * @return array<int, array<string, mixed>>
     */
    private function fetchEntries(string $domain): array
    {
        $body = [
            'query' => [
                'term' => [
                    'ssp_domain' => $domain,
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
