import { executeQuery } from '../config/database.js';

/**
 * IMPORTANT:
 * Your existing Maarif codebase uses:
 * - users (students: role='student', with school_id, grade_id)
 * - assessments (student_id, subject_id, grade_id, assessment_period, year, date_taken, rit_score, correct_answers, total_questions, duration_minutes, assignment_id)
 * - assessment_responses (assessment_id, question_id, is_correct, question_difficulty, question_order)
 * - questions_competencies + competencies
 *
 * This controller is implemented against THAT schema to avoid 500s.
 */

const getSchoolId = (req) => {
  // For school role users, school_id comes from token
  if (req.user?.role === 'school' && req.user.school_id) return Number(req.user.school_id);
  // Optionally allow admin to pass a schoolId
  if (req.user?.role === 'admin' && req.query.schoolId) return Number(req.query.schoolId);
  return null;
};

const normalize = (v) => (v === undefined || v === null || v === '' ? null : v);

function buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate }) {
  const where = [];
  const params = [];

  // completed assessments only
  where.push("u.role = 'student'");
  where.push('u.school_id = ?');
  params.push(schoolId);
  where.push('a.rit_score IS NOT NULL');
  // EXAM-only: practice attempts must not appear in existing reports
  where.push("(a.purpose IS NULL OR a.purpose = 'EXAM')");

  if (normalize(gradeId) && gradeId !== 'all') {
    where.push('u.grade_id = ?');
    params.push(Number(gradeId));
  }
  if (normalize(subjectId) && subjectId !== 'all') {
    where.push('a.subject_id = ?');
    params.push(Number(subjectId));
  }
  if (normalize(term) && term !== 'all') {
    // term expected in assessments.assessment_period (BOY/MOY/EOY)
    where.push('a.assessment_period = ?');
    params.push(String(term));
  }
  if (normalize(academicYear) && academicYear !== 'all') {
    // assessments store year explicitly; fall back to date_taken year if needed
    where.push('(CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)');
    params.push(Number(academicYear));
    params.push(Number(academicYear));
  }
  if (normalize(startDate)) {
    where.push('a.date_taken >= ?');
    params.push(startDate);
  }
  if (normalize(endDate)) {
    where.push('a.date_taken <= ?');
    params.push(endDate);
  }

  return { clause: `WHERE ${where.join(' AND ')}`, params };
}

function buildStudentsWhere({ schoolId, gradeId }) {
  const where = [];
  const params = [];
  where.push("role = 'student'");
  where.push('school_id = ?');
  params.push(schoolId);
  if (normalize(gradeId) && gradeId !== 'all') {
    where.push('grade_id = ?');
    params.push(Number(gradeId));
  }
  return { clause: `WHERE ${where.join(' AND ')}`, params };
}

