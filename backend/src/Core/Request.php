<?php

declare(strict_types=1);

namespace SPO\Core;

/**
 * HTTP Request Abstraction
 *
 * Static utility class that provides a clean interface to PHP's
 * superglobals ($_SERVER, $_GET, php://input). Using static methods
 * keeps controller code concise — no need to inject a request object.
 *
 * Design decisions:
 * - Static: This is a vanilla PHP app with one request per process.
 *   A request object would add ceremony without benefit.
 * - Lazy body parsing: JSON body is parsed once on first access
 *   and cached for the request lifetime.
 * - Route params: Stored by the Router after dispatch so controllers
 *   can access :domain, :id etc. via param().
 */
class Request
{
    /** @var array<string, mixed>|null Cached parsed JSON body */
    private static ?array $parsedBody = null;

    /** @var array<string, string> Named route parameters set by Router */
    private static array $routeParams = [];

    /**
     * Get the HTTP method (GET, POST, PUT, DELETE).
     *
     * Uppercased for consistent comparison.
     */
    public static function method(): string
    {
        return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    }

    /**
     * Get the request path without query string.
     *
     * Strips the query string from REQUEST_URI so route matching
     * works on clean paths. URL-decoded for readable param values.
     *
     * Example: '/api/density/score/example.com?verbose=1' → '/api/density/score/example.com'
     */
    public static function path(): string
    {
        $uri = $_SERVER['REQUEST_URI'] ?? '/';

        // Strip query string — routing should match on path only
        $path = parse_url($uri, PHP_URL_PATH) ?: '/';

        return $path;
    }

    /**
     * Get a query string parameter by key.
     *
     * @param string $key Parameter name
     * @param mixed $default Default value if parameter is missing
     * @return mixed Parameter value or default
     */
    public static function query(string $key, mixed $default = null): mixed
    {
        return $_GET[$key] ?? $default;
    }

    /**
     * Get all query string parameters.
     *
     * @return array<string, mixed>
     */
    public static function queryAll(): array
    {
        return $_GET;
    }

    /**
     * Get the parsed JSON request body.
     *
     * Reads php://input once and caches the result. Returns an empty
     * array if the body is empty or not valid JSON.
     *
     * @return array<string, mixed> Parsed body
     */
    public static function body(): array
    {
        if (self::$parsedBody === null) {
            $raw = file_get_contents('php://input');

            if ($raw === false || $raw === '') {
                self::$parsedBody = [];
            } else {
                $decoded = json_decode($raw, true);
                self::$parsedBody = is_array($decoded) ? $decoded : [];
            }
        }

        return self::$parsedBody;
    }

    /**
     * Get a specific field from the JSON body.
     *
     * @param string $key Field name
     * @param mixed $default Default value if field is missing
     * @return mixed Field value or default
     */
    public static function bodyParam(string $key, mixed $default = null): mixed
    {
        return self::body()[$key] ?? $default;
    }

    /**
     * Get a named route parameter set by the Router.
     *
     * For a route pattern '/api/density/score/:domain' matched against
     * '/api/density/score/example.com', param('domain') returns 'example.com'.
     *
     * @param string $key Parameter name (without the colon)
     * @param string $default Default if param not found
     * @return string Parameter value
     */
    public static function param(string $key, string $default = ''): string
    {
        return self::$routeParams[$key] ?? $default;
    }

    /**
     * Store route parameters — called by Router::dispatch().
     *
     * @param array<string, string> $params Named parameter map
     * @internal Used by Router, not intended for controller code
     */
    public static function setRouteParams(array $params): void
    {
        self::$routeParams = $params;
    }

    /**
     * Get all route parameters.
     *
     * @return array<string, string>
     */
    public static function routeParams(): array
    {
        return self::$routeParams;
    }

    /**
     * Check if the request expects JSON response.
     *
     * Checks Accept header. In practice, the SPO frontend always
     * sends JSON requests, but this is useful for content negotiation
     * in the CSV export endpoint.
     */
    public static function wantsJson(): bool
    {
        $accept = $_SERVER['HTTP_ACCEPT'] ?? '';
        return str_contains($accept, 'application/json') || str_contains($accept, '*/*');
    }

    /**
     * Reset internal state — used in tests between requests.
     *
     * @internal
     */
    public static function reset(): void
    {
        self::$parsedBody = null;
        self::$routeParams = [];
    }
}
