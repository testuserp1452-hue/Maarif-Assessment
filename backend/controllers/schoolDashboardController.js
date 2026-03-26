import { executeQuery } from '../config/database.js';
import { generateFocusBandRecommendation } from '../utils/geminiService.js';
import { createStudent as createAdminStudent, updateStudent as updateAdminStudent, deleteStudent as deleteAdminStudent } from './adminController.js';
import bcrypt from 'bcryptjs';
import {
  getAssessmentResults as getStudentAssessmentResults,
  getCompetencyScores as getStudentCompetencyScores,
  getLexileProgressionEndpoint as getStudentLexileProgression
} from './studentController.js';

// Get school dashboard overview (for school role users)
export const getSchoolDashboard = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    // Get school statistics
    const stats = await executeQuery(`
      SELECT 
        COUNT(DISTINCT u.id) AS total_students,
        /* Total assessments = distinct assignments that have at least one student in this school */
        (
          SELECT COUNT(DISTINCT a2.id)
          FROM assignments a2
          JOIN assignment_students ast2 ON ast2.assignment_id = a2.id
          JOIN users u2 ON ast2.student_id = u2.id AND u2.school_id = s.id
        ) AS total_assessments,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) AS completed_assessments,
        AVG(a.rit_score) AS average_rit_score,
        COUNT(DISTINCT g.id) AS total_grades,
        COUNT(DISTINCT sub.id) AS total_subjects
      FROM schools s
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN subjects sub ON a.subject_id = sub.id
      WHERE s.id = ?
    `, [schoolId]);

    // Get grade distribution
    const gradeDistribution = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        COUNT(DISTINCT u.id) as student_count,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit
      FROM schools s
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      WHERE s.id = ?
      GROUP BY g.id, g.display_name
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `, [schoolId]);

    // Get subject performance
    const subjectPerformance = await executeQuery(`
      SELECT 
        sub.id as subject_id,
        sub.name as subject_name,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit,
        COUNT(DISTINCT u.id) as student_count
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN subjects sub ON a.subject_id = sub.id
      WHERE s.id = ?
      GROUP BY sub.id, sub.name
      ORDER BY sub.name
    `, [schoolId]);

    // Get recent assessments
    const recentAssessments = await executeQuery(`
      SELECT 
        a.id,
        u.first_name,
        u.last_name,
        u.username,
        sub.name as subject_name,
        g.display_name as grade_name,
        a.rit_score,
        a.assessment_period,
        a.year,
        a.date_taken
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE s.id = ? 
        AND a.rit_score IS NOT NULL
      ORDER BY a.date_taken DESC
      LIMIT 20
    `, [schoolId]);

    res.json({
      school_id: schoolId,
      statistics: stats[0] || {},
      grade_distribution: gradeDistribution,
      subject_performance: subjectPerformance,
      recent_assessments: recentAssessments
    });

  } catch (error) {
    console.error('Error fetching school dashboard:', error);
    res.status(500).json({
      error: 'Failed to fetch school dashboard',
      code: 'FETCH_SCHOOL_DASHBOARD_ERROR'
    });
  }
};

// Get all students for the current school with basic performance stats
export const getSchoolStudentsWithStats = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    const students = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.school_id,
        u.grade_section_id,
        g.id as grade_id,
        g.display_name AS grade_name,
        g.grade_level,
        COUNT(DISTINCT a.id) AS assessments_assigned,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) AS assessments_attended,
        AVG(CASE WHEN a.rit_score IS NOT NULL THEN a.rit_score END) AS average_rit
      FROM users u
      JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN assessments a ON u.id = a.student_id
      WHERE u.role = 'student' AND s.id = ?
      GROUP BY u.id, u.username, u.first_name, u.last_name, u.school_id, u.grade_section_id, g.id, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name, u.last_name, u.first_name
    `, [schoolId]);

    res.json({
      students: students.map(s => ({
        id: s.id,
        username: s.username,
        firstName: s.first_name,
        lastName: s.last_name,
        schoolId: s.school_id,
        gradeId: s.grade_id,
        gradeSectionId: s.grade_section_id || 0,
        gradeName: s.grade_name,
        assessmentsAssigned: s.assessments_assigned || 0,
        assessmentsAttended: s.assessments_attended || 0,
        averageRit: s.average_rit || 0
      }))
    });
  } catch (error) {
    console.error('Error fetching school students with stats:', error);
    res.status(500).json({
      error: 'Failed to fetch school students',
      code: 'FETCH_SCHOOL_STUDENTS_ERROR'
    });
  }
};

