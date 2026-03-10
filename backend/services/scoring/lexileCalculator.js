/**
 * Lexile Alignment Calculator
 * Calculates Lexile alignment score for English assessments only
 * Uses question Lexile levels and student performance to determine alignment
 */

/**
 * Calculate Lexile alignment score
 * Compares student's working Lexile (from correctly answered questions) with question Lexile levels
 * @param {Array} responses - Array of {is_correct, lexile_level}
 * @param {number} studentBaselineLexile - Optional baseline Lexile for the student
 * @returns {Object} {lexileEstimate, lexileAlignmentScore, alignmentDetails}
 */
function calculateLexileAlignment(responses, studentBaselineLexile = null) {
  if (!responses || responses.length === 0) {
    return {
      lexileEstimate: null,
      lexileAlignmentScore: null,
      alignmentDetails: null
    };
  }
  
  // Filter responses with valid Lexile levels
  const responsesWithLexile = responses.filter(r => 
    r.lexile_level != null && 
    r.lexile_level !== undefined && 
    !isNaN(r.lexile_level) &&
    r.lexile_level > 0
  );
  
  if (responsesWithLexile.length === 0) {
    return {
      lexileEstimate: null,
      lexileAlignmentScore: null,
      alignmentDetails: null
    };
  }
  
  // Calculate working Lexile from correctly answered questions
  const correctResponses = responsesWithLexile.filter(r => 
    r.is_correct === 1 || r.is_correct === true
  );
  
  let lexileEstimate = null;
  
  if (correctResponses.length > 0) {
    // Use average Lexile of correctly answered questions as working Lexile
    const lexiles = correctResponses.map(r => r.lexile_level);
    lexileEstimate = Math.round(
      lexiles.reduce((sum, l) => sum + l, 0) / lexiles.length
    );
  } else if (studentBaselineLexile != null) {
    // If no correct answers, use baseline if available
    lexileEstimate = studentBaselineLexile;
  } else {
    // If no baseline and no correct answers, use average of all attempted
    const allLexiles = responsesWithLexile.map(r => r.lexile_level);
    lexileEstimate = Math.round(
      allLexiles.reduce((sum, l) => sum + l, 0) / allLexiles.length
    );
  }
  
  // Calculate alignment score based on how well student performed relative to question Lexile levels
  let alignmentScore = 0;
  let totalWeight = 0;
  const alignmentDetails = [];
  
  for (const response of responsesWithLexile) {
    const questionLexile = response.lexile_level;
    const isCorrect = response.is_correct === 1 || response.is_correct === true;
    const diff = Math.abs(lexileEstimate - questionLexile);
    
    // Calculate alignment for this question
    // Close match (±50L) = high score, ±100L = medium, ±200L = low, beyond = very low
    let questionAlignment = 0;
    
    if (diff <= 50) {
      questionAlignment = isCorrect ? 100 : 80; // High alignment
    } else if (diff <= 100) {
      questionAlignment = isCorrect ? 80 : 60; // Good alignment
    } else if (diff <= 200) {
      questionAlignment = isCorrect ? 60 : 40; // Moderate alignment
    } else {
      questionAlignment = isCorrect ? 40 : 20; // Low alignment
    }
    
    // Weight by question difficulty or equal weight
    const weight = 1.0; // Can be adjusted based on question importance
    alignmentScore += questionAlignment * weight;
    totalWeight += weight;
    
    alignmentDetails.push({
      questionLexile,
      isCorrect,
      diff,
      alignment: questionAlignment
    });
  }
  
  // Calculate final alignment score
  const lexileAlignmentScore = totalWeight > 0
    ? Math.round((alignmentScore / totalWeight) * 100) / 100
    : 0;
  
  return {
    lexileEstimate,
    lexileAlignmentScore: Math.max(0, Math.min(100, lexileAlignmentScore)),
    alignmentDetails
  };
}

/**
 * Calculate Lexile metrics for an assessment
 * @param {Array} responses - Array of assessment responses
 * @param {number} studentBaselineLexile - Optional baseline Lexile
 * @returns {Object} Complete Lexile metrics
 */
function calculateLexileMetrics(responses, studentBaselineLexile = null) {
  return calculateLexileAlignment(responses, studentBaselineLexile);
}

export {
  calculateLexileAlignment,
  calculateLexileMetrics
};
