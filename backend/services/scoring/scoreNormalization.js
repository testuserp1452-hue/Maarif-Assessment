/**
 * Score Normalization Utilities
 * Provides functions to normalize scores across different scales for composite calculation
 */

// Score band definitions for growth metric (100-350 scale)
const GROWTH_METRIC_BANDS = {
  BELOW_BASIC: { min: 100, max: 199, label: 'Below Basic' },
  BASIC: { min: 200, max: 249, label: 'Basic' },
  PROFICIENT: { min: 250, max: 299, label: 'Proficient' },
  ADVANCED: { min: 300, max: 350, label: 'Advanced' }
};

/**
 * Normalize a score from source range to target range (0-100)
 * @param {number} score - Original score
 * @param {number} sourceMin - Minimum value of source range
 * @param {number} sourceMax - Maximum value of source range
 * @param {number} targetMin - Minimum value of target range (default: 0)
 * @param {number} targetMax - Maximum value of target range (default: 100)
 * @returns {number} Normalized score
 */
function normalizeScore(score, sourceMin, sourceMax, targetMin = 0, targetMax = 100) {
  if (score == null || isNaN(score)) {
    return 0;
  }
  
  // Handle edge case where source range is zero
  if (sourceMax === sourceMin) {
    return targetMin;
  }
  
  // Clamp score to source range
  const clampedScore = Math.max(sourceMin, Math.min(sourceMax, score));
  
  // Normalize: (score - sourceMin) / (sourceMax - sourceMin) * (targetMax - targetMin) + targetMin
  const normalized = ((clampedScore - sourceMin) / (sourceMax - sourceMin)) * (targetMax - targetMin) + targetMin;
  
  return Math.round(normalized * 100) / 100; // Round to 2 decimal places
}

/**
 * Convert normalized score (0-100) to display scale (100-350)
 * This maps the normalized score to the RIT-like display range
 * @param {number} normalizedScore - Score in 0-100 range
 * @returns {number} Score in 100-350 range
 */
function toDisplayScale(normalizedScore) {
  if (normalizedScore == null || isNaN(normalizedScore)) {
    return null;
  }
  
  // Map 0-100 to 100-350
  return Math.round(normalizeScore(normalizedScore, 0, 100, 100, 350));
}

/**
 * Get performance band for a growth metric score (100-350 scale)
 * @param {number} growthMetricScore - Score in 100-350 range
 * @returns {string} Band label: 'Below Basic', 'Basic', 'Proficient', or 'Advanced'
 */
function getPerformanceBand(growthMetricScore) {
  if (growthMetricScore == null || isNaN(growthMetricScore)) {
    return 'Below Basic';
  }
  
  // Clamp to valid range
  const score = Math.max(100, Math.min(350, growthMetricScore));
  
  if (score >= GROWTH_METRIC_BANDS.ADVANCED.min) {
    return GROWTH_METRIC_BANDS.ADVANCED.label;
  } else if (score >= GROWTH_METRIC_BANDS.PROFICIENT.min) {
    return GROWTH_METRIC_BANDS.PROFICIENT.label;
  } else if (score >= GROWTH_METRIC_BANDS.BASIC.min) {
    return GROWTH_METRIC_BANDS.BASIC.label;
  } else {
    return GROWTH_METRIC_BANDS.BELOW_BASIC.label;
  }
}

/**
 * Normalize Rasch theta to 0-100 scale
 * Typical theta range is approximately -4 to +4 in logit scale
 * @param {number} theta - Rasch ability estimate
 * @returns {number} Normalized score (0-100)
 */
function normalizeRaschTheta(theta) {
  if (theta == null || isNaN(theta)) {
    return 0;
  }
  
  // Assume theta range of -4 to +4 (can be adjusted based on actual data)
  const THETA_MIN = -4;
  const THETA_MAX = 4;
  
  return normalizeScore(theta, THETA_MIN, THETA_MAX, 0, 100);
}

/**
 * Normalize DOK index (already 0-100) - just ensures it's in range
 * @param {number} dokIndex - DOK index (0-100)
 * @returns {number} Normalized DOK index (0-100)
 */
function normalizeDOKIndex(dokIndex) {
  if (dokIndex == null || isNaN(dokIndex)) {
    return 0;
  }
  
  return Math.max(0, Math.min(100, dokIndex));
}

/**
 * Normalize competency index (already 0-100) - just ensures it's in range
 * @param {number} competencyIndex - Competency index (0-100)
 * @returns {number} Normalized competency index (0-100)
 */
function normalizeCompetencyIndex(competencyIndex) {
  if (competencyIndex == null || isNaN(competencyIndex)) {
    return 0;
  }
  
  return Math.max(0, Math.min(100, competencyIndex));
}

/**
 * Normalize Lexile alignment score (already 0-100) - just ensures it's in range
 * @param {number} lexileScore - Lexile alignment score (0-100)
 * @returns {number} Normalized Lexile score (0-100)
 */
function normalizeLexileScore(lexileScore) {
  if (lexileScore == null || isNaN(lexileScore)) {
    return 0;
  }
  
  return Math.max(0, Math.min(100, lexileScore));
}

export {
  normalizeScore,
  toDisplayScale,
  getPerformanceBand,
  normalizeRaschTheta,
  normalizeDOKIndex,
  normalizeCompetencyIndex,
  normalizeLexileScore,
  GROWTH_METRIC_BANDS
};
