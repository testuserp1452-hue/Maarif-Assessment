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
const DOK_LEVELS = [1, 2, 3, 4];

function dokLabel(level) {
  const n = Number(level);
  if (!Number.isFinite(n) || n < 1 || n > 4) return `DOK${level}`;
  return `DOK${n}`;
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

function appendDokFilter(dokLevels) {
  const valid = (dokLevels || []).map((x) => Number(x)).filter((n) => n >= 1 && n <= 4);
  if (!valid.length) return { sql: '', params: [] };
  const ph = valid.map(() => '?').join(',');
  return { sql: ` AND q.dok_level IN (${ph})`, params: valid };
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

function mergeDistributionCatalog(catalogIds, distRows) {
  const byId = new Map((distRows || []).map((r) => [Number(r.id), r]));
  return catalogIds.map((id) => {
    const r = byId.get(id);
    const label = dokLabel(id);
    if (!r) {
      return {
        id,
        name: label,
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
      id,
      name: label,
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

function pickTopDok(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.accuracyPct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (b.accuracyPct || 0) - (a.accuracyPct || 0))[0];
  return { id: x.id, name: x.name, accuracyPct: x.accuracyPct, sampleSize: x.sampleSize };
}

function pickLowDok(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.accuracyPct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (a.accuracyPct || 0) - (b.accuracyPct || 0))[0];
  return { id: x.id, name: x.name, accuracyPct: x.accuracyPct, sampleSize: x.sampleSize };
}

function fastestDecliningDok(growthLines) {
  let best = null;
  let worst = null;
  for (const line of growthLines || []) {
    const pts = line.points || [];
    if (pts.length < 2) continue;
    const last = pts[pts.length - 1];
    if (last.growthPct > (best?.growthPct ?? -Infinity)) {
      best = { dokId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
    if (last.growthPct < (worst?.growthPct ?? Infinity)) {
      worst = { dokId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
  }
  return { mostImproved: best, mostDeclining: worst };
}

function computeDokInsights({
  dokScores,
  regionRows,
  gradeDokRows,
  hotLot,
  growthComparison
}) {
  const insights = [];
  const scores = (dokScores || []).filter((x) => x.accuracyPct != null && (x.sampleSize ?? 0) > 0);
  if (scores.length >= 2) {
    const sorted = [...scores].sort((x, y) => (x.accuracyPct || 0) - (y.accuracyPct || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name && low.id >= 3) {
      insights.push({
        severity: 'warning',
        text: `Students struggle most at ${low.name} (${toPct(low.accuracyPct)}% accuracy).`
      });
    }
    if (high?.name && high.id !== low?.id) {
      insights.push({
        severity: 'success',
        text: `Strongest cognitive band: ${high.name} (${toPct(high.accuracyPct)}%).`
      });
    }
  }

  if (hotLot?.hotPct != null && hotLot?.lotPct != null && hotLot.hotPct < hotLot.lotPct - 8) {
    insights.push({
      severity: 'warning',
      text: `Higher-order thinking (DOK3–4) trails lower-order (DOK1–2) by ${toPct(hotLot.lotPct - hotLot.hotPct)} points.`
    });
  }

  const byRegion = new Map();
  for (const r of regionRows || []) {
    const rid = Number(r.region_id);
    if (!byRegion.has(rid)) byRegion.set(rid, { name: r.region_name, byDok: {} });
    byRegion.get(rid).byDok[Number(r.dok_level)] = toPct(r.avg_accuracy_pct);
  }
  for (const [, v] of byRegion) {
    const d3 = v.byDok[3];
    const d4 = v.byDok[4];
    const hot = d3 != null && d4 != null ? (d3 + d4) / 2 : d3 ?? d4;
    if (hot != null && hot < 52) {
      insights.push({
        severity: 'warning',
        text: `${v.name} shows weaker performance on higher DOK items (avg ${toPct(hot)}% on DOK3–4).`
      });
      break;
    }
  }

  for (const r of gradeDokRows || []) {
    if (Number(r.dok_level) >= 3 && toPct(r.avg_accuracy_pct) < 48) {
      insights.push({
        severity: 'warning',
        text: `${r.grade_name} may need support on ${dokLabel(r.dok_level)} (${toPct(r.avg_accuracy_pct)}%).`
      });
      break;
    }
  }

  for (const line of growthComparison || []) {
    const pts = line.points || [];
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      if (Number(line.id) >= 3 && last.growthPct < -10) {
        insights.push({
          severity: 'warning',
          text: `${line.name} accuracy is declining over time (${last.growthPct}% MoM).`
        });
        break;
      }
    }
  }

  return insights.slice(0, 14);
}

function buildEmpty() {
  return {
    dokScores: [],
    dokTrend: [],
    distributionByDok: [],
    regionDokRows: [],
    schoolDokRows: [],
    subjectDokMatrix: { subjects: [], dokLevels: [], cells: [] },
    gradeDokGrouped: { grades: [], rows: [] },
    growthComparison: [],
    hotLotAnalysis: { lotPct: null, hotPct: null, gapPct: null, lotAttempts: 0, hotAttempts: 0 },
    comparisonByRegion: { dokLevels: [], entities: [] },
    comparisonBySchool: { dokLevels: [], entities: [] },
    customBuilder: { dokLevels: [], dimensions: [] },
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
 * DOK accuracy = (correct / attempts) * 100 per dok_level from questions.dok_level
 */
export async function getDokAnalysisAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const regionIds = parseCsvIds(req.query.regionIds);
    const schoolIdsFilter = parseCsvIds(req.query.schoolIds);
    const gradeIds = parseCsvIds(req.query.gradeIds);
    const subjectIds = parseCsvIds(req.query.subjectIds);
    const dokLevelsFilter = parseCsvIds(req.query.dokLevels);
    const assignmentId = req.query.assignmentId ? parseInt(req.query.assignmentId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const customDim = String(req.query.customDim || 'region').toLowerCase();
    const customDokLevels = parseCsvIds(req.query.customDokLevels);

    let effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json(buildEmpty());
    }
    if (effectiveSchoolIds.length > MAX_SCHOOLS_SCOPE) {
      effectiveSchoolIds = effectiveSchoolIds.slice(0, MAX_SCHOOLS_SCOPE);
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const extra = appendAssessmentFilters({ gradeIds, subjectIds, assignmentId, startDate, endDate });
    const dokF = appendDokFilter(dokLevelsFilter);
    const baseParams = [...effectiveSchoolIds, ...extra.params, ...dokF.params];

    const dokBaseFrom = `
      FROM assessment_responses ar
      JOIN assessments a ON a.id = ar.assessment_id
      JOIN users u ON u.id = a.student_id AND u.role = 'student'
      JOIN assignments asn ON asn.id = a.assignment_id
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      LEFT JOIN grades g ON g.id = u.grade_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      JOIN questions q ON q.id = ar.question_id
      WHERE a.rit_score IS NOT NULL
        AND u.school_id IN (${schPh})
        AND q.dok_level IS NOT NULL
        AND q.dok_level BETWEEN 1 AND 4
        ${extra.sql}
        ${dokF.sql}
    `;

    const recordRow = await executeQuery(`SELECT COUNT(*) AS n ${dokBaseFrom}`, baseParams).catch(() => [{ n: 0 }]);
    const recordCount = Number(recordRow?.[0]?.n) || 0;

    if (recordCount === 0) {
      return res.json({ ...buildEmpty(), meta: { recordCount: 0 } });
    }

    const [
      dokAgg,
      trendRows,
      distStudentRows,
      regionRows,
      schoolRows,
      subjectRows,
      gradeRows,
      growthMonthRows,
      hotLotRow
    ] = await Promise.all([
      executeQuery(
        `
        SELECT q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct,
          COUNT(*) AS sample_size
        ${dokBaseFrom}
        GROUP BY q.dok_level
        ORDER BY q.dok_level ASC
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE(a.created_at) AS d, q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct,
          COUNT(*) AS n
        ${dokBaseFrom}
        GROUP BY DATE(a.created_at), q.dok_level
        ORDER BY d ASC
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT t.dok_level AS id,
          SUM(CASE WHEN t.student_pct < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN t.student_pct >= 40 AND t.student_pct < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN t.student_pct >= 60 AND t.student_pct < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN t.student_pct >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        FROM (
          SELECT q.dok_level AS dok_level, a.student_id AS sid,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS student_pct
          ${dokBaseFrom}
          GROUP BY q.dok_level, a.student_id
        ) t
        GROUP BY t.dok_level
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT reg.id AS region_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${dokBaseFrom}
          AND reg.id IS NOT NULL
        GROUP BY reg.id, reg.name, q.dok_level
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sch.id AS school_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${dokBaseFrom}
        GROUP BY sch.id, sch.name, q.dok_level
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sub.id AS subject_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${dokBaseFrom}
          AND sub.id IS NOT NULL
        GROUP BY sub.id, sub.name, q.dok_level
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT g.id AS grade_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
          q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${dokBaseFrom}
          AND g.id IS NOT NULL
        GROUP BY g.id, g.display_name, g.name, q.dok_level
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE_FORMAT(a.created_at, '%Y-%m') AS ym, q.dok_level AS dok_level,
          (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
        ${dokBaseFrom}
        GROUP BY ym, q.dok_level
        ORDER BY ym ASC
        LIMIT 4000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT
          SUM(CASE WHEN q.dok_level IN (1, 2) AND ar.is_correct = 1 THEN 1 ELSE 0 END) AS lot_correct,
          SUM(CASE WHEN q.dok_level IN (1, 2) THEN 1 ELSE 0 END) AS lot_n,
          SUM(CASE WHEN q.dok_level IN (3, 4) AND ar.is_correct = 1 THEN 1 ELSE 0 END) AS hot_correct,
          SUM(CASE WHEN q.dok_level IN (3, 4) THEN 1 ELSE 0 END) AS hot_n
        ${dokBaseFrom}
        `,
        baseParams
      )
    ]);

    const dokScoreMap = new Map((dokAgg || []).map((r) => [Number(r.dok_level), r]));
    const dokScores = DOK_LEVELS.map((lvl) => {
      const r = dokScoreMap.get(lvl);
      const name = dokLabel(lvl);
      if (r) {
        return {
          id: lvl,
          name,
          accuracyPct: toPct(r.avg_accuracy_pct),
          sampleSize: Number(r.sample_size) || 0,
          hasData: true
        };
      }
      return { id: lvl, name, accuracyPct: null, sampleSize: 0, hasData: false };
    });

    const trendLines = packTrendLines(
      (trendRows || []).map((r) => ({
        ...r,
        dok_id: Number(r.dok_level),
        dok_name: dokLabel(r.dok_level)
      })),
      'dok_id',
      'dok_name'
    );
    const trendById = new Map(trendLines.map((l) => [l.id, l]));
    const dokTrend = DOK_LEVELS.map((lvl) => trendById.get(lvl) || { id: lvl, name: dokLabel(lvl), points: [] });

    const distributionByDok = mergeDistributionCatalog(DOK_LEVELS, distStudentRows);

    const regionCatalog = await getScopedRegionCatalog(userId, role, regionIds);
    const byRegionDok = new Map();
    for (const row of regionRows || []) {
      const rid = Number(row.region_id);
      if (!byRegionDok.has(rid)) {
        byRegionDok.set(rid, { regionId: rid, name: row.region_name, scores: {} });
      }
      byRegionDok.get(rid).scores[Number(row.dok_level)] = toPct(row.avg_accuracy_pct);
    }
    const comparisonByRegion = {
      dokLevels: DOK_LEVELS.map((id) => ({ id, name: dokLabel(id) })),
      entities: regionCatalog.map((c) => {
        const ex = byRegionDok.get(c.id);
        if (ex) return { id: c.id, name: c.name, scores: ex.scores };
        return { id: c.id, name: c.name, scores: {} };
      })
    };

    const schoolNameRows = await executeQuery(
      `SELECT id, COALESCE(name, CONCAT('School ', id)) AS name FROM schools WHERE id IN (${schPh}) ORDER BY name ASC`,
      effectiveSchoolIds
    );
    const schoolCat = (schoolNameRows || []).map((r) => ({ id: Number(r.id), name: r.name }));
    const bySchoolDok = new Map();
    for (const row of schoolRows || []) {
      const sid = Number(row.school_id);
      if (!bySchoolDok.has(sid)) {
        bySchoolDok.set(sid, { schoolId: sid, name: row.school_name, scores: {} });
      }
      bySchoolDok.get(sid).scores[Number(row.dok_level)] = toPct(row.avg_accuracy_pct);
    }
    const comparisonBySchool = {
      dokLevels: DOK_LEVELS.map((id) => ({ id, name: dokLabel(id) })),
      entities: schoolCat.map((c) => {
        const ex = bySchoolDok.get(c.id);
        if (ex) return { id: c.id, name: c.name, scores: ex.scores };
        return { id: c.id, name: c.name, scores: {} };
      })
    };

    const subjectsMap = new Map();
    for (const row of subjectRows || []) {
      const sid = Number(row.subject_id);
      if (!subjectsMap.has(sid)) subjectsMap.set(sid, { id: sid, name: row.subject_name, scores: {} });
      subjectsMap.get(sid).scores[Number(row.dok_level)] = toPct(row.avg_accuracy_pct);
    }
    const subjectDokMatrix = {
      subjects: [...subjectsMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
      dokLevels: DOK_LEVELS.map((id) => ({ id, name: dokLabel(id) })),
      cells: []
    };

    const gradesMap = new Map();
    for (const row of gradeRows || []) {
      const gid = Number(row.grade_id);
      if (!gradesMap.has(gid)) gradesMap.set(gid, { id: gid, name: row.grade_name, scores: {} });
      gradesMap.get(gid).scores[Number(row.dok_level)] = toPct(row.avg_accuracy_pct);
    }
    const gradeDokGrouped = {
      grades: [...gradesMap.values()].sort((a, b) => a.id - b.id),
      dokLevels: DOK_LEVELS.map((id) => ({ id, name: dokLabel(id) }))
    };

    const growthLines = packGrowthSeries(
      (growthMonthRows || []).map((r) => ({
        ...r,
        dok_id: Number(r.dok_level),
        dok_name: dokLabel(r.dok_level)
      })),
      'dok_id',
      'dok_name'
    );
    const growthById = new Map(growthLines.map((l) => [l.id, l]));
    const growthComparison = DOK_LEVELS.map(
      (lvl) => growthById.get(lvl) || { id: lvl, name: dokLabel(lvl), points: [] }
    );

    const { mostImproved, mostDeclining } = fastestDecliningDok(growthComparison);

    const hl = hotLotRow?.[0] || {};
    const lotN = Number(hl.lot_n) || 0;
    const hotN = Number(hl.hot_n) || 0;
    const lotPct = lotN > 0 ? toPct((Number(hl.lot_correct) / lotN) * 100) : null;
    const hotPct = hotN > 0 ? toPct((Number(hl.hot_correct) / hotN) * 100) : null;
    const hotLotAnalysis = {
      lotPct,
      hotPct,
      gapPct: lotPct != null && hotPct != null ? toPct(lotPct - hotPct) : null,
      lotAttempts: lotN,
      hotAttempts: hotN
    };

    const insights = computeDokInsights({
      dokScores,
      regionRows,
      gradeRows,
      hotLot: hotLotAnalysis,
      growthComparison
    });

    let customBuilder = { dokLevels: [], dimensions: [] };
    const pickDoks =
      customDokLevels.length > 0
        ? DOK_LEVELS.filter((d) => customDokLevels.includes(d))
        : [...DOK_LEVELS];

    if (pickDoks.length && recordCount > 0) {
      const dokPh = pickDoks.map(() => '?').join(',');
      const customParamsBase = [...baseParams, ...pickDoks];

      let dimSql = '';
      if (customDim === 'school') {
        dimSql = `
          SELECT sch.id AS dim_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS dim_name,
            q.dok_level AS dok_level,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${dokBaseFrom}
            AND q.dok_level IN (${dokPh})
          GROUP BY sch.id, sch.name, q.dok_level
          LIMIT 6000
        `;
      } else if (customDim === 'grade') {
        dimSql = `
          SELECT g.id AS dim_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS dim_name,
            q.dok_level AS dok_level,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${dokBaseFrom}
            AND g.id IS NOT NULL AND q.dok_level IN (${dokPh})
          GROUP BY g.id, g.display_name, g.name, q.dok_level
          LIMIT 4000
        `;
      } else if (customDim === 'subject') {
        dimSql = `
          SELECT sub.id AS dim_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS dim_name,
            q.dok_level AS dok_level,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${dokBaseFrom}
            AND sub.id IS NOT NULL AND q.dok_level IN (${dokPh})
          GROUP BY sub.id, sub.name, q.dok_level
          LIMIT 4000
        `;
      } else {
        dimSql = `
          SELECT reg.id AS dim_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS dim_name,
            q.dok_level AS dok_level,
            (SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0)) * 100 AS avg_accuracy_pct
          ${dokBaseFrom}
            AND reg.id IS NOT NULL AND q.dok_level IN (${dokPh})
          GROUP BY reg.id, reg.name, q.dok_level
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
        dimMap.get(did).scores[Number(row.dok_level)] = toPct(row.avg_accuracy_pct);
      }
      customBuilder = {
        dokLevels: pickDoks.map((d) => ({ id: d, name: dokLabel(d) })),
        dimensions: [...dimMap.values()].slice(0, 40)
      };
    }

    return res.json({
      dokScores,
      dokTrend,
      distributionByDok,
      regionDokRows: regionRows || [],
      schoolDokRows: schoolRows || [],
      subjectDokMatrix,
      gradeDokGrouped,
      growthComparison,
      hotLotAnalysis,
      comparisonByRegion,
      comparisonBySchool,
      customBuilder,
      segmentCards: {
        strongest: pickTopDok(dokScores),
        weakest: pickLowDok(dokScores),
        mostImproved,
        mostDeclining
      },
      insights,
      meta: {
        recordCount,
        customDim: ['region', 'school', 'grade', 'subject'].includes(customDim) ? customDim : 'region'
      }
    });
  } catch (error) {
    console.error('getDokAnalysisAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load DOK analysis',
      code: 'DOK_ANALYTICS_ERROR',
      message: error.message
    });
  }
}
