import { executeQuery } from '../config/database.js';
import { gradeAnswerWithAI, generateQuestionDescription, generatePerformanceAnalysis, generateCompetencyRecommendations, generateCompetencyFeedback, generateCompetencyInterpretation, generateStudentArchetype, generateCompetencyFocusRecommendations } from '../utils/geminiService.js';
import { computeAndSaveEstimatedLexile, getLexileProgression } from '../utils/lexileEstimation.js';
import { calculateAssessmentGrowthMetric } from '../services/scoring/calculateAssessmentGrowthMetric.js';

/**
 * Build standards-level performance from questions_competencies + competencies (all competencies per question).
 * Includes parent roll-up: parents get aggregate of their children so child low scores affect parent.
 * @param {number} assessmentId
 * @returns {Promise<Array<{ competencyId, parentId, code, name, attempted, correct, pct, band, suggestedAction, isParentRow }>>}
 */
async function getStandardsLevelPerformance(assessmentId) {
  const band = (pct) => pct >= 90 ? 'Mastered' : pct >= 70 ? 'Proficient' : pct >= 50 ? 'Developing' : 'Beginning';
  const action = (pct) => pct >= 90 ? 'Enrichment' : pct >= 70 ? 'Maintain' : pct >= 50 ? 'Reinforce with practice' : 'Priority for instruction';

  const perCompetency = await executeQuery(`
    SELECT c.id AS competency_id, c.parent_id, c.code, c.name,
      COUNT(*) AS attempted,
      SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
    FROM assessment_responses ar
    JOIN questions q ON ar.question_id = q.id
    JOIN questions_competencies qc ON qc.question_id = q.id
    JOIN competencies c ON c.id = qc.competency_id
    WHERE ar.assessment_id = ?
    GROUP BY c.id, c.parent_id, c.code, c.name
  `, [assessmentId]);

  if (perCompetency.length === 0) return [];

  // Build a map of competency rows present in this assessment
  const byId = new Map();
  for (const row of perCompetency) {
    const attempted = Number(row.attempted) || 0;
    const correct = Number(row.correct) || 0;
    byId.set(row.competency_id, {
      competencyId: row.competency_id,
      parentId: row.parent_id || null,
      code: row.code,
      name: row.name,
      attempted,
      correct
    });
  }

  // Ensure we have full parent chain so we can roll-up properly
  const ensureAncestor = async (id) => {
    if (!id || id === 0) return;
    if (byId.has(id)) return;
    const rows = await executeQuery('SELECT id, parent_id, code, name FROM competencies WHERE id = ?', [id]);
    if (!rows || rows.length === 0) return;
    const c = rows[0];
    byId.set(c.id, {
      competencyId: c.id,
      parentId: c.parent_id || null,
      code: c.code,
      name: c.name,
      attempted: 0,
      correct: 0
    });
    if (c.parent_id) await ensureAncestor(c.parent_id);
  };

  // Collect all parents from existing rows, then recursively ensure ancestors
  const parentQueue = new Set(perCompetency.map(r => r.parent_id).filter(id => id != null && Number(id) !== 0));
  for (const pid of parentQueue) {
    await ensureAncestor(pid);
  }

  // Build children index
  const childrenByParent = new Map();
  for (const item of byId.values()) {
    const pid = item.parentId || null;
    if (!pid) continue;
    if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
    childrenByParent.get(pid).push(item.competencyId);
  }

  // Post-order aggregate so parents include all descendants
  const aggregated = new Map(); // id -> { attempted, correct }
  const visiting = new Set();
  const aggregateNode = (id) => {
    if (aggregated.has(id)) return aggregated.get(id);
    if (visiting.has(id)) return { attempted: 0, correct: 0 };
    visiting.add(id);
    const node = byId.get(id);
    const base = { attempted: node?.attempted || 0, correct: node?.correct || 0 };
    const kids = childrenByParent.get(id) || [];
    for (const cid of kids) {
      const childAgg = aggregateNode(cid);
      base.attempted += childAgg.attempted;
      base.correct += childAgg.correct;
    }
    visiting.delete(id);
    aggregated.set(id, base);
    return base;
  };

  // Roots: those with no parent or parent missing
  const roots = [];
  for (const item of byId.values()) {
    const pid = item.parentId;
    if (!pid || pid === 0 || !byId.has(pid)) roots.push(item.competencyId);
  }

  // Sort roots and children by code
  const codeOf = (id) => (byId.get(id)?.code || '').toString();
  const sortIdsByCode = (ids) => ids.sort((a, b) => codeOf(a).localeCompare(codeOf(b)));
  sortIdsByCode(roots);
  for (const [pid, kids] of childrenByParent.entries()) sortIdsByCode(kids);

  const output = [];
  const emit = (id) => {
    const item = byId.get(id);
    if (!item) return;
    const agg = aggregateNode(id);
    const pct = agg.attempted > 0 ? Math.round((agg.correct / agg.attempted) * 100) : 0;
    const hasChildren = (childrenByParent.get(id) || []).length > 0;
    output.push({
      competencyId: item.competencyId,
      parentId: item.parentId || null,
      code: item.code,
      name: item.name,
      attempted: agg.attempted,
      correct: agg.correct,
      pct,
      band: band(pct),
      suggestedAction: action(pct),
      isParentRow: hasChildren
    });
    const kids = childrenByParent.get(id) || [];
    for (const cid of kids) emit(cid);
  };

  roots.forEach((rid) => emit(rid));
  return output;
}