// GET /api/reports/school-overview
// Returns current vs previous year summary rows for the analytical table
export async function getSchoolOverviewSummary(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', gradeId = 'all', subjectId = 'all', startDate, endDate } = req.query;

    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate });
    const denom = buildStudentsWhere({ schoolId, gradeId });

    const curRow = await executeQuery(
      `
      SELECT
        AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score,
        AVG(a.rit_score) AS avg_rit,
        (COUNT(DISTINCT a.student_id) / NULLIF((SELECT COUNT(*) FROM users ${denom.clause}),0)) * 100 AS participation_rate,
        (SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 60 THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0)) * 100 AS pass_rate,
        NULL AS completion_rate
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      `,
      [...cur.params, ...denom.params]
    );

    const prevYear = academicYear !== 'all' ? Number(academicYear) - 1 : null;
    const prev = prevYear
      ? buildSubmissionsWhere({ schoolId, academicYear: prevYear, term, gradeId, subjectId, startDate: null, endDate: null })
      : null;

    const prevRow = prev
      ? await executeQuery(
          `
          SELECT
            AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score,
            AVG(a.rit_score) AS avg_rit,
            (COUNT(DISTINCT a.student_id) / NULLIF((SELECT COUNT(*) FROM users ${denom.clause}),0)) * 100 AS participation_rate,
            (SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 60 THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0)) * 100 AS pass_rate,
            NULL AS completion_rate
          FROM assessments a
          JOIN users u ON u.id = a.student_id
          ${prev.clause}
          `,
          [...prev.params, ...denom.params]
        )
      : [{ avg_score: null, avg_rit: null, participation_rate: null, pass_rate: null, completion_rate: null }];

    // completion_rate requires "assigned" concept; we approximate as completed / (assessments * students)
    // if assessments.school_id exists, use it; otherwise join via students school_id.
    // Completion rate: use assignments as "assigned"; completed = assessments with assignment_id and rit_score not null
    const studentCount = await executeQuery(`SELECT COUNT(*) AS n FROM users ${denom.clause}`, denom.params);

    // Assigned = assignment_students rows for students in this school/grade filter
    const assignedRow = await executeQuery(
      `
      SELECT COUNT(*) AS n
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      WHERE u.role = 'student'
        AND u.school_id = ?
        AND (? = 'all' OR u.grade_id = ?)
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
        ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
        ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
      `,
      [
        schoolId,
        gradeId,
        Number(gradeId || 0),
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );

    const completedRow = await executeQuery(
      `
      SELECT COUNT(*) AS n
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role = 'student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        AND a.assignment_id IS NOT NULL
        AND (? = 'all' OR u.grade_id = ?)
        AND (? = 'all' OR a.subject_id = ?)
        AND (? = 'all' OR a.assessment_period = ?)
        AND (? = 'all' OR CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)
      `,
      [
        schoolId,
        gradeId,
        Number(gradeId || 0),
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0)
      ]
    );

    const assigned = Number(assignedRow?.[0]?.n || 0);
    const completed = Number(completedRow?.[0]?.n || 0);
    const completion_rate = assigned > 0 ? (completed / assigned) * 100 : 0;
    const total_students = Number(studentCount?.[0]?.n || 0);

    const current = curRow?.[0] || {};
    const previous = prevRow?.[0] || {};
    current.completion_rate = completion_rate;
    if (previous) previous.completion_rate = null;

    res.json({ current, previous, meta: { assigned, completed, total_students } });
  } catch (e) {
    console.error('getSchoolOverviewSummary error:', e);
    res.status(500).json({ error: 'Failed to fetch school overview summary' });
  }
}

