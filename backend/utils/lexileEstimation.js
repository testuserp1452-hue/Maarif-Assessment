/**
 * Lexile estimation for English assessments using IRT (1PL Rasch).
 * Only runs when subject is English and assessment has responses with questions that have lexile set.
 * @see docs/LEXILE_AND_GROWTH_METRIC_LOGIC.md
 */

import { executeQuery } from '../config/database.js';

// K12 Lexile band midpoint and scale per grade (1-12). Midpoint = (min+max)/2 from At Benchmark; scale = 100.
const K12_LEXILE_MIDPOINT_AND_SCALE = {
  1: { midpoint: 250, scale: 100 },
  2: { midpoint: 450, scale: 100 },
  3: { midpoint: 650, scale: 100 },
  4: { midpoint: 750, scale: 100 },
  5: { midpoint: 850, scale: 100 },
  6: { midpoint: 925, scale: 100 },
  7: { midpoint: 975, scale: 100 },
  8: { midpoint: 1025, scale: 100 },
  9: { midpoint: 1100, scale: 100 },
  10: { midpoint: 1137, scale: 100 },
  11: { midpoint: 1175, scale: 100 },
  12: { midpoint: 1175, scale: 100 },
};

const LEXILE_MIN = 0;
const LEXILE_MAX = 1700;

// K12 "At Benchmark" Lexile ranges (min–max) per grade level. Used for distribution reports.
export const K12_LEXILE_AT_BENCHMARK = {
  1: { min: 100, max: 400 },
  2: { min: 300, max: 600 },
  3: { min: 500, max: 800 },
  4: { min: 600, max: 900 },
  5: { min: 700, max: 1000 },
  6: { min: 800, max: 1050 },
  7: { min: 850, max: 1100 },
  8: { min: 900, max: 1150 },
  9: { min: 1000, max: 1200 },
  10: { min: 1025, max: 1250 },
  11: { min: 1050, max: 1300 },
  12: { min: 1050, max: 1300 },
};

/**
 * Get At Benchmark Lexile range for a grade level (1–12). Returns null if not 1–12.
 */
export function getLexileBenchmarkForGrade(gradeLevel) {
  if (gradeLevel == null || gradeLevel < 1 || gradeLevel > 12) return null;
  return K12_LEXILE_AT_BENCHMARK[gradeLevel] ?? null;
}

/** Chart display: benchmark floor and target per grade. Grade 1 uses 250L (benchmark) and 400L (target) per reference; others use AT BENCHMARK min/max. */
export function getLexileChartBenchmarkForGrade(gradeLevel) {
  if (gradeLevel == null || gradeLevel < 1 || gradeLevel > 12) return null;
  const range = K12_LEXILE_AT_BENCHMARK[gradeLevel];
  if (!range) return null;
  if (gradeLevel === 1) return { floor: 250, target: 400 };
  return { floor: range.min, target: range.max };
}
const MIN_RESPONSES_WITH_LEXILE = 3;
const K_LEARNING_RATE = 0.3;
const THETA_CONFIDENCE_HALF_WIDTH = 0.2;

/**
 * Clamp a number to [min, max].
 */
function clamp(value, min, max) {
  if (value == null || isNaN(value)) return null;
  return Math.max(min, Math.min(max, value));
}

/**
 * Rasch P(correct) = 1 / (1 + e^-(θ - b))
 */
function raschProbability(theta, b) {
  const exp = Math.exp(-(theta - b));
  return 1 / (1 + exp);
}

/**
 * Get grade level (1-12) from grade_id. Returns null if not found or not 1-12.
 */
async function getGradeLevel(gradeId) {
  if (!gradeId) return null;
  const rows = await executeQuery(
    'SELECT grade_level, display_name FROM grades WHERE id = ?',
    [gradeId]
  );
  if (rows.length === 0) return null;
  const g = rows[0];
  if (g.grade_level != null && g.grade_level >= 1 && g.grade_level <= 12) {
    return g.grade_level;
  }
  const match = (g.display_name || '').match(/(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 1 && num <= 12) return num;
  }
  return null;
}

