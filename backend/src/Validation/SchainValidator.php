<?php

declare(strict_types=1);

namespace SPO\Validation;

use SPO\Core\ElasticClient;

/**
 * Validates SupplyChain (schain) objects per IAB OpenRTB SupplyChain v1.0.
 *
 * Reference: https://iabtechlab.com/supplychain/
 *
 * The SupplyChain object appears in OpenRTB 2.6 / 3.0 bid requests.
 * Each node in the chain represents an advertising system that handled
 * the impression. This validator checks structural correctness and
 * optionally cross-references each node against ads.txt / sellers.json
 * data stored in Elasticsearch.
 */
class SchainValidator
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Validate a SupplyChain (schain) object.
     *
     * Expected input structure (per OpenRTB SupplyChain v1.0, Section 3.2):
     * {
     *   "ver": "1.0",
     *   "complete": 1,
     *   "nodes": [
     *     { "asi": "exchange1.com", "sid": "pub-123", "hp": 1, "rid": "...", "name": "...", "domain": "..." },
     *     { "asi": "exchange2.com", "sid": "acct-456", "hp": 0 }
     *   ]
     * }
     *
     * @param array<string, mixed> $schain  The schain object from a bid request
     * @param bool $crossReference          Whether to verify nodes against ES data
     */
    public function validate(array $schain, bool $crossReference = true): ValidationResult
    {
        $identifier = 'schain';
        $result = new ValidationResult($identifier, IABSpecReference::SCHAIN_VERSION);

        // ---------------------------------------------------------------
        // Field: ver (version)
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.1:
        //   "ver … Version of the supply chain specification in use …
        //    should be '1.0'"
        // ---------------------------------------------------------------
        $ver = $schain['ver'] ?? null;
        if ($ver === null || $ver === '') {
            $result->addError(
                'ver',
                "schain.ver is missing. Should be '1.0'.",
                'OpenRTB SupplyChain v1.0, Section 3.2.1: "ver … Version of the supply chain specification"'
            );
        } elseif ((string) $ver !== '1.0') {
            $result->addWarning(
                'ver',
                "schain.ver is '{$ver}', expected '1.0'. Unknown version may contain incompatible changes.",
                'OpenRTB SupplyChain v1.0, Section 3.2.1: "ver … should be 1.0"'
            );
        }

        // ---------------------------------------------------------------
        // Field: complete
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.1:
        //   "complete … Flag indicating whether the chain contains all nodes
        //    involved in the transaction … 1 = yes, 0 = no"
        // ---------------------------------------------------------------
        $complete = $schain['complete'] ?? null;
        if ($complete === null) {
            $result->addError(
                'complete',
                "schain.complete is missing. Must be 0 or 1.",
                'OpenRTB SupplyChain v1.0, Section 3.2.1: "complete … Flag indicating whether the chain contains all nodes"'
            );
        } elseif (!in_array($complete, IABSpecReference::VALID_COMPLETE_VALUES, true)
                   && !in_array((int) $complete, IABSpecReference::VALID_COMPLETE_VALUES, true)) {
            $result->addError(
                'complete',
                "schain.complete must be 0 or 1. Got: " . json_encode($complete),
                'OpenRTB SupplyChain v1.0, Section 3.2.1: "complete … 1 = yes, 0 = no"'
            );
        }

        // ---------------------------------------------------------------
        // Field: nodes (array of supply chain node objects)
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "nodes … Array of SupplyChainNode objects in the order of the chain."
        // ---------------------------------------------------------------
        $nodes = $schain['nodes'] ?? null;
        if ($nodes === null || !is_array($nodes)) {
            $result->addError(
                'nodes',
                "schain.nodes is missing or not an array.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "nodes … Array of SupplyChainNode objects"'
            );
            return $result;
        }

        if (count($nodes) === 0) {
            $result->addError(
                'nodes',
                "schain.nodes is empty. At least one node is required.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "nodes … Array of SupplyChainNode objects"'
            );
            return $result;
        }

        $result->entryCount = count($nodes);

        // Validate each node
        foreach ($nodes as $index => $node) {
            $this->validateNode($node, $index, $result, $crossReference);
        }

        // ---------------------------------------------------------------
        // Chain structure observations
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "The first node should be the publisher/seller (closest to content),
        //    and the last node should be the final exchange (closest to DSP)."
        // ---------------------------------------------------------------
        if (count($nodes) > 0) {
            $firstNode = $nodes[0];
            $lastNode = $nodes[count($nodes) - 1];

            // First node should typically be hp=1 (direct payment to publisher)
            if (isset($firstNode['hp']) && (int) $firstNode['hp'] !== IABSpecReference::SCHAIN_HP_DIRECT) {
                $result->addInfo(
                    'nodes[0].hp',
                    "First node (publisher/seller) has hp=0. Typically the first node has hp=1 (direct payment)."
                );
            }

            // If complete=1 and only one node, that's fine (direct sale)
            if ((int) ($complete ?? 0) === 1 && count($nodes) === 1) {
                $result->addInfo(
                    'nodes',
                    "Complete chain with single node indicates a direct sale."
                );
            }
        }

        return $result;
    }

    /**
     * Validate a single SupplyChainNode.
     *
     * IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
     *   Each node: { asi, sid, hp, rid, name, domain }
     *   - asi: REQUIRED. The canonical domain of the SSP, exchange, or
     *     verification service.
     *   - sid: REQUIRED. The seller_id used within the advertising system.
     *   - hp: REQUIRED. Whether this node is involved in the flow of payment.
     *     1 = direct payment, 0 = not involved in payment.
     *   - rid: OPTIONAL. Request ID from the system.
     *   - name: OPTIONAL. Name of the advertising system.
     *   - domain: OPTIONAL. Business domain of the advertising system.
     *
     * @param array<string, mixed> $node
     * @param int                  $index
     * @param ValidationResult     $result
     * @param bool                 $crossReference
     */
    private function validateNode(
        array $node,
        int $index,
        ValidationResult $result,
        bool $crossReference
    ): void {
        $prefix = "nodes[{$index}]";

        // ---------------------------------------------------------------
        // Field: asi (Advertising System Identifier) — REQUIRED
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "asi … REQUIRED. The canonical domain of the SSP, exchange,
        //    or verification service involved in the transaction."
        // ---------------------------------------------------------------
        $asi = $node['asi'] ?? '';
        if ($asi === '') {
            $result->addError(
                "{$prefix}.asi",
                "asi (advertising system identifier) is missing at node {$index}.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "asi … REQUIRED"'
            );
        } elseif (!IABSpecReference::isValidDomain($asi)) {
            $result->addWarning(
                "{$prefix}.asi",
                "asi '{$asi}' at node {$index} is not a valid domain format.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "asi … canonical domain of the SSP"'
            );
        }

        // ---------------------------------------------------------------
        // Field: sid (Seller ID) — REQUIRED
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "sid … REQUIRED. The seller_id / account_id used within the
        //    advertising system to identify the seller."
        // ---------------------------------------------------------------
        $sid = $node['sid'] ?? '';
        if ($sid === '') {
            $result->addError(
                "{$prefix}.sid",
                "sid (seller ID) is missing at node {$index}.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "sid … REQUIRED"'
            );
        }

        // ---------------------------------------------------------------
        // Field: hp (header passing / payment) — REQUIRED
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "hp … REQUIRED. Whether this node will be involved in the flow
        //    of payment for the inventory. 1 = yes, 0 = no"
        // ---------------------------------------------------------------
        $hp = $node['hp'] ?? null;
        if ($hp === null) {
            $result->addError(
                "{$prefix}.hp",
                "hp (payment flag) is missing at node {$index}. Must be 0 or 1.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "hp … REQUIRED. 1 = yes, 0 = no"'
            );
        } elseif (!in_array((int) $hp, IABSpecReference::VALID_HP_VALUES, true)) {
            $result->addError(
                "{$prefix}.hp",
                "hp must be 0 or 1 at node {$index}. Got: " . json_encode($hp),
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "hp … 1 = yes, 0 = no"'
            );
        }

        // ---------------------------------------------------------------
        // Optional field: domain
        // IAB OpenRTB SupplyChain v1.0, Section 3.2.2:
        //   "domain … OPTIONAL. The business domain of the entity
        //    represented by this node."
        // ---------------------------------------------------------------
        $domain = $node['domain'] ?? null;
        if ($domain !== null && $domain !== '' && !IABSpecReference::isValidDomain($domain)) {
            $result->addWarning(
                "{$prefix}.domain",
                "domain '{$domain}' at node {$index} is not a valid domain format.",
                'OpenRTB SupplyChain v1.0, Section 3.2.2: "domain … business domain of the entity"'
            );
        }

        // ---------------------------------------------------------------
        // Cross-reference: verify asi+sid against ads.txt and sellers.json
        // IAB OpenRTB SupplyChain v1.0, Section 4:
        //   "Each asi+sid pair should be verifiable against the ads.txt file
        //    of the publisher and the sellers.json file of the advertising system."
        // ---------------------------------------------------------------
        if ($crossReference && $asi !== '' && $sid !== '') {
            $this->crossReferenceNode($asi, $sid, $index, $result);
        }
    }

    /**
     * Cross-reference an schain node's asi+sid against Elasticsearch data.
     *
     * Checks:
     * 1. Does the SSP (asi) have a sellers.json entry for this sid?
     * 2. Is there any ads.txt entry referencing this asi+sid?
     *
     * @param string           $asi     SSP domain
     * @param string           $sid     Seller ID
     * @param int              $index   Node index in the chain
     * @param ValidationResult $result
     */
    private function crossReferenceNode(
        string $asi,
        string $sid,
        int $index,
        ValidationResult $result
    ): void {
        $prefix = "nodes[{$index}]";
        $canonicalAsi = IABSpecReference::resolveAlias($asi);

        // Check sellers.json for this asi+sid
        // IAB sellers.json v1.0, Section 2:
        //   SSP should have a sellers.json entry for every seller_id
        $sellersBody = [
            'query' => [
                'bool' => [
                    'must' => [
                        ['terms' => ['ssp_domain' => array_unique([$asi, $canonicalAsi])]],
                        ['term' => ['seller_id' => $sid]],
                    ],
                ],
            ],
            'size' => 1,
        ];

        $sellersResult = $this->es->search('spo_sellers_json_entries', $sellersBody);
        $sellersHits = $sellersResult['hits']['total']['value'] ?? 0;

        if ($sellersHits === 0) {
            $result->addWarning(
                "{$prefix}.asi+sid",
                "schain node {$index}: asi='{$asi}', sid='{$sid}' not found in sellers.json. SSP may not list this seller.",
                'OpenRTB SupplyChain v1.0, Section 4 + sellers.json v1.0, Section 2'
            );
        }

        // Check ads.txt for any publisher listing this asi+sid
        // IAB ads.txt v1.1, Section 2:
        //   Publishers authorize SSPs by listing them in ads.txt
        $adsTxtBody = [
            'query' => [
                'bool' => [
                    'must' => [
                        ['terms' => ['ssp_domain' => array_unique([$asi, $canonicalAsi])]],
                        ['term' => ['seller_id' => $sid]],
                    ],
                ],
            ],
            'size' => 1,
        ];

        $adsTxtResult = $this->es->search('spo_ads_txt_entries', $adsTxtBody);
        $adsTxtHits = $adsTxtResult['hits']['total']['value'] ?? 0;

        if ($adsTxtHits === 0) {
            $result->addWarning(
                "{$prefix}.asi+sid",
                "schain node {$index}: asi='{$asi}', sid='{$sid}' not found in any publisher's ads.txt.",
                'OpenRTB SupplyChain v1.0, Section 4 + ads.txt v1.1, Section 2'
            );
        }
    }
}
