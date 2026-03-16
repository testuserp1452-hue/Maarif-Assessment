/**
 * Composite Growth Metric Calculator
 * Combines all scoring components into a final growth metric
 */

import {
  normalizeRaschTheta,
  normalizeDOKIndex,
  normalizeCompetencyIndex,
  normalizeLexileScore,
  getPerformanceBand
} from './scoreNormalization.js';

// Weight configuration for composite growth metric
const COMPOSITE_WEIGHTS = {
  // For English subjects (includes Lexile)
  ENGLISH: {
    rasch: 0.60,
    dok: 0.20,
    competency: 0.15,
    lexile: 0.05
  },
  // For non-English subjects (no Lexile)
  NON_ENGLISH: {
    rasch: 0.70,
    dok: 0.20,
    competency: 0.10,
    lexile: 0.00
  }
};

/**
 * Calculate composite growth metric
 * @param {Object} components - Scoring components
 * @param {number} components.raschScaledScore - Rasch scaled score (100-350)
 * @param {number} components.dokIndex - DOK index (0-100)
 * @param {number} components.competencyIndex - Competency index (0-100)
 * @param {number} components.lexileAlignmentScore - Lexile alignment score (0-100, null for non-English)
 * @param {boolean} isEnglish - Whether this is an English subject assessment
 * @returns {Object} {rawScore, scaledScore, band, breakdown}
 */
function calculateCompositeGrowthMetric(components, isEnglish = false) {
  const {
    raschScaledScore,
    dokIndex,
    competencyIndex,
    lexileAlignmentScore
  } = components;
  
  // Normalize all components to 0-100 scale
  // Rasch scaled score is already in 100-350, so normalize it
  const raschNormalized = raschScaledScore != null
    ? ((raschScaledScore - 100) / 250) * 100 // Map 100-350 to 0-100
    : 0;
  
  const dokNormalized = normalizeDOKIndex(dokIndex);
  const competencyNormalized = normalizeCompetencyIndex(competencyIndex);
  const lexileNormalized = lexileAlignmentScore != null
    ? normalizeLexileScore(lexileAlignmentScore)
    : 0;
  
  // Select weights based on subject
  const weights = isEnglish ? COMPOSITE_WEIGHTS.ENGLISH : COMPOSITE_WEIGHTS.NON_ENGLISH;
  
  // Calculate weighted composite
  let rawScore = 0;
  
  if (raschScaledScore != null) {
    rawScore += raschNormalized * weights.rasch;
  }
  
  if (dokIndex != null) {
    rawScore += dokNormalized * weights.dok;
  }
  
  if (competencyIndex != null) {
    rawScore += competencyNormalized * weights.competency;
  }
  
  if (isEnglish && lexileAlignmentScore != null) {
    rawScore += lexileNormalized * weights.lexile;
  }
  
  // rawScore is already on 0-100 scale (weighted sum of normalized components); do not multiply by 100 again
  const totalWeight = isEnglish
    ? (weights.rasch + weights.dok + weights.competency + weights.lexile)
    : (weights.rasch + weights.dok + weights.competency);
  
  const normalizedScore = totalWeight > 0
    ? Math.round((rawScore / totalWeight) * 100) / 100
    : 0;
  
  // Ensure normalized score is in valid range (0-100)
  const clampedNormalized = Math.max(0, Math.min(100, normalizedScore));
  
  // Convert to 100-350 scale for final growth metric
  const finalScaledScore = Math.round((clampedNormalized / 100) * 250 + 100);
  
  // Ensure final score is in valid range (100-350)
  const finalScore = Math.max(100, Math.min(350, finalScaledScore));
  
  // Get performance band (using 100-350 scale)
  const band = getPerformanceBand(finalScore);
  
  // Create breakdown for transparency
  const breakdown = {
    components: {
      rasch: {
        raw: raschScaledScore,
        normalized: raschNormalized,
        weight: weights.rasch,
        contribution: raschNormalized * weights.rasch
      },
      dok: {
        raw: dokIndex,
        normalized: dokNormalized,
        weight: weights.dok,
        contribution: dokNormalized * weights.dok
      },
      competency: {
        raw: competencyIndex,
        normalized: competencyNormalized,
        weight: weights.competency,
        contribution: competencyNormalized * weights.competency
      }
    },
    weights: weights,
    rawScore: rawScore,
    normalizedScore: clampedNormalized, // 0-100 scale for internal calculations
    scaledScore: finalScore, // 100-350 scale for final growth metric
    band: band
  };
  
  if (isEnglish && lexileAlignmentScore != null) {
    breakdown.components.lexile = {
      raw: lexileAlignmentScore,
      normalized: lexileNormalized,
      weight: weights.lexile,
      contribution: lexileNormalized * weights.lexile
    };
  }
  
  return {
    rawScore: Math.round(rawScore * 10000) / 10000, // Round to 4 decimal places
    normalizedScore: clampedNormalized, // 0-100 scale (internal)
    scaledScore: finalScore, // 100-350 scale (final growth metric)
    band,
    breakdown
  };
}

export {
  calculateCompositeGrowthMetric,
  COMPOSITE_WEIGHTS
};
