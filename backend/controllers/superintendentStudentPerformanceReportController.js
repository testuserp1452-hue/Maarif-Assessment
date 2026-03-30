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

/** Primary region per school to avoid duplicate rows from multi-region schools */
const SCHOOL_REGION_JOIN = `
  LEFT JOIN (
    SELECT school_id, MIN(region_id) AS region_id
    FROM school_regions
    GROUP BY school_id
  ) spr ON spr.school_id = u.school_id
  LEFT JOIN regions reg ON reg.id = spr.region_id
`;

function buildEmptyPayload() {
  return {
    performanceTrend: { byRegion: [], bySchool: [] },
    performanceComparison: { region: [], school: [], grade: [], subject: [] },
    distribution: { byRegion: [], bySchool: [] },
    subjectMatrix: { byRegion: [], subjects: [] },
    gradeWise: [],
    topLowSegments: {
      topRegion: null,
      lowestRegion: null,
      topSchool: null,
      lowestSchool: null,
      bestGrade: null,
      weakestGrade: null
    },
    growthComparison: { byRegion: [], bySchool: [] },
    customComparison: [],
    insights: [],
    meta: { recordCount: 0 }
  };
}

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

function toPct(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function computeInsights({
  comparison,
  subjectMatrix,
  gradeWise,
  growthByRegion,
  trendByRegion
}) {
  const insights = [];
  const regions = comparison.region || [];
  if (regions.length >= 2) {
    const sorted = [...regions].sort((x, y) => (x.avgScorePct || 0) - (y.avgScorePct || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name) {
      insights.push({
        severity: 'warning',
        text: `${low.name} has the lowest average score (${toPct(low.avgScorePct)}%) among regions in the current filters.`
      });
    }
    if (high?.name && high.name !== low?.name) {
      insights.push({
        severity: 'success',
        text: `${high.name} leads regional performance with ${toPct(high.avgScorePct)}% average score.`
      });
    }
  }

  const schools = comparison.school || [];
  if (schools.length >= 2) {
    const sortedS = [...schools].sort((x, y) => (x.avgScorePct || 0) - (y.avgScorePct || 0));
    const top = sortedS[sortedS.length - 1];
    if (top?.name) {
      insights.push({
        severity: 'info',
        text: `School "${top.name}" is outperforming others in the filtered cohort (${toPct(top.avgScorePct)}%).`
      });
    }
  }

  const matrixRows = subjectMatrix.byRegion || [];
  const subjects = subjectMatrix.subjects || [];
  if (matrixRows.length && subjects.length) {
    for (const sub of subjects) {
      let minR = null;
      let minV = Infinity;
      for (const row of matrixRows) {
        const v = row.scores?.[sub.id];
        if (v != null && v < minV) {
          minV = v;
          minR = row;
        }
      }
      if (minR && minV < 60) {
        insights.push({
          severity: 'warning',
          text: `${minR.name} shows weaker results in ${sub.name} (${toPct(minV)}%).`
        });
        break;
      }
    }
  }

  const grades = gradeWise || [];
  if (grades.length >= 2) {
    const byG = [...grades].sort((x, y) => (x.avgScorePct || 0) - (y.avgScorePct || 0));
    const weak = byG[0];
    const strong = byG[byG.length - 1];
    if (weak && strong && weak.gradeId !== strong.gradeId) {
      insights.push({
        severity: 'info',
        text: `Grade ${strong.gradeName} averages ${toPct(strong.avgScorePct)}% vs ${toPct(weak.avgScorePct)}% for ${weak.gradeName}.`
      });
    }
  }

  if (growthByRegion?.length >= 2) {
    const lastByRegion = new Map();
    for (const p of growthByRegion) {
      const k = p.regionId;
      if (!lastByRegion.has(k) || p.label > lastByRegion.get(k).label) {
        lastByRegion.set(k, p);
      }
    }
  }

  if (trendByRegion?.length >= 8) {
    const byDate = new Map();
    for (const p of trendByRegion) {
      if (!byDate.has(p.dateLabel)) byDate.set(p.dateLabel, []);
      byDate.get(p.dateLabel).push(p);
    }
    const dates = [...byDate.keys()].sort();
    if (dates.length >= 2) {
      const d0 = dates[dates.length - 2];
      const d1 = dates[dates.length - 1];
      const agg = (arr) => {
        let s = 0,
          n = 0;
        for (const x of arr || []) {
          s += x.avgScorePct || 0;
          n += 1;
        }
        return n ? s / n : 0;
      };
      const drop = agg(byDate.get(d0)) - agg(byDate.get(d1));
      if (drop > 5) {
        insights.push({
          severity: 'warning',
          text: `Recent average score dipped by approximately ${toPct(drop)} percentage points vs the prior period.`
        });
      }
    }
  }

  return insights.slice(0, 12);
}

/**
 * GET /regions/me/reports/student-performance-analytics
 */
export async function getStudentPerformanceAnalytics(req, res) {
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

    const customDim1 = ['region', 'school', 'grade', 'subject'].includes(String(req.query.customDim1 || '').toLowerCase())
      ? String(req.query.customDim1).toLowerCase()
      : 'region';
    const customDim2Raw = String(req.query.customDim2 || '').toLowerCase();
    const customDim2 = ['region', 'school', 'grade', 'subject', ''].includes(customDim2Raw) && customDim2Raw !== customDim1
      ? customDim2Raw || null
      : null;

    const effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json(buildEmptyPayload());
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const extra = appendAssessmentFilters({ gradeIds, subjectIds, assignmentId, startDate, endDate });
    const baseParams = [...effectiveSchoolIds, ...extra.params];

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

    const [
      trendRegionRows,
      trendSchoolRows,
      cmpRegion,
      cmpSchool,
      cmpGrade,
      cmpSubject,
      distRegion,
      distSchool,
      gradeWiseRows,
      subjRegionRows,
      growthRegionRows,
      growthSchoolRows,
      customRows
    ] = await Promise.all([
      executeQuery(
        `
        SELECT
          DATE(a.created_at) AS d,
          reg.id AS region_id,
          COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS n
        ${baseFrom}
          AND reg.id IS NOT NULL
        GROUP BY DATE(a.created_at), reg.id, reg.name
        ORDER BY d ASC
        LIMIT 2000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          DATE(a.created_at) AS d,
          sch.id AS school_id,
          sch.name AS school_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS n
        ${baseFrom}
        GROUP BY DATE(a.created_at), sch.id, sch.name
        ORDER BY d ASC
        LIMIT 4000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          reg.id AS id,
          COALESCE(reg.name, CONCAT('Region ', reg.id)) AS name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
          AND reg.id IS NOT NULL
        GROUP BY reg.id, reg.name
        ORDER BY avg_score_pct DESC
        LIMIT 50
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS id,
          sch.name AS name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
        GROUP BY sch.id, sch.name
        ORDER BY avg_score_pct DESC
        LIMIT 80
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          g.id AS id,
          COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
          AND g.id IS NOT NULL
        GROUP BY g.id, g.display_name, g.name
        ORDER BY COALESCE(g.display_name, g.name) ASC, g.id ASC
        LIMIT 50
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sub.id AS id,
          sub.name AS name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
          AND sub.id IS NOT NULL
        GROUP BY sub.id, sub.name
        ORDER BY avg_score_pct DESC
        LIMIT 40
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          reg.id AS id,
          COALESCE(reg.name, CONCAT('Region ', reg.id)) AS name,
          SUM(CASE WHEN ${SCORE_PCT} < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN ${SCORE_PCT} >= 40 AND ${SCORE_PCT} < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN ${SCORE_PCT} >= 60 AND ${SCORE_PCT} < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN ${SCORE_PCT} >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        ${baseFrom}
          AND reg.id IS NOT NULL
        GROUP BY reg.id, reg.name
        ORDER BY name ASC
        LIMIT 50
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          sch.id AS id,
          sch.name AS name,
          SUM(CASE WHEN ${SCORE_PCT} < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN ${SCORE_PCT} >= 40 AND ${SCORE_PCT} < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN ${SCORE_PCT} >= 60 AND ${SCORE_PCT} < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN ${SCORE_PCT} >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        ${baseFrom}
        GROUP BY sch.id, sch.name
        ORDER BY name ASC
        LIMIT 80
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          g.id AS grade_id,
          COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
          AND g.id IS NOT NULL
        GROUP BY g.id, g.display_name, g.name
        ORDER BY COALESCE(g.display_name, g.name) ASC, g.id ASC
        LIMIT 40
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          reg.id AS region_id,
          COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          sub.id AS subject_id,
          sub.name AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct,
          COUNT(*) AS sample_size
        ${baseFrom}
          AND reg.id IS NOT NULL AND sub.id IS NOT NULL
        GROUP BY reg.id, reg.name, sub.id, sub.name
        ORDER BY reg.name ASC, sub.name ASC
        LIMIT 2000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          DATE_FORMAT(a.created_at, '%Y-%m') AS ym,
          reg.id AS region_id,
          COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
          AND reg.id IS NOT NULL
        GROUP BY ym, reg.id, reg.name
        ORDER BY ym ASC
        LIMIT 500
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          DATE_FORMAT(a.created_at, '%Y-%m') AS ym,
          sch.id AS school_id,
          sch.name AS school_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
        GROUP BY ym, sch.id, sch.name
        ORDER BY ym ASC
        LIMIT 800
        `,
        baseParams
      ),
      buildCustomComparisonQuery(baseFrom, baseParams, customDim1, customDim2)
    ]);

    const normDist = (rows) =>
      rows.map((r) => {
        const t = Number(r.total_n) || 0;
        const pct = (c) => (t > 0 ? Math.round((Number(c) / t) * 1000) / 10 : 0);
        return {
          id: Number(r.id),
          name: r.name,
          low: pct(r.seg_low),
          belowAvg: pct(r.seg_below),
          average: pct(r.seg_avg),
          high: pct(r.seg_high),
          totalN: t
        };
      });

    const subjectIdsFromData = [...new Set(subjRegionRows.map((x) => Number(x.subject_id)))];
    let subjectsOrdered = [];
    if (subjectIdsFromData.length) {
      const subjectMeta = await executeQuery(
        `SELECT id, name FROM subjects WHERE id IN (${subjectIdsFromData.map(() => '?').join(',')}) ORDER BY name ASC`,
        subjectIdsFromData
      );
      subjectsOrdered = (subjectMeta || []).map((s) => ({ id: Number(s.id), name: s.name }));
    } else {
      subjectsOrdered = cmpSubject.map((s) => ({ id: Number(s.id), name: s.name }));
    }

    const byRegionId = new Map();
    for (const row of subjRegionRows) {
      const rid = Number(row.region_id);
      if (!byRegionId.has(rid)) {
        byRegionId.set(rid, {
          regionId: rid,
          name: row.region_name,
          scores: {}
        });
      }
      byRegionId.get(rid).scores[Number(row.subject_id)] = toPct(row.avg_score_pct);
    }
    const subjectMatrix = {
      subjects: subjectsOrdered,
      byRegion: [...byRegionId.values()].slice(0, 24)
    };

    const performanceTrend = {
      byRegion: packTrendLines(trendRegionRows, 'region_id', 'region_name'),
      bySchool: packTrendLines(trendSchoolRows, 'school_id', 'school_name')
    };

    const performanceComparison = {
      region: cmpRegion.map((r) => ({
        id: Number(r.id),
        name: r.name,
        avgScorePct: toPct(r.avg_score_pct),
        sampleSize: Number(r.sample_size) || 0
      })),
      school: cmpSchool.map((r) => ({
        id: Number(r.id),
        name: r.name,
        avgScorePct: toPct(r.avg_score_pct),
        sampleSize: Number(r.sample_size) || 0
      })),
      grade: cmpGrade.map((r) => ({
        id: Number(r.id),
        name: r.name,
        avgScorePct: toPct(r.avg_score_pct),
        sampleSize: Number(r.sample_size) || 0
      })),
      subject: cmpSubject.map((r) => ({
        id: Number(r.id),
        name: r.name,
        avgScorePct: toPct(r.avg_score_pct),
        sampleSize: Number(r.sample_size) || 0
      }))
    };

    const gradeWise = gradeWiseRows.map((r) => ({
      gradeId: Number(r.grade_id),
      gradeName: r.grade_name,
      avgScorePct: toPct(r.avg_score_pct),
      sampleSize: Number(r.sample_size) || 0
    }));

    const topLowSegments = {
      topRegion: pickTop(performanceComparison.region),
      lowestRegion: pickLow(performanceComparison.region),
      topSchool: pickTop(performanceComparison.school),
      lowestSchool: pickLow(performanceComparison.school),
      bestGrade: pickTop(performanceComparison.grade.map((g) => ({ ...g, id: g.id }))),
      weakestGrade: pickLow(performanceComparison.grade.map((g) => ({ ...g, id: g.id })))
    };

    const growthComparison = {
      byRegion: packGrowthSeries(growthRegionRows, 'region_id', 'region_name'),
      bySchool: packGrowthSeries(growthSchoolRows, 'school_id', 'school_name')
    };

    const trendFlat = [];
    for (const line of performanceTrend.byRegion) {
      for (const pt of line.points) {
        trendFlat.push({
          dateLabel: pt.dateLabel,
          regionId: line.id,
          avgScorePct: pt.avgScorePct
        });
      }
    }

    const insights = computeInsights({
      comparison: performanceComparison,
      subjectMatrix,
      gradeWise,
      growthByRegion: growthComparison.byRegion,
      trendByRegion: trendFlat
    });

    const recordCount = trendRegionRows.reduce((s, r) => s + (Number(r.n) || 0), 0);

    res.json({
      performanceTrend,
      performanceComparison,
      distribution: {
        byRegion: normDist(distRegion),
        bySchool: normDist(distSchool)
      },
      subjectMatrix,
      gradeWise,
      topLowSegments,
      growthComparison,
      customComparison: Array.isArray(customRows)
        ? customRows.map((r) => ({
            dim1Key: r.dim1_key,
            dim1Label: r.dim1_label,
            dim2Key: r.dim2_key != null ? r.dim2_key : null,
            dim2Label: r.dim2_label != null ? r.dim2_label : null,
            avgScorePct: toPct(r.avg_score_pct),
            sampleSize: Number(r.sample_size) || 0
          }))
        : [],
      insights,
      meta: {
        recordCount,
        customDim1,
        customDim2
      }
    });
  } catch (error) {
    console.error('getStudentPerformanceAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load student performance analytics',
      code: 'STUDENT_PERFORMANCE_ANALYTICS_ERROR',
      message: error.message
    });
  }
}

