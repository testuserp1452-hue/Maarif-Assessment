/**
 * Competency Mastery Calculator
 * Calculates mastery for each competency/standard and creates an aggregate competency index
 */

/**
 * Calculate competency-level mastery from assessment responses
 * @param {Array} responses - Array of {is_correct, competency_id, competency_code}
 * @returns {Object} {competencyBreakdown, averageCompetencyScore, weightedCompetencyScore}
 */
function calculateCompetencyMastery(responses) {
  if (!responses || responses.length === 0) {
    return {
      competencyBreakdown: {},
      averageCompetencyScore: null,
      weightedCompetencyScore: null,
      competencyIndex: null
    };
  }
  
  // Group responses by competency
  const competencyGroups = {};
  
  for (const response of responses) {
    // Support multiple ways competency might be identified
    const competencyId = response.competency_id || response.competencyId;
    const competencyCode = response.competency_code || response.competencyCode || response.standard;
    
    // Use competency_id as primary key, fallback to code
    const key = competencyId || competencyCode;
    
    if (!key) {
      continue; // Skip if no competency identifier
    }
    
    if (!competencyGroups[key]) {
      competencyGroups[key] = {
        competencyId: competencyId,
        competencyCode: competencyCode,
        competencyName: response.competency_name || response.competencyName || null,
        attempted: 0,
        correct: 0
      };
    }
    
    const isCorrect = response.is_correct === 1 || response.is_correct === true;
    competencyGroups[key].attempted++;
    if (isCorrect) {
      competencyGroups[key].correct++;
    }
  }
  
  // Calculate mastery for each competency
  const competencyBreakdown = {};
  let totalMastery = 0;
  let competencyCount = 0;
  
  for (const key in competencyGroups) {
    const group = competencyGroups[key];
    const mastery = group.attempted > 0
      ? Math.round((group.correct / group.attempted) * 100 * 100) / 100
      : 0;
    
    competencyBreakdown[key] = {
      competencyId: group.competencyId,
      competencyCode: group.competencyCode,
      competencyName: group.competencyName,
      attempted: group.attempted,
      correct: group.correct,
      mastery: mastery
    };
    
    totalMastery += mastery;
    competencyCount++;
  }
  
  // Calculate average competency score
  const averageCompetencyScore = competencyCount > 0
    ? Math.round((totalMastery / competencyCount) * 100) / 100
    : null;
  
  // For now, weighted score equals average (can be enhanced with competency weights later)
  const weightedCompetencyScore = averageCompetencyScore;
  
  // Competency index is the average score
  const competencyIndex = averageCompetencyScore;
  
  return {
    competencyBreakdown,
    averageCompetencyScore,
    weightedCompetencyScore,
    competencyIndex
  };
}

/**
 * Calculate competency mastery with optional weights
 * @param {Array} responses - Array of assessment responses
 * @param {Object} competencyWeights - Optional weights per competency (future enhancement)
 * @returns {Object} Complete competency metrics
 */
function calculateCompetencyMetrics(responses, competencyWeights = null) {
  const result = calculateCompetencyMastery(responses);
  
  // If weights are provided, calculate weighted average
  if (competencyWeights && Object.keys(competencyWeights).length > 0) {
    let weightedSum = 0;
    let totalWeight = 0;
    
    for (const key in result.competencyBreakdown) {
      const competency = result.competencyBreakdown[key];
      const weight = competencyWeights[competency.competencyId] || 
                     competencyWeights[competency.competencyCode] || 
                     1.0;
      
      weightedSum += competency.mastery * weight;
      totalWeight += weight;
    }
    
    if (totalWeight > 0) {
      result.weightedCompetencyScore = Math.round((weightedSum / totalWeight) * 100) / 100;
      result.competencyIndex = result.weightedCompetencyScore;
    }
  }
  
  return result;
}

export {
  calculateCompetencyMastery,
  calculateCompetencyMetrics
};