// Create student for the currently logged-in school
// (so school principals can add students to their own school only)
export const createSchoolStudent = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    // Force the student to be created under the current school.
    // The existing admin controller already handles hashing, validation, and optional grade section.
    req.body = {
      ...(req.body || {}),
      schoolId
    };

    return await createAdminStudent(req, res);
  } catch (error) {
    console.error('Error creating school student:', error);
    res.status(500).json({
      error: 'Failed to create student',
      code: 'CREATE_SCHOOL_STUDENT_ERROR'
    });
  }
};

// Update student for the currently logged-in school
export const updateSchoolStudent = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user?.school_id;
    const { id } = req.params; // admin controller expects req.params.id

    if (!schoolId) {
      return res.status(400).json({ error: 'School ID not found', code: 'SCHOOL_ID_MISSING' });
    }

    const studentInfo = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "student"',
      [id]
    );

    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    }

    if (Number(studentInfo[0].school_id) !== Number(schoolId)) {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    // Force correct school_id for safety (principal can only edit within their own school)
    req.body = {
      ...(req.body || {}),
      schoolId
    };

    return await updateAdminStudent(req, res);
  } catch (error) {
    console.error('Error updating school student:', error);
    res.status(500).json({ error: 'Failed to update student', code: 'UPDATE_SCHOOL_STUDENT_ERROR' });
  }
};

// Delete student for the currently logged-in school
export const deleteSchoolStudent = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user?.school_id;
    const { id } = req.params; // admin controller expects req.params.id

    if (!schoolId) {
      return res.status(400).json({ error: 'School ID not found', code: 'SCHOOL_ID_MISSING' });
    }

    const studentInfo = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "student"',
      [id]
    );

    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    }

    if (Number(studentInfo[0].school_id) !== Number(schoolId)) {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    // Unlike the admin delete endpoint, school admins must be able to delete students
    // even if they already have assessment history. We try a direct delete first.
    try {
      await executeQuery('DELETE FROM users WHERE id = ?', [id]);
      return res.json({ message: 'Student deleted successfully' });
    } catch (directErr) {
      // Fallback: delete assessment-related rows first (in case cascades are not enabled).
      const assessmentRows = await executeQuery(
        'SELECT id FROM assessments WHERE student_id = ?',
        [id]
      );
      const assessmentIds = assessmentRows.map((r) => r.id);

      if (assessmentIds.length > 0) {
        const placeholders = assessmentIds.map(() => '?').join(',');

        await executeQuery(
          `DELETE FROM competency_interpretations WHERE assessment_id IN (${placeholders})`,
          assessmentIds
        ).catch(() => {});

        await executeQuery(
          `DELETE FROM assessment_responses WHERE assessment_id IN (${placeholders})`,
          assessmentIds
        ).catch(() => {});

        await executeQuery(
          `DELETE FROM assessment_competency_breakdown WHERE assessment_id IN (${placeholders})`,
          assessmentIds
        ).catch(() => {});

        await executeQuery(
          `DELETE FROM student_competency_scores WHERE student_id = ?`,
          [id]
        ).catch(() => {});

        await executeQuery(
          `DELETE FROM assessments WHERE student_id = ?`,
          [id]
        ).catch(() => {});
      } else {
        // No assessments found; just rethrow original error.
        throw directErr;
      }

      await executeQuery('DELETE FROM users WHERE id = ?', [id]);
      return res.json({ message: 'Student deleted successfully' });
    }
  } catch (error) {
    console.error('Error deleting school student:', error);
    res.status(500).json({ error: 'Failed to delete student', code: 'DELETE_SCHOOL_STUDENT_ERROR' });
  }
};