/**
 * Compute estimated Lexile using IRT (Option B: b from question Lexile) and save to assessments.
 * Only runs for English subject; only when there are at least MIN_RESPONSES_WITH_LEXILE responses with question lexile.
 * @param {number} assessmentId - Assessment id (must have rit_score set / be completed).
 * @returns {{ saved: boolean, estimatedLexile?: number, reason?: string }}
 */
export async function computeAndSaveEstimatedLexile(assessmentId) {
  if (!assessmentId) return { saved: false, reason: 'missing_assessment_id' };

  try {
    const assessmentRows = await executeQuery(
      'SELECT a.id, a.subject_id, a.grade_id, s.name AS subject_name FROM assessments a JOIN subjects s ON a.subject_id = s.id WHERE a.id = ?',
      [assessmentId]
    );
    if (assessmentRows.length === 0) return { saved: false, reason: 'assessment_not_found' };

    const { subject_id: subjectId, grade_id: gradeId, subject_name: subjectName } = assessmentRows[0];
    const isEnglish = subjectName && String(subjectName).toLowerCase().includes('english');
    if (!isEnglish) return { saved: false, reason: 'not_english' };

    const gradeLevel = await getGradeLevel(gradeId);
    const config = (gradeLevel != null && K12_LEXILE_MIDPOINT_AND_SCALE[gradeLevel])
      ? K12_LEXILE_MIDPOINT_AND_SCALE[gradeLevel]
      : K12_LEXILE_MIDPOINT_AND_SCALE[6];
    const { midpoint, scale } = config;

    const responses = await executeQuery(
      `SELECT ar.question_order, ar.is_correct, q.lexile
       FROM assessment_responses ar
       INNER JOIN questions q ON ar.question_id = q.id
       WHERE ar.assessment_id = ? AND q.lexile IS NOT NULL
       ORDER BY ar.question_order`,
      [assessmentId]
    );

    if (!responses || responses.length < MIN_RESPONSES_WITH_LEXILE) {
      return { saved: false, reason: `too_few_lexile_responses (${responses?.length ?? 0})` };
    }

    let theta = 0;
    for (const row of responses) {
      const lexile = Number(row.lexile);
      if (lexile == null || isNaN(lexile)) continue;
      const b = (lexile - midpoint) / scale;
      const P = raschProbability(theta, b);
      const result = row.is_correct ? 1 : 0;
      theta += K_LEARNING_RATE * (result - P);
    }

    const estimatedLexile = Math.round(theta * scale + midpoint);
    const lexileLow = Math.round((theta - THETA_CONFIDENCE_HALF_WIDTH) * scale + midpoint);
    const lexileHigh = Math.round((theta + THETA_CONFIDENCE_HALF_WIDTH) * scale + midpoint);

    const clampedLexile = clamp(estimatedLexile, LEXILE_MIN, LEXILE_MAX);
    const clampedLow = clamp(lexileLow, LEXILE_MIN, LEXILE_MAX);
    const clampedHigh = clamp(lexileHigh, LEXILE_MIN, LEXILE_MAX);

    await executeQuery(
      `UPDATE assessments
       SET estimated_lexile = ?, estimated_lexile_low = ?, estimated_lexile_high = ?, theta_ability = ?
       WHERE id = ?`,
      [clampedLexile, clampedLow, clampedHigh, theta, assessmentId]
    );

    console.log(`[LEXILE] Assessment ${assessmentId}: estimated_lexile=${clampedLexile}L, range [${clampedLow}, ${clampedHigh}], theta=${theta.toFixed(4)}`);
    return { saved: true, estimatedLexile: clampedLexile };
  } catch (err) {
    console.error('[LEXILE] computeAndSaveEstimatedLexile error:', err);
    return { saved: false, reason: err.message || 'computation_error' };
  }
}

