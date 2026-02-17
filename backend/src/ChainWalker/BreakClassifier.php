<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

/**
 * Break Type Classifier for Supply Chain Edges
 *
 * Classifies each edge in the supply chain as VALID, MISSING_IN_SELLERS_JSON,
 * RELATIONSHIP_MISMATCH, DOMAIN_MISMATCH, CONFIDENTIAL, SELLERS_JSON_UNAVAILABLE,
 * or CHAIN_BROKEN according to the IAB ads.txt v1.1 and sellers.json v1.0 specs.
 *
 * The IAB supply chain validation model works as follows:
 *
 *   1. A publisher lists SSPs in their ads.txt with a seller_id and a relationship
 *      type (DIRECT or RESELLER).
 *
 *   2. Each SSP publishes a sellers.json file listing all of their sellers with
 *      seller_id, seller_type (PUBLISHER, INTERMEDIARY, BOTH), and domain.
 *
 *   3. Cross-referencing these two files tells us whether authorization is
 *      mutual (both sides agree) or broken (one side doesn't match).
 *
 * This classifier implements the cross-referencing logic. Every method is
 * heavily commented because AdTech authorization rules are non-obvious to
 * developers who haven't read the IAB specs.
 *
 * @see https://iabtechlab.com/ads-txt/
 * @see https://iabtechlab.com/sellers-json/
 */
class BreakClassifier
{
    // ─── Break Type Constants ────────────────────────────────────────
    //
    // These string constants match the frontend BreakType union type
    // exactly (see types/graph.ts). The React frontend renders different
    // colors and messages based on these values.

    /** Mutual authorization confirmed: ads.txt and sellers.json agree */
    public const VALID = 'VALID';

    /** Publisher lists SSP in ads.txt, but SSP's sellers.json has no matching seller_id */
    public const MISSING_IN_SELLERS_JSON = 'MISSING_IN_SELLERS_JSON';

    /** SSP lists entity in sellers.json, but publisher's ads.txt doesn't authorize them */
    public const MISSING_IN_ADS_TXT = 'MISSING_IN_ADS_TXT';

    /** ads.txt relationship (DIRECT/RESELLER) conflicts with sellers.json seller_type */
    public const RELATIONSHIP_MISMATCH = 'RELATIONSHIP_MISMATCH';

    /** For DIRECT entries: sellers.json domain doesn't match publisher's OWNERDOMAIN */
    public const DOMAIN_MISMATCH = 'DOMAIN_MISMATCH';

    /** Seller is marked confidential in sellers.json — identity cannot be verified */
    public const CONFIDENTIAL = 'CONFIDENTIAL';

    /** SSP's sellers.json could not be fetched or parsed */
    public const SELLERS_JSON_UNAVAILABLE = 'SELLERS_JSON_UNAVAILABLE';

    /** Intermediary hop in the chain is unreachable (no sellers.json at that domain) */
    public const CHAIN_BROKEN = 'CHAIN_BROKEN';

    // ─── Seller Type Constants ───────────────────────────────────────

    /** sellers.json seller_type values per IAB spec */
    public const SELLER_PUBLISHER = 'PUBLISHER';
    public const SELLER_INTERMEDIARY = 'INTERMEDIARY';
    public const SELLER_BOTH = 'BOTH';

    // ─── Edge Status Constants ───────────────────────────────────────
    //
    // Maps break types to a simplified 4-level status for the frontend's
    // color-coded display (green/yellow/orange/red).

    public const STATUS_VALID = 'VALID';
    public const STATUS_ISSUE = 'ISSUE';
    public const STATUS_WARNING = 'WARNING';
    public const STATUS_UNVERIFIED = 'UNVERIFIED';

    // ─── Severity / Responsibility Constants ─────────────────────────

    public const SEVERITY_CRITICAL = 'Critical';
    public const SEVERITY_WARNING = 'Warning';
    public const SEVERITY_INFO = 'Info';

    public const RESP_PUBLISHER = 'Publisher Action Required';
    public const RESP_SSP = 'SSP Action Required';
    public const RESP_EXTERNAL = 'External';

