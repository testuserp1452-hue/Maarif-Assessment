/**
 * Growth History Calculator
 * Calculates growth over time by comparing current assessment with previous assessments
 */

/**
 * Calculate growth metrics by comparing current assessment with previous assessment
 * @param {number} currentGrowthMetric - Current assessment growth metric (scaled 100-350)
 * @param {number} previousGrowthMetric - Previous assessment growth metric (scaled 100-350)
 * @returns {Object} {growthChange, growthPercent, growthTrend}
 */
function calculateGrowthMetrics(currentGrowthMetric, previousGrowthMetric) {
  if (currentGrowthMetric == null || isNaN(currentGrowthMetric)) {
    return {
      growthChange: null,
      growthPercent: null,
      growthTrend: null
    };
  }
  
  // If no previous assessment, this is the first attempt
  if (previousGrowthMetric == null || isNaN(previousGrowthMetric)) {
    return {
      growthChange: null,
      growthPercent: null,
      growthTrend: 'First Assessment'
    };
  }
  
  // Calculate absolute change
  const growthChange = Math.round((currentGrowthMetric - previousGrowthMetric) * 100) / 100;
  
  // Calculate percentage change
  const growthPercent = previousGrowthMetric > 0
    ? Math.round(((currentGrowthMetric - previousGrowthMetric) / previousGrowthMetric) * 100 * 100) / 100
    : (currentGrowthMetric > 0 ? 100 : 0);
  
  // Determine trend (using ±10 point threshold for 100-350 scale, proportional to ±2 on 0-100 scale)
  let growthTrend;
  if (growthChange > 10) {
    // Significant improvement (more than 10 points on 100-350 scale)
    growthTrend = 'Improved';
  } else if (growthChange < -10) {
    // Significant decline (more than 10 points decrease)
    growthTrend = 'Declined';
  } else {
    // Stable (within ±10 points)
    growthTrend = 'Stable';
  }
  
  return {
    growthChange,
    growthPercent,
    growthTrend
  };
}

/**
 * Get previous assessment growth metric for a student and subject
 * @param {Function} executeQuery - Database query function
 * @param {number} studentId - Student ID
 * @param {number} subjectId - Subject ID
 * @param {number} currentAssessmentId - Current assessment ID (to exclude)
 * @param {Date} currentDateTaken - Current assessment date (to find previous)
 * @returns {Promise<number|null>} Previous growth metric or null
 */
async function getPreviousGrowthMetric(executeQuery, studentId, subjectId, currentAssessmentId, currentDateTaken) {
  try {
    const query = `
      SELECT growth_metric_scaled, date_taken
      FROM assessments
      WHERE student_id = ?
        AND subject_id = ?
        AND id != ?
        AND growth_metric_scaled IS NOT NULL
        AND date_taken < ?
      ORDER BY date_taken DESC
      LIMIT 1
    `;
    
    const results = await executeQuery(query, [
      studentId,
      subjectId,
      currentAssessmentId,
      currentDateTaken
    ]);
    
    if (results.length > 0 && results[0].growth_metric_scaled != null) {
      return results[0].growth_metric_scaled;
    }
    
    return null;
  } catch (error) {
    console.error('Error fetching previous growth metric:', error);
    return null;
  }
}

/**
 * Calculate complete growth history metrics
 * @param {Function} executeQuery - Database query function
 * @param {number} studentId - Student ID
 * @param {number} subjectId - Subject ID
 * @param {number} currentAssessmentId - Current assessment ID
 * @param {number} currentGrowthMetric - Current growth metric
 * @param {Date} currentDateTaken - Current assessment date
 * @returns {Promise<Object>} Complete growth metrics including previous comparison
 */
async function calculateGrowthHistory(executeQuery, studentId, subjectId, currentAssessmentId, currentGrowthMetric, currentDateTaken) {
  // Get previous growth metric
  const previousGrowthMetric = await getPreviousGrowthMetric(
    executeQuery,
    studentId,
    subjectId,
    currentAssessmentId,
    currentDateTaken
  );
  
  // Calculate growth metrics
  const growthMetrics = calculateGrowthMetrics(currentGrowthMetric, previousGrowthMetric);
  
  return {
    previousGrowthMetric,
    ...growthMetrics
  };
}

export {
  calculateGrowthMetrics,
  getPreviousGrowthMetric,
  calculateGrowthHistory
};