// GET /api/reports/performance-trend
export async function getPerformanceTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', gradeId = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate });
    const denom = buildStudentsWhere({ schoolId, gradeId });

    const rows = await executeQuery(
      `
      SELECT
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        COUNT(*) AS assessments_taken,
        AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score,
        AVG(a.rit_score) AS avg_rit,
        (COUNT(DISTINCT a.student_id) / NULLIF((SELECT COUNT(*) FROM users ${denom.clause}),0)) * 100 AS participation_rate
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      [...cur.params, ...denom.params]
    );

    res.json({ points: rows });
  } catch (e) {
    console.error('getPerformanceTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch performance trend' });
  }
}

// GET /api/reports/growth-trend
export async function getGrowthTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', gradeId = 'all', subjectId = 'all' } = req.query;

    const rows = await executeQuery(
      `
      SELECT
        a.assessment_period AS term,
        AVG(a.rit_score) AS avg_rit
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role = 'student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
        AND (? = 'all' OR u.grade_id = ?)
        AND (? = 'all' OR a.subject_id = ?)
        AND (? = 'all' OR CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)
        AND a.assessment_period IN ('BOY','MOY','EOY')
      GROUP BY a.assessment_period
      ORDER BY FIELD(a.assessment_period,'BOY','MOY','EOY')
      `,
      [
        schoolId,
        gradeId,
        Number(gradeId || 0),
        subjectId,
        Number(subjectId || 0),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0)
      ]
    );

    const byTerm = new Map(rows.map((r) => [r.term, Number(r.avg_rit)]));
    const ordered = ['BOY', 'MOY', 'EOY']
      .filter((t) => byTerm.has(t))
      .map((t) => ({ term: t, avg_rit: byTerm.get(t) }));

    const points = ordered.map((p, idx) => ({
      ...p,
      growth: idx === 0 ? 0 : p.avg_rit - ordered[idx - 1].avg_rit
    }));

    res.json({ points });
  } catch (e) {
    console.error('getGrowthTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch growth trend' });
  }
}

// GET /api/reports/participation
export async function getParticipation(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', subjectId = 'all', term = 'all' } = req.query;

    const grades = await executeQuery(
      `SELECT u.grade_id AS gradeId, COUNT(*) AS students
       FROM users u
       WHERE u.role='student' AND u.school_id = ?
       GROUP BY u.grade_id
       ORDER BY u.grade_id`,
      [schoolId]
    );

    // Assigned per grade: assignment_students count for that grade (within subject filter)
    const assignedByGrade = await executeQuery(
      `
      SELECT u.grade_id AS gradeId, COUNT(*) AS assigned
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      WHERE u.role='student' AND u.school_id = ?
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
      GROUP BY u.grade_id
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0)
      ]
    );
    const assignedMap = new Map(assignedByGrade.map((r) => [r.gradeId, Number(r.assigned)]));

    // Completed per grade: completed assignment-backed assessments
    const completedByGrade = await executeQuery(
      `
      SELECT u.grade_id AS gradeId, COUNT(*) AS completed
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role='student' AND u.school_id = ?
        AND a.assignment_id IS NOT NULL
        AND a.rit_score IS NOT NULL
        AND (? = 'all' OR a.subject_id = ?)
        AND (? = 'all' OR a.assessment_period = ?)
        AND (? = 'all' OR CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)
      GROUP BY u.grade_id
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0)
      ]
    );
    const completedMap = new Map(completedByGrade.map((r) => [r.gradeId, Number(r.completed)]));

    const rows = grades.map((g) => {
      const assigned = assignedMap.get(g.gradeId) || 0;
      const completed = completedMap.get(g.gradeId) || 0;
      const pending = Math.max(0, assigned - completed);
      const pct = assigned > 0 ? (completed / assigned) * 100 : 0;
      return { gradeId: g.gradeId, assigned, completed, pending, completion_rate: pct };
    });

    res.json({ rows });
  } catch (e) {
    console.error('getParticipation error:', e);
    res.status(500).json({ error: 'Failed to fetch participation analysis' });
  }
}

// GET /api/reports/score-distribution
export async function getScoreDistribution(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', gradeId = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate });

    const b = await executeQuery(
      `
      SELECT
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) < 50 THEN 1 ELSE 0 END) AS b0_50,
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 50 AND ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) < 60 THEN 1 ELSE 0 END) AS b50_60,
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 60 AND ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) < 70 THEN 1 ELSE 0 END) AS b60_70,
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 70 AND ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) < 80 THEN 1 ELSE 0 END) AS b70_80,
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 80 AND ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) < 90 THEN 1 ELSE 0 END) AS b80_90,
        SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 90 THEN 1 ELSE 0 END) AS b90_100
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      `,
      cur.params
    );

    const row = b?.[0] || {};
    const rows = [
      { bucket: '0–50', count: Number(row.b0_50 || 0), min: 0, max: 50 },
      { bucket: '50–60', count: Number(row.b50_60 || 0), min: 50, max: 60 },
      { bucket: '60–70', count: Number(row.b60_70 || 0), min: 60, max: 70 },
      { bucket: '70–80', count: Number(row.b70_80 || 0), min: 70, max: 80 },
      { bucket: '80–90', count: Number(row.b80_90 || 0), min: 80, max: 90 },
      { bucket: '90–100', count: Number(row.b90_100 || 0), min: 90, max: 100 }
    ];

    res.json({ rows });
  } catch (e) {
    console.error('getScoreDistribution error:', e);
    res.status(500).json({ error: 'Failed to fetch score distribution' });
  }
}

// GET /api/reports/competency-heatmap
export async function getCompetencyHeatmap(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { subjectId = 'all' } = req.query;

    // Mastery derived from assessment_responses correctness aggregated by competency and grade
    const points = await executeQuery(
      `
      SELECT
        u.grade_id AS grade_id,
        c.id AS competency_id,
        (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0)) * 100 AS mastery_pct
      FROM assessment_responses ar
      JOIN assessments a ON a.id = ar.assessment_id
      JOIN users u ON u.id = a.student_id
      JOIN questions_competencies qc ON qc.question_id = ar.question_id
      JOIN competencies c ON c.id = qc.competency_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
        AND (? = 'all' OR a.subject_id = ?)
      GROUP BY u.grade_id, c.id
      `,
      [schoolId, subjectId, Number(subjectId || 0)]
    );

    const competencies = await executeQuery(
      `
      SELECT DISTINCT c.id
      FROM competencies c
      ${subjectId !== 'all' ? 'WHERE c.subject_id = ?' : ''}
      ORDER BY c.id
      `,
      subjectId !== 'all' ? [Number(subjectId || 0)] : []
    );

    const grades = await executeQuery(
      `SELECT DISTINCT u.grade_id AS gradeId FROM users u WHERE u.role='student' AND u.school_id = ? ORDER BY u.grade_id`,
      [schoolId]
    );

    res.json({
      points,
      competencies: competencies.map((c) => ({ id: c.id })),
      grades
    });
  } catch (e) {
    console.error('getCompetencyHeatmap error:', e);
    res.status(500).json({ error: 'Failed to fetch competency heatmap' });
  }
}

// GET /api/reports/pass-completion-trend
export async function getPassCompletionTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', gradeId = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate });
    const denom = buildStudentsWhere({ schoolId, gradeId });

    // completion approximation same as in summary: completed/(assessments*students) by month
    const rows = await executeQuery(
      `
      SELECT
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        (SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 60 THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0)) * 100 AS pass_rate,
        (COUNT(*) / NULLIF((
          (SELECT COUNT(*) FROM assignment_students ast
             JOIN users u2 ON u2.id = ast.student_id
             JOIN assignments asg ON asg.id = ast.assignment_id
             WHERE u2.role='student' AND u2.school_id = ?
               AND (? = 'all' OR u2.grade_id = ?)
               AND (? = 'all' OR asg.subject_id = ?)
               AND (? = 'all' OR asg.assessment_period = ?)
               AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
               ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
               ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
          )
        ),0)) * 100 AS completion_rate
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      [
        ...cur.params,
        schoolId,
        gradeId,
        Number(gradeId || 0),
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );

    res.json({ points: rows });
  } catch (e) {
    console.error('getPassCompletionTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch pass/completion trend' });
  }
}

