import { createAssignment, getAssignmentById, updateAssignment, deleteAssignment } from './assignmentsController.js';
import { getQuestionsBySubject } from './adminController.js';
import { executeQuery } from '../config/database.js';
import fs from 'fs';
import { PDFParse } from 'pdf-parse';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  getDokReport,
  getLexileDistributionReport,
  getLexileAggregateReport,
  getLexileGrowthOverTimeReport,
  getDifficultyBandReport,
  getCompetencyMasteryReport,
  getGrowthData as getAdminGrowthData
} from './adminController.js';

import { gradeAnswerWithAI, analyzeScannedPdfPage } from '../utils/geminiService.js';
import { ollamaVisionChat } from '../utils/ollamaService.js';

// Get teacher dashboard overview
export const getTeacherDashboard = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Get teacher's assigned grades
    const gradeAssignments = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level
      FROM teacher_grade_assignments tga
      JOIN grades g ON tga.grade_id = g.id
      WHERE tga.teacher_id = ?
      ORDER BY g.grade_level, g.display_name
    `, [teacherId]);

    const gradeIds = gradeAssignments.map(ga => ga.grade_id);

    if (gradeIds.length === 0) {
      return res.json({
        teacher_id: teacherId,
        assigned_grades: [],
        available_subjects: [],
        statistics: {},
        recent_assessments: []
      });
    }

    // Subjects available to the teacher, derived from assessment configurations
    const availableSubjects = await executeQuery(`
      SELECT DISTINCT 
        s.id,
        s.name,
        s.description
      FROM subjects s
      JOIN assessment_configurations ac ON s.id = ac.subject_id
      WHERE ac.grade_id IN (${gradeIds.map(() => '?').join(',')})
      ORDER BY s.name
    `, gradeIds);

    // Get statistics for assigned grades
    const statsQuery = `
      SELECT 
        COUNT(DISTINCT u.id) as total_students,
        COUNT(DISTINCT a.id) as total_assessments,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as completed_assessments,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT sub.id) as total_subjects
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      WHERE u.school_id = ? 
        AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) 
        AND u.role = 'student'
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
    `;

    let stats;
    try {
      stats = await executeQuery(statsQuery, [user.school_id, ...gradeIds]);
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      stats = await executeQuery(
        statsQuery.replace(`AND (a.purpose IS NULL OR a.purpose = 'EXAM')`, ''),
        [user.school_id, ...gradeIds]
      );
    }

    // Get grade-wise statistics
    const gradeStatsQuery = `
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        COUNT(DISTINCT u.id) as student_count,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit
      FROM users u
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? 
        AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) 
        AND u.role = 'student'
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
      GROUP BY g.id, g.display_name
      ORDER BY g.grade_level, g.display_name
    `;

    let gradeStats;
    try {
      gradeStats = await executeQuery(gradeStatsQuery, [user.school_id, ...gradeIds]);
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      gradeStats = await executeQuery(
        gradeStatsQuery.replace(`AND (a.purpose IS NULL OR a.purpose = 'EXAM')`, ''),
        [user.school_id, ...gradeIds]
      );
    }

    // Get recent assessments for assigned grades
    const recentAssessmentsQuery = `
      SELECT 
        a.id,
        u.first_name,
        u.last_name,
        u.username,
        sub.name as subject_name,
        g.display_name as grade_name,
        a.rit_score,
        a.assessment_period,
        a.year,
        a.date_taken
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? 
        AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) 
        AND u.role = 'student' 
        AND a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
      ORDER BY a.date_taken DESC
      LIMIT 20
    `;

    let recentAssessments;
    try {
      recentAssessments = await executeQuery(recentAssessmentsQuery, [user.school_id, ...gradeIds]);
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      recentAssessments = await executeQuery(
        recentAssessmentsQuery.replace(`AND (a.purpose IS NULL OR a.purpose = 'EXAM')`, ''),
        [user.school_id, ...gradeIds]
      );
    }

    res.json({
      teacher_id: teacherId,
      assigned_grades: gradeAssignments.map(ga => ({
        id: ga.grade_id,
        name: ga.grade_name,
        gradeLevel: ga.grade_level
      })),
      available_subjects: availableSubjects,
      statistics: stats[0] || {},
      grade_statistics: gradeStats,
      recent_assessments: recentAssessments
    });

  } catch (error) {
    console.error('Error fetching teacher dashboard:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher dashboard',
      code: 'FETCH_TEACHER_DASHBOARD_ERROR'
    });
  }
};

// Teacher-scoped wrapper around admin DOK report
export const getTeacherDokOverview = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const { gradeId, sectionId } = req.query;
    const rawSectionIds = req.query.sectionIds;
    const sectionIds =
      rawSectionIds == null
        ? []
        : (Array.isArray(rawSectionIds) ? rawSectionIds : [rawSectionIds])
            .map((v) => parseInt(v, 10))
            .filter((n) => !isNaN(n));

    // Ensure teacher only sees their own school and (optionally) assigned grade
    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;

    if (sectionIds.length > 0) {
      // Validate all sections exist and belong to grades this teacher can access
      const placeholders = sectionIds.map(() => '?').join(',');
      const sectionRows = await executeQuery(
        `SELECT id, grade_id FROM grade_sections WHERE id IN (${placeholders})`,
        sectionIds
      );
      const found = new Set(sectionRows.map((r) => Number(r.id)));
      const missing = sectionIds.filter((id) => !found.has(Number(id)));
      if (missing.length) {
        return res.status(404).json({ error: 'Section not found', code: 'SECTION_NOT_FOUND', missing });
      }
      const gradeIdsForSections = Array.from(new Set(sectionRows.map((r) => Number(r.grade_id))));
      for (const gid of gradeIdsForSections) {
        const ok = await executeQuery(
          'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
          [teacherId, gid]
        );
        if (!ok.length) {
          return res.status(403).json({ error: 'Access denied to this section', code: 'ACCESS_DENIED' });
        }
      }
      if (gradeId && gradeIdsForSections.some((gid) => Number(gid) !== Number(gradeId))) {
        return res.status(400).json({ error: 'One or more sections do not belong to selected grade', code: 'INVALID_FILTERS' });
      }
      // If grade not selected, and all sections share a grade, align gradeId to that grade
      if (!gradeId && gradeIdsForSections.length === 1) {
        req.query.gradeId = gradeIdsForSections[0];
      }
      // Normalize to sectionIds (plural) for downstream
      delete req.query.sectionId;
      req.query.sectionIds = sectionIds;
    }

    if (sectionId) {
      const sectionRows = await executeQuery(
        'SELECT id, grade_id, display_name, name FROM grade_sections WHERE id = ? LIMIT 1',
        [sectionId]
      );
      if (!sectionRows.length) {
        return res.status(404).json({ error: 'Section not found', code: 'SECTION_NOT_FOUND' });
      }
      const sectionGradeId = Number(sectionRows[0].grade_id);
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, sectionGradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this section', code: 'ACCESS_DENIED' });
      }
      if (gradeId && Number(gradeId) !== sectionGradeId) {
        return res.status(400).json({ error: 'Section does not belong to selected grade', code: 'INVALID_FILTERS' });
      }
      // Align gradeId to the section's grade for consistent filtering
      req.query.gradeId = sectionGradeId;
      req.query.sectionId = sectionId;
    }

    if (gradeId) {
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, gradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
      }
      req.query.gradeId = gradeId;
    } else {
      // If sectionId/sectionIds were provided, gradeId may be aligned above.
      if (!sectionId && sectionIds.length === 0) delete req.query.gradeId;
    }

    return getDokReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherDokOverview:', error);
    return res.status(500).json({ error: 'Failed to fetch DOK overview' });
  }
};

// Teacher-scoped wrapper around admin Lexile distribution report
export const getTeacherLexileDistribution = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const { gradeId } = req.query;

    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;

    if (gradeId) {
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, gradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
      }
      req.query.gradeId = gradeId;
    } else {
      delete req.query.gradeId;
    }

    return getLexileDistributionReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherLexileDistribution:', error);
    return res.status(500).json({ error: 'Failed to fetch Lexile distribution' });
  }
};

// Teacher-scoped wrapper around admin Lexile aggregate report (across grades for teacher's school)
export const getTeacherLexileAggregate = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    // Force scope to teacher's school, ignore any incoming schoolIds/gradeIds
    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;

    // Let subjectId flow through (defaults to English/Reading in admin controller if missing)
    return getLexileAggregateReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherLexileAggregate:', error);
    return res.status(500).json({ error: 'Failed to fetch Lexile aggregate' });
  }
};

// Teacher-scoped wrapper around admin Lexile growth over time report (single grade, teacher's school)
export const getTeacherLexileGrowthOverTime = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const { gradeId } = req.query;

    if (!gradeId) {
      return res.json({ gradeLevel: null, benchmarkFloor: null, benchmarkTarget: null, periods: [] });
    }

    // Ensure teacher is assigned to this grade
    const gradeCheck = await executeQuery(
      'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
      [teacherId, gradeId]
    );
    if (gradeCheck.length === 0) {
      return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
    }

    // Scope to teacher's school; ignore any incoming schoolIds/gradeIds
    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;
    req.query.gradeId = gradeId;

    return getLexileGrowthOverTimeReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherLexileGrowthOverTime:', error);
    return res.status(500).json({ error: 'Failed to fetch Lexile growth over time' });
  }
};

// Teacher-scoped wrapper around admin difficulty band (band-wise correctness) report
export const getTeacherDifficultyBandReport = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const { gradeId } = req.query;

    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;

    if (gradeId) {
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, gradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
      }
      req.query.gradeId = gradeId;
    } else {
      delete req.query.gradeId;
    }

    return getDifficultyBandReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherDifficultyBandReport:', error);
    return res.status(500).json({ error: 'Failed to fetch band-wise correctness report' });
  }
};

// Teacher-scoped wrapper around admin competency mastery report (used for competency bar chart by framework)
export const getTeacherCompetencyMastery = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const { gradeId } = req.query;

    delete req.query.schoolIds;
    delete req.query.gradeIds;
    req.query.schoolId = user.school_id;

    if (gradeId) {
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, gradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
      }
      req.query.gradeId = gradeId;
    } else {
      delete req.query.gradeId;
    }

    return getCompetencyMasteryReport(req, res);
  } catch (error) {
    console.error('Error in getTeacherCompetencyMastery:', error);
    return res.status(500).json({ error: 'Failed to fetch competency mastery' });
  }
};

// Teacher-accessible list of all competencies (used to derive frameworks / competency tree)
export const getTeacherCompetencyFrameworks = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const competencies = await executeQuery(
      `
      SELECT 
        id,
        parent_id,
        code,
        name
      FROM competencies
      ORDER BY code, name
      `
    );

    res.json({ competencies });
  } catch (error) {
    console.error('Error in getTeacherCompetencyFrameworks:', error);
    return res.status(500).json({ error: 'Failed to fetch competency frameworks' });
  }
};

// Teacher-scoped growth data (growth metric reports with section-level averages)
export const getTeacherGrowthData = async (req, res) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const teacherId = user.id;
    const body = req.body || {};
    const { gradeId, subjectId } = body;

    // Determine which grades this teacher can access
    let gradeIds = [];
    if (gradeId) {
      const gradeCheck = await executeQuery(
        'SELECT 1 FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ? LIMIT 1',
        [teacherId, gradeId]
      );
      if (gradeCheck.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'ACCESS_DENIED' });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map((ga) => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json(null);
    }

    const gradePlaceholders = gradeIds.map(() => '?').join(',');
    const subjectClause = subjectId ? 'AND a.subject_id = ? ' : '';
    const subjectParams = subjectId ? [subjectId] : [];

    // Resolve subject name (or "All Subjects")
    let subjectName = 'All Subjects';
    if (subjectId) {
      const rows = await executeQuery('SELECT name FROM subjects WHERE id = ? LIMIT 1', [subjectId]);
      if (rows.length > 0) {
        subjectName = rows[0].name || subjectName;
      }
    }

    // 1) All assessment periods for this teacher's school + grades
    const periods = await executeQuery(
      `
      SELECT DISTINCT 
        CONCAT(a.assessment_period, ' ', a.year) AS period,
        a.year,
        a.assessment_period
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id = ?
        AND a.grade_id IN (${gradePlaceholders})
      ORDER BY a.year ASC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1
          WHEN 'EOY' THEN 2
        END ASC
      `,
      [...subjectParams, user.school_id, ...gradeIds]
    );

    // 2) "District" averages for this teacher = school-wide averages for their grades
    const districtRows = await executeQuery(
      `
      SELECT 
        CONCAT(a.assessment_period, ' ', a.year) AS period,
        a.year,
        a.assessment_period,
        AVG(a.rit_score) AS averageRITScore,
        COUNT(DISTINCT a.student_id) AS studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id = ?
        AND a.grade_id IN (${gradePlaceholders})
      GROUP BY a.year, a.assessment_period
      ORDER BY a.year ASC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1
          WHEN 'EOY' THEN 2
        END ASC
      `,
      [...subjectParams, user.school_id, ...gradeIds]
    );

    const districtAverages = districtRows.map((r) => ({
      period: r.period,
      year: Number(r.year),
      assessmentPeriod: r.assessment_period,
      averageRITScore: r.averageRITScore != null ? Number(r.averageRITScore) : null,
      studentCount: r.studentCount != null ? Number(r.studentCount) : 0
    }));

    // 3) Section-level (class) averages — each grade_section_id acts like a "school" line
    const sectionRows = await executeQuery(
      `
      SELECT 
        CONCAT(a.assessment_period, ' ', a.year) AS period,
        a.year,
        a.assessment_period,
        u.grade_section_id AS sectionId,
        gs.display_name AS sectionName,
        AVG(a.rit_score) AS averageRITScore,
        COUNT(DISTINCT a.student_id) AS studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      WHERE a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id = ?
        AND a.grade_id IN (${gradePlaceholders})
        AND u.grade_section_id IS NOT NULL
      GROUP BY u.grade_section_id, a.year, a.assessment_period
      ORDER BY a.year ASC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1
          WHEN 'EOY' THEN 2
        END ASC
      `,
      [...subjectParams, user.school_id, ...gradeIds]
    );

    const schoolAverages = sectionRows.map((r) => ({
      period: r.period,
      year: Number(r.year),
      assessmentPeriod: r.assessment_period,
      schoolId: r.sectionId != null ? Number(r.sectionId) : null,
      averageRITScore: r.averageRITScore != null ? Number(r.averageRITScore) : null,
      studentCount: r.studentCount != null ? Number(r.studentCount) : 0,
      sectionName: r.sectionName || (r.sectionId != null ? `Section ${r.sectionId}` : 'Section')
    }));

    // 4) Band distributions per period (for background stacked areas)
    const bandRows = await executeQuery(
      `
      SELECT
        CONCAT(a.assessment_period, ' ', a.year) AS period,
        a.year,
        a.assessment_period,
        SUM(CASE WHEN a.rit_score BETWEEN 100 AND 150 THEN 1 ELSE 0 END) AS red,
        SUM(CASE WHEN a.rit_score BETWEEN 151 AND 200 THEN 1 ELSE 0 END) AS orange,
        SUM(CASE WHEN a.rit_score BETWEEN 201 AND 250 THEN 1 ELSE 0 END) AS yellow,
        SUM(CASE WHEN a.rit_score BETWEEN 251 AND 300 THEN 1 ELSE 0 END) AS green,
        SUM(CASE WHEN a.rit_score >= 301 THEN 1 ELSE 0 END) AS blue,
        COUNT(*) AS total
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id = ?
        AND a.grade_id IN (${gradePlaceholders})
      GROUP BY a.year, a.assessment_period
      ORDER BY a.year ASC,
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1
          WHEN 'EOY' THEN 2
        END ASC
      `,
      [...subjectParams, user.school_id, ...gradeIds]
    );

    const periodDistributions = bandRows.map((r) => {
      const total = r.total || 1;
      return {
        period: r.period,
        year: Number(r.year),
        assessmentPeriod: r.assessment_period,
        distributions: {
          red: Number(((r.red || 0) / total) * 100),
          orange: Number(((r.orange || 0) / total) * 100),
          yellow: Number(((r.yellow || 0) / total) * 100),
          green: Number(((r.green || 0) / total) * 100),
          blue: Number(((r.blue || 0) / total) * 100),
        },
      };
    });

    // For teacher context we don't need student-level series or band distributions yet
    const growthPayload = {
      subjectName,
      schoolName: null,
      gradeName: null,
      studentScores: [],
      classAverages: [],
      schoolAverages,
      districtAverages,
      periodDistributions
    };

    return res.json(growthPayload);
  } catch (error) {
    console.error('Error in getTeacherGrowthData:', error);
    return res.status(500).json({ error: 'Failed to fetch growth data' });
  }
};

// Get teacher reports by grade (or all assigned grades when gradeId omitted)
export const getTeacherReportsByGrade = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId, period, year, sectionId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ assessments: [] });
    }

    const gradePlaceholders = gradeIds.map(() => '?').join(',');
    let query = `
      SELECT 
        a.id,
        u.id as student_id,
        u.first_name,
        u.last_name,
        u.username,
        sub.id as subject_id,
        sub.name as subject_name,
        g.id as grade_id,
        g.display_name as grade_name,
        u.grade_section_id as grade_section_id,
        gs.display_name as grade_section_name,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.assessment_period,
        a.year,
        a.date_taken,
        a.assessment_mode,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high
      FROM users u
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      WHERE u.school_id = ? 
        AND a.grade_id IN (${gradePlaceholders}) 
        AND u.role = 'student' 
        AND a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
    `;

    const params = [user.school_id, ...gradeIds];

    if (subjectId) {
      query += ' AND sub.id = ?';
      params.push(subjectId);
    }

    if (period) {
      query += ' AND a.assessment_period = ?';
      params.push(period);
    }

    if (year) {
      query += ' AND a.year = ?';
      params.push(year);
    }

    if (sectionId) {
      query += ' AND u.grade_section_id = ?';
      params.push(sectionId);
    }

    query += ' ORDER BY a.date_taken DESC, u.last_name, u.first_name';

    let assessments;
    try {
      assessments = await executeQuery(query, params);
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      const legacyQuery = query.replace(`AND (a.purpose IS NULL OR a.purpose = 'EXAM')`, '');
      assessments = await executeQuery(legacyQuery, params);
    }

    res.json({
      assessments: assessments.map(a => ({
        id: a.id,
        student: {
          id: a.student_id,
          firstName: a.first_name,
          lastName: a.last_name,
          username: a.username
        },
        subject: {
          id: a.subject_id,
          name: a.subject_name
        },
        grade: {
          id: a.grade_id,
          name: a.grade_name
        },
        gradeSection: {
          id: a.grade_section_id,
          name: a.grade_section_name
        },
        ritScore: a.rit_score,
        correctAnswers: a.correct_answers,
        totalQuestions: a.total_questions,
        assessmentPeriod: a.assessment_period,
        year: a.year,
        dateTaken: a.date_taken,
        assessmentMode: a.assessment_mode,
        estimatedLexile: a.estimated_lexile != null ? Number(a.estimated_lexile) : null,
        estimatedLexileLow: a.estimated_lexile_low != null ? Number(a.estimated_lexile_low) : null,
        estimatedLexileHigh: a.estimated_lexile_high != null ? Number(a.estimated_lexile_high) : null
      }))
    });

  } catch (error) {
    console.error('Error fetching teacher reports:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher reports',
      code: 'FETCH_TEACHER_REPORTS_ERROR'
    });
  }
};

// Get teacher student comparisons
export const getTeacherStudentComparisons = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId, sectionId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Get teacher's assigned grades
    let gradeIds;
    if (gradeId) {
      // Verify teacher has access to this grade
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );

      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({
        comparisons: []
      });
    }

    let query = `
      SELECT 
        u.id as student_id,
        u.first_name,
        u.last_name,
        u.username,
        g.id as grade_id,
        g.display_name as grade_name,
        sub.id as subject_id,
        sub.name as subject_name,
        AVG(a.rit_score) as average_rit,
        COUNT(a.id) as assessment_count,
        MAX(a.rit_score) as max_rit,
        MIN(a.rit_score) as min_rit
      FROM users u
      JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE u.school_id = ? 
        AND a.grade_id IN (${gradeIds.map(() => '?').join(',')}) 
        AND u.role = 'student'
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
    `;

    const params = [user.school_id, ...gradeIds];

    if (subjectId) {
      query += ' AND sub.id = ?';
      params.push(subjectId);
    }

    if (sectionId) {
      query += ' AND u.grade_section_id = ?';
      params.push(sectionId);
    }

    query += `
      GROUP BY u.id, u.first_name, u.last_name, u.username, g.id, g.display_name, sub.id, sub.name
      ORDER BY g.grade_level, g.display_name, average_rit DESC
    `;

    const comparisons = await executeQuery(query, params);

    res.json({
      comparisons: comparisons.map(c => ({
        student: {
          id: c.student_id,
          firstName: c.first_name,
          lastName: c.last_name,
          username: c.username
        },
        grade: {
          id: c.grade_id,
          name: c.grade_name
        },
        subject: {
          id: c.subject_id,
          name: c.subject_name
        },
        averageRit: parseFloat(c.average_rit) || 0,
        assessmentCount: c.assessment_count,
        maxRit: c.max_rit,
        minRit: c.min_rit
      }))
    });

  } catch (error) {
    console.error('Error fetching student comparisons:', error);
    res.status(500).json({
      error: 'Failed to fetch student comparisons',
      code: 'FETCH_STUDENT_COMPARISONS_ERROR'
    });
  }
};

// Get students for a specific grade or all assigned grades (when gradeId omitted)
export const getTeacherStudentsByGrade = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, sectionId, subjectId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({
          error: 'Access denied to this grade',
          code: 'GRADE_ACCESS_DENIED'
        });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ students: [] });
    }

    const placeholders = gradeIds.map(() => '?').join(',');
    let studentQuery = `
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        g.id as grade_id,
        g.display_name as grade_name,
        u.grade_section_id,
        gs.display_name as grade_section_name,
        COUNT(DISTINCT a.id) as assessment_count,
        AVG(a.rit_score) as average_rit_score,
        MAX(a.rit_score) as max_rit_score,
        MIN(a.rit_score) as min_rit_score
      FROM users u
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL AND (a.purpose IS NULL OR a.purpose = 'EXAM')
      JOIN grades g ON u.grade_id = g.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      WHERE u.school_id = ? AND u.grade_id IN (${placeholders}) AND u.role = 'student'
    `;
    const studentParams = [user.school_id, ...gradeIds];
    if (subjectId) {
      studentQuery += ' AND a.subject_id = ?';
      studentParams.push(subjectId);
    }
    if (sectionId) {
      studentQuery += ' AND u.grade_section_id = ?';
      studentParams.push(sectionId);
    }
    studentQuery += `
      GROUP BY u.id, u.first_name, u.last_name, u.username, g.id, g.display_name, u.grade_section_id, gs.display_name
      ORDER BY g.grade_level, g.display_name, u.last_name, u.first_name
    `;
    let students;
    try {
      students = await executeQuery(studentQuery, studentParams);
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
        throw err;
      }
      const legacyStudentQuery = studentQuery.replace(
        `LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL AND (a.purpose IS NULL OR a.purpose = 'EXAM')`,
        `LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL`
      );
      students = await executeQuery(legacyStudentQuery, studentParams);
    }

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        username: s.username,
        grade: {
          id: s.grade_id,
          name: s.grade_name
        },
        gradeSectionId: s.grade_section_id || null,
        gradeSectionName: s.grade_section_name || null,
        assessmentCount: s.assessment_count || 0,
        averageRitScore: s.average_rit_score ? parseFloat(s.average_rit_score) : null,
        maxRitScore: s.max_rit_score ? parseFloat(s.max_rit_score) : null,
        minRitScore: s.min_rit_score ? parseFloat(s.min_rit_score) : null
      }))
    });

  } catch (error) {
    console.error('Error fetching students by grade:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_STUDENTS_ERROR'
    });
  }
};

// Helper: RIT score (100-350) to band label
function ritToBand(rit) {
  if (rit == null || Number.isNaN(rit)) return null;
  const s = Math.round(Number(rit));
  if (s <= 150) return 'Beginning';
  if (s <= 200) return 'Developing';
  if (s <= 250) return 'Approaching';
  if (s <= 300) return 'Proficient';
  return 'Advanced';
}

// Get upcoming assignments for teacher's grades (active, published, end_date in the future only)
export const getTeacherUpcomingAssignments = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'GRADE_ACCESS_DENIED' });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ assignments: [] });
    }

    const placeholders = gradeIds.map(() => '?').join(',');
    const today = new Date().toISOString().slice(0, 10);
    const assignments = await executeQuery(
      `SELECT a.id, a.name, a.description, a.subject_id, a.grade_id, a.time_limit_minutes,
              a.start_date, a.end_date, a.assignment_mode,
              s.name as subject_name, g.display_name as grade_name
       FROM assignments a
       JOIN subjects s ON a.subject_id = s.id
       JOIN grades g ON a.grade_id = g.id
       WHERE a.grade_id IN (${placeholders}) AND a.is_active = 1 AND a.is_published = 1
         AND a.end_date IS NOT NULL AND a.end_date >= ?
       ORDER BY a.end_date ASC, a.start_date ASC
       LIMIT 15`,
      [...gradeIds, today]
    );

    res.json({
      assignments: assignments.map(a => ({
        id: a.id,
        name: a.name,
        description: a.description || null,
        subjectId: a.subject_id,
        subjectName: a.subject_name,
        gradeId: a.grade_id,
        gradeName: a.grade_name,
        timeLimitMinutes: a.time_limit_minutes,
        startDate: a.start_date,
        endDate: a.end_date,
        assignmentMode: a.assignment_mode
      }))
    });
  } catch (error) {
    console.error('Error fetching teacher upcoming assignments:', error);
    res.status(500).json({
      error: 'Failed to fetch upcoming assignments',
      code: 'FETCH_UPCOMING_ASSIGNMENTS_ERROR'
    });
  }
};

// Get band distribution by section for teacher's grade(s)
export const getTeacherBandDistributionBySection = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'GRADE_ACCESS_DENIED' });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (gradeIds.length === 0) {
      return res.json({ distribution: [] });
    }

    const placeholders = gradeIds.map(() => '?').join(',');
    let query = `SELECT u.id, u.grade_section_id, gs.display_name as section_name,
                        AVG(a.rit_score) as avg_rit
                 FROM users u
                 LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
                 LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL AND (a.purpose IS NULL OR a.purpose = 'EXAM')
                 WHERE u.school_id = ? AND u.grade_id IN (${placeholders}) AND u.role = 'student'`;
    const params = [user.school_id, ...gradeIds];
    if (subjectId) {
      query += ' AND a.subject_id = ?';
      params.push(subjectId);
    }
    query += ' GROUP BY u.id, u.grade_section_id, gs.display_name';
    const students = await executeQuery(query, params);

    const sectionBands = {};
    for (const row of students) {
      const sectionKey = row.grade_section_id != null ? String(row.grade_section_id) : '_none_';
      const sectionName = row.section_name || 'No section';
      if (!sectionBands[sectionKey]) {
        sectionBands[sectionKey] = {
          sectionId: row.grade_section_id || null,
          sectionName,
          Beginning: 0,
          Developing: 0,
          Approaching: 0,
          Proficient: 0,
          Advanced: 0
        };
      }
      const band = ritToBand(row.avg_rit);
      if (band && sectionBands[sectionKey][band] !== undefined) {
        sectionBands[sectionKey][band]++;
      }
    }

    const distribution = Object.values(sectionBands).sort((a, b) =>
      (a.sectionName || '').localeCompare(b.sectionName || ''));
    res.json({ distribution });
  } catch (error) {
    console.error('Error fetching band distribution by section:', error);
    res.status(500).json({
      error: 'Failed to fetch band distribution',
      code: 'FETCH_BAND_DISTRIBUTION_ERROR'
    });
  }
};

// Competency heatmap — % Proficient by section (teacher's grades)
export const getTeacherCompetencyHeatmap = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { gradeId, subjectId, sectionId } = req.query;

    if (user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    // Determine which grades the teacher can see
    let gradeIds;
    if (gradeId) {
      const gradeAccess = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
        [teacherId, gradeId]
      );
      if (gradeAccess.length === 0) {
        return res.status(403).json({ error: 'Access denied to this grade', code: 'GRADE_ACCESS_DENIED' });
      }
      gradeIds = [gradeId];
    } else {
      const gradeAssignments = await executeQuery(
        'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );
      gradeIds = gradeAssignments.map(ga => ga.grade_id);
    }

    if (!gradeIds.length) {
      return res.json({ rows: [] });
    }

    const gradePlaceholders = gradeIds.map(() => '?').join(',');
    let query = `
      SELECT 
        u.grade_section_id,
        gs.display_name as grade_section_name,
        c.id as competency_id,
        c.name as competency_name,
        COUNT(*) as total_scores,
        SUM(CASE WHEN scs.final_score >= 70 THEN 1 ELSE 0 END) as proficient_count
      FROM student_competency_scores scs
      JOIN users u ON scs.student_id = u.id
      JOIN competencies c ON scs.competency_id = c.id
      JOIN grades g ON u.grade_id = g.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      WHERE u.school_id = ? 
        AND u.role = 'student'
        AND u.grade_id IN (${gradePlaceholders})
    `;
    const params = [user.school_id, ...gradeIds];

    if (subjectId) {
      query += ' AND scs.subject_id = ?';
      params.push(subjectId);
    }
    if (sectionId) {
      query += ' AND u.grade_section_id = ?';
      params.push(sectionId);
    }

    query += `
      GROUP BY u.grade_section_id, gs.display_name, c.id, c.name
      ORDER BY gs.display_name, c.name
    `;

    const rows = await executeQuery(query, params);

    const formatted = rows.map(r => ({
      sectionId: r.grade_section_id,
      sectionName: r.grade_section_name || 'No section',
      competencyId: r.competency_id,
      competencyName: r.competency_name,
      proficientPct:
        r.total_scores > 0
          ? Math.round((Number(r.proficient_count || 0) / Number(r.total_scores)) * 100)
          : 0
    }));

    res.json({ rows: formatted });
  } catch (error) {
    console.error('Error fetching teacher competency heatmap:', error);
    res.status(500).json({
      error: 'Failed to fetch competency heatmap',
      code: 'FETCH_COMPETENCY_HEATMAP_ERROR'
    });
  }
};

// Get detailed assessment report for a student
export const getTeacherDetailedAssessmentReport = async (req, res) => {
  try {
    const user = req.user;
    const teacherId = user.id;
    const { assessmentId, studentId } = req.params;

    if (user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Verify teacher has access to this student's grade
    const studentInfo = await executeQuery(`
      SELECT u.grade_id, u.school_id
      FROM users u
      WHERE u.id = ? AND u.role = 'student'
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const studentGradeId = studentInfo[0].grade_id;
    const studentSchoolId = studentInfo[0].school_id;

    // Verify teacher has access to this grade and school
    const gradeAccess = await executeQuery(
      'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ? AND grade_id = ?',
      [teacherId, studentGradeId]
    );

    if (gradeAccess.length === 0 || user.school_id !== studentSchoolId) {
      return res.status(403).json({
        error: 'Access denied to this student',
        code: 'ACCESS_DENIED'
      });
    }

    // Get assessment details
    const assessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.grade_id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        a.assessment_mode,
        s.name as subject_name,
        u.first_name,
        u.last_name,
        u.username
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      WHERE a.id = ? 
        AND a.student_id = ? 
        AND a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
    `, [assessmentId, studentId]);

    if (assessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessmentData = assessment[0];

    // Get detailed responses with all metadata
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.options,
        ar.selected_option_index,
        q.correct_option_index,
        q.question_type,
        q.question_metadata,
        ar.ai_grading_result,
        q.id as question_id,
        q.dok_level,
        q.lexile,
        q.standard,
        q.expected_time_sec,
        c.name as competency_name,
        c.code as competency_code,
        c.id as competency_id
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      LEFT JOIN (
        SELECT qc.question_id, qc.competency_id
        FROM questions_competencies qc
        INNER JOIN (SELECT question_id, MIN(id) as min_id FROM questions_competencies GROUP BY question_id) first 
        ON qc.question_id = first.question_id AND qc.id = first.min_id
      ) qc ON qc.question_id = q.id
      LEFT JOIN competencies c ON c.id = COALESCE(q.primary_competency_id, qc.competency_id)
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Calculate time per question (average if duration available)
    const totalDurationSeconds = assessmentData.duration_minutes ? assessmentData.duration_minutes * 60 : null;
    const avgTimePerQuestion = totalDurationSeconds && responses.length > 0 
      ? Math.round(totalDurationSeconds / responses.length) 
      : null;

    // Group by DOK level
    const dokDistribution = responses.reduce((acc, r) => {
      const dok = r.dok_level || 0;
      if (!acc[dok]) {
        acc[dok] = { total: 0, correct: 0, questions: [] };
      }
      acc[dok].total++;
      if (r.is_correct) acc[dok].correct++;
      acc[dok].questions.push({
        questionOrder: r.question_order,
        difficulty: r.question_difficulty,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Lexile ranges (for English subjects)
    const lexileDistribution = responses.reduce((acc, r) => {
      if (!r.lexile) return acc;
      let range = 'Not Set';
      const lex = Number(r.lexile);
      if (lex >= 0 && lex <= 200) range = '0-200';
      else if (lex <= 400) range = '201-400';
      else if (lex <= 600) range = '401-600';
      else if (lex <= 800) range = '601-800';
      else if (lex <= 1000) range = '801-1000';
      else if (lex <= 1200) range = '1001-1200';
      else if (lex <= 1400) range = '1201-1400';
      else if (lex <= 1600) range = '1401-1600';
      else if (lex <= 1800) range = '1601-1800';
      else if (lex <= 2000) range = '1801-2000';

      if (!acc[range]) {
        acc[range] = { total: 0, correct: 0, questions: [] };
      }
      acc[range].total++;
      if (r.is_correct) acc[range].correct++;
      acc[range].questions.push({
        questionOrder: r.question_order,
        lexile: lex,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Growth Metric ranges
    const growthMetricDistribution = responses.reduce((acc, r) => {
      const diff = r.question_difficulty || 0;
      let range = 'Not Set';
      if (diff >= 100 && diff <= 150) range = '100-150';
      else if (diff <= 200) range = '151-200';
      else if (diff <= 250) range = '201-250';
      else if (diff <= 300) range = '251-300';
      else if (diff <= 350) range = '301-350';

      if (!acc[range]) {
        acc[range] = { total: 0, correct: 0, questions: [] };
      }
      acc[range].total++;
      if (r.is_correct) acc[range].correct++;
      acc[range].questions.push({
        questionOrder: r.question_order,
        difficulty: diff,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Group by Competency
    const competencyDistribution = responses.reduce((acc, r) => {
      const compId = r.competency_id;
      const compName = r.competency_name || 'No Competency';
      const compCode = r.competency_code || '';
      const key = compId ? `${compId}` : 'none';

      if (!acc[key]) {
        acc[key] = {
          competencyId: compId,
          competencyName: compName,
          competencyCode: compCode,
          total: 0,
          correct: 0,
          questions: []
        };
      }
      acc[key].total++;
      if (r.is_correct) acc[key].correct++;
      acc[key].questions.push({
        questionOrder: r.question_order,
        difficulty: r.question_difficulty,
        isCorrect: r.is_correct
      });
      return acc;
    }, {});

    // Format responses with time estimates
    const formattedResponses = responses.map((r, index) => {
      const expectedTime = r.expected_time_sec || 30;
      const estimatedTime = avgTimePerQuestion || expectedTime;
      
      // Parse options JSON string if it exists
      let options = [];
      if (r.options) {
        try {
          options = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
        } catch (e) {
          console.error('Error parsing options:', e);
          options = [];
        }
      }
      
      return {
        questionOrder: r.question_order,
        questionId: r.question_id,
        questionText: r.question_text,
        questionType: r.question_type,
        options: options,
        isCorrect: r.is_correct,
        difficulty: r.question_difficulty,
        dokLevel: r.dok_level,
        lexile: r.lexile,
        competency: {
          id: r.competency_id,
          name: r.competency_name,
          code: r.competency_code
        },
        expectedTimeSeconds: expectedTime,
        estimatedTimeSeconds: estimatedTime,
        selectedAnswer: r.selected_option_index,
        correctAnswer: r.correct_option_index
      };
    });

    res.json({
      assessment: {
        id: assessmentData.id,
        student: {
          id: assessmentData.student_id,
          firstName: assessmentData.first_name,
          lastName: assessmentData.last_name,
          username: assessmentData.username
        },
        subject: {
          id: assessmentData.subject_id,
          name: assessmentData.subject_name
        },
        gradeId: assessmentData.grade_id,
        assessmentPeriod: assessmentData.assessment_period,
        year: assessmentData.year,
        dateTaken: assessmentData.date_taken,
        durationMinutes: assessmentData.duration_minutes,
        totalQuestions: assessmentData.total_questions,
        correctAnswers: assessmentData.correct_answers,
        growthMetricScore: assessmentData.rit_score,
        lexile: assessmentData.estimated_lexile,
        lexileLow: assessmentData.estimated_lexile_low,
        lexileHigh: assessmentData.estimated_lexile_high,
        assessmentMode: assessmentData.assessment_mode
      },
      responses: formattedResponses,
      distributions: {
        dok: Object.entries(dokDistribution).map(([level, data]) => ({
          level: parseInt(level) || 0,
          label: level === '0' ? 'Not Set' : `DOK ${level}`,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        lexile: Object.entries(lexileDistribution).map(([range, data]) => ({
          range,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        growthMetric: Object.entries(growthMetricDistribution).map(([range, data]) => ({
          range,
          total: data.total,
          correct: data.correct,
          accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
        })),
        competency: await (async () => {
          const list = Object.values(competencyDistribution).map((data) => ({
            competencyId: data.competencyId,
            competencyName: data.competencyName,
            competencyCode: data.competencyCode,
            total: data.total,
            correct: data.correct,
            accuracy: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0
          }));
          if (list.length === 0) return list;
          let stored = [];
          try {
            stored = await executeQuery(
              'SELECT competency_id as competencyId, interpretation FROM competency_interpretations WHERE assessment_id = ?',
              [assessmentId]
            );
          } catch (e) {
            // Table might not exist
          }
          const byComp = {};
          for (const row of stored) byComp[row.competencyId] = row.interpretation;
          return list.map((item) => ({
            ...item,
            interpretation: (byComp[item.competencyId] || '').trim() || null
          }));
        })()
      },
      timing: {
        totalDurationMinutes: assessmentData.duration_minutes,
        totalDurationSeconds: totalDurationSeconds,
        averageTimePerQuestion: avgTimePerQuestion,
        totalQuestions: responses.length
      }
    });

  } catch (error) {
    console.error('Error fetching detailed assessment report:', error);
    res.status(500).json({
      error: 'Failed to fetch detailed assessment report',
      code: 'FETCH_DETAILED_REPORT_ERROR'
    });
  }
};

// Teacher Assignment Wrappers

// Create assignment (forced to Practice, assigned to current teacher)
export const createTeacherAssignment = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied' });
    }

    req.body = req.body || {};
    req.body.general = req.body.general || {};
    
    // Force purpose to PRACTICE for teacher-created assignments
    req.body.general.purpose = 'PRACTICE';
    
    // Auto-assign to teacher's school
    req.body.assign = req.body.assign || {};
    if (user.school_id) {
      req.body.assign.selectedSchools = [user.school_id];
    }

    // Enforce teacher's grade/subject scope (prevents creating outside assigned grades)
    const allowedGradeRows = await executeQuery(
      'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
      [user.id]
    );
    const allowedGradeIds = allowedGradeRows.map(r => Number(r.grade_id)).filter(Boolean);

    const generalGradeId = req.body.general.gradeId != null ? Number(req.body.general.gradeId) : null;
    const generalSubjectId = req.body.general.subjectId != null ? Number(req.body.general.subjectId) : null;

    if (generalSubjectId == null || Number.isNaN(generalSubjectId)) {
      return res.status(400).json({ error: 'Subject is required' });
    }

    if (!user.school_id || !allowedGradeIds.length || generalGradeId == null || !allowedGradeIds.includes(generalGradeId)) {
      return res.status(403).json({ error: 'Access denied: grade scope' });
    }

    // Subject must be configured for the chosen grade OR have questions in question bank for the same subject+grade.
    const subjectAllowedByConfig = await executeQuery(
      'SELECT 1 FROM assessment_configurations WHERE subject_id = ? AND grade_id = ? LIMIT 1',
      [generalSubjectId, generalGradeId]
    );
    if (subjectAllowedByConfig.length === 0) {
      const subjectAllowedByQuestions = await executeQuery(
        'SELECT 1 FROM questions WHERE subject_id = ? AND grade_id = ? LIMIT 1',
        [generalSubjectId, generalGradeId]
      );
      if (subjectAllowedByQuestions.length === 0) {
        return res.status(403).json({ error: 'Access denied: subject scope' });
      }
    }

    // Filter grade selection to teacher-allowed grades (or default to general grade).
    const selectedGrades = Array.isArray(req.body.assign.selectedGrades)
      ? req.body.assign.selectedGrades
          .map(id => Number(id))
          .filter(id => allowedGradeIds.includes(id))
      : [];
    req.body.assign.selectedGrades = selectedGrades.length > 0 ? selectedGrades : [generalGradeId];

    // Filter explicit student selection to teacher's school + allowed grades.
    if (Array.isArray(req.body.assign.selectedStudents) && req.body.assign.selectedStudents.length > 0) {
      const selectedStudentIds = req.body.assign.selectedStudents
        .map(id => Number(id))
        .filter(id => Boolean(id));

      if (selectedStudentIds.length === 0) {
        return res.status(400).json({ error: 'Invalid selectedStudents payload' });
      }

      const placeholders = selectedStudentIds.map(() => '?').join(',');
      const gradePlaceholders = allowedGradeIds.map(() => '?').join(',');
      const validStudents = await executeQuery(
        `
          SELECT id
          FROM users
          WHERE id IN (${placeholders})
            AND role = 'student'
            AND school_id = ?
            AND grade_id IN (${gradePlaceholders})
        `,
        [...selectedStudentIds, user.school_id, ...allowedGradeIds]
      );

      const validStudentIds = validStudents.map(r => Number(r.id));
      if (validStudentIds.length === 0) {
        return res.status(403).json({ error: 'Access denied: student scope' });
      }

      req.body.assign.selectedStudents = validStudentIds;
    }
    
    // Call the original createAssignment logic
    return createAssignment(req, res);
  } catch (error) {
    console.error('Error creating teacher assignment:', error);
    res.status(500).json({ error: 'Failed to create assignment' });
  }
};

// Get all assignments created by the teacher
export const getTeacherAssignments = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const assignments = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        a.grade_id as gradeId,
        a.time_limit_minutes as timeLimitMinutes,
        a.total_questions as totalQuestions,
        a.is_active as isActive,
        a.is_published as isPublished,
        a.question_sequence as questionSequence,
        a.option_sequence as optionSequence,
        a.difficulty_level as difficultyLevel,
        a.assignment_mode as mode,
        a.created_at as createdAt,
        a.updated_at as updatedAt,
        a.computed_duration_sec as computedDurationSec,
        a.target_duration_sec as targetDurationSec,
        a.buffer_percent as bufferPercent,
        a.purpose,
        s.name as subjectName,
        g.display_name as gradeName
      FROM assignments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      WHERE a.created_by = ?
      ORDER BY a.created_at DESC
    `, [user.id]);

    res.json(assignments);
  } catch (error) {
    console.error('Error fetching teacher assignments:', error);
    res.status(500).json({ error: 'Failed to fetch assignments' });
  }
};