    /**
     * Classify a DIRECT ads.txt entry against its sellers.json match.
     *
     * DIRECT means the publisher claims to OWN the account at the SSP.
     * Per IAB spec section 3.1:
     *   - The publisher directly controls the seller_id at this SSP
     *   - The SSP's sellers.json should list this seller_id as PUBLISHER or BOTH
     *   - The sellers.json domain field should match the publisher's OWNERDOMAIN
     *
     * Classification rules (order matters — first match wins):
     *
     * 1. If sellers.json is unavailable → SELLERS_JSON_UNAVAILABLE
     *    (Can't verify anything without the SSP's transparency file)
     *
     * 2. If seller_id not found in sellers.json → MISSING_IN_SELLERS_JSON
     *    (Publisher says "I have an account" but SSP doesn't list it)
     *
     * 3. If seller is confidential → CONFIDENTIAL
     *    (SSP has the seller but identity is hidden — can't verify domain or type)
     *
     * 4. If seller_type is INTERMEDIARY → RELATIONSHIP_MISMATCH
     *    (Publisher says "I own this directly" but SSP says "this is a reseller account".
     *     This is a red flag — either the publisher miscategorized the relationship,
     *     or the SSP has the wrong seller_type.)
     *
     * 5. If seller domain doesn't match publisher OWNERDOMAIN → DOMAIN_MISMATCH
     *    (For DIRECT relationships, the seller's domain in sellers.json should match
     *     the publisher. A mismatch suggests the account belongs to someone else.)
     *
     * 6. If seller_type is PUBLISHER or BOTH → VALID
     *    (Both sides agree: publisher says DIRECT, SSP says PUBLISHER/BOTH.
     *     This is a healthy, verified supply path.)
     *
     * @param array|null $sellersJsonEntry The matching sellers.json entry, or null if sellers.json unavailable
     * @param bool $sellersJsonAvailable Whether the SSP's sellers.json could be fetched
     * @param string|null $publisherOwnerDomain Publisher's OWNERDOMAIN from ads.txt
     * @return array{break_type: string, seller_type: string|null, is_confidential: bool}
     */
    public static function classifyDirect(
        ?array $sellersJsonEntry,
        bool $sellersJsonAvailable,
        ?string $publisherOwnerDomain
    ): array {
        // Case 1: sellers.json couldn't be fetched at all.
        // We can't verify ANYTHING without the SSP's transparency file.
        // This is common — many smaller SSPs don't publish sellers.json.
        if (!$sellersJsonAvailable) {
            return [
                'break_type' => self::SELLERS_JSON_UNAVAILABLE,
                'seller_type' => null,
                'is_confidential' => false,
            ];
        }

        // Case 2: sellers.json exists but doesn't contain this seller_id.
        // The publisher claims to have an account, but the SSP doesn't list it.
        // This could mean: stale ads.txt, typo in seller_id, or SSP removed the account.
        if ($sellersJsonEntry === null) {
            return [
                'break_type' => self::MISSING_IN_SELLERS_JSON,
                'seller_type' => null,
                'is_confidential' => false,
            ];
        }

        $sellerType = strtoupper((string) ($sellersJsonEntry['seller_type'] ?? ''));
        $isConfidential = (bool) ($sellersJsonEntry['is_confidential'] ?? false);
        $sellerDomain = $sellersJsonEntry['domain'] ?? null;

        // Case 3: Seller is confidential — SSP hides this seller's identity.
        // Per IAB sellers.json spec section 3.2: "When is_confidential is true,
        // the name and domain fields SHOULD be empty". We can't verify anything.
        if ($isConfidential) {
            return [
                'break_type' => self::CONFIDENTIAL,
                'seller_type' => $sellerType ?: null,
                'is_confidential' => true,
            ];
        }

        // Case 4: DIRECT + INTERMEDIARY = RELATIONSHIP_MISMATCH.
        // The publisher says "I own this account" (DIRECT) but the SSP says
        // "this account belongs to a reseller" (INTERMEDIARY).
        // This is a meaningful signal: either the publisher or SSP is wrong.
        if ($sellerType === self::SELLER_INTERMEDIARY) {
            return [
                'break_type' => self::RELATIONSHIP_MISMATCH,
                'seller_type' => $sellerType,
                'is_confidential' => false,
            ];
        }

        // Case 5: Domain mismatch for DIRECT relationships.
        // Per IAB spec: for DIRECT relationships, the sellers.json "domain" field
        // should match the publisher's domain (or OWNERDOMAIN if set in ads.txt).
        // A mismatch could mean: the account is controlled by a different entity,
        // or the publisher's OWNERDOMAIN is misconfigured.
        if (
            $publisherOwnerDomain !== null
            && $sellerDomain !== null
            && strtolower((string) $sellerDomain) !== strtolower($publisherOwnerDomain)
        ) {
            return [
                'break_type' => self::DOMAIN_MISMATCH,
                'seller_type' => $sellerType ?: null,
                'is_confidential' => false,
            ];
        }

        // Case 6: DIRECT + PUBLISHER or BOTH = VALID.
        // Both sides of the chain agree:
        //   - Publisher says DIRECT ("I own this")
        //   - SSP says PUBLISHER or BOTH ("yes, this is a publisher account")
        // This is the golden path — a verified, healthy supply connection.
        return [
            'break_type' => self::VALID,
            'seller_type' => $sellerType ?: null,
            'is_confidential' => false,
        ];
    }

