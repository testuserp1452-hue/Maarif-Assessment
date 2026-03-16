import { executeQuery } from '../config/database.js';
import { generateFocusBandRecommendation } from '../utils/geminiService.js';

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
      WHERE s.id = ? AND a.rit_score IS NOT NULL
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
        u.first_name,
        u.last_name,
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
      GROUP BY u.id, u.first_name, u.last_name, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name, u.last_name, u.first_name
    `, [schoolId]);

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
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
        /* Latest score (RIT) for this assignment, if any */
        MAX(a.rit_score) AS latest_score,
        /* Has at least one completed assessment for this assignment */
        CASE WHEN MAX(a.id) IS NOT NULL THEN 1 ELSE 0 END AS has_submitted
      FROM assignment_students ast
      JOIN users u ON ast.student_id = u.id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN assessments a 
        ON a.assignment_id = ast.assignment_id 
       AND a.student_id = u.id
      WHERE ast.assignment_id = ? AND u.school_id = ?
      GROUP BY 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        g.display_name,
        g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name, u.last_name, u.first_name
    `, [assignmentId, schoolId]);

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        username: s.username,
        gradeName: s.grade_name,
        hasSubmitted: !!s.has_submitted,
        latestScore: s.latest_score !== null ? Number(s.latest_score) : null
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