// Get specific assignment details (ensures teacher owns it)
export const getTeacherAssignmentById = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') return res.status(403).json({ error: 'Access denied' });

    const { id } = req.params;
    const assignmentCheck = await executeQuery('SELECT created_by FROM assignments WHERE id = ?', [id]);
    
    if (assignmentCheck.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    if (assignmentCheck[0].created_by !== user.id) {
      return res.status(403).json({ error: 'Access denied: You can only view assignments you created.' });
    }

    return getAssignmentById(req, res);
  } catch (error) {
    console.error('Error fetching teacher assignment by id:', error);
    res.status(500).json({ error: 'Failed to fetch assignment' });
  }
};

// Update assignment (ensures teacher owns it)
export const updateTeacherAssignment = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') return res.status(403).json({ error: 'Access denied' });

    const { id } = req.params;
    const assignmentCheck = await executeQuery('SELECT created_by FROM assignments WHERE id = ?', [id]);
    
    if (assignmentCheck.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    if (assignmentCheck[0].created_by !== user.id) {
      return res.status(403).json({ error: 'Access denied: You can only edit assignments you created.' });
    }

    req.body = req.body || {};
    req.body.general = req.body.general || {};
    // Ensure purpose stays PRACTICE
    req.body.general.purpose = 'PRACTICE';
    
    // Auto-assign to teacher's school
    req.body.assign = req.body.assign || {};
    if (user.school_id) {
      req.body.assign.selectedSchools = [user.school_id];
    }

    // Enforce teacher's grade/subject scope
    const allowedGradeRows = await executeQuery(
      'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
      [user.id]
    );
    const allowedGradeIds = allowedGradeRows.map(r => Number(r.grade_id)).filter(Boolean);

    const generalGradeId = req.body.general.gradeId != null ? Number(req.body.general.gradeId) : null;
    const generalSubjectId = req.body.general.subjectId != null ? Number(req.body.general.subjectId) : null;

    if (generalSubjectId == null || Number.isNaN(generalSubjectId)) {
      return res.status(400).json({ error: 'Subject is required' });
    }

    if (!user.school_id || !allowedGradeIds.length || generalGradeId == null || !allowedGradeIds.includes(generalGradeId)) {
      return res.status(403).json({ error: 'Access denied: grade scope' });
    }

    const subjectAllowedByConfig = await executeQuery(
      'SELECT 1 FROM assessment_configurations WHERE subject_id = ? AND grade_id = ? LIMIT 1',
      [generalSubjectId, generalGradeId]
    );
    if (subjectAllowedByConfig.length === 0) {
      const subjectAllowedByQuestions = await executeQuery(
        'SELECT 1 FROM questions WHERE subject_id = ? AND grade_id = ? LIMIT 1',
        [generalSubjectId, generalGradeId]
      );
      if (subjectAllowedByQuestions.length === 0) {
        return res.status(403).json({ error: 'Access denied: subject scope' });
      }
    }

    const selectedGrades = Array.isArray(req.body.assign.selectedGrades)
      ? req.body.assign.selectedGrades
          .map(id => Number(id))
          .filter(id => allowedGradeIds.includes(id))
      : [];
    req.body.assign.selectedGrades = selectedGrades.length > 0 ? selectedGrades : [generalGradeId];

    if (Array.isArray(req.body.assign.selectedStudents) && req.body.assign.selectedStudents.length > 0) {
      const selectedStudentIds = req.body.assign.selectedStudents
        .map(id => Number(id))
        .filter(id => Boolean(id));

      if (selectedStudentIds.length === 0) {
        return res.status(400).json({ error: 'Invalid selectedStudents payload' });
      }

      const placeholders = selectedStudentIds.map(() => '?').join(',');
      const gradePlaceholders = allowedGradeIds.map(() => '?').join(',');
      const validStudents = await executeQuery(
        `
        SELECT id
        FROM users
        WHERE id IN (${placeholders})
          AND role = 'student'
          AND school_id = ?
          AND grade_id IN (${gradePlaceholders})
        `,
        [...selectedStudentIds, user.school_id, ...allowedGradeIds]
      );

      const validStudentIds = validStudents.map(r => Number(r.id));
      if (validStudentIds.length === 0) {
        return res.status(403).json({ error: 'Access denied: student scope' });
      }

      req.body.assign.selectedStudents = validStudentIds;
    }

    return updateAssignment(req, res);
  } catch (error) {
    console.error('Error updating teacher assignment:', error);
    res.status(500).json({ error: 'Failed to update assignment' });
  }
};

