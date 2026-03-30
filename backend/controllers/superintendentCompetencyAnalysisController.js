import { executeQuery } from '../config/database.js';
import { getRegionalAdminSchoolIds } from './regionsController.js';

function parseCsvIds(q) {
  if (q == null || String(q).trim() === '') return [];
  return String(q)
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

const SCHOOL_REGION_JOIN = `
  LEFT JOIN (
    SELECT school_id, MIN(region_id) AS region_id
    FROM school_regions
    GROUP BY school_id
  ) spr ON spr.school_id = u.school_id
  LEFT JOIN regions reg ON reg.id = spr.region_id
`;

const MAX_SCHOOLS_SCOPE = 160;
const MAX_COMP_MATRIX = 40;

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

function appendCompetencyFilter(competencyIds) {
  if (!competencyIds?.length) return { sql: '', params: [] };
  const ph = competencyIds.map(() => '?').join(',');
  return { sql: ` AND c.id IN (${ph})`, params: [...competencyIds] };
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
      avgScorePct: toPct(row.avg_accuracy_pct),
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
      avgScorePct: toPct(row.avg_accuracy_pct)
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

async function getScopedRegionCatalog(userId, role, filterRegionIds) {
  const applyFilter = (list) => {
    if (!filterRegionIds?.length) return list;
    const s = new Set(filterRegionIds);
    return list.filter((x) => s.has(x.id));
  };
  try {
    if (role === 'superintendent') {
      const rows = await executeQuery(
        `SELECT DISTINCT r.id, r.name FROM regions r
         INNER JOIN user_regions ur ON ur.region_id = r.id WHERE ur.user_id = ? ORDER BY r.name ASC`,
        [userId]
      );
      return applyFilter((rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Region ${r.id}` })));
    }
    const rows = await executeQuery(
      `SELECT DISTINCT r.id, r.name FROM regions r
       INNER JOIN region_admins ra ON ra.region_id = r.id WHERE ra.user_id = ? ORDER BY r.name ASC`,
      [userId]
    );
    return applyFilter((rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Region ${r.id}` })));
  } catch (e) {
    if (e?.code === 'ER_NO_SUCH_TABLE') return [];
    throw e;
  }
}

function pickTopComp(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.accuracyPct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (b.accuracyPct || 0) - (a.accuracyPct || 0))[0];
  return { id: x.id, name: x.name, accuracyPct: x.accuracyPct, sampleSize: x.sampleSize };
}

function pickLowComp(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.accuracyPct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (a.accuracyPct || 0) - (b.accuracyPct || 0))[0];
  return { id: x.id, name: x.name, accuracyPct: x.accuracyPct, sampleSize: x.sampleSize };
}

