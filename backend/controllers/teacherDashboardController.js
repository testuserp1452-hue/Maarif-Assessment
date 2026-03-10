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

// Get teacher reports by grade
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
      WHERE u.school_id = ? AND a.grade_id = ? AND u.role = 'student' AND a.rit_score IS NOT NULL
    `;

    const params = [user.school_id, gradeId];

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