// GET /api/reports/filter-options
// Provides dropdown options for filters (no dummy data)
export async function getReportFilterOptions(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const years = await executeQuery(
      `
      SELECT DISTINCT COALESCE(CAST(a.year AS UNSIGNED), YEAR(a.date_taken)) AS year
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
      ORDER BY year DESC
      `,
      [schoolId]
    );

    const grades = await executeQuery(
      `
      SELECT DISTINCT g.id AS id, g.display_name AS name
      FROM users u
      JOIN grades g ON g.id = u.grade_id
      WHERE u.role='student' AND u.school_id = ?
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
      `,
      [schoolId]
    );

    const subjects = await executeQuery(
      `
      SELECT DISTINCT s.id AS id, s.name AS name
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      JOIN subjects s ON s.id = a.subject_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
      ORDER BY s.name
      `,
      [schoolId]
    );

    res.json({
      years: years.map((r) => ({ year: r.year })),
      grades,
      subjects,
      terms: [
        { id: 'all', name: 'All' },
        { id: 'BOY', name: 'BOY' },
        { id: 'MOY', name: 'MOY' },
        { id: 'EOY', name: 'EOY' }
      ]
    });
  
  } catch (e) {
    console.error('getReportFilterOptions error:', e);
    res.status(500).json({ error: 'Failed to fetch filter options' });
  }
}