// Import students from CSV (school role)
// Creates students that belong ONLY to the currently logged-in school (req.user.school_id).
export const importSchoolStudentsFromCSV = async (req, res) => {
  try {
    const { csvData } = req.body;
    const user = req.user;
    const schoolId = user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    if (!csvData || !Array.isArray(csvData) || csvData.length === 0) {
      return res.status(400).json({
        error: 'CSV data is required and must be an array',
        code: 'INVALID_CSV_DATA'
      });
    }

    const results = {
      success: [],
      errors: [],
      summary: {
        total: csvData.length,
        successful: 0,
        failed: 0
      }
    };

    const schoolRows = await executeQuery('SELECT id, name FROM schools WHERE id = ?', [schoolId]);
    const schoolName = schoolRows[0]?.name || null;

    // Only need grades for matching (school is forced to req.user.school_id).
    const grades = await executeQuery('SELECT id, display_name FROM grades');
    const gradeMap = new Map();
    grades.forEach((grade) => {
      gradeMap.set(grade.display_name.toLowerCase().trim(), grade.id);
      gradeMap.set(grade.display_name.trim(), grade.id);
    });

    const findGradeId = (gradeNameRaw) => {
      const gradeName = (gradeNameRaw || '').trim();
      if (!gradeName) return null;

      const normalizedGradeName = gradeName.toLowerCase();
      let gradeId = gradeMap.get(normalizedGradeName) || gradeMap.get(gradeName);

      if (!gradeId) {
        // Try fuzzy matching for common grade patterns
        const fuzzyMatch = grades.find((g) => {
          const gradeLower = g.display_name.toLowerCase();
          return (
            gradeLower.includes(normalizedGradeName) ||
            normalizedGradeName.includes(gradeLower) ||
            gradeLower.replace(/\s+/g, '') === normalizedGradeName.replace(/\s+/g, '')
          );
        });

        if (fuzzyMatch) gradeId = fuzzyMatch.id;
      }

      return gradeId || null;
    };

    for (let i = 0; i < csvData.length; i++) {
      const row = csvData[i];
      const rowNumber = i + 1; // 1-based row number for error reporting

      try {
        // Validate required fields
        if (!row.firstName || !row.lastName || !row.username || !row.password) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required fields: firstName, lastName, username, and password are required',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        const firstName = row.firstName.trim();
        const lastName = row.lastName.trim();
        const username = row.username.trim();
        const password = row.password.trim();

        // Force schoolId; grade can be optional in CSV, but best effort match.
        const gradeId = findGradeId(row.grade || '');
        const gradeName = gradeId ? grades.find((g) => g.id === gradeId)?.display_name : null;

        // Validate username uniqueness
        const existingUser = await executeQuery('SELECT id FROM users WHERE username = ?', [username]);
        if (existingUser.length > 0) {
          results.errors.push({
            row: rowNumber,
            error: `Username '${username}' already exists`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const insertResult = await executeQuery(
          'INSERT INTO users (username, password, first_name, last_name, role, school_id, grade_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [username, hashedPassword, firstName, lastName, 'student', schoolId, gradeId]
        );

        const newUserId = insertResult.insertId;

        results.success.push({
          row: rowNumber,
          userId: newUserId,
          username,
          firstName,
          lastName,
          schoolId,
          gradeId,
          schoolName,
          gradeName: gradeName || null
        });

        results.summary.successful++;
      } catch (error) {
        console.error(`Error processing row ${rowNumber}:`, error);
        results.errors.push({
          row: rowNumber,
          error: error?.message || 'Unknown error occurred',
          data: row
        });
        results.summary.failed++;
      }
    }

    res.json({
      message: 'CSV import completed',
      results
    });
  } catch (error) {
    console.error('Error importing school students from CSV:', error);
    res.status(500).json({
      error: 'Failed to import students from CSV',
      code: 'CSV_IMPORT_ERROR'
    });
  }
};

// Get all assignments that have been assigned to students in the current school
export const getSchoolAssignments = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    const assignments = await executeQuery(`
      SELECT
        a.id,
        a.name,
        a.description,
        a.assignment_mode AS mode,
        a.start_date AS startDate,
        a.end_date AS endDate,
        a.is_active AS isActive,
        s.name AS subjectName,
        g.display_name AS gradeName,
        COUNT(DISTINCT ast.student_id) AS assignedStudents,
        COUNT(DISTINCT CASE WHEN ass.id IS NOT NULL THEN ass.student_id END) AS submittedStudents
      FROM assignments a
      JOIN assignment_students ast ON ast.assignment_id = a.id
      JOIN users u ON ast.student_id = u.id AND u.school_id = ?
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      LEFT JOIN assessments ass ON ass.assignment_id = a.id AND ass.student_id = u.id
      GROUP BY
        a.id, a.name, a.description, a.assignment_mode, a.start_date, a.end_date,
        a.is_active, s.name, g.display_name
      ORDER BY a.start_date DESC, a.created_at DESC
    `, [schoolId]);

    res.json({
      assignments
    });
  } catch (error) {
    console.error('Error fetching school assignments:', error);
    res.status(500).json({
      error: 'Failed to fetch school assignments',
      code: 'FETCH_SCHOOL_ASSIGNMENTS_ERROR'
    });
  }
};

// Get students assigned to a specific assignment for the current school
export const getSchoolAssignmentStudents = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;
    const { assignmentId } = req.params;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    const students = await executeQuery(`
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        g.display_name AS grade_name,
        g.grade_level,
        /* Latest completed assessment for this assignment (by highest id where rit_score is not null) */
        la.id AS latest_assessment_id,
        /* "Score" shown in UI: percent correct from latest completed assessment */
        CASE
          WHEN la.total_questions IS NOT NULL AND la.total_questions > 0
            THEN ROUND((COALESCE(la.correct_answers, 0) * 100.0) / la.total_questions, 2)
          ELSE NULL
        END AS latest_score,
        /* Has at least one completed assessment for this assignment */
        CASE WHEN la.id IS NOT NULL THEN 1 ELSE 0 END AS has_submitted
      FROM assignment_students ast
      JOIN users u ON ast.student_id = u.id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN (
        SELECT a1.*
        FROM assessments a1
        JOIN (
          SELECT student_id, MAX(id) AS max_id
          FROM assessments
          WHERE assignment_id = ? AND rit_score IS NOT NULL
          GROUP BY student_id
        ) latest ON latest.student_id = a1.student_id AND latest.max_id = a1.id
      ) la
        ON la.assignment_id = ast.assignment_id
       AND la.student_id = u.id
      WHERE ast.assignment_id = ? AND u.school_id = ?
      ORDER BY COALESCE(g.grade_level, 999), g.display_name, u.last_name, u.first_name
    `, [assignmentId, assignmentId, schoolId]);

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        username: s.username,
        gradeName: s.grade_name,
        hasSubmitted: !!s.has_submitted,
        latestScore: s.latest_score !== null ? Number(s.latest_score) : null,
        latestAssessmentId: s.latest_assessment_id || null
      }))
    });
  } catch (error) {
    console.error('Error fetching assignment students for school:', error);
    res.status(500).json({
      error: 'Failed to fetch assignment students',
      code: 'FETCH_SCHOOL_ASSIGNMENT_STUDENTS_ERROR'
    });
  }
};

