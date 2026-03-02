import { executeQuery } from '../config/database.js';

// Get all draft questions pending review
export const getDraftQuestions = async (req, res) => {
  try {
    const { subjectId, gradeId, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    let whereClause = "WHERE q.status = 'Draft'";
    const params = [];

    if (subjectId) {
      whereClause += " AND q.subject_id = ?";
      params.push(subjectId);
    }

    if (gradeId) {
      whereClause += " AND q.grade_id = ?";
      params.push(gradeId);
    }

    // Get total count
    const countResult = await executeQuery(`
      SELECT COUNT(*) as total
      FROM questions q
      ${whereClause}
    `, params);
    const total = countResult[0]?.total || 0;

    // Get paginated draft questions
    const questions = await executeQuery(`
      SELECT 
        q.id,
        q.question_text as questionText,
        q.question_type as questionType,
        q.difficulty_level as difficultyLevel,
        q.dok_level as dokLevel,
        q.standard,
        q.standard_focus as standardFocus,
        q.content_focus as contentFocus,
        q.expected_time_sec as expectedTimeSec,
        q.time_source as timeSource,
        q.status,
        q.created_at as createdAt,
        q.updated_at as updatedAt,
        q.created_by as createdBy,
        q.feedback_correct as feedbackCorrect,
        q.feedback_incorrect as feedbackIncorrect,
        q.options,
        q.correct_option_index as correctOptionIndex,
        q.correct_answer as correctAnswer,
        q.question_metadata as questionMetadata,
        s.name as subjectName,
        g.display_name as gradeName
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      JOIN grades g ON q.grade_id = g.id
      ${whereClause}
      ORDER BY q.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);

    res.json({
      questions: questions.map(q => ({
        ...q,
        options: q.options ? JSON.parse(q.options) : [],
        questionMetadata: q.questionMetadata ? JSON.parse(q.questionMetadata) : null,
        createdAt: q.createdAt,
        updatedAt: q.updatedAt
      })),
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalQuestions: total,
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    console.error('Error fetching draft questions:', error);
    res.status(500).json({
      error: 'Failed to fetch draft questions',
      code: 'FETCH_DRAFT_ERROR'
    });
  }
};

// Get single question for review
export const getQuestionForReview = async (req, res) => {
  try {
    const { id } = req.params;

    const questions = await executeQuery(`
      SELECT 
        q.*,
        s.name as subjectName,
        g.display_name as gradeName,
        g_suggested.display_name as alignment_suggested_grade_name
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      JOIN grades g ON q.grade_id = g.id
      LEFT JOIN grades g_suggested ON q.alignment_suggested_grade_id = g_suggested.id
      WHERE q.id = ?
    `, [id]);

    if (questions.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    const question = questions[0];

    // Parse JSON fields and convert snake_case to camelCase
    const parsedQuestion = {
      id: question.id,
      subjectId: question.subject_id,
      gradeId: question.grade_id,
      questionText: question.question_text,
      questionType: question.question_type,
      options: question.options ? JSON.parse(question.options) : [],
      correctOptionIndex: question.correct_option_index,
      correctAnswer: question.correct_answer,
      difficultyLevel: question.difficulty_level,
      dokLevel: question.dok_level,
      standard: question.standard,
      standardFocus: question.standard_focus,
      contentFocus: question.content_focus,
      questionMetadata: question.question_metadata ? JSON.parse(question.question_metadata) : null,
      feedbackCorrect: question.feedback_correct,
      feedbackIncorrect: question.feedback_incorrect,
      expectedTimeSec: question.expected_time_sec,
      maxTimeSec: question.max_time_sec,
      timeSource: question.time_source,
      status: question.status,
      createdBy: question.created_by,
      createdAt: question.created_at,
      updatedAt: question.updated_at,
      subjectName: question.subjectName,
      gradeName: question.gradeName,
      competencies: question.competencies ? JSON.parse(question.competencies) : [],
      lexile: question.lexile != null ? question.lexile : undefined,
      alignmentCheckedAt: question.alignment_checked_at ?? undefined,
      alignmentStatus: question.alignment_status ?? undefined,
      alignmentReason: question.alignment_reason ?? undefined,
      alignmentSuggestedDifficulty: question.alignment_suggested_difficulty ?? undefined,
      alignmentSuggestedDok: question.alignment_suggested_dok ?? undefined,
      alignmentSuggestedLexile: question.alignment_suggested_lexile ?? undefined,
      alignmentSuggestedGradeId: question.alignment_suggested_grade_id ?? undefined,
      alignmentSuggestedGradeName: question.alignment_suggested_grade_name ?? undefined
    };

    res.json({
      question: parsedQuestion
    });
  } catch (error) {
    console.error('Error fetching question for review:', error);
    res.status(500).json({
      error: 'Failed to fetch question',
      code: 'FETCH_QUESTION_ERROR'
    });
  }
};

// Update question during review (reviewer can edit)
export const updateQuestionDuringReview = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    const reviewerId = req.user.id;

    // Check if question exists
    const existing = await executeQuery('SELECT id, status FROM questions WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    // Only allow editing Draft or Operational questions (not Rejected)
    const currentStatus = existing[0].status;
    if (currentStatus === 'Rejected') {
      return res.status(400).json({
        error: 'Cannot edit rejected questions',
        code: 'CANNOT_EDIT_REJECTED'
      });
    }

    // Build update fields
    const allowedFields = [
      'question_text', 'question_type', 'options', 'correct_option_index',
      'correct_answer', 'difficulty_level', 'dok_level', 'standard',
      'standard_focus', 'content_focus', 'question_metadata',
      'feedback_correct', 'feedback_incorrect', 'expected_time_sec',
      'competencies', 'status', 'grade_id', 'lexile'
    ];

    const updateFields = [];
    const values = [];

    Object.keys(updates).forEach(key => {
      if (allowedFields.includes(key)) {
        updateFields.push(`${key} = ?`);
        // Handle JSON fields
        if (['options', 'question_metadata', 'competencies'].includes(key) && typeof updates[key] === 'object') {
          values.push(JSON.stringify(updates[key]));
        } else {
          values.push(updates[key]);
        }
      }
    });

    if (updateFields.length === 0) {
      return res.status(400).json({
        error: 'No valid fields to update',
        code: 'NO_FIELDS_TO_UPDATE'
      });
    }

    // Add reviewer as last modified by
    updateFields.push('updated_at = CURRENT_TIMESTAMP');

    await executeQuery(`
      UPDATE questions 
      SET ${updateFields.join(', ')}
      WHERE id = ?
    `, [...values, id]);

    // Get updated question
    const updated = await executeQuery(`
      SELECT 
        q.*,
        s.name as subjectName,
        g.display_name as gradeName
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      JOIN grades g ON q.grade_id = g.id
      WHERE q.id = ?
    `, [id]);

    res.json({
      success: true,
      message: 'Question updated successfully',
      question: {
        ...updated[0],
        options: updated[0].options ? JSON.parse(updated[0].options) : [],
        questionMetadata: updated[0].question_metadata ? JSON.parse(updated[0].question_metadata) : null,
        competencies: updated[0].competencies ? JSON.parse(updated[0].competencies) : []
      }
    });
  } catch (error) {
    console.error('Error updating question during review:', error);
    res.status(500).json({
      error: 'Failed to update question',
      code: 'UPDATE_QUESTION_ERROR'
    });
  }
};

// Approve question (move to Operational)
export const approveQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const { reviewNotes } = req.body;
    const reviewerId = req.user.id;

    // Check if question exists and is in Draft status
    const existing = await executeQuery('SELECT id, status, question_text FROM questions WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    if (existing[0].status !== 'Draft') {
      return res.status(400).json({
        error: 'Only draft questions can be approved',
        code: 'NOT_DRAFT_STATUS'
      });
    }

    // Update status to Operational
    await executeQuery(`
      UPDATE questions 
      SET status = 'Operational', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [id]);

    // Log the review action (optional - for audit trail)
    // This could be stored in a separate review_logs table if needed

    res.json({
      success: true,
      message: 'Question approved and moved to Operational pool',
      questionId: id,
      reviewNotes: reviewNotes || null
    });
  } catch (error) {
    console.error('Error approving question:', error);
    res.status(500).json({
      error: 'Failed to approve question',
      code: 'APPROVE_ERROR'
    });
  }
};

// Reject question (move to Rejected)
export const rejectQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    const reviewerId = req.user.id;

    // Check if question exists and is in Draft status
    const existing = await executeQuery('SELECT id, status FROM questions WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    if (existing[0].status !== 'Draft') {
      return res.status(400).json({
        error: 'Only draft questions can be rejected',
        code: 'NOT_DRAFT_STATUS'
      });
    }

    // Update status to Rejected
    await executeQuery(`
      UPDATE questions 
      SET status = 'Rejected', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [id]);

    res.json({
      success: true,
      message: 'Question rejected',
      questionId: id,
      rejectionReason: rejectionReason || null
    });
  } catch (error) {
    console.error('Error rejecting question:', error);
    res.status(500).json({
      error: 'Failed to reject question',
      code: 'REJECT_ERROR'
    });
  }
};

// Bulk approve questions
export const bulkApproveQuestions = async (req, res) => {
  try {
    const { questionIds } = req.body;
    const reviewerId = req.user.id;

    if (!Array.isArray(questionIds) || questionIds.length === 0) {
      return res.status(400).json({
        error: 'No question IDs provided',
        code: 'NO_QUESTION_IDS'
      });
    }

    // Update all draft questions in the list to Operational
    const placeholders = questionIds.map(() => '?').join(',');
    const result = await executeQuery(`
      UPDATE questions 
      SET status = 'Operational', updated_at = CURRENT_TIMESTAMP
      WHERE id IN (${placeholders}) AND status = 'Draft'
    `, questionIds);

    res.json({
      success: true,
      message: `${result.affectedRows} question(s) approved and moved to Operational pool`,
      approvedCount: result.affectedRows
    });
  } catch (error) {
    console.error('Error bulk approving questions:', error);
    res.status(500).json({
      error: 'Failed to approve questions',
      code: 'BULK_APPROVE_ERROR'
    });
  }
};

// Get review statistics
export const getReviewStats = async (req, res) => {
  try {
    const stats = await executeQuery(`
      SELECT 
        COUNT(CASE WHEN status = 'Draft' THEN 1 END) as draftCount,
        COUNT(CASE WHEN status = 'Operational' THEN 1 END) as operationalCount,
        COUNT(CASE WHEN status = 'Rejected' THEN 1 END) as rejectedCount
      FROM questions
    `);

    // Get pending by subject
    const pendingBySubject = await executeQuery(`
      SELECT 
        s.id as subjectId,
        s.name as subjectName,
        COUNT(q.id) as pendingCount
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      WHERE q.status = 'Draft'
      GROUP BY s.id, s.name
      ORDER BY pendingCount DESC
    `);

    res.json({
      stats: stats[0],
      pendingBySubject
    });
  } catch (error) {
    console.error('Error fetching review stats:', error);
    res.status(500).json({
      error: 'Failed to fetch review statistics',
      code: 'FETCH_STATS_ERROR'
    });
  }
};