function pickTop(arr) {
  if (!arr?.length) return null;
  const x = [...arr].sort((a, b) => (b.avgScorePct || 0) - (a.avgScorePct || 0))[0];
  return { id: x.id, name: x.name, avgScorePct: x.avgScorePct, sampleSize: x.sampleSize };
}

function pickLow(arr) {
  if (!arr?.length) return null;
  const x = [...arr].sort((a, b) => (a.avgScorePct || 0) - (b.avgScorePct || 0))[0];
  return { id: x.id, name: x.name, avgScorePct: x.avgScorePct, sampleSize: x.sampleSize };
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

async function buildCustomComparisonQuery(baseFrom, baseParams, dim1, dim2) {
  const d1 = dimCol(dim1, true);
  const d2 = dim2 ? dimCol(dim2, false) : null;
  if (!d1) return [];

  if (!d2) {
    return executeQuery(
      `
      SELECT
        ${d1.selectKey} AS dim1_key,
        ${d1.selectLabel} AS dim1_label,
        AVG(${SCORE_PCT}) AS avg_score_pct,
        COUNT(*) AS sample_size
      ${baseFrom}
        AND ${d1.notNull}
      GROUP BY ${d1.groupBy}
      ORDER BY avg_score_pct DESC
      LIMIT 60
      `,
      baseParams
    );
  }

  return executeQuery(
    `
    SELECT
      ${d1.selectKey} AS dim1_key,
      ${d1.selectLabel} AS dim1_label,
      ${d2.selectKey} AS dim2_key,
      ${d2.selectLabel} AS dim2_label,
      AVG(${SCORE_PCT}) AS avg_score_pct,
      COUNT(*) AS sample_size
    ${baseFrom}
      AND ${d1.notNull}
      AND ${d2.notNull}
    GROUP BY ${d1.groupBy}, ${d2.groupBy}
    HAVING COUNT(*) >= 2
    ORDER BY avg_score_pct DESC
    LIMIT 200
    `,
    baseParams
  );
}

function dimCol(dim, isFirst) {
  switch (dim) {
    case 'region':
      return {
        selectKey: 'reg.id',
        selectLabel: 'COALESCE(reg.name, CONCAT(\'Region \', reg.id))',
        notNull: 'reg.id IS NOT NULL',
        groupBy: 'reg.id, reg.name'
      };
    case 'school':
      return {
        selectKey: 'sch.id',
        selectLabel: 'sch.name',
        notNull: 'sch.id IS NOT NULL',
        groupBy: 'sch.id, sch.name'
      };
    case 'grade':
      return {
        selectKey: 'g.id',
        selectLabel: 'COALESCE(g.display_name, g.name, CONCAT(\'Grade \', g.id))',
        notNull: 'g.id IS NOT NULL',
        groupBy: 'g.id, g.display_name, g.name'
      };
    case 'subject':
      return {
        selectKey: 'sub.id',
        selectLabel: 'sub.name',
        notNull: 'sub.id IS NOT NULL',
        groupBy: 'sub.id, sub.name'
      };
    default:
      return null;
  }
}
