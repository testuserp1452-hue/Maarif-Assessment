import { executeQuery } from '../config/database.js';
import { getRegionalAdminSchoolIds } from './regionsController.js';

function parseCsvIds(q) {
  if (q == null || String(q).trim() === '') return [];
  return String(q)
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

const SCORE_PCT = '(a.rit_score / 300 * 100)';
const RIT_SUB = `(SELECT MAX(ass.rit_score) FROM assessments ass WHERE ass.assignment_id = ast.assignment_id AND ass.student_id = ast.student_id AND ass.rit_score IS NOT NULL)`;

const SCHOOL_REGION_JOIN = `
  LEFT JOIN (
    SELECT school_id, MIN(region_id) AS region_id
    FROM school_regions
    GROUP BY school_id
  ) spr ON spr.school_id = u.school_id
  LEFT JOIN regions reg ON reg.id = spr.region_id
`;

const MAX_SCHOOLS_ANALYTICS = 160;

async function resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter) {
  const allowed = await getRegionalAdminSchoolIds(userId, role);
  if (!allowed || !allowed.length) return [];
  let effective = [...allowed];
  if (regionIds.length) {
    const ph = regionIds.map(() => '?').join(',');
    const rows = await executeQuery(
      `SELECT DISTINCT school_id FROM school_regions WHERE region_id IN (${ph})`,
      regionIds
    );
    const inR = new Set((rows || []).map((r) => Number(r.school_id)));
    effective = effective.filter((id) => inR.has(id));
  }
  if (schoolIdsFilter.length) {
    const allow = new Set(allowed);
    effective = schoolIdsFilter.filter((id) => allow.has(id));
  }
  return effective;
}

function appendAssessmentFilters({ gradeIds, subjectIds, assignmentId, startDate, endDate }) {
  let sql = '';
  const params = [];
  if (gradeIds.length) {
    sql += ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
    params.push(...gradeIds);
  }
  if (subjectIds.length) {
    sql += ` AND a.subject_id IN (${subjectIds.map(() => '?').join(',')})`;
    params.push(...subjectIds);
  }
  if (Number.isFinite(assignmentId)) {
    sql += ' AND a.assignment_id = ?';
    params.push(assignmentId);
  }
  if (startDate) {
    sql += ' AND DATE(a.created_at) >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND DATE(a.created_at) <= ?';
    params.push(endDate);
  }
  return { sql, params };
}

function appendAssignmentFiltersAst({ gradeIds, subjectIds, assignmentId, startDate, endDate }) {
  let sql = '';
  const params = [];
  if (gradeIds.length) {
    sql += ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
    params.push(...gradeIds);
  }
  if (subjectIds.length) {
    sql += ` AND asn.subject_id IN (${subjectIds.map(() => '?').join(',')})`;
    params.push(...subjectIds);
  }
  if (Number.isFinite(assignmentId)) {
    sql += ' AND asn.id = ?';
    params.push(assignmentId);
  }
  if (startDate) {
    sql += ' AND DATE(asn.created_at) >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND DATE(asn.created_at) <= ?';
    params.push(endDate);
  }
  return { sql, params };
}

