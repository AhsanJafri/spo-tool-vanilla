<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

/**
 * SSP Domain Alias Resolution & Walled Garden Classification
 *
 * AdTech SSPs frequently merge, rebrand, and acquire each other. When a publisher's
 * ads.txt lists "rubiconproject.com", that's actually Magnite (post-2020 rebrand).
 * We need to normalize these legacy domains to their canonical names so the coverage
 * matrix doesn't double-count SSPs that are really the same company.
 *
 * Walled garden classification matters for DSP buyers because not all SSPs are
 * accessible via standard RTB (Real-Time Bidding) integrations:
 * - "open" SSPs: Any DSP can connect and bid (e.g., Magnite, Index Exchange)
 * - "walled" SSPs: Require the platform's own buying tool (e.g., Google requires DV360)
 * - "semi-walled" SSPs: DSPs can participate but with restricted access (e.g., Amazon)
 *
 * The recommendation engine excludes walled/semi-walled SSPs because adding them
 * to a DSP's supply path doesn't actually help — the DSP can't bid through them
 * without separate platform access.
 */
class DomainAliases
{
    /**
     * Legacy SSP domain -> canonical (current) domain.
     *
     * These mappings reflect major AdTech mergers and rebrands:
     * - Rubicon Project rebranded to Magnite in 2020 after merging with Telaria
     * - AppNexus became Xandr after AT&T acquisition (2018)
     * - SpotX rebranded to SpotX.tv (now part of Magnite)
     * - ContextWeb became PulsePoint
     * - Lijit was acquired by Sovrn
     * - RhythmOne merged into Unruly (News Corp subsidiary)
     *
     * @var array<string, string>
     */
    private const ALIASES = [
        'rubiconproject.com' => 'magnite.com',
        'appnexus.com'       => 'xandr.com',
        'spotxchange.com'    => 'spotx.tv',
        'contextweb.com'     => 'pulsepoint.com',
        'lijit.com'          => 'sovrn.com',
        'rhythmone.com'      => 'unruly.co',
    ];

    /**
     * Walled garden SSPs — buying requires their own DSP or platform.
     *
     * DSPs cannot freely connect to these via standard RTB integrations:
     * - google.com / doubleclick.net: Must use DV360 or have authorized bidder status
     * - facebook.com: Meta Audience Network — buy only through Meta Ads Manager
     * - taboola.com / outbrain.com: Native content recommendation platforms with
     *   their own buying interfaces, not standard OpenRTB exchanges
     *
     * @var array<string, true>
     */
    private const WALLED_GARDENS = [
        'google.com'      => true,
        'doubleclick.net'  => true,
        'facebook.com'     => true,
        'taboola.com'      => true,
        'outbrain.com'     => true,
    ];

    /**
     * Semi-walled SSPs — DSPs can participate but access is restricted.
     *
     * Amazon's TAM (Transparent Ad Marketplace) and UAM (Unified Ad Marketplace)
     * are server-side-only integrations where Amazon DSP gets preferential
     * treatment (first-look, lower fees). External DSPs can bid but at a
     * structural disadvantage.
     *
     * @var array<string, true>
     */
    private const SEMI_WALLED = [
        'aps.amazon.com'       => true,
        'amazon-adsystem.com'  => true,
    ];

    /**
     * Resolve an SSP domain to its canonical name.
     *
     * If the domain has a known alias (legacy/acquired name), returns the
     * canonical (current) domain. Otherwise returns the input unchanged.
     *
     * @param string $domain SSP domain from ads.txt (e.g., "rubiconproject.com")
     * @return string Canonical domain (e.g., "magnite.com")
     */
    public static function resolve(string $domain): string
    {
        $domain = strtolower(trim($domain));
        return self::ALIASES[$domain] ?? $domain;
    }

    /**
     * Classify an SSP's access type for DSP buyers.
     *
     * This classification determines whether the SSP is included in the
     * greedy recommendation algorithm. Only "open" SSPs are recommended
     * because walled/semi-walled SSPs require separate platform access
     * that a DSP buyer can't simply "add" to their supply path.
     *
     * @param string $domain Canonical SSP domain
     * @return string One of: 'open', 'walled', 'semi-walled'
     */
    public static function getAccessType(string $domain): string
    {
        $domain = strtolower(trim($domain));

        if (isset(self::WALLED_GARDENS[$domain])) {
            return 'walled';
        }

        if (isset(self::SEMI_WALLED[$domain])) {
            return 'semi-walled';
        }

        return 'open';
    }

    /**
     * Check if an SSP is a walled garden (DSPs cannot freely connect).
     *
     * @param string $domain Canonical SSP domain
     * @return bool True if walled garden
     */
    public static function isWalledGarden(string $domain): bool
    {
        return isset(self::WALLED_GARDENS[strtolower(trim($domain))]);
    }

    /**
     * Check if an SSP is semi-walled (restricted DSP access).
     *
     * @param string $domain Canonical SSP domain
     * @return bool True if semi-walled
     */
    public static function isSemiWalled(string $domain): bool
    {
        return isset(self::SEMI_WALLED[strtolower(trim($domain))]);
    }

    /**
     * Get all known alias mappings (for debugging/display).
     *
     * @return array<string, string> Legacy domain => canonical domain
     */
    public static function getAllAliases(): array
    {
        return self::ALIASES;
    }
}
