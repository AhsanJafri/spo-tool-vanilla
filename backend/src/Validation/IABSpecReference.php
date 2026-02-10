<?php

declare(strict_types=1);

namespace SPO\Validation;

/**
 * IAB Tech Lab Specification Reference
 *
 * Centralizes all constants, enums, regex patterns, and spec section references
 * for IAB ads.txt v1.1, sellers.json v1.0, and SupplyChain (schain) v1.0.
 *
 * Every constant documents which spec section it comes from so developers
 * can trace validation rules back to the authoritative IAB documents.
 */
final class IABSpecReference
{
    // -------------------------------------------------------------------------
    // Specification versions
    // -------------------------------------------------------------------------

    /** @see https://iabtechlab.com/ads-txt/ — ads.txt Specification v1.1 */
    public const ADS_TXT_VERSION = '1.1';

    /** @see https://iabtechlab.com/sellers-json/ — sellers.json Specification v1.0 */
    public const SELLERS_JSON_VERSION = '1.0';

    /** @see https://iabtechlab.com/supplychain/ — OpenRTB SupplyChain Object v1.0 */
    public const SCHAIN_VERSION = '1.0';

    // -------------------------------------------------------------------------
    // Specification URLs
    // -------------------------------------------------------------------------

    public const ADS_TXT_SPEC_URL = 'https://iabtechlab.com/ads-txt/';
    public const SELLERS_JSON_SPEC_URL = 'https://iabtechlab.com/sellers-json/';
    public const SCHAIN_SPEC_URL = 'https://iabtechlab.com/supplychain/';

    // -------------------------------------------------------------------------
    // ads.txt v1.1 — Relationship types
    // IAB ads.txt v1.1, Section 3.1:
    //   "The RELATIONSHIP field indicates whether the publisher (content owner)
    //    directly controls the account (DIRECT) or the account is owned by a
    //    reseller (RESELLER)."
    // -------------------------------------------------------------------------

    public const RELATIONSHIP_DIRECT = 'DIRECT';
    public const RELATIONSHIP_RESELLER = 'RESELLER';

    /** All valid relationship values per ads.txt v1.1, Section 3.1 */
    public const VALID_RELATIONSHIPS = [
        self::RELATIONSHIP_DIRECT,
        self::RELATIONSHIP_RESELLER,
    ];

    // -------------------------------------------------------------------------
    // sellers.json v1.0 — Seller types
    // IAB sellers.json v1.0, Section 3.1:
    //   "seller_type … An enumeration of the type of seller. Allowed values:
    //    PUBLISHER, INTERMEDIARY, BOTH"
    // -------------------------------------------------------------------------

    public const SELLER_TYPE_PUBLISHER = 'PUBLISHER';
    public const SELLER_TYPE_INTERMEDIARY = 'INTERMEDIARY';
    public const SELLER_TYPE_BOTH = 'BOTH';

    /** All valid seller_type values per sellers.json v1.0, Section 3.1 */
    public const VALID_SELLER_TYPES = [
        self::SELLER_TYPE_PUBLISHER,
        self::SELLER_TYPE_INTERMEDIARY,
        self::SELLER_TYPE_BOTH,
    ];

    // -------------------------------------------------------------------------
    // SupplyChain (schain) v1.0 — hp (header-passing) values
    // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
    //   "hp … Whether this node will be involved in the flow of payment for
    //    the inventory. 1 = yes (direct payment), 0 = no"
    // -------------------------------------------------------------------------

    public const SCHAIN_HP_DIRECT = 1;
    public const SCHAIN_HP_INDIRECT = 0;
    public const VALID_HP_VALUES = [0, 1];

    // -------------------------------------------------------------------------
    // SupplyChain (schain) v1.0 — complete field
    // IAB OpenRTB SupplyChain v1.0, Section 3.2.1:
    //   "complete … Flag indicating whether the chain contains all nodes
    //    involved in the transaction … 1 = yes, 0 = no"
    // -------------------------------------------------------------------------

    public const SCHAIN_COMPLETE_YES = 1;
    public const SCHAIN_COMPLETE_NO = 0;
    public const VALID_COMPLETE_VALUES = [0, 1];

    // -------------------------------------------------------------------------
    // Validation regex patterns
    // -------------------------------------------------------------------------

    /**
     * TAG-ID format: 16 hex characters.
     *
     * IAB ads.txt v1.1, Section 3.1:
     *   "CERTIFICATIONAUTHORITYID is the TAG-ID of the advertising system …
     *    a hexadecimal string of exactly 16 characters."
     *
     * @see https://www.tagtoday.net/ — Trustworthy Accountability Group
     */
    public const TAG_ID_REGEX = '/^[a-f0-9]{16}$/i';

    /**
     * Valid domain format (RFC 1034/1035 compliant).
     *
     * IAB ads.txt v1.1, Section 2:
     *   "The first field … is the domain name of the advertising system."
     *
     * Must be a bare domain: no protocol scheme, no path, no port, no trailing dot.
     */
    public const DOMAIN_REGEX = '/^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})*\.[a-zA-Z]{2,}$/';

