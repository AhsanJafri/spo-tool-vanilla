<?php

declare(strict_types=1);

namespace SPO\Validation;

use SPO\Core\Controller;
use SPO\Core\Request;
use SPO\Core\Response;

/**
 * API controller for IAB compliance validation endpoints.
 *
 * Endpoints:
 *   POST /api/validation/ads-txt          — Validate ads.txt for a publisher domain
 *   POST /api/validation/sellers-json     — Validate sellers.json for an SSP domain
 *   POST /api/validation/cross-reference  — Cross-validate ads.txt ↔ sellers.json
 *   POST /api/validation/schain           — Validate a SupplyChain object
 */
class ValidationController extends Controller
{
    /**
     * POST /api/validation/ads-txt
     * Body: { "domain": "example.com" }
     *
     * Validates all ads.txt entries for the given publisher domain
     * against IAB Tech Lab ads.txt Specification v1.1.
     */
    public function validateAdsTxt(): void
    {
        $domain = Request::bodyParam('domain');

        if (empty($domain) || !is_string($domain)) {
            Response::error('Missing or invalid "domain" parameter. Must be a non-empty string.', 400);
            return;
        }

        $validator = new AdsTxtValidator($this->es);
        $result = $validator->validate($domain);

        Response::json($result->toArray());
    }

    /**
     * POST /api/validation/sellers-json
     * Body: { "domain": "google.com" }
     *
     * Validates all sellers.json entries for the given SSP domain
     * against IAB Tech Lab sellers.json Specification v1.0.
     */
    public function validateSellersJson(): void
    {
        $domain = Request::bodyParam('domain');

        if (empty($domain) || !is_string($domain)) {
            Response::error('Missing or invalid "domain" parameter. Must be a non-empty string.', 400);
            return;
        }

        $validator = new SellersJsonValidator($this->es);
        $result = $validator->validate($domain);

        Response::json($result->toArray());
    }

    /**
     * POST /api/validation/cross-reference
     * Body: { "publisher_domain": "example.com", "ssp_domain": "google.com" }
     *
     * Cross-validates a publisher's ads.txt entries against an SSP's
     * sellers.json entries to identify authorization gaps.
     */
    public function crossReference(): void
    {
        $publisherDomain = Request::bodyParam('publisher_domain');
        $sspDomain = Request::bodyParam('ssp_domain');

        if (empty($publisherDomain) || !is_string($publisherDomain)) {
            Response::error('Missing or invalid "publisher_domain" parameter. Must be a non-empty string.', 400);
            return;
        }

        if (empty($sspDomain) || !is_string($sspDomain)) {
            Response::error('Missing or invalid "ssp_domain" parameter. Must be a non-empty string.', 400);
            return;
        }

        $validator = new CrossReferenceValidator($this->es);
        $result = $validator->validate($publisherDomain, $sspDomain);

        Response::json($result);
    }

    /**
     * POST /api/validation/schain
     * Body: { "schain": { "ver": "1.0", "complete": 1, "nodes": [...] } }
     *
     * Validates a SupplyChain (schain) object per IAB OpenRTB SupplyChain v1.0.
     * Optionally cross-references each node against Elasticsearch data.
     */
    public function validateSchain(): void
    {
        $schain = Request::bodyParam('schain');

        if (empty($schain) || !is_array($schain)) {
            Response::error('Missing or invalid "schain" parameter. Must be a SupplyChain object with ver, complete, and nodes.', 400);
            return;
        }

        $crossReference = Request::bodyParam('cross_reference', true);

        $validator = new SchainValidator($this->es);
        $result = $validator->validate($schain, (bool) $crossReference);

        Response::json($result->toArray());
    }
}
