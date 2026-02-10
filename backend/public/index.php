<?php

declare(strict_types=1);

/**
 * SPO Backend — Front Controller
 *
 * All HTTP requests are routed through this file (via Apache .htaccess
 * or nginx try_files). It handles:
 *   1. Autoloading (Composer PSR-4)
 *   2. CORS headers (frontend runs on a different origin)
 *   3. Route dispatch
 *   4. Global error handling
 *
 * This is a vanilla PHP application — no framework. The routing is
 * handled by SPO\Core\Router with a simple regex-based pattern matcher.
 */

// ─── Autoloader ──────────────────────────────────────────────────────
// Composer generates the PSR-4 autoloader from composer.json mappings.
// SPO\ namespace maps to src/ directory.

$autoloader = dirname(__DIR__) . '/vendor/autoload.php';

if (!file_exists($autoloader)) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode([
        'error' => 'Dependencies not installed. Run: composer install',
        'code'  => 500,
    ]);
    exit;
}

require_once $autoloader;

use SPO\Core\Request;
use SPO\Core\Response;
use SPO\Core\Router;

// ─── Global Error Handling ───────────────────────────────────────────
// Convert PHP errors to exceptions so they flow through the same
// error handling path. Catch everything and return JSON — never
// leak raw PHP errors to the API consumer.

set_error_handler(function (int $severity, string $message, string $file, int $line): bool {
    // Don't throw for suppressed errors (@-operator)
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new \ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(function (\Throwable $e): void {
    // Log the full error for debugging (stderr goes to web server error log)
    error_log(sprintf(
        "SPO Uncaught Exception: %s in %s:%d\n%s",
        $e->getMessage(),
        $e->getFile(),
        $e->getLine(),
        $e->getTraceAsString()
    ));

    // Return a clean JSON error — never expose stack traces to clients
    $status = ($e->getCode() >= 400 && $e->getCode() < 600) ? $e->getCode() : 500;
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error' => $status === 500 ? 'Internal server error' : $e->getMessage(),
        'code'  => $status,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
});

// ─── CORS Headers ────────────────────────────────────────────────────
// The React frontend runs on a different origin (e.g., localhost:3000
// in dev, or a CDN domain in production). CORS headers allow the
// browser to make cross-origin requests.
//
// In production, restrict Access-Control-Allow-Origin to the actual
// frontend domain. Using '*' here for development flexibility.

$allowedOrigin = getenv('CORS_ORIGIN') ?: '*';

header("Access-Control-Allow-Origin: {$allowedOrigin}");
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept, Authorization');
header('Access-Control-Max-Age: 86400'); // Cache preflight for 24 hours

// Handle CORS preflight (OPTIONS) requests immediately.
// Browsers send OPTIONS before any cross-origin POST/PUT/DELETE.
if (Request::method() === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ─── Built-in Routes ─────────────────────────────────────────────────
// Health check and meta routes are handled here before the router
// loads — keeps them fast and dependency-free.

$path = Request::path();

if ($path === '/api/health') {
    Response::json([
        'status'  => 'ok',
        'service' => 'spo-backend',
        'time'    => gmdate('Y-m-d\TH:i:s\Z'),
    ]);
    // exit is called inside Response::json()
}

// ─── Route Dispatch ──────────────────────────────────────────────────

$router = new Router();

// Load route definitions from config/routes.php.
// The file returns a closure that registers all feature routes.
$routeRegistrar = require dirname(__DIR__) . '/config/routes.php';
$routeRegistrar($router);

// Dispatch the request to the matching route handler.
// Router returns false if no route matched.
$dispatched = $router->dispatch(Request::method(), $path);

if (!$dispatched) {
    // No matching route — return 404 with helpful context
    Response::error(
        "Route not found: {$path}",
        404
    );
}