    /**
     * Classify a RESELLER ads.txt entry against its sellers.json match.
     *
     * RESELLER means there's an intermediary between the publisher and the SSP.
     * Per IAB spec section 3.1:
     *   - The publisher doesn't directly control the seller_id
     *   - An intermediary (ad network, exchange) manages the account
     *   - The SSP's sellers.json should list this as INTERMEDIARY or BOTH
     *
     * Classification rules (order matters):
     *
     * 1. If sellers.json unavailable → SELLERS_JSON_UNAVAILABLE
     *
     * 2. If seller_id not found → MISSING_IN_SELLERS_JSON
     *
     * 3. If seller is confidential → CONFIDENTIAL
     *
     * 4. If seller_type is PUBLISHER → RELATIONSHIP_MISMATCH
     *    (Publisher says "this is a reseller" but SSP says "this is a direct publisher".
     *     This mismatch means either the publisher miscategorized the relationship,
     *     or the SSP has incorrect metadata. Note: we do NOT check domain for RESELLER
     *     entries because the seller's domain is expected to be the intermediary's domain,
     *     not the publisher's domain.)
     *
     * 5. If seller_type is INTERMEDIARY or BOTH → VALID
     *    (Both sides agree on the intermediary nature of this connection.)
     *
     * @param array|null $sellersJsonEntry The matching sellers.json entry, or null
     * @param bool $sellersJsonAvailable Whether sellers.json could be fetched
     * @return array{break_type: string, seller_type: string|null, is_confidential: bool}
     */
    public static function classifyReseller(
        ?array $sellersJsonEntry,
        bool $sellersJsonAvailable
    ): array {
        // Case 1: sellers.json unavailable — can't verify
        if (!$sellersJsonAvailable) {
            return [
                'break_type' => self::SELLERS_JSON_UNAVAILABLE,
                'seller_type' => null,
                'is_confidential' => false,
            ];
        }

        // Case 2: seller_id not found in sellers.json
        if ($sellersJsonEntry === null) {
            return [
                'break_type' => self::MISSING_IN_SELLERS_JSON,
                'seller_type' => null,
                'is_confidential' => false,
            ];
        }

        $sellerType = strtoupper((string) ($sellersJsonEntry['seller_type'] ?? ''));
        $isConfidential = (bool) ($sellersJsonEntry['is_confidential'] ?? false);

        // Case 3: Confidential seller — can't verify identity
        if ($isConfidential) {
            return [
                'break_type' => self::CONFIDENTIAL,
                'seller_type' => $sellerType ?: null,
                'is_confidential' => true,
            ];
        }

        // Case 4: RESELLER + PUBLISHER = RELATIONSHIP_MISMATCH.
        // The publisher says "this is a reseller relationship" but the SSP lists
        // the seller_id as a direct publisher account. Either the publisher should
        // change their ads.txt to DIRECT, or the SSP should update their seller_type.
        if ($sellerType === self::SELLER_PUBLISHER) {
            return [
                'break_type' => self::RELATIONSHIP_MISMATCH,
                'seller_type' => $sellerType,
                'is_confidential' => false,
            ];
        }

        // Case 5: RESELLER + INTERMEDIARY or BOTH = VALID.
        // The publisher says there's an intermediary, and the SSP confirms
        // this seller_id belongs to an intermediary or dual-role entity.
        return [
            'break_type' => self::VALID,
            'seller_type' => $sellerType ?: null,
            'is_confidential' => false,
        ];
    }