// Get questions for a specific assignment for the current school (for viewing assessment details)
export const getSchoolAssignmentQuestions = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;
    const { assignmentId } = req.params;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    const questions = await executeQuery(`
      SELECT
        aq.question_order AS question_order,
        q.id,
        q.question_text,
        q.question_type,
        q.dok_level,
        q.standard,
        q.difficulty_level,
        q.options,
        q.correct_option_index
      FROM assignments a
      JOIN assignment_students ast ON ast.assignment_id = a.id
      JOIN users u ON ast.student_id = u.id AND u.school_id = ?
      JOIN assignment_questions aq ON aq.assignment_id = a.id
      JOIN questions q ON aq.question_id = q.id
      WHERE a.id = ?
      GROUP BY
        aq.question_order,
        q.id,
        q.question_text,
        q.question_type,
        q.dok_level,
        q.standard,
        q.difficulty_level,
        q.options,
        q.correct_option_index
      ORDER BY aq.question_order
    `, [schoolId, assignmentId]);

    res.json({
      questions: questions.map(q => ({
        id: q.id,
        order: q.question_order,
        text: q.question_text,
        type: q.question_type,
        dokLevel: q.dok_level,
        standard: q.standard,
        difficultyLevel: q.difficulty_level,
        optionsJson: q.options,
        correctOptionIndex: q.correct_option_index
      }))
    });
  } catch (error) {
    console.error('Error fetching assignment questions for school:', error);
    res.status(500).json({
      error: 'Failed to fetch assignment questions',
      code: 'FETCH_SCHOOL_ASSIGNMENT_QUESTIONS_ERROR'
    });
  }
};

