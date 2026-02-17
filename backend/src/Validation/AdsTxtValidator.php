<?php

declare(strict_types=1);

namespace SPO\Validation;

use SPO\Core\ElasticClient;

/**
 * Validates ads.txt entries against IAB Tech Lab ads.txt Specification v1.1.
 *
 * Reference: https://iabtechlab.com/ads-txt/
 *
 * This validator fetches all ads.txt entries for a given publisher domain
 * from Elasticsearch and checks each entry plus the file-level metadata
 * against the IAB specification.
 */
class AdsTxtValidator
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Validate all ads.txt entries for a publisher domain.
     *
     * Checks each entry against IAB ads.txt v1.1 field requirements,
     * then runs file-level checks (duplicates, OWNERDOMAIN, bloat).
     */
    public function validate(string $domain): ValidationResult
    {
        $domain = strtolower(trim($domain));
        $result = new ValidationResult($domain, IABSpecReference::ADS_TXT_VERSION);

        // IAB ads.txt v1.1, Section 2: domain in the URL must be valid
        if (!IABSpecReference::isValidDomain($domain)) {
            $result->addError(
                'domain',
                "Invalid domain format: '{$domain}'. Must be a bare domain with no protocol, path, or port.",
                'ads.txt v1.1, Section 2: "ads.txt file must be located at /{domain}/ads.txt"'
            );
            return $result;
        }

        // Fetch all ads.txt entries for this publisher from Elasticsearch
        $entries = $this->fetchEntries($domain);
        $result->entryCount = count($entries);

        if ($result->entryCount === 0) {
            $result->addInfo('entries', "No ads.txt entries found for domain '{$domain}'.");
            return $result;
        }

        // Track variables and duplicates across all entries
        $ownerDomain = null;
        $managerDomain = null;
        $directCount = 0;
        $seen = []; // Track duplicates: "ssp_domain|seller_id|relationship"

        foreach ($entries as $entry) {
            $this->validateEntry($entry, $result, $seen, $directCount);

            // Extract variables from entries (if stored at document level)
            if (!empty($entry['owner_domain'])) {
                $ownerDomain = $entry['owner_domain'];
            }
            if (!empty($entry['manager_domain'])) {
                $managerDomain = $entry['manager_domain'];
            }

            if (isset($entry['relationship']) && strtoupper($entry['relationship']) === 'DIRECT') {
                $directCount++;
            }
        }

        // File-level validations
        $this->validateFileLevelRules($result, $ownerDomain, $directCount);

        // IAB ads.txt v1.1, Best Practices: warn if file is bloated
        if ($result->entryCount > IABSpecReference::ADS_TXT_BLOAT_THRESHOLD) {
            $result->addWarning(
                'entryCount',
                "ads.txt has {$result->entryCount} entries (threshold: " . IABSpecReference::ADS_TXT_BLOAT_THRESHOLD . "). Large files may indicate poor ads.txt hygiene.",
                'ads.txt v1.1, Best Practices: "Publishers should review and prune their ads.txt regularly"'
            );
        }

        // Informational: report OWNERDOMAIN and MANAGERDOMAIN if present
        if ($ownerDomain !== null) {
            $result->addInfo('OWNERDOMAIN', "OWNERDOMAIN is set to: {$ownerDomain}");
        }
        if ($managerDomain !== null) {
            $result->addInfo('MANAGERDOMAIN', "MANAGERDOMAIN is set to: {$managerDomain}");
        }

        return $result;
    }

    /**
     * Validate a single ads.txt entry against IAB ads.txt v1.1, Section 3.1.
     *
     * @param array<string, mixed> $entry     Elasticsearch document
     * @param ValidationResult     $result    Accumulates errors/warnings
     * @param array<string, bool>  $seen      Tracks duplicates (passed by reference)
     * @param int                  $directCount Not used here, tracked by caller
     */
    private function validateEntry(array $entry, ValidationResult $result, array &$seen, int &$directCount): void
    {
        $lineRef = isset($entry['line_number']) ? " (line {$entry['line_number']})" : '';

        // ---------------------------------------------------------------
        // Field: ssp_domain (first field in ads.txt line)
        // IAB ads.txt v1.1, Section 3.1:
        //   "The first field … is the domain name of the advertising system."
        // ---------------------------------------------------------------
        $sspDomain = $entry['ssp_domain'] ?? '';
        if ($sspDomain === '') {
            $result->addError(
                'ssp_domain',
                "SSP domain is empty{$lineRef}.",
                'ads.txt v1.1, Section 3.1: "The first field is the domain name of the advertising system"'
            );
        } elseif (!IABSpecReference::isValidDomain($sspDomain)) {
            $result->addError(
                'ssp_domain',
                "Invalid SSP domain format: '{$sspDomain}'{$lineRef}. Must be a valid domain (no protocol, no path, no port).",
                'ads.txt v1.1, Section 3.1: "domain name of the advertising system"'
            );
        }

        // ---------------------------------------------------------------
        // Field: seller_id (second field)
        // IAB ads.txt v1.1, Section 3.1:
        //   "PUBLISHERACCOUNTID is the identifier associated with the seller
        //    or reseller account … must not be blank."
        // ---------------------------------------------------------------
        $sellerId = $entry['seller_id'] ?? '';
        if ($sellerId === '') {
            $result->addError(
                'seller_id',
                "Seller ID is empty{$lineRef}.",
                'ads.txt v1.1, Section 3.1: "PUBLISHERACCOUNTID … must not be blank"'
            );
        } elseif (!IABSpecReference::isValidSellerId($sellerId)) {
            $result->addError(
                'seller_id',
                "Seller ID contains whitespace: '{$sellerId}'{$lineRef}.",
                'ads.txt v1.1, Section 3.1: "PUBLISHERACCOUNTID … identifier associated with the account"'
            );
        }

        // ---------------------------------------------------------------
        // Field: relationship (third field)
        // IAB ads.txt v1.1, Section 3.1:
        //   "The RELATIONSHIP field must be either DIRECT or RESELLER
        //    (case-insensitive)."
        // ---------------------------------------------------------------
        $relationship = $entry['relationship'] ?? '';
        if ($relationship === '') {
            $result->addError(
                'relationship',
                "Relationship field is empty{$lineRef}.",
                'ads.txt v1.1, Section 3.1: "The RELATIONSHIP field must be either DIRECT or RESELLER"'
            );
        } elseif (!IABSpecReference::isValidRelationship($relationship)) {
            $result->addError(
                'relationship',
                "Invalid relationship value: '{$relationship}'{$lineRef}. Must be DIRECT or RESELLER.",
                'ads.txt v1.1, Section 3.1: "The RELATIONSHIP field must be either DIRECT or RESELLER"'
            );
        }

        // ---------------------------------------------------------------
        // Field: cert_authority_id (fourth field, optional)
        // IAB ads.txt v1.1, Section 3.1:
        //   "CERTIFICATIONAUTHORITYID is optional. If present, it is the
        //    TAG-ID … a hexadecimal string of exactly 16 characters."
        // ---------------------------------------------------------------
        $certId = $entry['cert_authority_id'] ?? null;
        if ($certId !== null && $certId !== '') {
            if (!IABSpecReference::isValidTagId($certId)) {
                $result->addWarning(
                    'cert_authority_id',
                    "Invalid TAG-ID format: '{$certId}'{$lineRef}. Expected 16 hex characters (e.g., f08c47fec0942fa0).",
                    'ads.txt v1.1, Section 3.1: "CERTIFICATIONAUTHORITYID … hexadecimal string of exactly 16 characters"'
                );
            }
        }

        // ---------------------------------------------------------------
        // Duplicate detection
        // IAB ads.txt v1.1, Section 3.1:
        //   Duplicate entries (same domain + seller_id + relationship) are
        //   redundant and indicate poor file maintenance.
        // ---------------------------------------------------------------
        $normalizedRelationship = strtoupper(trim($relationship));
        $dedupeKey = strtolower($sspDomain) . '|' . trim($sellerId) . '|' . $normalizedRelationship;
        if (isset($seen[$dedupeKey])) {
            $result->addWarning(
                'duplicate',
                "Duplicate entry: {$sspDomain}, {$sellerId}, {$normalizedRelationship}{$lineRef}.",
                'ads.txt v1.1, Section 3.1: "Each unique combination of domain, account ID, and relationship should appear only once"'
            );
        } else {
            $seen[$dedupeKey] = true;
        }
    }

    /**
     * Validate file-level rules that span across all entries.
     *
     * @param ValidationResult $result
     * @param string|null      $ownerDomain  OWNERDOMAIN variable value
     * @param int              $directCount  Number of DIRECT entries
     */
    private function validateFileLevelRules(ValidationResult $result, ?string $ownerDomain, int $directCount): void
    {
        // IAB ads.txt v1.1, Section 3.2:
        //   "OWNERDOMAIN … identifies the entity that owns this ads.txt file.
        //    If DIRECT entries are present, OWNERDOMAIN SHOULD be set so that
        //    validators can confirm the publisher is who they claim to be."
        if ($ownerDomain === null && $directCount > 0) {
            $directPct = $result->entryCount > 0 ? $directCount / $result->entryCount : 0;

            if ($directPct > IABSpecReference::DIRECT_OWNERDOMAIN_THRESHOLD) {
                $result->addWarning(
                    'OWNERDOMAIN',
                    "ads.txt has {$directCount} DIRECT entries (" . round($directPct * 100) . "%) but no OWNERDOMAIN variable set.",
                    'ads.txt v1.1, Section 3.2: "OWNERDOMAIN variable SHOULD be set when DIRECT entries are present"'
                );
            }
        }
    }

    /**
     * Fetch all ads.txt entries for a publisher domain from Elasticsearch.
     *
     * @return array<int, array<string, mixed>>
     */
    private function fetchEntries(string $domain): array
    {
        $body = [
            'query' => [
                'term' => [
                    'publisher_domain' => $domain,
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
}
