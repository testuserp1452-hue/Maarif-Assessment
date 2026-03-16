/**
 * Legacy RIT Score Calculator
 * Implements the RIT formula per Advanced Growth Metric Report:
 * Standard mode: (AvgDifficultyOfCorrectQuestions × Accuracy) + (100 × (1 - Accuracy))
 * This keeps the displayed score aligned with item difficulties and accuracy.
 */

/**
 * Calculate legacy RIT score based on assessment mode
 * @param {Array} responses - Array of assessment responses with is_correct and question_difficulty
 * @param {string} assessmentMode - 'Standard' or 'Adaptive'
 * @returns {number} Legacy RIT score (100-350 range)
 */
function calculateLegacyRIT(responses, assessmentMode) {
  if (!responses || responses.length === 0) {
    return null;
  }

  const totalResponses = responses.length;
  const correctResponses = responses.filter(r => r.is_correct === 1 || r.is_correct === true);
  const correctAnswers = correctResponses.length;

  if (assessmentMode === 'Standard' && totalResponses > 0) {
    // Standard: RIT = (avg difficulty of correct items × accuracy) + (100 × (1 − accuracy))
    const accuracy = correctAnswers / totalResponses;
    
    // Calculate average difficulty of CORRECT questions only
    const correctDifficulties = correctResponses
      .map(r => r.question_difficulty || r.difficulty_level)
      .filter(d => d != null && !isNaN(d));
    
    const avgCorrectDifficulty = correctDifficulties.length > 0
      ? correctDifficulties.reduce((sum, d) => sum + d, 0) / correctDifficulties.length
      : 0;
    
    const ritScore = Math.round((avgCorrectDifficulty * accuracy) + (100 * (1 - accuracy)));
    return Math.max(100, Math.min(350, ritScore)); // Bound to 100-350 range
  } else {
    // Adaptive mode: Average difficulty of all attempted questions
    const allDifficulties = responses
      .map(r => r.question_difficulty || r.difficulty_level)
      .filter(d => d != null && !isNaN(d));
    
    if (allDifficulties.length === 0) {
      return null;
    }
    
    const avgDifficulty = allDifficulties.reduce((sum, d) => sum + d, 0) / allDifficulties.length;
    return Math.round(Math.max(100, Math.min(350, avgDifficulty)));
  }
}

export { calculateLegacyRIT };