// Get detailed assessment report for a specific student/assessment (school view)
export const getSchoolDetailedAssessmentReport = async (req, res) => {
  try {
    const user = req.user;
    const { assessmentId, studentId } = req.params;

    if (user.role !== 'school') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Verify the student belongs to this school
    const studentInfo = await executeQuery(
      `
      SELECT u.grade_id, u.school_id
      FROM users u
      WHERE u.id = ? AND u.role = 'student'
      `,
      [studentId]
    );

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentSchoolId = studentInfo[0].school_id;
    if (studentSchoolId !== user.school_id) {
      return res.status(403).json({
        error: 'Access denied to this student',
        code: 'ACCESS_DENIED'
      });
    }

    // Get assessment details
    const assessment = await executeQuery(
      `
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.grade_id,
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
        u.username
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ? AND a.student_id = ? AND a.rit_score IS NOT NULL
      `,
      [assessmentId, studentId]
    );

    if (assessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessment[0];

    // Get detailed responses with all metadata
    const responses = await executeQuery(
      `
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
        q.dok_level,
        q.lexile,
        q.standard,
        q.expected_time_sec,
        c.name as competency_name,
        c.code as competency_code,
        c.id as competency_id
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      LEFT JOIN (
        SELECT qc.question_id, qc.competency_id
        FROM questions_competencies qc
        INNER JOIN (
          SELECT question_id, MIN(id) as min_id
          FROM questions_competencies
          GROUP BY question_id
        ) first 
          ON qc.question_id = first.question_id
         AND qc.id = first.min_id
      ) qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
      `,
      [assessmentId]
    );

    const totalDurationSeconds = assessmentData.duration_minutes
      ? assessmentData.duration_minutes * 60
      : null;
    const avgTimePerQuestion =
      totalDurationSeconds && responses.length > 0
        ? Math.round(totalDurationSeconds / responses.length)
        : null;

    const formattedResponses = responses.map((r) => {
      const expectedTime = r.expected_time_sec || 30;
      const estimatedTime = avgTimePerQuestion || expectedTime;

      let options = [];
      if (r.options) {
        try {
          options =
            typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
        } catch (e) {
          console.error('Error parsing options:', e);
          options = [];
        }
      }

      return {
        questionOrder: r.question_order,
        questionId: r.question_id,
        questionText: r.question_text,
        questionType: r.question_type,
        options,
        isCorrect: r.is_correct,
        difficulty: r.question_difficulty,
        dokLevel: r.dok_level,
        lexile: r.lexile,
        competency: {
          id: r.competency_id,
          name: r.competency_name,
          code: r.competency_code
        },
        expectedTimeSeconds: expectedTime,
        estimatedTimeSeconds: estimatedTime,
        selectedAnswer: r.selected_option_index,
        correctAnswer: r.correct_option_index
      };
    });

    res.json({
      assessment: {
        id: assessmentData.id,
        student: {
          id: assessmentData.student_id,
          firstName: assessmentData.first_name,
          lastName: assessmentData.last_name,
          username: assessmentData.username
        },
        subject: {
          id: assessmentData.subject_id,
          name: assessmentData.subject_name
        },
        gradeId: assessmentData.grade_id,
        assessmentPeriod: assessmentData.assessment_period,
        year: assessmentData.year,
        dateTaken: assessmentData.date_taken,
        durationMinutes: assessmentData.duration_minutes,
        totalQuestions: assessmentData.total_questions,
        correctAnswers: assessmentData.correct_answers,
        growthMetricScore: assessmentData.rit_score,
        lexile: assessmentData.estimated_lexile,
        lexileLow: assessmentData.estimated_lexile_low,
        lexileHigh: assessmentData.estimated_lexile_high,
        assessmentMode: assessmentData.assessment_mode
      },
      responses: formattedResponses
    });
  } catch (error) {
    console.error('Error fetching school detailed report:', error);
    res.status(500).json({
      error: 'Failed to fetch detailed report',
      code: 'FETCH_SCHOOL_DETAILED_REPORT_ERROR'
    });
  }
};

// Get all attended assessments for a specific student in the current school
export const getSchoolStudentAssessments = async (req, res) => {
  try {
    const user = req.user;
    const { studentId } = req.params;

    if (user.role !== 'school') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Verify student belongs to this school
    const studentRows = await executeQuery(
      `
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        g.display_name as grade_name
      FROM users u
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.id = ? AND u.role = 'student' AND u.school_id = ?
      `,
      [studentId, user.school_id]
    );

    if (studentRows.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const student = studentRows[0];

    // All completed assessments for this student (attended = rit_score not null)
    const assessments = await executeQuery(
      `
      SELECT
        a.id,
        a.subject_id,
        s.name as subject_name,
        a.grade_id,
        g.display_name as grade_name,
        a.assignment_id,
        asg.name as assignment_name,
        a.assessment_period,
        a.year,
        a.date_taken,
        a.assessment_mode,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.duration_minutes
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      LEFT JOIN assignments asg ON a.assignment_id = asg.id
      WHERE a.student_id = ? AND a.rit_score IS NOT NULL
      ORDER BY a.date_taken DESC, a.id DESC
      `,
      [studentId]
    );

    // Use the same basis as the School Students table:
    // assessments_assigned = all assessment rows for student
    // assessments_attended = assessment rows where rit_score is not null
    const assessmentSummaryRows = await executeQuery(
      `
      SELECT
        COUNT(DISTINCT a.id) AS assigned_count,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) AS attended_count
      FROM assessments a
      WHERE a.student_id = ?
      `,
      [studentId]
    );

    const assessmentSummary = assessmentSummaryRows[0] || { assigned_count: 0, attended_count: 0 };
    const assignedCount = Number(assessmentSummary.assigned_count || 0);
    const attendedCount = Number(assessmentSummary.attended_count || 0);
    const notAttendedCount = Math.max(0, assignedCount - attendedCount);

    res.json({
      student: {
        id: student.id,
        firstName: student.first_name,
        lastName: student.last_name,
        username: student.username,
        gradeName: student.grade_name
      },
      assessments: assessments.map((a) => ({
        id: a.id,
        subject: { id: a.subject_id, name: a.subject_name },
        grade: { id: a.grade_id, name: a.grade_name },
        assignment: a.assignment_id
          ? { id: a.assignment_id, name: a.assignment_name }
          : null,
        assessmentPeriod: a.assessment_period,
        year: a.year,
        dateTaken: a.date_taken,
        assessmentMode: a.assessment_mode,
        ritScore: a.rit_score,
        correctAnswers: a.correct_answers,
        totalQuestions: a.total_questions,
        durationMinutes: a.duration_minutes
      })),
      assignmentSummary: {
        assigned: assignedCount,
        attended: attendedCount,
        notAttended: notAttendedCount
      }
    });
  } catch (error) {
    console.error('Error fetching school student assessments:', error);
    res.status(500).json({
      error: 'Failed to fetch student assessments',
      code: 'FETCH_SCHOOL_STUDENT_ASSESSMENTS_ERROR'
    });
  }
};

// Proxy the student "results/detailed" response for school role (same shape as student ResultsPage expects)
export const getSchoolStudentAssessmentResults = async (req, res) => {
  try {
    const user = req.user;
    const { studentId, assessmentId } = req.params;

    if (user.role !== 'school') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    // Verify student belongs to this school
    const studentInfo = await executeQuery(
      `SELECT id FROM users WHERE id = ? AND role = 'student' AND school_id = ?`,
      [studentId, user.school_id]
    );
    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    }

    const originalUser = req.user;
    try {
      req.user = { ...req.user, id: Number(studentId) };
      req.params = { ...req.params, assessmentId: String(assessmentId) };
      return await getStudentAssessmentResults(req, res);
    } finally {
      req.user = originalUser;
    }
  } catch (error) {
    console.error('Error proxying school assessment results:', error);
    res.status(500).json({ error: 'Failed to fetch assessment results', code: 'FETCH_SCHOOL_RESULTS_ERROR' });
  }
};

export const getSchoolStudentAssessmentCompetencies = async (req, res) => {
  try {
    const user = req.user;
    const { studentId, assessmentId } = req.params;

    if (user.role !== 'school') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const studentInfo = await executeQuery(
      `SELECT id FROM users WHERE id = ? AND role = 'student' AND school_id = ?`,
      [studentId, user.school_id]
    );
    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    }

    const originalUser = req.user;
    try {
      req.user = { ...req.user, id: Number(studentId) };
      req.params = { ...req.params, assessmentId: String(assessmentId) };
      return await getStudentCompetencyScores(req, res);
    } finally {
      req.user = originalUser;
    }
  } catch (error) {
    console.error('Error proxying school competency scores:', error);
    res.status(500).json({ error: 'Failed to fetch competency scores', code: 'FETCH_SCHOOL_COMPETENCY_ERROR' });
  }
};

