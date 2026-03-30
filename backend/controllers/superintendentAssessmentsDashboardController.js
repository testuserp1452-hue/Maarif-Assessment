import { executeQuery } from '../config/database.js';
import { getRegionalAdminSchoolIds } from './regionsController.js';

function parseCsvIds(q) {
  if (q == null || String(q).trim() === '') return [];
  return String(q)
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

function emptyDashboard(page, limit) {
  return {
    kpis: {
      totalAssessments: 0,
      activeAssessments: 0,
      completedAssignmentsCount: 0,
      averageScorePct: 0,
      averageCompletionRatePct: 0,
      averageParticipationRatePct: 0
    },
    statusDistribution: [
      { key: 'not_started', name: 'Not Started', value: 0, pct: 0 },
      { key: 'in_progress', name: 'In Progress', value: 0, pct: 0 },
      { key: 'completed', name: 'Completed', value: 0, pct: 0 }
    ],
    performanceComparison: [],
    completionTrend: [],
    participationByAssessment: [],
    insights: [],
    topAssessments: [],
    lowAssessments: [],
    tableRows: [],
    pagination: { page, totalPages: 0, total: 0, limit }
  };
}

/**
 * GET /regions/me/reports/assessments-dashboard
 */
export async function getMyRegionAssessmentsDashboard(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 15));
    const offset = (page - 1) * limit;
    const safeLimit = Math.min(100, Math.max(5, Math.floor(Number(limit)) || 15));
    const safeOffset = Math.max(0, Math.floor(Number(offset)) || 0);

    const sortKey = ['name', 'score', 'completion', 'participation', 'students'].includes(req.query.sortKey)
      ? req.query.sortKey
      : 'score';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const search = req.query.search ? String(req.query.search).trim() : '';
    const assignmentStatus = req.query.assignmentStatus
      ? String(req.query.assignmentStatus).toLowerCase()
      : 'all';
    const assignmentIdFilter = req.query.assignmentId ? parseInt(req.query.assignmentId, 10) : null;

    const allowed = await getRegionalAdminSchoolIds(userId, role);
    if (!allowed || !allowed.length) {
      return res.json(emptyDashboard(page, limit));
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

    if (!effectiveSchoolIds.length) {
      return res.json(emptyDashboard(page, limit));
    }

    const gradeIds = parseCsvIds(req.query.gradeIds);
    const subjectId = req.query.subjectId ? parseInt(req.query.subjectId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const baseParams = [...effectiveSchoolIds];

    let assignClause = '';
    const assignParams = [];
    if (Number.isFinite(subjectId)) {
      assignClause += ' AND a.subject_id = ?';
      assignParams.push(subjectId);
    }
    if (startDate) {
      assignClause += ' AND DATE(a.created_at) >= ?';
      assignParams.push(startDate);
    }
    if (endDate) {
      assignClause += ' AND DATE(a.created_at) <= ?';
      assignParams.push(endDate);
    }
    if (search) {
      assignClause += ' AND a.name LIKE ?';
      assignParams.push(`%${search}%`);
    }
    if (Number.isFinite(assignmentIdFilter)) {
      assignClause += ' AND a.id = ?';
      assignParams.push(assignmentIdFilter);
    }

    let gradeClause = '';
    if (gradeIds.length) {
      gradeClause = ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
      assignParams.push(...gradeIds);
    }

    const scopeWhere = `u.role = 'student' AND u.school_id IN (${schPh})${gradeClause} ${assignClause}`;

    const ritSub = `(SELECT MAX(ass.rit_score) FROM assessments ass WHERE ass.assignment_id = ast.assignment_id AND ass.student_id = ast.student_id AND ass.rit_score IS NOT NULL)`;

    const qParams = [...baseParams, ...assignParams];

    const statusSql = `
      SELECT
        SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) AS completed_slots,
        SUM(CASE
          WHEN ast.is_completed = 0 AND (${ritSub}) IS NOT NULL THEN 1
          ELSE 0
        END) AS in_progress_slots,
        SUM(CASE
          WHEN ast.is_completed = 0 AND (${ritSub}) IS NULL THEN 1
          ELSE 0
        END) AS not_started_slots
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments a ON a.id = ast.assignment_id
      WHERE ${scopeWhere}
    `;

    const kpiSql = `
      SELECT
        COUNT(DISTINCT a.id) AS total_assignments,
        SUM(CASE WHEN a.is_active = 1 AND (a.end_date IS NULL OR a.end_date >= CURDATE())
          AND (a.start_date IS NULL OR a.start_date <= CURDATE()) THEN 1 ELSE 0 END) AS active_cnt,
        AVG(agg.avg_score_pct) AS avg_score_all,
        AVG(agg.completion_pct) AS avg_completion_all,
        AVG(agg.participation_pct) AS avg_participation_all
      FROM (
        SELECT
          a.id,
          AVG((${ritSub}) / 300 * 100) AS avg_score_pct,
          100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completion_pct,
          100 * SUM(CASE WHEN ast.is_completed = 1 OR (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participation_pct,
          SUM(ast.is_completed = 1) AS done_c,
          COUNT(*) AS ac
        FROM assignment_students ast
        JOIN users u ON u.id = ast.student_id
        JOIN assignments a ON a.id = ast.assignment_id
        WHERE ${scopeWhere}
        GROUP BY a.id
      ) agg
      JOIN assignments a ON a.id = agg.id
      WHERE 1=1
    `;

    const completedSql = `
      SELECT COUNT(*) AS c FROM (
        SELECT a.id
        FROM assignment_students ast
        JOIN users u ON u.id = ast.student_id
        JOIN assignments a ON a.id = ast.assignment_id
        WHERE ${scopeWhere}
        GROUP BY a.id
        HAVING SUM(ast.is_completed = 1) = COUNT(*) AND COUNT(*) > 0
      ) t
    `;

    const trendSql = `
      SELECT DATE(ast.completed_at) AS d, COUNT(*) AS n
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments a ON a.id = ast.assignment_id
      WHERE ${scopeWhere}
        AND ast.is_completed = 1
        AND ast.completed_at IS NOT NULL
      GROUP BY DATE(ast.completed_at)
      ORDER BY d ASC
      LIMIT 120
    `;

    const slotsSql = `
      SELECT COUNT(*) AS c
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments a ON a.id = ast.assignment_id
      WHERE ${scopeWhere}
    `;

    const aggSql = `
      SELECT
        a.id AS assignmentId,
        a.name AS assignmentName,
        a.is_active AS isActive,
        a.start_date AS startDate,
        a.end_date AS endDate,
        sub.name AS subjectName,
        g.display_name AS gradeName,
        COUNT(*) AS assigned,
        SUM(ast.is_completed = 1) AS completed,
        AVG((${ritSub}) / 300 * 100) AS avgScorePct,
        100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completionPct,
        100 * SUM(CASE WHEN ast.is_completed = 1 OR (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participationPct,
        SUM(CASE WHEN ast.is_completed = 0 AND (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) AS inProgressCount
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      JOIN assignments a ON a.id = ast.assignment_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN grades g ON g.id = a.grade_id
      WHERE ${scopeWhere}
      GROUP BY a.id, a.name, a.is_active, a.start_date, a.end_date, sub.name, g.display_name
    `;

    const [statusRows, kpiRow, completedAssignmentsRow, trendRows, totalAssignedSlots, aggRows] = await Promise.all([
      executeQuery(statusSql, qParams),
      executeQuery(kpiSql, qParams),
      executeQuery(completedSql, qParams),
      executeQuery(trendSql, qParams),
      executeQuery(slotsSql, qParams),
      executeQuery(aggSql, qParams)
    ]);

    const cs = Number(statusRows[0]?.completed_slots || 0);
    const ips = Number(statusRows[0]?.in_progress_slots || 0);
    const ns = Number(statusRows[0]?.not_started_slots || 0);
    const stTotal = cs + ips + ns || 1;
    let statusDistribution = [
      { key: 'not_started', name: 'Not Started', value: ns, pct: Number(((ns / stTotal) * 100).toFixed(1)) },
      { key: 'in_progress', name: 'In Progress', value: ips, pct: Number(((ips / stTotal) * 100).toFixed(1)) },
      { key: 'completed', name: 'Completed', value: cs, pct: Number(((cs / stTotal) * 100).toFixed(1)) }
    ];

    let kpis = {
      totalAssessments: Number(kpiRow[0]?.total_assignments || 0),
      activeAssessments: Number(kpiRow[0]?.active_cnt || 0),
      completedAssignmentsCount: Number(completedAssignmentsRow[0]?.c || 0),
      averageScorePct: Number(Number(kpiRow[0]?.avg_score_all || 0).toFixed(1)),
      averageCompletionRatePct: Number(Number(kpiRow[0]?.avg_completion_all || 0).toFixed(1)),
      averageParticipationRatePct: Number(Number(kpiRow[0]?.avg_participation_all || 0).toFixed(1))
    };

    const totalSlots = Number(totalAssignedSlots[0]?.c || 0);
    let cum = 0;
    let completionTrend = (trendRows || []).map((row) => {
      cum += Number(row.n || 0);
      return {
        label: row.d ? String(row.d) : '',
        completionRatePct: totalSlots > 0 ? Number(((cum / totalSlots) * 100).toFixed(1)) : 0
      };
    });

    const ids = (aggRows || []).map((r) => Number(r.assignmentId));
    let regionMap = {};
    let schoolMap = {};
    if (ids.length) {
      const idPh = ids.map(() => '?').join(',');
      const locRows = await executeQuery(
        `
        SELECT
          a.id AS assignmentId,
          GROUP_CONCAT(DISTINCT reg.name ORDER BY reg.name SEPARATOR ', ') AS regions,
          GROUP_CONCAT(DISTINCT sch.name ORDER BY sch.name SEPARATOR ', ') AS schools
        FROM assignments a
        JOIN assignment_students ast ON ast.assignment_id = a.id
        JOIN users u ON u.id = ast.student_id
        LEFT JOIN schools sch ON sch.id = u.school_id
        LEFT JOIN school_regions sr ON sr.school_id = u.school_id
        LEFT JOIN regions reg ON reg.id = sr.region_id
        WHERE a.id IN (${idPh}) AND u.school_id IN (${schPh})
        GROUP BY a.id
        `,
        [...ids, ...baseParams]
      );
      for (const lr of locRows || []) {
        regionMap[lr.assignmentId] = lr.regions || '—';
        schoolMap[lr.assignmentId] = lr.schools || '—';
      }
    }

    const mapRow = (r) => {
      const assigned = Number(r.assigned || 0);
      const completed = Number(r.completed || 0);
      const avgScore = r.avgScorePct != null ? Number(Number(r.avgScorePct).toFixed(1)) : null;
      const completionPct = Number(Number(r.completionPct || 0).toFixed(1));
      const participationPct = Number(Number(r.participationPct || 0).toFixed(1));
      const inPr = Number(r.inProgressCount || 0);
      let statusLabel = 'In Progress';
      if (assigned > 0 && completed >= assigned) statusLabel = 'Completed';
      else if (completed === 0 && inPr === 0) statusLabel = 'Not Started';
      return {
        assignmentId: Number(r.assignmentId),
        name: String(r.assignmentName || 'Assessment'),
        region: regionMap[r.assignmentId] || '—',
        school: schoolMap[r.assignmentId] || '—',
        subject: r.subjectName || '—',
        grade: r.gradeName || '—',
        assigned,
        completed,
        avgScorePct: avgScore,
        completionPct,
        participationPct,
        status: statusLabel,
        isActive: Boolean(r.isActive),
        startDate: r.startDate,
        endDate: r.endDate
      };
    };

    let mappedAll = (aggRows || []).map(mapRow);

    if (assignmentStatus === 'completed') {
      mappedAll = mappedAll.filter((x) => x.status === 'Completed');
    } else if (assignmentStatus === 'not_started') {
      mappedAll = mappedAll.filter((x) => x.status === 'Not Started');
    } else if (assignmentStatus === 'in_progress') {
      mappedAll = mappedAll.filter((x) => x.status === 'In Progress');
    }

    const sortFn = (a, b) => {
      let va;
      let vb;
      if (sortKey === 'name') {
        va = a.name.toLowerCase();
        vb = b.name.toLowerCase();
        return sortDir === 'ASC' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      if (sortKey === 'students') {
        va = a.assigned;
        vb = b.assigned;
      } else if (sortKey === 'completion') {
        va = a.completionPct;
        vb = b.completionPct;
      } else if (sortKey === 'participation') {
        va = a.participationPct;
        vb = b.participationPct;
      } else {
        va = a.avgScorePct ?? -1;
        vb = b.avgScorePct ?? -1;
      }
      return sortDir === 'ASC' ? va - vb : vb - va;
    };
    mappedAll.sort(sortFn);

    const withScoreForCharts = mappedAll
      .filter((x) => x.avgScorePct != null)
      .sort((a, b) => (b.avgScorePct || 0) - (a.avgScorePct || 0));
    let performanceComparison = withScoreForCharts.slice(0, 15).map((x) => ({
      assignmentId: x.assignmentId,
      name: x.name,
      avgScorePct: x.avgScorePct
    }));
    let topAssessments = withScoreForCharts.slice(0, 5).map((x) => ({
      assignmentId: x.assignmentId,
      name: x.name,
      avgScorePct: x.avgScorePct
    }));
    let lowAssessments = [...withScoreForCharts]
      .sort((a, b) => (a.avgScorePct || 0) - (b.avgScorePct || 0))
      .slice(0, 5)
      .map((x) => ({ assignmentId: x.assignmentId, name: x.name, avgScorePct: x.avgScorePct }));
    let participationByAssessment = [...mappedAll]
      .sort((a, b) => a.participationPct - b.participationPct)
      .slice(0, 20)
      .map((x) => ({
        assignmentId: x.assignmentId,
        name: x.name,
        participationPct: x.participationPct
      }));

    const total = mappedAll.length;
    const tableRows = mappedAll.slice(safeOffset, safeOffset + safeLimit);

    const insights = [];
    mappedAll.forEach((row) => {
      if (row.completionPct < 40 && row.assigned >= 5) {
        insights.push({
          type: 'warning',
          text: `${row.name} has low completion (${row.completionPct.toFixed(1)}%).`
        });
      }
      if (row.avgScorePct != null && row.avgScorePct < 45 && row.completed >= 3) {
        insights.push({
          type: 'danger',
          text: `${row.name} shows low average performance (${row.avgScorePct.toFixed(1)}%).`
        });
      }
      if (row.endDate && new Date(row.endDate) < new Date() && row.status !== 'Completed') {
        insights.push({
          type: 'warning',
          text: `${row.name} is past end date with incomplete participation.`
        });
      }
    });
    const insightLimit = insights.slice(0, 8);

    if (['completed', 'not_started', 'in_progress'].includes(assignmentStatus)) {
      const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
      kpis.totalAssessments = mappedAll.length;
      kpis.completedAssignmentsCount = mappedAll.filter((x) => x.status === 'Completed').length;
      kpis.activeAssessments = mappedAll.filter((x) => {
        if (!x.isActive) return false;
        const ed = x.endDate ? new Date(x.endDate) : null;
        const sd = x.startDate ? new Date(x.startDate) : null;
        const now = new Date();
        if (ed && ed < now && x.status !== 'Completed') return false;
        if (sd && sd > now) return false;
        return true;
      }).length;
      const scores = mappedAll.map((x) => x.avgScorePct).filter((x) => x != null);
      kpis.averageScorePct = Number(avg(scores).toFixed(1));
      kpis.averageCompletionRatePct = Number(avg(mappedAll.map((x) => x.completionPct)).toFixed(1));
      kpis.averageParticipationRatePct = Number(avg(mappedAll.map((x) => x.participationPct)).toFixed(1));

      const withScore = mappedAll
        .filter((x) => x.avgScorePct != null)
        .sort((a, b) => (b.avgScorePct || 0) - (a.avgScorePct || 0));
      performanceComparison = withScore.slice(0, 15).map((x) => ({
        assignmentId: x.assignmentId,
        name: x.name,
        avgScorePct: x.avgScorePct
      }));
      topAssessments = withScore.slice(0, 5).map((x) => ({
        assignmentId: x.assignmentId,
        name: x.name,
        avgScorePct: x.avgScorePct
      }));
      lowAssessments = [...withScore]
        .sort((a, b) => (a.avgScorePct || 0) - (b.avgScorePct || 0))
        .slice(0, 5)
        .map((x) => ({ assignmentId: x.assignmentId, name: x.name, avgScorePct: x.avgScorePct }));
      participationByAssessment = [...mappedAll]
        .sort((a, b) => a.participationPct - b.participationPct)
        .slice(0, 20)
        .map((x) => ({
          assignmentId: x.assignmentId,
          name: x.name,
          participationPct: x.participationPct
        }));

      if (mappedAll.length) {
        const aid = mappedAll.map((m) => m.assignmentId);
        const idPh = aid.map(() => '?').join(',');
        const st2 = await executeQuery(
          `
          SELECT
            SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) AS completed_slots,
            SUM(CASE
              WHEN ast.is_completed = 0 AND (${ritSub}) IS NOT NULL THEN 1
              ELSE 0
            END) AS in_progress_slots,
            SUM(CASE
              WHEN ast.is_completed = 0 AND (${ritSub}) IS NULL THEN 1
              ELSE 0
            END) AS not_started_slots
          FROM assignment_students ast
          JOIN users u ON u.id = ast.student_id
          JOIN assignments a ON a.id = ast.assignment_id
          WHERE ${scopeWhere} AND a.id IN (${idPh})
          `,
          [...baseParams, ...assignParams, ...aid]
        );
        const cs2 = Number(st2[0]?.completed_slots || 0);
        const ips2 = Number(st2[0]?.in_progress_slots || 0);
        const ns2 = Number(st2[0]?.not_started_slots || 0);
        const t2 = cs2 + ips2 + ns2 || 1;
        statusDistribution = [
          { key: 'not_started', name: 'Not Started', value: ns2, pct: Number(((ns2 / t2) * 100).toFixed(1)) },
          { key: 'in_progress', name: 'In Progress', value: ips2, pct: Number(((ips2 / t2) * 100).toFixed(1)) },
          { key: 'completed', name: 'Completed', value: cs2, pct: Number(((cs2 / t2) * 100).toFixed(1)) }
        ];

        const trendRows2 = await executeQuery(
          `
          SELECT DATE(ast.completed_at) AS d, COUNT(*) AS n
          FROM assignment_students ast
          JOIN users u ON u.id = ast.student_id
          JOIN assignments a ON a.id = ast.assignment_id
          WHERE ${scopeWhere}
            AND a.id IN (${idPh})
            AND ast.is_completed = 1
            AND ast.completed_at IS NOT NULL
          GROUP BY DATE(ast.completed_at)
          ORDER BY d ASC
          LIMIT 120
          `,
          [...baseParams, ...assignParams, ...aid]
        );
        const totalSlots2 = await executeQuery(
          `
          SELECT COUNT(*) AS c
          FROM assignment_students ast
          JOIN users u ON u.id = ast.student_id
          JOIN assignments a ON a.id = ast.assignment_id
          WHERE ${scopeWhere} AND a.id IN (${idPh})
          `,
          [...baseParams, ...assignParams, ...aid]
        );
        const ts2 = Number(totalSlots2[0]?.c || 0);
        let c2 = 0;
        completionTrend = (trendRows2 || []).map((row) => {
          c2 += Number(row.n || 0);
          return {
            label: row.d ? String(row.d) : '',
            completionRatePct: ts2 > 0 ? Number(((c2 / ts2) * 100).toFixed(1)) : 0
          };
        });
      }
    }

    res.json({
      kpis,
      statusDistribution,
      performanceComparison: performanceComparison.slice(0, 15),
      completionTrend,
      participationByAssessment,
      insights: insightLimit,
      topAssessments,
      lowAssessments,
      tableRows,
      pagination: {
        page,
        totalPages: total === 0 ? 1 : Math.max(1, Math.ceil(total / safeLimit)),
        total,
        limit: safeLimit
      }
    });
  } catch (error) {
    console.error('getMyRegionAssessmentsDashboard error:', error);
    res.status(500).json({
      error: 'Failed to load assessments dashboard',
      code: 'ASSESSMENTS_DASHBOARD_ERROR',
      message: error.message
    });
  }
}

/**
 * GET /regions/me/assignments/:assignmentId/superintendent-detail
 */
export async function getMyRegionAssignmentSuperintendentDetail(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';
    const assignmentId = parseInt(req.params.assignmentId, 10);
    if (!Number.isFinite(assignmentId)) {
      return res.status(400).json({ error: 'Invalid assignment id', code: 'INVALID_ID' });
    }

    const allowed = await getRegionalAdminSchoolIds(userId, role);
    if (!allowed || !allowed.length) {
      return res.status(404).json({ error: 'No scope', code: 'NO_SCOPE' });
    }
    const schPh = allowed.map(() => '?').join(',');

    const scopeCheck = await executeQuery(
      `
      SELECT COUNT(*) AS c
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id AND u.role = 'student'
      WHERE ast.assignment_id = ? AND u.school_id IN (${schPh})
      `,
      [assignmentId, ...allowed]
    );
    if (!Number(scopeCheck[0]?.c || 0)) {
      return res.status(403).json({
        error: 'Assignment not in your scope',
        code: 'ASSIGNMENT_OUT_OF_SCOPE'
      });
    }

    const meta = await executeQuery(
      `
      SELECT
        a.id,
        a.name,
        a.description,
        a.subject_id AS subjectId,
        sub.name AS subjectName,
        g.display_name AS gradeName,
        a.start_date AS startDate,
        a.end_date AS endDate,
        a.is_active AS isActive
      FROM assignments a
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN grades g ON g.id = a.grade_id
      WHERE a.id = ?
      `,
      [assignmentId]
    );

    const ritSub = `(SELECT MAX(ass.rit_score) FROM assessments ass WHERE ass.assignment_id = ast.assignment_id AND ass.student_id = ast.student_id AND ass.rit_score IS NOT NULL)`;

    const kpi = await executeQuery(
      `
      SELECT
        COUNT(*) AS assigned,
        SUM(ast.is_completed = 1) AS completed,
        AVG((${ritSub}) / 300 * 100) AS avgScorePct,
        100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completionPct,
        100 * SUM(CASE WHEN ast.is_completed = 1 OR (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participationPct
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      WHERE ast.assignment_id = ? AND u.school_id IN (${schPh})
      `,
      [assignmentId, ...allowed]
    );

    const scoreBuckets = await executeQuery(
      `
      SELECT
        CASE
          WHEN ((${ritSub}) / 300 * 100) < 40 THEN '0-40'
          WHEN ((${ritSub}) / 300 * 100) < 60 THEN '40-60'
          WHEN ((${ritSub}) / 300 * 100) < 80 THEN '60-80'
          ELSE '80-100'
        END AS bucket,
        COUNT(*) AS cnt
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      WHERE ast.assignment_id = ? AND u.school_id IN (${schPh})
      GROUP BY CASE
          WHEN ((${ritSub}) / 300 * 100) < 40 THEN '0-40'
          WHEN ((${ritSub}) / 300 * 100) < 60 THEN '40-60'
          WHEN ((${ritSub}) / 300 * 100) < 80 THEN '60-80'
          ELSE '80-100'
        END
      `,
      [assignmentId, ...allowed]
    );

    const orderB = ['0-40', '40-60', '60-80', '80-100'];
    const scoreDistribution = orderB.map((b) => {
      const row = (scoreBuckets || []).find((x) => x.bucket === b);
      return { bucket: b, count: Number(row?.cnt || 0) };
    });

    const questionRows = await executeQuery(
      `
      SELECT
        q.id AS questionId,
        q.question_text AS questionText,
        AVG(CASE WHEN ar.is_correct = 1 THEN 100 ELSE 0 END) AS avgPct
      FROM assessment_responses ar
      JOIN assessments ass ON ass.id = ar.assessment_id
      JOIN questions q ON q.id = ar.question_id
      JOIN users u ON u.id = ass.student_id
      WHERE ass.assignment_id = ? AND u.school_id IN (${schPh})
      GROUP BY q.id, q.question_text
      ORDER BY avgPct ASC
      LIMIT 40
      `,
      [assignmentId, ...allowed]
    );

    const questionPerformance = (questionRows || []).map((r) => ({
      questionId: Number(r.questionId),
      questionText: String(r.questionText || '').slice(0, 200),
      avgPct: Number(Number(r.avgPct || 0).toFixed(1))
    }));

    const students = await executeQuery(
      `
      SELECT
        u.id AS studentId,
        TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))) AS studentName,
        u.username,
        sch.name AS schoolName,
        (${ritSub}) AS ritScore,
        ast.is_completed AS isCompleted
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id
      LEFT JOIN schools sch ON sch.id = u.school_id
      WHERE ast.assignment_id = ? AND u.school_id IN (${schPh})
      ORDER BY ritScore DESC
      `,
      [assignmentId, ...allowed]
    );

    const mappedStudents = (students || []).map((s) => {
      const rit = s.ritScore != null ? Number(s.ritScore) : null;
      const pct = rit != null ? Number(((rit / 300) * 100).toFixed(1)) : null;
      return {
        studentId: Number(s.studentId),
        name: String(s.studentName || '').trim() || s.username,
        school: s.schoolName || '—',
        scorePct: pct,
        isCompleted: Boolean(s.isCompleted)
      };
    });

    const withScore = mappedStudents.filter((s) => s.scorePct != null).sort((a, b) => (b.scorePct || 0) - (a.scorePct || 0));
    const topStudents = withScore.slice(0, 5);
    const lowStudents = [...withScore].sort((a, b) => (a.scorePct || 0) - (b.scorePct || 0)).slice(0, 5);

    const k = kpi[0] || {};
    res.json({
      assignment: meta[0] || { id: assignmentId },
      kpis: {
        totalStudents: Number(k.assigned || 0),
        completedStudents: Number(k.completed || 0),
        averageScorePct: Number(Number(k.avgScorePct || 0).toFixed(1)),
        completionRatePct: Number(Number(k.completionPct || 0).toFixed(1)),
        participationRatePct: Number(Number(k.participationPct || 0).toFixed(1))
      },
      scoreDistribution,
      questionPerformance,
      subjectPerformance: meta[0]?.subjectName
        ? [{ subject: meta[0].subjectName, avgScorePct: Number(Number(k.avgScorePct || 0).toFixed(1)) }]
        : [],
      students: mappedStudents,
      topStudents,
      lowStudents
    });
  } catch (error) {
    console.error('getMyRegionAssignmentSuperintendentDetail error:', error);
    res.status(500).json({
      error: 'Failed to load assignment detail',
      code: 'ASSIGNMENT_DETAIL_ERROR',
      message: error.message
    });
  }
}
