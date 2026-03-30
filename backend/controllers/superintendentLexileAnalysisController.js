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
const MAX_TREND_SCHOOLS = 24;

/** Fixed Lexile histogram buckets (L) */
const LEXILE_BUCKETS = [
  { key: 'b0_400', label: '0–400L', min: 0, max: 400 },
  { key: 'b400_600', label: '400–600L', min: 400, max: 600 },
  { key: 'b600_800', label: '600–800L', min: 600, max: 800 },
  { key: 'b800_1000', label: '800–1000L', min: 800, max: 1000 },
  { key: 'b1000_1200', label: '1000–1200L', min: 1000, max: 1200 },
  { key: 'b1200p', label: '1200L+', min: 1200, max: 100000 }
];

function bucketLexileHistogram(L) {
  const x = Number(L);
  if (!Number.isFinite(x)) return null;
  for (const b of LEXILE_BUCKETS) {
    if (x >= b.min && x < b.max) return b.key;
    if (b.max >= 100000 && x >= b.min) return b.key;
  }
  return LEXILE_BUCKETS[0].key;
}

function readingCategory(L) {
  const x = Number(L);
  if (!Number.isFinite(x)) return null;
  if (x < 600) return 'belowBasic';
  if (x < 800) return 'basic';
  if (x < 1000) return 'proficient';
  return 'advanced';
}

function growthCategory(delta) {
  const d = Number(delta);
  if (!Number.isFinite(d)) return null;
  if (d < -10) return 'declined';
  if (d <= 10) return 'noChange';
  if (d <= 75) return 'moderate';
  return 'high';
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

async function resolveLexileSubjectId(subjectIdsFilter) {
  if (subjectIdsFilter?.length === 1) return Number(subjectIdsFilter[0]);
  const rows = await executeQuery(
    "SELECT id FROM subjects WHERE LOWER(name) IN ('english','reading','english language') ORDER BY id ASC LIMIT 1"
  );
  return rows?.[0]?.id != null ? Number(rows[0].id) : null;
}

function appendLexileFilters({ gradeIds, assignmentId, startDate, endDate }) {
  let sql = '';
  const params = [];
  if (gradeIds.length) {
    sql += ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
    params.push(...gradeIds);
  }
  if (Number.isFinite(assignmentId)) {
    sql += ' AND a.assignment_id = ?';
    params.push(assignmentId);
  }
  if (startDate) {
    sql += ' AND DATE(COALESCE(a.date_taken, a.created_at)) >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND DATE(COALESCE(a.date_taken, a.created_at)) <= ?';
    params.push(endDate);
  }
  return { sql, params };
}

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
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

function packTrendLines(rows, entityIdKey, entityNameKey) {
  const byEntity = new Map();
  for (const row of rows || []) {
    const id = Number(row[entityIdKey]);
    const name = row[entityNameKey] || `Entity ${id}`;
    const d = row.d ? String(row.d).slice(0, 10) : '';
    if (!byEntity.has(id)) byEntity.set(id, { id, name, points: [] });
    byEntity.get(id).points.push({
      dateLabel: d,
      avgLexile: toNum(row.avg_lexile),
      n: Number(row.n) || 0
    });
  }
  return [...byEntity.values()].map((line) => ({
    ...line,
    points: line.points.slice(-50)
  }));
}

function packMonthlyGrowth(rows, entityIdKey, entityNameKey) {
  const byEntity = new Map();
  for (const row of rows || []) {
    const id = Number(row[entityIdKey]);
    const name = row[entityNameKey] || `Entity ${id}`;
    const ym = row.ym;
    if (!byEntity.has(id)) byEntity.set(id, { id, name, points: [] });
    byEntity.get(id).points.push({ label: ym, avgLexile: toNum(row.avg_lexile) });
  }
  const out = [];
  for (const line of byEntity.values()) {
    const pts = [...line.points].sort((a, b) => a.label.localeCompare(b.label));
    const growthPts = [];
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) {
        growthPts.push({ label: pts[i].label, growthLexile: 0, avgLexile: pts[i].avgLexile });
      } else {
        const prev = pts[i - 1].avgLexile;
        const cur = pts[i].avgLexile;
        const g = prev != null && cur != null ? cur - prev : 0;
        growthPts.push({ label: pts[i].label, growthLexile: Math.round(g * 10) / 10, avgLexile: cur });
      }
    }
    out.push({ id: line.id, name: line.name, points: growthPts.slice(-18) });
  }
  return out;
}