export const getSchoolStudentAssessmentLexileProgression = async (req, res) => {
  try {
    const user = req.user;
    const { studentId, assessmentId } = req.params;

    if (user.role !== 'school') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const studentInfo = await executeQuery(
      `SELECT id FROM users WHERE id = ? AND role = 'student' AND school_id = ?`,
      [studentId, user.school_id]
    );
    if (studentInfo.length === 0) {
      return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    }

    const originalUser = req.user;
    try {
      req.user = { ...req.user, id: Number(studentId) };
      req.params = { ...req.params, assessmentId: String(assessmentId) };
      return await getStudentLexileProgression(req, res);
    } finally {
      req.user = originalUser;
    }
  } catch (error) {
    console.error('Error proxying school lexile progression:', error);
    res.status(500).json({ error: 'Failed to fetch lexile progression', code: 'FETCH_SCHOOL_LEXILE_ERROR' });
  }
};

// Get school reports by grade
export const getSchoolReportsByGrade = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;
    const { gradeId, subjectId, period, year } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    let query = `
      SELECT 
        a.id,
        u.id as student_id,
        u.first_name,
        u.last_name,
        u.username,
        sub.id as subject_id,
        sub.name as subject_name,
        g.id as grade_id,
        g.display_name as grade_name,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.assessment_period,
        a.year,
        a.date_taken,
        a.assessment_mode
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE s.id = ? AND a.rit_score IS NOT NULL
    `;

    const params = [schoolId];

    if (gradeId) {
      query += ' AND g.id = ?';
      params.push(gradeId);
    }

    if (subjectId) {
      query += ' AND sub.id = ?';
      params.push(subjectId);
    }

    if (period) {
      query += ' AND a.assessment_period = ?';
      params.push(period);
    }

    if (year) {
      query += ' AND a.year = ?';
      params.push(year);
    }

    query += ' ORDER BY a.date_taken DESC, g.grade_level, u.last_name, u.first_name';

    const assessments = await executeQuery(query, params);

    res.json({
      assessments: assessments.map(a => ({
        id: a.id,
        student: {
          id: a.student_id,
          firstName: a.first_name,
          lastName: a.last_name,
          username: a.username
        },
        subject: {
          id: a.subject_id,
          name: a.subject_name
        },
        grade: {
          id: a.grade_id,
          name: a.grade_name
        },
        ritScore: a.rit_score,
        correctAnswers: a.correct_answers,
        totalQuestions: a.total_questions,
        assessmentPeriod: a.assessment_period,
        year: a.year,
        dateTaken: a.date_taken,
        assessmentMode: a.assessment_mode
      }))
    });

  } catch (error) {
    console.error('Error fetching school reports:', error);
    res.status(500).json({
      error: 'Failed to fetch school reports',
      code: 'FETCH_SCHOOL_REPORTS_ERROR'
    });
  }
};