// Delete assignment (ensures teacher owns it)
export const deleteTeacherAssignment = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') return res.status(403).json({ error: 'Access denied' });

    const { id } = req.params;
    const assignmentCheck = await executeQuery('SELECT created_by FROM assignments WHERE id = ?', [id]);
    
    if (assignmentCheck.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    if (assignmentCheck[0].created_by !== user.id) {
      return res.status(403).json({ error: 'Access denied: You can only delete assignments you created.' });
    }

    return deleteAssignment(req, res);
  } catch (error) {
    console.error('Error deleting teacher assignment:', error);
    res.status(500).json({ error: 'Failed to delete assignment' });
  }
};

// Get Questions by subject for teacher
export const getTeacherQuestions = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'teacher') return res.status(403).json({ error: 'Access denied' });
    
    const teacherId = user.id;
    const subjectId = req.params.subjectId;

    // Only support grade-scoped question loading for teacher-safety.
    const gradeId =
      req.query.gradeId && req.query.gradeId !== 'null' ? parseInt(req.query.gradeId, 10) : null;

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const emptyResponse = () => ({
      questions: [],
      pagination: {
        currentPage: page,
        totalPages: 0,
        totalQuestions: 0,
        questionsPerPage: limit,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });

    const gradeRows = await executeQuery(
      'SELECT grade_id FROM teacher_grade_assignments WHERE teacher_id = ?',
      [teacherId]
    );
    const allowedGradeIds = gradeRows.map(r => Number(r.grade_id)).filter(Boolean);

    if (!allowedGradeIds.length || gradeId == null) {
      return res.json(emptyResponse());
    }

    if (!allowedGradeIds.includes(gradeId)) {
      return res.json(emptyResponse());
    }

    // Prefer configured subject-grade mapping, but allow existing question bank as fallback.
    const subjectAllowedByConfig = await executeQuery(
      `SELECT 1
       FROM assessment_configurations
       WHERE subject_id = ?
         AND grade_id = ?
       LIMIT 1`,
      [subjectId, gradeId]
    );

    if (subjectAllowedByConfig.length === 0) {
      const subjectAllowedByQuestions = await executeQuery(
        `SELECT 1
         FROM questions
         WHERE subject_id = ?
           AND grade_id = ?
         LIMIT 1`,
        [subjectId, gradeId]
      );

      if (subjectAllowedByQuestions.length === 0) {
        return res.json(emptyResponse());
      }
    }

    // Uses the same logic as the admin questions endpoint (but now scoped by grade + subject).
    return getQuestionsBySubject(req, res);
  } catch (error) {
    console.error('Error fetching questions for teacher:', error);
    res.status(500).json({ error: 'Failed to fetch questions' });
  }
};