function pct(n, d) {
  const nn = Number(n || 0);
  const dd = Number(d || 0);
  return dd > 0 ? (nn / dd) * 100 : 0;
}

function quantile(sorted, q) {
  if (!sorted?.length) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] === undefined) return sorted[base];
  return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

// GET /api/reports/grade-wise/summary
export async function getGradeWiseSummary(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId: 'all', subjectId, startDate, endDate });

    // All grades (configured) — ensures grade 1..12 show even if empty
    const grades = await executeQuery(
      `SELECT g.id AS id, g.display_name AS name
       FROM grades g
       ORDER BY COALESCE(g.grade_level, 999), g.display_name`,
      []
    );

    const studentsByGrade = await executeQuery(
      `SELECT u.grade_id AS gradeId, COUNT(*) AS students
       FROM users u
       WHERE u.role='student' AND u.school_id = ?
       GROUP BY u.grade_id`,
      [schoolId]
    );
    const studentsMap = new Map(studentsByGrade.map((r) => [Number(r.gradeId), Number(r.students)]));

    const metricsByGrade = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        COUNT(*) AS assessments_taken,
        AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score,
        AVG(a.rit_score) AS avg_rit,
        (SUM(CASE WHEN ((a.correct_answers / NULLIF(a.total_questions,0)) * 100) >= 60 THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0)) * 100 AS pass_rate,
        COUNT(DISTINCT a.student_id) AS participated_students
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id
      `,
      cur.params
    );
    const metricsMap = new Map(metricsByGrade.map((r) => [Number(r.gradeId), r]));

    // Assigned vs completed (assignment-backed) per grade (used for completion/participation as "completed / assigned")
    const assignedByGrade = await executeQuery(
      `
      SELECT u.grade_id AS gradeId, COUNT(*) AS assigned
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      WHERE u.role='student' AND u.school_id = ?
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
        ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
        ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
      GROUP BY u.grade_id
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );
    const assignedMap = new Map(assignedByGrade.map((r) => [Number(r.gradeId), Number(r.assigned)]));

    const completedAssignedByGrade = await executeQuery(
      `
      SELECT u.grade_id AS gradeId, COUNT(*) AS completed
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role='student' AND u.school_id = ?
        AND a.assignment_id IS NOT NULL
        AND a.rit_score IS NOT NULL
        AND (? = 'all' OR a.subject_id = ?)
        AND (? = 'all' OR a.assessment_period = ?)
        AND (? = 'all' OR CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)
        ${normalize(startDate) ? 'AND a.date_taken >= ?' : ''}
        ${normalize(endDate) ? 'AND a.date_taken <= ?' : ''}
      GROUP BY u.grade_id
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );
    const completedAssignedMap = new Map(completedAssignedByGrade.map((r) => [Number(r.gradeId), Number(r.completed)]));

    // Growth per grade: last month avg_rit - previous month avg_rit (within filters)
    const monthlyRit = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        AVG(a.rit_score) AS avg_rit
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id, DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      cur.params
    );
    const byGradeMonths = new Map();
    for (const r of monthlyRit) {
      const gid = Number(r.gradeId);
      const arr = byGradeMonths.get(gid) || [];
      arr.push({ month: r.month, avg_rit: Number(r.avg_rit || 0) });
      byGradeMonths.set(gid, arr);
    }
    const growthMap = new Map();
    for (const [gid, arr] of byGradeMonths.entries()) {
      arr.sort((a, b) => String(a.month).localeCompare(String(b.month)));
      const n = arr.length;
      if (n >= 2) growthMap.set(gid, Number((arr[n - 1].avg_rit - arr[n - 2].avg_rit).toFixed(2)));
      else if (n === 1) growthMap.set(gid, 0);
      else growthMap.set(gid, null);
    }

    // Score box-plot stats per grade from per-student avg score
    const perStudent = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        a.student_id AS studentId,
        AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id, a.student_id
      `,
      cur.params
    );
    const scoresByGrade = new Map();
    for (const r of perStudent) {
      const gid = Number(r.gradeId);
      const arr = scoresByGrade.get(gid) || [];
      const v = Number(r.avg_score);
      if (Number.isFinite(v)) arr.push(v);
      scoresByGrade.set(gid, arr);
    }

    const rows = grades.map((g) => {
      const gid = Number(g.id);
      const students = studentsMap.get(gid) || 0;
      const m = metricsMap.get(gid) || {};
      const assigned = assignedMap.get(gid) || 0;
      const completedAssigned = completedAssignedMap.get(gid) || 0;
      const participated = Number(m.participated_students || 0);

      const avgScore = m.avg_score == null ? null : Number(m.avg_score);
      const avgRIT = m.avg_rit == null ? null : Number(m.avg_rit);
      const passRate = m.pass_rate == null ? null : Number(m.pass_rate);
      const participationRate = students > 0 ? pct(participated, students) : null;
      const completionRate = assigned > 0 ? pct(completedAssigned, assigned) : null;

      const scores = (scoresByGrade.get(gid) || []).slice().sort((a, b) => a - b);
      const scoreMin = scores.length ? quantile(scores, 0.02) : null;
      const scoreQ1 = scores.length ? quantile(scores, 0.25) : null;
      const scoreMedian = scores.length ? quantile(scores, 0.5) : null;
      const scoreQ3 = scores.length ? quantile(scores, 0.75) : null;
      const scoreMax = scores.length ? quantile(scores, 0.98) : null;

      const growth = growthMap.has(gid) ? growthMap.get(gid) : null;
      const growthNorm = growth == null ? null : Math.max(0, Math.min(100, ((Number(growth) + 5) / 15) * 100));
      const composite =
        avgScore == null || passRate == null || growthNorm == null ? null : Number(((avgScore + passRate + growthNorm) / 3).toFixed(2));

      return {
        gradeId: gid,
        gradeName: g.name,
        students,
        assigned,
        completedAssigned,
        assessmentsTaken: Number(m.assessments_taken || 0),
        avgScore,
        avgRIT,
        passRate,
        participationRate,
        completionRate,
        growth,
        scoreMin,
        scoreQ1,
        scoreMedian,
        scoreQ3,
        scoreMax,
        composite
      };
    });

    res.json({ grades: rows });
  } catch (e) {
    console.error('getGradeWiseSummary error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise summary' });
  }
}

