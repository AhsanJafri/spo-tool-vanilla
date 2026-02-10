<?php

declare(strict_types=1);

namespace SPO\Core;

/**
 * Simple Regex-Based URL Router
 *
 * Maps HTTP method + URL pattern to a controller method.
 * Supports named parameters like :domain, :id that get extracted
 * from the URL and passed to the handler.
 *
 * Design decisions:
 * - No framework dependency — vanilla PHP regex routing.
 * - Named params use :paramName syntax (familiar from Express/Laravel).
 * - Routes are registered as [Controller::class, 'methodName'] tuples
 *   so we can lazily instantiate controllers (don't load all modules
 *   on every request).
 * - Group prefix support for organizing routes by feature module.
 *
 * Pattern examples:
 *   '/api/density/score/:domain'   → matches '/api/density/score/example.com'
 *   '/api/chain-walker/trace'      → matches exact path
 *   '/api/ssp-optimizer/ssp/:ssp'  → matches '/api/ssp-optimizer/ssp/google.com'
 */
class Router
{
    /**
     * Registered routes indexed by HTTP method.
     *
     * Structure: [
     *   'GET' => [
     *     ['pattern' => '/api/foo/:id', 'regex' => '#^/api/foo/(?P<id>[^/]+)$#', 'handler' => [...], 'params' => ['id']],
     *     ...
     *   ],
     *   'POST' => [...],
     * ]
     *
     * @var array<string, array<int, array{pattern: string, regex: string, handler: array{0: class-string, 1: string}, params: array<string>}>>
     */
    private array $routes = [];

    /**
     * Current group prefix for organizing routes by module.
     *
     * Set via group() method. Routes registered inside a group
     * callback automatically get this prefix prepended.
     */
    private string $groupPrefix = '';

    /**
     * Register a GET route.
     *
     * @param string $pattern URL pattern (e.g., '/api/density/score/:domain')
     * @param array{0: class-string, 1: string} $handler [ControllerClass, 'method']
     */
    public function get(string $pattern, array $handler): self
    {
        return $this->addRoute('GET', $pattern, $handler);
    }

    /**
     * Register a POST route.
     */
    public function post(string $pattern, array $handler): self
    {
        return $this->addRoute('POST', $pattern, $handler);
    }

    /**
     * Register a PUT route.
     */
    public function put(string $pattern, array $handler): self
    {
        return $this->addRoute('PUT', $pattern, $handler);
    }

    /**
     * Register a DELETE route.
     */
    public function delete(string $pattern, array $handler): self
    {
        return $this->addRoute('DELETE', $pattern, $handler);
    }

    /**
     * Group routes under a common prefix.
     *
     * Usage:
     *   $router->group('/api/density', function (Router $r) {
     *       $r->post('/score', [DensityController::class, 'scoreBatch']);
     *       $r->get('/score/:domain', [DensityController::class, 'scoreSingle']);
     *   });
     *
     * @param string $prefix URL prefix to prepend to all routes in the callback
     * @param callable(Router): void $callback Registration callback
     */
    public function group(string $prefix, callable $callback): self
    {
        // Save and restore prefix to support nested groups
        $previousPrefix = $this->groupPrefix;
        $this->groupPrefix = $previousPrefix . $prefix;

        $callback($this);

        $this->groupPrefix = $previousPrefix;
        return $this;
    }

    /**
     * Dispatch an HTTP request to the matching route handler.
     *
     * Iterates registered routes for the request method and tests
     * each regex against the request path. First match wins.
     *
     * @param string $method HTTP method (GET, POST, etc.)
     * @param string $path Request path (e.g., '/api/density/score/example.com')
     * @return bool True if a route matched and was dispatched
     */
    public function dispatch(string $method, string $path): bool
    {
        $method = strtoupper($method);

        // Normalize path: remove trailing slash (but keep root '/')
        if ($path !== '/' && str_ends_with($path, '/')) {
            $path = rtrim($path, '/');
        }

        $routes = $this->routes[$method] ?? [];

        foreach ($routes as $route) {
            if (preg_match($route['regex'], $path, $matches)) {
                // Extract named parameters from the regex match
                $params = [];
                foreach ($route['params'] as $paramName) {
                    $params[$paramName] = urldecode($matches[$paramName] ?? '');
                }

                // Store matched params so Request::param() can access them
                Request::setRouteParams($params);

                // Lazily instantiate the controller and call the method.
                // Controllers are only constructed when their route matches,
                // keeping memory usage low for the 99% of routes that don't match.
                [$controllerClass, $methodName] = $route['handler'];

                /** @var Controller $controller */
                $controller = new $controllerClass();
                $controller->$methodName($params);

                return true;
            }
        }

        return false;
    }

    /**
     * Internal: register a route for any HTTP method.
     *
     * Converts the :paramName pattern syntax to a regex with named
     * capture groups. For example:
     *   '/api/density/score/:domain' → '#^/api/density/score/(?P<domain>[^/]+)$#'
     *
     * @param string $method HTTP method
     * @param string $pattern URL pattern with :param placeholders
     * @param array{0: class-string, 1: string} $handler Controller + method
     */
    private function addRoute(string $method, string $pattern, array $handler): self
    {
        $fullPattern = $this->groupPrefix . $pattern;

        // Extract parameter names from the pattern
        $params = [];
        if (preg_match_all('/:([a-zA-Z_]+)/', $fullPattern, $paramMatches)) {
            $params = $paramMatches[1];
        }

        // Convert :paramName to regex named capture groups.
        // [^/]+ matches any character except / (URL segment boundary).
        $regex = preg_replace(
            '/:([a-zA-Z_]+)/',
            '(?P<$1>[^/]+)',
            $fullPattern
        );

        // Anchor the regex to match the full path exactly
        $regex = '#^' . $regex . '$#';

        $this->routes[$method][] = [
            'pattern' => $fullPattern,
            'regex'   => $regex,
            'handler' => $handler,
            'params'  => $params,
        ];

        return $this;
    }

    /**
     * Get all registered routes (for debugging / route listing).
     *
     * @return array<string, array<int, array{pattern: string, handler: array{0: class-string, 1: string}}>>
     */
    public function getRoutes(): array
    {
        $result = [];
        foreach ($this->routes as $method => $routes) {
            foreach ($routes as $route) {
                $result[$method][] = [
                    'pattern' => $route['pattern'],
                    'handler' => $route['handler'],
                ];
            }
        }
        return $result;
    }
}
