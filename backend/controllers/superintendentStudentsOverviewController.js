import { executeQuery } from '../config/database.js';
import { getRegionalAdminSchoolIds } from './regionsController.js';

function parseCsvIds(q) {
  if (q == null || String(q).trim() === '') return [];
  return String(q)
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

/**
 * GET /regions/me/reports/students-overview
 * Aggregated dashboard + paginated student rows for superintendent / regional admin.
 */
export async function getMyRegionStudentsOverview(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const allowed = await getRegionalAdminSchoolIds(userId, role);
    if (!allowed || !allowed.length) {
      return res.json({
        kpis: {
          totalStudents: 0,
          averageScore: 0,
          averageGrowth: 0,
          completionRate: 0,
          activeAssessments: 0
        },
        performanceTrend: [],
        growthTrend: [],
        scoreDistribution: [],
        subjectPerformance: [],
        segmentation: { high: 0, medium: 0, low: 0 },
        topStudents: [],
        lowStudents: [],
        insights: [],
        students: [],
        pagination: { page: 1, totalPages: 0, total: 0, limit: 25 }
      });
    }

    let effectiveSchoolIds = [...allowed];
    const regionIds = parseCsvIds(req.query.regionIds);
    if (regionIds.length) {
      const ph = regionIds.map(() => '?').join(',');
      const rows = await executeQuery(
        `SELECT DISTINCT school_id FROM school_regions WHERE region_id IN (${ph})`,
        regionIds
      );
      const inR = new Set((rows || []).map((r) => Number(r.school_id)));
      effectiveSchoolIds = effectiveSchoolIds.filter((id) => inR.has(id));
    }
    const schoolIdsFilter = parseCsvIds(req.query.schoolIds);
    if (schoolIdsFilter.length) {
      const allow = new Set(allowed);
      effectiveSchoolIds = schoolIdsFilter.filter((id) => allow.has(id));
    }

    const gradeIds = parseCsvIds(req.query.gradeIds);
    const subjectId = req.query.subjectId ? parseInt(req.query.subjectId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;
    const sortKey = ['name', 'score', 'growth', 'completion'].includes(req.query.sortKey)
      ? req.query.sortKey
      : 'score';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const search = req.query.search ? String(req.query.search).trim() : '';

    if (!effectiveSchoolIds.length) {
      return res.json({
        kpis: {
          totalStudents: 0,
          averageScore: 0,
          averageGrowth: 0,
          completionRate: 0,
          activeAssessments: 0
        },
        performanceTrend: [],
        growthTrend: [],
        scoreDistribution: [],
        subjectPerformance: [],
        segmentation: { high: 0, medium: 0, low: 0 },
        topStudents: [],
        lowStudents: [],
        insights: [],
        students: [],
        pagination: { page, totalPages: 0, total: 0, limit }
      });
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');

    let userWhere = `u.role = 'student' AND u.school_id IN (${schPh})`;
    const userParams = [...effectiveSchoolIds];
    if (gradeIds.length) {
      userWhere += ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
      userParams.push(...gradeIds);
    }

    let assessJoin = `a.rit_score IS NOT NULL`;
    const assessParams = [];
    if (Number.isFinite(subjectId)) {
      assessJoin += ` AND a.subject_id = ?`;
      assessParams.push(subjectId);
    }
    if (startDate) {
      assessJoin += ` AND DATE(COALESCE(a.date_taken, a.created_at)) >= ?`;
      assessParams.push(startDate);
    }
    if (endDate) {
      assessJoin += ` AND DATE(COALESCE(a.date_taken, a.created_at)) <= ?`;
      assessParams.push(endDate);
    }

    const totalStudentsRow = await executeQuery(
      `SELECT COUNT(*) AS c FROM users u WHERE ${userWhere}`,
      userParams
    );
    const totalStudents = Number(totalStudentsRow[0]?.c || 0);

    const avgScoreRow = await executeQuery(
      `
      SELECT AVG(student_avg) AS avg_score FROM (
        SELECT AVG((a.rit_score / 300) * 100) AS student_avg
        FROM users u
        JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
        WHERE ${userWhere}
        GROUP BY u.id
      ) t
      `,
      [...assessParams, ...userParams]
    );
    const averageScore = Number(avgScoreRow[0]?.avg_score || 0);

    const growthRow = await executeQuery(
      `
      SELECT AVG(growth_est) AS avg_g FROM (
        SELECT
          CASE WHEN COUNT(a.id) < 2 THEN 0
          ELSE ((MAX(a.rit_score) - MIN(a.rit_score)) / NULLIF(300, 0)) * 100
          END AS growth_est
        FROM users u
        JOIN assessments a ON a.student_id = u.id AND a.rit_score IS NOT NULL
          ${Number.isFinite(subjectId) ? 'AND a.subject_id = ?' : ''}
          ${startDate ? 'AND DATE(COALESCE(a.date_taken, a.created_at)) >= ?' : ''}
          ${endDate ? 'AND DATE(COALESCE(a.date_taken, a.created_at)) <= ?' : ''}
        WHERE ${userWhere}
        GROUP BY u.id
      ) x
      `,
      [
        ...(Number.isFinite(subjectId) ? [subjectId] : []),
        ...(startDate ? [startDate] : []),
        ...(endDate ? [endDate] : []),
        ...userParams
      ]
    );
    const averageGrowth = Number(growthRow[0]?.avg_g || 0);

    const compRow = await executeQuery(
      `
      SELECT
        SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) AS completed,
        COUNT(*) AS assigned
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      WHERE ${userWhere}
      `,
      userParams
    );
    const assigned = Number(compRow[0]?.assigned || 0);
    const completed = Number(compRow[0]?.completed || 0);
    const completionRate = assigned > 0 ? (completed / assigned) * 100 : 0;

    const activeAssessRow = await executeQuery(
      `
      SELECT COUNT(DISTINCT ast.assignment_id) AS c
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      WHERE ${userWhere}
      `,
      userParams
    );
    const activeAssessments = Number(activeAssessRow[0]?.c || 0);

    const trendParams = [...assessParams, ...userParams];
    const performanceTrend = await executeQuery(
      `
      SELECT
        CONCAT(COALESCE(a.assessment_period, ''), ' ', COALESCE(a.year, '')) AS label,
        AVG((a.rit_score / 300) * 100) AS avgScore
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      WHERE ${assessJoin} AND ${userWhere}
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC,
        CASE a.assessment_period WHEN 'BOY' THEN 1 WHEN 'MOY' THEN 2 WHEN 'EOY' THEN 3 ELSE 4 END ASC
      `,
      trendParams
    );

    const growthTrend = performanceTrend.map((r) => ({
      label: String(r.label || '').trim() || 'N/A',
      avgScore: Number(r.avgScore || 0)
    }));

    const perfTrend = performanceTrend.map((r) => ({
      label: String(r.label || '').trim() || 'N/A',
      avgScore: Number(r.avgScore || 0)
    }));

    const bucketRows = await executeQuery(
      `
      SELECT bucket, COUNT(*) AS cnt FROM (
        SELECT
          u.id,
          CASE
            WHEN AVG((a.rit_score / 300) * 100) < 40 THEN '0-40'
            WHEN AVG((a.rit_score / 300) * 100) < 60 THEN '40-60'
            WHEN AVG((a.rit_score / 300) * 100) < 80 THEN '60-80'
            ELSE '80-100'
          END AS bucket
        FROM users u
        JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
        WHERE ${userWhere}
        GROUP BY u.id
      ) z
      GROUP BY bucket
      `,
      [...assessParams, ...userParams]
    );

    const orderBucket = ['0-40', '40-60', '60-80', '80-100'];
    const scoreDistribution = orderBucket.map((b) => {
      const row = (bucketRows || []).find((x) => x.bucket === b);
      return { bucket: b, count: Number(row?.cnt || 0) };
    });

    const subjRows = await executeQuery(
      `
      SELECT sub.name AS subject, AVG((a.rit_score / 300) * 100) AS avgScore
      FROM assessments a
      JOIN users u ON u.id = a.student_id
      JOIN subjects sub ON sub.id = a.subject_id
      WHERE ${assessJoin} AND ${userWhere}
      GROUP BY sub.id, sub.name
      ORDER BY sub.name ASC
      `,
      [...assessParams, ...userParams]
    );

    const subjectPerformance = (subjRows || []).map((r) => ({
      subject: r.subject || 'Subject',
      avgScore: Number(r.avgScore || 0)
    }));

    const segRow = await executeQuery(
      `
      SELECT
        SUM(CASE WHEN avgp >= 80 THEN 1 ELSE 0 END) AS high,
        SUM(CASE WHEN avgp >= 50 AND avgp < 80 THEN 1 ELSE 0 END) AS medium,
        SUM(CASE WHEN avgp < 50 THEN 1 ELSE 0 END) AS low
      FROM (
        SELECT AVG((a.rit_score / 300) * 100) AS avgp
        FROM users u
        JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
        WHERE ${userWhere}
        GROUP BY u.id
      ) t
      `,
      [...assessParams, ...userParams]
    );
    const segmentation = {
      high: Number(segRow[0]?.high || 0),
      medium: Number(segRow[0]?.medium || 0),
      low: Number(segRow[0]?.low || 0)
    };

    const topStudents = await executeQuery(
      `
      SELECT
        u.id AS studentId,
        CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) AS name,
        u.username,
        s.name AS school_name,
        MIN(r.name) AS region_name,
        AVG((a.rit_score / 300) * 100) AS avg_score
      FROM users u
      JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
      LEFT JOIN schools s ON s.id = u.school_id
      LEFT JOIN school_regions sr ON sr.school_id = u.school_id
      LEFT JOIN regions r ON r.id = sr.region_id
      WHERE ${userWhere}
      GROUP BY u.id, u.username, u.first_name, u.last_name, s.name
      ORDER BY avg_score DESC
      LIMIT 10
      `,
      [...assessParams, ...userParams]
    );

    const lowStudents = await executeQuery(
      `
      SELECT
        u.id AS studentId,
        CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) AS name,
        u.username,
        s.name AS school_name,
        MIN(r.name) AS region_name,
        AVG((a.rit_score / 300) * 100) AS avg_score
      FROM users u
      JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
      LEFT JOIN schools s ON s.id = u.school_id
      LEFT JOIN school_regions sr ON sr.school_id = u.school_id
      LEFT JOIN regions r ON r.id = sr.region_id
      WHERE ${userWhere}
      GROUP BY u.id, u.username, u.first_name, u.last_name, s.name
      HAVING AVG((a.rit_score / 300) * 100) IS NOT NULL
      ORDER BY avg_score ASC
      LIMIT 10
      `,
      [...assessParams, ...userParams]
    );

    const insights = [];
    if (totalStudents > 0 && segmentation.low > 0) {
      const pct = Math.round((segmentation.low / totalStudents) * 100);
      insights.push({
        type: 'warning',
        text: `${pct}% of students are in the low performance band (<50% avg score).`
      });
    }
    if (subjectPerformance.length > 1) {
      const weakest = [...subjectPerformance].sort((a, b) => a.avgScore - b.avgScore)[0];
      insights.push({
        type: 'info',
        text: `Lowest subject average: ${weakest.subject} (${weakest.avgScore.toFixed(1)}%).`
      });
    }

    let orderSql = 'avg_score DESC';
    if (sortKey === 'name') orderSql = `student_name ${sortDir}`;
    else if (sortKey === 'score') orderSql = `avg_score ${sortDir}`;
    else if (sortKey === 'growth') orderSql = `growth_pct ${sortDir}`;
    else if (sortKey === 'completion') orderSql = `completion_pct ${sortDir}`;

    const searchClause = search
      ? ` AND (CONCAT(u.first_name, ' ', u.last_name) LIKE ? OR u.username LIKE ?)`
      : '';
    const searchParams = search ? [`%${search}%`, `%${search}%`] : [];

    const countRow = await executeQuery(
      `
      SELECT COUNT(*) AS c FROM (
        SELECT u.id
        FROM users u
        LEFT JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
        WHERE ${userWhere}
        ${searchClause}
        GROUP BY u.id
        HAVING AVG((a.rit_score / 300) * 100) IS NOT NULL
      ) q
      `,
      [...assessParams, ...userParams, ...searchParams]
    );
    const totalFiltered = Number(countRow[0]?.c || 0);

    // MySQL prepared statements can throw ER_WRONG_ARGUMENTS for LIMIT ? OFFSET ? on nested queries;
    // limit/offset are already bounded (see page/limit parsing above).
    const safeLimit = Math.min(100, Math.max(5, Math.floor(Number(limit)) || 25));
    const safeOffset = Math.max(0, Math.floor(Number(offset)) || 0);

    const students = await executeQuery(
      `
      SELECT * FROM (
        SELECT
          u.id AS studentId,
          TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))) AS student_name,
          u.username,
          s.name AS school_name,
          MIN(r.name) AS region_name,
          g.display_name AS grade_name,
          AVG((a.rit_score / 300) * 100) AS avg_score,
          CASE WHEN COUNT(a.id) < 2 THEN 0
            ELSE ((MAX(a.rit_score) - MIN(a.rit_score)) / 300) * 100 END AS growth_pct,
          COALESCE((
            SELECT ROUND(100 * SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 1)
            FROM assignment_students ast WHERE ast.student_id = u.id
          ), 0) AS completion_pct
        FROM users u
        LEFT JOIN assessments a ON a.student_id = u.id AND ${assessJoin}
        LEFT JOIN schools s ON s.id = u.school_id
        LEFT JOIN school_regions sr ON sr.school_id = u.school_id
        LEFT JOIN regions r ON r.id = sr.region_id
        LEFT JOIN grades g ON g.id = u.grade_id
        WHERE ${userWhere}
        ${searchClause}
        GROUP BY u.id, u.username, u.first_name, u.last_name, s.name, g.display_name
      ) t
      WHERE avg_score IS NOT NULL
      ORDER BY ${orderSql}
      LIMIT ${safeLimit} OFFSET ${safeOffset}
      `,
      [...assessParams, ...userParams, ...searchParams]
    );

    const mappedStudents = (students || []).map((row) => ({
      studentId: Number(row.studentId),
      name: String(row.student_name || '').trim() || row.username || 'Student',
      school: row.school_name || '—',
      region: row.region_name || '—',
      grade: row.grade_name || '—',
      averageScore: Number(row.avg_score || 0),
      growth: Number(row.growth_pct || 0),
      completionRate: Number(row.completion_pct || 0)
    }));

    res.json({
      kpis: {
        totalStudents,
        averageScore: Number(averageScore.toFixed(1)),
        averageGrowth: Number(averageGrowth.toFixed(1)),
        completionRate: Number(completionRate.toFixed(1)),
        activeAssessments
      },
      performanceTrend: perfTrend,
      growthTrend,
      scoreDistribution,
      subjectPerformance,
      segmentation,
      topStudents: (topStudents || []).map((r) => ({
        studentId: Number(r.studentId),
        name: String(r.name || '').trim() || r.username,
        school: r.school_name || '—',
        region: r.region_name || '—',
        score: Number(r.avg_score || 0)
      })),
      lowStudents: (lowStudents || []).map((r) => ({
        studentId: Number(r.studentId),
        name: String(r.name || '').trim() || r.username,
        school: r.school_name || '—',
        region: r.region_name || '—',
        score: Number(r.avg_score || 0)
      })),
      insights,
      students: mappedStudents,
      pagination: {
        page,
        totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
        total: totalFiltered,
        limit
      }
    });
  } catch (error) {
    console.error('getMyRegionStudentsOverview error:', error);
    res.status(500).json({
      error: 'Failed to load students overview',
      code: 'STUDENTS_OVERVIEW_ERROR',
      message: error.message
    });
  }
}