function fastestDecliningComps(growthLines) {
  let best = null;
  let worst = null;
  for (const line of growthLines || []) {
    const pts = line.points || [];
    if (pts.length < 2) continue;
    const last = pts[pts.length - 1];
    if (last.growthPct > (best?.growthPct ?? -Infinity)) {
      best = { competencyId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
    if (last.growthPct < (worst?.growthPct ?? Infinity)) {
      worst = { competencyId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
  }
  return { mostImproved: best, mostDeclining: worst };
}

function computeCompetencyInsights({
  competencyScores,
  matrixByRegion,
  gradeCompRows,
  growthComparison
}) {
  const insights = [];
  const comps = (competencyScores || []).filter((x) => x.accuracyPct != null && (x.sampleSize ?? 0) > 0);
  if (comps.length >= 2) {
    const sorted = [...comps].sort((x, y) => (x.accuracyPct || 0) - (y.accuracyPct || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name) {
      insights.push({
        severity: 'warning',
        text: `${low.name} is weakest across the filtered cohort (${toPct(low.accuracyPct)}% accuracy).`
      });
    }
    if (high?.name && high.id !== low?.id) {
      insights.push({
        severity: 'success',
        text: `${high.name} shows the strongest mastery (${toPct(high.accuracyPct)}%).`
      });
    }
  }

  const regions = matrixByRegion?.byRegion || [];
  const compCols = matrixByRegion?.competencies || [];
  for (const comp of compCols) {
    let minR = null;
    let minV = Infinity;
    for (const row of regions) {
      const v = row.scores?.[comp.id];
      if (v != null && v < minV) {
        minV = v;
        minR = row;
      }
    }
    if (minR && minV < 55) {
      insights.push({
        severity: 'warning',
        text: `${minR.name} has the lowest ${comp.name} performance (${toPct(minV)}%).`
      });
      break;
    }
  }

  const byGrade = new Map();
  for (const r of gradeCompRows || []) {
    const g = Number(r.grade_id);
    if (!byGrade.has(g)) byGrade.set(g, { name: r.grade_name, scores: [] });
    byGrade.get(g).scores.push({ comp: r.competency_name, v: toPct(r.avg_accuracy_pct) });
  }
  for (const [, g] of byGrade) {
    const weak = g.scores.filter((s) => s.v < 50);
    if (weak.length >= 2) {
      insights.push({
        severity: 'warning',
        text: `${g.name} shows multiple skill gaps (${weak
          .slice(0, 2)
          .map((w) => w.comp)
          .join(', ')}).`
      });
      break;
    }
  }

  for (const line of growthComparison || []) {
    const pts = line.points || [];
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      if (last.growthPct < -12) {
        insights.push({
          severity: 'warning',
          text: `${line.name} competency accuracy is declining MoM (${last.growthPct}%).`
        });
        break;
      }
    }
  }

  return insights.slice(0, 14);
}

function buildEmpty() {
  return {
    competencyScores: [],
    competencyTrend: [],
    distributionByCompetency: [],
    matrixByRegion: { competencies: [], byRegion: [] },
    matrixBySchool: { competencies: [], bySchool: [] },
    subjectCompetencyGrouped: { subjects: [], competencies: [], rows: [] },
    gradeCompetencyGrouped: { grades: [], competencies: [], rows: [] },
    growthComparison: [],
    comparisonByRegion: { competencies: [], entities: [] },
    comparisonBySchool: { competencies: [], entities: [] },
    customBuilder: { competencies: [], dimensions: [] },
    segmentCards: {
      strongest: null,
      weakest: null,
      mostImproved: null,
      mostDeclining: null
    },
    insights: [],
    meta: { recordCount: 0 }
  };
}

/**
 * Competency accuracy = (correct item-responses / competency-linked item-responses) * 100
 */
export async function getCompetencyAnalysisAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const regionIds = parseCsvIds(req.query.regionIds);
    const schoolIdsFilter = parseCsvIds(req.query.schoolIds);
    const gradeIds = parseCsvIds(req.query.gradeIds);
    const subjectIds = parseCsvIds(req.query.subjectIds);
    const competencyIdsFilter = parseCsvIds(req.query.competencyIds);
    const assignmentId = req.query.assignmentId ? parseInt(req.query.assignmentId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const customDim = String(req.query.customDim || 'region').toLowerCase();
    const customCompetencyIds = parseCsvIds(req.query.customCompetencyIds);

    let effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json(buildEmpty());
    }
    if (effectiveSchoolIds.length > MAX_SCHOOLS_SCOPE) {
      effectiveSchoolIds = effectiveSchoolIds.slice(0, MAX_SCHOOLS_SCOPE);
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const extra = appendAssessmentFilters({ gradeIds, subjectIds, assignmentId, startDate, endDate });
    const compF = appendCompetencyFilter(competencyIdsFilter);
    const baseParams = [...effectiveSchoolIds, ...extra.params, ...compF.params];

    const competencyJoin = `
      FROM assessment_responses ar
      JOIN assessments a ON a.id = ar.assessment_id
      JOIN users u ON u.id = a.student_id AND u.role = 'student'
      JOIN assignments asn ON asn.id = a.assignment_id
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      LEFT JOIN grades g ON g.id = u.grade_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      JOIN questions_competencies qc ON qc.question_id = ar.question_id
      JOIN competencies c ON c.id = qc.competency_id
      WHERE a.rit_score IS NOT NULL
        AND u.school_id IN (${schPh})
        ${extra.sql}
        ${compF.sql}
    `;

    const recordRow = await executeQuery(
      `SELECT COUNT(*) AS n ${competencyJoin}`,
      baseParams
    ).catch(() => [{ n: 0 }]);
    const recordCount = Number(recordRow?.[0]?.n) || 0;

    if (recordCount === 0) {
      return res.json({ ...buildEmpty(), meta: { recordCount: 0 } });
    }

    const [
      compAgg,
      trendRows,
      distStudentRows,
      regionRows,
      schoolRows,
      subCompRows,
      gradeCompRows,
      growthMonthRows
    ] = await Promise.all([
      executeQuery(
        `
        SELECT c.id AS id, COALESCE(c.code, '') AS code, COALESCE(c.name, CONCAT('Competency ', c.id)) AS name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct,
          COUNT(*) AS sample_size
        ${competencyJoin}
        GROUP BY c.id, c.code, c.name
        ORDER BY avg_accuracy_pct DESC
        LIMIT ${MAX_COMP_MATRIX}
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE(a.created_at) AS d, c.id AS competency_id,
          COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct,
          COUNT(*) AS n
        ${competencyJoin}
        GROUP BY DATE(a.created_at), c.id, c.name
        ORDER BY d ASC
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT t.cid AS id,
          SUM(CASE WHEN t.student_pct < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN t.student_pct >= 40 AND t.student_pct < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN t.student_pct >= 60 AND t.student_pct < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN t.student_pct >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        FROM (
          SELECT c.id AS cid,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS student_pct
          ${competencyJoin}
          GROUP BY c.id, a.student_id
        ) t
        GROUP BY t.cid
        LIMIT ${MAX_COMP_MATRIX}
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT reg.id AS region_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          c.id AS competency_id, COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${competencyJoin}
          AND reg.id IS NOT NULL
        GROUP BY reg.id, reg.name, c.id, c.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sch.id AS school_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          c.id AS competency_id, COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${competencyJoin}
        GROUP BY sch.id, sch.name, c.id, c.name
        LIMIT 16000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sub.id AS subject_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          c.id AS competency_id, COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${competencyJoin}
          AND sub.id IS NOT NULL
        GROUP BY sub.id, sub.name, c.id, c.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT g.id AS grade_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
          c.id AS competency_id, COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${competencyJoin}
          AND g.id IS NOT NULL
        GROUP BY g.id, g.display_name, g.name, c.id, c.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE_FORMAT(a.created_at, '%Y-%m') AS ym, c.id AS competency_id,
          COALESCE(c.name, CONCAT('Competency ', c.id)) AS competency_name,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${competencyJoin}
        GROUP BY ym, c.id, c.name
        ORDER BY ym ASC
        LIMIT 4000
        `,
        baseParams
      )
    ]);

    const idsFromAgg = (compAgg || []).map((r) => Number(r.id));
    let competencyCatalog = [];
    if (idsFromAgg.length) {
      const ph = idsFromAgg.map(() => '?').join(',');
      const rows = await executeQuery(
        `SELECT id, COALESCE(code, '') AS code, COALESCE(name, CONCAT('Competency ', id)) AS name FROM competencies WHERE id IN (${ph}) ORDER BY name ASC`,
        idsFromAgg
      );
      competencyCatalog = (rows || []).map((r) => ({
        id: Number(r.id),
        code: r.code || '',
        name: r.name || `Competency ${r.id}`
      }));
    }

    const scoreById = new Map(compAgg.map((r) => [Number(r.id), r]));
    const competencyScores = competencyCatalog.map((c) => {
      const r = scoreById.get(c.id);
      if (r) {
        return {
          id: c.id,
          code: c.code,
          name: c.name,
          accuracyPct: toPct(r.avg_accuracy_pct),
          sampleSize: Number(r.sample_size) || 0,
          hasData: true
        };
      }
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        accuracyPct: null,
        sampleSize: 0,
        hasData: false
      };
    });

    const trendLines = packTrendLines(trendRows, 'competency_id', 'competency_name');
    const trendById = new Map(trendLines.map((l) => [l.id, l]));
    const competencyTrend = competencyCatalog.map(
      (c) => trendById.get(c.id) || { id: c.id, name: c.name, points: [] }
    );

    const distributionByCompetency = mergeDistributionCatalog(
      competencyCatalog.map((c) => ({ id: c.id, name: c.name })),
      distStudentRows
    );

    const regionCatalog = await getScopedRegionCatalog(userId, role, regionIds);
    const byRegionId = new Map();
    for (const row of regionRows) {
      const rid = Number(row.region_id);
      if (!byRegionId.has(rid)) {
        byRegionId.set(rid, { regionId: rid, name: row.region_name, scores: {} });
      }
      byRegionId.get(rid).scores[Number(row.competency_id)] = toPct(row.avg_accuracy_pct);
    }
    const matrixByRegion = {
      competencies: competencyCatalog.map((c) => ({ id: c.id, name: c.name })),
      byRegion: regionCatalog.map((c) => {
        const ex = byRegionId.get(c.id);
        if (ex) return { regionId: c.id, name: c.name, scores: ex.scores };
        return { regionId: c.id, name: c.name, scores: {} };
      })
    };

    const schoolNameRows = await executeQuery(
      `SELECT id, COALESCE(name, CONCAT('School ', id)) AS name FROM schools WHERE id IN (${schPh}) ORDER BY name ASC`,
      effectiveSchoolIds
    );
    const schoolCat = (schoolNameRows || []).map((r) => ({ id: Number(r.id), name: r.name }));
    const bySchoolId = new Map();
    for (const row of schoolRows) {
      const sid = Number(row.school_id);
      if (!bySchoolId.has(sid)) {
        bySchoolId.set(sid, { schoolId: sid, name: row.school_name, scores: {} });
      }
      bySchoolId.get(sid).scores[Number(row.competency_id)] = toPct(row.avg_accuracy_pct);
    }
    const matrixBySchool = {
      competencies: competencyCatalog.map((c) => ({ id: c.id, name: c.name })),
      bySchool: schoolCat.map((c) => {
        const ex = bySchoolId.get(c.id);
        if (ex) return { schoolId: c.id, name: c.name, scores: ex.scores };
        return { schoolId: c.id, name: c.name, scores: {} };
      })
    };

    const subjectsSet = new Map();
    const compsSet = new Map();
    for (const row of subCompRows) {
      subjectsSet.set(Number(row.subject_id), row.subject_name);
      compsSet.set(Number(row.competency_id), row.competency_name);
    }
    const subjectsOrdered = [...subjectsSet.entries()].map(([id, name]) => ({ id, name }));
    const compsOrdered = competencyCatalog.filter((c) => compsSet.has(c.id));
    const subjectCompetencyGrouped = {
      subjects: subjectsOrdered,
      competencies: compsOrdered.map((c) => ({ id: c.id, name: c.name })),
      rows: subCompRows.map((r) => ({
        subjectId: Number(r.subject_id),
        competencyId: Number(r.competency_id),
        accuracyPct: toPct(r.avg_accuracy_pct)
      }))
    };

    const gradesSet = new Map();
    for (const row of gradeCompRows) {
      gradesSet.set(Number(row.grade_id), row.grade_name);
    }
    const gradesOrdered = [...gradesSet.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([id, name]) => ({ id, name }));
    const gradeCompetencyGrouped = {
      grades: gradesOrdered,
      competencies: competencyCatalog.filter((c) => gradeCompRows.some((r) => Number(r.competency_id) === c.id)),
      rows: gradeCompRows.map((r) => ({
        gradeId: Number(r.grade_id),
        competencyId: Number(r.competency_id),
        accuracyPct: toPct(r.avg_accuracy_pct)
      }))
    };

    const growthLines = packGrowthSeries(growthMonthRows, 'competency_id', 'competency_name');
    const growthById = new Map(growthLines.map((l) => [l.id, l]));
    const growthComparison = competencyCatalog.map(
      (c) => growthById.get(c.id) || { id: c.id, name: c.name, points: [] }
    );

    const { mostImproved, mostDeclining } = fastestDecliningComps(growthComparison);

    const comparisonByRegion = {
      competencies: competencyCatalog.map((c) => ({ id: c.id, name: c.name })),
      entities: matrixByRegion.byRegion.map((row) => ({
        id: row.regionId,
        name: row.name,
        scores: row.scores
      }))
    };
    const comparisonBySchool = {
      competencies: competencyCatalog.map((c) => ({ id: c.id, name: c.name })),
      entities: matrixBySchool.bySchool.map((row) => ({
        id: row.schoolId,
        name: row.name,
        scores: row.scores
      }))
    };

    let customBuilder = { competencies: [], dimensions: [] };
    const pickComps =
      customCompetencyIds.length > 0
        ? competencyCatalog.filter((c) => customCompetencyIds.includes(c.id)).slice(0, 12)
        : competencyCatalog.slice(0, 8);

    const customDimNorm = ['region', 'school', 'grade', 'subject'].includes(customDim) ? customDim : 'region';

    if (pickComps.length && recordCount > 0) {
      const compPh = pickComps.map(() => '?').join(',');
      const customParamsBase = [...baseParams, ...pickComps.map((c) => c.id)];

      let dimSql = '';
      if (customDimNorm === 'region') {
        dimSql = `
          SELECT reg.id AS dim_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS dim_name,
            c.id AS competency_id,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${competencyJoin}
            AND reg.id IS NOT NULL AND c.id IN (${compPh})
          GROUP BY reg.id, reg.name, c.id
          LIMIT 4000
        `;
      } else if (customDimNorm === 'school') {
        dimSql = `
          SELECT sch.id AS dim_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS dim_name,
            c.id AS competency_id,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${competencyJoin}
            AND c.id IN (${compPh})
          GROUP BY sch.id, sch.name, c.id
          LIMIT 6000
        `;
      } else if (customDimNorm === 'grade') {
        dimSql = `
          SELECT g.id AS dim_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS dim_name,
            c.id AS competency_id,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${competencyJoin}
            AND g.id IS NOT NULL AND c.id IN (${compPh})
          GROUP BY g.id, g.display_name, g.name, c.id
          LIMIT 4000
        `;
      } else {
        dimSql = `
          SELECT sub.id AS dim_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS dim_name,
            c.id AS competency_id,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${competencyJoin}
            AND sub.id IS NOT NULL AND c.id IN (${compPh})
          GROUP BY sub.id, sub.name, c.id
          LIMIT 4000
        `;
      }

      const customRows = await executeQuery(dimSql, customParamsBase).catch(() => []);
      const dimMap = new Map();
      for (const row of customRows || []) {
        const did = Number(row.dim_id);
        if (!dimMap.has(did)) {
          dimMap.set(did, { id: did, name: row.dim_name, scores: {} });
        }
        dimMap.get(did).scores[Number(row.competency_id)] = toPct(row.avg_accuracy_pct);
      }
      customBuilder = {
        competencies: pickComps.map((c) => ({ id: c.id, name: c.name })),
        dimensions: [...dimMap.values()].slice(0, 40)
      };
    }

    const insights = computeCompetencyInsights({
      competencyScores,
      matrixByRegion,
      gradeCompRows,
      growthComparison
    });

    return res.json({
      competencyScores,
      competencyTrend,
      distributionByCompetency,
      matrixByRegion,
      matrixBySchool,
      subjectCompetencyGrouped,
      gradeCompetencyGrouped,
      growthComparison,
      comparisonByRegion,
      comparisonBySchool,
      customBuilder,
      segmentCards: {
        strongest: pickTopComp(competencyScores),
        weakest: pickLowComp(competencyScores),
        mostImproved,
        mostDeclining
      },
      insights,
      meta: {
        recordCount,
        customDim: customDimNorm
      }
    });
  } catch (error) {
    console.error('getCompetencyAnalysisAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load competency analysis',
      code: 'COMPETENCY_ANALYTICS_ERROR',
      message: error.message
    });
  }
}
