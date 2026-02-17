<?php

declare(strict_types=1);

/**
 * Bootstrap — Autoload, CORS, Error Handling, ES Client
 *
 * Every API file includes this first. Sets up:
 * - Composer PSR-4 autoloader
 * - CORS headers for cross-origin requests
 * - Global error/exception handlers (JSON responses)
 * - Returns ElasticClient instance for ES queries
 */

$autoloader = dirname(__DIR__) . '/vendor/autoload.php';

if (!file_exists($autoloader)) {
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode(['error' => 'Dependencies not installed. Run: composer install', 'code' => 500]);
    exit;
}

require_once $autoloader;

use SPO\Core\ElasticClient;

// ─── Error Handling ─────────────────────────────────────────────────
set_error_handler(function (int $severity, string $message, string $file, int $line): bool {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(function (Throwable $e): void {
    error_log(sprintf("SPO Exception: %s in %s:%d\n%s", $e->getMessage(), $e->getFile(), $e->getLine(), $e->getTraceAsString()));
    $code = ($e->getCode() >= 400 && $e->getCode() < 600) ? (int) $e->getCode() : 500;
    header('Content-Type: application/json; charset=utf-8');
    http_response_code($code);
    echo json_encode(['error' => $code === 500 ? 'Internal server error' : $e->getMessage(), 'code' => $code], JSON_UNESCAPED_UNICODE);
    exit;
});

// ─── CORS ───────────────────────────────────────────────────────────
$origin = getenv('CORS_ORIGIN') ?: '*';
header("Access-Control-Allow-Origin: {$origin}");
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept, Authorization');
header('Access-Control-Max-Age: 86400');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ─── Helpers (inline for simplicity) ─────────────────────────────────

function req_method(): string
{
    return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
}

function req_body(): array
{
    static $parsed = null;
    if ($parsed === null) {
        $raw = file_get_contents('php://input');
        $parsed = $raw !== false && $raw !== '' ? (json_decode($raw, true) ?? []) : [];
    }
    return $parsed;
}

function req_query(string $key, $default = null)
{
    return $_GET[$key] ?? $default;
}

function res_json(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function res_error(string $message, int $status = 400): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message, 'code' => $status], JSON_UNESCAPED_UNICODE);
    exit;
}

function res_paginated(array $items, int $total, int $page, int $perPage): void
{
    $totalPages = $perPage > 0 ? (int) ceil($total / $perPage) : 0;
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'data' => $items,
        'meta' => ['total' => $total, 'page' => $page, 'per_page' => $perPage, 'total_pages' => $totalPages],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function normalize_domain(string $domain): string
{
    $domain = strtolower(trim($domain));
    $domain = (string) preg_replace('#^https?://#', '', $domain);
    $domain = explode('/', $domain)[0];
    if (strpos($domain, 'www.') === 0) {
        $domain = substr($domain, 4);
    }
    return $domain;
}

function pagination_params(int $defaultPerPage = 50, int $maxPerPage = 500): array
{
    $page = max(1, (int) req_query('page', '1'));
    $perPage = min($maxPerPage, max(1, (int) req_query('per_page', (string) $defaultPerPage)));
    return ['page' => $page, 'per_page' => $perPage, 'offset' => ($page - 1) * $perPage];
}