    /**
     * Seller ID must not be empty and must not contain whitespace.
     *
     * IAB ads.txt v1.1, Section 3.1:
     *   "PUBLISHERACCOUNTID is the identifier associated with the seller
     *    or reseller account … must not be blank."
     */
    public const SELLER_ID_REGEX = '/^\S+$/';

    // -------------------------------------------------------------------------
    // Break types with IAB spec section references
    //
    // These classify cross-reference validation results between ads.txt and
    // sellers.json. Each break type maps to a specific compliance gap.
    // -------------------------------------------------------------------------

    /**
     * Break type definitions with their specification references.
     *
     * Each entry: [severity, responsibility, specRef, description]
     */
    public const BREAK_TYPES = [
        'VALID' => [
            'severity' => 'Info',
            'responsibility' => 'None',
            'specRef' => 'ads.txt v1.1 Section 3.1 + sellers.json v1.0 Section 3.1',
            'description' => 'Mutual authorization confirmed: ads.txt entry has matching sellers.json entry with compatible relationship/seller_type.',
        ],
        'MISSING_IN_SELLERS_JSON' => [
            'severity' => 'Critical',
            'responsibility' => 'SSP',
            // IAB sellers.json v1.0, Section 2:
            //   "Exchanges/SSPs should list all seller accounts in their sellers.json"
            'specRef' => 'sellers.json v1.0 Section 2',
            'description' => 'Publisher ads.txt authorizes SSP, but SSP sellers.json has no matching seller_id.',
        ],
        'MISSING_IN_ADS_TXT' => [
            'severity' => 'Critical',
            'responsibility' => 'Publisher',
            // IAB ads.txt v1.1, Section 2:
            //   "Publishers should list all authorized accounts in their ads.txt"
            'specRef' => 'ads.txt v1.1 Section 2',
            'description' => 'SSP sellers.json lists entity, but publisher ads.txt has no matching authorization.',
        ],
        'RELATIONSHIP_MISMATCH' => [
            'severity' => 'Warning',
            'responsibility' => 'SSP',
            // Cross-reference: ads.txt v1.1 Section 3.1 (relationship)
            // vs sellers.json v1.0 Section 3.1 (seller_type)
            'specRef' => 'ads.txt v1.1 Section 3.1 + sellers.json v1.0 Section 3.1',
            'description' => 'ads.txt relationship conflicts with sellers.json seller_type (e.g., DIRECT vs INTERMEDIARY).',
        ],
        'DOMAIN_MISMATCH' => [
            'severity' => 'Warning',
            'responsibility' => 'Publisher',
            // IAB ads.txt v1.1, Section 3.2:
            //   "OWNERDOMAIN … identifies the entity that owns this ads.txt file.
            //    For DIRECT relationships, the sellers.json domain should match."
            'specRef' => 'ads.txt v1.1 Section 3.2 + sellers.json v1.0 Section 3.1',
            'description' => 'For DIRECT relationship, sellers.json domain does not match publisher OWNERDOMAIN.',
        ],
        'CONFIDENTIAL' => [
            'severity' => 'Info',
            'responsibility' => 'External',
            // IAB sellers.json v1.0, Section 3.1:
            //   "is_confidential … If 1, the name and domain of the seller will
            //    not be shared by the exchange."
            'specRef' => 'sellers.json v1.0 Section 3.1 (is_confidential)',
            'description' => 'Seller is marked confidential in sellers.json; identity cannot be independently verified.',
        ],
        'SELLERS_JSON_UNAVAILABLE' => [
            'severity' => 'Warning',
            'responsibility' => 'SSP',
            // IAB sellers.json v1.0, Section 2:
            //   "The sellers.json file MUST be located at /{domain}/sellers.json"
            'specRef' => 'sellers.json v1.0 Section 2',
            'description' => 'SSP sellers.json file could not be fetched or parsed.',
        ],
        'CHAIN_BROKEN' => [
            'severity' => 'Critical',
            'responsibility' => 'External',
            // IAB OpenRTB SupplyChain v1.0, Section 3.2:
            //   "Nodes represent advertising systems … a broken chain means
            //    an intermediary node is unreachable."
            'specRef' => 'OpenRTB SupplyChain v1.0 Section 3.2',
            'description' => 'Intermediary hop in the supply chain is unreachable or missing sellers.json.',
        ],
    ];

    // -------------------------------------------------------------------------
    // Cross-reference relationship compatibility matrix
    //
    // Maps (ads.txt relationship, sellers.json seller_type) -> break type.
    //
    // IAB ads.txt v1.1, Section 3.1 + sellers.json v1.0, Section 3.1:
    //   DIRECT = publisher directly controls the account
    //   RESELLER = account is managed by an intermediary
    //
    //   PUBLISHER  = sells its own inventory
    //   INTERMEDIARY = resells others' inventory
    //   BOTH = does both
    // -------------------------------------------------------------------------