function toPct(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function packTrendLines(rows, idKey, nameKey) {
  const byEntity = new Map();
  for (const row of rows || []) {
    const id = Number(row[idKey]);
    const name = row[nameKey] || `${idKey} ${id}`;
    const d = row.d ? String(row.d).slice(0, 10) : '';
    if (!byEntity.has(id)) byEntity.set(id, { id, name, points: [] });
    byEntity.get(id).points.push({
      dateLabel: d,
      avgScorePct: toPct(row.avg_score_pct),
      n: Number(row.n) || 0
    });
  }
  return [...byEntity.values()].map((line) => ({
    ...line,
    points: line.points.slice(-40)
  }));
}

function packGrowthSeries(rows, idKey, nameKey) {
  const byEntity = new Map();
  for (const row of rows || []) {
    const id = Number(row[idKey]);
    const name = row[nameKey] || `${idKey} ${id}`;
    const ym = row.ym;
    if (!byEntity.has(id)) byEntity.set(id, { id, name, points: [] });
    byEntity.get(id).points.push({
      label: ym,
      avgScorePct: toPct(row.avg_score_pct)
    });
  }
  const out = [];
  for (const line of byEntity.values()) {
    const pts = [...line.points].sort((a, b) => a.label.localeCompare(b.label));
    const growthPts = [];
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) {
        growthPts.push({ label: pts[i].label, growthPct: 0, avgScorePct: pts[i].avgScorePct });
      } else {
        const prev = pts[i - 1].avgScorePct;
        const cur = pts[i].avgScorePct;
        const g = prev > 0 ? ((cur - prev) / prev) * 100 : 0;
        growthPts.push({
          label: pts[i].label,
          growthPct: Math.round(g * 10) / 10,
          avgScorePct: cur
        });
      }
    }
    out.push({ id: line.id, name: line.name, points: growthPts.slice(-24) });
  }
  return out;
}

function pickTop(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.avgScorePct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (b.avgScorePct || 0) - (a.avgScorePct || 0))[0];
  return {
    id: x.id,
    name: x.name,
    avgScorePct: x.avgScorePct,
    sampleSize: x.sampleSize,
    regionName: x.regionName || null
  };
}

function pickLow(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.avgScorePct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (a.avgScorePct || 0) - (b.avgScorePct || 0))[0];
  return {
    id: x.id,
    name: x.name,
    avgScorePct: x.avgScorePct,
    sampleSize: x.sampleSize,
    regionName: x.regionName || null
  };
}

function mergeDistributionCatalog(catalog, distRows) {
  const byId = new Map((distRows || []).map((r) => [Number(r.id), r]));
  return catalog.map((c) => {
    const r = byId.get(c.id);
    if (!r) {
      return {
        id: c.id,
        name: c.name,
        low: 0,
        belowAvg: 0,
        average: 0,
        high: 0,
        totalN: 0,
        hasData: false
      };
    }
    const t = Number(r.total_n) || 0;
    const pct = (x) => (t > 0 ? Math.round((Number(x) / t) * 1000) / 10 : 0);
    return {
      id: c.id,
      name: c.name,
      low: pct(r.seg_low),
      belowAvg: pct(r.seg_below),
      average: pct(r.seg_avg),
      high: pct(r.seg_high),
      totalN: t,
      hasData: t > 0
    };
  });
}

function mergeEngagementCatalog(catalog, engRows) {
  const byId = new Map((engRows || []).map((r) => [Number(r.id), r]));
  return catalog.map((c) => {
    const r = byId.get(c.id);
    if (!r) {
      return {
        id: c.id,
        name: c.name,
        completionPct: 0,
        participationPct: 0,
        totalSlots: 0,
        hasData: false
      };
    }
    return {
      id: c.id,
      name: c.name,
      completionPct: toPct(r.completion_pct),
      participationPct: toPct(r.participation_pct),
      totalSlots: Number(r.total_slots) || 0,
      hasData: (Number(r.total_slots) || 0) > 0
    };
  });
}

