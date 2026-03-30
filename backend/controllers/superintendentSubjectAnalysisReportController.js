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

const SCHOOL_REGION_JOIN = `
  LEFT JOIN (
    SELECT school_id, MIN(region_id) AS region_id
    FROM school_regions
    GROUP BY school_id
  ) spr ON spr.school_id = u.school_id
  LEFT JOIN regions reg ON reg.id = spr.region_id
`;

const MAX_SCHOOLS_SCOPE = 160;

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

async function fetchSubjectCatalog(subjectIdsFilter) {
  try {
    if (subjectIdsFilter?.length) {
      const ph = subjectIdsFilter.map(() => '?').join(',');
      const rows = await executeQuery(
        `SELECT id, COALESCE(name, CONCAT('Subject ', id)) AS name FROM subjects WHERE id IN (${ph}) ORDER BY name ASC`,
        subjectIdsFilter
      );
      return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Subject ${r.id}` }));
    }
    const rows = await executeQuery(
      `SELECT id, COALESCE(name, CONCAT('Subject ', id)) AS name FROM subjects ORDER BY name ASC`
    );
    return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Subject ${r.id}` }));
  } catch (e) {
    return [];
  }
}

async function fetchGradeCatalog(gradeIdsFilter) {
  try {
    if (gradeIdsFilter?.length) {
      const ph = gradeIdsFilter.map(() => '?').join(',');
      const rows = await executeQuery(
        `SELECT id, COALESCE(display_name, name, CONCAT('Grade ', id)) AS name
         FROM grades WHERE id IN (${ph}) ORDER BY id ASC`,
        gradeIdsFilter
      );
      return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Grade ${r.id}` }));
    }
    const rows = await executeQuery(
      `SELECT id, COALESCE(display_name, name, CONCAT('Grade ', id)) AS name FROM grades ORDER BY id ASC`
    );
    return (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Grade ${r.id}` }));
  } catch (e) {
    return [];
  }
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

function pickTopSubject(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.avgScorePct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (b.avgScorePct || 0) - (a.avgScorePct || 0))[0];
  return { id: x.id, name: x.name, avgScorePct: x.avgScorePct, sampleSize: x.sampleSize };
}

function pickLowSubject(arr) {
  const withData = (arr || []).filter((x) => (x.sampleSize ?? 0) > 0 && x.avgScorePct != null);
  if (!withData.length) return null;
  const x = [...withData].sort((a, b) => (a.avgScorePct || 0) - (b.avgScorePct || 0))[0];
  return { id: x.id, name: x.name, avgScorePct: x.avgScorePct, sampleSize: x.sampleSize };
}

function fastestDecliningSubjects(growthLines) {
  let best = null;
  let worst = null;
  for (const line of growthLines || []) {
    const pts = line.points || [];
    if (pts.length < 2) continue;
    const last = pts[pts.length - 1];
    if (last.growthPct > (best?.growthPct ?? -Infinity)) {
      best = { subjectId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
    if (last.growthPct < (worst?.growthPct ?? Infinity)) {
      worst = { subjectId: line.id, name: line.name, growthPct: last.growthPct, label: last.label };
    }
  }
  return { mostImproved: best, mostDeclining: worst };
}

function computeSubjectInsights({ subjectScores, subjectMatrixByRegion, growthComparison }) {
  const insights = [];
  const subs = (subjectScores || []).filter((x) => x.avgScorePct != null && (x.sampleSize ?? 0) > 0);
  if (subs.length >= 2) {
    const sorted = [...subs].sort((x, y) => (x.avgScorePct || 0) - (y.avgScorePct || 0));
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    if (low?.name) {
      insights.push({
        severity: 'warning',
        text: `${low.name} has the lowest average score (${toPct(low.avgScorePct)}%) among subjects in view.`
      });
    }
    if (high?.name && high.id !== low?.id) {
      insights.push({
        severity: 'success',
        text: `${high.name} leads with ${toPct(high.avgScorePct)}% average.`
      });
    }
  }

  const matrixRows = subjectMatrixByRegion?.byRegion || [];
  const subjects = subjectMatrixByRegion?.subjects || [];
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
        text: `${minR.name} is weakest in ${sub.name} (${toPct(minV)}%).`
      });
      break;
    }
  }

  for (const line of growthComparison || []) {
    const pts = line.points || [];
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      if (last.growthPct < -10) {
        insights.push({
          severity: 'warning',
          text: `${line.name} shows declining MoM trend (${last.growthPct}%).`
        });
        break;
      }
    }
  }

  return insights.slice(0, 16);
}

