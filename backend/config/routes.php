<?php

declare(strict_types=1);

/**
 * Central Route Registry
 *
 * All API routes are registered here, organized by feature module.
 * The front controller (public/index.php) loads this file and passes
 * the Router instance.
 *
 * Route convention:
 *   - All routes are prefixed with /api
 *   - POST for operations that accept a body (analyze, trace, score batch)
 *   - GET for single-resource lookups with URL params (:domain, :ssp)
 *   - Named params use :paramName (extracted by Router and available via Request::param())
 *
 * Each feature module has its own group. Feature agents (2-6) add
 * their controller classes — the routes here map to those classes.
 *
 * @param \SPO\Core\Router $router The application router instance
 */

return function (\SPO\Core\Router $router): void {

    // ─── Chain Walker / Broken Connections (Agent 2) ─────────────
    //
    // Traces the supply chain from a publisher or SSP domain,
    // walking ads.txt → sellers.json hops to find breaks.
    $router->group('/api/chain-walker', function (\SPO\Core\Router $r) {
        // POST /api/chain-walker/trace — Full chain trace
        // Body: { "domain": "example.com", "mode": "publisher"|"ssp" }
        $r->post('/trace', [\SPO\ChainWalker\ChainWalkerController::class, 'trace']);

        // GET /api/chain-walker/domain/:domain — Quick lookup for a domain's chain status
        $r->get('/domain/:domain', [\SPO\ChainWalker\ChainWalkerController::class, 'domainStatus']);

        // GET /api/chain-walker/ssp/:ssp/sellers — List sellers for an SSP
        $r->get('/ssp/:ssp/sellers', [\SPO\ChainWalker\ChainWalkerController::class, 'sspSellers']);
    });

    // ─── Duplicate Paths Detection (Agent 3) ─────────────────────
    //
    // Identifies duplicate supply paths (same publisher reachable
    // through multiple SSP paths — cost inefficiency).
    $router->group('/api/duplicate-paths', function (\SPO\Core\Router $r) {
        // POST /api/duplicate-paths/analyze — Find duplicate paths for a domain
        // Body: { "domain": "example.com", "mode": "publisher"|"ssp" }
        $r->post('/analyze', [\SPO\DuplicatePaths\DuplicatePathsController::class, 'analyze']);

        // GET /api/duplicate-paths/domain/:domain — Quick duplicate check
        $r->get('/domain/:domain', [\SPO\DuplicatePaths\DuplicatePathsController::class, 'domainAnalysis']);
    });

    // ─── Density Scoring (Agent 4) ───────────────────────────────
    //
    // Scores publisher domains on supply path density — how many
    // SSPs, what mix of DIRECT vs RESELLER, chain completeness.
    $router->group('/api/density', function (\SPO\Core\Router $r) {
        // POST /api/density/score — Batch scoring for multiple domains
        // Body: { "domains": ["example.com", "news.com", ...] }
        $r->post('/score', [\SPO\Density\DensityController::class, 'scoreBatch']);

        // GET /api/density/score/:domain — Single domain density score
        $r->get('/score/:domain', [\SPO\Density\DensityController::class, 'scoreSingle']);
    });

    // ─── SSP Optimizer (Agent 5) ─────────────────────────────────
    //
    // Analyzes a portfolio of publishers and recommends optimal SSP
    // selection (minimum set of SSPs for maximum publisher coverage).
    $router->group('/api/ssp-optimizer', function (\SPO\Core\Router $r) {
        // POST /api/ssp-optimizer/analyze — Full optimization analysis
        // Body: { "publishers": ["example.com", "news.com", ...] }
        $r->post('/analyze', [\SPO\SSPOptimizer\SSPOptimizerController::class, 'analyze']);

        // GET /api/ssp-optimizer/ssp/:ssp — SSP detail/stats
        $r->get('/ssp/:ssp', [\SPO\SSPOptimizer\SSPOptimizerController::class, 'sspDetail']);
    });

    // ─── IAB Validation (Agent 6) ────────────────────────────────
    //
    // Validates ads.txt and sellers.json files against IAB specs,
    // plus cross-reference checks between them.
    $router->group('/api/validation', function (\SPO\Core\Router $r) {
        // POST /api/validation/ads-txt — Validate a domain's ads.txt
        // Body: { "domain": "example.com" }
        $r->post('/ads-txt', [\SPO\Validation\ValidationController::class, 'validateAdsTxt']);

        // POST /api/validation/sellers-json — Validate an SSP's sellers.json
        // Body: { "domain": "google.com" }
        $r->post('/sellers-json', [\SPO\Validation\ValidationController::class, 'validateSellersJson']);

        // POST /api/validation/cross-reference — Cross-reference ads.txt vs sellers.json
        // Body: { "publisher_domain": "example.com", "ssp_domain": "google.com" }
        $r->post('/cross-reference', [\SPO\Validation\ValidationController::class, 'crossReference']);

        // POST /api/validation/schain — Validate a SupplyChain (schain) object
        // Body: { "schain": { "ver": "1.0", "complete": 1, "nodes": [...] } }
        $r->post('/schain', [\SPO\Validation\ValidationController::class, 'validateSchain']);
    });

    // ─── Health / Meta endpoints ─────────────────────────────────
    //
    // No controller needed — handled inline by the front controller.
    // These are registered here for route listing completeness but
    // the actual handlers are simple closures in index.php.
};
