import { executeQuery } from '../config/database.js';

// Get teacher dashboard overview
export const getTeacherDashboard = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Get teacher's assigned grades
    const gradeAssignments = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level
      FROM teacher_grade_assignments tga
      JOIN grades g ON tga.grade_id = g.id
      WHERE tga.teacher_id = ?
      ORDER BY g.grade_level, g.display_name
    `, [teacherId]);

    const gradeIds = gradeAssignments.map(ga => ga.grade_id);

    if (gradeIds.length === 0) {
      return res.json({
        teacher_id: teacherId,
        assigned_grades: [],
        statistics: {},
        recent_assessments: []
      });
    }

    // Get statistics for assigned grades
    const stats = await executeQuery(`
      SELECT 
        COUNT(DISTINCT u.id) as total_students,
        COUNT(DISTINCT a.id) as total_assessments,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as completed_assessments,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT sub.id) as total_subjects
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      WHERE u.school_id = ? AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) AND u.role = 'student'
    `, [user.school_id, ...gradeIds]);

    // Get grade-wise statistics
    const gradeStats = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        COUNT(DISTINCT u.id) as student_count,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit
      FROM users u
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) AND u.role = 'student'
      GROUP BY g.id, g.display_name
      ORDER BY g.grade_level, g.display_name
    `, [user.school_id, ...gradeIds]);

    // Get recent assessments for assigned grades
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
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) AND u.role = 'student' AND a.rit_score IS NOT NULL
      ORDER BY a.date_taken DESC
      LIMIT 20
    `, [user.school_id, ...gradeIds]);

    res.json({
      teacher_id: teacherId,
      assigned_grades: gradeAssignments.map(ga => ({
        id: ga.grade_id,
        name: ga.grade_name,
        gradeLevel: ga.grade_level
      })),
      statistics: stats[0] || {},
      grade_statistics: gradeStats,
      recent_assessments: recentAssessments
    });

  } catch (error) {
    console.error('Error fetching teacher dashboard:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher dashboard',
      code: 'FETCH_TEACHER_DASHBOARD_ERROR'
    });
  }
};

// Get teacher reports by grade (or all assigned grades when gradeId omitted)
export const getTeacherReportsByGrade = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId, period, year } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ assessments: [] });
    }

    const gradePlaceholders = gradeIds.map(() => '?').join(',');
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
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? AND a.grade_id IN (${gradePlaceholders}) AND u.role = 'student' AND a.rit_score IS NOT NULL
    `;

    const params = [user.school_id, ...gradeIds];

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

    query += ' ORDER BY a.date_taken DESC, u.last_name, u.first_name';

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
    console.error('Error fetching teacher reports:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher reports',
      code: 'FETCH_TEACHER_REPORTS_ERROR'
    });
  }
};