export async function getSubjectAnalysisAnalytics(req, res) {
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
    const customSubjectIds = parseCsvIds(req.query.customSubjectIds);

    let effectiveSchoolIds = await resolveEffectiveSchools(userId, role, regionIds, schoolIdsFilter);
    if (!effectiveSchoolIds.length) {
      return res.json({
        subjectScores: [],
        subjectTrend: [],
        distributionBySubject: [],
        subjectMatrixByRegion: { subjects: [], byRegion: [] },
        subjectMatrixBySchool: { subjects: [], bySchool: [] },
        gradeSubjectGrouped: { grades: [], subjects: [] },
        growthComparison: [],
        customBuilder: { subjects: [], dimensions: [] },
        segmentCards: {
          bestSubject: null,
          weakestSubject: null,
          mostImprovedSubject: null,
          mostDecliningSubject: null
        },
        insights: [],
        meta: { recordCount: 0 }
      });
    }

    if (effectiveSchoolIds.length > MAX_SCHOOLS_SCOPE) {
      effectiveSchoolIds = effectiveSchoolIds.slice(0, MAX_SCHOOLS_SCOPE);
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
        AND sub.id IS NOT NULL
        ${extra.sql}
    `;

    const [
      cmpSubject,
      trendRows,
      distSubject,
      regionSubjectRows,
      schoolSubjectRows,
      gradeSubjectRows,
      growthMonthRows
    ] = await Promise.all([
      executeQuery(
        `
        SELECT sub.id AS id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS name,
          AVG(${SCORE_PCT}) AS avg_score_pct, COUNT(*) AS sample_size
        ${baseFrom}
        GROUP BY sub.id, sub.name
        ORDER BY avg_score_pct DESC
        LIMIT 80
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE(a.created_at) AS d, sub.id AS subject_id,
          COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct, COUNT(*) AS n
        ${baseFrom}
        GROUP BY DATE(a.created_at), sub.id, sub.name
        ORDER BY d ASC
        LIMIT 6000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sub.id AS id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS name,
          SUM(CASE WHEN ${SCORE_PCT} < 40 THEN 1 ELSE 0 END) AS seg_low,
          SUM(CASE WHEN ${SCORE_PCT} >= 40 AND ${SCORE_PCT} < 60 THEN 1 ELSE 0 END) AS seg_below,
          SUM(CASE WHEN ${SCORE_PCT} >= 60 AND ${SCORE_PCT} < 80 THEN 1 ELSE 0 END) AS seg_avg,
          SUM(CASE WHEN ${SCORE_PCT} >= 80 THEN 1 ELSE 0 END) AS seg_high,
          COUNT(*) AS total_n
        ${baseFrom}
        GROUP BY sub.id, sub.name
        LIMIT 80
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT reg.id AS region_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS region_name,
          sub.id AS subject_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
          AND reg.id IS NOT NULL
        GROUP BY reg.id, reg.name, sub.id, sub.name
        LIMIT 8000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT sch.id AS school_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS school_name,
          sub.id AS subject_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
        GROUP BY sch.id, sch.name, sub.id, sub.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT g.id AS grade_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS grade_name,
          sub.id AS subject_id, COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct, COUNT(*) AS n
        ${baseFrom}
          AND g.id IS NOT NULL
        GROUP BY g.id, g.display_name, g.name, sub.id, sub.name
        LIMIT 12000
        `,
        baseParams
      ),
      executeQuery(
        `
        SELECT DATE_FORMAT(a.created_at, '%Y-%m') AS ym, sub.id AS subject_id,
          COALESCE(sub.name, CONCAT('Subject ', sub.id)) AS subject_name,
          AVG(${SCORE_PCT}) AS avg_score_pct
        ${baseFrom}
        GROUP BY ym, sub.id, sub.name
        ORDER BY ym ASC
        LIMIT 3000
        `,
        baseParams
      )
    ]);

    let subjectCatalog = await fetchSubjectCatalog(subjectIds.length ? subjectIds : null);
    if (!subjectCatalog.length) {
      const idsFromData = [...new Set(cmpSubject.map((r) => Number(r.id)))];
      if (idsFromData.length) {
        const ph = idsFromData.map(() => '?').join(',');
        const rows = await executeQuery(
          `SELECT id, COALESCE(name, CONCAT('Subject ', id)) AS name FROM subjects WHERE id IN (${ph}) ORDER BY name ASC`,
          idsFromData
        );
        subjectCatalog = (rows || []).map((r) => ({ id: Number(r.id), name: r.name || `Subject ${r.id}` }));
      }
    }

    const scoreById = new Map(cmpSubject.map((r) => [Number(r.id), r]));
    const subjectScores = subjectCatalog.map((c) => {
      const r = scoreById.get(c.id);
      if (r) {
        return {
          id: c.id,
          name: c.name,
          avgScorePct: toPct(r.avg_score_pct),
          sampleSize: Number(r.sample_size) || 0,
          hasData: true
        };
      }
      return {
        id: c.id,
        name: c.name,
        avgScorePct: null,
        sampleSize: 0,
        hasData: false
      };
    });

    const trendLines = packTrendLines(trendRows, 'subject_id', 'subject_name');
    const trendById = new Map(trendLines.map((l) => [l.id, l]));
    const subjectTrend = subjectCatalog.map((c) => trendById.get(c.id) || { id: c.id, name: c.name, points: [] });

    const distributionBySubject = mergeDistributionCatalog(
      subjectCatalog.map((c) => ({ id: c.id, name: c.name })),
      distSubject
    );

    const regionCatalog = await getScopedRegionCatalog(userId, role, regionIds);
    const subjOrdered = subjectCatalog;

    const byRegionId = new Map();
    for (const row of regionSubjectRows) {
      const rid = Number(row.region_id);
      if (!byRegionId.has(rid)) {
        byRegionId.set(rid, { regionId: rid, name: row.region_name, scores: {} });
      }
      byRegionId.get(rid).scores[Number(row.subject_id)] = toPct(row.avg_score_pct);
    }
    const subjectMatrixByRegion = {
      subjects: subjOrdered.map((s) => ({ id: s.id, name: s.name })),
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
    for (const row of schoolSubjectRows) {
      const sid = Number(row.school_id);
      if (!bySchoolId.has(sid)) {
        bySchoolId.set(sid, { schoolId: sid, name: row.school_name, scores: {} });
      }
      bySchoolId.get(sid).scores[Number(row.subject_id)] = toPct(row.avg_score_pct);
    }
    const subjectMatrixBySchool = {
      subjects: subjOrdered.map((s) => ({ id: s.id, name: s.name })),
      bySchool: schoolCat.map((c) => {
        const ex = bySchoolId.get(c.id);
        if (ex) return { schoolId: c.id, name: c.name, scores: ex.scores };
        return { schoolId: c.id, name: c.name, scores: {} };
      })
    };

    let grades = await fetchGradeCatalog(gradeIds.length ? gradeIds : null);
    if (!grades.length) {
      const gSeen = new Map();
      for (const row of gradeSubjectRows) {
        gSeen.set(Number(row.grade_id), row.grade_name);
      }
      grades = [...gSeen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    }

    const subGradeMap = new Map();
    for (const row of gradeSubjectRows) {
      const sid = Number(row.subject_id);
      const gid = Number(row.grade_id);
      if (!subGradeMap.has(sid)) {
        subGradeMap.set(sid, { subjectId: sid, subjectName: row.subject_name, scoresByGradeId: {} });
      }
      subGradeMap.get(sid).scoresByGradeId[gid] = toPct(row.avg_score_pct);
    }
    for (const c of subjectCatalog) {
      if (!subGradeMap.has(c.id)) {
        subGradeMap.set(c.id, { subjectId: c.id, subjectName: c.name, scoresByGradeId: {} });
      } else {
        const cur = subGradeMap.get(c.id);
        cur.subjectName = c.name;
      }
    }
    const gradeSubjectGrouped = {
      grades,
      subjects: subjectCatalog.map((c) => subGradeMap.get(c.id)).filter(Boolean)
    };

    const growthLines = packGrowthSeries(growthMonthRows, 'subject_id', 'subject_name');
    const growthById = new Map(growthLines.map((l) => [l.id, l]));
    const growthComparison = subjectCatalog.map((c) => growthById.get(c.id) || { id: c.id, name: c.name, points: [] });
    const { mostImproved, mostDeclining } = fastestDecliningSubjects(growthComparison);

    const segmentCards = {
      bestSubject: pickTopSubject(subjectScores),
      weakestSubject: pickLowSubject(subjectScores),
      mostImprovedSubject: mostImproved,
      mostDecliningSubject: mostDeclining
    };

    const insights = computeSubjectInsights({
      subjectScores,
      subjectMatrixByRegion,
      growthComparison
    });

    let customBuilder = { subjects: [], dimensions: [] };
    const dimSubjects =
      customSubjectIds.length > 0
        ? subjectCatalog.filter((s) => customSubjectIds.includes(s.id))
        : subjectCatalog.slice(0, 6);

    if (dimSubjects.length && ['region', 'school', 'grade'].includes(customDim)) {
      const extraB = appendAssessmentFilters({
        gradeIds,
        subjectIds: dimSubjects.map((s) => s.id),
        assignmentId,
        startDate,
        endDate
      });
      const baseParamsB = [...effectiveSchoolIds, ...extraB.params];
      const baseFromB = `
      FROM assessments a
      JOIN users u ON u.id = a.student_id AND u.role = 'student'
      JOIN assignments asn ON asn.id = a.assignment_id
      JOIN schools sch ON sch.id = u.school_id
      ${SCHOOL_REGION_JOIN}
      LEFT JOIN grades g ON g.id = u.grade_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      WHERE a.rit_score IS NOT NULL
        AND u.school_id IN (${schPh})
        AND sub.id IS NOT NULL
        ${extraB.sql}
    `;

      let builderRows = [];
      if (customDim === 'region') {
        builderRows = await executeQuery(
          `
          SELECT reg.id AS dim_id, COALESCE(reg.name, CONCAT('Region ', reg.id)) AS dim_name,
            sub.id AS subject_id, AVG(${SCORE_PCT}) AS avg_score_pct
          ${baseFromB}
            AND reg.id IS NOT NULL
          GROUP BY reg.id, reg.name, sub.id, sub.name
          LIMIT 2000
          `,
          baseParamsB
        );
      } else if (customDim === 'school') {
        builderRows = await executeQuery(
          `
          SELECT sch.id AS dim_id, COALESCE(sch.name, CONCAT('School ', sch.id)) AS dim_name,
            sub.id AS subject_id, AVG(${SCORE_PCT}) AS avg_score_pct
          ${baseFromB}
          GROUP BY sch.id, sch.name, sub.id, sub.name
          LIMIT 4000
          `,
          baseParamsB
        );
      } else {
        builderRows = await executeQuery(
          `
          SELECT g.id AS dim_id, COALESCE(g.display_name, g.name, CONCAT('Grade ', g.id)) AS dim_name,
            sub.id AS subject_id, AVG(${SCORE_PCT}) AS avg_score_pct
          ${baseFromB}
            AND g.id IS NOT NULL
          GROUP BY g.id, g.display_name, g.name, sub.id, sub.name
          LIMIT 4000
          `,
          baseParamsB
        );
      }

      const dimMap = new Map();
      for (const row of builderRows) {
        const did = Number(row.dim_id);
        if (!dimMap.has(did)) {
          dimMap.set(did, { id: did, name: row.dim_name, scores: {} });
        }
        dimMap.get(did).scores[Number(row.subject_id)] = toPct(row.avg_score_pct);
      }

      let dimList = [];
      if (customDim === 'region') {
        dimList = regionCatalog.map((c) => dimMap.get(c.id) || { id: c.id, name: c.name, scores: {} });
      } else if (customDim === 'school') {
        dimList = schoolCat.map((c) => dimMap.get(c.id) || { id: c.id, name: c.name, scores: {} });
      } else {
        dimList = grades.map((c) => dimMap.get(c.id) || { id: c.id, name: c.name, scores: {} });
      }

      customBuilder = {
        subjects: dimSubjects.map((s) => ({ id: s.id, name: s.name })),
        dimensions: dimList
      };
    }

    const recordCount = trendRows.reduce((s, r) => s + (Number(r.n) || 0), 0);

    res.json({
      subjectScores,
      subjectTrend,
      distributionBySubject,
      subjectMatrixByRegion,
      subjectMatrixBySchool,
      gradeSubjectGrouped,
      growthComparison,
      customBuilder,
      segmentCards,
      insights,
      meta: { recordCount, customDim: customSubjectIds.length ? customDim : null }
    });
  } catch (error) {
    console.error('getSubjectAnalysisAnalytics:', error);
    res.status(500).json({
      error: 'Failed to load subject analysis analytics',
      code: 'SUBJECT_ANALYSIS_ANALYTICS_ERROR',
      message: error.message
    });
  }
}
