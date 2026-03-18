/**
 * Master Orchestration Function for Advanced Growth Metric Calculation
 * 
 * This is the main entry point that:
 * 1. Fetches assessment data and responses
 * 2. Calculates all scoring components
 * 3. Combines into final growth metric
 * 4. Compares with previous assessment
 * 5. Saves all values to database
 * 6. Returns complete scoring breakdown
 * 
 * @param {Function} executeQuery - Database query function
 * @param {number} assessmentId - Assessment ID
 * @returns {Promise<Object>} Complete scoring breakdown
 */

import { calculateLegacyRIT } from './legacyRitCalculator.js';
import { calculateRaschAbility } from './raschCalculator.js';
import { calculateDOKMastery } from './dokCalculator.js';
import { calculateCompetencyMetrics } from './competencyCalculator.js';
import { calculateLexileMetrics } from './lexileCalculator.js';
import { calculateCompositeGrowthMetric } from './compositeGrowthCalculator.js';
import { calculateGrowthHistory } from './growthHistoryCalculator.js';
import { toDisplayScale } from './scoreNormalization.js';

/**
 * Main function to calculate complete growth metric for an assessment
 * @param {Function} executeQuery - Database query function
 * @param {number} assessmentId - Assessment ID
 * @returns {Promise<Object>} Complete scoring results
 */