// Teacher: parse uploaded offline paper PDF (first version: extract identity + questions list)
export const parseTeacherOfflineAssessmentPdf = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'PDF file is required', code: 'OFFLINE_PDF_REQUIRED' });
    }

    if (!req.file.path) {
      return res.status(400).json({ error: 'Uploaded file path missing', code: 'OFFLINE_PDF_NO_PATH' });
    }

    const fileBuffer = await fs.promises.readFile(req.file.path);
    const pdfParser = new PDFParse({ data: fileBuffer });
    const parsed = await pdfParser.getText();
    const rawText = parsed?.text || '';

    const tryDecodeQrFromPng = (png, crop) => {
      const w = png.width;
      const h = png.height;
      const x0 = Math.max(0, Math.min(w - 1, crop?.x0 ?? 0));
      const y0 = Math.max(0, Math.min(h - 1, crop?.y0 ?? 0));
      const x1 = Math.max(0, Math.min(w, crop?.x1 ?? w));
      const y1 = Math.max(0, Math.min(h, crop?.y1 ?? h));
      const cw = Math.max(1, x1 - x0);
      const ch = Math.max(1, y1 - y0);

      const cropped = new Uint8ClampedArray(cw * ch * 4);
      for (let yy = 0; yy < ch; yy++) {
        const srcStart = ((y0 + yy) * w + x0) * 4;
        const srcEnd = srcStart + cw * 4;
        const dstStart = yy * cw * 4;
        cropped.set(png.data.subarray(srcStart, srcEnd), dstStart);
      }

      const tryDecode = (imgData, ww, hh) => {
        const qr = jsQR(imgData, ww, hh);
        if (!qr?.data) return null;
        try {
          const raw = String(qr.data || '').trim();
          // QR payload is produced as JSON.stringify({ ... }).
          // On scanned PDFs jsQR may return extra chars around the JSON -> extract the {...} portion.
          const attemptParse = (s) => {
            try {
              return JSON.parse(s);
            } catch {
              return null;
            }
          };

          const direct = attemptParse(raw);
          if (direct) return { payload: direct, location: qr.location };

          const start = raw.indexOf('{');
          const end = raw.lastIndexOf('}');
          if (start >= 0 && end > start) {
            const maybeJson = raw.slice(start, end + 1);
            const extracted = attemptParse(maybeJson);
            if (extracted) return { payload: extracted, location: qr.location };
          }

          return null;
        } catch {
          return null;
        }
      };

      // Try original polarity first.
      const tryVariants = [];

      const inverted = new Uint8ClampedArray(cropped.length);
      for (let i = 0; i < cropped.length; i += 4) {
        inverted[i] = 255 - cropped[i];
        inverted[i + 1] = 255 - cropped[i + 1];
        inverted[i + 2] = 255 - cropped[i + 2];
        inverted[i + 3] = cropped[i + 3];
      }

      const rotateCCW = (data, ww, hh) => {
        const newW = hh;
        const newH = ww;
        const out = new Uint8ClampedArray(data.length);
        for (let yy = 0; yy < hh; yy++) {
          for (let xx = 0; xx < ww; xx++) {
            const oldIdx = (yy * ww + xx) * 4;
            const newX = yy;
            const newY = ww - 1 - xx;
            const newIdx = (newY * newW + newX) * 4;
            out[newIdx] = data[oldIdx];
            out[newIdx + 1] = data[oldIdx + 1];
            out[newIdx + 2] = data[oldIdx + 2];
            out[newIdx + 3] = data[oldIdx + 3];
          }
        }
        return { data: out, w: newW, h: newH };
      };

      const rotateCW = (data, ww, hh) => {
        const newW = hh;
        const newH = ww;
        const out = new Uint8ClampedArray(data.length);
        for (let yy = 0; yy < hh; yy++) {
          for (let xx = 0; xx < ww; xx++) {
            const oldIdx = (yy * ww + xx) * 4;
            const newX = hh - 1 - yy;
            const newY = xx;
            const newIdx = (newY * newW + newX) * 4;
            out[newIdx] = data[oldIdx];
            out[newIdx + 1] = data[oldIdx + 1];
            out[newIdx + 2] = data[oldIdx + 2];
            out[newIdx + 3] = data[oldIdx + 3];
          }
        }
        return { data: out, w: newW, h: newH };
      };

      tryVariants.push({ data: cropped, w: cw, h: ch });
      tryVariants.push({ data: inverted, w: cw, h: ch });

      const rotCCW = rotateCCW(cropped, cw, ch);
      const rotCCWInv = rotateCCW(inverted, cw, ch);
      tryVariants.push({ data: rotCCW.data, w: rotCCW.w, h: rotCCW.h });
      tryVariants.push({ data: rotCCWInv.data, w: rotCCWInv.w, h: rotCCWInv.h });

      const rotCW = rotateCW(cropped, cw, ch);
      const rotCWInv = rotateCW(inverted, cw, ch);
      tryVariants.push({ data: rotCW.data, w: rotCW.w, h: rotCW.h });
      tryVariants.push({ data: rotCWInv.data, w: rotCWInv.w, h: rotCWInv.h });

      for (const v of tryVariants) {
        const decoded = tryDecode(v.data, v.w, v.h);
        if (decoded) return decoded;
      }

      return null;
    };

    // Decode attempt QR from page 1 (best effort). This lets us map question ids and correct answers.
    let qrPayload = null;
    let qrAttemptScale = null;
    let qrAttemptLocation = null;
    try {
      const scales = [7, 6, 5, 4, 3, 2];
      for (const scale of scales) {
        if (qrPayload) break;
        const screenshot = await pdfParser.getScreenshot({
          first: 1,
          last: 1,
          scale,
          imageBuffer: true
        });
        const page = screenshot?.pages?.[0];
        const pngBuffer = page?.data ? Buffer.from(page.data) : null;
        if (!pngBuffer) continue;
        const png = PNG.sync.read(pngBuffer);

        // QR is in top-right header: try tight crops first, then wider.
        const crops = [
          { x0: Math.floor(png.width * 0.80), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.30) },
          { x0: Math.floor(png.width * 0.78), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.42) },
          { x0: Math.floor(png.width * 0.70), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.48) },
          { x0: Math.floor(png.width * 0.65), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.58) },
          { x0: Math.floor(png.width * 0.58), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.70) },
          { x0: Math.floor(png.width * 0.45), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.85) },
          null // full page
        ];

        for (const crop of crops) {
          const decoded = tryDecodeQrFromPng(png, crop);
          qrPayload = decoded?.payload || null;
          qrAttemptLocation = decoded?.location || null;
          if (qrPayload?.attemptCode && Array.isArray(qrPayload?.questionIds)) break;
          qrPayload = null;
          qrAttemptLocation = null;
        }
        if (qrPayload?.attemptCode && Array.isArray(qrPayload?.questionIds)) {
          qrAttemptScale = scale;
          break;
        }
      }
    } catch (e) {
      console.warn('QR decode failed:', e);
    }

    const lines = rawText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l.length > 0);

    const findLineAfterPrefix = (prefixRegex) => {
      const match = rawText.match(prefixRegex);
      if (match && match[1]) return String(match[1]).trim();
      return null;
    };

    let studentName =
      findLineAfterPrefix(/Student:\s*(.+)/i) ||
      findLineAfterPrefix(/Student Name:\s*(.+)/i) ||
      null;

    // Used for AI grading (ShortAnswer/Essay/LongAnswer).
    let studentGradeName = null;
    let studentGradeId = null;

    const attemptId =
      findLineAfterPrefix(/Assessment Attempt ID:\s*([A-Za-z0-9_-]+)/i) ||
      findLineAfterPrefix(/Assessment ID:\s*([A-Za-z0-9_-]+)/i) ||
      null;

    // Best-effort: title is usually the first non-empty line that isn't a known label.
    const title = (() => {
      const labelPrefixes = ['Subject:', 'Grade:', 'Time:', 'Student:', 'Assessment Attempt ID:', 'Instructions:', 'Page'];
      const firstMeaningful = lines.find(l => !labelPrefixes.some(p => l.startsWith(p)) && !l.startsWith('OCR_ZONE'));
      return firstMeaningful || (lines[0] || 'Unknown Assessment');
    })();

    // Attempt answer detection (objective only) via pixel sampling on rendered screenshots.
    // We locate "O" markers using PDF text coordinates and then check if the circle is filled.
    let detectedAnswers = [];
    let objectiveDetectionDebug = { roi: null, blob: null };
    try {
      const scale = 3;
      const loadingTask = pdfjs.getDocument({ data: new Uint8Array(fileBuffer) });
      const doc = await loadingTask.promise;

      const maxPages = Math.min(doc.numPages, 8);
      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const page = await doc.getPage(pageNum);
        const viewport = page.getViewport({ scale });
        const textContent = await page.getTextContent({ includeMarkedContent: false, disableNormalization: false });

        // Render screenshot for this page so we can sample pixels.
        const ss = await pdfParser.getScreenshot({ partial: [pageNum], scale, imageBuffer: true });
        const ssPage = ss?.pages?.find(p => p.pageNumber === pageNum);
        if (!ssPage?.data) continue;
        const png = PNG.sync.read(Buffer.from(ssPage.data));

        // Helpers: convert PDF viewport coords to pixel coords.
        const toPx = (x, y) => ({
          x: Math.max(0, Math.min(png.width - 1, Math.round(x))),
          y: Math.max(0, Math.min(png.height - 1, Math.round(y)))
        });

        const getDarkRatio = (cx, cy, r) => {
          const x0 = Math.max(0, cx - r);
          const x1 = Math.min(png.width - 1, cx + r);
          const y0 = Math.max(0, cy - r);
          const y1 = Math.min(png.height - 1, cy + r);
          let total = 0;
          let dark = 0;
          for (let yy = y0; yy <= y1; yy++) {
            for (let xx = x0; xx <= x1; xx++) {
              const dx = xx - cx;
              const dy = yy - cy;
              if (dx * dx + dy * dy > r * r) continue;
              const idx = (yy * png.width + xx) * 4;
              const rC = png.data[idx];
              const gC = png.data[idx + 1];
              const bC = png.data[idx + 2];
              const lum = 0.2126 * rC + 0.7152 * gC + 0.0722 * bC;
              total++;
              if (lum < 145) dark++;
            }
          }
          return total ? dark / total : 0;
        };

        // Precompute positioned text items in viewport coordinates.
        const positioned = [];
        for (const it of textContent.items) {
          if (!('str' in it)) continue;
          const s = String(it.str || '').trim();
          if (!s) continue;
          const tm = it.transform;
          if (!tm || tm.length < 6) continue;
          const [vx, vy] = viewport.convertToViewportPoint(tm[4], tm[5]);
          positioned.push({
            str: s,
            x: vx,
            y: vy
          });
        }

        // Walk positioned items and find question blocks and option bubbles.
        let currentQ = null;
        for (let i = 0; i < positioned.length; i++) {
          const item = positioned[i];

          const qm = item.str.match(/^Q(\d{1,4})$/i);
          if (qm) {
            currentQ = parseInt(qm[1], 10);
            continue;
          }

          if (item.str === 'O' && currentQ != null) {
            // Find nearest A/B/C/D token to the right on the same line.
            const yTol = 6; // pixels in viewport coords (scaled)
            const candidates = positioned
              .filter(p => Math.abs(p.y - item.y) <= yTol && p.x > item.x && p.x < item.x + 80)
              .map(p => {
                const m = p.str.match(/^([A-D])\.?$/i) || p.str.match(/^([A-D])\b/i);
                return m ? { letter: m[1].toUpperCase(), dx: p.x - item.x } : null;
              })
              .filter(Boolean)
              .sort((a, b) => a.dx - b.dx);
            const letter = candidates.length ? candidates[0].letter : '?';

            const pt = toPx(item.x, item.y);
            const ratio = getDarkRatio(pt.x, pt.y, 10);
            // Calibrated threshold: allows slightly smaller/partial fills to be detected.
            const isFilled = ratio > 0.14;

            if (isFilled) {
              detectedAnswers.push({
                questionNumber: currentQ,
                option: letter,
                pageNumber: pageNum,
                fillScore: ratio
              });
            }
          }
        }

        page.cleanup();
      }

      await doc.destroy();
    } catch (e) {
      console.warn('Attempt answer detection failed:', e);
    }

    // Group detected answers by question number (text-based approach; scanned PDFs will often fail here).
    let attemptedObjective = Object.values(
      detectedAnswers.reduce((acc, row) => {
        const qn = row.questionNumber;
        if (!acc[qn]) acc[qn] = { questionNumber: qn, selectedOptions: [] };
        if (row.option && !acc[qn].selectedOptions.includes(row.option)) acc[qn].selectedOptions.push(row.option);
        return acc;
      }, {})
    ).sort((a, b) => a.questionNumber - b.questionNumber);

    // Prefer QR-derived question ids for accurate mapping.
    let questionIds = Array.isArray(qrPayload?.questionIds) ? qrPayload.questionIds : null;
    let questions = [];

    // If the PDF is scanned and has no text, use QR -> studentId -> DB to resolve student name.
    if (!studentName && qrPayload?.studentId != null) {
      try {
        const sid = Number(qrPayload.studentId);
        if (!Number.isNaN(sid)) {
          const rows = await executeQuery(
            `
              SELECT first_name, last_name, username
                   , u.grade_id,
                   g.display_name as grade_display_name
              FROM users
              u
              JOIN grades g ON u.grade_id = g.id
              WHERE u.id = ?
              LIMIT 1
            `,
            [sid]
          );
          if (rows && rows.length > 0) {
            const r = rows[0];
            const full = `${r.first_name || ''} ${r.last_name || ''}`.trim();
            studentName = full || r.username || null;
            studentGradeId = r.grade_id ?? null;
            studentGradeName = r.grade_display_name ?? null;
          }
        }
      } catch (e) {
        console.warn('Failed to resolve student name from QR studentId:', e);
      }
    }

    if (questionIds && questionIds.length > 0) {
      const idsPlaceholders = questionIds.map(() => '?').join(',');
      const questionRows = await executeQuery(
        `
          SELECT
            id,
            question_type,
            question_text,
            dok_level,
            options,
            correct_option_index,
            correct_answer,
            question_metadata
          FROM questions
          WHERE id IN (${idsPlaceholders})
        `,
        questionIds
      );

      const byId = new Map();
      questionRows.forEach((r) => byId.set(Number(r.id), r));

      questions = questionIds.map((qid, idx) => {
        const row = byId.get(Number(qid));
        if (!row) return { questionNumber: idx + 1, questionId: Number(qid), questionType: 'MCQ', questionText: '', options: [] };

        let optionsParsed = row.options;
        if (typeof optionsParsed === 'string') {
          try {
            optionsParsed = JSON.parse(optionsParsed);
          } catch {
            optionsParsed = [];
          }
        }
        let metadataParsed = row.question_metadata;
        if (typeof metadataParsed === 'string') {
          try {
            metadataParsed = JSON.parse(metadataParsed);
          } catch {
            metadataParsed = null;
          }
        }

        return {
          questionNumber: idx + 1,
          questionId: Number(qid),
          questionType: row.question_type || 'MCQ',
          questionText: String(row.question_text || '').trim(),
          options: Array.isArray(optionsParsed) ? optionsParsed : [],
          questionMetadata: metadataParsed,
          dokLevel: row.dok_level ?? null,
          correctOptionIndex: row.correct_option_index ?? null,
          correctAnswer: row.correct_answer ?? null
        };
      });
    } else {
      // Fallback: Extract questions based on lines that begin with "Q<number>".
      const qIndices = [];
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*Q(\d{1,4})\b/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!Number.isNaN(n)) qIndices.push({ idx: i, n });
        }
      }

      questions = qIndices.map((q, i) => {
        const nextIdx = i + 1 < qIndices.length ? qIndices[i + 1].idx : lines.length;
        const blockLines = lines.slice(q.idx, nextIdx);
        const text = blockLines.join(' ').replace(/\s+/g, ' ').trim();
        return { questionNumber: q.n, questionText: text };
      });
    }

    // Fallback for scanned/image-only PDFs:
    // If we couldn't detect any objective selections, detect filled bubbles from screenshot pixels instead.
    if (!attemptedObjective.length) {
      try {
        // ROI-based template-aligned bubble fill detection.
        // Uses the big attempt QR (page scaling) + the small per-question marker QR (block position)
        // to sample the deterministic "O" glyph locations for option bubbles.
        try {
          if (qrAttemptLocation && qrAttemptScale) {
          const objectiveQuestions = questions
            .filter((q) => q && ['MCQ', 'TrueFalse', 'MultipleSelect'].includes(String(q.questionType || '')))
            .map((q) => ({
              questionId: q.questionId,
              questionNumber: q.questionNumber,
              questionType: String(q.questionType || ''),
              expectedCount: String(q.questionType || '') === 'TrueFalse' ? 2 : 4
            }));

          if (objectiveQuestions.length) {
            const markerByQuestionId = {};
            const targetQuestionIds = new Set(objectiveQuestions.map((q) => Number(q.questionId)).filter((n) => !Number.isNaN(n)));

            // Template constants from `offlineAssessmentExport.ts` (jsPDF 'a4', mm units).
            const pageWidthMm = 210;
            const marginMm = 12;
            const contentWidthMm = pageWidthMm - marginMm * 2;
            const templateAttemptXmm = pageWidthMm - marginMm - 28;
            const templateAttemptYmm = 7;
            const templateAttemptSizeMm = 28;
            const templateQuestionMarkerXmm = marginMm + contentWidthMm - 10; // see renderQuestionBlock()
            const templateQuestionMarkerMinYmm = 56 + 2; // first block starts at y=56, marker at y+2
            const templateBubbleXmm = marginMm + 4; // see renderQuestionBlock(): pdf.text('O', margin + 4, ...)
            const templateBubbleOffsetYFromMarkerMm = 4.5 - 2; // y+4.5 minus (y+2)
            const templateOptionStepYmm = 7; // y += 7 in renderQuestionBlock()
            const templateMarkerSizeMm = 8;

            const tl = qrAttemptLocation.topLeftCorner;
            const tr = qrAttemptLocation.topRightCorner;
            const bl = qrAttemptLocation.bottomLeftCorner;

            if (tl && tr && bl) {
              const attemptWidthPx = Math.hypot(tr.x - tl.x, tr.y - tl.y);
              const attemptHeightPx = Math.hypot(bl.x - tl.x, bl.y - tl.y);
              const scaleX = attemptWidthPx / templateAttemptSizeMm;
              const scaleY = attemptHeightPx / templateAttemptSizeMm;
              const avgScale = (scaleX + scaleY) / 2;

              const markerSizePx = templateMarkerSizeMm * avgScale;
              const predictedMarkerXpx = tl.x + (templateQuestionMarkerXmm - templateAttemptXmm) * scaleX;
              const startYpx = tl.y + (templateQuestionMarkerMinYmm - templateAttemptYmm) * scaleY;

              // Render-to-raster quality can affect how dark/filled the pen marks look.
              // Use a small scale ladder + a confidence check so we don't end up with all empty selections.
              const roiScaleCandidates = Array.from(
                new Set([
                  qrAttemptScale,
                  Math.min(7, (qrAttemptScale || 3) + 1),
                  Math.min(7, (qrAttemptScale || 3) + 2)
                ])
              ).filter((n) => Number.isFinite(n) && n >= 2);

              let finalAttemptedObjective = [];
              let accepted = false;

              for (const roiScale of roiScaleCandidates) {
                // Rescale template->pixel mapping to match the current PDF rasterization scale.
                // `qrAttemptLocation` was decoded at `qrAttemptScale`, so we must scale its pixel coordinates too.
                const scaleFactor = roiScale / qrAttemptScale;
                const baseScaleX = scaleX;
                const baseScaleY = scaleY;

                const scaleXScaled = baseScaleX * scaleFactor;
                const scaleYScaled = baseScaleY * scaleFactor;
                const avgScaleScaled = (scaleXScaled + scaleYScaled) / 2;

                const markerSizePx = templateMarkerSizeMm * avgScaleScaled;

                const predictedMarkerXpx =
                  tl.x * scaleFactor + (templateQuestionMarkerXmm - templateAttemptXmm) * scaleXScaled;
                const startYpx =
                  tl.y * scaleFactor + (templateQuestionMarkerMinYmm - templateAttemptYmm) * scaleYScaled;

                // Clear markers decoded in a previous (lower) scale attempt.
                for (const k of Object.keys(markerByQuestionId)) delete markerByQuestionId[k];

                const loadingTask = pdfjs.getDocument({ data: new Uint8Array(fileBuffer) });
              const doc = await loadingTask.promise;
              const maxPages = Math.min(doc.numPages, 10);

              // Keep the fill sampling region small; scanned pen fills can be light/small.
              const bubbleInnerRadiusPx = Math.max(3, Math.round(1.0 * avgScaleScaled));
              // Treat slightly gray ink as "dark" so lighter fills still count.
          const lumDarkThr = 205;
                // Absolute minimum fill score to consider something as "marked".
          const absMinSelectedFill = 0.02;

                const getFillScoreAt = (png, cx, cy) => {
                const x0 = Math.max(0, Math.round(cx - bubbleInnerRadiusPx));
                const x1 = Math.min(png.width - 1, Math.round(cx + bubbleInnerRadiusPx));
                const y0 = Math.max(0, Math.round(cy - bubbleInnerRadiusPx));
                const y1 = Math.min(png.height - 1, Math.round(cy + bubbleInnerRadiusPx));

                const r2 = bubbleInnerRadiusPx * bubbleInnerRadiusPx;
                let total = 0;
                let dark = 0;
                for (let yy = y0; yy <= y1; yy++) {
                  for (let xx = x0; xx <= x1; xx++) {
                    const dx = xx - cx;
                    const dy = yy - cy;
                    if (dx * dx + dy * dy > r2) continue;
                    const idx = (yy * png.width + xx) * 4;
                    const rC = png.data[idx];
                    const gC = png.data[idx + 1];
                    const bC = png.data[idx + 2];
                    const lum = 0.2126 * rC + 0.7152 * gC + 0.0722 * bC;
                    total++;
                    if (lum < lumDarkThr) dark++;
                  }
                }
                return total ? dark / total : 0;
              };

                // Neighborhood search: template math can be off by a few pixels after PDF rasterization.
                // We compute the *best* fill score around the predicted bubble center.
                const getBestFillScoreAt = (png, cx, cy) => {
                  const d = Math.max(1, Math.round(bubbleInnerRadiusPx * 0.25));
                  const offsets = [-d, 0, d];
                  let best = 0;
                  for (const dx of offsets) {
                    for (const dy of offsets) {
                      const v = getFillScoreAt(png, cx + dx, cy + dy);
                      if (v > best) best = v;
                    }
                  }
                  return best;
                };

              const pagePngMap = {};
              for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
                const ss = await pdfParser.getScreenshot({ partial: [pageNum], scale: roiScale, imageBuffer: true });
                const ssPage = ss?.pages?.find((p) => p.pageNumber === pageNum);
                if (!ssPage?.data) continue;
                pagePngMap[pageNum] = PNG.sync.read(Buffer.from(ssPage.data));
              }

              // Decode per-question marker QRs by scanning the expected vertical stripe.
              const stepYpx = Math.max(6, Math.round(markerSizePx * 0.35));
              const cropPadX = Math.round(markerSizePx * 0.25);
              const cropPadY = Math.round(markerSizePx * 0.25);
              for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
                const png = pagePngMap[pageNum];
                if (!png) continue;

                for (let y = Math.max(0, Math.round(startYpx)); y < png.height - markerSizePx; y += stepYpx) {
                  const decoded = tryDecodeQrFromPng(png, {
                    x0: Math.max(0, Math.round(predictedMarkerXpx - cropPadX)),
                    y0: Math.max(0, Math.round(y - cropPadY)),
                    x1: Math.min(png.width, Math.round(predictedMarkerXpx + markerSizePx + cropPadX)),
                    y1: Math.min(png.height, Math.round(y + markerSizePx + cropPadY))
                  });

                  if (decoded?.payload?.kind === 'question-marker') {
                    const qid = Number(decoded.payload.questionId);
                    if (targetQuestionIds.has(qid) && decoded.location?.topLeftCorner) {
                      if (!markerByQuestionId[qid]) {
                        markerByQuestionId[qid] = {
                          pageNumber: pageNum,
                          markerTopLeft: decoded.location.topLeftCorner
                        };
                      }
                    }
                  }

                  if (Object.keys(markerByQuestionId).length >= Math.min(objectiveQuestions.length, targetQuestionIds.size)) break;
                }
              }

              const foundCount = Object.keys(markerByQuestionId).length;
                // Scanned papers may not decode every small per-question marker QR.
                // Lower the acceptance threshold so we still attempt option detection.
                const minFoundToAccept = Math.min(2, objectiveQuestions.length);

                if (foundCount >= minFoundToAccept) {
                  const attemptedMap = {};
                  const bubbleOffsetXmm = templateBubbleXmm - templateQuestionMarkerXmm; // constant

                  for (const q of objectiveQuestions) {
                    const qid = Number(q.questionId);
                    const markerInfo = markerByQuestionId[qid];
                    const letters = q.expectedCount === 2 ? ['A', 'B'] : ['A', 'B', 'C', 'D'];
                    const scores = new Array(letters.length).fill(0);

                    if (markerInfo && pagePngMap[markerInfo.pageNumber]) {
                      const png = pagePngMap[markerInfo.pageNumber];
                      const markerXpx = markerInfo.markerTopLeft.x;
                      const markerYpx = markerInfo.markerTopLeft.y;
                      const bubbleXpx = markerXpx + bubbleOffsetXmm * scaleXScaled;

                      for (let i = 0; i < letters.length; i++) {
                        const bubbleYpx =
                          markerYpx + (templateBubbleOffsetYFromMarkerMm + i * templateOptionStepYmm) * scaleYScaled;
                        scores[i] = getBestFillScoreAt(png, bubbleXpx, bubbleYpx);
                      }
                    }

                    // Adaptive threshold per question based on score distribution.
                    const sortedScores = [...scores].sort((a, b) => a - b);
                    const baseline = sortedScores[Math.floor(sortedScores.length / 2)] ?? 0;
                    const maxScore = Math.max(...scores);
                    const maxIdx = scores.indexOf(maxScore);
                    const diff = maxScore - baseline;

                    let selected = [];
                    const isSingleAnswer = q.questionType === 'MCQ' || q.questionType === 'TrueFalse';
                    if (isSingleAnswer) {
                      // Single-answer objective: select the bubble that is *clearly* better than the second-best.
                      const sortedDesc = [...scores].sort((a, b) => b - a);
                      const top1 = sortedDesc[0] ?? 0;
                      const top2 = sortedDesc[1] ?? 0;
                      const gap = top1 - top2;

                      // Gap is more robust than a median-based threshold for noisy scans.
                      const minGap = 0.012;
                      if (top1 >= absMinSelectedFill && gap >= minGap) {
                        selected = [letters[maxIdx] ?? null].filter(Boolean);
                      }
                    } else {
                      // MultipleSelect: select all above adaptive threshold, but ensure at least one if something is marked.
                      const threshold = baseline + diff * 0.22;
                      selected = [];
                      for (let i = 0; i < letters.length; i++) {
                        if (scores[i] >= threshold && scores[i] >= absMinSelectedFill) selected.push(letters[i]);
                      }
                      if (!selected.length && maxScore >= absMinSelectedFill && (diff > 0.01)) {
                        selected = [letters[maxIdx]].filter(Boolean);
                      }
                    }

                    attemptedMap[q.questionNumber] = {
                      questionNumber: q.questionNumber,
                      selectedOptions: selected
                    };
                  }

                  const attemptedAtThisScale = Object.values(attemptedMap).sort((a, b) => a.questionNumber - b.questionNumber);

                  // Confidence: how many questions got at least one selection?
                  const nonEmpty = attemptedAtThisScale.filter((a) => (a.selectedOptions || []).length > 0).length;
                  const nonEmptyRatio = objectiveQuestions.length ? nonEmpty / objectiveQuestions.length : 0;

                  // If too many questions are empty, the rasterization quality/thresholding didn't work for this scale.
                  if (nonEmptyRatio >= 0.25) {
                    finalAttemptedObjective = attemptedAtThisScale;
                    accepted = true;
                    break;
                  }

                  // Otherwise keep trying higher scales.
                  if (!finalAttemptedObjective.length) finalAttemptedObjective = attemptedAtThisScale;
                }
              }

              if (accepted) {
                attemptedObjective = finalAttemptedObjective;
              } else if (finalAttemptedObjective.length) {
                attemptedObjective = finalAttemptedObjective;
              }

                objectiveDetectionDebug.roi = {
                  accepted,
                  attemptedObjectiveLen: attemptedObjective.length,
                  roiScaleCandidates: roiScaleCandidates.slice()
                };
            }
          }
        }
        } catch (e) {
          console.warn('ROI objective detection failed:', e);
          objectiveDetectionDebug.roi = { error: e?.message || String(e) };
        }

        // If ROI decoding failed (or produced no detections), keep the older blob-based fallback (best-effort).
        if (!attemptedObjective.length) {
        const detectBubbleCandidates = (png) => {
          const { width, height, data } = png;
          const mask = new Uint8Array(width * height);

          // Binary mask of "dark" pixels (captures outlines + filled ink).
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const idx = (y * width + x) * 4;
              const rC = data[idx];
              const gC = data[idx + 1];
              const bC = data[idx + 2];
              const lum = 0.2126 * rC + 0.7152 * gC + 0.0722 * bC;
              // Higher threshold to better catch pen/ink in scanned (often gray) images.
              mask[y * width + x] = lum < 205 ? 1 : 0;
            }
          }

          const visited = new Uint8Array(width * height);
          const candidates = [];

          const dirs = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1]
          ];

          const inBounds = (x, y) => x >= 0 && x < width && y >= 0 && y < height;

          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const pos = y * width + x;
              if (!mask[pos] || visited[pos]) continue;

              // BFS connected component
              const q = [[x, y]];
              visited[pos] = 1;
              let minX = x, maxX = x, minY = y, maxY = y;
              let area = 0;
              let sumX = 0, sumY = 0;

              while (q.length) {
                const [cx, cy] = q.pop();
                const cpos = cy * width + cx;
                if (!mask[cpos] || visited[cpos]) continue;
                visited[cpos] = 1;
                area++;
                sumX += cx;
                sumY += cy;
                minX = Math.min(minX, cx);
                maxX = Math.max(maxX, cx);
                minY = Math.min(minY, cy);
                maxY = Math.max(maxY, cy);

                for (const [dx, dy] of dirs) {
                  const nx = cx + dx;
                  const ny = cy + dy;
                  if (!inBounds(nx, ny)) continue;
                  const npos = ny * width + nx;
                  if (mask[npos] && !visited[npos]) q.push([nx, ny]);
                }
              }

              const w = maxX - minX + 1;
              const h = maxY - minY + 1;
              const aspect = w / h;

              // Filter blobs to likely bubble rings/dots (tuned for our template at scale=3).
              // Scans vary in blur and contrast, so keep these ranges slightly wider.
              if (area < 6 || area > 1400) continue;
              if (w < 2 || h < 2 || w > 40 || h > 40) continue;
              if (aspect < 0.25 || aspect > 2.7) continue;

              const cx = sumX / area;
              const cy = sumY / area;

              // Compute fill ratio at centroid (inner sampling radius).
              const r = 6;
              let total = 0;
              let dark = 0;
              for (let yy = Math.max(0, Math.floor(cy - r)); yy <= Math.min(height - 1, Math.ceil(cy + r)); yy++) {
                for (let xx = Math.max(0, Math.floor(cx - r)); xx <= Math.min(width - 1, Math.ceil(cx + r)); xx++) {
                  const dx = xx - cx;
                  const dy = yy - cy;
                  if (dx * dx + dy * dy > r * r) continue;
                  const idx = (yy * width + xx) * 4;
                  const rC = data[idx];
                  const gC = data[idx + 1];
                  const bC = data[idx + 2];
                  const lum = 0.2126 * rC + 0.7152 * gC + 0.0722 * bC;
                  total++;
                  if (lum < 190) dark++;
                }
              }

              const fillRatio = total ? dark / total : 0;
              candidates.push({ x: cx, y: cy, fillRatio, area });
            }
          }

          return candidates;
        };

        const scale = 3;
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(fileBuffer) });
        const doc = await loadingTask.promise;
        const maxPages = Math.min(doc.numPages, 10);

        const objectiveQuestions = questions
          .filter((q) => q && ['MCQ', 'TrueFalse', 'MultipleSelect'].includes(String(q.questionType || '')))
          .map((q) => ({
            questionNumber: q.questionNumber,
            questionType: String(q.questionType || ''),
            expectedCount: String(q.questionType || '') === 'TrueFalse' ? 2 : 4
          }));

        // If we can't find objective questions, skip fallback.
        if (objectiveQuestions.length > 0) {
          const clusters = [];
          let blobCandidatesTotal = 0;
          let blobPagesWithCandidates = 0;

          for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
            const ss = await pdfParser.getScreenshot({ partial: [pageNum], scale, imageBuffer: true });
            const ssPage = ss?.pages?.[0];
            if (!ssPage?.data) continue;
            const png = PNG.sync.read(Buffer.from(ssPage.data));

            const candidates = detectBubbleCandidates(png);

            if (!candidates.length) continue;
            blobCandidatesTotal += candidates.length;
            blobPagesWithCandidates += 1;

            // Cluster candidates by Y into "option rows"
            candidates.sort((a, b) => a.y - b.y);
            // Allow more vertical slack across scanned pages.
            // (OCR/scans may slightly shift option rows due to scaling/rotation/compression.)
            const yTol = 30;
            let current = null;

            const flush = () => {
              if (!current) return;
              const group = current.items.slice();
              if (group.length >= 1) {
                const yAvg = group.reduce((s, c) => s + c.y, 0) / group.length;
                group.sort((a, b) => a.x - b.x);
                clusters.push({
                  pageNumber: pageNum,
                  yAvg,
                  candidates: group
                });
              }
            };

            for (const c of candidates) {
              if (!current) {
                current = { items: [c], yAvg: c.y };
                continue;
              }
              if (Math.abs(c.y - current.yAvg) <= yTol) {
                current.items.push(c);
                current.yAvg = current.items.reduce((s, it) => s + it.y, 0) / current.items.length;
              } else {
                flush();
                current = { items: [c], yAvg: c.y };
              }
            }
            flush();
          }

          clusters.sort((a, b) => a.pageNumber - b.pageNumber || a.yAvg - b.yAvg);
          objectiveDetectionDebug.blob = {
            clustersCount: clusters.length,
            candidatesTotal: blobCandidatesTotal,
            pagesWithCandidates: blobPagesWithCandidates
          };

          // Scanned fills are often light/gray, so keep this threshold low.
          const fillThr = 0.03;
          const attemptedMap = {};
          let clusterIdx = 0;

          for (const q of objectiveQuestions) {
            // Move clusterIdx forward until we find a cluster with enough candidates.
            // Scanned pages can sometimes miss one bubble in a row.
            // Allow proceeding when we have at least (expected-1) candidates.
            while (
              clusterIdx < clusters.length &&
              clusters[clusterIdx].candidates.length < Math.max(1, q.expectedCount - 2)
            ) {
              clusterIdx++;
            }
            if (clusterIdx >= clusters.length) break;

            const cluster = clusters[clusterIdx];
            clusterIdx++;

            const expected = q.expectedCount;
            const allSorted = cluster.candidates.slice().sort((a, b) => a.x - b.x);
            const letters = expected === 2 ? ['A', 'B'] : ['A', 'B', 'C', 'D'];

            // If we detect extra blobs in a row, pick the consecutive window whose X-spacing is most consistent.
            // This makes the A/B/C/D mapping much less brittle on noisy scans.
            let window = allSorted;
            if (allSorted.length > expected) {
              let bestScore = -Infinity;
              let bestWindowStart = 0;
              for (let start = 0; start <= allSorted.length - expected; start++) {
                const w = allSorted.slice(start, start + expected);
                const xs = w.map((c) => c.x);
                const diffs = xs.slice(1).map((v, i) => v - xs[i]);
                const mean = diffs.reduce((s, d) => s + d, 0) / Math.max(1, diffs.length);
                const variance = diffs.reduce((s, d) => s + Math.pow(d - mean, 2), 0) / Math.max(1, diffs.length);
                const fillSum = w.reduce((s, c) => s + c.fillRatio, 0);
                const score = fillSum - variance * 0.02; // variance penalty tuned empirically
                if (score > bestScore) {
                  bestScore = score;
                  bestWindowStart = start;
                }
              }
              window = allSorted.slice(bestWindowStart, bestWindowStart + expected);
            }

            // Relative scoring (robust to scan noise and uneven fills).
            const selected = [];
            const scoreWindow = window.slice(0, expected).map((c) => Number(c.fillRatio || 0));
            const maxScore = scoreWindow.length ? Math.max(...scoreWindow) : 0;
            const sortedDesc = scoreWindow
              .map((s, i) => ({ s, i }))
              .sort((a, b) => b.s - a.s);
            const top1 = sortedDesc[0]?.s ?? 0;
            const top2 = sortedDesc[1]?.s ?? 0;
            const gap = top1 - top2;

            const minScore = 0.02;
            if (expected === 2) {
              // Single answer: pick the best bubble if it clearly beats the second best.
              const minGap = 0.01;
              if (top1 >= minScore && gap >= minGap) {
                const bestIdx = sortedDesc[0]?.i ?? 0;
                selected.push(letters[bestIdx]);
              }
            } else {
              // Multiple select: select bubbles above a fraction of maxScore.
              const threshold = Math.max(minScore, maxScore * 0.65);
              for (let i = 0; i < Math.min(window.length, expected); i++) {
                if ((window[i]?.fillRatio ?? 0) >= threshold) selected.push(letters[i]);
              }
              if (!selected.length && top1 >= minScore) {
                selected.push(letters[sortedDesc[0]?.i ?? 0]);
              }
            }

            attemptedMap[q.questionNumber] = {
              questionNumber: q.questionNumber,
              selectedOptions: selected
            };
          }

          attemptedObjective = Object.values(attemptedMap).sort((a, b) => a.questionNumber - b.questionNumber);
        }
      }
      } catch (e) {
        console.warn('Bubble fallback detection failed:', e);
      }
    }

    // ============================================================
    // GEMINI VISION FALLBACK – send page screenshots to Gemini AI
    // This is the most reliable method for scanned PDFs where
    // pixel-level bubble detection consistently fails.
    // ============================================================
    if (!attemptedObjective.length || attemptedObjective.every(a => !(a.selectedOptions?.length))) {
      try {
        console.log('[Gemini Vision] Pixel-based detection found no answers. Trying Gemini Vision...');
        const visionScale = 3;
        const loadingTaskVision = pdfjs.getDocument({ data: new Uint8Array(fileBuffer) });
        const docVision = await loadingTaskVision.promise;
        const maxPagesVision = Math.min(docVision.numPages, 10);

        // Collect all answers across pages
        const allVisionAnswers = {};

        // Determine which questions are on which pages (approximate: distribute evenly or send all)
        // For best results, we send ALL questions context to each page and let Gemini pick the visible ones.
        const objectiveAndFillQuestions = questions.filter(q => q && [
          'MCQ', 'TrueFalse', 'MultipleSelect', 'FillInBlank',
          'ShortAnswer', 'Essay', 'LongAnswer', 'Matching'
        ].includes(String(q.questionType || '')));

        for (let pageNum = 1; pageNum <= maxPagesVision; pageNum++) {
          try {
            const ss = await pdfParser.getScreenshot({ partial: [pageNum], scale: visionScale, imageBuffer: true });
            const ssPage = ss?.pages?.find(p => p.pageNumber === pageNum);
            if (!ssPage?.data) continue;

            const pageImageBuffer = Buffer.from(ssPage.data);

            const visionResult = await analyzeScannedPdfPage({
              imageBuffer: pageImageBuffer,
              questions: objectiveAndFillQuestions
            });

            if (visionResult?.answers) {
              for (const [qNumStr, answerData] of Object.entries(visionResult.answers)) {
                const qNum = parseInt(qNumStr, 10);
                if (Number.isNaN(qNum)) continue;
                // Only take the answer if we haven't already captured it from a previous page
                if (!allVisionAnswers[qNum]) {
                  allVisionAnswers[qNum] = answerData;
                }
              }
            }
          } catch (pageErr) {
            console.warn(`[Gemini Vision] Failed to analyze page ${pageNum}:`, pageErr.message);
          }
        }

        await docVision.destroy();

        // Merge Gemini Vision results into attemptedObjective
        const objectiveTypeSetVision = new Set(['MCQ', 'TrueFalse', 'MultipleSelect']);
        const visionObjective = [];

        for (const q of questions) {
          if (!q) continue;
          const qNum = q.questionNumber;
          const visionAnswer = allVisionAnswers[qNum];
          if (!visionAnswer) continue;

          if (objectiveTypeSetVision.has(String(q.questionType || ''))) {
            const selected = Array.isArray(visionAnswer.selectedOptions)
              ? visionAnswer.selectedOptions.map(s => String(s).toUpperCase()).filter(s => /^[A-D]$/.test(s))
              : [];
            if (selected.length > 0) {
              visionObjective.push({ questionNumber: qNum, selectedOptions: selected });
            }
          } else if (q.questionType === 'FillInBlank') {
            // FillInBlank: might have selectedOptions (bubble) or answerText
            if (Array.isArray(visionAnswer.selectedOptions) && visionAnswer.selectedOptions.length > 0) {
              const letters = visionAnswer.selectedOptions.map(s => String(s).toUpperCase()).filter(s => /^[A-D]$/.test(s));
              if (letters.length > 0) {
                const indices = letters.map(l => l.charCodeAt(0) - 65);
                q.studentAnswer = { letters, selectedIndices: indices };
                // Grade
                const correctIndices = (() => {
                  if (q.correctAnswer != null) {
                    try {
                      const p = typeof q.correctAnswer === 'string' ? JSON.parse(q.correctAnswer) : q.correctAnswer;
                      if (Array.isArray(p)) return p.map(x => Number(x)).filter(n => !Number.isNaN(n));
                    } catch {}
                  }
                  return q.correctOptionIndex != null ? [Number(q.correctOptionIndex)] : [];
                })();
                q.isCorrect = indices.length === correctIndices.length && indices.every((v, i) => v === correctIndices[i]);
              }
            } else if (visionAnswer.answerText) {
              q.studentAnswer = visionAnswer.answerText;
            }
          } else if (['ShortAnswer', 'Essay', 'LongAnswer'].includes(String(q.questionType || ''))) {
            if (visionAnswer.answerText) {
              q.studentAnswer = visionAnswer.answerText;
            }
          } else if (q.questionType === 'Matching') {
            if (Array.isArray(visionAnswer.matchingAnswers)) {
              const rightIndices = visionAnswer.matchingAnswers.map(l => {
                if (typeof l === 'string' && l.trim().length) return l.trim().toUpperCase().charCodeAt(0) - 65;
                return null;
              });
              q.studentAnswer = { selectedRightIndices: rightIndices };
              // Grade matching
              let correctPairs = [];
              try {
                const parsed = q.correctAnswer != null
                  ? (typeof q.correctAnswer === 'string' ? JSON.parse(q.correctAnswer) : q.correctAnswer)
                  : null;
                if (Array.isArray(parsed)) correctPairs = parsed;
              } catch {}
              const correctRightByLeft = {};
              for (const p of correctPairs) {
                if (p && p.left != null && p.right != null) correctRightByLeft[Number(p.left)] = Number(p.right);
              }
              const leftCount = q.questionMetadata?.leftItems?.length || 0;
              q.isCorrect = rightIndices.length === leftCount &&
                rightIndices.every((v, i) => v != null && correctRightByLeft[i] != null && v === correctRightByLeft[i]);
            }
          }
        }

        if (visionObjective.length > 0) {
          attemptedObjective = visionObjective;
          objectiveDetectionDebug.geminiVision = { detected: true, answersCount: visionObjective.length };
          console.log(`[Gemini Vision] Successfully detected ${visionObjective.length} objective answers.`);
        } else {
          objectiveDetectionDebug.geminiVision = { detected: false, allAnswersKeys: Object.keys(allVisionAnswers) };
          console.log('[Gemini Vision] No objective answers detected from vision analysis.');
        }
      } catch (visionErr) {
        console.warn('[Gemini Vision] Fallback failed:', visionErr.message);
        objectiveDetectionDebug.geminiVision = { error: visionErr.message };
      }
    }

    // Objective grading: compare detected selected options vs DB correct answers.
    // This is required for "grading-compare" (objective portion).
    const objectiveTypeSet = new Set(['MCQ', 'TrueFalse', 'MultipleSelect']);
    const attemptedObjectiveMap = new Map((attemptedObjective || []).map((a) => [a.questionNumber, a]));

    const parseIndicesFromRaw = (raw) => {
      if (raw == null) return null;
      const asString = typeof raw === 'string' ? raw.trim() : raw;
      try {
        const parsed = typeof asString === 'string' ? JSON.parse(asString) : asString;
        if (Array.isArray(parsed)) return parsed.map((x) => Number(x)).filter((n) => !Number.isNaN(n));
        if (parsed == null) return null;
        const n = Number(parsed);
        return Number.isNaN(n) ? null : [n];
      } catch {
        const n = Number(asString);
        return Number.isNaN(n) ? null : [n];
      }
    };

    for (const q of questions) {
      if (!q || !objectiveTypeSet.has(String(q.questionType || ''))) continue;
      const detected = attemptedObjectiveMap.get(q.questionNumber);
      const selectedLetters = detected?.selectedOptions || [];
      const selectedIndices = selectedLetters
        .map((l) => (typeof l === 'string' && l.length ? l.charCodeAt(0) - 65 : NaN))
        .filter((n) => !Number.isNaN(n));

      let isCorrect = null;

      if (q.questionType === 'MCQ' || q.questionType === 'TrueFalse') {
        const correctIdx = q.correctOptionIndex != null ? Number(q.correctOptionIndex) : null;
        isCorrect = correctIdx != null && selectedIndices.length === 1 && selectedIndices[0] === correctIdx;
      } else if (q.questionType === 'MultipleSelect') {
        const correctFromAnswer = parseIndicesFromRaw(q.correctAnswer);
        const correctFallback = q.correctOptionIndex != null ? [Number(q.correctOptionIndex)] : null;
        const correctIndices = (correctFromAnswer && correctFromAnswer.length ? correctFromAnswer : correctFallback) || [];

        const selSorted = [...selectedIndices].sort((a, b) => a - b);
        const corrSorted = [...correctIndices].sort((a, b) => a - b);
        isCorrect = selSorted.length === corrSorted.length && selSorted.every((v, idx) => v === corrSorted[idx]);
      }

      q.studentSelectedOptions = selectedLetters;
      q.isCorrect = isCorrect;
    }

    if (Array.isArray(attemptedObjective)) {
      attemptedObjective = attemptedObjective.map((a) => {
        const q = questions.find((qq) => qq && qq.questionNumber === a.questionNumber);
        return { ...a, isCorrect: q?.isCorrect ?? null };
      });
    }

    // OCR + grading for scanned templates:
    // - FillInBlank + Matching graded algorithmically using DB correct answers.
    // - ShortAnswer/Essay/LongAnswer graded via Gemini AI (existing grading service).
    const ocrTypeSet = new Set(['FillInBlank', 'Matching', 'ShortAnswer', 'LongAnswer', 'Essay']);
    const ocrQuestions = (questions || []).filter((q) => q && ocrTypeSet.has(String(q.questionType || '')));

    if (qrAttemptLocation && qrAttemptScale && ocrQuestions.length) {
      // If student grade wasn't resolved from the PDF text, try resolving it via the QR studentId.
      if ((!studentGradeName || studentGradeId == null) && qrPayload?.studentId != null) {
        try {
          const sid = Number(qrPayload.studentId);
          if (!Number.isNaN(sid)) {
            const rows = await executeQuery(
              `
                SELECT u.grade_id, g.display_name as grade_display_name
                FROM users u
                JOIN grades g ON u.grade_id = g.id
                WHERE u.id = ?
                LIMIT 1
              `,
              [sid]
            );
            if (rows && rows[0]) {
              studentGradeId = rows[0].grade_id ?? null;
              studentGradeName = rows[0].grade_display_name ?? null;
            }
          }
        } catch (e) {
          console.warn('Failed to resolve student grade for AI grading:', e);
        }
      }

      // Template constants (offlineAssessmentExport.ts).
      const pageWidthMm = 210;
      const marginMm = 12;
      const contentWidthMm = pageWidthMm - marginMm * 2; // 186
      const templateAttemptXmm = pageWidthMm - marginMm - 28;
      const templateAttemptYmm = 7;
      const templateAttemptSizeMm = 28;
      const templateQuestionMarkerXmm = marginMm + contentWidthMm - 10; // see renderQuestionBlock()
      const templateQuestionMarkerMinYmm = 56 + 2;
      const templateMarkerSizeMm = 8;
      const roiScale = qrAttemptScale;

      const tl = qrAttemptLocation.topLeftCorner;
      const tr = qrAttemptLocation.topRightCorner;
      const bl = qrAttemptLocation.bottomLeftCorner;

      if (tl && tr && bl) {
        const attemptWidthPx = Math.hypot(tr.x - tl.x, tr.y - tl.y);
        const attemptHeightPx = Math.hypot(bl.x - tl.x, bl.y - tl.y);
        const scaleX = attemptWidthPx / templateAttemptSizeMm;
        const scaleY = attemptHeightPx / templateAttemptSizeMm;
        const avgScale = (scaleX + scaleY) / 2;

        const markerSizePx = templateMarkerSizeMm * avgScale;
        const predictedMarkerXpx = tl.x + (templateQuestionMarkerXmm - templateAttemptXmm) * scaleX;
        const startYpx = tl.y + (templateQuestionMarkerMinYmm - templateAttemptYmm) * scaleY;

        const targetQuestionIds = new Set(
          ocrQuestions.map((q) => Number(q.questionId)).filter((n) => !Number.isNaN(n))
        );

        // Render pages once (needed for cropping).
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(fileBuffer) });
        const doc = await loadingTask.promise;
        const maxPages = Math.min(doc.numPages, 10);

        const pagePngMap = {};
        for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
          const ss = await pdfParser.getScreenshot({ partial: [pageNum], scale: roiScale, imageBuffer: true });
          const ssPage = ss?.pages?.find((p) => p.pageNumber === pageNum);
          if (!ssPage?.data) continue;
          pagePngMap[pageNum] = PNG.sync.read(Buffer.from(ssPage.data));
        }

        // Decode question markers to map block position => questionId.
        const markerByQuestionId = {};
        const stepYpx = Math.max(6, Math.round(markerSizePx * 0.35));
        const cropPadX = Math.round(markerSizePx * 0.25);
        const cropPadY = Math.round(markerSizePx * 0.25);

        for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
          const png = pagePngMap[pageNum];
          if (!png) continue;

          for (
            let y = Math.max(0, Math.round(startYpx));
            y < png.height - markerSizePx;
            y += stepYpx
          ) {
            const decoded = tryDecodeQrFromPng(png, {
              x0: Math.max(0, Math.round(predictedMarkerXpx - cropPadX)),
              y0: Math.max(0, Math.round(y - cropPadY)),
              x1: Math.min(png.width, Math.round(predictedMarkerXpx + markerSizePx + cropPadX)),
              y1: Math.min(png.height, Math.round(y + markerSizePx + cropPadY))
            });

            if (decoded?.payload?.kind === 'question-marker') {
              const qid = Number(decoded.payload.questionId);
              if (targetQuestionIds.has(qid) && decoded.location?.topLeftCorner) {
                if (!markerByQuestionId[qid]) {
                  markerByQuestionId[qid] = {
                    pageNumber: pageNum,
                    markerTopLeft: decoded.location.topLeftCorner
                  };
                }
              }
            }

            if (Object.keys(markerByQuestionId).length >= targetQuestionIds.size) break;
          }

          if (Object.keys(markerByQuestionId).length >= targetQuestionIds.size) break;
        }

        const parseIndicesFromRaw = (raw) => {
          if (raw == null) return null;
          try {
            if (typeof raw === 'string') {
              const t = raw.trim();
              if (!t) return null;
              const parsed = JSON.parse(t);
              if (Array.isArray(parsed)) return parsed.map((x) => Number(x)).filter((n) => !Number.isNaN(n));
              const n = Number(parsed);
              return Number.isNaN(n) ? null : [n];
            }
            if (Array.isArray(raw)) return raw.map((x) => Number(x)).filter((n) => !Number.isNaN(n));
            const n = Number(raw);
            return Number.isNaN(n) ? null : [n];
          } catch {
            const n = Number(raw);
            return Number.isNaN(n) ? null : [n];
          }
        };

        const cropPngBuffer = (png, x0, y0, w, h) => {
          const xStart = Math.max(0, Math.round(x0));
          const yStart = Math.max(0, Math.round(y0));
          const wClamped = Math.max(1, Math.round(w));
          const hClamped = Math.max(1, Math.round(h));
          const outW = Math.min(wClamped, png.width - xStart);
          const outH = Math.min(hClamped, png.height - yStart);
          const crop = new PNG({ width: outW, height: outH });

          for (let yy = 0; yy < outH; yy++) {
            for (let xx = 0; xx < outW; xx++) {
              const srcIdx = ((yStart + yy) * png.width + (xStart + xx)) * 4;
              const dstIdx = (yy * outW + xx) * 4;
              crop.data[dstIdx] = png.data[srcIdx];
              crop.data[dstIdx + 1] = png.data[srcIdx + 1];
              crop.data[dstIdx + 2] = png.data[srcIdx + 2];
              crop.data[dstIdx + 3] = png.data[srcIdx + 3];
            }
          }

          return PNG.sync.write(crop);
        };

        const normalizeText = (s) =>
          String(s || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        // OCR each question and grade.
        for (const q of ocrQuestions) {
          const qid = Number(q.questionId);
          const markerInfo = markerByQuestionId[qid];
          if (!markerInfo) continue;

          const png = pagePngMap[markerInfo.pageNumber];
          if (!png) continue;

          const markerXpx = markerInfo.markerTopLeft.x;
          const markerYpx = markerInfo.markerTopLeft.y;

          // Common letters mapping.
          const letterToIndex = (letter) =>
            typeof letter === 'string' && letter.trim().length
              ? letter.trim().toUpperCase().charCodeAt(0) - 65
              : NaN;

          if (q.questionType === 'FillInBlank') {
            const blanks = Array.isArray(q.questionMetadata?.blanks) ? q.questionMetadata.blanks : [];
            const blankCount = blanks.length ? blanks.length : 1;
            const extractedLetters = [];

            for (let bi = 0; bi < blankCount; bi++) {
              const blank = blanks[bi] || { options: [] };
              const options = Array.isArray(blank.options) ? blank.options : [];

              const blankBoxXpx = markerXpx + ((marginMm + 10) - templateQuestionMarkerXmm) * scaleX; // xMm=margin+10
              const blankBoxTopYpx = markerYpx + (-1 + bi * 10) * scaleY; // box y = y+1, marker = y+2 => -1
              const blankBoxWpx = 46 * scaleX;
              const blankBoxHpx = 7 * scaleY;

              const pad = Math.max(2, Math.round(1 * avgScale / 2));
              const buf = cropPngBuffer(png, blankBoxXpx + pad, blankBoxTopYpx + pad, blankBoxWpx - pad * 2, blankBoxHpx - pad * 2);

              const optionLines = options
                .map((opt, i) => `${String.fromCharCode(65 + i)}: ${String(opt)}`)
                .join('\n');

              const prompt = `Read the handwritten answer inside the box.
Return ONLY JSON: {"letter":"A"} where the letter corresponds to the correct option from the list below.
If handwriting is unreadable, return {"letter":null}.

Options:
${optionLines || '(no options provided)'}
`;

              try {
                const ocr = await ollamaVisionChat({ prompt, imageBuffer: buf });
                const letter = ocr?.json?.letter ?? null;
                extractedLetters.push(letter);
              } catch {
                extractedLetters.push(null);
              }
            }

            const selectedIndices = extractedLetters.map((ltr) => {
              const idx = letterToIndex(ltr);
              return Number.isFinite(idx) && idx >= 0 ? idx : null;
            });

            const correctIndices = parseIndicesFromRaw(q.correctAnswer) || (q.correctOptionIndex != null ? [Number(q.correctOptionIndex)] : []);
            const allAnswered = selectedIndices.every((x) => x != null);
            const isCorrect = allAnswered && selectedIndices.length === correctIndices.length && selectedIndices.every((v, i) => v === correctIndices[i]);

            q.studentAnswer = { letters: extractedLetters, selectedIndices };
            q.isCorrect = isCorrect;
          } else if (q.questionType === 'Matching') {
            const leftItems = Array.isArray(q.questionMetadata?.leftItems) ? q.questionMetadata.leftItems : [];
            const rightItems = Array.isArray(q.questionMetadata?.rightItems) ? q.questionMetadata.rightItems : [];
            const leftCount = leftItems.length || 0;
            const rightCount = rightItems.length || 0;
            const maxRightLabel = Math.max(0, rightCount - 1);

            const selectedRightIndices = [];
            for (let li = 0; li < leftCount; li++) {
              const boxXpx = markerXpx + ((marginMm + 76) - templateQuestionMarkerXmm) * scaleX; // xMm=margin+76
              const boxTopYpx = markerYpx + (5 + li * 9) * scaleY; // derived from template
              const boxWpx = 10 * scaleX;
              const boxHpx = 7 * scaleY;

              const pad = Math.max(2, Math.round(1 * avgScale / 2));
              const buf = cropPngBuffer(png, boxXpx + pad, boxTopYpx + pad, boxWpx - pad * 2, boxHpx - pad * 2);

              const prompt = `Identify the single uppercase letter written in this matching box.
Return ONLY JSON: {"letter":"A"}.
The letter must be one of: ${Array.from({ length: maxRightLabel + 1 }, (_, i) => String.fromCharCode(65 + i)).join(', ')}.
If unreadable, return {"letter":null}.`;

              try {
                const ocr = await ollamaVisionChat({ prompt, imageBuffer: buf });
                const letter = ocr?.json?.letter ?? null;
                selectedRightIndices.push(Number.isFinite(letterToIndex(letter)) ? letterToIndex(letter) : null);
              } catch {
                selectedRightIndices.push(null);
              }
            }

            // Grade with correct pairs from DB.
            let correctPairs = [];
            const parsed = (() => {
              if (q.correctAnswer == null) return null;
              try {
                return typeof q.correctAnswer === 'string' ? JSON.parse(q.correctAnswer) : q.correctAnswer;
              } catch {
                return null;
              }
            })();
            if (Array.isArray(parsed)) correctPairs = parsed;

            const correctRightByLeft = {};
            for (const p of correctPairs) {
              if (p && p.left != null && p.right != null) correctRightByLeft[Number(p.left)] = Number(p.right);
            }

            const isCorrect =
              selectedRightIndices.length === leftCount &&
              selectedRightIndices.every((v, i) => v != null && correctRightByLeft[i] != null && v === correctRightByLeft[i]);

            q.studentAnswer = { selectedRightIndices };
            q.isCorrect = isCorrect;
          } else if (['ShortAnswer', 'LongAnswer', 'Essay'].includes(String(q.questionType || ''))) {
            const boxHeightMm = q.questionType === 'ShortAnswer' ? 28 : 60;
            const boxXpx = markerXpx + ((marginMm + 3) - templateQuestionMarkerXmm) * scaleX; // xMm=margin+3
            const boxYpx = markerYpx; // y+2 == marker top
            const boxWpx = (contentWidthMm - 6) * scaleX;
            const boxHpx = boxHeightMm * scaleY;

            const pad = Math.max(2, Math.round(1 * avgScale / 2));
            const buf = cropPngBuffer(png, boxXpx + pad, boxYpx + pad, boxWpx - pad * 2, boxHpx - pad * 2);

            const prompt = `Transcribe the handwritten answer inside this box.
Return plain text only. Keep line breaks if present. Do not include any extra commentary.`;

            let extractedText = '';
            try {
              const ocr = await ollamaVisionChat({ prompt, imageBuffer: buf });
              extractedText = String(ocr?.rawText || '').trim();
              // If model returned a JSON wrapper, prefer json if available.
              if (ocr?.json && typeof ocr.json === 'string') extractedText = ocr.json.trim();
              // Remove any JSON-like braces if present.
              extractedText = extractedText.replace(/^\{[\s\S]*\}$/, '').trim() || extractedText;
            } catch {
              extractedText = '';
            }

            q.studentAnswer = extractedText;

            let isCorrect = null;
            let reason = null;
            try {
              const dokLevel = q.dokLevel != null ? Number(q.dokLevel) : null;
              const description =
                (typeof q.questionMetadata === 'object' && q.questionMetadata)
                  ? String(q.questionMetadata?.description || '')
                  : '';

              if (dokLevel && dokLevel >= 1 && dokLevel <= 4) {
                const gradeLevel = studentGradeName || 'Unknown';
                const gradeId = studentGradeId != null ? Number(studentGradeId) : null;
                const ai = await gradeAnswerWithAI({
                  questionText: q.questionText || '',
                  dokLevel,
                  description,
                  studentResponse: extractedText,
                  gradeLevel,
                  gradeId
                });

                isCorrect = ai?.correct === 1 ? true : false;
                reason = ai?.reason || null;
              }
            } catch (e) {
              reason = `AI grading failed: ${e?.message || String(e)}`;
              isCorrect = null;
            }

            q.isCorrect = isCorrect;
            q.aiReason = reason;
          }
        }
      }
    }

    return res.json({
      assessmentTitle: qrPayload?.assessmentTitle || title,
      studentName: qrPayload?.studentId ? `${studentName || 'Unknown'}` : (studentName || null),
      attemptId: qrPayload?.attemptCode || attemptId || null,
      questionIds: questionIds || [],
      questions,
      attemptedObjective,
      debug: {
        qrDecoded: Boolean(qrPayload && qrPayload.attemptCode),
        usedQuestionIds: Boolean(questionIds && questionIds.length),
        questionIdsCount: questionIds ? questionIds.length : 0,
        questionsCount: questions.length,
        attemptedObjectiveCount: attemptedObjective.length,
        objectiveDetection: objectiveDetectionDebug
      }
    });
  } catch (error) {
    console.error('Error parsing offline assessment PDF:', error);
    return res.status(500).json({ error: 'Failed to parse offline assessment PDF', code: 'OFFLINE_PDF_PARSE_ERROR' });
  } finally {
    // multer diskStorage file cleanup happens here if we can locate req.file.path
    try {
      if (req.file?.path) {
        await fs.promises.unlink(req.file.path);
      }
    } catch {
      // Ignore cleanup errors.
    }
  }
};

