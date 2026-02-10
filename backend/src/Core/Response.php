<?php

declare(strict_types=1);

namespace SPO\Core;

/**
 * HTTP Response Helper
 *
 * Static utility for sending JSON and CSV responses. All API endpoints
 * use these methods to ensure consistent response format across the
 * entire SPO backend.
 *
 * Response format conventions (from AGENT_CONTEXT.md):
 * - Success: {"data": {...}, "meta": {...}}
 * - Error:   {"error": "message", "code": 400}
 * - Paginated: {"data": [...], "meta": {"total": N, "page": N, "per_page": N, "total_pages": N}}
 *
 * Design decisions:
 * - Static methods: Matches the static Request class pattern. No state needed.
 * - json() wraps data in {"data": ...}: Consistent envelope for the React frontend.
 * - exit after output: Prevents accidental double-output from controllers.
 */
class Response
{
    /**
     * Send a JSON success response.
     *
     * Wraps the provided data in the standard envelope: {"data": ...}
     * Optionally includes a "meta" key for additional context.
     *
     * @param array<string, mixed> $data Response payload
     * @param int $status HTTP status code (default 200)
     * @param array<string, mixed> $meta Optional metadata (timing, counts, etc.)
     */
    public static function json(array $data, int $status = 200, array $meta = []): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');

        $response = ['data' => $data];

        if (!empty($meta)) {
            $response['meta'] = $meta;
        }

        echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /**
     * Send a JSON error response.
     *
     * Format: {"error": "Human-readable message", "code": 400}
     *
     * @param string $message Error description
     * @param int $status HTTP status code (default 400)
     * @param array<string, mixed> $details Optional extra error context
     */
    public static function error(string $message, int $status = 400, array $details = []): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');

        $response = [
            'error' => $message,
            'code'  => $status,
        ];

        if (!empty($details)) {
            $response['details'] = $details;
        }

        echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /**
     * Send a paginated JSON response.
     *
     * Standard pagination envelope for list endpoints. The React frontend
     * expects this format for table components with server-side pagination.
     *
     * @param array<int, mixed> $data Array of items for the current page
     * @param int $total Total matching items across all pages
     * @param int $page Current page number (1-based)
     * @param int $perPage Items per page
     */
    public static function paginated(array $data, int $total, int $page, int $perPage): void
    {
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');

        $totalPages = $perPage > 0 ? (int) ceil($total / $perPage) : 0;

        $response = [
            'data' => $data,
            'meta' => [
                'total'       => $total,
                'page'        => $page,
                'per_page'    => $perPage,
                'total_pages' => $totalPages,
            ],
        ];

        echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /**
     * Send a CSV download response.
     *
     * Used for exporting ads.txt analysis, density reports, etc.
     * Streams rows directly to output to handle large exports
     * without memory issues.
     *
     * @param string $filename Download filename (e.g., 'density-report.csv')
     * @param array<string> $headers Column headers
     * @param array<int, array<int, string|int|float|null>> $rows Data rows
     */
    public static function csv(string $filename, array $headers, array $rows): void
    {
        http_response_code(200);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');

        // Open output stream for direct writing (no buffering)
        $output = fopen('php://output', 'w');

        if ($output === false) {
            self::error('Failed to open output stream', 500);
            return; // Unreachable due to exit in error(), but satisfies static analysis
        }

        // BOM for Excel UTF-8 compatibility
        fwrite($output, "\xEF\xBB\xBF");

        // Write header row
        fputcsv($output, $headers);

        // Write data rows
        foreach ($rows as $row) {
            fputcsv($output, $row);
        }

        fclose($output);
        exit;
    }

    /**
     * Send an empty success response (204 No Content).
     *
     * Used for DELETE operations or actions with no meaningful return value.
     */
    public static function noContent(): void
    {
        http_response_code(204);
        exit;
    }
}