async function calculateAssessmentGrowthMetric(executeQuery, assessmentId) {
  try {
    // Step 1: Fetch assessment data
    const assessmentQuery = `
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.purpose,
        a.assessment_mode,
        a.rit_score,
        a.date_taken,
        s.name as subject_name,
        u.grade_id
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ?
    `;
    
    const assessments = await executeQuery(assessmentQuery, [assessmentId]);
    
    if (assessments.length === 0) {
      throw new Error(`Assessment ${assessmentId} not found`);
    }
    
    const assessment = assessments[0];
    const purpose = (assessment.purpose || 'EXAM').toString();
    const isEnglish = assessment.subject_name && 
                     (assessment.subject_name.toLowerCase().includes('english') ||
                      assessment.subject_name.toLowerCase().includes('reading') ||
                      assessment.subject_name.toLowerCase().includes('ela'));
    
    // Step 2: Fetch assessment responses with question metadata
    const responsesQuery = `
      SELECT 
        ar.id,
        ar.is_correct,
        ar.question_difficulty,
        q.difficulty_level,
        q.dok_level,
        q.lexile as lexile_level,
        q.standard,
        c.id as competency_id,
        c.code as competency_code,
        c.name as competency_name
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      LEFT JOIN questions_competencies qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `;
    
    const responses = await executeQuery(responsesQuery, [assessmentId]);
    
    if (responses.length === 0) {
      throw new Error(`No responses found for assessment ${assessmentId}`);
    }
    
    // Step 3: Calculate legacy RIT score (preserve existing calculation)
    const legacyRIT = calculateLegacyRIT(responses, assessment.assessment_mode);

    // PRACTICE safety: do not populate advanced scoring, growth history, or competency analytics.
    // We still store a basic RIT-like score for UI display (legacyRIT) but keep it excluded via purpose filters.
    if (purpose === 'PRACTICE') {
      await executeQuery(
        `
        UPDATE assessments
        SET
          rit_score = ?,
          legacy_rit_score = ?,
          scoring_version = ?,
          scoring_breakdown_json = NULL,
          scoring_calculated_at = NOW()
        WHERE id = ?
        `,
        [
          legacyRIT != null ? Math.round(legacyRIT) : null,
          legacyRIT,
          'practice-v1',
          assessmentId
        ]
      );

      return {
        success: true,
        assessmentId,
        scoring: {
          legacy: { ritScore: legacyRIT },
          metadata: {
            assessmentId,
            subjectId: assessment.subject_id,
            subjectName: assessment.subject_name,
            purpose: 'PRACTICE',
            calculatedAt: new Date().toISOString(),
            scoringVersion: 'practice-v1'
          }
        }
      };
    }
    
    // Step 4: Calculate Rasch ability estimate
    const raschResult = calculateRaschAbility(responses);
    
    // Step 5: Calculate DOK mastery
    const dokResult = calculateDOKMastery(responses);
    
    // Step 6: Calculate competency mastery
    const competencyResult = calculateCompetencyMetrics(responses);
    
    // Step 7: Calculate Lexile alignment (English only)
    let lexileResult = { lexileEstimate: null, lexileAlignmentScore: null };
    if (isEnglish) {
      // Try to get student baseline Lexile if available
      const studentLexileQuery = `
        SELECT estimated_lexile
        FROM assessments
        WHERE student_id = ?
          AND subject_id = ?
          AND estimated_lexile IS NOT NULL
          AND id != ?
        ORDER BY date_taken DESC
        LIMIT 1
      `;
      
      const previousLexile = await executeQuery(studentLexileQuery, [
        assessment.student_id,
        assessment.subject_id,
        assessmentId
      ]);
      
      const baselineLexile = previousLexile.length > 0 ? previousLexile[0].estimated_lexile : null;
      lexileResult = calculateLexileMetrics(responses, baselineLexile);
    }
    
    // Step 8: Calculate composite growth metric
    const compositeResult = calculateCompositeGrowthMetric({
      raschScaledScore: raschResult.scaledScore,
      dokIndex: dokResult.dokIndex,
      competencyIndex: competencyResult.competencyIndex,
      lexileAlignmentScore: lexileResult.lexileAlignmentScore
    }, isEnglish);
    
    // Step 9: Calculate growth history (compare with previous assessment)
    const growthHistory = await calculateGrowthHistory(
      executeQuery,
      assessment.student_id,
      assessment.subject_id,
      assessmentId,
      compositeResult.scaledScore,
      assessment.date_taken
    );
    
    // Step 10: Prepare complete scoring breakdown
    const scoringBreakdown = {
      legacy: {
        ritScore: legacyRIT
      },
      rasch: {
        theta: raschResult.theta,
        scaledScore: raschResult.scaledScore,
        converged: raschResult.converged,
        iterations: raschResult.iterations
      },
      dok: {
        index: dokResult.dokIndex,
        accuracies: {
          dok1: dokResult.dok1_accuracy,
          dok2: dokResult.dok2_accuracy,
          dok3: dokResult.dok3_accuracy,
          dok4: dokResult.dok4_accuracy
        },
        breakdown: dokResult.dokBreakdown,
        attemptedLevels: dokResult.attemptedLevels
      },
      competency: {
        index: competencyResult.competencyIndex,
        averageScore: competencyResult.averageCompetencyScore,
        weightedScore: competencyResult.weightedCompetencyScore,
        breakdown: competencyResult.competencyBreakdown
      },
      lexile: isEnglish ? {
        estimate: lexileResult.lexileEstimate,
        alignmentScore: lexileResult.lexileAlignmentScore,
        alignmentDetails: lexileResult.alignmentDetails
      } : null,
      composite: {
        rawScore: compositeResult.rawScore,
        normalizedScore: compositeResult.normalizedScore, // 0-100 scale (internal)
        scaledScore: compositeResult.scaledScore, // 100-350 scale (final growth metric)
        band: compositeResult.band,
        breakdown: compositeResult.breakdown
      },
      growth: {
        previousMetric: growthHistory.previousGrowthMetric,
        change: growthHistory.growthChange,
        percent: growthHistory.growthPercent,
        trend: growthHistory.growthTrend
      },
      metadata: {
        assessmentId: assessmentId,
        subjectId: assessment.subject_id,
        subjectName: assessment.subject_name,
        isEnglish: isEnglish,
        totalQuestions: responses.length,
        calculatedAt: new Date().toISOString(),
        scoringVersion: 'v2.0'
      }
    };
    
    // Step 11: Save all scores to database
    // Primary RIT (display) is a blend of Rasch and Legacy RIT:
    //   RIT_final = alpha * Rasch_scaled + (1 - alpha) * Legacy_RIT
    // This keeps Rasch ability in play while anchoring the score to item difficulty + accuracy.
    const alpha = 0.4; // weight on Rasch; 0.6 on Legacy
    let displayRit;
    if (legacyRIT != null && raschResult.scaledScore != null) {
      const blended = alpha * raschResult.scaledScore + (1 - alpha) * legacyRIT;
      displayRit = Math.round(Math.max(100, Math.min(350, blended)));
    } else if (legacyRIT != null) {
      displayRit = Math.round(Math.max(100, Math.min(350, legacyRIT)));
    } else if (raschResult.scaledScore != null) {
      displayRit = Math.round(Math.max(100, Math.min(350, raschResult.scaledScore)));
    } else {
      displayRit = Math.round(Math.max(100, Math.min(350, compositeResult.scaledScore)));
    }
    const updateQuery = `
      UPDATE assessments
      SET
        rit_score = ?,
        legacy_rit_score = ?,
        rasch_theta = ?,
        rasch_scaled_score = ?,
        dok_index = ?,
        dok1_accuracy = ?,
        dok2_accuracy = ?,
        dok3_accuracy = ?,
        dok4_accuracy = ?,
        competency_index = ?,
        competency_breakdown_json = ?,
        lexile_alignment_score = ?,
        growth_metric_raw = ?,
        growth_metric_scaled = ?,
        growth_metric_band = ?,
        previous_growth_metric = ?,
        growth_change = ?,
        growth_percent = ?,
        growth_trend = ?,
        scoring_version = ?,
        scoring_breakdown_json = ?,
        scoring_calculated_at = NOW()
      WHERE id = ?
    `;
    
    await executeQuery(updateQuery, [
      displayRit,
      legacyRIT,
      raschResult.theta,
      raschResult.scaledScore,
      dokResult.dokIndex,
      dokResult.dok1_accuracy,
      dokResult.dok2_accuracy,
      dokResult.dok3_accuracy,
      dokResult.dok4_accuracy,
      competencyResult.competencyIndex,
      JSON.stringify(competencyResult.competencyBreakdown),
      lexileResult.lexileAlignmentScore,
      compositeResult.rawScore,
      compositeResult.scaledScore,
      compositeResult.band,
      growthHistory.previousGrowthMetric,
      growthHistory.growthChange,
      growthHistory.growthPercent,
      growthHistory.growthTrend,
      'v2.0',
      JSON.stringify(scoringBreakdown),
      assessmentId
    ]);
    
    // Step 12: Update or insert into growth history table
    const growthHistoryQuery = `
      INSERT INTO student_subject_growth_history
        (student_id, subject_id, assessment_id, growth_metric_scaled, growth_trend, growth_change, date_taken, year, assessment_period)
      SELECT 
        student_id, subject_id, id, growth_metric_scaled, growth_trend, growth_change, date_taken, year, assessment_period
      FROM assessments
      WHERE id = ?
      ON DUPLICATE KEY UPDATE
        growth_metric_scaled = VALUES(growth_metric_scaled),
        growth_trend = VALUES(growth_trend),
        growth_change = VALUES(growth_change)
    `;
    
    await executeQuery(growthHistoryQuery, [assessmentId]);
    
    // Step 13: Return complete results
    return {
      success: true,
      assessmentId: assessmentId,
      scoring: scoringBreakdown
    };
    
  } catch (error) {
    console.error(`Error calculating growth metric for assessment ${assessmentId}:`, error);
    throw error;
  }
}

export { calculateAssessmentGrowthMetric };
