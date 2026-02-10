/**
 * Density Progress Bar Component
 * Renders a color-coded progress bar for publisher density scores.
 *
 * @module components/densityProgressBar
 */

import { DENSITY_TIER_CONFIG, getDensityTier } from '../types/constants.js';

/**
 * Tier-to-CSS-modifier mapping.
 * @type {Object.<string, string>}
 */
const TIER_MODIFIERS = {
  lean: 'lean',
  moderate: 'moderate',
  dense: 'dense',
  heavy: 'heavy',
  extreme: 'extreme',
};

/**
 * Create a density progress bar element.
 *
 * @param {number} score - The density score (0-100).
 * @param {Object} [options]
 * @param {string} [options.tier] - Override tier (auto-detected from score if omitted).
 * @param {boolean} [options.showBadge=true] - Whether to show the tier badge.
 * @param {'sm'|'md'|'lg'} [options.size='md'] - Bar size variant.
 * @returns {HTMLElement} The progress bar element.
 */
export function createDensityProgressBar(score, options = {}) {
  const {
    tier = getDensityTier(score),
    showBadge = true,
    size = 'md',
  } = options;

  const config = DENSITY_TIER_CONFIG[tier];
  const mod = TIER_MODIFIERS[tier] || 'lean';
  const clamped = Math.min(100, Math.max(0, score));

  const wrap = document.createElement('div');
  wrap.className = `density-bar density-bar--${size}`;

  const track = document.createElement('div');
  track.className = 'density-bar__track';

  const fill = document.createElement('div');
  fill.className = `density-bar__fill density-bar__fill--${mod}`;
  // Use requestAnimationFrame so the CSS transition animates from 0
  fill.style.width = '0%';
  requestAnimationFrame(() => {
    fill.style.width = `${clamped}%`;
  });

  track.appendChild(fill);

  const label = document.createElement('span');
  label.className = 'density-bar__score';
  label.textContent = String(score);

  wrap.appendChild(track);
  wrap.appendChild(label);

  if (showBadge) {
    const badge = document.createElement('span');
    badge.className = `density-bar__badge density-bar__badge--${mod}`;
    badge.textContent = config.label;
    wrap.appendChild(badge);
  }

  return wrap;
}