// Get teacher student comparisons
export const getTeacherStudentComparisons = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Get teacher's assigned grades
    let gradeIds;
    if (gradeId) {
      // Verify teacher has access to this grade
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );

      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({
        comparisons: []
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
      FROM users u
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) AND u.role = 'student'
    `;

    const params = [user.school_id, ...gradeIds];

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

// Get students for a specific grade or all assigned grades (when gradeId omitted)
export const getTeacherStudentsByGrade = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ students: [] });
    }

    const placeholders = gradeIds.map(() => '?').join(',');
    const students = await executeQuery(`
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        g.id as grade_id,
        g.display_name as grade_name,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit_score,
        MAX(a.rit_score) as max_rit_score,
        MIN(a.rit_score) as min_rit_score
      FROM users u
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN grades g ON u.grade_id = g.id
      WHERE u.school_id = ? AND u.grade_id IN (${placeholders}) AND u.role = 'student'
      GROUP BY u.id, u.first_name, u.last_name, u.username, g.id, g.display_name
      ORDER BY g.grade_level, g.display_name, u.last_name, u.first_name
    `, [user.school_id, ...gradeIds]);

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        username: s.username,
        grade: {
          id: s.grade_id,
          name: s.grade_name
        },
        assessmentCount: s.assessment_count || 0,
        averageRitScore: s.average_rit_score ? parseFloat(s.average_rit_score) : null,
        maxRitScore: s.max_rit_score ? parseFloat(s.max_rit_score) : null,
        minRitScore: s.min_rit_score ? parseFloat(s.min_rit_score) : null
      }))
    });

  } catch (error) {
    console.error('Error fetching students by grade:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_STUDENTS_ERROR'
    });
  }
};

// Get detailed assessment report for a student
export const getTeacherDetailedAssessmentReport = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { assessmentId, studentId } = req.params;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Verify teacher has access to this student's grade
    const studentInfo = await executeQuery(`
      SELECT u.grade_id, u.school_id
      FROM users u
      WHERE u.id = ? AND u.role = 'student'
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentGradeId = studentInfo[0].grade_id;
    const studentSchoolId = studentInfo[0].school_id;

    // Verify teacher has access to this grade and school
    const gradeAccess = await executeQuery(
      'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
      [teacherId, studentGradeId]
    );

    if (gradeAccess.length === 0 || user.school_id !== studentSchoolId) {
      return res.status(403).json({
        error: 'Access denied to this student',
        code: 'ACCESS_DENIED'
      });
    }

    // Get assessment details
    const assessment = await executeQuery(`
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
    `, [assessmentId, studentId]);

    if (assessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessment[0];

    // Get detailed responses with all metadata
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
        INNER JOIN (SELECT question_id, MIN(id) as min_id FROM questions_competencies GROUP BY question_id) first 
        ON qc.question_id = first.question_id AND qc.id = first.min_id
      ) qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Calculate time per question (average if duration available)
    const totalDurationSeconds = assessmentData.duration_minutes ? assessmentData.duration_minutes * 60 : null;
    const avgTimePerQuestion = totalDurationSeconds && responses.length > 0 
      ? Math.round(totalDurationSeconds / responses.length) 
      : null;

    // Group by DOK level
    const dokDistribution = responses.reduce((acc, r) => {
      const dok = r.dok_level || 0;
      if (!acc[dok]) {
        acc[dok] = { total: 0, correct: 0, questions: [] };
      }
      acc[dok].total++;
      if (r.is_correct) acc[dok].correct++;
      acc[dok].questions.push({
        questionOrder: r.question_order,
        difficulty: r.question_difficulty,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Lexile ranges (for English subjects)
    const lexileDistribution = responses.reduce((acc, r) => {
      if (!r.lexile) return acc;
      let range = 'Not Set';
      const lex = Number(r.lexile);
      if (lex >= 0 && lex <= 200) range = '0-200';
      else if (lex <= 400) range = '201-400';
      else if (lex <= 600) range = '401-600';
      else if (lex <= 800) range = '601-800';
      else if (lex <= 1000) range = '801-1000';
      else if (lex <= 1200) range = '1001-1200';
      else if (lex <= 1400) range = '1201-1400';
      else if (lex <= 1600) range = '1401-1600';
      else if (lex <= 1800) range = '1601-1800';
      else if (lex <= 2000) range = '1801-2000';

      if (!acc[range]) {
        acc[range] = { total: 0, correct: 0, questions: [] };
      }
      acc[range].total++;
      if (r.is_correct) acc[range].correct++;
      acc[range].questions.push({
        questionOrder: r.question_order,
        lexile: lex,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Growth Metric ranges
    const growthMetricDistribution = responses.reduce((acc, r) => {
      const diff = r.question_difficulty || 0;
      let range = 'Not Set';
      if (diff >= 100 && diff <= 150) range = '100-150';
      else if (diff <= 200) range = '151-200';
      else if (diff <= 250) range = '201-250';
      else if (diff <= 300) range = '251-300';
      else if (diff <= 350) range = '301-350';

      if (!acc[range]) {
        acc[range] = { total: 0, correct: 0, questions: [] };
      }
      acc[range].total++;
      if (r.is_correct) acc[range].correct++;
      acc[range].questions.push({
        questionOrder: r.question_order,
        difficulty: diff,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Competency
    const competencyDistribution = responses.reduce((acc, r) => {
      const compId = r.competency_id;
      const compName = r.competency_name || 'No Competency';
      const compCode = r.competency_code || '';
      const key = compId ? `${compId}` : 'none';

      if (!acc[key]) {
        acc[key] = {
          competencyId: compId,
          competencyName: compName,
          competencyCode: compCode,
          total: 0,
          correct: 0,
          questions: []
        };
      }
      acc[key].total++;
      if (r.is_correct) acc[key].correct++;
      acc[key].questions.push({
        questionOrder: r.question_order,
        difficulty: r.question_difficulty,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Format responses with time estimates
    const formattedResponses = responses.map((r, index) => {
      const expectedTime = r.expected_time_sec || 30;
      const estimatedTime = avgTimePerQuestion || expectedTime;
      
      // Parse options JSON string if it exists
      let options = [];
      if (r.options) {
        try {
          options = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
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
        options: options,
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
      responses: formattedResponses,
      distributions: {
        dok: Object.entries(dokDistribution).map(([level, data]) => ({
          level: parseInt(level) || 0,
          label: level === '0' ? 'Not Set' : `DOK ${level}`,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        lexile: Object.entries(lexileDistribution).map(([range, data]) => ({
          range,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        growthMetric: Object.entries(growthMetricDistribution).map(([range, data]) => ({
          range,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        competency: await (async () => {
          const list = Object.values(competencyDistribution).map((data) => ({
            competencyId: data.competencyId,
            competencyName: data.competencyName,
            competencyCode: data.competencyCode,
            total: data.total,
            correct: data.correct,
            accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
          }));
          if (list.length === 0) return list;
          let stored = [];
          try {
            stored = await executeQuery(
              'SELECT competency_id as competencyId, interpretation FROM competency_interpretations WHERE assessment_id = ?',
              [assessmentId]
            );
          } catch (e) {
            // Table might not exist
          }
          const byComp = {};
          for (const row of stored) byComp[row.competencyId] = row.interpretation;
          return list.map((item) => ({
            ...item,
            interpretation: (byComp[item.competencyId] || '').trim() || null
          }));
        })()
      },
      timing: {
        totalDurationMinutes: assessmentData.duration_minutes,
        totalDurationSeconds: totalDurationSeconds,
        averageTimePerQuestion: avgTimePerQuestion,
        totalQuestions: responses.length
      }
    });

  } catch (error) {
    console.error('Error fetching detailed assessment report:', error);
    res.status(500).json({
      error: 'Failed to fetch detailed assessment report',
      code: 'FETCH_DETAILED_REPORT_ERROR'
    });
  }
};