// GET /api/reports/grade-wise/growth-trend
export async function getGradeWiseGrowthTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });
    const { academicYear = 'all', term = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId: 'all', subjectId, startDate, endDate });

    const monthly = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        AVG(a.rit_score) AS avg_rit
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id, DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      cur.params
    );

    // compute growth delta per grade per month
    const seriesByGrade = new Map();
    for (const r of monthly) {
      const gid = Number(r.gradeId);
      const arr = seriesByGrade.get(gid) || [];
      arr.push({ month: r.month, avg_rit: Number(r.avg_rit || 0) });
      seriesByGrade.set(gid, arr);
    }
    const points = [];
    const byMonth = new Map();
    for (const [gid, arr] of seriesByGrade.entries()) {
      arr.sort((a, b) => String(a.month).localeCompare(String(b.month)));
      for (let i = 0; i < arr.length; i++) {
        const g = i === 0 ? 0 : arr[i].avg_rit - arr[i - 1].avg_rit;
        const key = String(arr[i].month);
        if (!byMonth.has(key)) byMonth.set(key, { month: key });
        byMonth.get(key)[`g${gid}`] = Number(g.toFixed(2));
      }
    }
    for (const v of byMonth.values()) points.push(v);
    points.sort((a, b) => String(a.month).localeCompare(String(b.month)));
    res.json({ points });
  } catch (e) {
    console.error('getGradeWiseGrowthTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise growth trend' });
  }
}

