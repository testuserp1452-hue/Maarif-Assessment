import { executeQuery, getAllTeachersCount } from '../config/database.js';
import { getRegionalAdminSchoolIds } from './regionsController.js';


function parseCsvIds(q) {
  if (!q || String(q).trim() === '') return [];
  return String(q)
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

let cachedUsersHasIsActive = null;

async function usersTableHasIsActiveColumn() {
  if (cachedUsersHasIsActive !== null) return cachedUsersHasIsActive;
  try {
    const rows = await executeQuery(
      `SELECT COUNT(*) AS c
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users'
         AND COLUMN_NAME = 'is_active'`
    );
    cachedUsersHasIsActive = Number(rows?.[0]?.c) > 0;
  } catch {
    cachedUsersHasIsActive = false;
  }
  return cachedUsersHasIsActive;
}

export async function getAllTeachers(req, res) {
  try {
    const totalTeachers = await getAllTeachersCount();
    console.log('Teachers Count:', totalTeachers);
    console.log('Filters:', req.query);
    res.json({ totalTeachers: Number(totalTeachers || 0) });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch teachers count',
      message: error.message
    });
  }
}
/**
 * GET /regions/me/reports/teachers-metrics
 */
export async function getMyRegionTeachersMetrics(req, res) {
  try {
    console.log('Filters:', req.query);
    const userId = req.user.id;
    const role = req.user.role || 'regional';

    const regionIds = parseCsvIds(req.query.regionIds);
    const schoolIds = parseCsvIds(req.query.schoolIds);
    const gradeIds = parseCsvIds(req.query.gradeIds);

    const allowedSchoolIds = await getRegionalAdminSchoolIds(userId, role);

    const emptyTablePagination = (page, limit) => ({
      page,
      totalPages: 1,
      total: 0,
      limit
    });

    if (!allowedSchoolIds?.length) {
      console.log('Effective School IDs:', []);
      const totalTeachers = Number(0);
      console.log('Teachers Count:', totalTeachers);
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 25));
      return res.json({
        totalTeachers,
        bySchool: [],
        byRegion: [],
        byRegionByGrade: [],
        tableRows: [],
        pagination: emptyTablePagination(page, limit)
      });
    }

    let effectiveSchoolIds = [...allowedSchoolIds];

    if (regionIds.length) {
      const placeholders = regionIds.map(() => '?').join(',');
      const regionSchools = await executeQuery(
        `SELECT DISTINCT school_id FROM school_regions WHERE region_id IN (${placeholders})`,
        regionIds
      );

      const regionSchoolSet = new Set(
        (regionSchools || []).map((r) => Number(r.school_id))
      );

      effectiveSchoolIds = effectiveSchoolIds.filter((id) =>
        regionSchoolSet.has(id)
      );
    }

    if (schoolIds.length) {
      const schoolSet = new Set(schoolIds);
      effectiveSchoolIds = effectiveSchoolIds.filter((id) =>
        schoolSet.has(id)
      );
    }

    console.log('Effective School IDs:', effectiveSchoolIds);

    if (!effectiveSchoolIds.length) {
      const totalTeachers = Number(0);
      console.log('Teachers Count:', totalTeachers);
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 25));
      return res.json({
        totalTeachers,
        bySchool: [],
        byRegion: [],
        byRegionByGrade: [],
        tableRows: [],
        pagination: emptyTablePagination(page, limit)
      });
    }

    const schoolPlaceholders = effectiveSchoolIds.map(() => '?').join(',');
    const hasIsActive = await usersTableHasIsActiveColumn();

    const whereParts = [
      `LOWER(u.role) = 'teacher'`,
      `u.school_id IN (${schoolPlaceholders})`,
    ];
    if (hasIsActive) {
      whereParts.push('u.is_active = 1');
    }

    const baseParams = [...effectiveSchoolIds];

    let gradeClause = '';
    const paramsForBreakdown = [...baseParams];
    if (gradeIds.length) {
      const gradePlaceholders = gradeIds.map(() => '?').join(',');
      gradeClause = ` AND tga.grade_id IN (${gradePlaceholders})`;
      paramsForBreakdown.push(...gradeIds);
    }

    const breakdownSql = `
      SELECT
        s.id AS schoolId,
        COALESCE(s.name, CONCAT('School ', s.id)) AS name,
        COUNT(DISTINCT u.id) AS teacherCount
      FROM users u
      JOIN schools s ON s.id = u.school_id
      LEFT JOIN teacher_grade_assignments tga ON tga.teacher_id = u.id
      WHERE ${whereParts.join(' AND ')}${gradeClause}
      GROUP BY s.id, s.name
      ORDER BY teacherCount DESC, name ASC
    `;

    const breakdownRows = await executeQuery(breakdownSql, paramsForBreakdown);

    const bySchool = (breakdownRows || []).map((r) => ({
      schoolId: Number(r.schoolId),
      name: String(r.name || ''),
      count: Number(r.teacherCount || 0),
    }));

    const regionBreakdownSql = `
      SELECT
        reg.id AS regionId,
        COALESCE(reg.name, CONCAT('Region ', reg.id)) AS name,
        COUNT(DISTINCT u.id) AS teacherCount
      FROM users u
      JOIN schools s ON s.id = u.school_id
      JOIN school_regions sr ON sr.school_id = s.id
      JOIN regions reg ON reg.id = sr.region_id
      LEFT JOIN teacher_grade_assignments tga ON tga.teacher_id = u.id
      WHERE ${whereParts.join(' AND ')}${gradeClause}
      GROUP BY reg.id, reg.name
      ORDER BY teacherCount DESC, name ASC
    `;

    const regionRows = await executeQuery(regionBreakdownSql, paramsForBreakdown);

    const byRegion = (regionRows || []).map((r) => ({
      regionId: Number(r.regionId),
      name: String(r.name || ''),
      count: Number(r.teacherCount || 0),
    }));

    const regionGradeSql = `
      SELECT
        reg.id AS regionId,
        COALESCE(reg.name, CONCAT('Region ', reg.id)) AS regionName,
        g.id AS gradeId,
        COALESCE(NULLIF(TRIM(g.display_name), ''), NULLIF(TRIM(g.name), ''), CONCAT('Grade ', g.id)) AS gradeName,
        COUNT(DISTINCT u.id) AS teacherCount
      FROM users u
      JOIN schools s ON s.id = u.school_id
      JOIN school_regions sr ON sr.school_id = s.id
      JOIN regions reg ON reg.id = sr.region_id
      JOIN teacher_grade_assignments tga ON tga.teacher_id = u.id
      JOIN grades g ON g.id = tga.grade_id
      WHERE ${whereParts.join(' AND ')}${gradeClause}
      GROUP BY reg.id, reg.name, g.id, g.display_name, g.name
      ORDER BY reg.name ASC, g.id ASC
    `;

    const regionGradeRows = await executeQuery(regionGradeSql, paramsForBreakdown);

    const byRegionByGrade = (regionGradeRows || []).map((r) => ({
      regionId: Number(r.regionId),
      regionName: String(r.regionName || ''),
      gradeId: Number(r.gradeId),
      gradeName: String(r.gradeName || ''),
      count: Number(r.teacherCount || 0),
    }));

    const totalTeachers = bySchool.reduce((sum, row) => sum + row.count, 0);
    console.log('Teachers Count:', totalTeachers);

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 25));
    const sortKey = ['name', 'score', 'completion', 'participation', 'students'].includes(req.query.sortKey)
      ? req.query.sortKey
      : 'score';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const tableSearch = req.query.search ? String(req.query.search).trim() : '';
    const subjectId = req.query.subjectId ? parseInt(req.query.subjectId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const ritSub = `(SELECT MAX(ass.rit_score) FROM assessments ass WHERE ass.assignment_id = ast.assignment_id AND ass.student_id = ast.student_id AND ass.rit_score IS NOT NULL)`;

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

    let studentGradeClause = '';
    if (gradeIds.length) {
      studentGradeClause = ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
      assignParams.push(...gradeIds);
    }

    const metricsSql = `
      SELECT
        t2.id AS teacherId,
        COUNT(*) AS assigned,
        GROUP_CONCAT(DISTINCT sub.name ORDER BY sub.name SEPARATOR ', ') AS subjectNames,
        AVG((${ritSub}) / 300 * 100) AS avgScorePct,
        100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completionPct,
        100 * SUM(CASE WHEN ast.is_completed = 1 OR (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participationPct
      FROM users t2
      INNER JOIN teacher_grade_assignments tga ON tga.teacher_id = t2.id
      INNER JOIN users u ON u.role = 'student' AND u.school_id = t2.school_id AND u.grade_id = tga.grade_id
      INNER JOIN assignment_students ast ON ast.student_id = u.id
      INNER JOIN assignments a ON a.id = ast.assignment_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      WHERE LOWER(t2.role) = 'teacher' AND t2.school_id IN (${schoolPlaceholders})
        ${studentGradeClause}
        ${assignClause}
      GROUP BY t2.id
    `;
    const metricsParams = [...effectiveSchoolIds, ...assignParams];
    let metricsRows = [];
    try {
      metricsRows = await executeQuery(metricsSql, metricsParams);
    } catch (e) {
      console.error('teachers table metrics query:', e);
      metricsRows = [];
    }

    const metricsByTeacher = new Map(
      (metricsRows || []).map((r) => [
        Number(r.teacherId),
        {
          assigned: Number(r.assigned || 0),
          subjectNames: r.subjectNames ? String(r.subjectNames) : '',
          avgScorePct: r.avgScorePct != null ? Number(Number(r.avgScorePct).toFixed(1)) : null,
          completionPct: Number(Number(r.completionPct || 0).toFixed(1)),
          participationPct: Number(Number(r.participationPct || 0).toFixed(1))
        }
      ])
    );

    let teacherListWhere = `LOWER(u.role) = 'teacher' AND u.school_id IN (${schoolPlaceholders})`;
    const teacherListParams = [...effectiveSchoolIds];
    if (hasIsActive) {
      teacherListWhere += ' AND u.is_active = 1';
    }
    if (gradeIds.length) {
      const gph = gradeIds.map(() => '?').join(',');
      teacherListWhere += ` AND EXISTS (SELECT 1 FROM teacher_grade_assignments tga0 WHERE tga0.teacher_id = u.id AND tga0.grade_id IN (${gph}))`;
      teacherListParams.push(...gradeIds);
    }
    if (tableSearch) {
      teacherListWhere += ` AND (CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,'')) LIKE ? OR u.username LIKE ?)`;
      const like = `%${tableSearch}%`;
      teacherListParams.push(like, like);
    }

    const listSql = `
      SELECT
        u.id AS teacherId,
        u.school_id AS schoolId,
        COALESCE(NULLIF(TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))), ''), u.username, CONCAT('Teacher ', u.id)) AS teacherName,
        COALESCE(sch.name, CONCAT('School ', sch.id)) AS schoolName,
        (
          SELECT GROUP_CONCAT(DISTINCT reg.name ORDER BY reg.name SEPARATOR ', ')
          FROM school_regions sr
          INNER JOIN regions reg ON reg.id = sr.region_id
          WHERE sr.school_id = sch.id
        ) AS regionNames,
        (
          SELECT GROUP_CONCAT(DISTINCT COALESCE(NULLIF(TRIM(g.display_name), ''), NULLIF(TRIM(g.name), ''), CONCAT('Grade ', g.id)) ORDER BY g.display_name SEPARATOR ', ')
          FROM teacher_grade_assignments tgx
          INNER JOIN grades g ON g.id = tgx.grade_id
          WHERE tgx.teacher_id = u.id
        ) AS gradesLabel
      FROM users u
      INNER JOIN schools sch ON sch.id = u.school_id
      WHERE ${teacherListWhere}
      ORDER BY teacherName ASC
    `;
    let listRows = [];
    try {
      listRows = await executeQuery(listSql, teacherListParams);
    } catch (e) {
      console.error('teachers table list query:', e);
      listRows = [];
    }

    const tableRows = (listRows || []).map((row) => {
      const tid = Number(row.teacherId);
      const m = metricsByTeacher.get(tid);
      const name = String(row.teacherName || '').trim() || `Teacher ${tid}`;
      return {
        teacherId: tid,
        schoolId: Number(row.schoolId),
        name,
        region: row.regionNames ? String(row.regionNames) : '—',
        school: String(row.schoolName || '—'),
        subject: m?.subjectNames ? String(m.subjectNames) : '—',
        grade: row.gradesLabel ? String(row.gradesLabel) : '—',
        assigned: m?.assigned ?? 0,
        avgScorePct: m?.avgScorePct ?? null,
        completionPct: m?.completionPct ?? 0,
        participationPct: m?.participationPct ?? 0
      };
    });

    const sortFn = (a, b) => {
      if (sortKey === 'name') {
        const va = a.name.toLowerCase();
        const vb = b.name.toLowerCase();
        return sortDir === 'ASC' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      let va;
      let vb;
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
    tableRows.sort(sortFn);

    const totalTable = tableRows.length;
    const offset = (page - 1) * limit;
    const pagedRows = tableRows.slice(offset, offset + limit);

    res.json({
      totalTeachers,
      bySchool,
      byRegion,
      byRegionByGrade,
      tableRows: pagedRows,
      pagination: {
        page,
        totalPages: totalTable === 0 ? 1 : Math.max(1, Math.ceil(totalTable / limit)),
        total: totalTable,
        limit
      }
    });
  } catch (error) {
    console.error('getMyRegionTeachersMetrics error:', error);

    res.status(500).json({
      error: 'Failed to load teachers metrics',
      code: 'TEACHERS_METRICS_ERROR',
      message: error.message,
    });
  }
}

/**
 * GET /regions/me/teachers/:teacherId
 * Region-scoped teacher profile (superintendent / regional). Optional query params match teachers-metrics filters.
 */
export async function getMyRegionTeacherDetail(req, res) {
  try {
    const teacherId = parseInt(req.params.teacherId, 10);
    if (!Number.isFinite(teacherId)) {
      return res.status(400).json({ error: 'Invalid teacher id' });
    }

    const userId = req.user.id;
    const role = req.user.role || 'regional';
    const regionIds = parseCsvIds(req.query.regionIds);
    const schoolIds = parseCsvIds(req.query.schoolIds);
    const gradeIds = parseCsvIds(req.query.gradeIds);

    const allowedSchoolIds = await getRegionalAdminSchoolIds(userId, role);
    if (!allowedSchoolIds?.length) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    let effectiveSchoolIds = [...allowedSchoolIds];

    if (regionIds.length) {
      const placeholders = regionIds.map(() => '?').join(',');
      const regionSchools = await executeQuery(
        `SELECT DISTINCT school_id FROM school_regions WHERE region_id IN (${placeholders})`,
        regionIds
      );
      const regionSchoolSet = new Set((regionSchools || []).map((r) => Number(r.school_id)));
      effectiveSchoolIds = effectiveSchoolIds.filter((id) => regionSchoolSet.has(id));
    }

    if (schoolIds.length) {
      const schoolSet = new Set(schoolIds);
      effectiveSchoolIds = effectiveSchoolIds.filter((id) => schoolSet.has(id));
    }

    if (!effectiveSchoolIds.length) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    const schoolPlaceholders = effectiveSchoolIds.map(() => '?').join(',');
    const hasIsActive = await usersTableHasIsActiveColumn();

    const subjectId = req.query.subjectId ? parseInt(req.query.subjectId, 10) : null;
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';

    const ritSub = `(SELECT MAX(ass.rit_score) FROM assessments ass WHERE ass.assignment_id = ast.assignment_id AND ass.student_id = ast.student_id AND ass.rit_score IS NOT NULL)`;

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

    let studentGradeClause = '';
    if (gradeIds.length) {
      studentGradeClause = ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
      assignParams.push(...gradeIds);
    }

    const metricsSql = `
      SELECT
        t2.id AS teacherId,
        COUNT(*) AS assigned,
        GROUP_CONCAT(DISTINCT sub.name ORDER BY sub.name SEPARATOR ', ') AS subjectNames,
        AVG((${ritSub}) / 300 * 100) AS avgScorePct,
        100 * SUM(ast.is_completed = 1) / NULLIF(COUNT(*), 0) AS completionPct,
        100 * SUM(CASE WHEN ast.is_completed = 1 OR (${ritSub}) IS NOT NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS participationPct
      FROM users t2
      INNER JOIN teacher_grade_assignments tga ON tga.teacher_id = t2.id
      INNER JOIN users u ON u.role = 'student' AND u.school_id = t2.school_id AND u.grade_id = tga.grade_id
      INNER JOIN assignment_students ast ON ast.student_id = u.id
      INNER JOIN assignments a ON a.id = ast.assignment_id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      WHERE LOWER(t2.role) = 'teacher' AND t2.school_id IN (${schoolPlaceholders})
        AND t2.id = ?
        ${studentGradeClause}
        ${assignClause}
      GROUP BY t2.id
    `;
    const metricsParams = [...effectiveSchoolIds, teacherId, ...assignParams];

    let metricsRow = null;
    try {
      const mRows = await executeQuery(metricsSql, metricsParams);
      metricsRow = mRows?.[0] || null;
    } catch (e) {
      console.error('teacher detail metrics query:', e);
    }

    let teacherListWhere = `LOWER(u.role) = 'teacher' AND u.school_id IN (${schoolPlaceholders}) AND u.id = ?`;
    const teacherListParams = [...effectiveSchoolIds, teacherId];
    if (hasIsActive) {
      teacherListWhere += ' AND u.is_active = 1';
    }
    if (gradeIds.length) {
      const gph = gradeIds.map(() => '?').join(',');
      teacherListWhere += ` AND EXISTS (SELECT 1 FROM teacher_grade_assignments tga0 WHERE tga0.teacher_id = u.id AND tga0.grade_id IN (${gph}))`;
      teacherListParams.push(...gradeIds);
    }

    const listSql = `
      SELECT
        u.id AS teacherId,
        u.school_id AS schoolId,
        u.username AS username,
        COALESCE(NULLIF(TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))), ''), u.username, CONCAT('Teacher ', u.id)) AS teacherName,
        COALESCE(sch.name, CONCAT('School ', sch.id)) AS schoolName,
        (
          SELECT GROUP_CONCAT(DISTINCT reg.name ORDER BY reg.name SEPARATOR ', ')
          FROM school_regions sr
          INNER JOIN regions reg ON reg.id = sr.region_id
          WHERE sr.school_id = sch.id
        ) AS regionNames,
        (
          SELECT GROUP_CONCAT(DISTINCT COALESCE(NULLIF(TRIM(g.display_name), ''), NULLIF(TRIM(g.name), ''), CONCAT('Grade ', g.id)) ORDER BY g.display_name SEPARATOR ', ')
          FROM teacher_grade_assignments tgx
          INNER JOIN grades g ON g.id = tgx.grade_id
          WHERE tgx.teacher_id = u.id
        ) AS gradesLabel
      FROM users u
      INNER JOIN schools sch ON sch.id = u.school_id
      WHERE ${teacherListWhere}
    `;

    let listRows = [];
    try {
      listRows = await executeQuery(listSql, teacherListParams);
    } catch (e) {
      console.error('teacher detail list query:', e);
    }

    const row = listRows?.[0];
    if (!row) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    const m = metricsRow
      ? {
          assigned: Number(metricsRow.assigned || 0),
          subjectNames: metricsRow.subjectNames ? String(metricsRow.subjectNames) : '',
          avgScorePct:
            metricsRow.avgScorePct != null ? Number(Number(metricsRow.avgScorePct).toFixed(1)) : null,
          completionPct: Number(Number(metricsRow.completionPct || 0).toFixed(1)),
          participationPct: Number(Number(metricsRow.participationPct || 0).toFixed(1))
        }
      : {
          assigned: 0,
          subjectNames: '',
          avgScorePct: null,
          completionPct: 0,
          participationPct: 0
        };

    const tid = Number(row.teacherId);
    const name = String(row.teacherName || '').trim() || `Teacher ${tid}`;

    const studentsSql = `
      SELECT DISTINCT
        u.id AS studentId,
        COALESCE(NULLIF(TRIM(CONCAT(COALESCE(u.first_name,''), ' ', COALESCE(u.last_name,''))), ''), u.username, CONCAT('Student ', u.id)) AS studentName,
        COALESCE(NULLIF(TRIM(g.display_name), ''), NULLIF(TRIM(g.name), ''), CONCAT('Grade ', g.id)) AS gradeName
      FROM users t2
      INNER JOIN teacher_grade_assignments tga ON tga.teacher_id = t2.id
      INNER JOIN users u ON u.role = 'student' AND u.school_id = t2.school_id AND u.grade_id = tga.grade_id
      INNER JOIN assignment_students ast ON ast.student_id = u.id
      INNER JOIN assignments a ON a.id = ast.assignment_id
      LEFT JOIN grades g ON g.id = u.grade_id
      WHERE LOWER(t2.role) = 'teacher' AND t2.school_id IN (${schoolPlaceholders})
        AND t2.id = ?
        ${studentGradeClause}
        ${assignClause}
      ORDER BY studentName ASC
    `;

    let studentRows = [];
    try {
      studentRows = await executeQuery(studentsSql, metricsParams);
    } catch (e) {
      console.error('teacher detail students query:', e);
    }

    const studentIds = (studentRows || []).map((r) => Number(r.studentId)).filter((id) => Number.isFinite(id));

    let assessExtra = '';
    const assessBaseParams = [];
    if (Number.isFinite(subjectId)) {
      assessExtra += ' AND a.subject_id = ?';
      assessBaseParams.push(subjectId);
    }
    if (startDate) {
      assessExtra += ' AND DATE(a.date_taken) >= ?';
      assessBaseParams.push(startDate);
    }
    if (endDate) {
      assessExtra += ' AND DATE(a.date_taken) <= ?';
      assessBaseParams.push(endDate);
    }

    const historyPage = Math.max(1, parseInt(req.query.historyPage, 10) || 1);
    const historyLimit = Math.min(50, Math.max(5, parseInt(req.query.historyLimit, 10) || 10));
    const historyOffset = (historyPage - 1) * historyLimit;

    let performanceTrend = [];
    let subjectPerformance = [];
    let assessmentHistoryRows = [];
    let assessmentHistoryTotal = 0;
    let assessmentHistoryTotalPages = 1;

    if (studentIds.length) {
      const sidPlaceholders = studentIds.map(() => '?').join(',');

      const trendSql = `
        SELECT
          TRIM(CONCAT(COALESCE(a.assessment_period, ''), ' ', COALESCE(CAST(a.year AS CHAR), ''))) AS periodLabel,
          AVG(a.rit_score / 300 * 100) AS scorePct
        FROM assessments a
        WHERE a.student_id IN (${sidPlaceholders})
          AND a.rit_score IS NOT NULL
          ${assessExtra}
        GROUP BY periodLabel
        HAVING periodLabel IS NOT NULL AND TRIM(periodLabel) <> ''
        ORDER BY MIN(a.date_taken) ASC
      `;
      const trendParams = [...studentIds, ...assessBaseParams];

      const subjSql = `
        SELECT
          sub.name AS subjectName,
          AVG(a.rit_score / 300 * 100) AS avgScorePct
        FROM assessments a
        INNER JOIN subjects sub ON sub.id = a.subject_id
        WHERE a.student_id IN (${sidPlaceholders})
          AND a.rit_score IS NOT NULL
          ${assessExtra}
        GROUP BY sub.id, sub.name
        ORDER BY sub.name ASC
      `;

      const countSql = `
        SELECT COUNT(*) AS c
        FROM assessments a
        WHERE a.student_id IN (${sidPlaceholders})
          AND a.rit_score IS NOT NULL
          ${assessExtra}
      `;

      const histSql = `
        SELECT
          TRIM(CONCAT(COALESCE(a.assessment_period, ''), ' ', COALESCE(CAST(a.year AS CHAR), ''))) AS periodLabel,
          sub.name AS subjectName,
          a.rit_score AS rit,
          a.date_taken AS dateTaken,
          COALESCE(NULLIF(TRIM(CONCAT(COALESCE(su.first_name,''), ' ', COALESCE(su.last_name,''))), ''), su.username, CONCAT('Student ', su.id)) AS studentName
        FROM assessments a
        INNER JOIN subjects sub ON sub.id = a.subject_id
        INNER JOIN users su ON su.id = a.student_id
        WHERE a.student_id IN (${sidPlaceholders})
          AND a.rit_score IS NOT NULL
          ${assessExtra}
        ORDER BY a.date_taken DESC, a.id DESC
        LIMIT ? OFFSET ?
      `;

      try {
        const tRows = await executeQuery(trendSql, trendParams);
        performanceTrend = (tRows || []).map((r) => ({
          label: String(r.periodLabel || '').trim() || '—',
          scorePct: r.scorePct != null ? Number(Number(r.scorePct).toFixed(1)) : 0
        }));
      } catch (e) {
        console.error('teacher detail trend query:', e);
      }

      try {
        const sRows = await executeQuery(subjSql, trendParams);
        subjectPerformance = (sRows || []).map((r) => ({
          subject: String(r.subjectName || 'Subject'),
          avgScore: r.avgScorePct != null ? Number(Number(r.avgScorePct).toFixed(1)) : 0
        }));
      } catch (e) {
        console.error('teacher detail subject query:', e);
      }

      try {
        const cRows = await executeQuery(countSql, [...studentIds, ...assessBaseParams]);
        assessmentHistoryTotal = Number(cRows?.[0]?.c || 0);
        assessmentHistoryTotalPages = Math.max(1, Math.ceil(assessmentHistoryTotal / historyLimit));
      } catch (e) {
        console.error('teacher detail history count:', e);
      }

      try {
        const hRows = await executeQuery(histSql, [...studentIds, ...assessBaseParams, historyLimit, historyOffset]);
        assessmentHistoryRows = (hRows || []).map((r) => ({
          period: String(r.periodLabel || '').trim() || '—',
          subject: String(r.subjectName || '—'),
          rit: r.rit != null ? Number(Number(r.rit).toFixed(1)) : null,
          scorePct: r.rit != null ? Number(((Number(r.rit) / 300) * 100).toFixed(1)) : null,
          date: r.dateTaken ? String(r.dateTaken).slice(0, 10) : null,
          studentName: String(r.studentName || '—')
        }));
      } catch (e) {
        console.error('teacher detail history rows:', e);
      }
    }

    res.json({
      teacher: {
        teacherId: tid,
        schoolId: Number(row.schoolId),
        name,
        username: row.username ? String(row.username) : '',
        region: row.regionNames ? String(row.regionNames) : '—',
        school: String(row.schoolName || '—'),
        subject: m.subjectNames ? String(m.subjectNames) : '—',
        grade: row.gradesLabel ? String(row.gradesLabel) : '—',
        assigned: m.assigned,
        avgScorePct: m.avgScorePct,
        completionPct: m.completionPct,
        participationPct: m.participationPct
      },
      students: (studentRows || []).map((r) => ({
        studentId: Number(r.studentId),
        name: String(r.studentName || '').trim() || `Student ${r.studentId}`,
        gradeName: r.gradeName ? String(r.gradeName) : '—'
      })),
      performanceTrend,
      subjectPerformance,
      assessmentHistory: {
        rows: assessmentHistoryRows,
        total: assessmentHistoryTotal,
        page: historyPage,
        limit: historyLimit,
        totalPages: assessmentHistoryTotalPages
      }
    });
  } catch (error) {
    console.error('getMyRegionTeacherDetail error:', error);
    res.status(500).json({
      error: 'Failed to load teacher',
      code: 'TEACHER_DETAIL_ERROR',
      message: error.message
    });
  }
}