function computeInsights({
  regionAvgs,
  gradeAvgs,
  readingCategories,
  growthBuckets,
  hotLotGap
}) {
  const insights = [];
  const regs = (regionAvgs || []).filter((r) => r.avgLexile != null);
  if (regs.length >= 2) {
    const sorted = [...regs].sort((a, b) => (a.avgLexile || 0) - (b.avgLexile || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name) {
      insights.push({
        severity: 'warning',
        text: `${low.name} has the lowest average Lexile (${Math.round(low.avgLexile)}L) in the current filters.`
      });
    }
    if (high?.name && high.id !== low?.id) {
      insights.push({
        severity: 'success',
        text: `${high.name} leads with ${Math.round(high.avgLexile)}L average Lexile.`
      });
    }
  }

  const tot =
    (readingCategories?.belowBasic || 0) +
    (readingCategories?.basic || 0) +
    (readingCategories?.proficient || 0) +
    (readingCategories?.advanced || 0);
  if (tot > 0) {
    const pctBelow = Math.round(((readingCategories.belowBasic || 0) / tot) * 100);
    if (pctBelow >= 30) {
      insights.push({
        severity: 'warning',
        text: `${pctBelow}% of students are in the Below Basic reading band based on latest Lexile estimates.`
      });
    }
  }

  const grades = (gradeAvgs || []).filter((g) => g.avgGrowth != null && g.avgGrowth > 25);
  if (grades.length) {
    const top = [...grades].sort((a, b) => (b.avgGrowth || 0) - (a.avgGrowth || 0))[0];
    insights.push({
      severity: 'success',
      text: `${top.name} shows strong average Lexile growth (+${Math.round(top.avgGrowth)}L) vs prior assessment.`
    });
  }

  if (hotLotGap != null && hotLotGap > 120) {
    insights.push({
      severity: 'warning',
      text: `Higher-order reading gaps: average Lexile in lower grades trails higher grades by ~${Math.round(hotLotGap)}L (check grade breakdown).`
    });
  }

  const gb = growthBuckets || {};
  const declined = gb.declined || 0;
  const totalG = declined + (gb.noChange || 0) + (gb.moderate || 0) + (gb.high || 0);
  if (totalG > 0 && declined / totalG > 0.35) {
    insights.push({
      severity: 'warning',
      text: `Over one-third of students with prior Lexile data declined on their latest assessment.`
    });
  }

  return insights.slice(0, 14);
}

function buildEmpty() {
  return {
    trendByRegion: [],
    trendBySchool: [],
    lexileHistogram: [],
    regionAvgs: [],
    schoolAvgs: [],
    gradeAvgs: [],
    growthDistribution: { declined: 0, noChange: 0, moderate: 0, high: 0 },
    readingCategories: { belowBasic: 0, basic: 0, proficient: 0, advanced: 0 },
    regionMonthlyGrowth: [],
    customBuilder: { series: [], metric: 'avgLexile' },
    segmentCards: {
      highestRegion: null,
      lowestRegion: null,
      mostImprovedRegion: null,
      mostDecliningRegion: null
    },
    insights: [],
    meta: { recordCount: 0, englishSubjectId: null }
  };
}

export async function getLexileAnalysisAnalytics(req, res) {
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

    const customDim = String(req.query.customDim || 'region').toLowerCase();
    const customMetric = String(req.query.customMetric || 'avgLexile').toLowerCase();

    const englishSubjectId = await resolveLexileSubjectId(subjectIds.length ? subjectIds : null);
    if (!englishSubjectId) {
      return res.json({
        ...buildEmpty(),
        meta: { recordCount: 0, englishSubjectId: null, message: 'No English/Reading subject found for Lexile.' }
      });
    }

    let effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json({ ...buildEmpty(), meta: { recordCount: 0, englishSubjectId } });
    }
    if (effectiveSchoolIds.length > MAX_SCHOOLS_SCOPE) {
      effectiveSchoolIds = effectiveSchoolIds.slice(0, MAX_SCHOOLS_SCOPE);
    }

    const schPh = effectiveSchoolIds.map(() => '?').join(',');
    const extra = appendLexileFilters({ gradeIds, assignmentId, startDate, endDate });
    const baseParams = [englishSubjectId, ...effectiveSchoolIds, ...extra.params];

    const lexileBaseFrom = `
      FROM assessments a
      JOIN users u ON u.id = a.student_id AND u.role = 'student'
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      LEFT JOIN grades g ON g.id = u.grade_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      WHERE a.subject_id = ?
        AND a.estimated_lexile IS NOT NULL
        AND a.rit_score IS NOT NULL
        AND u.school_id IN (${schPh})
        ${extra.sql}
    `;

    const countRow = await executeQuery(`SELECT COUNT(*) AS n ${lexileBaseFrom}`, baseParams).catch(() => [{ n: 0 }]);
    const recordCount = Number(countRow?.[0]?.n) || 0;

    if (recordCount === 0) {
      return res.json({
        ...buildEmpty(),
        meta: { recordCount: 0, englishSubjectId }
      });
    }

    const [
      trendRegionRows,
      trendSchoolRows,
      regionAvgRows,
      schoolAvgRows,
      gradeAvgRows,
      histRows,
      deltaRows,
      readingLatestRows,
      regionMonthRows,
      gradeGrowthRows,
      regionGrowthRows
    ] = await Promise.all([
      executeQuery(
        `
        SELECT DATE(COALESCE(a.date_taken, a.created_at)) AS d,
          reg.id AS entity_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS entity_name,
          AVG(a.estimated_lexile) AS avg_lexile, COUNT(*) AS n
        ${lexileBaseFrom}
          AND reg.id IS NOT NULL
        GROUP BY DATE(COALESCE(a.date_taken, a.created_at)), reg.id, reg.name
        ORDER BY d ASC
        LIMIT 6000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE(COALESCE(a.date_taken, a.created_at)) AS d,
          sch.id AS entity_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS entity_name,
          AVG(a.estimated_lexile) AS avg_lexile, COUNT(*) AS n
        ${lexileBaseFrom}
        GROUP BY DATE(COALESCE(a.date_taken, a.created_at)), sch.id, sch.name
        ORDER BY d ASC
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH latest AS (
          SELECT reg.id AS region_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
            a.student_id, a.estimated_lexile AS lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id, reg.id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn
          ${lexileBaseFrom}
            AND reg.id IS NOT NULL
        )
        SELECT region_id, region_name, AVG(lexile) AS avg_lexile, COUNT(*) AS n
        FROM latest WHERE rn = 1
        GROUP BY region_id, region_name
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH latest AS (
          SELECT sch.id AS school_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
            a.student_id, a.estimated_lexile AS lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id, sch.id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn
          ${lexileBaseFrom}
        )
        SELECT school_id, school_name, AVG(lexile) AS avg_lexile, COUNT(*) AS n
        FROM latest WHERE rn = 1
        GROUP BY school_id, school_name
        ORDER BY avg_lexile DESC
        LIMIT 80
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH latest AS (
          SELECT g.id AS grade_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
            a.student_id, a.estimated_lexile AS lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id, g.id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn
          ${lexileBaseFrom}
            AND g.id IS NOT NULL
        )
        SELECT grade_id, grade_name, AVG(lexile) AS avg_lexile, COUNT(*) AS n
        FROM latest WHERE rn = 1
        GROUP BY grade_id, grade_name
        ORDER BY grade_id ASC
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH latest AS (
          SELECT a.student_id, a.estimated_lexile AS lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn
          ${lexileBaseFrom}
        )
        SELECT lexile FROM latest WHERE rn = 1
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH ord AS (
          SELECT a.student_id, a.estimated_lexile AS lexile,
            LAG(a.estimated_lexile) OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) ASC, a.id ASC
            ) AS prev_lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn_desc
          ${lexileBaseFrom}
        )
        SELECT lexile - prev_lexile AS delta
        FROM ord
        WHERE rn_desc = 1 AND prev_lexile IS NOT NULL
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH latest AS (
          SELECT a.student_id, a.estimated_lexile AS lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn
          ${lexileBaseFrom}
        )
        SELECT lexile FROM latest WHERE rn = 1
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE_FORMAT(COALESCE(a.date_taken, a.created_at), '%Y-%m') AS ym,
          reg.id AS entity_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS entity_name,
          AVG(a.estimated_lexile) AS avg_lexile
        ${lexileBaseFrom}
          AND reg.id IS NOT NULL
        GROUP BY ym, reg.id, reg.name
        ORDER BY ym ASC
        LIMIT 2000
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH ord AS (
          SELECT g.id AS grade_id, COALESCE(g.display_name, g.name) AS grade_name,
            a.student_id, a.estimated_lexile AS lexile,
            LAG(a.estimated_lexile) OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) ASC, a.id ASC
            ) AS prev_lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn_desc
          ${lexileBaseFrom}
            AND g.id IS NOT NULL
        )
        SELECT grade_id, grade_name, AVG(lexile - prev_lexile) AS avg_growth
        FROM ord
        WHERE rn_desc = 1 AND prev_lexile IS NOT NULL
        GROUP BY grade_id, grade_name
        `,
        baseParams
      ),
      executeQuery(
        `
        WITH ord AS (
          SELECT reg.id AS region_id,
            a.student_id, a.estimated_lexile AS lexile,
            LAG(a.estimated_lexile) OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) ASC, a.id ASC
            ) AS prev_lexile,
            ROW_NUMBER() OVER (
              PARTITION BY a.student_id
              ORDER BY COALESCE(a.date_taken, a.created_at) DESC, a.id DESC
            ) AS rn_desc
          ${lexileBaseFrom}
            AND reg.id IS NOT NULL
        )
        SELECT region_id, AVG(lexile - prev_lexile) AS avg_growth
        FROM ord
        WHERE rn_desc = 1 AND prev_lexile IS NOT NULL
        GROUP BY region_id
        `,
        baseParams
      )
    ]);

    const trendByRegion = packTrendLines(trendRegionRows, 'entity_id', 'entity_name');
    const allSchoolTrend = packTrendLines(trendSchoolRows, 'entity_id', 'entity_name');
    const trendBySchool = allSchoolTrend.slice(0, MAX_TREND_SCHOOLS);

    const regionAvgs = (regionAvgRows || []).map((r) => ({
      id: Number(r.region_id),
      name: r.region_name,
      avgLexile: toNum(r.avg_lexile),
      n: Number(r.n) || 0
    }));
    const schoolAvgs = (schoolAvgRows || []).map((r) => ({
      id: Number(r.school_id),
      name: r.school_name,
      avgLexile: toNum(r.avg_lexile),
      n: Number(r.n) || 0
    }));
    const gradeAvgs = (gradeAvgRows || []).map((r) => ({
      id: Number(r.grade_id),
      name: r.grade_name,
      avgLexile: toNum(r.avg_lexile),
      n: Number(r.n) || 0
    }));

    const gradeGrowthMap = new Map(
      (gradeGrowthRows || []).map((r) => [Number(r.grade_id), toNum(r.avg_growth)])
    );
    const regionGrowthMap = new Map(
      (regionGrowthRows || []).map((r) => [Number(r.region_id), toNum(r.avg_growth)])
    );
    for (const g of gradeAvgs) {
      g.avgGrowth = gradeGrowthMap.get(g.id) ?? null;
    }
    for (const r of regionAvgs) {
      r.avgGrowth = regionGrowthMap.get(r.id) ?? null;
    }

    const histCounts = {};
    LEXILE_BUCKETS.forEach((b) => {
      histCounts[b.key] = 0;
    });
    for (const r of histRows || []) {
      const k = bucketLexileHistogram(r.lexile);
      if (k && histCounts[k] !== undefined) histCounts[k]++;
    }
    const lexileHistogram = LEXILE_BUCKETS.map((b) => ({
      label: b.label,
      key: b.key,
      count: histCounts[b.key] || 0
    }));

    const growthDistribution = { declined: 0, noChange: 0, moderate: 0, high: 0 };
    for (const r of deltaRows || []) {
      const cat = growthCategory(r.delta);
      if (cat && growthDistribution[cat] !== undefined) growthDistribution[cat]++;
    }

    const readingCategories = { belowBasic: 0, basic: 0, proficient: 0, advanced: 0 };
    for (const r of readingLatestRows || []) {
      const c = readingCategory(r.lexile);
      if (c && readingCategories[c] !== undefined) readingCategories[c]++;
    }

    const regionMonthlyGrowth = packMonthlyGrowth(regionMonthRows, 'entity_id', 'entity_name');

    let highestRegion = null;
    let lowestRegion = null;
    if (regionAvgs.length) {
      const sorted = [...regionAvgs].sort((a, b) => (a.avgLexile || 0) - (b.avgLexile || 0));
      lowestRegion = sorted[0];
      highestRegion = sorted[sorted.length - 1];
    }

    let mostImprovedRegion = null;
    let mostDecliningRegion = null;
    for (const line of regionMonthlyGrowth) {
      const pts = line.points || [];
      if (pts.length < 2) continue;
      const last = pts[pts.length - 1];
      if (mostImprovedRegion == null || last.growthLexile > mostImprovedRegion.growthLexile) {
        mostImprovedRegion = { id: line.id, name: line.name, growthLexile: last.growthLexile, label: last.label };
      }
      if (mostDecliningRegion == null || last.growthLexile < mostDecliningRegion.growthLexile) {
        mostDecliningRegion = { id: line.id, name: line.name, growthLexile: last.growthLexile, label: last.label };
      }
    }

    const gradeVals = gradeAvgs.map((g) => g.avgLexile).filter((x) => x != null);
    let hotLotGap = null;
    if (gradeVals.length >= 2) {
      hotLotGap = Math.max(...gradeVals) - Math.min(...gradeVals);
    }

    const insights = computeInsights({
      regionAvgs,
      gradeAvgs,
      readingCategories,
      growthDistribution,
      hotLotGap
    });

    let customBuilder = { series: [], metric: customMetric === 'growth' ? 'avgGrowth' : 'avgLexile' };
    const pickDim = ['region', 'school', 'grade'].includes(customDim) ? customDim : 'region';

    if (pickDim === 'region') {
      customBuilder.series = regionAvgs.map((r) => ({
        id: r.id,
        name: r.name,
        avgLexile: r.avgLexile,
        avgGrowth: r.avgGrowth ?? null
      }));
    } else if (pickDim === 'school') {
      customBuilder.series = schoolAvgs.slice(0, 30).map((s) => ({
        id: s.id,
        name: s.name,
        avgLexile: s.avgLexile,
        avgGrowth: null
      }));
    } else {
      customBuilder.series = gradeAvgs.map((g) => ({
        id: g.id,
        name: g.name,
        avgLexile: g.avgLexile,
        avgGrowth: g.avgGrowth
      }));
    }

    const regionCatalog = await getScopedRegionCatalog(userId, role, regionIds);

    return res.json({
      trendByRegion,
      trendBySchool,
      lexileHistogram,
      regionAvgs: regionCatalog.length
        ? regionCatalog.map((c) => {
            const ex = regionAvgs.find((r) => r.id === c.id);
            return ex || { id: c.id, name: c.name, avgLexile: null, n: 0 };
          })
        : regionAvgs,
      schoolAvgs,
      gradeAvgs,
      growthDistribution,
      readingCategories,
      regionMonthlyGrowth,
      customBuilder,
      segmentCards: {
        highestRegion: highestRegion,
        lowestRegion: lowestRegion,
        mostImprovedRegion,
        mostDecliningRegion
      },
      insights,
      meta: {
        recordCount,
        englishSubjectId,
        regionCatalog: regionCatalog.map((r) => ({ id: r.id, name: r.name }))
      }
    });
  } catch (error) {
    console.error('getLexileAnalysisAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load Lexile analysis',
      code: 'LEXILE_ANALYTICS_ERROR',
      message: error.message
    });
  }
}