// Seeded random number generator for deterministic shuffling
function seededRandom(seed) {
  let value = seed;
  return function() {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

// Deterministic shuffle function using a seed
function shuffleWithSeed(array, seed) {
  const rng = seededRandom(seed);
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// In-memory storage for active assessment sessions
export const activeSessions = new Map();

// Metronome Adaptive Testing Algorithm - Progressive Difficulty Adjustment
const getNextQuestionDifficulty = (currentDifficulty, isCorrect) => {
  // Progressive adjustment: 3-5 points for more dynamic progression
  const adjustment = Math.floor(Math.random() * 3) + 3; // 3-5 points
  
  if (isCorrect) {
    // Progressive increase: move to higher difficulty level
    return Math.min(350, currentDifficulty + adjustment);
  } else {
    // Progressive decrease: move to lower difficulty level
    return Math.max(100, currentDifficulty - adjustment);
  }
};

// Find closest available question based on target difficulty
export const findClosestQuestion = async (currentDifficulty, isCorrect, subjectId, assessmentId, studentGradeId, usedQuestions = null) => {
  let questions;
  
  // Calculate target difficulty using progressive adjustment
  const targetDifficulty = getNextQuestionDifficulty(currentDifficulty, isCorrect);
  console.log(`Current difficulty: ${currentDifficulty}, Target difficulty: ${targetDifficulty}, isCorrect: ${isCorrect}`);
  
  if (assessmentId && usedQuestions) {
    // If assessmentId exists and we have usedQuestions, exclude both database records and in-memory used questions
    const usedQuestionsArray = Array.from(usedQuestions);
    const placeholders = usedQuestionsArray.map(() => '?').join(',');
    
    // Find closest question to TARGET difficulty (not just harder/easier)
    questions = await executeQuery(`
      SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
      FROM questions 
      WHERE subject_id = ? 
      AND (grade_id = ? OR grade_id IS NULL)
      AND id NOT IN (
        SELECT question_id FROM assessment_responses WHERE assessment_id = ?
      )
      AND id NOT IN (${placeholders || 'NULL'})
      ORDER BY ABS(difficulty_level - ?) ASC, RAND()
      LIMIT 1
    `, [subjectId, studentGradeId, assessmentId, ...usedQuestionsArray, targetDifficulty]);

    // If no questions found, fall back to any available question
    if (questions.length === 0) {
      questions = await executeQuery(`
        SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
        FROM questions 
        WHERE subject_id = ?
        AND (grade_id = ? OR grade_id IS NULL)
        AND id NOT IN (
          SELECT question_id FROM assessment_responses WHERE assessment_id = ?
        )
        AND id NOT IN (${placeholders || 'NULL'})
        ORDER BY ABS(difficulty_level - ?) ASC, RAND()
        LIMIT 1
      `, [subjectId, studentGradeId, assessmentId, ...usedQuestionsArray, targetDifficulty]);
    }
  } else if (assessmentId) {
    // If only assessmentId exists, exclude already used questions from database
    // Find closest question to TARGET difficulty
    questions = await executeQuery(`
      SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
      FROM questions 
      WHERE subject_id = ? 
      AND (grade_id = ? OR grade_id IS NULL)
      AND id NOT IN (
        SELECT question_id FROM assessment_responses WHERE assessment_id = ?
      )
      ORDER BY ABS(difficulty_level - ?) ASC, RAND()
      LIMIT 1
    `, [subjectId, studentGradeId, assessmentId, targetDifficulty]);

    // If no questions found, fall back to any available question
    if (questions.length === 0) {
      questions = await executeQuery(`
        SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
        FROM questions 
        WHERE subject_id = ?
        AND id NOT IN (
          SELECT question_id FROM assessment_responses WHERE assessment_id = ?
        )
        ORDER BY ABS(difficulty_level - ?) ASC, RAND()
        LIMIT 1
      `, [subjectId, assessmentId, targetDifficulty]);
    }
  } else {
    // If no assessmentId (first question), find the closest question to the starting difficulty
    // For high Growth Metric scores, we want to start with questions at or near that level
    questions = await executeQuery(`
      SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
      FROM questions 
      WHERE subject_id = ? 
      AND (grade_id = ? OR grade_id IS NULL)
      ORDER BY ABS(difficulty_level - ?) ASC, RAND()
      LIMIT 1
    `, [subjectId, studentGradeId, currentDifficulty]);

    // If no questions found, fall back to any available question
    if (questions.length === 0) {
      questions = await executeQuery(`
        SELECT id, question_text, options, question_type, question_metadata, difficulty_level 
        FROM questions 
        WHERE subject_id = ?
        AND (grade_id = ? OR grade_id IS NULL)
        ORDER BY difficulty_level DESC
        LIMIT 1
      `, [subjectId, studentGradeId]);
    }
  }

  return questions.length > 0 ? questions[0] : null;
};

// Generate and save student archetype using AI
const generateAndSaveArchetype = async (assessmentId, studentId, studentGradeName) => {
  console.log(`[ARCHETYPE-FN] Called with assessmentId=${assessmentId}, studentId=${studentId}, grade=${studentGradeName}`);
  try {
    // Get all responses for this assessment
    console.log(`[ARCHETYPE-FN] Fetching responses for assessment ${assessmentId}`);
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.question_type,
        ar.ai_grading_result
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);
    console.log(`[ARCHETYPE-FN] Found ${responses.length} responses`);

    // Get assessment statistics
    console.log(`[ARCHETYPE-FN] Fetching assessment stats`);
    const statsResult = await executeQuery(`
      SELECT 
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.subject_id,
        a.assessment_mode,
        s.name as subject_name,
        u.first_name,
        u.last_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ?
    `, [assessmentId]);
    console.log(`[ARCHETYPE-FN] Stats result:`, statsResult);

    if (statsResult.length === 0) {
      console.log(`[ARCHETYPE-FN] No stats found for assessment ${assessmentId}`);
      return null;
    }

    const stats = statsResult[0];
    const totalQuestions = stats.total_questions;
    const correctAnswers = stats.correct_answers;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const accuracy = Math.round((correctAnswers / totalQuestions) * 100);

    // Get previous RIT score for comparison
    const previousAssessment = await executeQuery(`
      SELECT rit_score
      FROM assessments 
      WHERE student_id = ? 
      AND subject_id = ? 
      AND id != ? 
      AND rit_score IS NOT NULL
      ORDER BY year DESC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END DESC,
        date_taken DESC 
      LIMIT 1
    `, [studentId, stats.subject_id, assessmentId]);

    const previousRIT = previousAssessment.length > 0 ? previousAssessment[0].rit_score : null;

    // Format responses for AI analysis
    const formattedResponses = responses.map(response => {
      let aiGradingResult = null;
      if (response.ai_grading_result) {
        try {
          aiGradingResult = typeof response.ai_grading_result === 'string' 
            ? JSON.parse(response.ai_grading_result) 
            : response.ai_grading_result;
        } catch (e) {
          console.error('Error parsing AI grading result:', e);
        }
      }
      
      return {
        questionNumber: response.question_order,
        isCorrect: response.is_correct === 1,
        difficulty: response.question_difficulty,
        questionType: response.question_type,
        questionText: response.question_text?.substring(0, 100) || 'N/A',
        aiGradingResult: aiGradingResult
      };
    });

    // Get unique standard focus areas covered by questions in this assessment
    console.log(`[ARCHETYPE-FN] Fetching standards from questions`);
    const standardsResult = await executeQuery(`
      SELECT DISTINCT 
        q.standard_focus
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      WHERE ar.assessment_id = ?
        AND q.standard_focus IS NOT NULL
    `, [assessmentId]);
    
    console.log(`[ARCHETYPE-FN] Found ${standardsResult.length} standards`);
    
    // Format standards for AI prompt
    const uniqueStandards = standardsResult.map(s => s.standard_focus).filter(Boolean);
    
    const standardsSummary = uniqueStandards.length > 0 
      ? uniqueStandards.slice(0, 5).join(', ') 
      : 'General subject skills';

    // Generate archetype using AI
    const archetypeResult = await generateStudentArchetype({
      responses: formattedResponses,
      statistics: {
        totalQuestions,
        correctAnswers,
        incorrectAnswers,
        accuracy,
        currentRIT: stats.rit_score,
        previousRIT
      },
      subjectName: stats.subject_name,
      studentName: `${stats.first_name} ${stats.last_name}`,
      gradeLevel: studentGradeName,
      assessmentMode: stats.assessment_mode || 'Adaptive',
      standardFocus: standardsSummary
    });

    // Save archetype to database
    await executeQuery(
      'UPDATE assessments SET archetype = ?, archetype_description = ? WHERE id = ?',
      [archetypeResult.archetype, archetypeResult.archetypeDescription, assessmentId]
    );

    console.log(`Generated archetype for assessment ${assessmentId}: ${archetypeResult.archetype}`);
    return archetypeResult;
  } catch (error) {
    console.error('Error generating archetype:', error);
    // Don't throw - archetype generation failure shouldn't break assessment completion
    return null;
  }
};

// Start new assessment
export const startAssessment = async (req, res) => {
  try {
    const { subjectId, period } = req.body;
    const studentId = req.user.id;
    const currentYear = new Date().getFullYear();

    // Validation
    if (!subjectId || !period) {
      return res.status(400).json({
        error: 'Subject ID and period are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    if (!['BOY', 'EOY'].includes(period)) {
      return res.status(400).json({
        error: 'Period must be BOY (Beginning of Year) or EOY (End of Year)',
        code: 'INVALID_PERIOD'
      });
    }

    // Note: Removed validation to allow multiple assessments for demo purposes

    // Get student's grade
    const studentInfo = await executeQuery(
      'SELECT grade_id FROM users WHERE id = ?',
      [studentId]
    );

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentGradeId = studentInfo[0].grade_id;

    // Get assessment configuration for this grade-subject combination
    const configResult = await executeQuery(`
      SELECT time_limit_minutes, question_count 
      FROM assessment_configurations 
      WHERE grade_id = ? AND subject_id = ? AND is_active = 1
    `, [studentGradeId, subjectId]);

    if (configResult.length === 0) {
      return res.status(404).json({
        error: 'Assessment configuration not found for this grade-subject combination',
        code: 'CONFIGURATION_NOT_FOUND'
      });
    }

    const config = configResult[0];
    const timeLimitMinutes = config.time_limit_minutes;
    const questionCount = config.question_count;

    // Check for previous Growth Metric score to determine starting difficulty (within current year)
    const previousAssessments = await executeQuery(
      `SELECT rit_score 
       FROM assessments 
       WHERE student_id = ? 
         AND subject_id = ? 
         AND year = ? 
         AND rit_score IS NOT NULL
       ORDER BY date_taken DESC 
       LIMIT 1`,
      [studentId, subjectId, currentYear]
    );

    let startingDifficulty = 225; // Default starting difficulty
    
    if (previousAssessments.length > 0) {
      const previousRIT = previousAssessments[0].rit_score;
      startingDifficulty = previousRIT; // Use previous Growth Metric as starting point
      console.log(`Using previous Growth Metric score ${previousRIT} as starting difficulty for student ${studentId}, subject ${subjectId}`);
    } else {
      console.log(`No previous Growth Metric score found, using default difficulty ${startingDifficulty} for student ${studentId}, subject ${subjectId}`);
    }

    // Get first question based on adaptive starting difficulty
    console.log(`Finding first question with starting difficulty: ${startingDifficulty}`);
    const firstQuestion = await findClosestQuestion(startingDifficulty, null, subjectId, null, studentGradeId);
    console.log(`First question found with difficulty: ${firstQuestion?.difficulty_level}`);
    
    // Log the session details for debugging
    console.log(`Session initialized - Starting: ${startingDifficulty}, First Question: ${firstQuestion?.difficulty_level}`);

    if (!firstQuestion) {
      return res.status(404).json({
        error: 'No questions available for this subject',
        code: 'NO_QUESTIONS_AVAILABLE'
      });
    }
    
    // Create assessment record with current year and configuration
    const result = await executeQuery(
      'INSERT INTO assessments (student_id, subject_id, grade_id, assessment_period, year, total_questions, time_limit_minutes) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [studentId, subjectId, studentGradeId, period, currentYear, questionCount, timeLimitMinutes]
    );

    // Initialize session with Metronome adaptive tracking
    const sessionId = `${studentId}_${subjectId}_${period}`;
    activeSessions.set(sessionId, {
      assessmentId: result.insertId,
      studentId,
      subjectId,
      period,
      currentDifficulty: firstQuestion.difficulty_level,
      questionCount: 0,
      maxQuestions: questionCount, // Use dynamic question count
      timeLimitMinutes: timeLimitMinutes, // Store time limit
      currentRIT: 0, // Current Growth Metric based on last answered question
      highestCorrectDifficulty: 0, // Track final Growth Metric score
      usedQuestions: new Set(), // Track used questions
      startTime: Date.now(),
      startingDifficulty: startingDifficulty // Store the starting difficulty for reference
    });

    res.json({
      assessmentId: result.insertId,
      timeLimitMinutes: timeLimitMinutes,
      question: {
        id: firstQuestion.id,
        text: firstQuestion.question_text,
        options: (() => {
          if (typeof firstQuestion.options === 'string') {
            try {
              return JSON.parse(firstQuestion.options);
            } catch (parseError) {
              console.error('Error parsing options JSON:', parseError);
              return [];
            }
          }
          return firstQuestion.options;
        })(),
        questionType: firstQuestion.question_type || 'MCQ',
        questionMetadata: (() => {
          if (!firstQuestion.question_metadata) return null;
          try {
            return typeof firstQuestion.question_metadata === 'string' 
              ? JSON.parse(firstQuestion.question_metadata) 
              : firstQuestion.question_metadata;
          } catch (e) {
            console.error('Error parsing question_metadata for first question:', e);
            return null;
          }
        })(),
        questionNumber: 1,
        totalQuestions: questionCount
      }
    });
  } catch (error) {
    console.error('Error starting assessment:', error);
    res.status(500).json({
      error: 'Failed to start assessment',
      code: 'START_ASSESSMENT_ERROR'
    });
  }
};

// Submit answer and get next question
export const submitAnswer = async (req, res) => {
  try {
    const { questionId, answerIndex, assessmentId } = req.body;
    const studentId = req.user.id;

    // Get student's grade with grade name
    const studentInfo = await executeQuery(
      `SELECT u.grade_id, g.name as grade_name, g.display_name as grade_display_name 
       FROM users u 
       LEFT JOIN grades g ON u.grade_id = g.id 
       WHERE u.id = ?`,
      [studentId]
    );

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentGradeId = studentInfo[0].grade_id;
    const studentGradeName = studentInfo[0].grade_display_name || studentInfo[0].grade_name || 'Unknown';

    // Check if assessment exists and get its mode
    const assessments = await executeQuery(
      'SELECT id, student_id, subject_id, assessment_mode, total_questions, time_limit_minutes, created_at, assignment_id FROM assessments WHERE id = ?',
      [assessmentId]
    );

    if (assessments.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessment = assessments[0];

    // Verify the assessment belongs to the student
    if (assessment.student_id !== studentId) {
      return res.status(403).json({
        error: 'You are not authorized to submit answers for this assessment',
        code: 'UNAUTHORIZED'
      });
    }

    // For Standard mode, we don't need in-memory sessions
    let session = null;
    let sessionId = null;

    if (assessment.assessment_mode === 'Adaptive') {
      // Find active session for Adaptive mode
      sessionId = Object.keys(Object.fromEntries(activeSessions)).find(key => {
        const sess = activeSessions.get(key);
        return sess.studentId === studentId && sess.assessmentId === assessmentId;
      });

      if (!sessionId) {
        return res.status(404).json({
          error: 'Assessment session not found',
          code: 'SESSION_NOT_FOUND'
        });
      }

      session = activeSessions.get(sessionId);
    } else {
      // For Standard mode, create a virtual session from database
      // Get current question count from responses
      const responseCount = await executeQuery(
        'SELECT COUNT(*) as count FROM assessment_responses WHERE assessment_id = ?',
        [assessmentId]
      );
      const questionCount = responseCount[0].count;

      // Get start time from assessment creation time
      const startTime = assessment.created_at ? new Date(assessment.created_at).getTime() : Date.now();

      session = {
        studentId: studentId,
        assessmentId: assessmentId,
        subjectId: assessment.subject_id,
        questionCount: questionCount,
        maxQuestions: assessment.total_questions,
        timeLimitMinutes: assessment.time_limit_minutes,
        startTime: startTime,
        usedQuestions: new Set(),
        currentRIT: 225, // Default for Standard mode
        highestCorrectDifficulty: 0
      };
    }

    // Get question details including question type, DOK level, and question text for AI grading
    const questions = await executeQuery(
      'SELECT correct_option_index, correct_answer, question_type, question_metadata, difficulty_level, question_text, dok_level FROM questions WHERE id = ?',
      [questionId]
    );

    if (questions.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    const question = questions[0];
    
    // For Standard mode with random options, we need to account for option shuffling
    let shuffledCorrectIndex = question.correct_option_index;
    let shuffledCorrectIndices = [];
    let optionShuffleMap = null; // Maps original index -> shuffled index
    
    if (assessment.assessment_mode === 'Standard') {
      // Get assignment details to check if options are randomized
      const assignmentResult = await executeQuery(
        'SELECT option_sequence FROM assignments WHERE id = (SELECT assignment_id FROM assessments WHERE id = ?)',
        [assessmentId]
      );
      
      console.log(`[SHUFFLE-CHECK] Assessment ${assessmentId}, option_sequence: ${assignmentResult[0]?.option_sequence}`);
      
      if (assignmentResult.length > 0 && assignmentResult[0].option_sequence === 'random') {
        // Get assignment ID for seed calculation
        const assignmentIdResult = await executeQuery(
          'SELECT assignment_id FROM assessments WHERE id = ?',
          [assessmentId]
        );
        const assignmentId = assignmentIdResult.length > 0 ? assignmentIdResult[0].assignment_id : null;
        
        // Get original options from question
        const questionWithOptions = await executeQuery(
          'SELECT options, correct_option_index, correct_answer FROM questions WHERE id = ?',
          [questionId]
        );
        
        if (questionWithOptions.length > 0 && assignmentId) {
          const originalOptions = typeof questionWithOptions[0].options === 'string' 
            ? JSON.parse(questionWithOptions[0].options) 
            : questionWithOptions[0].options;
          
          // Create deterministic seed based on assignmentId + questionId + studentId (same as in startStandardAssignment)
          const seed = assignmentId * 1000000 + questionId * 1000 + studentId;
          
          console.log(`[SHUFFLE-CHECK] Question ${questionId}: Original options: ${JSON.stringify(originalOptions)}, original correct index: ${questionWithOptions[0].correct_option_index}, seed: ${seed}`);
          
          // Create mapping: original index -> shuffled index
          const optionsWithIndex = originalOptions.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          console.log(`[SHUFFLE-CHECK] Shuffled options: ${JSON.stringify(shuffled.map(s => s.opt))}`);
          
          // Create reverse mapping: shuffled index -> original index
          optionShuffleMap = shuffled.map((item, shuffledIdx) => ({
            shuffledIdx,
            originalIdx: item.originalIdx
          }));
          
          // Find the shuffled position of the original correct index
          shuffledCorrectIndex = shuffled.findIndex(item => item.originalIdx === questionWithOptions[0].correct_option_index);
          
          console.log(`[SHUFFLE-CHECK] Shuffled correct index: ${shuffledCorrectIndex}`);
          
          // For MultipleSelect, map all correct indices
          if (question.question_type === 'MultipleSelect' && questionWithOptions[0].correct_answer) {
            try {
              const originalCorrectIndices = JSON.parse(questionWithOptions[0].correct_answer);
              shuffledCorrectIndices = originalCorrectIndices.map(origIdx => 
                shuffled.findIndex(item => item.originalIdx === origIdx)
              );
            } catch (e) {
              // Fallback
              shuffledCorrectIndices = [shuffledCorrectIndex];
            }
          }
        }
      }
    }
    
    // Determine if answer is correct based on question type
    let isCorrect = false;
    let selectedIndices = [];
    let finalAnswerIndex = answerIndex; // Store the final value to save to database
    
    // Handle MultipleSelect: answerIndex should be an array
    if (question.question_type === 'MultipleSelect') {
      // Parse answerIndex as array if it's a string
      if (typeof answerIndex === 'string') {
        try {
          selectedIndices = JSON.parse(answerIndex);
        } catch (e) {
          selectedIndices = [answerIndex];
        }
      } else if (Array.isArray(answerIndex)) {
        selectedIndices = answerIndex;
      } else {
        selectedIndices = [answerIndex];
      }
      
      // Get correct answer indices (use shuffled indices if options were randomized)
      let correctIndices = [];
      if (shuffledCorrectIndices.length > 0) {
        // Use pre-calculated shuffled correct indices
        correctIndices = shuffledCorrectIndices;
      } else if (question.correct_answer) {
        try {
          const originalCorrectIndices = JSON.parse(question.correct_answer);
          // If options were shuffled, map original indices to shuffled indices
          if (optionShuffleMap) {
            correctIndices = originalCorrectIndices.map(origIdx => {
              const mapped = optionShuffleMap.find(m => m.originalIdx === origIdx);
              return mapped ? mapped.shuffledIdx : origIdx;
            });
          } else {
            correctIndices = originalCorrectIndices;
          }
        } catch (e) {
          // Fallback to single correct_option_index
          correctIndices = optionShuffleMap 
            ? [shuffledCorrectIndex]
            : [question.correct_option_index];
        }
      } else {
        correctIndices = optionShuffleMap 
          ? [shuffledCorrectIndex]
          : [question.correct_option_index];
      }
      
      // Sort both arrays for comparison
      selectedIndices.sort((a, b) => a - b);
      correctIndices.sort((a, b) => a - b);
      
      // Check if all correct answers are selected and no incorrect ones
      isCorrect = selectedIndices.length === correctIndices.length &&
                  selectedIndices.every((val, idx) => val === correctIndices[idx]);
      
      // Store selected indices as JSON string for database
      finalAnswerIndex = JSON.stringify(selectedIndices);
    } else if (question.question_type === 'FillInBlank') {
      // For FillInBlank: answerIndex should be an array of selected indices for each blank
      // Parse answerIndex as array if it's a string
      try {
        let parsedIndices = [];
        if (typeof answerIndex === 'string') {
          try {
            parsedIndices = JSON.parse(answerIndex);
          } catch (e) {
            // If parsing fails, treat as single value
            parsedIndices = [Number(answerIndex)];
          }
        } else if (Array.isArray(answerIndex)) {
          parsedIndices = answerIndex;
        } else {
          // Single number value
          parsedIndices = [Number(answerIndex)];
        }
        
        // Ensure all values are numbers
        selectedIndices = parsedIndices.map(idx => {
          const num = Number(idx);
          if (isNaN(num)) {
            throw new Error(`Invalid answer index: ${idx}`);
          }
          return num;
        });
        
        // Get correct answer indices from correct_answer
        let correctIndices = [];
        if (question.correct_answer) {
          try {
            const parsed = JSON.parse(question.correct_answer);
            if (Array.isArray(parsed)) {
              correctIndices = parsed.map(idx => Number(idx));
            } else {
              correctIndices = [Number(parsed)];
            }
          } catch (e) {
            // Fallback to single correct_option_index
            correctIndices = [Number(question.correct_option_index)];
          }
        } else {
          correctIndices = [Number(question.correct_option_index)];
        }
        
        // Validate that we have the same number of answers as blanks
        if (selectedIndices.length === 0) {
          throw new Error('No answers provided for FillInBlank question');
        }
        
        // For FillInBlank, check that all blanks are answered correctly
        // Each blank must have the correct option selected
        if (selectedIndices.length !== correctIndices.length) {
          isCorrect = false;
        } else {
          isCorrect = selectedIndices.every((selectedIdx, blankIdx) => 
            selectedIdx === correctIndices[blankIdx]
          );
        }
        
        // Store selected indices as JSON string for database
        finalAnswerIndex = JSON.stringify(selectedIndices);
      } catch (error) {
        console.error('Error processing FillInBlank answer:', error);
        return res.status(400).json({
          error: `Invalid FillInBlank answer format: ${error.message}`,
          code: 'INVALID_FILLINBLANK_ANSWER'
        });
      }
    } else if (question.question_type === 'Matching') {
      // For Matching: answerIndex should be an array of selected right indices for each left item
      try {
        let parsedIndices = [];
        if (typeof answerIndex === 'string') {
          try {
            parsedIndices = JSON.parse(answerIndex);
          } catch (e) {
            parsedIndices = [Number(answerIndex)];
          }
        } else if (Array.isArray(answerIndex)) {
          parsedIndices = answerIndex;
        } else {
          parsedIndices = [Number(answerIndex)];
        }
        
        // Ensure all values are numbers
        selectedIndices = parsedIndices.map(idx => {
          const num = Number(idx);
          if (isNaN(num)) {
            throw new Error(`Invalid answer index: ${idx}`);
          }
          return num;
        });
        
        // Get correct pairs from correct_answer
        let correctPairs = [];
        if (question.correct_answer) {
          try {
            const parsed = JSON.parse(question.correct_answer);
            if (Array.isArray(parsed)) {
              correctPairs = parsed;
            } else {
              throw new Error('Invalid correct pairs format');
            }
          } catch (e) {
            throw new Error('Invalid correct pairs format in question');
          }
        } else {
          throw new Error('No correct pairs found in question');
        }
        
        // Validate that we have the same number of answers as left items
        if (selectedIndices.length === 0) {
          throw new Error('No answers provided for Matching question');
        }
        if (selectedIndices.length !== correctPairs.length) {
          throw new Error(`Expected ${correctPairs.length} answers, got ${selectedIndices.length}`);
        }
        
        // For Matching, check that each left item is matched to the correct right item
        // correctPairs is array of {left: index, right: index}
        isCorrect = selectedIndices.every((selectedRightIdx, leftIdx) => {
          const correctPair = correctPairs.find((p) => p.left === leftIdx);
          return correctPair && correctPair.right === selectedRightIdx;
        });
        
        // Store selected matches as JSON string for database
        finalAnswerIndex = JSON.stringify(selectedIndices);
      } catch (error) {
        console.error('Error processing Matching answer:', error);
        return res.status(400).json({
          error: `Invalid Matching answer format: ${error.message}`,
          code: 'INVALID_MATCHING_ANSWER'
        });
      }
    } else if (question.question_type === 'ShortAnswer' || question.question_type === 'Essay') {
      // For ShortAnswer and Essay, use AI grading
      // Store the text answer as-is
      finalAnswerIndex = typeof answerIndex === 'string' ? answerIndex : JSON.stringify(answerIndex);
      
      // Perform AI grading
      try {
        // Parse question metadata to get description
        let description = '';
        if (question.question_metadata) {
          try {
            const metadata = typeof question.question_metadata === 'string' 
              ? JSON.parse(question.question_metadata) 
              : question.question_metadata;
            description = metadata.description || '';
          } catch (e) {
            console.error('Error parsing question metadata:', e);
          }
        }
        
        // Get DOK level (required for Short Answer and Essay)
        const dokLevel = question.dok_level;
        if (!dokLevel || dokLevel < 1 || dokLevel > 4) {
          throw new Error(`Invalid DOK level: ${dokLevel}. DOK level must be between 1 and 4 for Short Answer and Essay questions.`);
        }
        
        // Call AI grading service with grade level information
        const aiGradingResult = await gradeAnswerWithAI({
          questionText: question.question_text,
          dokLevel: dokLevel,
          description: description,
          studentResponse: finalAnswerIndex,
          gradeLevel: studentGradeName,
          gradeId: studentGradeId
        });
        
        // Set isCorrect based on AI result (1 = correct, 0 = incorrect)
        isCorrect = aiGradingResult.correct === 1;
        
        // Store AI grading result as JSON string in the response
        // We'll update the INSERT query to include ai_grading_result
        // For now, we'll store it in a variable to use later
        const aiGradingResultJson = JSON.stringify({
          correct: aiGradingResult.correct,
          reason: aiGradingResult.reason
        });
        
        // Store in a variable to use in the INSERT query
        question.aiGradingResult = aiGradingResultJson;
      } catch (error) {
        console.error('AI grading failed:', error);
        // If AI grading fails, mark as incorrect and store error reason
        isCorrect = false;
        question.aiGradingResult = JSON.stringify({
          correct: 0,
          reason: `AI grading error: ${error.message}. Please contact administrator.`
        });
      }
    } else {
      // For MCQ and TrueFalse, answerIndex is a single number
      // Use shuffled correct index if options were randomized
      const correctIndexToCompare = optionShuffleMap ? shuffledCorrectIndex : question.correct_option_index;
      isCorrect = answerIndex === correctIndexToCompare;
      finalAnswerIndex = answerIndex;
      
      console.log(`[ANSWER-CHECK] Question ${questionId}: answerIndex=${answerIndex}, correctIndexToCompare=${correctIndexToCompare}, isCorrect=${isCorrect}, hasShuffleMap=${!!optionShuffleMap}, shuffledCorrectIndex=${shuffledCorrectIndex}, dbCorrectIndex=${question.correct_option_index}`);
    }

    // For Standard mode, get the question order from the request or calculate from existing responses
    let questionOrder = session.questionCount + 1;
    
    // If it's Standard mode, we might need to get the order from assignment_questions
    if (assessment.assessment_mode === 'Standard') {
      // Get the question order from assignment_questions if available
      const assignmentQuestions = await executeQuery(
        `SELECT aq.question_order 
         FROM assignment_questions aq
         JOIN assessments a ON a.assignment_id = aq.assignment_id
         WHERE a.id = ? AND aq.question_id = ?`,
        [assessmentId, questionId]
      );
      
      if (assignmentQuestions.length > 0) {
        questionOrder = assignmentQuestions[0].question_order;
      } else {
        // Fallback: use count of existing responses + 1
        questionOrder = session.questionCount + 1;
      }
    }

    // Save response with difficulty tracking
    // For ShortAnswer and Essay, store text in selected_option_index (it's a TEXT field)
    // For other types, store index/indices as JSON string
    // Include AI grading result if available (for Short Answer/Essay)
    const aiGradingResult = question.aiGradingResult || null;
    
    await executeQuery(
      'INSERT INTO assessment_responses (assessment_id, question_id, question_order, selected_option_index, is_correct, question_difficulty, ai_grading_result) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [assessmentId, questionId, questionOrder, finalAnswerIndex, isCorrect, question.difficulty_level, aiGradingResult]
    );

    // Update session (only for Adaptive mode, Standard mode doesn't use session state)
    if (assessment.assessment_mode === 'Adaptive') {
      session.questionCount++;
      session.usedQuestions.add(questionId);
    } else {
      // For Standard mode, update the virtual session count
      session.questionCount++;
    }

    // Update current Growth Metric based on the question that was just answered
    if (isCorrect) {
      // If answered correctly, current Growth Metric becomes the difficulty of this question
      session.currentRIT = question.difficulty_level;
    }
    // If answered incorrectly, current Growth Metric stays the same
    
    // Also update highest correct difficulty for final Growth Metric score calculation
    if (isCorrect && question.difficulty_level > session.highestCorrectDifficulty) {
      session.highestCorrectDifficulty = question.difficulty_level;
    }

    // Check time limit
    const elapsedMinutes = Math.round((Date.now() - session.startTime) / 60000);
    if (elapsedMinutes >= session.timeLimitMinutes) {
      const duration = elapsedMinutes;

      // Calculate correct answers count
      const correctAnswersResult = await executeQuery(
        'SELECT COUNT(*) as correct_count FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
        [assessmentId]
      );
      const correctAnswers = correctAnswersResult[0].correct_count;

      let ritScore;
      const totalResponses = session.questionCount;
      
      // For Standard mode: Use corrected formula based on accuracy and correct question difficulty
      if (assessment.assessment_mode === 'Standard' && totalResponses > 0) {
        const accuracy = correctAnswers / totalResponses;
        
        // Calculate average difficulty of CORRECT questions only
        const avgCorrectResult = await executeQuery(
          'SELECT AVG(question_difficulty) as avg_correct_difficulty FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
          [assessmentId]
        );
        const avgCorrectDifficulty = avgCorrectResult[0].avg_correct_difficulty || 0;
        
        // Apply corrected Standard mode formula:
        // FinalScore = (AvgDifficultyOfCorrectQuestions × Accuracy) + (100 × (1 - Accuracy))
        ritScore = Math.round((avgCorrectDifficulty * accuracy) + (100 * (1 - accuracy)));
        
        console.log(`[TIME-SCORE-Standard] Assessment ${assessmentId}: avgCorrect=${avgCorrectDifficulty}, accuracy=${accuracy}, score=${ritScore}`);
      } else {
        // For Adaptive mode: Use average difficulty of all attempted questions
        const avgResult = await executeQuery(
          'SELECT AVG(question_difficulty) as avg_difficulty FROM assessment_responses WHERE assessment_id = ?',
          [assessmentId]
        );
        ritScore = Math.round(avgResult[0].avg_difficulty || question.difficulty_level);
        console.log(`[TIME-SCORE-Adaptive] Assessment ${assessmentId}: avgDifficulty=${avgResult[0].avg_difficulty}, score=${ritScore}`);
      }

      // Update assessment with legacy RIT score
      await executeQuery(
        'UPDATE assessments SET rit_score = ?, correct_answers = ?, duration_minutes = ? WHERE id = ?',
        [ritScore, correctAnswers, duration, assessmentId]
      );

      // Calculate and save advanced growth metric (includes all components)
      try {
        console.log(`[GROWTH-METRIC] Calculating advanced growth metric for assessment ${assessmentId}`);
        await calculateAssessmentGrowthMetric(executeQuery, assessmentId);
        console.log(`[GROWTH-METRIC] Successfully calculated growth metric for assessment ${assessmentId}`);
      } catch (growthMetricErr) {
        console.error(`[GROWTH-METRIC] Error calculating growth metric for assessment ${assessmentId}:`, growthMetricErr?.message || growthMetricErr);
        if (growthMetricErr?.stack) console.error('[GROWTH-METRIC] Stack:', growthMetricErr.stack);
        // Non-critical: continue even if growth metric calculation fails
      }

      // Lexile estimation (English only, IRT) - may be redundant with new system but keeping for compatibility
      try {
        await computeAndSaveEstimatedLexile(assessmentId);
      } catch (lexileErr) {
        console.error('Lexile estimation failed (non-critical):', lexileErr);
      }

      // Generate AI archetype for the student
      try {
        await generateAndSaveArchetype(assessmentId, studentId, studentGradeName);
      } catch (archetypeError) {
        console.error('Failed to generate archetype (non-critical):', archetypeError);
      }

      // Update assignment_students if this is an assignment-based assessment
      const assignmentResult3 = await executeQuery(
        'SELECT assignment_id FROM assessments WHERE id = ?',
        [assessmentId]
      );
      if (assignmentResult3.length > 0 && assignmentResult3[0].assignment_id) {
        const assignmentId = assignmentResult3[0].assignment_id;
        
        // Check if assignment_students record exists
        const existingRecord = await executeQuery(
          'SELECT id FROM assignment_students WHERE assignment_id = ? AND student_id = ?',
          [assignmentId, studentId]
        );
        
        if (existingRecord.length > 0) {
          // Update existing record
          await executeQuery(
            'UPDATE assignment_students SET is_completed = 1, completed_at = NOW() WHERE assignment_id = ? AND student_id = ?',
            [assignmentId, studentId]
          );
        } else {
          // Create new record for grade-level assignments
          await executeQuery(
            'INSERT INTO assignment_students (assignment_id, student_id, is_completed, completed_at) VALUES (?, ?, 1, NOW())',
            [assignmentId, studentId]
          );
        }
      }

      // Clean up session (only for Adaptive mode)
      if (sessionId && assessment.assessment_mode === 'Adaptive') {
        activeSessions.delete(sessionId);
      }

      return res.json({
        completed: true,
        isCorrect,
        assessmentId: assessmentId,
        message: `Assessment completed! Time limit reached. Your Growth Metric score is ${ritScore}`
      });
    }

    // Check if assessment is complete (dynamic question count)
    if (session.questionCount >= session.maxQuestions) {
      const duration = Math.round((Date.now() - session.startTime) / 60000); // minutes

      // Calculate correct answers count
      const correctAnswersResult = await executeQuery(
        'SELECT COUNT(*) as correct_count FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
        [assessmentId]
      );
      const correctAnswers = correctAnswersResult[0].correct_count;

      let ritScore;
      
      // For Standard mode: Use corrected formula based on accuracy and correct question difficulty
      if (assessment.assessment_mode === 'Standard') {
        const totalResponses = session.questionCount;
        const accuracy = totalResponses > 0 ? correctAnswers / totalResponses : 0;
        
        // Calculate average difficulty of CORRECT questions only
        const avgCorrectResult = await executeQuery(
          'SELECT AVG(question_difficulty) as avg_correct_difficulty FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
          [assessmentId]
        );
        const avgCorrectDifficulty = avgCorrectResult[0].avg_correct_difficulty || 0;
        
        // Apply corrected Standard mode formula:
        // FinalScore = (AvgDifficultyOfCorrectQuestions × Accuracy) + (100 × (1 - Accuracy))
        ritScore = Math.round((avgCorrectDifficulty * accuracy) + (100 * (1 - accuracy)));
        
        console.log(`[DYNAMIC-SCORE-Standard] Assessment ${assessmentId}: avgCorrect=${avgCorrectDifficulty}, accuracy=${accuracy}, score=${ritScore}`);
      } else {
        // For Adaptive mode: Use average difficulty of all attempted questions
        const avgResult = await executeQuery(
          'SELECT AVG(question_difficulty) as avg_difficulty FROM assessment_responses WHERE assessment_id = ?',
          [assessmentId]
        );
        ritScore = Math.round(avgResult[0].avg_difficulty || question.difficulty_level);
        console.log(`[DYNAMIC-SCORE-Adaptive] Assessment ${assessmentId}: avgDifficulty=${avgResult[0].avg_difficulty}, score=${ritScore}`);
      }

      // Update assessment with legacy RIT (will be blended with Rasch when growth metric runs)
      await executeQuery(
        'UPDATE assessments SET rit_score = ?, correct_answers = ?, duration_minutes = ? WHERE id = ?',
        [ritScore, correctAnswers, duration, assessmentId]
      );

      // Calculate and save advanced growth metric (includes Rasch + DOK + competency + Lexile)
      // This will also update rit_score using the blended RIT formula.
      try {
        console.log(`[GROWTH-METRIC] Calculating advanced growth metric (dynamic completion) for assessment ${assessmentId}`);
        await calculateAssessmentGrowthMetric(executeQuery, assessmentId);
        console.log(`[GROWTH-METRIC] Successfully calculated growth metric for assessment ${assessmentId}`);
      } catch (growthMetricErr) {
        console.error(`[GROWTH-METRIC] Error calculating growth metric for assessment ${assessmentId}:`, growthMetricErr?.message || growthMetricErr);
        if (growthMetricErr?.stack) console.error('[GROWTH-METRIC] Stack:', growthMetricErr.stack);
        // Non-critical: if this fails, rit_score remains the legacy value
      }

      // Lexile estimation (English only, IRT)
      try {
        await computeAndSaveEstimatedLexile(assessmentId);
      } catch (lexileErr) {
        console.error('Lexile estimation failed (non-critical):', lexileErr);
      }

      // Generate AI archetype for the student
      console.log(`[ARCHETYPE] Starting archetype generation for assessment ${assessmentId}, student ${studentId}`);
      try {
        const archetypeResult = await generateAndSaveArchetype(assessmentId, studentId, studentGradeName);
        console.log(`[ARCHETYPE] Result:`, archetypeResult);
      } catch (archetypeError) {
        console.error('[ARCHETYPE] Failed to generate archetype:', archetypeError);
      }

      // Update assignment_students if this is an assignment-based assessment (both Standard and Adaptive)
      const assignmentResult4 = await executeQuery(
        'SELECT assignment_id FROM assessments WHERE id = ?',
        [assessmentId]
      );
      if (assignmentResult4.length > 0 && assignmentResult4[0].assignment_id) {
        const assignmentId = assignmentResult4[0].assignment_id;
        
        // Check if assignment_students record exists
        const existingRecord = await executeQuery(
          'SELECT id FROM assignment_students WHERE assignment_id = ? AND student_id = ?',
          [assignmentId, studentId]
        );
        
        if (existingRecord.length > 0) {
          // Update existing record
          await executeQuery(
            'UPDATE assignment_students SET is_completed = 1, completed_at = NOW() WHERE assignment_id = ? AND student_id = ?',
            [assignmentId, studentId]
          );
        } else {
          // Create new record for grade-level assignments
          await executeQuery(
            'INSERT INTO assignment_students (assignment_id, student_id, is_completed, completed_at) VALUES (?, ?, 1, NOW())',
            [assignmentId, studentId]
          );
        }
      }

      // Clean up session (only for Adaptive mode)
      if (sessionId && assessment.assessment_mode === 'Adaptive') {
        activeSessions.delete(sessionId);
      }

      // Re-fetch final blended score for response message (may differ from legacy RIT)
      const finalScoreResult2 = await executeQuery('SELECT rit_score FROM assessments WHERE id = ?', [assessmentId]);
      const displayScore2 = finalScoreResult2[0]?.rit_score ?? ritScore;

      return res.json({
        completed: true,
        isCorrect,
        assessmentId: assessmentId,
        message: `Assessment completed! Your Growth Metric score is ${displayScore2}`
      });
    }

    // For Standard mode, check if all questions are answered
    console.log(`[STANDARD-CHECK] Mode: ${assessment.assessment_mode}, Assessment: ${assessmentId}`);
    if (assessment.assessment_mode === 'Standard') {
      // Count total responses for this assessment
      const responseCount = await executeQuery(
        'SELECT COUNT(*) as count FROM assessment_responses WHERE assessment_id = ?',
        [assessmentId]
      );
      
      const totalResponses = responseCount[0].count;
      
      console.log(`[STANDARD-CHECK] Responses: ${totalResponses}, Required: ${assessment.total_questions}`);
      
      // Check if all questions are answered
      if (totalResponses >= assessment.total_questions) {
        console.log(`[STANDARD-CHECK] Assessment ${assessmentId} COMPLETE! Triggering archetype generation...`);
        // Calculate final score and mark as complete
        const startTime = assessment.created_at ? new Date(assessment.created_at).getTime() : Date.now();
        const duration = Math.round((Date.now() - startTime) / 60000);
        
        // Calculate correct answers count
        const correctAnswersResult = await executeQuery(
          'SELECT COUNT(*) as correct_count FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
          [assessmentId]
        );
        const correctAnswers = correctAnswersResult[0].correct_count;
        
        // Calculate accuracy
        const accuracy = correctAnswers / totalResponses;
        
        // For Standard mode: Calculate average difficulty of CORRECT questions only
        const avgCorrectResult = await executeQuery(
          'SELECT AVG(question_difficulty) as avg_correct_difficulty FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
          [assessmentId]
        );
        const avgCorrectDifficulty = avgCorrectResult[0].avg_correct_difficulty || 0;
        
        // Apply corrected Standard mode formula:
        // FinalScore = (AvgDifficultyOfCorrectQuestions × Accuracy) + (100 × (1 - Accuracy))
        const ritScore = Math.round((avgCorrectDifficulty * accuracy) + (100 * (1 - accuracy)));
        
        console.log(`[STANDARD-SCORE] Assessment ${assessmentId}: avgCorrect=${avgCorrectDifficulty}, accuracy=${accuracy}, score=${ritScore}`);
        
        // Update assessment with legacy RIT (will be overwritten by Rasch composite when growth metric runs)
        await executeQuery(
          'UPDATE assessments SET rit_score = ?, correct_answers = ?, duration_minutes = ? WHERE id = ?',
          [ritScore, correctAnswers, duration, assessmentId]
        );

        // Calculate and save Rasch-based growth metric; also updates rit_score to composite for display
        try {
          console.log(`[GROWTH-METRIC] Calculating Rasch growth metric for Standard assessment ${assessmentId}`);
          await calculateAssessmentGrowthMetric(executeQuery, assessmentId);
          console.log(`[GROWTH-METRIC] Successfully calculated growth metric for assessment ${assessmentId}`);
        } catch (growthMetricErr) {
          console.error(`[GROWTH-METRIC] Error calculating growth metric for assessment ${assessmentId}:`, growthMetricErr?.message || growthMetricErr);
          if (growthMetricErr?.stack) console.error('[GROWTH-METRIC] Stack:', growthMetricErr.stack);
          // Non-critical: rit_score remains legacy value if this fails
        }

        // Lexile estimation (English only, IRT)
        try {
          await computeAndSaveEstimatedLexile(assessmentId);
        } catch (lexileErr) {
          console.error('Lexile estimation failed (non-critical):', lexileErr);
        }

        // Generate AI archetype for the student
        console.log(`[ARCHETYPE] Starting archetype generation for assessment ${assessmentId}, student ${studentId}`);
        try {
          const archetypeResult = await generateAndSaveArchetype(assessmentId, studentId, studentGradeName);
          console.log(`[ARCHETYPE] Result:`, archetypeResult);
        } catch (archetypeError) {
          console.error('[ARCHETYPE] Failed to generate archetype:', archetypeError);
        }
        
        // Update assignment_students if this is an assignment-based assessment
        const assignmentResult5 = await executeQuery(
          'SELECT assignment_id FROM assessments WHERE id = ?',
          [assessmentId]
        );
        if (assignmentResult5.length > 0 && assignmentResult5[0].assignment_id) {
          const assignmentId = assignmentResult5[0].assignment_id;
          
          // Check if assignment_students record exists
          const existingRecord = await executeQuery(
            'SELECT id FROM assignment_students WHERE assignment_id = ? AND student_id = ?',
            [assignmentId, studentId]
          );
          
          if (existingRecord.length > 0) {
            // Update existing record
            await executeQuery(
              'UPDATE assignment_students SET is_completed = 1, completed_at = NOW() WHERE assignment_id = ? AND student_id = ?',
              [assignmentId, studentId]
            );
          } else {
            // Create new record for grade-level assignments
            await executeQuery(
              'INSERT INTO assignment_students (assignment_id, student_id, is_completed, completed_at) VALUES (?, ?, 1, NOW())',
              [assignmentId, studentId]
            );
          }
        }
        
        const finalScoreResult = await executeQuery('SELECT rit_score FROM assessments WHERE id = ?', [assessmentId]);
        const displayScore = finalScoreResult[0]?.rit_score ?? ritScore;
        return res.json({
          completed: true,
          isCorrect,
          assessmentId: assessmentId,
          message: `Assessment completed! Your Growth Metric score is ${displayScore}`
        });
      }
      
      // Not all questions answered yet
      return res.json({
        completed: false,
        isCorrect,
        assessmentId: assessmentId
      });
    }

    // For Adaptive mode, find next question using adaptive algorithm
    console.log(`Question ${session.questionCount}: Difficulty ${question.difficulty_level}, Correct: ${isCorrect}`);
    const nextQuestion = await findClosestQuestion(question.difficulty_level, isCorrect, session.subjectId, assessmentId, studentGradeId, session.usedQuestions);
    console.log(`Next question difficulty: ${nextQuestion?.difficulty_level}`);

    if (!nextQuestion) {
      // No more questions available, complete the assessment
      const duration = Math.round((Date.now() - session.startTime) / 60000);

      // Calculate average difficulty across all attempted questions in this assessment
      const avgResult = await executeQuery(
        'SELECT AVG(question_difficulty) as avg_difficulty FROM assessment_responses WHERE assessment_id = ?',
        [assessmentId]
      );
      const ritScore = Math.round(avgResult[0].avg_difficulty || question.difficulty_level);

      // Calculate correct answers count
      const correctAnswersResult = await executeQuery(
        'SELECT COUNT(*) as correct_count FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
        [assessmentId]
      );
      const correctAnswers = correctAnswersResult[0].correct_count;

      // Update assessment with legacy RIT score
      await executeQuery(
        'UPDATE assessments SET rit_score = ?, correct_answers = ?, duration_minutes = ? WHERE id = ?',
        [ritScore, correctAnswers, duration, assessmentId]
      );

      // Calculate and save advanced growth metric (includes all components)
      try {
        console.log(`[GROWTH-METRIC] Calculating advanced growth metric for assessment ${assessmentId}`);
        await calculateAssessmentGrowthMetric(executeQuery, assessmentId);
        console.log(`[GROWTH-METRIC] Successfully calculated growth metric for assessment ${assessmentId}`);
      } catch (growthMetricErr) {
        console.error(`[GROWTH-METRIC] Error calculating growth metric for assessment ${assessmentId}:`, growthMetricErr?.message || growthMetricErr);
        if (growthMetricErr?.stack) console.error('[GROWTH-METRIC] Stack:', growthMetricErr.stack);
        // Non-critical: continue even if growth metric calculation fails
      }

      // Lexile estimation (English only, IRT) - may be redundant with new system but keeping for compatibility
      try {
        await computeAndSaveEstimatedLexile(assessmentId);
      } catch (lexileErr) {
        console.error('Lexile estimation failed (non-critical):', lexileErr);
      }

      // Generate AI archetype for the student
      try {
        await generateAndSaveArchetype(assessmentId, studentId, studentGradeName);
        console.log(`[ARCHETYPE] Archetype generation successful for assessment ${assessmentId}, student ${studentId}`);
      } catch (archetypeError) {
        console.error('[ARCHETYPE] Failed to generate archetype (non-critical):', archetypeError);
        console.error(`[ARCHETYPE] Archetype generation failed for assessment ${assessmentId}, student ${studentId}`);
      }

      // Update assignment_students if this is an assignment-based assessment
      const assignmentResult2 = await executeQuery(
        'SELECT assignment_id FROM assessments WHERE id = ?',
        [assessmentId]
      );
      if (assignmentResult2.length > 0 && assignmentResult2[0].assignment_id) {
        const assignmentId = assignmentResult2[0].assignment_id;
        // ...
        
        // Check if assignment_students record exists
        const existingRecord = await executeQuery(
          'SELECT id FROM assignment_students WHERE assignment_id = ? AND student_id = ?',
          [assignmentId, studentId]
        );
        
        if (existingRecord.length > 0) {
          // Update existing record
          await executeQuery(
            'UPDATE assignment_students SET is_completed = 1, completed_at = NOW() WHERE assignment_id = ? AND student_id = ?',
            [assignmentId, studentId]
          );
        } else {
          // Create new record for grade-level assignments
          await executeQuery(
            'INSERT INTO assignment_students (assignment_id, student_id, is_completed, completed_at) VALUES (?, ?, 1, NOW())',
            [assignmentId, studentId]
          );
        }
      }

      // Clean up session (only for Adaptive mode)
      if (sessionId && assessment.assessment_mode === 'Adaptive') {
        activeSessions.delete(sessionId);
      }

      return res.json({
        completed: true,
        isCorrect,
        assessmentId: assessmentId,
        message: `Assessment completed! No more questions available. Your Growth Metric score is ${ritScore}`
      });
    }

    res.json({
      completed: false,
      isCorrect,
      currentRIT: session.currentRIT,
      question: {
        id: nextQuestion.id,
        text: nextQuestion.question_text,
        options: (() => {
          if (typeof nextQuestion.options === 'string') {
            try {
              return JSON.parse(nextQuestion.options);
            } catch (parseError) {
              console.error('Error parsing options JSON:', parseError);
              return [];
            }
          }
          return nextQuestion.options;
        })(),
        questionType: nextQuestion.question_type || 'MCQ',
        questionMetadata: (() => {
          if (!nextQuestion.question_metadata) return null;
          try {
            return typeof nextQuestion.question_metadata === 'string' 
              ? JSON.parse(nextQuestion.question_metadata) 
              : nextQuestion.question_metadata;
          } catch (e) {
            console.error('Error parsing question_metadata for next question:', e);
            return null;
          }
        })(),
        questionNumber: session.questionCount + 1,
        totalQuestions: session.maxQuestions
      }
    });
  } catch (error) {
    console.error('Error submitting answer:', error);
    res.status(500).json({
      error: 'Failed to submit answer',
      code: 'SUBMIT_ANSWER_ERROR'
    });
  }
};

// Get assessment results by subject
export const getResultsBySubject = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const studentId = req.user.id;

    const results = await executeQuery(`
      SELECT 
        a.id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        s.name as subject_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      WHERE a.student_id = ? AND a.subject_id = ? AND a.rit_score IS NOT NULL
      ORDER BY a.year DESC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END,
        a.date_taken DESC
    `, [studentId, subjectId]);

    res.json(results);
  } catch (error) {
    console.error('Error fetching results:', error);
    res.status(500).json({
      error: 'Failed to fetch results',
      code: 'FETCH_RESULTS_ERROR'
    });
  }
};

// Get detailed assessment results
export const getAssessmentResults = async (req, res) => {
  try {
    const { assessmentId } = req.params;
    const studentId = req.user.id;

    // Get current assessment details with student name
    const currentAssessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        a.assessment_mode,
        s.name as subject_name,
        u.first_name,
        u.last_name,
        u.username,
        a.archetype,
        a.archetype_description
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ? AND a.student_id = ? AND a.rit_score IS NOT NULL
    `, [assessmentId, studentId]);

    if (currentAssessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessment = currentAssessment[0];

    // Get previous Growth Metric score (most recent completed assessment for same subject and student)
    console.log(`Looking for previous assessment for student ${studentId}, subject ${assessment.subject_id}, excluding assessment ${assessmentId}`);
    
    const previousAssessment = await executeQuery(`
      SELECT rit_score, date_taken, assessment_period, year
      FROM assessments 
      WHERE student_id = ? 
      AND subject_id = ? 
      AND id != ? 
      AND rit_score IS NOT NULL
      ORDER BY year DESC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END DESC,
        date_taken DESC 
      LIMIT 1
    `, [studentId, assessment.subject_id, assessmentId]);
    
    console.log(`Previous assessment found:`, previousAssessment);

    // Get assessment mode and assignment info for option shuffling
    const assessmentInfo = await executeQuery(`
      SELECT assessment_mode, assignment_id 
      FROM assessments 
      WHERE id = ?
    `, [assessmentId]);
    
    const isStandardMode = assessmentInfo.length > 0 && assessmentInfo[0].assessment_mode === 'Standard';
    const assignmentId = assessmentInfo.length > 0 ? assessmentInfo[0].assignment_id : null;
    
    // Get option sequence if Standard mode
    let optionSequence = 'fixed';
    if (isStandardMode && assignmentId) {
      const assignmentInfo = await executeQuery(
        'SELECT option_sequence FROM assignments WHERE id = ?',
        [assignmentId]
      );
      if (assignmentInfo.length > 0) {
        optionSequence = assignmentInfo[0].option_sequence || 'fixed';
      }
    }

    // Get detailed response data including AI grading results and competency name for standards table
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.options,
        ar.selected_option_index,
        q.correct_option_index,
        q.question_type,
        q.question_metadata,
        ar.ai_grading_result,
        q.id as question_id,
        q.feedback_correct,
        q.feedback_incorrect,
        q.dok_level,
        q.standard,
        c.name as competency_name,
        c.code as competency_code
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      LEFT JOIN (
        SELECT qc.question_id, qc.competency_id
        FROM questions_competencies qc
        INNER JOIN (SELECT question_id, MIN(id) as min_id FROM questions_competencies GROUP BY question_id) first ON qc.question_id = first.question_id AND qc.id = first.min_id
      ) qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Calculate statistics
    const totalQuestions = assessment.total_questions;
    const correctAnswers = assessment.correct_answers;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const previousRIT = previousAssessment.length > 0 ? previousAssessment[0].rit_score : null;
    const currentRIT = assessment.rit_score;

    // Format responses for frontend
    const formattedResponses = responses.map(response => {
      // Parse AI grading result if available
      let aiGradingResult = null;
      if (response.ai_grading_result) {
        try {
          aiGradingResult = typeof response.ai_grading_result === 'string' 
            ? JSON.parse(response.ai_grading_result) 
            : response.ai_grading_result;
        } catch (e) {
          console.error('Error parsing AI grading result:', e);
        }
      }
      
      // Parse options
      let options = [];
      if (typeof response.options === 'string') {
        try {
          options = JSON.parse(response.options);
        } catch (parseError) {
          options = [];
        }
      } else {
        options = response.options || [];
      }
      
      // Parse question metadata
      let questionMetadata = null;
      if (response.question_metadata) {
        try {
          questionMetadata = typeof response.question_metadata === 'string' 
            ? JSON.parse(response.question_metadata) 
            : response.question_metadata;
        } catch (e) {
          console.error('Error parsing question_metadata:', e);
        }
      }
      
      // Parse selected answer based on question type
      let parsedSelectedAnswer = response.selected_option_index;
      let formattedSelectedAnswer = 'N/A';
      let formattedCorrectAnswer = 'N/A';
      
      try {
        // Try to parse as JSON first (for array-based answers)
        if (typeof response.selected_option_index === 'string' && 
            (response.selected_option_index.startsWith('[') || response.selected_option_index.startsWith('{'))) {
          parsedSelectedAnswer = JSON.parse(response.selected_option_index);
        }
      } catch (e) {
        // Not JSON, use as-is
        parsedSelectedAnswer = response.selected_option_index;
      }
      
      // Format answer display based on question type
      if (response.question_type === 'Matching') {
        // For Matching: selectedAnswer is array of right indices [0, 1, 2]
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.leftItems && questionMetadata?.rightItems) {
          const pairs = parsedSelectedAnswer.map((rightIdx, leftIdx) => {
            const numRightIdx = Number(rightIdx);
            if (isNaN(numRightIdx) || numRightIdx < 0 || numRightIdx >= questionMetadata.rightItems.length) {
              return 'N/A';
            }
            const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
            const rightItem = questionMetadata.rightItems[numRightIdx] || 'N/A';
            return `${leftItem} → ${rightItem}`;
          });
          formattedSelectedAnswer = pairs.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        // Format correct answer
        if (questionMetadata?.leftItems && questionMetadata?.rightItems) {
          let correctPairs = [];
          if (response.correct_option_index) {
            try {
              const correctAnswerData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              
              if (Array.isArray(correctAnswerData)) {
                // Format: [{left: 0, right: 1}, {left: 1, right: 0}]
                correctPairs = correctAnswerData.map((pair) => {
                  const leftItem = questionMetadata.leftItems[pair.left] || 'N/A';
                  const rightItem = questionMetadata.rightItems[pair.right] || 'N/A';
                  return `${leftItem} → ${rightItem}`;
                });
              } else if (typeof correctAnswerData === 'string' && correctAnswerData.includes('-')) {
                // Format: "0-1,1-0" (left-right pairs)
                const pairs = correctAnswerData.split(',').map((pair) => {
                  const [leftIdx, rightIdx] = pair.split('-').map(Number);
                  const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
                  const rightItem = questionMetadata.rightItems[rightIdx] || 'N/A';
                  return `${leftItem} → ${rightItem}`;
                });
                correctPairs = pairs;
              }
            } catch (e) {
              console.error('Error parsing correct answer for Matching:', e);
            }
          }
          if (correctPairs.length > 0) {
            formattedCorrectAnswer = correctPairs.join(', ');
          }
        }
      } else if (response.question_type === 'FillInBlank') {
        // For FillInBlank: selectedAnswer is array of option indices for each blank [0, 1]
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.blanks) {
          const answers = parsedSelectedAnswer.map((optionIdx, blankIdx) => {
            const numOptionIdx = Number(optionIdx);
            const blank = questionMetadata.blanks[blankIdx];
            if (blank && blank.options && !isNaN(numOptionIdx) && numOptionIdx >= 0 && numOptionIdx < blank.options.length) {
              return blank.options[numOptionIdx];
            }
            return 'N/A';
          });
          formattedSelectedAnswer = answers.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        // Format correct answer
        if (questionMetadata?.blanks) {
          try {
            let correctIndices = [];
            if (response.correct_option_index) {
              const correctData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              correctIndices = Array.isArray(correctData) ? correctData : [correctData];
            }
            
            const correctAnswers = correctIndices.map((optionIdx, blankIdx) => {
              const blank = questionMetadata.blanks[blankIdx];
              if (blank && blank.options && blank.options[optionIdx]) {
                return blank.options[optionIdx];
              }
              return 'N/A';
            });
            if (correctAnswers.length > 0) {
              formattedCorrectAnswer = correctAnswers.join(', ');
            }
          } catch (e) {
            console.error('Error parsing correct answer for FillInBlank:', e);
          }
        }
      } else if (response.question_type === 'MultipleSelect') {
        // For MultipleSelect: selectedAnswer is array of selected option indices [0, 2]
        if (Array.isArray(parsedSelectedAnswer) && options.length > 0) {
          const selectedOptions = parsedSelectedAnswer
            .map((idx) => options[idx])
            .filter((opt) => opt !== undefined)
            .join(', ');
          formattedSelectedAnswer = selectedOptions || 'N/A';
        }
        
        // Format correct answer
        try {
          let correctIndices = [];
          if (response.correct_option_index) {
            const correctData = typeof response.correct_option_index === 'string' 
              ? JSON.parse(response.correct_option_index) 
              : response.correct_option_index;
            correctIndices = Array.isArray(correctData) ? correctData : [correctData];
          }
          
          if (correctIndices.length > 0 && options.length > 0) {
            const correctOptions = correctIndices
              .map((idx) => options[idx])
              .filter((opt) => opt !== undefined)
              .join(', ');
            formattedCorrectAnswer = correctOptions || 'N/A';
          }
        } catch (e) {
          console.error('Error parsing correct answer for MultipleSelect:', e);
        }
      } else if (response.question_type === 'TrueFalse') {
        // For TrueFalse: selectedAnswer is 0 or 1 (or "true"/"false")
        // In Standard mode with random options, we need to re-shuffle to get the correct text
        let displayOptions = options;
        let displayCorrectIndex = response.correct_option_index;
        
        if (isStandardMode && optionSequence === 'random' && options.length > 0) {
          // Re-shuffle options using the same seed
          const seed = assignmentId * 1000000 + response.question_id * 1000 + studentId;
          const optionsWithIndex = options.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          displayOptions = shuffled.map((item) => item.opt);
          displayCorrectIndex = shuffled.findIndex(item => item.originalIdx === response.correct_option_index);
        }
        
        // Use the (potentially shuffled) options array to get the text value
        if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined && displayOptions.length >= 2) {
          formattedSelectedAnswer = displayOptions[Number(parsedSelectedAnswer)] || 'N/A';
        } else if (parsedSelectedAnswer === 0 || parsedSelectedAnswer === '0' || parsedSelectedAnswer === 'false') {
          formattedSelectedAnswer = 'False';
        } else if (parsedSelectedAnswer === 1 || parsedSelectedAnswer === '1' || parsedSelectedAnswer === 'true') {
          formattedSelectedAnswer = 'True';
        }
        
        // Format correct answer
        if (displayCorrectIndex !== null && displayCorrectIndex !== undefined && displayOptions.length >= 2) {
          formattedCorrectAnswer = displayOptions[Number(displayCorrectIndex)] || 'N/A';
        } else if (response.correct_option_index === 0 || response.correct_option_index === '0' || response.correct_option_index === 'false') {
          formattedCorrectAnswer = 'False';
        } else if (response.correct_option_index === 1 || response.correct_option_index === '1' || response.correct_option_index === 'true') {
          formattedCorrectAnswer = 'True';
        }
      } else if (response.question_type === 'ShortAnswer' || response.question_type === 'Essay') {
        // For ShortAnswer and Essay: selected_option_index contains the text answer directly
        if (response.selected_option_index && typeof response.selected_option_index === 'string') {
          formattedSelectedAnswer = response.selected_option_index.trim();
        } else if (parsedSelectedAnswer && typeof parsedSelectedAnswer === 'string') {
          formattedSelectedAnswer = parsedSelectedAnswer.trim();
        } else {
          formattedSelectedAnswer = 'N/A';
        }
        
        // For ShortAnswer/Essay, there's typically no "correct answer" to display
        // The correctness is determined by AI grading
        formattedCorrectAnswer = 'N/A';
      } else {
        // For MCQ and other types: use options array
        // If Standard mode with random options, re-shuffle to get the same order for display
        let displayOptions = options;
        let displayCorrectIndex = response.correct_option_index;
        
        if (isStandardMode && optionSequence === 'random' && options.length > 0) {
          // Re-shuffle options using the same seed
          const seed = assignmentId * 1000000 + response.question_id * 1000 + studentId;
          const optionsWithIndex = options.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          displayOptions = shuffled.map((item) => item.opt);
          // Find the shuffled position of the original correct index
          displayCorrectIndex = shuffled.findIndex(item => item.originalIdx === response.correct_option_index);
        }
        
        // Format selected answer
        if (displayOptions.length > 0 && parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = displayOptions[Number(parsedSelectedAnswer)] || 'N/A';
        }
        
        // Format correct answer
        if (displayOptions.length > 0 && displayCorrectIndex !== null && displayCorrectIndex !== undefined) {
          formattedCorrectAnswer = displayOptions[Number(displayCorrectIndex)] || 'N/A';
        }
      }
      
      return {
        questionNumber: response.question_order,
        isCorrect: response.is_correct,
        difficulty: response.question_difficulty,
        questionText: response.question_text,
        questionType: response.question_type,
        options: options,
        questionMetadata: questionMetadata,
        selectedAnswer: parsedSelectedAnswer, // Keep raw value for reference
        formattedSelectedAnswer: formattedSelectedAnswer, // Formatted for display
        correctAnswer: response.correct_option_index, // Keep raw value for reference
        formattedCorrectAnswer: formattedCorrectAnswer, // Formatted for display
        aiGradingResult: aiGradingResult,
        feedbackCorrect: response.feedback_correct,
        feedbackIncorrect: response.feedback_incorrect,
        dokLevel: response.dok_level != null ? response.dok_level : undefined,
        standard: response.standard || undefined,
        competencyName: response.competency_name || undefined,
        competencyCode: response.competency_code || undefined
      };
    });

    // Create difficulty progression data for the graph
    const difficultyProgression = responses.map(response => ({
      questionNumber: response.question_order,
      difficulty: response.question_difficulty,
      isCorrect: response.is_correct
    }));

    const standardsLevelPerformance = await getStandardsLevelPerformance(assessmentId);

    res.json({
      assessment: {
        id: assessment.id,
        subjectId: assessment.subject_id,
        subjectName: assessment.subject_name,
        period: assessment.assessment_period,
        year: assessment.year,
        dateTaken: assessment.date_taken,
        duration: assessment.duration_minutes,
        mode: assessment.assessment_mode || 'Adaptive',
        purpose: assessment.purpose || 'EXAM',
        archetype: assessment.archetype,
        archetypeDescription: assessment.archetype_description
      },
      statistics: {
        totalQuestions,
        correctAnswers,
        incorrectAnswers,
        previousRIT,
        currentRIT,
        accuracy: Math.round((correctAnswers / totalQuestions) * 100),
        estimatedLexile: assessment.estimated_lexile != null ? assessment.estimated_lexile : undefined,
        estimatedLexileLow: assessment.estimated_lexile_low != null ? assessment.estimated_lexile_low : undefined,
        estimatedLexileHigh: assessment.estimated_lexile_high != null ? assessment.estimated_lexile_high : undefined
      },
      responses: formattedResponses,
      difficultyProgression: difficultyProgression,
      standardsLevelPerformance,
      previousAssessment: previousAssessment.length > 0 ? {
        ritScore: previousAssessment[0].rit_score,
        dateTaken: previousAssessment[0].date_taken,
        period: previousAssessment[0].assessment_period,
        year: previousAssessment[0].year
      } : null
    });

  } catch (error) {
    console.error('Error fetching assessment results:', error);
    res.status(500).json({
      error: 'Failed to fetch assessment results',
      code: 'FETCH_RESULTS_ERROR'
    });
  }
};

// Get latest assessment details for a subject
export const getLatestAssessmentDetails = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const studentId = req.user.id;

    // Get the latest completed assessment for this subject
    const latestAssessment = await executeQuery(`
      SELECT id, assessment_period, rit_score, correct_answers, total_questions,
             date_taken, duration_minutes, year
      FROM assessments 
      WHERE student_id = ? AND subject_id = ? AND rit_score IS NOT NULL
      ORDER BY id DESC 
      LIMIT 1
    `, [studentId, subjectId]);

    if (latestAssessment.length === 0) {
      return res.status(404).json({
        error: 'No completed assessments found for this subject',
        code: 'NO_ASSESSMENTS_FOUND'
      });
    }

    // Get the assessment ID and call the detailed results function
    const assessmentId = latestAssessment[0].id;
    console.log('Latest assessment found:', {
      assessmentId,
      subjectId,
      studentId,
      latestAssessment: latestAssessment[0]
    });
    
    // Get detailed assessment results using existing logic
    const currentAssessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        a.assessment_mode,
        s.name as subject_name,
        a.archetype,
        a.archetype_description
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      WHERE a.id = ? AND a.student_id = ? AND a.rit_score IS NOT NULL
    `, [assessmentId, studentId]);

    const assessment = currentAssessment[0];

    // Get previous Growth Metric score
    console.log(`Looking for previous assessment for student ${studentId}, subject ${assessment.subject_id}, excluding assessment ${assessmentId}`);
    
    const previousAssessment = await executeQuery(`
      SELECT rit_score, date_taken, assessment_period, year
      FROM assessments 
      WHERE student_id = ? 
      AND subject_id = ? 
      AND id != ? 
      AND rit_score IS NOT NULL
      ORDER BY year DESC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END DESC,
        date_taken DESC 
      LIMIT 1
    `, [studentId, assessment.subject_id, assessmentId]);
    
    console.log(`Previous assessment found:`, previousAssessment);

    // Get assessment mode and assignment info for option shuffling
    const assessmentInfo2 = await executeQuery(`
      SELECT assessment_mode, assignment_id 
      FROM assessments 
      WHERE id = ?
    `, [assessmentId]);
    
    const isStandardMode2 = assessmentInfo2.length > 0 && assessmentInfo2[0].assessment_mode === 'Standard';
    const assignmentId2 = assessmentInfo2.length > 0 ? assessmentInfo2[0].assignment_id : null;
    
    // Get option sequence if Standard mode
    let optionSequence2 = 'fixed';
    if (isStandardMode2 && assignmentId2) {
      const assignmentInfo2 = await executeQuery(
        'SELECT option_sequence FROM assignments WHERE id = ?',
        [assignmentId2]
      );
      if (assignmentInfo2.length > 0) {
        optionSequence2 = assignmentInfo2[0].option_sequence || 'fixed';
      }
    }

    // Get detailed response data including AI grading results and competency name for standards table
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.options,
        ar.selected_option_index,
        q.correct_option_index,
        q.question_type,
        q.question_metadata,
        ar.ai_grading_result,
        q.id as question_id,
        q.feedback_correct,
        q.feedback_incorrect,
        q.dok_level,
        q.standard,
        c.name as competency_name,
        c.code as competency_code
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      LEFT JOIN (
        SELECT qc.question_id, qc.competency_id
        FROM questions_competencies qc
        INNER JOIN (SELECT question_id, MIN(id) as min_id FROM questions_competencies GROUP BY question_id) first ON qc.question_id = first.question_id AND qc.id = first.min_id
      ) qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Calculate statistics
    const totalQuestions = assessment.total_questions;
    const correctAnswers = assessment.correct_answers;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const previousRIT = previousAssessment.length > 0 ? previousAssessment[0].rit_score : null;
    const currentRIT = assessment.rit_score;

    // Format responses for frontend (reuse the same formatting logic from getAssessmentResults)
    const formattedResponses = responses.map(response => {
      // Parse AI grading result if available
      let aiGradingResult = null;
      if (response.ai_grading_result) {
        try {
          aiGradingResult = typeof response.ai_grading_result === 'string' 
            ? JSON.parse(response.ai_grading_result) 
            : response.ai_grading_result;
        } catch (e) {
          console.error('Error parsing AI grading result:', e);
        }
      }
      
      // Parse options
      let options = [];
      if (typeof response.options === 'string') {
        try {
          options = JSON.parse(response.options);
        } catch (parseError) {
          options = [];
        }
      } else {
        options = response.options || [];
      }
      
      // Parse question metadata
      let questionMetadata = null;
      if (response.question_metadata) {
        try {
          questionMetadata = typeof response.question_metadata === 'string' 
            ? JSON.parse(response.question_metadata) 
            : response.question_metadata;
        } catch (e) {
          console.error('Error parsing question_metadata:', e);
        }
      }
      
      // Parse selected answer based on question type
      let parsedSelectedAnswer = response.selected_option_index;
      let formattedSelectedAnswer = 'N/A';
      let formattedCorrectAnswer = 'N/A';
      
      // Parse selected answer - handle JSON strings for array-based answers
      if (response.selected_option_index !== null && response.selected_option_index !== undefined) {
        try {
          if (typeof response.selected_option_index === 'string') {
            // Try to parse as JSON (for MultipleSelect, FillInBlank, Matching)
            const trimmed = response.selected_option_index.trim();
            if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || 
                (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
              parsedSelectedAnswer = JSON.parse(response.selected_option_index);
            } else {
              // Not JSON, keep as string or try to convert to number
              parsedSelectedAnswer = response.selected_option_index;
            }
          } else if (typeof response.selected_option_index === 'number') {
            parsedSelectedAnswer = response.selected_option_index;
          }
        } catch (e) {
          // If parsing fails, use as-is
          parsedSelectedAnswer = response.selected_option_index;
        }
      }
      
      // Format answer display based on question type (same logic as getAssessmentResults)
      if (response.question_type === 'Matching') {
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.leftItems && questionMetadata?.rightItems) {
          const pairs = parsedSelectedAnswer.map((rightIdx, leftIdx) => {
            const numRightIdx = Number(rightIdx);
            if (isNaN(numRightIdx) || numRightIdx < 0 || numRightIdx >= questionMetadata.rightItems.length) {
              return 'N/A';
            }
            const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
            const rightItem = questionMetadata.rightItems[numRightIdx] || 'N/A';
            return `${leftItem} → ${rightItem}`;
          });
          formattedSelectedAnswer = pairs.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        if (questionMetadata?.leftItems && questionMetadata?.rightItems) {
          let correctPairs = [];
          if (response.correct_option_index) {
            try {
              const correctAnswerData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              
              if (Array.isArray(correctAnswerData)) {
                correctPairs = correctAnswerData.map((pair) => {
                  const leftItem = questionMetadata.leftItems[pair.left] || 'N/A';
                  const rightItem = questionMetadata.rightItems[pair.right] || 'N/A';
                  return `${leftItem} → ${rightItem}`;
                });
              } else if (typeof correctAnswerData === 'string' && correctAnswerData.includes('-')) {
                const pairs = correctAnswerData.split(',').map((pair) => {
                  const [leftIdx, rightIdx] = pair.split('-').map(Number);
                  const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
                  const rightItem = questionMetadata.rightItems[rightIdx] || 'N/A';
                  return `${leftItem} → ${rightItem}`;
                });
                correctPairs = pairs;
              }
            } catch (e) {
              console.error('Error parsing correct answer for Matching:', e);
            }
          }
          if (correctPairs.length > 0) {
            formattedCorrectAnswer = correctPairs.join(', ');
          }
        }
      } else if (response.question_type === 'FillInBlank') {
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.blanks) {
          const answers = parsedSelectedAnswer.map((optionIdx, blankIdx) => {
            const numOptionIdx = Number(optionIdx);
            const blank = questionMetadata.blanks[blankIdx];
            if (blank && blank.options && !isNaN(numOptionIdx) && numOptionIdx >= 0 && numOptionIdx < blank.options.length) {
              return blank.options[numOptionIdx];
            }
            return 'N/A';
          });
          formattedSelectedAnswer = answers.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        if (questionMetadata?.blanks) {
          try {
            let correctIndices = [];
            if (response.correct_option_index) {
              const correctData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              correctIndices = Array.isArray(correctData) ? correctData : [correctData];
            }
            
            const correctAnswers = correctIndices.map((optionIdx, blankIdx) => {
              const blank = questionMetadata.blanks[blankIdx];
              if (blank && blank.options && blank.options[optionIdx]) {
                return blank.options[optionIdx];
              }
              return 'N/A';
            });
            if (correctAnswers.length > 0) {
              formattedCorrectAnswer = correctAnswers.join(', ');
            }
          } catch (e) {
            console.error('Error parsing correct answer for FillInBlank:', e);
          }
        }
      } else if (response.question_type === 'MultipleSelect') {
        if (Array.isArray(parsedSelectedAnswer) && options.length > 0) {
          const selectedOptions = parsedSelectedAnswer
            .map((idx) => options[idx])
            .filter((opt) => opt !== undefined)
            .join(', ');
          formattedSelectedAnswer = selectedOptions || 'N/A';
        }
        
        try {
          let correctIndices = [];
          if (response.correct_option_index) {
            const correctData = typeof response.correct_option_index === 'string' 
              ? JSON.parse(response.correct_option_index) 
              : response.correct_option_index;
            correctIndices = Array.isArray(correctData) ? correctData : [correctData];
          }
          
          if (correctIndices.length > 0 && options.length > 0) {
            const correctOptions = correctIndices
              .map((idx) => options[idx])
              .filter((opt) => opt !== undefined)
              .join(', ');
            formattedCorrectAnswer = correctOptions || 'N/A';
          }
        } catch (e) {
          console.error('Error parsing correct answer for MultipleSelect:', e);
        }
      } else if (response.question_type === 'TrueFalse') {
        // For TrueFalse: selectedAnswer is 0 or 1 (or "true"/"false")
        // In Standard mode with random options, we need to re-shuffle to get the correct text
        let displayOptions = options;
        let displayCorrectIndex = response.correct_option_index;
        
        if (isStandardMode2 && optionSequence2 === 'random' && options.length > 0) {
          // Re-shuffle options using the same seed
          const seed = assignmentId2 * 1000000 + response.question_id * 1000 + studentId;
          const optionsWithIndex = options.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          displayOptions = shuffled.map((item) => item.opt);
          displayCorrectIndex = shuffled.findIndex(item => item.originalIdx === response.correct_option_index);
        }
        
        // Use the (potentially shuffled) options array to get the text value
        if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined && displayOptions.length >= 2) {
          formattedSelectedAnswer = displayOptions[Number(parsedSelectedAnswer)] || 'N/A';
        } else if (parsedSelectedAnswer === 0 || parsedSelectedAnswer === '0' || parsedSelectedAnswer === 'false') {
          formattedSelectedAnswer = 'False';
        } else if (parsedSelectedAnswer === 1 || parsedSelectedAnswer === '1' || parsedSelectedAnswer === 'true') {
          formattedSelectedAnswer = 'True';
        }
        
        // Format correct answer
        if (displayCorrectIndex !== null && displayCorrectIndex !== undefined && displayOptions.length >= 2) {
          formattedCorrectAnswer = displayOptions[Number(displayCorrectIndex)] || 'N/A';
        } else if (response.correct_option_index === 0 || response.correct_option_index === '0' || response.correct_option_index === 'false') {
          formattedCorrectAnswer = 'False';
        } else if (response.correct_option_index === 1 || response.correct_option_index === '1' || response.correct_option_index === 'true') {
          formattedCorrectAnswer = 'True';
        }
      } else if (response.question_type === 'ShortAnswer' || response.question_type === 'Essay') {
        // For ShortAnswer and Essay: selected_option_index contains the text answer directly
        if (response.selected_option_index && typeof response.selected_option_index === 'string') {
          formattedSelectedAnswer = response.selected_option_index.trim();
        } else if (parsedSelectedAnswer && typeof parsedSelectedAnswer === 'string') {
          formattedSelectedAnswer = parsedSelectedAnswer.trim();
        } else {
          formattedSelectedAnswer = 'N/A';
        }
        
        // For ShortAnswer/Essay, there's typically no "correct answer" to display
        // The correctness is determined by AI grading
        formattedCorrectAnswer = 'N/A';
      } else {
        // For MCQ and other types: use options array
        let displayOptions = options;
        let displayCorrectIndex = response.correct_option_index;
        
        if (isStandardMode2 && optionSequence2 === 'random' && options.length > 0) {
          const seed = assignmentId2 * 1000000 + response.question_id * 1000 + studentId;
          const optionsWithIndex = options.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          displayOptions = shuffled.map((item) => item.opt);
          displayCorrectIndex = shuffled.findIndex(item => item.originalIdx === response.correct_option_index);
        }
        
        if (displayOptions.length > 0 && parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = displayOptions[Number(parsedSelectedAnswer)] || 'N/A';
        }
        
        if (displayOptions.length > 0 && displayCorrectIndex !== null && displayCorrectIndex !== undefined) {
          formattedCorrectAnswer = displayOptions[Number(displayCorrectIndex)] || 'N/A';
        }
      }
      
      return {
        questionNumber: response.question_order,
        isCorrect: response.is_correct,
        difficulty: response.question_difficulty,
        questionText: response.question_text,
        questionType: response.question_type,
        options: options,
        questionMetadata: questionMetadata,
        selectedAnswer: parsedSelectedAnswer,
        formattedSelectedAnswer: formattedSelectedAnswer,
        correctAnswer: response.correct_option_index,
        formattedCorrectAnswer: formattedCorrectAnswer,
        aiGradingResult: aiGradingResult,
        feedbackCorrect: response.feedback_correct,
        feedbackIncorrect: response.feedback_incorrect,
        dokLevel: response.dok_level != null ? response.dok_level : undefined,
        standard: response.standard || undefined,
        competencyName: response.competency_name || undefined,
        competencyCode: response.competency_code || undefined
      };
    });

    // Create difficulty progression data for the graph
    const difficultyProgression = responses.map(response => ({
      questionNumber: response.question_order,
      difficulty: response.question_difficulty,
      isCorrect: response.is_correct
    }));

    res.json({
      assessment: {
        id: assessment.id,
        subjectId: assessment.subject_id,
        subjectName: assessment.subject_name,
        period: assessment.assessment_period,
        year: assessment.year,
        dateTaken: assessment.date_taken,
        duration: assessment.duration_minutes,
        mode: assessment.assessment_mode || 'Adaptive',
        archetype: assessment.archetype,
        archetypeDescription: assessment.archetype_description
      },
      statistics: {
        totalQuestions,
        correctAnswers,
        incorrectAnswers,
        previousRIT,
        currentRIT,
        accuracy: Math.round((correctAnswers / totalQuestions) * 100),
        estimatedLexile: assessment.estimated_lexile != null ? assessment.estimated_lexile : undefined,
        estimatedLexileLow: assessment.estimated_lexile_low != null ? assessment.estimated_lexile_low : undefined,
        estimatedLexileHigh: assessment.estimated_lexile_high != null ? assessment.estimated_lexile_high : undefined
      },
      responses: formattedResponses,
      difficultyProgression: difficultyProgression,
      standardsLevelPerformance: await getStandardsLevelPerformance(assessmentId),
      previousAssessment: previousAssessment.length > 0 ? {
        ritScore: previousAssessment[0].rit_score,
        dateTaken: previousAssessment[0].date_taken,
        period: previousAssessment[0].assessment_period,
        year: previousAssessment[0].year
      } : null
    });

  } catch (error) {
    console.error('Error fetching latest assessment details:', error);
    res.status(500).json({
      error: 'Failed to fetch latest assessment details',
      code: 'FETCH_LATEST_ASSESSMENT_ERROR'
    });
  }
};

// Get growth over time data for a specific subject
export const getGrowthOverTime = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const studentId = req.user.id;

      // Get student's school and grade information
      const studentInfo = await executeQuery(`
        SELECT u.school_id, u.grade_id, s.name as school_name, g.name as grade_name
        FROM users u
        JOIN schools s ON u.school_id = s.id
        JOIN grades g ON u.grade_id = g.id
        WHERE u.id = ?
      `, [studentId]);
  
      if (studentInfo.length === 0) {
        return res.status(404).json({
          error: 'Student information not found',
          code: 'STUDENT_NOT_FOUND'
        });
      }
  
      const { school_id, grade_id, school_name, grade_name } = studentInfo[0];
  
      // Get student's Growth Metric scores over time for this subject
      // Use window function to get only the latest assessment for each year+season combination
      console.log(`Fetching growth data for student ${studentId}, subject ${subjectId}`);
      
      // First, let's see all assessments for this student and subject
      const allAssessments = await executeQuery(`
        SELECT id, assessment_period, year, rit_score, date_taken
        FROM assessments 
        WHERE student_id = ? AND subject_id = ? AND rit_score IS NOT NULL
        ORDER BY year DESC, assessment_period DESC, date_taken DESC
      `, [studentId, subjectId]);
      
      console.log(`All assessments for student ${studentId}, subject ${subjectId}:`, allAssessments);
      
      const studentScores = await executeQuery(`
        SELECT 
          assessment_period,
          year,
          rit_score,
          date_taken,
          id as assessment_id
        FROM (
          SELECT 
            assessment_period,
            year,
            rit_score,
            date_taken,
            id,
            ROW_NUMBER() OVER (
              PARTITION BY year, assessment_period 
              ORDER BY date_taken DESC, id DESC, rit_score DESC
            ) as rn
          FROM assessments 
          WHERE student_id = ? 
          AND subject_id = ? 
          AND rit_score IS NOT NULL
        ) ranked
        WHERE rn = 1
        ORDER BY year ASC, 
          CASE assessment_period 
            WHEN 'BOY' THEN 1 
            WHEN 'EOY' THEN 2 
          END ASC
      `, [studentId, subjectId]);
      
      console.log(`Found ${studentScores.length} assessment periods for student ${studentId}, subject ${subjectId}:`, studentScores);

    // Get class average scores for the same subject and periods
    const classAverages = await executeQuery(`
      SELECT 
        a.assessment_period,
        a.year,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? 
      AND a.rit_score IS NOT NULL
      AND u.school_id = ?
      AND u.grade_id = ?
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [subjectId, school_id, grade_id]);

    // Get subject name
    const subjectData = await executeQuery(
      'SELECT name FROM subjects WHERE id = ?',
      [subjectId]
    );

    const subjectName = subjectData.length > 0 ? subjectData[0].name : 'Unknown Subject';

    const formattedStudentScores = studentScores.map(score => ({
      period: `${score.assessment_period} ${score.year}`,
      year: score.year,
      assessmentPeriod: score.assessment_period,
      ritScore: score.rit_score,
      dateTaken: score.date_taken
    }));

    const formattedClassAverages = classAverages.map(avg => ({
      period: `${avg.assessment_period} ${avg.year}`,
      year: avg.year,
      assessmentPeriod: avg.assessment_period,
      averageRITScore: Math.round(avg.average_rit_score),
      studentCount: avg.student_count
    }));

    // Calculate student distribution by period and Growth Metric score ranges
    const periodDistributions = await executeQuery(`
      SELECT 
        a.assessment_period,
        a.year,
        COUNT(*) as total_students,
        SUM(CASE WHEN rit_score BETWEEN 100 AND 150 THEN 1 ELSE 0 END) as red_count,
        SUM(CASE WHEN rit_score BETWEEN 151 AND 200 THEN 1 ELSE 0 END) as orange_count,
        SUM(CASE WHEN rit_score BETWEEN 201 AND 250 THEN 1 ELSE 0 END) as yellow_count,
        SUM(CASE WHEN rit_score BETWEEN 251 AND 300 THEN 1 ELSE 0 END) as green_count,
        SUM(CASE WHEN rit_score BETWEEN 301 AND 350 THEN 1 ELSE 0 END) as blue_count
       FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? 
      AND a.rit_score IS NOT NULL
      AND u.school_id = ?
      AND u.grade_id = ?
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [subjectId, school_id, grade_id]);

    // Calculate percentages for each period
    const formattedDistributions = periodDistributions.map(period => ({
      period: `${period.assessment_period} ${period.year}`,
      year: period.year,
      assessmentPeriod: period.assessment_period,
      totalStudents: period.total_students,
      distributions: {
        red: Math.round((period.red_count / period.total_students) * 100),
        orange: Math.round((period.orange_count / period.total_students) * 100),
        yellow: Math.round((period.yellow_count / period.total_students) * 100),
        green: Math.round((period.green_count / period.total_students) * 100),
        blue: Math.round((period.blue_count / period.total_students) * 100)
      }
    }));

    res.json({
      subjectName,
      schoolName: school_name,
      gradeName: grade_name,
      studentScores: formattedStudentScores,
      classAverages: formattedClassAverages,
      periodDistributions: formattedDistributions,
      totalAssessments: studentScores.length
    });

  } catch (error) {
    console.error('Error fetching growth over time data:', error);
    res.status(500).json({
      error: 'Failed to fetch growth over time data',
      code: 'FETCH_GROWTH_DATA_ERROR'
    });
  }
};

