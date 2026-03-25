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
    const stats = await executeQuery(`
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
    `, [user.school_id, ...gradeIds]);

    // Get grade-wise statistics
    const gradeStats = await executeQuery(`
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
    `, [user.school_id, ...gradeIds]);

    // Get recent assessments for assigned grades
    const recentAssessments = await executeQuery(`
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
    `, [user.school_id, ...gradeIds]);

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

    const assessments = await executeQuery(query, params);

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
    const students = await executeQuery(studentQuery, studentParams);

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

      const qr = jsQR(cropped, cw, ch);
      if (!qr?.data) return null;
      try {
        return JSON.parse(qr.data);
      } catch {
        return null;
      }
    };

    // Decode attempt QR from page 1 (best effort). This lets us map question ids and correct answers.
    let qrPayload = null;
    try {
      const scales = [5, 4, 3, 2];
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
          { x0: Math.floor(png.width * 0.70), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.35) },
          { x0: Math.floor(png.width * 0.60), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.45) },
          { x0: Math.floor(png.width * 0.50), y0: 0, x1: png.width, y1: Math.floor(png.height * 0.55) },
          null // full page
        ];

        for (const crop of crops) {
          qrPayload = tryDecodeQrFromPng(png, crop);
          if (qrPayload?.attemptCode && Array.isArray(qrPayload?.questionIds)) break;
          qrPayload = null;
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

    const studentName =
      findLineAfterPrefix(/Student:\s*(.+)/i) ||
      findLineAfterPrefix(/Student Name:\s*(.+)/i) ||
      null;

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
    // We store bubble positions first, then map them to option letters by x-order.
    let bubbleCandidates = [];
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
              // Count only sufficiently dark pixels as ink.
              // This reduces false positives from light gray printing / artifacts.
              if (lum < 120) dark++;
            }
          }
          return total ? dark / total : 0;
        };

        const getInnerOuterScores = (cx, cy) => {
          // Empty bubbles already have the printed glyph "O" (so center isn't white).
          // Pen-filling tends to thicken the stroke/expand darkness outward.
          // These radii are intentionally kept small to avoid sampling ink
          // from neighboring bubbles (common when options are close together).
          const innerR = 2;
          const outerR = 6;
          const offsets = [-2, 0, 2];

          let innerBest = 0;
          let outerBest = 0;

          for (const dx of offsets) {
            for (const dy of offsets) {
              const x = cx + dx;
              const y = cy + dy;
              innerBest = Math.max(innerBest, getDarkRatio(x, y, innerR));
              outerBest = Math.max(outerBest, getDarkRatio(x, y, outerR));
            }
          }

          return { innerBest, outerBest, thicknessScore: outerBest - innerBest };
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
        // Precompute option letter tokens (A/B/C/D) with their positions.
        const letterTokens = positioned
          .map((p) => {
            // Match common option label formats like: "A", "A.", "A)", "(A)", "A:"
            const m = p.str.match(/^\s*\(?\s*([A-D])\s*[\)\.\:]?\s*$/i);
            return m ? { letter: m[1].toUpperCase(), x: p.x, y: p.y } : null;
          })
          .filter(Boolean);

        for (let i = 0; i < positioned.length; i++) {
          const item = positioned[i];

          const qm = item.str.match(/^Q(\d{1,4})$/i);
          if (qm) {
            currentQ = parseInt(qm[1], 10);
            continue;
          }

          if (item.str === 'O' && currentQ != null) {
            const pt = toPx(item.x, item.y);
            const { thicknessScore } = getInnerOuterScores(pt.x, pt.y);
            // Tuning: higher thicknessScore indicates pen added darkness outward.
            // NOTE: keep this strict to avoid false positives from the printed "O" glyph.
            const isFilled = thicknessScore > 0.035;

            // Map this bubble to the nearest option letter token.
            const nearest = letterTokens
              .map((t) => {
                const dx = t.x - pt.x;
                const dy = t.y - pt.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                return { ...t, dist, dx, dy };
              })
              // Relax dy/dist constraints; PDF rendering can slightly shift label placement.
              .filter((t) => Math.abs(t.dy) <= 60 && t.dist <= 180)
              .sort((a, b) => a.dist - b.dist)[0];
            const optionLetter = nearest?.letter;

            bubbleCandidates.push({
              questionNumber: currentQ,
              x: pt.x,
              y: pt.y,
              pageNumber: pageNum,
              fillScore: thicknessScore,
              isFilled,
              optionLetter: optionLetter || null
            });
          }
        }

        page.cleanup();
      }

      await doc.destroy();
    } catch (e) {
      console.warn('Attempt answer detection failed:', e);
    }

    // Map detected bubble positions to option letters using nearest A/B/C/D tokens.
    // Selection is based on relative scores (not on a single absolute threshold),
    // because pen/thickness and PDF rendering can shift darkness values.
    const attemptedObjective = (() => {
      const byQ = bubbleCandidates.reduce((acc, row) => {
        const qn = row.questionNumber;
        if (!acc[qn]) acc[qn] = [];
        acc[qn].push(row);
        return acc;
      }, {});

      const results = Object.keys(byQ)
        .map((k) => {
          const qn = parseInt(k, 10);
          const bubblesRaw = byQ[k];
          const xs = bubblesRaw.map((b) => b.x);
          const ys = bubblesRaw.map((b) => b.y);
          const spreadX = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
          const spreadY = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
          // Decide how options are arranged based on geometry.
          // - Horizontal options -> sort by x -> A,B,C,D
          // - Vertical options   -> sort by y -> A,B
          const isHorizontal = spreadX >= spreadY;
 
          const bubbles = [...bubblesRaw].sort((a, b) => {
            return isHorizontal ? a.x - b.x : a.y - b.y;
          });
 
          // UI currently labels options A-D. If we detected more (noise), clamp.
          const letters = ['A', 'B', 'C', 'D'];
          const bubblesUse = bubbles.slice(0, Math.min(4, bubbles.length));
          const optionCount = bubblesUse.length;
 
          const scores = bubblesUse.map((b) => Number(b.fillScore) || 0);
          const maxScore = scores.length ? Math.max(...scores) : 0;
          const minScore = scores.length ? Math.min(...scores) : 0;
          const spread = maxScore - minScore;
 
          // If everything looks almost identical, we likely detected bubbles but
          // the student didn't fill any of them.
          const uniform = spread < 0.006;
 
          let selectedIndices = [];
 
          if (!scores.length) {
            selectedIndices = [];
          } else if (uniform) {
            // Only select all if we have strong evidence that every bubble is filled.
            // (helps avoid "select none" when a student filled everything).
            if (bubblesUse.length && bubblesUse.every((b) => b.isFilled)) {
              selectedIndices = Array.from({ length: optionCount }, (_, i) => i);
            } else {
              selectedIndices = [];
            }
          } else {
            // Choose filled options using the largest score-gap between bubbles.
            // This avoids the previous "relative threshold" selecting neighbors.
            if (optionCount <= 2) {
              const bestIdx = scores.indexOf(maxScore);
              if (bestIdx >= 0 && (maxScore - minScore) >= 0.015) selectedIndices = [bestIdx];
              else selectedIndices = [];
            } else {
              const idxSorted = scores
                .map((_, idx) => idx)
                .sort((i, j) => scores[i] - scores[j]);
 
              let maxGap = -Infinity;
              let gapIdx = 0;
              for (let i = 0; i < idxSorted.length - 1; i++) {
                const s0 = scores[idxSorted[i]];
                const s1 = scores[idxSorted[i + 1]];
                const gap = s1 - s0;
                if (gap > maxGap) {
                  maxGap = gap;
                  gapIdx = i;
                }
              }
 
              // If the separation is weak, tighten the threshold significantly.
              const weakSeparation = maxGap < Math.max(0.008, spread * 0.25);
 
              let threshold;
              if (weakSeparation) {
                threshold = minScore + spread * 0.65;
              } else {
                const lowIdx = idxSorted[gapIdx];
                const highIdx = idxSorted[gapIdx + 1];
                threshold = (scores[lowIdx] + scores[highIdx]) / 2;
              }
 
              selectedIndices = scores
                .map((_, idx) => idx)
                .filter((idx) => scores[idx] >= threshold - 1e-9);
 
              if (selectedIndices.length === 0) {
                // Fallback: pick the strongest bubble.
                const bestIdx = scores.indexOf(maxScore);
                selectedIndices = bestIdx >= 0 ? [bestIdx] : [];
              }
 
              // Avoid the "select everything" failure mode caused by noisy overlaps.
              if (selectedIndices.length === optionCount && !bubblesUse.every((b) => b.isFilled)) {
                const tightened = minScore + spread * 0.8;
                const reduced = scores
                  .map((_, idx) => idx)
                  .filter((idx) => scores[idx] >= tightened);
                selectedIndices = reduced.length ? reduced : [scores.indexOf(maxScore)];
              }
            }
          }
 
          // Final hardening: only keep bubbles that pass the ink threshold.
          // If everything is filtered out, fall back to the original selection.
          if (selectedIndices.length) {
            const inkSelected = selectedIndices.filter((idx) => bubblesUse[idx]?.isFilled);
            if (inkSelected.length) selectedIndices = inkSelected;
          }

          const selectedOptions = selectedIndices
            .sort((a, b) => a - b)
            .map((idx) => bubblesUse[idx]?.optionLetter || letters[idx] || null)
            .filter(Boolean);

          return {
            questionNumber: qn,
            selectedOptions,
            bubbleCount: bubbles.length,
            debugBubbles: bubblesUse.map((b, idx) => ({
              idx,
              mappedLetter: letters[idx] || null,
              tokenLetter: b.optionLetter || null,
              x: Math.round(b.x),
              y: Math.round(b.y),
              fillScore: Number(b.fillScore) || 0,
              isFilled: Boolean(b.isFilled),
              selected: selectedIndices.includes(idx)
            }))
          };
        })
        .sort((a, b) => a.questionNumber - b.questionNumber);

      return results;
    })();

    // Prefer QR-derived question ids for accurate mapping.
    let questionIds = Array.isArray(qrPayload?.questionIds) ? qrPayload.questionIds : null;
    let questions = [];

    if (questionIds && questionIds.length > 0) {
      const idsPlaceholders = questionIds.map(() => '?').join(',');
      const questionRows = await executeQuery(
        `
          SELECT
            id,
            question_type,
            question_text,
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
          questionMetadata: metadataParsed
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
        bubbleCandidatesSample: bubbleCandidates.slice(0, 30).map((b) => ({
          q: b.questionNumber,
          x: Math.round(b.x),
          y: Math.round(b.y),
          fillScore: Number(b.fillScore),
          isFilled: Boolean(b.isFilled),
          bubblesCountHint: null
        }))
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

