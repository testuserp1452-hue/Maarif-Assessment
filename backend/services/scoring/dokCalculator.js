/**
 * DOK (Depth of Knowledge) Mastery Calculator
 * Calculates performance by DOK level and creates a weighted DOK index
 */

// Default weights for DOK levels (higher DOK = higher weight)
const DEFAULT_DOK_WEIGHTS = {
  1: 0.10, // DOK 1: Recall and Reproduction
  2: 0.20, // DOK 2: Skills and Concepts
  3: 0.30, // DOK 3: Strategic Thinking
  4: 0.40  // DOK 4: Extended Thinking
};

/**
 * Calculate DOK-level accuracies from assessment responses
 * @param {Array} responses - Array of {is_correct, dok_level}
 * @returns {Object} {dok1_accuracy, dok2_accuracy, dok3_accuracy, dok4_accuracy, dokBreakdown}
 */
function calculateDOKAccuracies(responses) {
  if (!responses || responses.length === 0) {
    return {
      dok1_accuracy: null,
      dok2_accuracy: null,
      dok3_accuracy: null,
      dok4_accuracy: null,
      dokBreakdown: {}
    };
  }
  
  // Group responses by DOK level
  const dokGroups = {
    1: { attempted: 0, correct: 0 },
    2: { attempted: 0, correct: 0 },
    3: { attempted: 0, correct: 0 },
    4: { attempted: 0, correct: 0 }
  };
  
  for (const response of responses) {
    const dokLevel = response.dok_level || response.dokLevel;
    
    // Skip if DOK level is invalid or missing
    if (!dokLevel || dokLevel < 1 || dokLevel > 4) {
      continue;
    }
    
    const isCorrect = response.is_correct === 1 || response.is_correct === true;
    
    if (dokGroups[dokLevel]) {
      dokGroups[dokLevel].attempted++;
      if (isCorrect) {
        dokGroups[dokLevel].correct++;
      }
    }
  }
  
  // Calculate accuracies
  const dok1_accuracy = dokGroups[1].attempted > 0
    ? Math.round((dokGroups[1].correct / dokGroups[1].attempted) * 100 * 100) / 100
    : null;
  
  const dok2_accuracy = dokGroups[2].attempted > 0
    ? Math.round((dokGroups[2].correct / dokGroups[2].attempted) * 100 * 100) / 100
    : null;
  
  const dok3_accuracy = dokGroups[3].attempted > 0
    ? Math.round((dokGroups[3].correct / dokGroups[3].attempted) * 100 * 100) / 100
    : null;
  
  const dok4_accuracy = dokGroups[4].attempted > 0
    ? Math.round((dokGroups[4].correct / dokGroups[4].attempted) * 100 * 100) / 100
    : null;
  
  // Create breakdown object
  const dokBreakdown = {
    1: {
      attempted: dokGroups[1].attempted,
      correct: dokGroups[1].correct,
      accuracy: dok1_accuracy
    },
    2: {
      attempted: dokGroups[2].attempted,
      correct: dokGroups[2].correct,
      accuracy: dok2_accuracy
    },
    3: {
      attempted: dokGroups[3].attempted,
      correct: dokGroups[3].correct,
      accuracy: dok3_accuracy
    },
    4: {
      attempted: dokGroups[4].attempted,
      correct: dokGroups[4].correct,
      accuracy: dok4_accuracy
    }
  };
  
  return {
    dok1_accuracy,
    dok2_accuracy,
    dok3_accuracy,
    dok4_accuracy,
    dokBreakdown
  };
}

/**
 * Calculate weighted DOK index
 * Formula: (DOK1 × weight1) + (DOK2 × weight2) + (DOK3 × weight3) + (DOK4 × weight4)
 * Only includes DOK levels that were attempted
 * @param {Object} dokAccuracies - Object with dok1_accuracy, dok2_accuracy, etc.
 * @param {Object} weights - Optional custom weights (defaults to DEFAULT_DOK_WEIGHTS)
 * @returns {Object} {dokIndex, attemptedLevels, totalWeight}
 */
function calculateDOKIndex(dokAccuracies, weights = DEFAULT_DOK_WEIGHTS) {
  const { dok1_accuracy, dok2_accuracy, dok3_accuracy, dok4_accuracy } = dokAccuracies;
  
  let weightedSum = 0;
  let totalWeight = 0;
  const attemptedLevels = [];
  
  // Calculate weighted sum only for attempted DOK levels
  if (dok1_accuracy != null) {
    weightedSum += dok1_accuracy * weights[1];
    totalWeight += weights[1];
    attemptedLevels.push(1);
  }
  
  if (dok2_accuracy != null) {
    weightedSum += dok2_accuracy * weights[2];
    totalWeight += weights[2];
    attemptedLevels.push(2);
  }
  
  if (dok3_accuracy != null) {
    weightedSum += dok3_accuracy * weights[3];
    totalWeight += weights[3];
    attemptedLevels.push(3);
  }
  
  if (dok4_accuracy != null) {
    weightedSum += dok4_accuracy * weights[4];
    totalWeight += weights[4];
    attemptedLevels.push(4);
  }
  
  // If no DOK levels were attempted, return null
  if (totalWeight === 0) {
    return {
      dokIndex: null,
      attemptedLevels: [],
      totalWeight: 0
    };
  }
  
  // Normalize by total weight (in case not all levels were attempted)
  // This ensures the index is still on a 0-100 scale
  const dokIndex = totalWeight > 0 ? (weightedSum / totalWeight) : 0;
  
  return {
    dokIndex: Math.round(dokIndex * 100) / 100, // Round to 2 decimal places
    attemptedLevels,
    totalWeight
  };
}

/**
 * Calculate complete DOK mastery metrics
 * @param {Array} responses - Array of assessment responses
 * @param {Object} weights - Optional custom DOK weights
 * @returns {Object} Complete DOK metrics including accuracies and index
 */
function calculateDOKMastery(responses, weights = DEFAULT_DOK_WEIGHTS) {
  const accuracies = calculateDOKAccuracies(responses);
  const indexResult = calculateDOKIndex(accuracies, weights);
  
  return {
    ...accuracies,
    dokIndex: indexResult.dokIndex,
    attemptedLevels: indexResult.attemptedLevels,
    totalWeight: indexResult.totalWeight
  };
}

export {
  calculateDOKAccuracies,
  calculateDOKIndex,
  calculateDOKMastery,
  DEFAULT_DOK_WEIGHTS
};