function fastestAndDeclining(growthLines) {
  let fastest = null;
  let declining = null;
  for (const line of growthLines || []) {
    const pts = line.points || [];
    if (pts.length < 2) continue;
    const last = pts[pts.length - 1];
    if (last.growthPct > (fastest?.growthPct ?? -Infinity)) {
      fastest = { schoolId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
    if (last.growthPct < (declining?.growthPct ?? Infinity)) {
      declining = { schoolId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
  }
  return { fastestGrowing: fastest, mostDeclining: declining };
}

function computeSchoolInsights({ schoolScores, subjectMatrix, growthBySchool, engagement }) {
  const insights = [];
  const schools = (schoolScores || []).filter((x) => x.avgScorePct != null && (x.sampleSize ?? 0) > 0);
  if (schools.length >= 2) {
    const sorted = [...schools].sort((x, y) => (x.avgScorePct || 0) - (y.avgScorePct || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name) {
      insights.push({
        severity: 'warning',
        text: `${low.name} has the lowest average score (${toPct(low.avgScorePct)}%) among schools in view.`
      });
    }
    if (high?.name && high.id !== low?.id) {
      insights.push({
        severity: 'success',
        text: `${high.name} leads with ${toPct(high.avgScorePct)}% average score.`
      });
    }
  }

  const matrixRows = subjectMatrix?.bySchool || [];
  const subjects = subjectMatrix?.subjects || [];
  for (const sub of subjects) {
    let minS = null;
    let minV = Infinity;
    for (const row of matrixRows) {
      const v = row.scores?.[sub.id];
      if (v != null && v < minV) {
        minV = v;
        minS = row;
      }
    }
    if (minS && minV < 60) {
      insights.push({
        severity: 'warning',
        text: `${minS.name} is weakest in ${sub.name} (${toPct(minV)}%).`
      });
      break;
    }
  }

  for (const line of growthBySchool || []) {
    const pts = line.points || [];
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      if (last.growthPct < -8) {
        insights.push({
          severity: 'warning',
          text: `${line.name} shows a declining score trend (${last.growthPct}% MoM vs prior month).`
        });
        break;
      }
    }
  }

  const eng = (engagement || []).filter((e) => (e.totalSlots ?? 0) > 0);
  const lowEng = [...eng].sort((a, b) => (a.completionPct || 0) - (b.completionPct || 0))[0];
  if (lowEng && lowEng.completionPct < 35 && (lowEng.totalSlots || 0) > 20) {
    insights.push({
      severity: 'warning',
      text: `${lowEng.name} has low assignment completion (${toPct(lowEng.completionPct)}%).`
    });
  }

  for (const line of growthBySchool || []) {
    const pts = line.points || [];
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      if (last.growthPct > 12) {
        insights.push({
          severity: 'success',
          text: `${line.name} shows the strongest recent growth (${last.growthPct}% MoM).`
        });
        break;
      }
    }
  }

  return insights.slice(0, 16);
}

async function buildCustomFocusQuerySchools(baseFrom, baseParams, focus, focusId) {
  if (!Number.isFinite(focusId)) {
    return [];
  }
  if (focus === 'grade') {
    return executeQuery(
      `
      SELECT
        u.school_id,
        COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
        AVG(${SCORE_PCT}) AS avg_score_pct,
        COUNT(*) AS sample_size
      ${baseFrom}
        AND g.id = ?
      GROUP BY u.school_id, sch.id, sch.name
      ORDER BY avg_score_pct DESC
      `,
      [...baseParams, focusId]
    );
  }
  if (focus === 'subject') {
    return executeQuery(
      `
      SELECT
        u.school_id,
        COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
        AVG(${SCORE_PCT}) AS avg_score_pct,
        COUNT(*) AS sample_size
      ${baseFrom}
        AND a.subject_id = ?
      GROUP BY u.school_id, sch.id, sch.name
      ORDER BY avg_score_pct DESC
      `,
      [...baseParams, focusId]
    );
  }
  if (focus === 'assignment') {
    return executeQuery(
      `
      SELECT
        u.school_id,
        COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
        AVG(${SCORE_PCT}) AS avg_score_pct,
        COUNT(*) AS sample_size
      ${baseFrom}
        AND a.assignment_id = ?
      GROUP BY u.school_id, sch.id, sch.name
      ORDER BY avg_score_pct DESC
      `,
      [...baseParams, focusId]
    );
  }
  return [];
}

/**
 * Full grade list for charts: all grades from DB, or only those in gradeIds when the user filters by grade.
 * Ensures X-axis shows every grade in scope even when a grade has no scores in the current filters.
 */
async function fetchGradeCatalog(gradeIdsFilter) {
  try {
    if (gradeIdsFilter?.length) {
      const ph = gradeIdsFilter.map(() => '?').join(',');
      const rows = await executeQuery(
        `SELECT id, COALESCE(display_name, name, CONCAT('Grade ', id)) AS name
         FROM grades WHERE id IN (${ph})
         ORDER BY id ASC`,
        gradeIdsFilter
      );
      return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Grade ${r.id}` }));
    }
    const rows = await executeQuery(
      `SELECT id, COALESCE(display_name, name, CONCAT('Grade ', id)) AS name
       FROM grades
       ORDER BY id ASC`
    );
    return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Grade ${r.id}` }));
  } catch (e) {
    return [];
  }
}

export async function getSchoolComparisonAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const regionIds = parseCsvIds(req.query.regionIds);
    const schoolIdsFilter = parseCsvIds(req.query.schoolIds);
    const gradeIds = parseCsvIds(req.query.gradeIds);
    const subjectIds = parseCsvIds(req.query.subjectIds);
    const assignmentId = req.query.assignmentId ? parseInt(req.query.assignmentId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const focus = String(req.query.focus || 'subject').toLowerCase();
    const focusId = req.query.focusId ? parseInt(req.query.focusId, 10) : null;

    let effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json({
        schoolScores: [],
        schoolTrend: [],
        distributionBySchool: [],
        subjectMatrix: { subjects: [], bySchool: [] },
        gradeSchoolGrouped: { grades: [], schools: [] },
        engagementBySchool: [],
        growthComparison: [],
        customFocusSeries: [],
        segmentCards: {
          topSchool: null,
          lowestSchool: null,
          fastestGrowing: null,
          mostDeclining: null
        },
        insights: [],
        meta: { recordCount: 0, truncated: false }
      });
    }

    let truncated = false;
    if (effectiveSchoolIds.length > MAX_SCHOOLS_ANALYTICS) {
      const nameRows = await executeQuery(
        `
        SELECT id FROM schools WHERE id IN (${effectiveSchoolIds.map(() => '?').join(',')})
        ORDER BY COALESCE(name, '') ASC
        `,
        effectiveSchoolIds
      );
      const ordered = (nameRows || []).map((r) => Number(r.id));
      effectiveSchoolIds = ordered.slice(0, MAX_SCHOOLS_ANALYTICS);
      truncated = true;
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const extra = appendAssessmentFilters({ gradeIds, subjectIds, assignmentId, startDate, endDate });
    const astExtra = appendAssignmentFiltersAst({ gradeIds, subjectIds, assignmentId, startDate, endDate });
    const baseParams = [...effectiveSchoolIds, ...extra.params];
    const astParams = [...effectiveSchoolIds, ...astExtra.params];

    const baseFrom = `
      FROM assessments a
      JOIN users u ON u.id = a.student_id AND u.role = 'student'
      JOIN assignments asn ON asn.id = a.assignment_id
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      LEFT JOIN grades g ON g.id = u.grade_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      WHERE a.rit_score IS NOT NULL
        AND u.school_id IN (${schPh})
        ${extra.sql}
    `;

    const astBaseFrom = `
      FROM assignment_students ast
      JOIN users u ON u.id = ast.student_id AND u.role = 'student'
      JOIN assignments asn ON asn.id = ast.assignment_id
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      WHERE u.school_id IN (${schPh})
        ${astExtra.sql}
    `;

    const catalogRows = await executeQuery(
      `
      SELECT sch.id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS name,
        COALESCE(reg.name, '') AS region_name
      FROM schools sch
      LEFT JOIN (
        SELECT school_id, MIN(region_id) AS region_id FROM school_regions GROUP BY school_id
      ) spr ON spr.school_id = sch.id
      LEFT JOIN regions reg ON reg.id = spr.region_id
      WHERE sch.id IN (${schPh})
      ORDER BY sch.name ASC
      `,
      effectiveSchoolIds
    );

    const catalog = (catalogRows || []).map((r) => ({
      id: Number(r.id),
      name: r.name || `School ${r.id}`,
      regionName: r.region_name || ''
    }));

    const [
      cmpSchool,
      trendRows,
      distSchool,
      subjMatrixRows,
      gradeSchoolRows,
      engagementRows,
      growthMonthRows,
      customFocusRows
    ] = await Promise.all([
      executeQuery(
        `
        SELECT
          sch.id AS id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS name,
          COALESCE(reg.name, '') AS region_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
        GROUP BY sch.id, sch.name, reg.name
        ORDER BY avg_score_pct DESC
        LIMIT 200
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          DATE(a.created_at) AS d,
          sch.id AS school_id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS n
        ${baseFrom}
        GROUP BY DATE(a.created_at), sch.id, sch.name
        ORDER BY d ASC
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS name,
          SUM(CASE WHEN ${SCORE_PCT} < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN ${SCORE_PCT} >= 40 AND ${SCORE_PCT} < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN ${SCORE_PCT} >= 60 AND ${SCORE_PCT} < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN ${SCORE_PCT} >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        ${baseFrom}
        GROUP BY sch.id, sch.name
        LIMIT 220
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS school_id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          sub.id AS subject_id,
          sub.name AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
          AND sub.id IS NOT NULL
        GROUP BY sch.id, sch.name, sub.id, sub.name
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS school_id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          g.id AS grade_id,
          COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS n
        ${baseFrom}
          AND g.id IS NOT NULL
        GROUP BY sch.id, sch.name, g.id, g.display_name, g.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS name,
          100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completion_pct,
          100 * SUM(CASE WHEN ast.is_completed = 1 OR (${RIT_SUB}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participation_pct,
          COUNT(*) AS total_slots
        ${astBaseFrom}
        GROUP BY sch.id, sch.name
        LIMIT 220
        `,
        astParams
      ),
      executeQuery(
        `
        SELECT
          DATE_FORMAT(a.created_at, '%Y-%m') AS ym,
          sch.id AS school_id,
          COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
        GROUP BY ym, sch.id, sch.name
        ORDER BY ym ASC
        LIMIT 4000
        `,
        baseParams
      ),
      buildCustomFocusQuerySchools(baseFrom, baseParams, focus, focusId)
    ]);

    const scoreById = new Map(cmpSchool.map((r) => [Number(r.id), r]));
    const schoolScores = catalog.map((c) => {
      const r = scoreById.get(c.id);
      if (r) {
        return {
          id: c.id,
          name: c.name,
          regionName: c.regionName || r.region_name || '',
          avgScorePct: toPct(r.avg_score_pct),
          sampleSize: Number(r.sample_size) || 0,
          hasData: true
        };
      }
      return {
        id: c.id,
        name: c.name,
        regionName: c.regionName || '',
        avgScorePct: null,
        sampleSize: 0,
        hasData: false
      };
    });

    const trendLines = packTrendLines(trendRows, 'school_id', 'school_name');
    const trendById = new Map(trendLines.map((l) => [l.id, l]));
    const schoolTrend = catalog.map((c) => trendById.get(c.id) || { id: c.id, name: c.name, points: [] });

    const distributionBySchool = mergeDistributionCatalog(
      catalog.map((c) => ({ id: c.id, name: c.name })),
      distSchool
    );

    const subjectIdsFromData = [...new Set(subjMatrixRows.map((x) => Number(x.subject_id)))];
    let subjectsOrdered = [];
    if (subjectIdsFromData.length) {
      const sm = await executeQuery(
        `SELECT id, name FROM subjects WHERE id IN (${subjectIdsFromData.map(() => '?').join(',')}) ORDER BY name ASC`,
        subjectIdsFromData
      );
      subjectsOrdered = (sm || []).map((s) => ({ id: Number(s.id), name: s.name }));
    }

    const bySchoolId = new Map();
    for (const row of subjMatrixRows) {
      const sid = Number(row.school_id);
      if (!bySchoolId.has(sid)) {
        bySchoolId.set(sid, { schoolId: sid, name: row.school_name, scores: {} });
      }
      bySchoolId.get(sid).scores[Number(row.subject_id)] = toPct(row.avg_score_pct);
    }
    const subjectMatrix = {
      subjects: subjectsOrdered,
      bySchool: catalog.map((c) => {
        const ex = bySchoolId.get(c.id);
        if (ex) return { schoolId: c.id, name: c.name, scores: ex.scores };
        return { schoolId: c.id, name: c.name, scores: {} };
      })
    };

    const gradeIdsSeen = new Map();
    const schoolGradeMap = new Map();
    for (const row of gradeSchoolRows) {
      const gid = Number(row.grade_id);
      const sid = Number(row.school_id);
      if (!gradeIdsSeen.has(gid)) {
        gradeIdsSeen.set(gid, row.grade_name);
      }
      if (!schoolGradeMap.has(sid)) {
        schoolGradeMap.set(sid, {
          schoolId: sid,
          schoolName: row.school_name,
          scoresByGradeId: {}
        });
      }
      schoolGradeMap.get(sid).scoresByGradeId[gid] = toPct(row.avg_score_pct);
    }
    for (const c of catalog) {
      if (!schoolGradeMap.has(c.id)) {
        schoolGradeMap.set(c.id, {
          schoolId: c.id,
          schoolName: c.name,
          scoresByGradeId: {}
        });
      } else {
        const cur = schoolGradeMap.get(c.id);
        cur.schoolName = c.name;
      }
    }

    let grades = await fetchGradeCatalog(gradeIds.length ? gradeIds : null);
    if (!grades.length) {
      grades = [...gradeIdsSeen.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    const gradeSchoolGrouped = {
      grades,
      schools: catalog.map((c) => schoolGradeMap.get(c.id)).filter(Boolean)
    };

    const engagementBySchool = mergeEngagementCatalog(
      catalog.map((c) => ({ id: c.id, name: c.name })),
      engagementRows
    );

    const growthLines = packGrowthSeries(growthMonthRows, 'school_id', 'school_name');
    const growthById = new Map(growthLines.map((l) => [l.id, l]));
    const growthComparison = catalog.map((c) => growthById.get(c.id) || { id: c.id, name: c.name, points: [] });
    const { fastestGrowing, mostDeclining } = fastestAndDeclining(growthComparison);

    const segmentCards = {
      topSchool: pickTop(schoolScores),
      lowestSchool: pickLow(schoolScores),
      fastestGrowing,
      mostDeclining
    };

    const insights = computeSchoolInsights({
      schoolScores,
      subjectMatrix,
      growthBySchool: growthComparison,
      engagement: engagementBySchool
    });

    let customFocusSeries = [];
    if (Number.isFinite(focusId)) {
      const cfById = new Map((customFocusRows || []).map((r) => [Number(r.school_id), r]));
      customFocusSeries = catalog.map((c) => {
        const r = cfById.get(c.id);
        if (r) {
          return {
            schoolId: c.id,
            schoolName: c.name,
            avgScorePct: toPct(r.avg_score_pct),
            sampleSize: Number(r.sample_size) || 0,
            hasData: true
          };
        }
        return {
          schoolId: c.id,
          schoolName: c.name,
          avgScorePct: null,
          sampleSize: 0,
          hasData: false
        };
      });
    }

    const recordCount = trendRows.reduce((s, r) => s + (Number(r.n) || 0), 0);

    res.json({
      schoolScores,
      schoolTrend,
      distributionBySchool,
      subjectMatrix,
      gradeSchoolGrouped,
      engagementBySchool,
      growthComparison,
      customFocusSeries,
      segmentCards,
      insights,
      meta: {
        recordCount,
        focus: focusId ? focus : null,
        focusId: focusId || null,
        truncated
      }
    });
  } catch (error) {
    console.error('getSchoolComparisonAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load school comparison analytics',
      code: 'SCHOOL_COMPARISON_ANALYTICS_ERROR',
      message: error.message
    });
  }
}