// Get school growth snapshot with AI recommendations
export const getSchoolGrowthSnapshot = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    // Get current and previous term averages for growth calculation
    const currentTerm = await executeQuery(`
      SELECT 
        AVG(a.rit_score) as current_avg,
        COUNT(DISTINCT a.id) as current_count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE u.school_id = ? 
        AND a.rit_score IS NOT NULL
        AND a.date_taken >= DATE_SUB(NOW(), INTERVAL 3 MONTH)
    `, [schoolId]);

    const previousTerm = await executeQuery(`
      SELECT 
        AVG(a.rit_score) as previous_avg,
        COUNT(DISTINCT a.id) as previous_count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE u.school_id = ? 
        AND a.rit_score IS NOT NULL
        AND a.date_taken >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
        AND a.date_taken < DATE_SUB(NOW(), INTERVAL 3 MONTH)
    `, [schoolId]);

    // Get students on track (above average or improving)
    const onTrackStudents = await executeQuery(`
      SELECT COUNT(DISTINCT u.id) as on_track_count
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      WHERE u.school_id = ? 
        AND u.role = 'student'
        AND a.rit_score IS NOT NULL
        AND a.rit_score >= (
          SELECT AVG(a2.rit_score) 
          FROM assessments a2 
          JOIN users u2 ON a2.student_id = u2.id 
          WHERE u2.school_id = ? AND a2.rit_score IS NOT NULL
        )
    `, [schoolId, schoolId]);

    // Get score band distribution
    const scoreBands = await executeQuery(`
      SELECT 
        CASE 
          WHEN a.rit_score < 160 THEN 'Very Low'
          WHEN a.rit_score < 180 THEN 'Low'
          WHEN a.rit_score < 220 THEN 'Medium'
          WHEN a.rit_score < 260 THEN 'High'
          ELSE 'Very High'
        END as band,
        COUNT(*) as count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE u.school_id = ? AND a.rit_score IS NOT NULL
      GROUP BY band
    `, [schoolId]);

    const totalAssessments = scoreBands.reduce((sum, b) => sum + (b.count || 0), 0);
    const bandData = [
      { label: 'Very Low', range: '< 160', value: 0, percent: 0 },
      { label: 'Low', range: '160 - 179', value: 0, percent: 0 },
      { label: 'Medium', range: '180 - 219', value: 0, percent: 0 },
      { label: 'High', range: '220 - 259', value: 0, percent: 0 },
      { label: 'Very High', range: '≥ 260', value: 0, percent: 0 }
    ];

    scoreBands.forEach(b => {
      const band = bandData.find(bd => bd.label === b.band);
      if (band) {
        band.value = b.count || 0;
        band.percent = totalAssessments > 0 ? Math.round((band.value / totalAssessments) * 100) : 0;
      }
    });

    // Get school name
    const school = await executeQuery('SELECT name FROM schools WHERE id = ?', [schoolId]);
    const schoolName = school[0]?.name || 'School';

    // Get total students
    const totalStudents = await executeQuery(`
      SELECT COUNT(*) as count FROM users WHERE school_id = ? AND role = 'student'
    `, [schoolId]);

    const totalStudentsCount = totalStudents[0]?.count || 0;
    const currentAvg = currentTerm[0]?.current_avg || 0;
    const previousAvg = previousTerm[0]?.previous_avg || 0;
    const growthPoints = Math.round((currentAvg - previousAvg) || 0);
    const onTrackCount = onTrackStudents[0]?.on_track_count || 0;

    // Generate AI recommendation
    let aiRecommendation;
    try {
      aiRecommendation = await generateFocusBandRecommendation({
        scoreBands: bandData,
        totalStudents: totalStudentsCount,
        averageRIT: currentAvg,
        schoolName
      });
    } catch (error) {
      console.error('Error generating AI recommendation:', error);
      // Fallback
      const sorted = [...bandData].sort((a, b) => (b.value || 0) - (a.value || 0));
      const topBand = sorted[0];
      aiRecommendation = {
        focusBand: topBand?.label || 'Medium',
        recommendation: `Focus on the ${topBand?.label || 'Medium'} growth band which has the highest number of students (${topBand?.value || 0} students, ${topBand?.percent || 0}%).`,
        priority: topBand?.value > totalStudentsCount * 0.3 ? 'High' : 'Medium'
      };
    }

    res.json({
      growthVsLastTerm: {
        points: growthPoints,
        currentAverage: Math.round(currentAvg),
        previousAverage: previousAvg ? Math.round(previousAvg) : null
      },
      onTrackStudents: {
        count: onTrackCount,
        total: totalStudentsCount,
        percentage: totalStudentsCount > 0 ? Math.round((onTrackCount / totalStudentsCount) * 100) : 0
      },
      focusBand: aiRecommendation
    });

  } catch (error) {
    console.error('Error fetching school growth snapshot:', error);
    res.status(500).json({
      error: 'Failed to fetch school growth snapshot',
      code: 'FETCH_GROWTH_SNAPSHOT_ERROR'
    });
  }
};