    public const CROSS_REFERENCE_MATRIX = [
        // DIRECT relationship expects PUBLISHER or BOTH seller_type
        'DIRECT' => [
            'PUBLISHER'    => 'VALID',
            'INTERMEDIARY' => 'RELATIONSHIP_MISMATCH',
            'BOTH'         => 'VALID',
        ],
        // RESELLER relationship expects INTERMEDIARY or BOTH seller_type
        'RESELLER' => [
            'PUBLISHER'    => 'RELATIONSHIP_MISMATCH',
            'INTERMEDIARY' => 'VALID',
            'BOTH'         => 'VALID',
        ],
    ];

    // -------------------------------------------------------------------------
    // Thresholds and limits
    // -------------------------------------------------------------------------

    /**
     * Maximum recommended ads.txt entries before bloat warning.
     *
     * IAB ads.txt v1.1, Best Practices:
     *   Large ads.txt files with excessive entries may indicate poor hygiene
     *   and can slow crawler processing.
     */
    public const ADS_TXT_BLOAT_THRESHOLD = 1000;

    /**
     * Maximum recommended percentage of confidential sellers before opacity warning.
     *
     * sellers.json v1.0, Section 3.1:
     *   High confidentiality rates reduce transparency of the supply path.
     */
    public const SELLERS_JSON_CONFIDENTIAL_THRESHOLD = 0.30;

    /**
     * Percentage of DIRECT entries that triggers OWNERDOMAIN requirement warning.
     *
     * ads.txt v1.1, Section 3.2:
     *   OWNERDOMAIN is strongly recommended when DIRECT entries are present.
     */
    public const DIRECT_OWNERDOMAIN_THRESHOLD = 0.50;

    // -------------------------------------------------------------------------
    // SSP domain aliases (mergers/rebrands)
    //
    // Used for domain normalization during validation. An ads.txt entry
    // referencing an old domain should still match the new domain in
    // sellers.json after the SSP rebranded.
    // -------------------------------------------------------------------------

    public const SSP_DOMAIN_ALIASES = [
        'rubiconproject.com' => 'magnite.com',
        'appnexus.com'       => 'xandr.com',
        'spotxchange.com'    => 'spotx.tv',
        'contextweb.com'     => 'pulsepoint.com',
        'lijit.com'          => 'sovrn.com',
        'rhythmone.com'      => 'unruly.co',
    ];

    // -------------------------------------------------------------------------
    // Helper methods
    // -------------------------------------------------------------------------

    /**
     * Check if a relationship value is valid per IAB ads.txt v1.1, Section 3.1.
     */
    public static function isValidRelationship(string $relationship): bool
    {
        return in_array(strtoupper(trim($relationship)), self::VALID_RELATIONSHIPS, true);
    }

    /**
     * Check if a seller_type value is valid per IAB sellers.json v1.0, Section 3.1.
     */
    public static function isValidSellerType(string $sellerType): bool
    {
        return in_array(strtoupper(trim($sellerType)), self::VALID_SELLER_TYPES, true);
    }

    /**
     * Validate a TAG-ID (cert_authority_id) format.
     *
     * IAB ads.txt v1.1, Section 3.1:
     *   "CERTIFICATIONAUTHORITYID … a hexadecimal string of exactly 16 characters."
     */
    public static function isValidTagId(string $tagId): bool
    {
        return (bool) preg_match(self::TAG_ID_REGEX, trim($tagId));
    }

    /**
     * Validate a domain format (no protocol, no path, no port).
     *
     * IAB ads.txt v1.1, Section 2:
     *   "The first field … is the domain name of the advertising system."
     */
    public static function isValidDomain(string $domain): bool
    {
        $domain = trim(strtolower($domain));
        if ($domain === '') {
            return false;
        }
        // Reject if it contains protocol, path, port, or whitespace
        if (preg_match('/[:\/\s]/', $domain)) {
            return false;
        }
        return (bool) preg_match(self::DOMAIN_REGEX, $domain);
    }

    /**
     * Validate a seller_id is non-empty and contains no whitespace.
     *
     * IAB ads.txt v1.1, Section 3.1:
     *   "PUBLISHERACCOUNTID … must not be blank."
     */
    public static function isValidSellerId(string $sellerId): bool
    {
        $sellerId = trim($sellerId);
        if ($sellerId === '') {
            return false;
        }
        return (bool) preg_match(self::SELLER_ID_REGEX, $sellerId);
    }

    /**
     * Look up cross-reference break type for a relationship+seller_type pair.
     *
     * Returns the expected break type from the compatibility matrix.
     * Returns null if either value is invalid.
     */
    public static function crossReferenceBreakType(string $relationship, string $sellerType): ?string
    {
        $relationship = strtoupper(trim($relationship));
        $sellerType = strtoupper(trim($sellerType));

        return self::CROSS_REFERENCE_MATRIX[$relationship][$sellerType] ?? null;
    }

    /**
     * Resolve an SSP domain through known aliases.
     *
     * Returns the canonical (current) domain if an alias exists,
     * or the original domain if no alias is known.
     */
    public static function resolveAlias(string $domain): string
    {
        $domain = strtolower(trim($domain));
        return self::SSP_DOMAIN_ALIASES[$domain] ?? $domain;
    }
}