    /**
     * Classify an intermediary chain hop (hop 3+).
     *
     * At hop 3 and beyond, we're following the intermediary chain:
     *   SSP → intermediary1 → intermediary2 → ...
     *
     * Each intermediary should have a sellers.json that lists further intermediaries.
     * If an intermediary's sellers.json is unreachable, the chain is broken.
     *
     * @param bool $sellersJsonAvailable Whether the intermediary's sellers.json could be fetched
     * @return array{break_type: string, seller_type: string|null, is_confidential: bool}
     */
    public static function classifyIntermediaryHop(bool $sellersJsonAvailable): array
    {
        // If the intermediary has no sellers.json, the chain is broken.
        // We can't trace further — this is a dead end in the supply path.
        if (!$sellersJsonAvailable) {
            return [
                'break_type' => self::CHAIN_BROKEN,
                'seller_type' => null,
                'is_confidential' => false,
            ];
        }

        // Intermediary has sellers.json — the connecting edge is valid.
        // (Individual seller entries within this sellers.json will be
        // classified by classifyReseller() in subsequent hops.)
        return [
            'break_type' => self::VALID,
            'seller_type' => self::SELLER_INTERMEDIARY,
            'is_confidential' => false,
        ];
    }

    /**
     * Map a break type to a simplified edge status for frontend display.
     *
     * The frontend uses a 4-level color system:
     *   - VALID (green): Everything checks out
     *   - WARNING (orange): Relationship or domain mismatch, or confidential
     *   - ISSUE (red): Missing entry, broken chain — supply path has a gap
     *   - UNVERIFIED (yellow): Can't check because sellers.json unavailable
     *
     * This mapping matches the frontend's breakTypeToEdgeStatus() exactly.
     *
     * @param string $breakType One of the break type constants
     * @return string One of: VALID, ISSUE, WARNING, UNVERIFIED
     */
    public static function breakTypeToEdgeStatus(string $breakType): string
    {
        switch ($breakType) {
            case self::VALID:
                return self::STATUS_VALID;
            case self::MISSING_IN_SELLERS_JSON:
            case self::MISSING_IN_ADS_TXT:
            case self::CHAIN_BROKEN:
                return self::STATUS_ISSUE;
            case self::RELATIONSHIP_MISMATCH:
            case self::DOMAIN_MISMATCH:
            case self::CONFIDENTIAL:
                return self::STATUS_WARNING;
            case self::SELLERS_JSON_UNAVAILABLE:
                return self::STATUS_UNVERIFIED;
            default:
                return self::STATUS_UNVERIFIED;
        }
    }

    /**
     * Get severity classification from edge status.
     *
     * Maps the 4-level edge status to a 3-level severity for diagnosis display.
     * Matches frontend getSeverityFromStatus() in edgeDiagnosis.ts.
     *
     * @param string $edgeStatus Edge status (VALID, ISSUE, WARNING, UNVERIFIED)
     * @return string Severity level (Critical, Warning, Info)
     */
    public static function getSeverity(string $edgeStatus): string
    {
        switch ($edgeStatus) {
            case self::STATUS_ISSUE:
                return self::SEVERITY_CRITICAL;
            case self::STATUS_WARNING:
                return self::SEVERITY_WARNING;
            default:
                return self::SEVERITY_INFO;
        }
    }

