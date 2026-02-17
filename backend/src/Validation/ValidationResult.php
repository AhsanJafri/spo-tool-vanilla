<?php

declare(strict_types=1);

namespace SPO\Validation;

/**
 * Structured DTO for validation results.
 *
 * Every validation method across the Validation module returns an instance
 * of this class. It provides a consistent shape for the API responses.
 *
 * Errors   = spec violations that make the entry non-compliant
 * Warnings = issues that don't violate the spec but indicate quality problems
 * Info     = informational observations (e.g., confidential sellers)
 */
class ValidationResult
{
    /** @var string Domain or identifier being validated */
    public $domain;

    /** @var bool Whether the validated data is fully compliant (no errors) */
    public $valid;

    /**
     * Specification violations.
     * Each item: ['field' => string, 'message' => string, 'severity' => string, 'specRef' => string]
     * @var array<int, array{field: string, message: string, severity: string, specRef: string}>
     */
    public $errors = [];

    /**
     * Non-blocking quality issues.
     * Each item: ['field' => string, 'message' => string, 'severity' => string, 'specRef' => string]
     * @var array<int, array{field: string, message: string, severity: string, specRef: string}>
     */
    public $warnings = [];

    /**
     * Informational observations.
     * Each item: ['field' => string, 'message' => string]
     * @var array<int, array{field: string, message: string}>
     */
    public $info = [];

    /** @var int Number of entries validated */
    public $entryCount = 0;

    /** @var string IAB specification version used for validation */
    public $specVersion;

    /** @var string ISO 8601 timestamp of when validation was performed */
    public $validatedAt;

    public function __construct(string $domain, string $specVersion)
    {
        $this->domain = $domain;
        $this->valid = true;
        $this->specVersion = $specVersion;
        $this->validatedAt = gmdate('Y-m-d\TH:i:s\Z');
    }

    /**
     * Add an error (spec violation). Automatically sets valid = false.
     */
    public function addError(string $field, string $message, string $specRef): void
    {
        $this->errors[] = [
            'field'    => $field,
            'message'  => $message,
            'severity' => 'Error',
            'specRef'  => $specRef,
        ];
        $this->valid = false;
    }

    /**
     * Add a warning (quality concern, not a spec violation).
     */
    public function addWarning(string $field, string $message, string $specRef): void
    {
        $this->warnings[] = [
            'field'    => $field,
            'message'  => $message,
            'severity' => 'Warning',
            'specRef'  => $specRef,
        ];
    }

    /**
     * Add informational observation.
     */
    public function addInfo(string $field, string $message): void
    {
        $this->info[] = [
            'field'   => $field,
            'message' => $message,
        ];
    }

    /**
     * Serialize to array for JSON API response.
     *
     * @return array<string, mixed>
     */
    public function toArray(): array
    {
        return [
            'domain'      => $this->domain,
            'valid'       => $this->valid,
            'errors'      => $this->errors,
            'warnings'    => $this->warnings,
            'info'        => $this->info,
            'entryCount'  => $this->entryCount,
            'specVersion' => $this->specVersion,
            'validatedAt' => $this->validatedAt,
        ];
    }
}