/**
 * Get Lexile progression (question-by-question) for an assessment without saving.
 * Returns the same data needed for the final estimate plus an array of Lexile after each question.
 * @param {number} assessmentId
 * @returns {Promise<{ progression: Array<{ questionOrder: number, lexileAfter: number, thetaAfter: number, questionLexile: number, isCorrect: number }>, estimatedLexile: number, estimatedLexileLow: number, estimatedLexileHigh: number } | null>}
 */
export async function getLexileProgression(assessmentId) {
  if (!assessmentId) return null;

  try {
    const assessmentRows = await executeQuery(
      'SELECT a.id, a.subject_id, a.grade_id, a.estimated_lexile, a.estimated_lexile_low, a.estimated_lexile_high, s.name AS subject_name FROM assessments a JOIN subjects s ON a.subject_id = s.id WHERE a.id = ?',
      [assessmentId]
    );
    if (assessmentRows.length === 0) return null;

    const { grade_id: gradeId, subject_name: subjectName } = assessmentRows[0];
    const isEnglish = subjectName && String(subjectName).toLowerCase().includes('english');
    if (!isEnglish) return null;

    const gradeLevel = await getGradeLevel(gradeId);
    const config = (gradeLevel != null && K12_LEXILE_MIDPOINT_AND_SCALE[gradeLevel])
      ? K12_LEXILE_MIDPOINT_AND_SCALE[gradeLevel]
      : K12_LEXILE_MIDPOINT_AND_SCALE[6];
    const { midpoint, scale } = config;

    const responses = await executeQuery(
      `SELECT ar.question_id, ar.question_order, ar.is_correct, q.lexile
       FROM assessment_responses ar
       INNER JOIN questions q ON ar.question_id = q.id
       WHERE ar.assessment_id = ? AND q.lexile IS NOT NULL
       ORDER BY ar.question_order`,
      [assessmentId]
    );

    if (!responses || responses.length < MIN_RESPONSES_WITH_LEXILE) return null;

    const progression = [];
    const questionIdsUsed = new Set();
    let theta = 0;

    for (const row of responses) {
      const lexile = Number(row.lexile);
      if (lexile == null || isNaN(lexile)) continue;
      questionIdsUsed.add(row.question_id);
      const b = (lexile - midpoint) / scale;
      const P = raschProbability(theta, b);
      const result = row.is_correct ? 1 : 0;
      theta += K_LEARNING_RATE * (result - P);
      const lexileAfter = Math.round(theta * scale + midpoint);
      const clampedLexileAfter = clamp(lexileAfter, LEXILE_MIN, LEXILE_MAX) ?? lexileAfter;
      progression.push({
        questionOrder: row.question_order,
        lexileAfter: clampedLexileAfter,
        thetaAfter: theta,
        questionLexile: lexile,
        isCorrect: row.is_correct
      });
    }

    const estimatedLexile = progression.length > 0 ? progression[progression.length - 1].lexileAfter : null;
    const thetaFinal = progression.length > 0 ? progression[progression.length - 1].thetaAfter : 0;
    const estimatedLexileLow = clamp(Math.round((thetaFinal - THETA_CONFIDENCE_HALF_WIDTH) * scale + midpoint), LEXILE_MIN, LEXILE_MAX);
    const estimatedLexileHigh = clamp(Math.round((thetaFinal + THETA_CONFIDENCE_HALF_WIDTH) * scale + midpoint), LEXILE_MIN, LEXILE_MAX);

    return {
      progression,
      questionCount: questionIdsUsed.size, // distinct questions used in IRT (avoids counting duplicates or extra steps)
      estimatedLexile,
      estimatedLexileLow,
      estimatedLexileHigh,
      midpoint,
      scale
    };
  } catch (err) {
    console.error('[LEXILE] getLexileProgression error:', err);
    return null;
  }
}