// GET /api/reports/grade-wise/participation-trend
export async function getGradeWiseParticipationTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });
    const { academicYear = 'all', term = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId: 'all', subjectId, startDate, endDate });

    const studentsByGrade = await executeQuery(
      `SELECT u.grade_id AS gradeId, COUNT(*) AS students
       FROM users u
       WHERE u.role='student' AND u.school_id = ?
       GROUP BY u.grade_id`,
      [schoolId]
    );
    const denom = new Map(studentsByGrade.map((r) => [Number(r.gradeId), Number(r.students)]));

    const monthly = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        COUNT(DISTINCT a.student_id) AS participants
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id, DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      cur.params
    );

    const byMonth = new Map();
    for (const r of monthly) {
      const gid = Number(r.gradeId);
      const total = denom.get(gid) || 0;
      const p = pct(Number(r.participants || 0), total);
      const key = String(r.month);
      if (!byMonth.has(key)) byMonth.set(key, { month: key });
      byMonth.get(key)[`g${gid}`] = Number(p.toFixed(2));
    }
    const points = Array.from(byMonth.values()).sort((a, b) => String(a.month).localeCompare(String(b.month)));
    res.json({ points });
  } catch (e) {
    console.error('getGradeWiseParticipationTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise participation trend' });
  }
}

// GET /api/reports/grade-wise/score-trend
// Monthly average score (%) per grade (based on completed assessments).
export async function getGradeWiseScoreTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });
    const { academicYear = 'all', term = 'all', subjectId = 'all', startDate, endDate } = req.query;
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId: 'all', subjectId, startDate, endDate });

    const monthly = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        AVG((a.correct_answers / NULLIF(a.total_questions,0)) * 100) AS avg_score
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
      GROUP BY u.grade_id, DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      cur.params
    );

    const byMonth = new Map();
    for (const r of monthly) {
      const gid = Number(r.gradeId);
      const key = String(r.month);
      if (!byMonth.has(key)) byMonth.set(key, { month: key });
      byMonth.get(key)[`g${gid}`] = r.avg_score == null ? null : Number(Number(r.avg_score).toFixed(2));
    }
    const points = Array.from(byMonth.values()).sort((a, b) => String(a.month).localeCompare(String(b.month)));
    res.json({ points });
  } catch (e) {
    console.error('getGradeWiseScoreTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise score trend' });
  }
}