// Get school student comparisons
export const getSchoolStudentComparisons = async (req, res) => {
  try {
    const user = req.user;
    const schoolId = user.school_id;
    const { gradeId, subjectId } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID not found',
        code: 'SCHOOL_ID_MISSING'
      });
    }

    let query = `
      SELECT 
        u.id as student_id,
        u.first_name,
        u.last_name,
        u.username,
        g.id as grade_id,
        g.display_name as grade_name,
        sub.id as subject_id,
        sub.name as subject_name,
        AVG(a.rit_score) as average_rit,
        COUNT(a.id) as assessment_count,
        MAX(a.rit_score) as max_rit,
        MIN(a.rit_score) as min_rit
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE s.id = ?
    `;

    const params = [schoolId];

    if (gradeId) {
      query += ' AND g.id = ?';
      params.push(gradeId);
    }

    if (subjectId) {
      query += ' AND sub.id = ?';
      params.push(subjectId);
    }

    query += `
      GROUP BY u.id, u.first_name, u.last_name, u.username, g.id, g.display_name, sub.id, sub.name
      ORDER BY g.grade_level, g.display_name, average_rit DESC
    `;

    const comparisons = await executeQuery(query, params);

    res.json({
      comparisons: comparisons.map(c => ({
        student: {
          id: c.student_id,
          firstName: c.first_name,
          lastName: c.last_name,
          username: c.username
        },
        grade: {
          id: c.grade_id,
          name: c.grade_name
        },
        subject: {
          id: c.subject_id,
          name: c.subject_name
        },
        averageRit: parseFloat(c.average_rit) || 0,
        assessmentCount: c.assessment_count,
        maxRit: c.max_rit,
        minRit: c.min_rit
      }))
    });

  } catch (error) {
    console.error('Error fetching student comparisons:', error);
    res.status(500).json({
      error: 'Failed to fetch student comparisons',
      code: 'FETCH_STUDENT_COMPARISONS_ERROR'
    });
  }
};
