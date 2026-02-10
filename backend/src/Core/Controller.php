<?php

declare(strict_types=1);

namespace SPO\Core;

/**
 * Abstract Base Controller
 *
 * All SPO feature controllers extend this class. The constructor
 * injects the shared ElasticClient singleton so every controller
 * has immediate access to Elasticsearch without boilerplate.
 *
 * Usage:
 *   class DensityController extends Controller {
 *       public function scoreSingle(array $params): void {
 *           $domain = $params['domain'];
 *           $results = $this->es->search('ads_txt', [...]);
 *           Response::json($results);
 *       }
 *   }
 *
 * Design decisions:
 * - Abstract: Cannot be instantiated directly — forces feature modules
 *   to create their own controller classes.
 * - Constructor injection: Keeps ES client access uniform. Feature
 *   controllers call $this->es->search() without setup code.
 * - Protected $es: Accessible in subclasses but not from outside.
 */
abstract class Controller
{
    /** @var ElasticClient Shared Elasticsearch client instance */
    protected ElasticClient $es;

    public function __construct()
    {
        $this->es = ElasticClient::getInstance();
    }

    // ─── Helpers for common controller patterns ──────────────────────

    /**
     * Validate that required fields exist in the request body.
     *
     * Sends a 400 error response and exits if any field is missing.
     * Keeps controller methods clean — validation happens in one line.
     *
     * Usage:
     *   $this->requireBodyParams(['domain', 'mode']);
     *   // If we reach here, both 'domain' and 'mode' exist in the body
     *
     * @param array<string> $fields Required field names
     */
    protected function requireBodyParams(array $fields): void
    {
        $body = Request::body();
        $missing = [];

        foreach ($fields as $field) {
            if (!array_key_exists($field, $body) || $body[$field] === null || $body[$field] === '') {
                $missing[] = $field;
            }
        }

        if (!empty($missing)) {
            Response::error(
                'Missing required field(s): ' . implode(', ', $missing),
                400
            );
            // exit is called inside Response::error(), but this return
            // satisfies static analysis and makes intent clear.
            return;
        }
    }

    /**
     * Parse pagination parameters from query string.
     *
     * Extracts 'page' and 'per_page' with sensible defaults and limits.
     * Prevents abuse by capping per_page at 1000.
     *
     * @param int $defaultPerPage Default items per page
     * @param int $maxPerPage Maximum allowed per_page value
     * @return array{page: int, per_page: int, offset: int}
     */
    protected function paginationParams(int $defaultPerPage = 50, int $maxPerPage = 1000): array
    {
        $page    = max(1, (int) Request::query('page', '1'));
        $perPage = min($maxPerPage, max(1, (int) Request::query('per_page', (string) $defaultPerPage)));
        $offset  = ($page - 1) * $perPage;

        return [
            'page'     => $page,
            'per_page' => $perPage,
            'offset'   => $offset,
        ];
    }

    /**
     * Normalize a domain string for consistent lookups.
     *
     * Lowercases the domain and strips common prefixes (www., http://, etc.).
     * AdTech domains must be compared case-insensitively per IAB spec.
     *
     * @param string $domain Raw domain input
     * @return string Normalized domain
     */
    protected function normalizeDomain(string $domain): string
    {
        $domain = strtolower(trim($domain));

        // Strip protocol prefixes (common user input mistake)
        $domain = (string) preg_replace('#^https?://#', '', $domain);

        // Strip trailing path/slash
        $domain = explode('/', $domain)[0];

        // Strip www. prefix — ads.txt is served from root domain
        if (str_starts_with($domain, 'www.')) {
            $domain = substr($domain, 4);
        }

        return $domain;
    }
}