// GET /api/reports/grade-wise/slope
export async function getGradeWiseSlope(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });
    const { academicYear = 'all', subjectId = 'all' } = req.query;

    const rows = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        a.assessment_period AS term,
        AVG(a.rit_score) AS avg_rit
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND a.rit_score IS NOT NULL
        AND a.assessment_period IN ('BOY','MOY','EOY')
        AND (? = 'all' OR a.subject_id = ?)
        AND (? = 'all' OR CAST(a.year AS UNSIGNED) = ? OR YEAR(a.date_taken) = ?)
      GROUP BY u.grade_id, a.assessment_period
      `,
      [schoolId, subjectId, Number(subjectId || 0), academicYear, Number(academicYear || 0), Number(academicYear || 0)]
    );

    const byGrade = new Map();
    for (const r of rows) {
      const gid = Number(r.gradeId);
      if (!byGrade.has(gid)) byGrade.set(gid, { gradeId: gid, BOY: null, MOY: null, EOY: null });
      byGrade.get(gid)[String(r.term)] = Number(r.avg_rit || 0);
    }
    res.json({ rows: Array.from(byGrade.values()) });
  } catch (e) {
    console.error('getGradeWiseSlope error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise slope' });
  }
}

// GET /api/reports/assigned-completed-trend
// Monthly assigned (by assignments.start_date) vs completed (by assessments.date_taken) under same filters.
export async function getAssignedCompletedTrend(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', gradeId = 'all', subjectId = 'all', startDate, endDate } = req.query;

    // Assigned timeline (assignment_students) — month of assignment.start_date
    const assigned = await executeQuery(
      `
      SELECT
        DATE_FORMAT(asg.start_date, '%Y-%m-01') AS month,
        COUNT(*) AS assigned
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND (? = 'all' OR u.grade_id = ?)
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
        ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
        ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
      GROUP BY DATE_FORMAT(asg.start_date, '%Y-%m-01')
      ORDER BY month ASC
      `,
      [
        schoolId,
        gradeId,
        Number(gradeId || 0),
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );

    // Completed timeline (assessments) — month of assessment.date_taken
    const cur = buildSubmissionsWhere({ schoolId, academicYear, term, gradeId, subjectId, startDate, endDate });
    const completed = await executeQuery(
      `
      SELECT
        DATE_FORMAT(a.date_taken, '%Y-%m-01') AS month,
        COUNT(*) AS completed
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      ${cur.clause}
        AND a.assignment_id IS NOT NULL
      GROUP BY DATE_FORMAT(a.date_taken, '%Y-%m-01')
      ORDER BY month ASC
      `,
      cur.params
    );

    const map = new Map();
    for (const r of assigned) map.set(String(r.month), { month: r.month, assigned: Number(r.assigned || 0), completed: 0 });
    for (const r of completed) {
      const k = String(r.month);
      const curv = map.get(k) || { month: r.month, assigned: 0, completed: 0 };
      curv.completed = Number(r.completed || 0);
      map.set(k, curv);
    }
    const points = Array.from(map.values()).sort((a, b) => String(a.month).localeCompare(String(b.month)));
    res.json({ points });
  } catch (e) {
    console.error('getAssignedCompletedTrend error:', e);
    res.status(500).json({ error: 'Failed to fetch assigned/completed trend' });
  }
}

// GET /api/reports/grade-wise/assigned-by-subject
// Returns assigned counts grouped by grade and subject (for stacked bars).
export async function getGradeWiseAssignedBySubject(req, res) {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

    const { academicYear = 'all', term = 'all', subjectId = 'all', startDate, endDate } = req.query;

    const grades = await executeQuery(
      `SELECT g.id AS id, g.display_name AS name
       FROM grades g
       ORDER BY COALESCE(g.grade_level, 999), g.display_name`,
      []
    );

    const subjects = await executeQuery(
      `
      SELECT DISTINCT s.id AS id, s.name AS name
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      JOIN subjects s ON s.id = asg.subject_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
        ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
        ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
      ORDER BY s.name
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );

    const rows = await executeQuery(
      `
      SELECT
        u.grade_id AS gradeId,
        asg.subject_id AS subjectId,
        COUNT(DISTINCT ast.assignment_id) AS assigned
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments asg ON asg.id = ast.assignment_id
      WHERE u.role='student'
        AND u.school_id = ?
        AND (? = 'all' OR asg.subject_id = ?)
        AND (? = 'all' OR asg.assessment_period = ?)
        AND (? = 'all' OR asg.year = ? OR YEAR(asg.start_date) = ?)
        ${normalize(startDate) ? 'AND asg.start_date >= ?' : ''}
        ${normalize(endDate) ? 'AND asg.start_date <= ?' : ''}
      GROUP BY u.grade_id, asg.subject_id
      `,
      [
        schoolId,
        subjectId,
        Number(subjectId || 0),
        term,
        String(term),
        academicYear,
        Number(academicYear || 0),
        Number(academicYear || 0),
        ...(normalize(startDate) ? [startDate] : []),
        ...(normalize(endDate) ? [endDate] : [])
      ]
    );

    res.json({
      grades: grades.map((g) => ({ id: Number(g.id), name: g.name })),
      subjects: subjects.map((s) => ({ id: Number(s.id), name: s.name })),
      rows: rows.map((r) => ({ gradeId: Number(r.gradeId), subjectId: Number(r.subjectId), assigned: Number(r.assigned || 0) }))
    });
  } catch (e) {
    console.error('getGradeWiseAssignedBySubject error:', e);
    res.status(500).json({ error: 'Failed to fetch grade-wise assigned-by-subject' });
  }
}