// Get available subjects for student based on their grade
export const getAvailableSubjects = async (req, res) => {
  try {
    const studentId = req.user.id;

    // Get student's grade
    const studentGrade = await executeQuery(
      'SELECT grade_id FROM users WHERE id = ?',
      [studentId]
    );

    if (studentGrade.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const gradeId = studentGrade[0].grade_id;

    // Get subjects that have assessment configurations for this grade
    const availableSubjects = await executeQuery(`
      SELECT DISTINCT 
        s.id,
        s.name,
        s.description
      FROM subjects s
      JOIN assessment_configurations ac ON s.id = ac.subject_id
      WHERE ac.grade_id = ?
      ORDER BY s.name
    `, [gradeId]);

    res.json(availableSubjects);
  } catch (error) {
    console.error('Error fetching available subjects:', error);
    res.status(500).json({
      error: 'Failed to fetch available subjects',
      code: 'FETCH_AVAILABLE_SUBJECTS_ERROR'
    });
  }
};

// Get all assessment results for dashboard
export const getDashboardData = async (req, res) => {
  try {
    const studentId = req.user.id;
    const { term, purpose } = req.query; // purpose: EXAM | PRACTICE | ALL (default EXAM) — may be unsupported on older DBs

    const params = [studentId];
    const normalizedPurpose = (purpose || 'EXAM').toString().toUpperCase();

    const baseSelect = `
      SELECT 
        a.id,
        a.assessment_period,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.year,
        a.assignment_id,
        COALESCE(ass.purpose, 'EXAM') as purpose,
        s.id as subject_id,
        s.name as subject_name,
        ass.name as assignment_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      LEFT JOIN assignments ass ON a.assignment_id = ass.id
      WHERE a.student_id = ? 
        AND a.rit_score IS NOT NULL
    `;

    const baseSelectLegacy = `
      SELECT 
        a.id,
        a.assessment_period,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.year,
        a.assignment_id,
        'EXAM' as purpose,
        s.id as subject_id,
        s.name as subject_name,
        ass.name as assignment_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      LEFT JOIN assignments ass ON a.assignment_id = ass.id
      WHERE a.student_id = ? 
        AND a.rit_score IS NOT NULL
    `;

    let query = baseSelect;

    // Purpose filter (default EXAM). If DB doesn't support assignment purpose, fall back to EXAM-only semantics.
    if (normalizedPurpose === 'PRACTICE') {
      query += ` AND COALESCE(ass.purpose, 'EXAM') = 'PRACTICE'`;
    } else if (normalizedPurpose === 'ALL') {
      query += ` AND COALESCE(ass.purpose, 'EXAM') IN ('EXAM','PRACTICE')`;
    } else {
      query += ` AND COALESCE(ass.purpose, 'EXAM') = 'EXAM'`;
    }

    // Add term filter if provided (format: "Winter 2016-2017")
    if (term) {
      const termParts = term.match(/^(Fall|Winter|Spring)\s+(\d{4})-(\d{4})$/);
      if (termParts) {
        const [, period, startYear] = termParts;
        query += ` AND a.assessment_period = ? AND a.year = ?`;
        params.push(period, parseInt(startYear));
      }
    }

    query += ` ORDER BY a.date_taken DESC, s.name, a.year DESC,
        CASE a.assessment_period 
          WHEN 'Fall' THEN 1 
          WHEN 'Winter' THEN 2 
          WHEN 'Spring' THEN 3
        END
    `;

    let results;
    try {
      results = await executeQuery(query, params);
    } catch (err) {
      // Backwards compatibility: older DBs may not have `assignments.purpose`.
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      query = baseSelectLegacy;
      // Legacy DB can't distinguish EXAM vs PRACTICE at assignment level.
      // If caller requested PRACTICE only, return empty set.
      if (normalizedPurpose === 'PRACTICE') {
        results = [];
      } else {
        results = await executeQuery(query, params);
      }
    }

    // Group by subject
    const groupedResults = results.reduce((acc, result) => {
      if (!acc[result.subject_name]) {
        acc[result.subject_name] = {
          subjectId: result.subject_id,
          subjectName: result.subject_name,
          assessments: []
        };
      }
      acc[result.subject_name].assessments.push(result);
      return acc;
    }, {});

    res.json(Object.values(groupedResults));
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    res.status(500).json({
      error: 'Failed to fetch dashboard data',
      code: 'FETCH_DASHBOARD_ERROR'
    });
  }
};

// Get available terms for filtering
export const getAvailableTerms = async (req, res) => {
  try {
    const studentId = req.user.id;

    const results = await executeQuery(`
      SELECT DISTINCT 
        a.assessment_period,
        a.year
      FROM assessments a
      WHERE a.student_id = ? 
        AND a.rit_score IS NOT NULL
      ORDER BY a.year DESC, 
        CASE a.assessment_period 
          WHEN 'Fall' THEN 1 
          WHEN 'Winter' THEN 2 
          WHEN 'Spring' THEN 3
        END DESC
    `, [studentId]);

    // Format as "Period Year-NextYear" (e.g., "Winter 2016-2017")
    const terms = results.map(r => {
      const nextYear = r.year + 1;
      return `${r.assessment_period} ${r.year}-${nextYear}`;
    });

    res.json(terms);
  } catch (error) {
    console.error('Error fetching available terms:', error);
    res.status(500).json({
      error: 'Failed to fetch available terms',
      code: 'FETCH_TERMS_ERROR'
    });
  }
};

// Get competency scores for a specific assessment
export const getCompetencyScores = async (req, res) => {
  try {
    const studentId = req.user.id;
    const assessmentId = parseInt(req.params.assessmentId);

    // Verify the assessment belongs to the student
    const assessmentCheck = await executeQuery(
      'SELECT id FROM assessments WHERE id = ? AND student_id = ?',
      [assessmentId, studentId]
    );

    if (assessmentCheck.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    // Get competency scores for this assessment (include parent_id for hierarchy)
    let competencyScores = await executeQuery(`
      SELECT 
        scs.id,
        scs.competency_id as competencyId,
        c.parent_id as parentId,
        c.code as competencyCode,
        c.name as competencyName,
        scs.questions_attempted as questionsAttempted,
        scs.questions_correct as questionsCorrect,
        scs.raw_score as rawScore,
        scs.weighted_score as weightedScore,
        scs.final_score as finalScore,
        scs.feedback_type as feedbackType,
        scs.feedback_text as feedbackText,
        scs.date_calculated as dateCalculated
      FROM student_competency_scores scs
      JOIN competencies c ON scs.competency_id = c.id
      WHERE scs.assessment_id = ?
      ORDER BY scs.final_score DESC
    `, [assessmentId]);

    // If no data in student_competency_scores, try assessment_competency_breakdown
    if (competencyScores.length === 0) {
      console.log(`No competency scores found in student_competency_scores for assessment ${assessmentId}, checking assessment_competency_breakdown...`);
      
      const breakdownScores = await executeQuery(`
        SELECT 
          acb.id,
          acb.competency_id as competencyId,
          c.parent_id as parentId,
          c.code as competencyCode,
          c.name as competencyName,
          acb.questions_attempted as questionsAttempted,
          acb.questions_correct as questionsCorrect,
          CASE WHEN acb.questions_attempted > 0 THEN (acb.questions_correct / acb.questions_attempted) * 100 ELSE 0 END as rawScore,
          CASE WHEN acb.total_weight > 0 THEN (acb.weighted_correct / acb.total_weight) * 100 ELSE 0 END as weightedScore,
          acb.competency_score as finalScore,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN 'strong'
            WHEN acb.competency_score >= c.neutral_threshold THEN 'neutral'
            ELSE 'growth'
          END as feedbackType,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN c.strong_description
            WHEN acb.competency_score >= c.neutral_threshold THEN c.neutral_description
            ELSE c.growth_description
          END as feedbackText,
          acb.created_at as dateCalculated
        FROM assessment_competency_breakdown acb
        JOIN competencies c ON acb.competency_id = c.id
        WHERE acb.assessment_id = ?
        ORDER BY acb.competency_score DESC
      `, [assessmentId]);

      console.log(`Found ${breakdownScores.length} competency scores in assessment_competency_breakdown for assessment ${assessmentId}`);
      competencyScores = breakdownScores;
    }

    // Load stored short interpretations (so we don't re-call AI on refresh)
    let stored = [];
    try {
      stored = await executeQuery(
        'SELECT competency_id as competencyId, interpretation FROM competency_interpretations WHERE assessment_id = ?',
        [assessmentId]
      );
    } catch (e) {
      // Table might not exist yet (migration not run)
    }
    const interpretationByCompetency = {};
    for (const row of stored) interpretationByCompetency[row.competencyId] = row.interpretation;

    for (const score of competencyScores) {
      let text = interpretationByCompetency[score.competencyId];
      if (text && text.trim()) {
        score.feedbackText = text;
        continue;
      }
      // Generate once and store for this assessment+competency
      try {
        text = await generateCompetencyInterpretation({
          competencyCode: score.competencyCode || '',
          competencyName: score.competencyName || '',
          finalScore: Number(score.finalScore) || 0
        });
        score.feedbackText = text;
        await executeQuery(
          'INSERT INTO competency_interpretations (assessment_id, competency_id, interpretation) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE interpretation = VALUES(interpretation)',
          [assessmentId, score.competencyId, text]
        );
        interpretationByCompetency[score.competencyId] = text;
      } catch (err) {
        console.error('Error generating/storing interpretation for competency', score.competencyId, err);
        if (!score.feedbackText) score.feedbackText = '';
      }
    }

    res.json(competencyScores);
  } catch (error) {
    console.error('Error fetching competency scores:', error);
    res.status(500).json({
      error: 'Failed to fetch competency scores',
      code: 'FETCH_COMPETENCY_SCORES_ERROR'
    });
  }
};

// Get Lexile progression (question-by-question) for an English assessment
export const getLexileProgressionEndpoint = async (req, res) => {
  try {
    const studentId = req.user.id;
    const assessmentId = parseInt(req.params.assessmentId);

    const assessmentCheck = await executeQuery(
      'SELECT id FROM assessments WHERE id = ? AND student_id = ?',
      [assessmentId, studentId]
    );
    if (assessmentCheck.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const data = await getLexileProgression(assessmentId);
    if (!data) {
      // Lexile is an optional analytics feature. When it's not available for a given assessment,
      // return an empty progression instead of a 404 to avoid noisy "failed to load resource" logs.
      return res.status(200).json({
        progression: [],
        questionCount: 0,
        estimatedLexile: null,
        estimatedLexileLow: null,
        estimatedLexileHigh: null,
        midpoint: null,
        scale: null
      });
    }

    res.json(data);
  } catch (error) {
    console.error('Error fetching Lexile progression:', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile progression',
      code: 'FETCH_LEXILE_PROGRESSION_ERROR'
    });
  }
};

// Get Lexile history for English subject
export const getLexileHistory = async (req, res) => {
  try {
    const studentId = req.user.id;
    const { subjectId } = req.params;

    // Verify this is English subject
    const subjectInfo = await executeQuery(
      'SELECT id, name FROM subjects WHERE id = ?',
      [subjectId]
    );

    if (subjectInfo.length === 0) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    const subjectName = subjectInfo[0].name;
    const isEnglish = subjectName && String(subjectName).toLowerCase().includes('english');

    if (!isEnglish) {
      return res.status(400).json({ error: 'Lexile data is only available for English subject' });
    }

    // Get student's grade for benchmark calculation
    const studentInfo = await executeQuery(
      'SELECT grade_id FROM users WHERE id = ?',
      [studentId]
    );

    const gradeId = studentInfo.length > 0 ? studentInfo[0].grade_id : null;

    // Get all assessments with Lexile data for this student and subject
    const lexileAssessments = await executeQuery(`
      SELECT 
        a.id,
        a.assessment_period,
        a.year,
        a.date_taken,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.rit_score
      FROM assessments a
      WHERE a.student_id = ? 
        AND a.subject_id = ? 
        AND a.estimated_lexile IS NOT NULL
        AND a.rit_score IS NOT NULL
      ORDER BY a.year ASC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC,
        a.date_taken ASC
    `, [studentId, subjectId]);

    // Get grade benchmark Lexile (approximate based on grade level)
    // Grade 1: 200L, Grade 2: 300L, Grade 3: 400L, Grade 4: 500L, Grade 5: 600L, etc.
    const gradeBenchmarks = {
      1: 200, 2: 300, 3: 400, 4: 500, 5: 600, 6: 700, 7: 800, 8: 900, 9: 1000, 10: 1100, 11: 1200, 12: 1300
    };

    const gradeLevel = gradeId && gradeId >= 1 && gradeId <= 12 ? gradeId : 5;
    const benchmarkLexile = gradeBenchmarks[gradeLevel] || 600;

    res.json({
      assessments: lexileAssessments,
      benchmarkLexile,
      gradeLevel
    });
  } catch (error) {
    console.error('Error fetching Lexile history:', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile history',
      code: 'FETCH_LEXILE_HISTORY_ERROR',
      message: error.message
    });
  }
};

// Get competency growth data for a subject
export const getCompetencyGrowth = async (req, res) => {
  try {
    const studentId = req.user.id;
    const subjectId = parseInt(req.params.subjectId);

    // Get all competency scores for this student and subject
    const competencyScores = await executeQuery(`
      SELECT 
        scs.competency_id as competencyId,
        c.code as competencyCode,
        c.name as competencyName,
        a.id as assessmentId,
        a.assessment_period as assessmentPeriod,
        a.year,
        a.date_taken as dateTaken,
        scs.final_score as finalScore,
        scs.feedback_type as feedbackType
      FROM student_competency_scores scs
      JOIN competencies c ON scs.competency_id = c.id
      JOIN assessments a ON scs.assessment_id = a.id
      WHERE scs.student_id = ? AND scs.subject_id = ?
      ORDER BY c.name, a.year, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END
    `, [studentId, subjectId]);

    // Group by competency and calculate growth trends
    const competencyGrowth = [];
    const competencyGroups = {};

    // Group scores by competency
    competencyScores.forEach(score => {
      if (!competencyGroups[score.competencyId]) {
        competencyGroups[score.competencyId] = {
          competencyId: score.competencyId,
          competencyCode: score.competencyCode,
          competencyName: score.competencyName,
          scores: []
        };
      }
      competencyGroups[score.competencyId].scores.push({
        assessmentId: score.assessmentId,
        assessmentPeriod: score.assessmentPeriod,
        year: score.year,
        dateTaken: score.dateTaken,
        finalScore: score.finalScore,
        feedbackType: score.feedbackType
      });
    });

    // Calculate growth trends and average scores
    Object.values(competencyGroups).forEach(competency => {
      const scores = competency.scores;
      const averageScore = scores.reduce((sum, s) => sum + s.finalScore, 0) / scores.length;
      
      // Determine growth trend
      let growthTrend = 'stable';
      if (scores.length >= 2) {
        const firstScore = scores[0].finalScore;
        const lastScore = scores[scores.length - 1].finalScore;
        const difference = lastScore - firstScore;
        
        if (difference > 5) {
          growthTrend = 'improving';
        } else if (difference < -5) {
          growthTrend = 'declining';
        }
      }

      // Generate overall feedback
      let overallFeedback = '';
      if (averageScore >= 80) {
        overallFeedback = `Excellent performance in ${competency.competencyName}. You consistently demonstrate strong mastery of this skill area.`;
      } else if (averageScore >= 60) {
        overallFeedback = `Good performance in ${competency.competencyName}. You show solid understanding with room for continued growth.`;
      } else {
        overallFeedback = `Focus on improving ${competency.competencyName}. This area offers significant opportunities for development.`;
      }

      competencyGrowth.push({
        ...competency,
        averageScore: Math.round(averageScore * 10) / 10,
        growthTrend,
        overallFeedback
      });
    });

    res.json(competencyGrowth);
  } catch (error) {
    console.error('Error fetching competency growth:', error);
    res.status(500).json({
      error: 'Failed to fetch competency growth data',
      code: 'FETCH_COMPETENCY_GROWTH_ERROR'
    });
  }
};

// Get assessment configuration for student's grade and subject
export const getAssessmentConfiguration = async (req, res) => {
  try {
    const { gradeId, subjectId } = req.params;
    const studentId = req.user.id;

    // Verify the student has access to this grade-subject combination
    const studentGrade = await executeQuery(
      'SELECT grade_id FROM users WHERE id = ?',
      [studentId]
    );

    if (studentGrade.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentGradeId = studentGrade[0].grade_id;

    // Only allow access to configurations for the student's own grade
    if (parseInt(gradeId) !== studentGradeId) {
      return res.status(403).json({
        error: 'Access denied to assessment configuration',
        code: 'ACCESS_DENIED'
      });
    }

    // Get assessment configuration
    const configResult = await executeQuery(`
      SELECT 
        ac.id,
        ac.grade_id as gradeId,
        ac.subject_id as subjectId,
        ac.time_limit_minutes as timeLimitMinutes,
        ac.question_count as questionCount,
        ac.is_active as isActive,
        ac.created_at as createdAt,
        ac.updated_at as updatedAt,
        g.display_name as gradeName,
        s.name as subjectName
      FROM assessment_configurations ac
      JOIN grades g ON ac.grade_id = g.id
      JOIN subjects s ON ac.subject_id = s.id
      WHERE ac.grade_id = ? AND ac.subject_id = ? AND ac.is_active = 1
    `, [gradeId, subjectId]);

    if (configResult.length === 0) {
      return res.status(404).json({
        error: 'Assessment configuration not found for this grade-subject combination',
        code: 'CONFIGURATION_NOT_FOUND'
      });
    }

    res.json(configResult[0]);
  } catch (error) {
    console.error('Error fetching assessment configuration:', error);
    res.status(500).json({
      error: 'Failed to fetch assessment configuration',
      code: 'FETCH_CONFIG_ERROR'
    });
  }
};

// Generate question description using AI
export const generateQuestionDescriptionEndpoint = async (req, res) => {
  try {
    const { questionId } = req.params;
    const studentId = req.user.id;

    // Get question details
    const questionResult = await executeQuery(`
      SELECT 
        q.id,
        q.question_text,
        q.question_type,
        q.dok_level,
        q.standard,
        q.content_focus,
        s.name as subject_name
      FROM questions q
      LEFT JOIN subjects s ON q.subject_id = s.id
      WHERE q.id = ?
    `, [questionId]);

    if (questionResult.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    const question = questionResult[0];

    // Generate description using Gemini AI
    const description = await generateQuestionDescription({
      questionText: question.question_text,
      questionType: question.question_type,
      dokLevel: question.dok_level,
      subject: question.subject_name,
      standard: question.standard || question.content_focus
    });

    res.json({
      description: description,
      questionId: question.id
    });
  } catch (error) {
    console.error('Error generating question description:', error);
    res.status(500).json({
      error: 'Failed to generate question description',
      code: 'GENERATE_DESCRIPTION_ERROR',
      message: error.message
    });
  }
};

// Generate AI-powered performance analysis for an assessment
export const generatePerformanceAnalysisEndpoint = async (req, res) => {
  try {
    const { assessmentId } = req.params;
    const studentId = req.user.id;

    // Get assessment results
    const assessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        s.name as subject_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      WHERE a.id = ? AND a.student_id = ? AND a.rit_score IS NOT NULL
    `, [assessmentId, studentId]);

    if (assessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessment[0];

    // Get previous RIT score
    const previousAssessment = await executeQuery(`
      SELECT rit_score
      FROM assessments 
      WHERE student_id = ? 
      AND subject_id = ? 
      AND id != ? 
      AND rit_score IS NOT NULL
      ORDER BY year DESC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END DESC,
        date_taken DESC 
      LIMIT 1
    `, [studentId, assessmentData.subject_id, assessmentId]);

    // Get all responses
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.question_type,
        ar.ai_grading_result
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Format responses for AI analysis
    const formattedResponses = responses.map(response => {
      let aiGradingResult = null;
      if (response.ai_grading_result) {
        try {
          aiGradingResult = typeof response.ai_grading_result === 'string' 
            ? JSON.parse(response.ai_grading_result) 
            : response.ai_grading_result;
        } catch (e) {
          console.error('Error parsing AI grading result:', e);
        }
      }

      return {
        questionNumber: response.question_order,
        isCorrect: response.is_correct === 1,
        difficulty: response.question_difficulty,
        questionType: response.question_type,
        questionText: response.question_text,
        aiGradingResult: aiGradingResult,
        feedbackCorrect: response.feedback_correct,
        feedbackIncorrect: response.feedback_incorrect
      };
    });

    // Calculate statistics
    const totalQuestions = assessmentData.total_questions;
    const correctAnswers = assessmentData.correct_answers;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const previousRIT = previousAssessment.length > 0 ? previousAssessment[0].rit_score : null;
    const currentRIT = assessmentData.rit_score;
    const accuracy = Math.round((correctAnswers / totalQuestions) * 100);

    const statistics = {
      totalQuestions,
      correctAnswers,
      incorrectAnswers,
      previousRIT,
      currentRIT,
      accuracy
    };

    // Get student name
    const studentName = assessmentData.first_name && assessmentData.last_name
      ? `${assessmentData.first_name} ${assessmentData.last_name}`
      : assessmentData.username || 'Student';

    // Generate AI analysis
    const analysis = await generatePerformanceAnalysis({
      responses: formattedResponses,
      statistics,
      subjectName: assessmentData.subject_name,
      studentName: studentName
    });

    res.json(analysis);
  } catch (error) {
    console.error('Error generating performance analysis:', error);
    res.status(500).json({
      error: 'Failed to generate performance analysis',
      code: 'GENERATE_ANALYSIS_ERROR',
      message: error.message
    });
  }
};

// Generate AI-powered competency recommendations
export const generateCompetencyRecommendationsEndpoint = async (req, res) => {
  try {
    const { assessmentId } = req.params;
    const studentId = req.user.id;

    // Verify the assessment belongs to the student
    const assessmentCheck = await executeQuery(`
      SELECT 
        a.id,
        a.subject_id,
        s.name as subject_name,
        u.first_name,
        u.last_name,
        u.username
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ? AND a.student_id = ?
    `, [assessmentId, studentId]);

    if (assessmentCheck.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessmentCheck[0];

    // Get competency scores
    let competencyScores = await executeQuery(`
      SELECT 
        scs.id,
        scs.competency_id as competencyId,
        c.code as competencyCode,
        c.name as competencyName,
        scs.questions_attempted as questionsAttempted,
        scs.questions_correct as questionsCorrect,
        scs.raw_score as rawScore,
        scs.weighted_score as weightedScore,
        scs.final_score as finalScore,
        scs.feedback_type as feedbackType,
        scs.feedback_text as feedbackText,
        scs.date_calculated as dateCalculated
      FROM student_competency_scores scs
      JOIN competencies c ON scs.competency_id = c.id
      WHERE scs.assessment_id = ?
      ORDER BY scs.final_score DESC
    `, [assessmentId]);

    // If no data in student_competency_scores, try assessment_competency_breakdown
    if (competencyScores.length === 0) {
      console.log(`No competency scores found in student_competency_scores for assessment ${assessmentId}, checking assessment_competency_breakdown...`);
      
      const breakdownScores = await executeQuery(`
        SELECT 
          acb.id,
          acb.competency_id as competencyId,
          c.parent_id as parentId,
          c.code as competencyCode,
          c.name as competencyName,
          acb.questions_attempted as questionsAttempted,
          acb.questions_correct as questionsCorrect,
          CASE WHEN acb.questions_attempted > 0 THEN (acb.questions_correct / acb.questions_attempted) * 100 ELSE 0 END as rawScore,
          CASE WHEN acb.total_weight > 0 THEN (acb.weighted_correct / acb.total_weight) * 100 ELSE 0 END as weightedScore,
          acb.competency_score as finalScore,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN 'strong'
            WHEN acb.competency_score >= c.neutral_threshold THEN 'neutral'
            ELSE 'growth'
          END as feedbackType,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN c.strong_description
            WHEN acb.competency_score >= c.neutral_threshold THEN c.neutral_description
            ELSE c.growth_description
          END as feedbackText,
          acb.created_at as dateCalculated
        FROM assessment_competency_breakdown acb
        JOIN competencies c ON acb.competency_id = c.id
        WHERE acb.assessment_id = ?
        ORDER BY acb.competency_score DESC
      `, [assessmentId]);

      console.log(`Found ${breakdownScores.length} competency scores in assessment_competency_breakdown for assessment ${assessmentId}`);
      competencyScores = breakdownScores;
    }

    if (competencyScores.length === 0) {
      return res.status(404).json({
        error: 'No competency scores found for this assessment',
        code: 'NO_COMPETENCY_SCORES'
      });
    }

    // Get student name
    const studentName = assessmentData.first_name && assessmentData.last_name
      ? `${assessmentData.first_name} ${assessmentData.last_name}`
      : assessmentData.username || 'Student';

    // Generate AI recommendations
    const recommendations = await generateCompetencyRecommendations({
      competencyScores: competencyScores,
      studentName: studentName,
      subjectName: assessmentData.subject_name
    });

    res.json(recommendations);
  } catch (error) {
    console.error('Error generating competency recommendations:', error);
    res.status(500).json({
      error: 'Failed to generate competency recommendations',
      code: 'GENERATE_COMPETENCY_RECOMMENDATIONS_ERROR',
      message: error.message
    });
  }
};

// Generate personalized feedback for a single competency
export const generateCompetencyFeedbackEndpoint = async (req, res) => {
  try {
    const { assessmentId, competencyId } = req.params;
    const studentId = req.user.id;

    // Verify the assessment belongs to the student
    const assessmentCheck = await executeQuery(`
      SELECT 
        a.id,
        a.subject_id,
        s.name as subject_name,
        u.first_name,
        u.last_name,
        u.username
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ? AND a.student_id = ?
    `, [assessmentId, studentId]);

    if (assessmentCheck.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessmentCheck[0];

    // Get specific competency score
    let competencyScore = await executeQuery(`
      SELECT 
        scs.id,
        scs.competency_id as competencyId,
        c.code as competencyCode,
        c.name as competencyName,
        scs.questions_attempted as questionsAttempted,
        scs.questions_correct as questionsCorrect,
        scs.raw_score as rawScore,
        scs.weighted_score as weightedScore,
        scs.final_score as finalScore,
        scs.feedback_type as feedbackType,
        scs.feedback_text as feedbackText,
        scs.date_calculated as dateCalculated
      FROM student_competency_scores scs
      JOIN competencies c ON scs.competency_id = c.id
      WHERE scs.assessment_id = ? AND scs.competency_id = ?
    `, [assessmentId, competencyId]);

    // If no data in student_competency_scores, try assessment_competency_breakdown
    if (competencyScore.length === 0) {
      console.log(`No competency score found in student_competency_scores for assessment ${assessmentId} and competency ${competencyId}, checking assessment_competency_breakdown...`);
      
      const breakdownScore = await executeQuery(`
        SELECT 
          acb.id,
          acb.competency_id as competencyId,
          c.parent_id as parentId,
          c.code as competencyCode,
          c.name as competencyName,
          acb.questions_attempted as questionsAttempted,
          acb.questions_correct as questionsCorrect,
          CASE WHEN acb.questions_attempted > 0 THEN (acb.questions_correct / acb.questions_attempted) * 100 ELSE 0 END as rawScore,
          CASE WHEN acb.total_weight > 0 THEN (acb.weighted_correct / acb.total_weight) * 100 ELSE 0 END as weightedScore,
          acb.competency_score as finalScore,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN 'strong'
            WHEN acb.competency_score >= c.neutral_threshold THEN 'neutral'
            ELSE 'growth'
          END as feedbackType,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN c.strong_description
            WHEN acb.competency_score >= c.neutral_threshold THEN c.neutral_description
            ELSE c.growth_description
          END as feedbackText,
          acb.created_at as dateCalculated
        FROM assessment_competency_breakdown acb
        JOIN competencies c ON acb.competency_id = c.id
        WHERE acb.assessment_id = ? AND acb.competency_id = ?
      `, [assessmentId, competencyId]);

      console.log(`Found ${breakdownScore.length} competency score in assessment_competency_breakdown for assessment ${assessmentId} and competency ${competencyId}`);
      competencyScore = breakdownScore;
    }

    if (competencyScore.length === 0) {
      return res.status(404).json({
        error: 'Competency score not found',
        code: 'COMPETENCY_SCORE_NOT_FOUND'
      });
    }

    const competency = competencyScore[0];

    // Get student name
    const studentName = assessmentData.first_name && assessmentData.last_name
      ? `${assessmentData.first_name} ${assessmentData.last_name}`
      : assessmentData.username || 'Student';

    // Generate AI feedback
    const feedback = await generateCompetencyFeedback({
      competency: competency,
      studentName: studentName,
      subjectName: assessmentData.subject_name
    });

    res.json({ feedback });
  } catch (error) {
    console.error('Error generating competency feedback:', error);
    res.status(500).json({
      error: 'Failed to generate competency feedback',
      code: 'GENERATE_COMPETENCY_FEEDBACK_ERROR',
      message: error.message
    });
  }
};

// Get comparison data for reports page
export const getComparisonData = async (req, res) => {
  try {
    const studentId = req.user.id;

    // Get student info
    const studentInfo = await executeQuery(`
      SELECT u.id, u.grade_id, u.school_id, g.display_name as grade_name, s.name as school_name
      FROM users u
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN schools s ON u.school_id = s.id
      WHERE u.id = ?
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const student = studentInfo[0];
    const gradeId = student.grade_id;
    const schoolId = student.school_id;

    // Get student's average score across all subjects (for "All Subjects" percentile calculation)
    const studentAverageScore = await executeQuery(`
      SELECT AVG(subject_avg.avg_score) as average_score
      FROM (
        SELECT subject_id, MAX(rit_score) as avg_score
        FROM assessments
        WHERE student_id = ? AND rit_score IS NOT NULL
        GROUP BY subject_id
      ) subject_avg
    `, [studentId]);

    const studentAvgScore = studentAverageScore.length > 0 && studentAverageScore[0].average_score
      ? Math.round(studentAverageScore[0].average_score)
      : 0;

    // Get student's most recent assessment score (for single subject percentile)
    const studentScore = await executeQuery(`
      SELECT rit_score
      FROM assessments
      WHERE student_id = ?
      ORDER BY date_taken DESC
      LIMIT 1
    `, [studentId]);

    const currentScore = studentScore.length > 0 ? studentScore[0].rit_score : 0;

    // Calculate percentile based on average scores across all subjects for all students in the same grade
    const percentileDataAllSubjects = await executeQuery(`
      SELECT COUNT(*) as total_students,
             SUM(CASE WHEN student_avg.avg_score < ? THEN 1 ELSE 0 END) as students_below
      FROM (
        SELECT u.id as student_id, AVG(subject_avg.avg_score) as avg_score
        FROM users u
        LEFT JOIN (
          SELECT student_id, subject_id, MAX(rit_score) as avg_score
          FROM assessments
          WHERE rit_score IS NOT NULL
          GROUP BY student_id, subject_id
        ) subject_avg ON u.id = subject_avg.student_id
        WHERE u.grade_id = ? AND u.role = 'student'
        GROUP BY u.id
        HAVING AVG(subject_avg.avg_score) IS NOT NULL
      ) student_avg
    `, [studentAvgScore, gradeId]);

    // Calculate percentile based on single score for individual subject comparison
    const percentileDataSingle = await executeQuery(`
      SELECT COUNT(*) as total_students,
             SUM(CASE WHEN a.rit_score < ? THEN 1 ELSE 0 END) as students_below
      FROM (
        SELECT student_id, MAX(rit_score) as rit_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.grade_id = ?
        GROUP BY student_id
      ) a
    `, [currentScore, gradeId]);

    // Percentile for "All Subjects" (based on average scores)
    const percentileAllSubjects = percentileDataAllSubjects[0].total_students > 0
      ? Math.round((percentileDataAllSubjects[0].students_below / percentileDataAllSubjects[0].total_students) * 100)
      : 50;

    // Percentile for single subject (based on single score)
    const percentile = percentileDataSingle[0].total_students > 0
      ? Math.round((percentileDataSingle[0].students_below / percentileDataSingle[0].total_students) * 100)
      : 50;

    // Determine state achievement level
    let stateAchievement = 'Proficient';
    if (currentScore >= 260) stateAchievement = 'Advanced';
    else if (currentScore >= 240) stateAchievement = 'Proficient';
    else if (currentScore >= 220) stateAchievement = 'Basic';
    else stateAchievement = 'Below Basic';

    // Calculate college readiness (ACT equivalent)
    const collegeReadiness = Math.min(36, Math.max(1, Math.round((currentScore - 180) / 3)));

    // Get grade average (average of most recent scores for all students in the grade)
    const gradeAverageData = await executeQuery(`
      SELECT AVG(latest_scores.rit_score) as grade_average
      FROM (
        SELECT student_id, MAX(rit_score) as rit_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.grade_id = ?
        GROUP BY student_id
      ) latest_scores
    `, [gradeId]);

    const gradeAverage = gradeAverageData.length > 0 && gradeAverageData[0].grade_average
      ? Math.round(gradeAverageData[0].grade_average)
      : 0;

    // Get school average (average of most recent scores for all students in the school)
    const schoolAverageData = await executeQuery(`
      SELECT AVG(latest_scores.rit_score) as school_average
      FROM (
        SELECT student_id, MAX(rit_score) as rit_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.school_id = ?
        GROUP BY student_id
      ) latest_scores
    `, [schoolId]);

    const schoolAverage = schoolAverageData.length > 0 && schoolAverageData[0].school_average
      ? Math.round(schoolAverageData[0].school_average)
      : 0;

    // Get national average (average of most recent scores for all students across all schools)
    const nationalAverageData = await executeQuery(`
      SELECT AVG(latest_scores.rit_score) as national_average
      FROM (
        SELECT student_id, MAX(rit_score) as rit_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.role = 'student' AND a.rit_score IS NOT NULL
        GROUP BY student_id
      ) latest_scores
    `, []);

    const nationalAverage = nationalAverageData.length > 0 && nationalAverageData[0].national_average
      ? Math.round(nationalAverageData[0].national_average)
      : 0;

    res.json({
      percentile,
      percentileAllSubjects, // Percentile based on average score across all subjects
      stateAchievement,
      collegeReadiness,
      gradeAverage,
      schoolAverage,
      nationalAverage,
      currentScore,
      averageScore: studentAvgScore // Student's average score across all subjects
    });

  } catch (error) {
    console.error('Error fetching comparison data:', error);
    res.status(500).json({
      error: 'Failed to fetch comparison data',
      code: 'FETCH_COMPARISON_DATA_ERROR',
      message: error.message
    });
  }
};

// Get comparison data for a specific subject
export const getSubjectComparisonData = async (req, res) => {
  try {
    const studentId = req.user.id;
    const { subjectId } = req.params;

    if (!subjectId) {
      return res.status(400).json({ error: 'Subject ID is required' });
    }

    // Get student info
    const studentInfo = await executeQuery(`
      SELECT u.id, u.grade_id, u.school_id, g.display_name as grade_name, s.name as school_name
      FROM users u
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN schools s ON u.school_id = s.id
      WHERE u.id = ?
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const student = studentInfo[0];
    const gradeId = student.grade_id;
    const schoolId = student.school_id;

    // Get student's AVERAGE score for this specific subject (across all assessments)
    const studentSubjectAverage = await executeQuery(`
      SELECT AVG(rit_score) as average_score
      FROM assessments
      WHERE student_id = ? AND subject_id = ? AND rit_score IS NOT NULL
    `, [studentId, subjectId]);

    const studentAverageScore = studentSubjectAverage.length > 0 && studentSubjectAverage[0].average_score
      ? Math.round(studentSubjectAverage[0].average_score)
      : 0;

    // Get student's most recent score for display purposes
    const studentSubjectScore = await executeQuery(`
      SELECT rit_score
      FROM assessments
      WHERE student_id = ? AND subject_id = ?
      ORDER BY date_taken DESC
      LIMIT 1
    `, [studentId, subjectId]);

    const studentLatestScore = studentSubjectScore.length > 0 && studentSubjectScore[0].rit_score
      ? studentSubjectScore[0].rit_score
      : 0;

    // Calculate percentile based on AVERAGE scores in this subject for all students in the same grade
    const percentileData = await executeQuery(`
      SELECT COUNT(*) as total_students,
             SUM(CASE WHEN student_avg.avg_score < ? THEN 1 ELSE 0 END) as students_below
      FROM (
        SELECT a.student_id, AVG(a.rit_score) as avg_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.grade_id = ? AND a.subject_id = ? AND a.rit_score IS NOT NULL
        GROUP BY a.student_id
        HAVING AVG(a.rit_score) IS NOT NULL
      ) student_avg
    `, [studentAverageScore, gradeId, subjectId]);

    // Calculate percentile
    const percentile = percentileData[0].total_students > 0
      ? Math.round((percentileData[0].students_below / percentileData[0].total_students) * 100)
      : 0;

    // Get grade average for this specific subject (average of all students' average scores in this subject)
    const gradeAverageData = await executeQuery(`
      SELECT AVG(student_avg.avg_score) as grade_average
      FROM (
        SELECT a.student_id, AVG(a.rit_score) as avg_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.grade_id = ? AND a.subject_id = ? AND a.rit_score IS NOT NULL
        GROUP BY a.student_id
        HAVING AVG(a.rit_score) IS NOT NULL
      ) student_avg
    `, [gradeId, subjectId]);

    const gradeAverage = gradeAverageData.length > 0 && gradeAverageData[0].grade_average
      ? Math.round(gradeAverageData[0].grade_average)
      : 0;

    // Get school average for this specific subject (average of all students' average scores in this subject)
    const schoolAverageData = await executeQuery(`
      SELECT AVG(student_avg.avg_score) as school_average
      FROM (
        SELECT a.student_id, AVG(a.rit_score) as avg_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE u.school_id = ? AND a.subject_id = ? AND a.rit_score IS NOT NULL
        GROUP BY a.student_id
        HAVING AVG(a.rit_score) IS NOT NULL
      ) student_avg
    `, [schoolId, subjectId]);

    const schoolAverage = schoolAverageData.length > 0 && schoolAverageData[0].school_average
      ? Math.round(schoolAverageData[0].school_average)
      : 0;

    // Get national average for this specific subject (average of all students' average scores in this subject across all schools)
    const nationalAverageData = await executeQuery(`
      SELECT AVG(student_avg.avg_score) as national_average
      FROM (
        SELECT a.student_id, AVG(a.rit_score) as avg_score
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.subject_id = ? AND a.rit_score IS NOT NULL AND u.role = 'student'
        GROUP BY a.student_id
        HAVING AVG(a.rit_score) IS NOT NULL
      ) student_avg
    `, [subjectId]);

    const nationalAverage = nationalAverageData.length > 0 && nationalAverageData[0].national_average
      ? Math.round(nationalAverageData[0].national_average)
      : 0;

    res.json({
      percentile,
      gradeAverage,
      schoolAverage,
      nationalAverage,
      studentScore: studentLatestScore, // Latest score for display
      studentAverageScore // Average score used for percentile calculation
    });

  } catch (error) {
    console.error('Error fetching subject comparison data:', error);
    res.status(500).json({
      error: 'Failed to fetch subject comparison data',
      code: 'FETCH_SUBJECT_COMPARISON_DATA_ERROR',
      message: error.message
    });
  }
};

// Get AI-generated competency focus recommendations based on all competency comparisons
export const getCompetencyFocusRecommendations = async (req, res) => {
  try {
    const studentId = req.user.id;

    // Get student info
    const studentInfo = await executeQuery(`
      SELECT u.id, u.first_name, u.last_name, u.username
      FROM users u
      WHERE u.id = ?
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const student = studentInfo[0];
    const studentName = student.first_name && student.last_name
      ? `${student.first_name} ${student.last_name}`
      : student.username || 'Student';

    // Get all competencies from the most recent assessment for each subject
    const allCompetencies = await executeQuery(`
      SELECT DISTINCT
        c.id as competencyId,
        c.code as competencyCode,
        c.name as competencyName,
        s.name as subjectName,
        COALESCE(scs.final_score, acb.competency_score, 0) as finalScore,
        COALESCE(scs.questions_attempted, acb.questions_attempted, 0) as questionsAttempted,
        COALESCE(scs.questions_correct, acb.questions_correct, 0) as questionsCorrect,
        CASE 
          WHEN COALESCE(scs.final_score, acb.competency_score, 0) >= c.strong_threshold THEN 'strong'
          WHEN COALESCE(scs.final_score, acb.competency_score, 0) >= c.neutral_threshold THEN 'neutral'
          ELSE 'growth'
        END as feedbackType
      FROM (
        SELECT a.id as assessment_id, a.subject_id, a.student_id,
               ROW_NUMBER() OVER (PARTITION BY a.subject_id ORDER BY a.date_taken DESC) as rn
        FROM assessments a
        WHERE a.student_id = ?
      ) latest_assessments
      JOIN subjects s ON latest_assessments.subject_id = s.id
      LEFT JOIN student_competency_scores scs ON scs.assessment_id = latest_assessments.assessment_id
      LEFT JOIN competencies c ON (scs.competency_id = c.id OR c.id IN (
        SELECT qc.competency_id
        FROM questions q
        JOIN questions_competencies qc ON q.id = qc.question_id
        JOIN assessment_responses ar ON ar.question_id = q.id
        WHERE ar.assessment_id = latest_assessments.assessment_id
      ))
      LEFT JOIN assessment_competency_breakdown acb ON acb.assessment_id = latest_assessments.assessment_id AND acb.competency_id = c.id
      WHERE latest_assessments.rn = 1
        AND (scs.id IS NOT NULL OR acb.id IS NOT NULL OR c.id IN (
          SELECT DISTINCT qc.competency_id
          FROM questions q
          JOIN questions_competencies qc ON q.id = qc.question_id
          JOIN assessment_responses ar ON ar.question_id = q.id
          WHERE ar.assessment_id = latest_assessments.assessment_id
        ))
    `, [studentId]);

    // If no data from student_competency_scores or assessment_competency_breakdown,
    // try to get competencies from the most recent assessments directly
    if (allCompetencies.length === 0) {
      const fallbackCompetencies = await executeQuery(`
        SELECT DISTINCT
          c.id as competencyId,
          c.code as competencyCode,
          c.name as competencyName,
          s.name as subjectName,
          CASE 
            WHEN COUNT(CASE WHEN ar.is_correct = 1 THEN 1 END) > 0 
            THEN ROUND((COUNT(CASE WHEN ar.is_correct = 1 THEN 1 END) * 100.0 / COUNT(*)), 2)
            ELSE 0 
          END as finalScore,
          COUNT(*) as questionsAttempted,
          COUNT(CASE WHEN ar.is_correct = 1 THEN 1 END) as questionsCorrect,
          CASE 
            WHEN (COUNT(CASE WHEN ar.is_correct = 1 THEN 1 END) * 100.0 / COUNT(*)) >= c.strong_threshold THEN 'strong'
            WHEN (COUNT(CASE WHEN ar.is_correct = 1 THEN 1 END) * 100.0 / COUNT(*)) >= c.neutral_threshold THEN 'neutral'
            ELSE 'growth'
          END as feedbackType
        FROM (
          SELECT a.id as assessment_id, a.subject_id,
                 ROW_NUMBER() OVER (PARTITION BY a.subject_id ORDER BY a.date_taken DESC) as rn
          FROM assessments a
          WHERE a.student_id = ?
        ) latest_assessments
        JOIN subjects s ON latest_assessments.subject_id = s.id
        JOIN assessment_responses ar ON ar.assessment_id = latest_assessments.assessment_id
        JOIN questions q ON ar.question_id = q.id
        JOIN questions_competencies qc ON q.id = qc.question_id
        JOIN competencies c ON qc.competency_id = c.id
        WHERE latest_assessments.rn = 1
        GROUP BY c.id, c.code, c.name, s.name, c.strong_threshold, c.neutral_threshold
      `, [studentId]);

      if (fallbackCompetencies.length > 0) {
        allCompetencies.push(...fallbackCompetencies);
      }
    }

    if (allCompetencies.length === 0) {
      // UI expects this to be optional; treat as empty recommendations instead of hard-failing.
      return res.json({
        suggestedFocus: ''
      });
    }

    // Generate AI focus recommendations
    const suggestedFocus = await generateCompetencyFocusRecommendations({
      allCompetencies: allCompetencies.map(comp => ({
        competencyName: comp.competencyName,
        competencyCode: comp.competencyCode,
        subjectName: comp.subjectName,
        finalScore: comp.finalScore || 0,
        questionsAttempted: comp.questionsAttempted || 0,
        questionsCorrect: comp.questionsCorrect || 0,
        feedbackType: comp.feedbackType || 'neutral'
      })),
      studentName
    });

    res.json({
      suggestedFocus
    });

  } catch (error) {
    console.error('Error fetching competency focus recommendations:', error);
    res.status(500).json({
      error: 'Failed to fetch competency focus recommendations',
      code: 'FETCH_FOCUS_RECOMMENDATIONS_ERROR',
      message: error.message
    });
  }
};
