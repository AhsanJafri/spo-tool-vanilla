<?php

declare(strict_types=1);

/**
 * SPO Backend — File-Based API Dispatcher
 *
 * All requests to /backend/public/api/* are routed through this file.
 * Path → file mapping is simple and explicit. Each API handler lives
 * in backend/api/ as a standalone PHP file.
 *
 * Architecture:
 * - lib/bootstrap.php: autoload, CORS, error handling, helpers
 * - api/*.php: one file per endpoint, includes bootstrap, calls services
 * - src/*: service classes (business logic, ES queries)
 */

$uri = $_SERVER['REQUEST_URI'] ?? '/';
$path = parse_url($uri, PHP_URL_PATH) ?: '/';

// Strip /backend/public prefix
if (strpos($path, '/backend/public') === 0) {
    $path = substr($path, strlen('/backend/public'));
    $path = $path === '' || $path[0] !== '/' ? '/' . $path : $path;
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

// Path → handler file + optional route params
$routes = [
    'GET' => [
        '/api/health' => ['api/health.php', []],
        '/api/density' => ['api/density.php', []],
    ],
    'POST' => [
        '/api/chain-walker/trace' => ['api/chain-walker-trace.php', []],
        '/api/duplicate-paths/analyze' => ['api/duplicate-paths-analyze.php', []],
        '/api/ssp-optimizer/analyze' => ['api/ssp-optimizer-analyze.php', []],
        '/api/validation/ads-txt' => ['api/validation-ads-txt.php', []],
        '/api/validation/sellers-json' => ['api/validation-sellers-json.php', []],
        '/api/validation/cross-reference' => ['api/validation-cross-reference.php', []],
        '/api/validation/schain' => ['api/validation-schain.php', []],
    ],
];

// Check exact match first
$routesForMethod = $routes[$method] ?? [];
if (isset($routesForMethod[$path])) {
    [$file, $params] = $routesForMethod[$path];
    $GLOBALS['_route_params'] = $params;
    require __DIR__ . '/' . $file;
    exit;
}

// Match dynamic routes (GET with params in path)
if ($method === 'GET') {
    // GET /api/density/url/:url
    if (preg_match('#^/api/density/url/(.+)$#', $path, $m)) {
        $GLOBALS['_route_params'] = ['url' => urldecode($m[1])];
        require __DIR__ . '/api/density-url.php';
        exit;
    }
    // GET /api/ssp-optimizer/ssp/:ssp
    if (preg_match('#^/api/ssp-optimizer/ssp/([^/]+)$#', $path, $m)) {
        $GLOBALS['_route_params'] = ['ssp' => urldecode($m[1])];
        require __DIR__ . '/api/ssp-optimizer-ssp.php';
        exit;
    }
}

// 404
header('Content-Type: application/json; charset=utf-8');
http_response_code(404);
echo json_encode(['error' => "Route not found: {$path}", 'code' => 404], JSON_UNESCAPED_UNICODE);