    /**
     * Generate a full diagnosis for a break type.
     *
     * Returns human-readable category, message, severity, and responsibility
     * attribution. This mirrors the frontend's diagnoseFromBreakType() in
     * edgeDiagnosis.ts exactly.
     *
     * Responsibility attribution follows IAB control boundaries:
     *   - ads.txt is controlled by the publisher → if SSP doesn't match, it's SSP's fault
     *   - sellers.json is controlled by the SSP → if publisher doesn't match, it's publisher's fault
     *   - Some issues are external (confidential sellers, broken intermediary chains)
     *
     * @param string $breakType Break type constant
     * @param string $fromDomain Source domain of the edge
     * @param string $toDomain Target domain of the edge
     * @param string $relationship ads.txt relationship (DIRECT or RESELLER)
     * @return array{severity: string, message: string, responsibility: string, category: string}
     */
    public static function diagnose(
        string $breakType,
        string $fromDomain,
        string $toDomain,
        string $relationship
    ): array {
        $edgeStatus = self::breakTypeToEdgeStatus($breakType);
        $severity = self::getSeverity($edgeStatus);

        // Each break type maps to a specific diagnosis with:
        //   - category: Short label for UI grouping
        //   - message: Human-readable explanation of what's wrong
        //   - responsibility: Who needs to fix it (Publisher / SSP / External)
        $diagnoses = [
            self::VALID => [
                'category' => 'Valid',
                'message' => "Mutual authorization confirmed between {$fromDomain} and {$toDomain}.",
                'responsibility' => self::RESP_EXTERNAL,
            ],
            self::MISSING_IN_SELLERS_JSON => [
                'category' => 'Missing in sellers.json',
                'message' => "Publisher ads.txt lists this SSP, but SSP's sellers.json has no matching seller_id for {$toDomain}.",
                'responsibility' => self::RESP_SSP,
            ],
            self::MISSING_IN_ADS_TXT => [
                'category' => 'Missing in ads.txt',
                'message' => "SSP lists entity in sellers.json, but publisher's ads.txt doesn't authorize {$fromDomain}.",
                'responsibility' => self::RESP_PUBLISHER,
            ],
            self::RELATIONSHIP_MISMATCH => [
                'category' => 'Relationship Mismatch',
                'message' => "ads.txt relationship ({$relationship}) conflicts with sellers.json seller_type for {$toDomain}.",
                'responsibility' => self::RESP_SSP,
            ],
            self::DOMAIN_MISMATCH => [
                'category' => 'Domain Mismatch',
                'message' => "sellers.json domain doesn't match publisher's OWNERDOMAIN for {$toDomain}.",
                'responsibility' => self::RESP_PUBLISHER,
            ],
            self::CONFIDENTIAL => [
                'category' => 'Confidential',
                'message' => "Seller is marked confidential -- identity cannot be verified for {$toDomain}.",
                'responsibility' => self::RESP_EXTERNAL,
            ],
            self::SELLERS_JSON_UNAVAILABLE => [
                'category' => 'sellers.json Unavailable',
                'message' => "Cannot fetch or parse sellers.json for {$toDomain}.",
                'responsibility' => self::RESP_SSP,
            ],
            self::CHAIN_BROKEN => [
                'category' => 'Chain Broken',
                'message' => "Intermediary hop unreachable or has no sellers.json at {$toDomain}.",
                'responsibility' => self::RESP_EXTERNAL,
            ],
        ];

        $diag = $diagnoses[$breakType] ?? [
            'category' => 'Unknown',
            'message' => "Unknown break type: {$breakType}",
            'responsibility' => self::RESP_EXTERNAL,
        ];

        return [
            'severity' => $severity,
            'message' => $diag['message'],
            'responsibility' => $diag['responsibility'],
            'category' => $diag['category'],
        ];
    }

    /**
     * Map edge status to frontend status color.
     *
     * Matches the STATUS_COLOR_MAP from chainAnalysis.ts:
     *   VALID → green, UNVERIFIED → yellow, WARNING → orange, ISSUE → red
     *
     * @param string $edgeStatus Edge status constant
     * @return string Color name for frontend rendering
     */
    public static function edgeStatusToColor(string $edgeStatus): string
    {
        switch ($edgeStatus) {
            case self::STATUS_VALID:
                return 'green';
            case self::STATUS_UNVERIFIED:
                return 'yellow';
            case self::STATUS_WARNING:
                return 'orange';
            case self::STATUS_ISSUE:
                return 'red';
            default:
                return 'yellow';
        }
    }
}
