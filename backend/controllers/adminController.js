import { executeQuery } from '../config/database.js';
import bcrypt from 'bcryptjs';
import { convertImagePlaceholders } from '../utils/imagePlaceholder.js';
import { generateQuestions as generateQuestionsAI, checkQuestionAlignmentBatch, remediateQuestion, refactorDuplicateQuestion, generateCompetencyChartSummary, generateDokChartSummary, generateLexileChartSummary, generateAdminCompetencyInterpretationsBatch, generateCompetencyActionables } from '../utils/geminiService.js';
import { computeAndSaveEstimatedLexile, getLexileProgression, getLexileBenchmarkForGrade, getLexileChartBenchmarkForGrade } from '../utils/lexileEstimation.js';

// Seeded random number generator for deterministic shuffling (for option shuffling)
function seededRandom(seed) {
  let value = seed;
  return function() {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

// Deterministic shuffle function using a seed
function shuffleWithSeed(array, seed) {
  const rng = seededRandom(seed);
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Normalize question text for duplicate comparison: strip HTML, collapse whitespace, trim.
 */
function normalizeQuestionTextForDuplicate(text) {
  if (text == null || typeof text !== 'string') return '';
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Normalize options/metadata for duplicate comparison (deterministic string per type).
 * Same type + same grade + same text + same optionsNorm => duplicate.
 */
function normalizeOptionsForDuplicate(questionType, options, questionMetadata) {
  const qType = (questionType || 'MCQ').toString();
  if (qType === 'TrueFalse') return '["True","False"]';
  if (qType === 'ShortAnswer' || qType === 'Essay') return '';
  if (qType === 'MCQ' || qType === 'MultipleSelect') {
    const arr = Array.isArray(options) ? options : (typeof options === 'string' ? (() => { try { return JSON.parse(options); } catch (e) { return []; } })() : []);
    return JSON.stringify([...arr].map(s => String(s).trim()).sort());
  }
  if (qType === 'FillInBlank' && questionMetadata) {
    const meta = typeof questionMetadata === 'string' ? (() => { try { return JSON.parse(questionMetadata); } catch (e) { return null; } })() : questionMetadata;
    if (meta && meta.blanks && Array.isArray(meta.blanks)) {
      const blanks = meta.blanks.map(b => ({
        options: [...(b.options || [])].map(s => String(s).trim()).sort(),
        correctIndex: b.correctIndex
      }));
      return JSON.stringify(blanks);
    }
  }
  if (qType === 'Matching' && questionMetadata) {
    const meta = typeof questionMetadata === 'string' ? (() => { try { return JSON.parse(questionMetadata); } catch (e) { return null; } })() : questionMetadata;
    if (meta && Array.isArray(meta.leftItems) && Array.isArray(meta.rightItems)) {
      return JSON.stringify({
        leftItems: [...meta.leftItems].map(s => String(s).trim()).sort(),
        rightItems: [...meta.rightItems].map(s => String(s).trim()).sort()
      });
    }
  }
  return '';
}

/**
 * Check if a question is a duplicate: same type, same grade, same question text, same options.
 * Returns { duplicate: true, existingId } or { duplicate: false }.
 */
async function checkDuplicateQuestion(gradeId, questionType, questionText, options, questionMetadata) {
  const textNorm = normalizeQuestionTextForDuplicate(questionText);
  const optionsNorm = normalizeOptionsForDuplicate(questionType, options, questionMetadata);
  const rows = await executeQuery(
    'SELECT id, question_text, options, question_metadata FROM questions WHERE grade_id = ? AND question_type = ?',
    [gradeId, questionType]
  );
  for (const row of rows) {
    const rowTextNorm = normalizeQuestionTextForDuplicate(row.question_text);
    if (rowTextNorm !== textNorm) continue;
    let rowOptions = row.options;
    if (typeof rowOptions === 'string') {
      try { rowOptions = JSON.parse(rowOptions); } catch (e) { rowOptions = []; }
    }
    let rowMeta = row.question_metadata;
    if (rowMeta && typeof rowMeta === 'string') {
      try { rowMeta = JSON.parse(rowMeta); } catch (e) { rowMeta = null; }
    }
    const rowOptionsNorm = normalizeOptionsForDuplicate(questionType, rowOptions, rowMeta);
    if (rowOptionsNorm === optionsNorm) {
      return { duplicate: true, existingId: row.id };
    }
  }
  return { duplicate: false };
}

// Get all students
export const getStudents = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    // Get total count
    const countResult = await executeQuery(`
      SELECT COUNT(*) as total
      FROM users u
      WHERE u.role = 'student'
    `);
    const total = countResult[0]?.total || 0;

    // Get paginated students
    // Embed limit and offset directly to avoid parameter binding issues
    const validatedLimit = Math.max(1, Math.min(1000, limit)); // Ensure limit is between 1 and 1000
    const validatedOffset = Math.max(0, offset); // Ensure offset is non-negative
    const students = await executeQuery(`
      SELECT 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name,
        u.school_id,
        u.grade_id,
        s.name as school_name,
        g.display_name as grade_name
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.role = 'student'
      ORDER BY u.first_name, u.last_name, u.username
      LIMIT ${validatedLimit} OFFSET ${validatedOffset}
    `);
    
    res.json({
      students,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalStudents: total,
        limit
      }
    });
  } catch (error) {
    console.error('Error fetching students:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_STUDENTS_ERROR'
    });
  }
};

// Get flexible growth data at different levels (district, school, class, student)
export const getGrowthData = async (req, res) => {
  try {
    // Support both single IDs and arrays
    const source = (req.body && Object.keys(req.body).length > 0) ? req.body : req.query;
    const { schoolId, gradeId, studentId, subjectId } = source;
    const schoolIds = source.schoolIds ? (Array.isArray(source.schoolIds) ? source.schoolIds : [source.schoolIds]) : [];
    const gradeIds = source.gradeIds ? (Array.isArray(source.gradeIds) ? source.gradeIds : [source.gradeIds]) : [];
    const studentIds = source.studentIds ? (Array.isArray(source.studentIds) ? source.studentIds : [source.studentIds]) : [];
    const subjectIds = source.subjectIds ? (Array.isArray(source.subjectIds) ? source.subjectIds : [source.subjectIds]) : [];
    
    // Use arrays if provided, otherwise fall back to single IDs
    const finalSchoolIds = schoolIds.length > 0 ? schoolIds : (schoolId ? [schoolId] : []);
    const finalGradeIds = gradeIds.length > 0 ? gradeIds : (gradeId ? [gradeId] : []);
    const finalStudentIds = studentIds.length > 0 ? studentIds : (studentId ? [studentId] : []);
    const finalSubjectIds = subjectIds.length > 0 ? subjectIds : (subjectId ? [subjectId] : []);

    // When no subject filter: aggregate across all subjects (avg). When subject(s) selected: filter by them.
    const allSubjects = finalSubjectIds.length === 0;
    let actualSubjectId = finalSubjectIds.length > 0 ? finalSubjectIds[0] : null;
    let subjectName = 'All Subjects';
    if (!allSubjects) {
      const subjectResult = await executeQuery(
        'SELECT name FROM subjects WHERE id IN (' + finalSubjectIds.map(() => '?').join(',') + ')',
        finalSubjectIds.map(id => parseInt(id))
      );
      if (subjectResult.length === 0) {
        return res.status(404).json({
          error: 'Subject not found',
          code: 'SUBJECT_NOT_FOUND'
        });
      }
      subjectName = finalSubjectIds.length === 1 ? subjectResult[0].name : 'Selected subjects';
    }

    // Get all periods (from filtered subject(s) or all assessments)
    const periodWhere = allSubjects
      ? "rit_score IS NOT NULL AND (purpose IS NULL OR purpose = 'EXAM')"
      : "subject_id IN (" + finalSubjectIds.map(() => '?').join(',') + ") AND rit_score IS NOT NULL AND (purpose IS NULL OR purpose = 'EXAM')";
    const periodParams = allSubjects ? [] : finalSubjectIds.map(id => parseInt(id));
    const allPeriods = await executeQuery(`
      SELECT DISTINCT 
        CONCAT(assessment_period, ' ', year) as period,
        year,
        assessment_period
      FROM assessments
      WHERE ${periodWhere}
      ORDER BY year ASC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, periodParams);

    // 1. District averages — filter by school/grade when provided; subject filter only when not all-subjects
    let districtQuery = `
      SELECT 
        CONCAT(a.assessment_period, ' ', a.year) as period,
        a.year,
        a.assessment_period,
        AVG(a.rit_score) as averageRITScore,
        COUNT(DISTINCT a.student_id) as studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
        AND (a.purpose IS NULL OR a.purpose = 'EXAM')
    `;
    const districtParams = [];
    if (!allSubjects) {
      districtQuery += ' AND a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ')';
      districtParams.push(...finalSubjectIds.map(id => parseInt(id)));
    }
    if (finalSchoolIds.length > 0) {
      districtQuery += ' AND u.school_id IN (' + finalSchoolIds.map(() => '?').join(',') + ')';
      districtParams.push(...finalSchoolIds.map(id => parseInt(id)));
    }
    if (finalGradeIds.length > 0) {
      districtQuery += ' AND u.grade_id IN (' + finalGradeIds.map(() => '?').join(',') + ')';
      districtParams.push(...finalGradeIds.map(id => parseInt(id)));
    }
    districtQuery += `
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `;
    const districtAverages = await executeQuery(districtQuery, districtParams);

    // 2. School averages (if schoolIds provided) - support multiple schools
    let schoolAverages = [];
    if (finalSchoolIds.length > 0) {
      const placeholders = finalSchoolIds.map(() => '?').join(',');
      let schoolQuery = `
        SELECT 
          CONCAT(a.assessment_period, ' ', a.year) as period,
          a.year,
          a.assessment_period,
          u.school_id,
          AVG(a.rit_score) as averageRITScore,
          COUNT(DISTINCT a.student_id) as studentCount
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.rit_score IS NOT NULL
          AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        AND u.school_id IN (${placeholders})
      `;
      const schoolParams = [...finalSchoolIds.map(id => parseInt(id))];
      if (!allSubjects) {
        schoolQuery = schoolQuery.replace('WHERE a.rit_score', 'WHERE a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') AND a.rit_score');
        schoolParams.unshift(...finalSubjectIds.map(id => parseInt(id)));
      }
      
      if (finalGradeIds.length > 0) {
        const gradePlaceholders = finalGradeIds.map(() => '?').join(',');
        schoolQuery += ` AND u.grade_id IN (${gradePlaceholders})`;
        schoolParams.push(...finalGradeIds.map(id => parseInt(id)));
      }
      
      schoolQuery += `
        GROUP BY u.school_id, a.assessment_period, a.year
        ORDER BY u.school_id, a.year ASC, 
          CASE a.assessment_period 
            WHEN 'BOY' THEN 1 
            WHEN 'EOY' THEN 2 
          END ASC
      `;
      
      const schoolResults = await executeQuery(schoolQuery, schoolParams);
      
      console.log('[Backend] School query results:', JSON.stringify(schoolResults.slice(0, 2), null, 2));
      console.log('[Backend] finalSchoolIds:', finalSchoolIds);
      
      // Always include schoolId when schools are selected (even for single school, to allow frontend flexibility)
      // This allows frontend to render individual lines for each school
      schoolAverages = schoolResults.map(r => {
        const schoolId = r.school_id !== undefined && r.school_id !== null ? parseInt(r.school_id) : null;
        return {
          period: r.period,
          year: r.year,
          assessmentPeriod: r.assessment_period,
          schoolId: schoolId, // Always include schoolId when schools are filtered
          averageRITScore: parseFloat(r.averageRITScore),
          studentCount: r.studentCount
        };
      });
      
      console.log('[Backend] schoolAverages after mapping:', JSON.stringify(schoolAverages.slice(0, 2), null, 2));
    }

    // 3. Class averages (if gradeIds and schoolIds provided)
    let classAverages = [];
    if (finalGradeIds.length > 0 && finalSchoolIds.length > 0) {
      const schoolPlaceholders = finalSchoolIds.map(() => '?').join(',');
      const gradePlaceholders = finalGradeIds.map(() => '?').join(',');
      const subjectClause = allSubjects ? '' : 'AND a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') ';
      let classQuery = `
        SELECT 
          CONCAT(a.assessment_period, ' ', a.year) as period,
          a.year,
          a.assessment_period,
          AVG(a.rit_score) as averageRITScore,
          COUNT(DISTINCT a.student_id) as studentCount
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.rit_score IS NOT NULL
          AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id IN (${schoolPlaceholders})
        AND u.grade_id IN (${gradePlaceholders})
        GROUP BY a.assessment_period, a.year
        ORDER BY a.year ASC, 
          CASE a.assessment_period 
            WHEN 'BOY' THEN 1 
            WHEN 'EOY' THEN 2 
          END ASC
      `;
      const classParams = allSubjects
        ? [...finalSchoolIds.map(id => parseInt(id)), ...finalGradeIds.map(id => parseInt(id))]
        : [...finalSubjectIds.map(id => parseInt(id)), ...finalSchoolIds.map(id => parseInt(id)), ...finalGradeIds.map(id => parseInt(id))];
      classAverages = await executeQuery(classQuery, classParams);
    } else if (gradeId && schoolId) {
      const subjectClause = allSubjects ? '' : 'AND a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') ';
      const classParams = allSubjects ? [schoolId, gradeId] : [...finalSubjectIds.map(id => parseInt(id)), schoolId, gradeId];
      const classQuery = `
        SELECT 
          CONCAT(a.assessment_period, ' ', a.year) as period,
          a.year,
          a.assessment_period,
          AVG(a.rit_score) as averageRITScore,
          COUNT(DISTINCT a.student_id) as studentCount
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.rit_score IS NOT NULL
          AND (a.purpose IS NULL OR a.purpose = 'EXAM')
        ${subjectClause}
        AND u.school_id = ?
        AND u.grade_id = ?
        GROUP BY a.assessment_period, a.year
        ORDER BY a.year ASC, 
          CASE a.assessment_period 
            WHEN 'BOY' THEN 1 
            WHEN 'EOY' THEN 2 
          END ASC
      `;
      classAverages = await executeQuery(classQuery, classParams);
    }

    // 4. Student scores (only when studentIds explicitly provided — e.g. roster; keep list small)
    let studentScores = [];
    if (finalStudentIds.length > 0) {
      const studentPlaceholders = finalStudentIds.map(() => '?').join(',');
      if (allSubjects) {
        const studentQuery = `
          SELECT 
            CONCAT(assessment_period, ' ', year) as period,
            year,
            assessment_period,
            student_id,
            AVG(rit_score) as rit_score,
            MAX(date_taken) as date_taken
          FROM assessments
          WHERE student_id IN (${studentPlaceholders})
          AND rit_score IS NOT NULL
          AND (purpose IS NULL OR purpose = 'EXAM')
          GROUP BY student_id, year, assessment_period
          ORDER BY student_id, year ASC, 
            CASE assessment_period WHEN 'BOY' THEN 1 WHEN 'EOY' THEN 2 END ASC
        `;
        const studentResults = await executeQuery(studentQuery, finalStudentIds.map(id => parseInt(id)));
        studentScores = studentResults.map(score => {
          const sid = score.student_id !== undefined && score.student_id !== null ? parseInt(score.student_id) : null;
          return {
            period: score.period,
            year: score.year,
            assessmentPeriod: score.assessment_period,
            studentId: sid,
            ritScore: score.rit_score,
            dateTaken: score.date_taken
          };
        });
      } else {
        const studentQuery = `
          SELECT 
            CONCAT(assessment_period, ' ', year) as period,
            year,
            assessment_period,
            student_id,
            rit_score,
            date_taken
          FROM (
            SELECT 
              assessment_period,
              year,
              student_id,
              rit_score,
              date_taken,
              ROW_NUMBER() OVER (
                PARTITION BY student_id, year, assessment_period 
                ORDER BY date_taken DESC, id DESC
              ) as rn
            FROM assessments 
            WHERE student_id IN (${studentPlaceholders})
            AND subject_id IN (${finalSubjectIds.map(() => '?').join(',')})
            AND rit_score IS NOT NULL
          ) ranked
          WHERE rn = 1
          ORDER BY student_id, year ASC, 
            CASE assessment_period 
              WHEN 'BOY' THEN 1 
              WHEN 'EOY' THEN 2 
            END ASC
        `;
        const studentResults = await executeQuery(studentQuery, [
          ...finalStudentIds.map(id => parseInt(id)),
          ...finalSubjectIds.map(id => parseInt(id))
        ]);
        studentScores = studentResults.map(score => {
          const sid = score.student_id !== undefined && score.student_id !== null ? parseInt(score.student_id) : null;
          return {
            period: score.period,
            year: score.year,
            assessmentPeriod: score.assessment_period,
            studentId: sid,
            ritScore: score.rit_score,
            dateTaken: score.date_taken
          };
        });
      }
    } else if (studentId) {
      if (allSubjects) {
        const singleResults = await executeQuery(`
          SELECT 
            CONCAT(assessment_period, ' ', year) as period,
            year,
            assessment_period,
            AVG(rit_score) as rit_score,
            MAX(date_taken) as date_taken
          FROM assessments
          WHERE student_id = ? AND rit_score IS NOT NULL
          GROUP BY year, assessment_period
          ORDER BY year ASC, CASE assessment_period WHEN 'BOY' THEN 1 WHEN 'EOY' THEN 2 END ASC
        `, [studentId]);
        studentScores = singleResults.map(score => ({
          period: score.period,
          year: score.year,
          assessmentPeriod: score.assessment_period,
          studentId: parseInt(studentId),
          ritScore: score.rit_score,
          dateTaken: score.date_taken
        }));
      } else {
        const subjPlaceholders = finalSubjectIds.map(() => '?').join(',');
        const studentQuery = `
          SELECT 
            CONCAT(assessment_period, ' ', year) as period,
            year,
            assessment_period,
            rit_score,
            date_taken
          FROM (
            SELECT 
              assessment_period,
              year,
              rit_score,
              date_taken,
              ROW_NUMBER() OVER (
                PARTITION BY year, assessment_period 
                ORDER BY date_taken DESC, id DESC
              ) as rn
            FROM assessments 
            WHERE student_id = ? 
            AND subject_id IN (${subjPlaceholders})
            AND rit_score IS NOT NULL
          ) ranked
          WHERE rn = 1
          ORDER BY year ASC, 
            CASE assessment_period 
              WHEN 'BOY' THEN 1 
              WHEN 'EOY' THEN 2 
            END ASC
        `;
        const singleStudentResults = await executeQuery(studentQuery, [studentId, ...finalSubjectIds.map(id => parseInt(id))]);
        studentScores = singleStudentResults.map(score => ({
          period: score.period,
          year: score.year,
          assessmentPeriod: score.assessment_period,
          studentId: parseInt(studentId),
          ritScore: score.rit_score,
          dateTaken: score.date_taken
        }));
      }
    }

    // 5. Period distributions (for background areas) - use selected school(s) only, not district
    let periodDistributions = [];
    
    // Use school level if schools are selected, otherwise use district
    const useSchoolLevel = finalSchoolIds.length > 0;
    
    let distQuery = `
      SELECT 
        a.assessment_period,
        a.year,
        COUNT(*) as total_students,
        SUM(CASE WHEN rit_score BETWEEN 100 AND 150 THEN 1 ELSE 0 END) as red_count,
        SUM(CASE WHEN rit_score BETWEEN 151 AND 200 THEN 1 ELSE 0 END) as orange_count,
        SUM(CASE WHEN rit_score BETWEEN 201 AND 250 THEN 1 ELSE 0 END) as yellow_count,
        SUM(CASE WHEN rit_score BETWEEN 251 AND 300 THEN 1 ELSE 0 END) as green_count,
        SUM(CASE WHEN rit_score BETWEEN 301 AND 350 THEN 1 ELSE 0 END) as blue_count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
    `;
    const distParams = [];
    if (!allSubjects) {
      distQuery = distQuery.replace('WHERE a.rit_score', 'WHERE a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') AND a.rit_score');
      distParams.push(...finalSubjectIds.map(id => parseInt(id)));
    }
    
    if (useSchoolLevel) {
      // Use selected school(s) for distribution - this is the key fix
      const placeholders = finalSchoolIds.map(() => '?').join(',');
      distQuery += ` AND u.school_id IN (${placeholders})`;
      distParams.push(...finalSchoolIds.map(id => parseInt(id)));
      
      if (finalGradeIds.length > 0) {
        const gradePlaceholders = finalGradeIds.map(() => '?').join(',');
        distQuery += ` AND u.grade_id IN (${gradePlaceholders})`;
        distParams.push(...finalGradeIds.map(id => parseInt(id)));
      }
    } else if (finalGradeIds.length > 0) {
      // If only grades selected (no schools), use grade level
      const gradePlaceholders = finalGradeIds.map(() => '?').join(',');
      distQuery += ` AND u.grade_id IN (${gradePlaceholders})`;
      distParams.push(...finalGradeIds.map(id => parseInt(id)));
    }
    // If no schools or grades selected, use district level (default - no additional WHERE clause needed)
    
    distQuery += `
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `;
    
    const rawDistributions = await executeQuery(distQuery, distParams);
    
    // Calculate percentages
    periodDistributions = rawDistributions.map(period => ({
      period: `${period.assessment_period} ${period.year}`,
      year: period.year,
      assessmentPeriod: period.assessment_period,
      totalStudents: period.total_students,
      distributions: {
        red: period.total_students > 0 ? Math.round((period.red_count / period.total_students) * 100) : 0,
        orange: period.total_students > 0 ? Math.round((period.orange_count / period.total_students) * 100) : 0,
        yellow: period.total_students > 0 ? Math.round((period.yellow_count / period.total_students) * 100) : 0,
        green: period.total_students > 0 ? Math.round((period.green_count / period.total_students) * 100) : 0,
        blue: period.total_students > 0 ? Math.round((period.blue_count / period.total_students) * 100) : 0
      }
    }));

    // Get school and grade names if applicable
    let schoolName = null;
    let gradeName = null;
    if (finalSchoolIds.length === 1) {
      const schoolResult = await executeQuery('SELECT name FROM schools WHERE id = ?', [finalSchoolIds[0]]);
      schoolName = schoolResult.length > 0 ? schoolResult[0].name : null;
    } else if (schoolId) {
      // Legacy support
      const schoolResult = await executeQuery('SELECT name FROM schools WHERE id = ?', [schoolId]);
      schoolName = schoolResult.length > 0 ? schoolResult[0].name : null;
    }
    if (finalGradeIds.length === 1) {
      const gradeResult = await executeQuery('SELECT display_name FROM grades WHERE id = ?', [finalGradeIds[0]]);
      gradeName = gradeResult.length > 0 ? gradeResult[0].display_name : null;
    } else if (gradeId) {
      // Legacy support
      const gradeResult = await executeQuery('SELECT display_name FROM grades WHERE id = ?', [gradeId]);
      gradeName = gradeResult.length > 0 ? gradeResult[0].display_name : null;
    }

    // Debug: Log data before mapping
    console.log('[Backend] schoolAverages before mapping:', JSON.stringify(schoolAverages.slice(0, 2), null, 2));
    console.log('[Backend] studentScores before mapping:', JSON.stringify(studentScores.slice(0, 2), null, 2));
    
    // -------------------------------------------------------------------
    // Comparative helpers (used by Growth Metric "compare" mode UI)
    // -------------------------------------------------------------------
    // Latest year present in filtered growth data
    const yearsInData = [
      ...new Set(
        [...(districtAverages || []), ...(schoolAverages || []), ...(classAverages || [])]
          .map(r => Number(r.year))
          .filter(y => !isNaN(y))
      )
    ];
    const latestYear = yearsInData.length ? Math.max(...yearsInData) : null;

    // School name map for selected schools, or all schools that have growth data
    let schoolIdsInSeries = finalSchoolIds.length
      ? finalSchoolIds.map(id => parseInt(id))
      : [...new Set((schoolAverages || []).map(r => r.school_id).filter(Boolean).map(v => parseInt(v)))];
    let schoolNameMap = {};

    // When no schools selected: get per-school BOY/EOY for latest year so KPI cards can show real data
    let yoyGrowthBySchool = [];
    if (latestYear) {
      if (Array.isArray(schoolAverages) && schoolAverages.length > 0) {
        if (schoolIdsInSeries.length === 0) schoolIdsInSeries = [...new Set(schoolAverages.map(r => r.school_id).filter(Boolean).map(v => parseInt(v)))];
        if (schoolIdsInSeries.length > 0 && Object.keys(schoolNameMap).length === 0) {
          const sr = await executeQuery(
            'SELECT id, name FROM schools WHERE id IN (' + schoolIdsInSeries.map(() => '?').join(',') + ')',
            schoolIdsInSeries
          );
          schoolNameMap = Object.fromEntries(sr.map(r => [Number(r.id), r.name || `School ${r.id}`]));
        }
        const bySchool = new Map();
        for (const r of schoolAverages) {
          const sid = r.school_id != null ? parseInt(r.school_id) : (r.schoolId != null ? parseInt(r.schoolId) : null);
          if (!sid || isNaN(sid)) continue;
          if (Number(r.year) !== latestYear) continue;
          const ap = String(r.assessment_period || r.assessmentPeriod || '').toUpperCase();
          if (ap !== 'BOY' && ap !== 'EOY') continue;
          if (!bySchool.has(sid)) bySchool.set(sid, {});
          bySchool.get(sid)[ap] = Math.round(Number(r.averageRITScore));
        }
        for (const sid of bySchool.keys()) {
          const rec = bySchool.get(sid) || {};
          const boy = rec.BOY != null ? Number(rec.BOY) : null;
          const eoy = rec.EOY != null ? Number(rec.EOY) : null;
          yoyGrowthBySchool.push({
            schoolId: sid,
            schoolName: schoolNameMap[sid] || `School ${sid}`,
            boyAvg: boy,
            eoyAvg: eoy,
            growth: boy != null && eoy != null ? eoy - boy : null
          });
        }
      } else if (finalSchoolIds.length === 0 && districtAverages && districtAverages.length > 0) {
        let allSchoolsQuery = `
          SELECT u.school_id, a.assessment_period, a.year, AVG(a.rit_score) as averageRITScore
          FROM assessments a
          JOIN users u ON a.student_id = u.id
          WHERE a.rit_score IS NOT NULL AND a.year = ?
          AND u.school_id IS NOT NULL
        `;
        const allSchoolsParams = [latestYear];
        if (!allSubjects) {
          allSchoolsQuery = allSchoolsQuery.replace('WHERE a.rit_score', 'WHERE a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') AND a.rit_score');
          allSchoolsParams.unshift(...finalSubjectIds.map(id => parseInt(id)));
        }
        if (finalGradeIds.length > 0) {
          allSchoolsQuery += ' AND u.grade_id IN (' + finalGradeIds.map(() => '?').join(',') + ')';
          allSchoolsParams.push(...finalGradeIds.map(id => parseInt(id)));
        }
        allSchoolsQuery += ` GROUP BY u.school_id, a.assessment_period, a.year`;
        const allSchoolsRows = await executeQuery(allSchoolsQuery, allSchoolsParams);
        const bySchool = new Map();
        for (const r of allSchoolsRows) {
          const sid = r.school_id != null ? parseInt(r.school_id) : null;
          if (!sid || isNaN(sid)) continue;
          const ap = String(r.assessment_period || '').toUpperCase();
          if (ap !== 'BOY' && ap !== 'EOY') continue;
          if (!bySchool.has(sid)) bySchool.set(sid, {});
          bySchool.get(sid)[ap] = Math.round(Number(r.averageRITScore));
        }
        schoolIdsInSeries = [...bySchool.keys()];
        if (schoolIdsInSeries.length > 0) {
          const sr = await executeQuery(
            'SELECT id, name FROM schools WHERE id IN (' + schoolIdsInSeries.map(() => '?').join(',') + ')',
            schoolIdsInSeries
          );
          schoolNameMap = Object.fromEntries(sr.map(r => [Number(r.id), r.name || `School ${r.id}`]));
        }
        for (const sid of bySchool.keys()) {
          const rec = bySchool.get(sid) || {};
          const boy = rec.BOY != null ? Number(rec.BOY) : null;
          const eoy = rec.EOY != null ? Number(rec.EOY) : null;
          yoyGrowthBySchool.push({
            schoolId: sid,
            schoolName: schoolNameMap[sid] || `School ${sid}`,
            boyAvg: boy,
            eoyAvg: eoy,
            growth: boy != null && eoy != null ? eoy - boy : null
          });
        }
      }
      yoyGrowthBySchool.sort((a, b) => String(a.schoolName).localeCompare(String(b.schoolName)));
    }
    if (schoolIdsInSeries.length > 0 && Object.keys(schoolNameMap).length === 0) {
      const sr = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + schoolIdsInSeries.map(() => '?').join(',') + ')',
        schoolIdsInSeries
      );
      schoolNameMap = Object.fromEntries(sr.map(r => [Number(r.id), r.name || `School ${r.id}`]));
    }

    // District YoY growth (latest year BOY → EOY) for KPI card
    let districtGrowth = null;
    if (latestYear && districtAverages && districtAverages.length > 0) {
      const boyRow = districtAverages.find(r => Number(r.year) === latestYear && String(r.assessment_period || r.assessmentPeriod || '').toUpperCase() === 'BOY');
      const eoyRow = districtAverages.find(r => Number(r.year) === latestYear && String(r.assessment_period || r.assessmentPeriod || '').toUpperCase() === 'EOY');
      if (boyRow && eoyRow) {
        const boyAvg = boyRow.averageRITScore != null ? Math.round(Number(boyRow.averageRITScore)) : null;
        const eoyAvg = eoyRow.averageRITScore != null ? Math.round(Number(eoyRow.averageRITScore)) : null;
        if (boyAvg != null && eoyAvg != null) districtGrowth = eoyAvg - boyAvg;
      }
    }

    // Band shift per school for latestYear (BOY vs EOY distribution)
    const bandShiftBySchool = (() => {
      if (!latestYear || schoolIdsInSeries.length === 0) return [];
      // Query distribution by school for the filtered subset (subject + schools + optional grades)
      const placeholders = schoolIdsInSeries.map(() => '?').join(',');
      let q = `
        SELECT 
          u.school_id,
          a.assessment_period,
          a.year,
          COUNT(*) as total_students,
          SUM(CASE WHEN rit_score BETWEEN 100 AND 150 THEN 1 ELSE 0 END) as red_count,
          SUM(CASE WHEN rit_score BETWEEN 151 AND 200 THEN 1 ELSE 0 END) as orange_count,
          SUM(CASE WHEN rit_score BETWEEN 201 AND 250 THEN 1 ELSE 0 END) as yellow_count,
          SUM(CASE WHEN rit_score BETWEEN 251 AND 300 THEN 1 ELSE 0 END) as green_count,
          SUM(CASE WHEN rit_score BETWEEN 301 AND 350 THEN 1 ELSE 0 END) as blue_count
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.rit_score IS NOT NULL
          AND a.year = ?
          AND u.school_id IN (${placeholders})
      `;
      const params = [latestYear, ...schoolIdsInSeries];
      if (!allSubjects) {
        q = q.replace('WHERE a.rit_score', 'WHERE a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') AND a.rit_score');
        params.unshift(...finalSubjectIds.map(id => parseInt(id)));
      }
      if (finalGradeIds.length > 0) {
        const gp = finalGradeIds.map(() => '?').join(',');
        q += ` AND u.grade_id IN (${gp})`;
        params.push(...finalGradeIds.map(id => parseInt(id)));
      }
      q += `
        GROUP BY u.school_id, a.assessment_period, a.year
        ORDER BY u.school_id,
          CASE a.assessment_period WHEN 'BOY' THEN 1 WHEN 'EOY' THEN 2 ELSE 99 END
      `;
      return executeQuery(q, params).then((rows) => {
        const bySchool = new Map();
        for (const r of rows) {
          const sid = r.school_id != null ? parseInt(r.school_id) : null;
          if (!sid || isNaN(sid)) continue;
          const ap = String(r.assessment_period || '').toUpperCase();
          if (!bySchool.has(sid)) bySchool.set(sid, { schoolId: sid, schoolName: schoolNameMap[sid] || `School ${sid}` });
          const total = Number(r.total_students || 0) || 1;
          const dist = {
            red: total > 0 ? Math.round((Number(r.red_count || 0) / total) * 100) : 0,
            orange: total > 0 ? Math.round((Number(r.orange_count || 0) / total) * 100) : 0,
            yellow: total > 0 ? Math.round((Number(r.yellow_count || 0) / total) * 100) : 0,
            green: total > 0 ? Math.round((Number(r.green_count || 0) / total) * 100) : 0,
            blue: total > 0 ? Math.round((Number(r.blue_count || 0) / total) * 100) : 0,
          };
          bySchool.get(sid)[ap === 'BOY' ? 'boy' : 'eoy'] = dist;
        }
        const out = [...bySchool.values()];
        out.sort((a, b) => String(a.schoolName).localeCompare(String(b.schoolName)));
        return out;
      });
    })();

    // Grade × school BOY/EOY summary for the latestYear (used by compare table + grade bars)
    const gradeComparisonPromise = (async () => {
      if (!latestYear) return [];
      // Only compute when compare-like selections exist
      if (finalSchoolIds.length === 0 && finalGradeIds.length === 0) return [];
      const schoolClause = finalSchoolIds.length
        ? `AND u.school_id IN (${finalSchoolIds.map(() => '?').join(',')})`
        : '';
      const gradeClause = finalGradeIds.length
        ? `AND u.grade_id IN (${finalGradeIds.map(() => '?').join(',')})`
        : '';
      const subjectClause = allSubjects ? '' : 'AND a.subject_id IN (' + finalSubjectIds.map(() => '?').join(',') + ') ';
      const params = [
        ...(allSubjects ? [] : finalSubjectIds.map(id => parseInt(id))),
        latestYear,
        ...(finalSchoolIds.length ? finalSchoolIds.map(id => parseInt(id)) : []),
        ...(finalGradeIds.length ? finalGradeIds.map(id => parseInt(id)) : []),
      ];
      const rows = await executeQuery(
        `
          SELECT 
            u.grade_id,
            g.display_name as grade_name,
            g.grade_level,
            u.school_id,
            a.assessment_period,
            AVG(a.rit_score) as avg_score,
            COUNT(DISTINCT a.student_id) as student_count
          FROM assessments a
          JOIN users u ON a.student_id = u.id
          LEFT JOIN grades g ON u.grade_id = g.id
          WHERE a.rit_score IS NOT NULL
            ${subjectClause}
            AND a.year = ?
            ${schoolClause}
            ${gradeClause}
            AND a.assessment_period IN ('BOY','EOY')
          GROUP BY u.grade_id, g.display_name, g.grade_level, u.school_id, a.assessment_period
        `,
        params
      );
      const gradeIds = [...new Set(rows.map(r => r.grade_id).filter(Boolean).map(v => parseInt(v)))];
      const schoolIds = [...new Set(rows.map(r => r.school_id).filter(Boolean).map(v => parseInt(v)))];
      let gradeNameMap = {};
      if (gradeIds.length) {
        const gr = await executeQuery(
          'SELECT id, display_name, grade_level FROM grades WHERE id IN (' + gradeIds.map(() => '?').join(',') + ')',
          gradeIds
        );
        gradeNameMap = Object.fromEntries(gr.map(r => [Number(r.id), { name: r.display_name || `Grade ${r.id}`, level: r.grade_level }]));
      }
      // Ensure schoolNameMap has needed entries
      if (schoolIds.length) {
        const missing = schoolIds.filter(sid => schoolNameMap[sid] == null);
        if (missing.length) {
          const sr = await executeQuery(
            'SELECT id, name FROM schools WHERE id IN (' + missing.map(() => '?').join(',') + ')',
            missing
          );
          for (const r of sr) schoolNameMap[Number(r.id)] = r.name || `School ${r.id}`;
        }
      }
      const byGrade = new Map();
      for (const r of rows) {
        const gid = r.grade_id != null ? parseInt(r.grade_id) : null;
        const sid = r.school_id != null ? parseInt(r.school_id) : null;
        if (!gid || !sid) continue;
        if (!byGrade.has(gid)) {
          const meta = gradeNameMap[gid] || { name: r.grade_name || `Grade ${gid}`, level: r.grade_level };
          byGrade.set(gid, { gradeId: gid, gradeName: meta.name, gradeLevel: meta.level ?? null, bySchool: [] });
        }
        const ap = String(r.assessment_period || '').toUpperCase();
        const rec = byGrade.get(gid);
        let sRec = rec.bySchool.find(x => x.schoolId === sid);
        if (!sRec) {
          sRec = { schoolId: sid, schoolName: schoolNameMap[sid] || `School ${sid}`, boyAvg: null, eoyAvg: null, growth: null, studentCount: 0 };
          rec.bySchool.push(sRec);
        }
        const v = r.avg_score != null ? Math.round(Number(r.avg_score)) : null;
        if (ap === 'BOY') sRec.boyAvg = v;
        if (ap === 'EOY') sRec.eoyAvg = v;
        sRec.studentCount = Math.max(Number(sRec.studentCount || 0), Number(r.student_count || 0));
        if (sRec.boyAvg != null && sRec.eoyAvg != null) sRec.growth = sRec.eoyAvg - sRec.boyAvg;
      }
      const out = [...byGrade.values()];
      out.sort((a, b) => (Number(a.gradeLevel ?? 999) - Number(b.gradeLevel ?? 999)) || String(a.gradeName).localeCompare(String(b.gradeName)));
      for (const g of out) g.bySchool.sort((a, b) => String(a.schoolName).localeCompare(String(b.schoolName)));
      return out;
    })();

    // Map studentScores for response - preserve studentId
    // Note: studentScores already has the correct structure from the query mapping (line 304-316)
    // So we just need to ensure studentId is included in the response
    const mappedStudentScores = studentScores.map(score => {
      // The score object already has the correct structure from the previous mapping
      // Just ensure all fields are present, especially studentId
      return {
        period: score.period,
        year: score.year,
        assessmentPeriod: score.assessmentPeriod,
        ritScore: score.ritScore,
        dateTaken: score.dateTaken,
        // CRITICAL: Include studentId if it exists
        ...(score.studentId !== undefined && score.studentId !== null ? { studentId: score.studentId } : {})
      };
    });
    
    console.log('[Backend] studentScores after mapping:', JSON.stringify(mappedStudentScores.slice(0, 2), null, 2));
    
    const bandShiftBySchoolResolved = await bandShiftBySchool;
    const gradeComparisons = await gradeComparisonPromise;
    res.json({
      subjectName,
      schoolName: schoolName || null,
      gradeName: gradeName || null,
      studentScores: mappedStudentScores,
      classAverages: classAverages.map(avg => ({
        period: avg.period,
        year: avg.year,
        assessmentPeriod: avg.assessment_period,
        averageRITScore: Math.round(avg.averageRITScore),
        studentCount: avg.studentCount
      })),
      schoolAverages: schoolAverages.map(avg => {
        // Ensure schoolId is included - check both schoolId and school_id
        // Convert to number if it's a string
        let schoolId = null;
        if (avg.schoolId !== undefined && avg.schoolId !== null) {
          schoolId = typeof avg.schoolId === 'number' ? avg.schoolId : parseInt(avg.schoolId);
        } else if (avg.school_id !== undefined && avg.school_id !== null) {
          schoolId = typeof avg.school_id === 'number' ? avg.school_id : parseInt(avg.school_id);
        }
        
        // Only include schoolId if it's a valid number (not NaN)
        const result = {
          period: avg.period,
          year: avg.year,
          assessmentPeriod: avg.assessment_period,
          averageRITScore: Math.round(avg.averageRITScore),
          studentCount: avg.studentCount
        };
        
        // Only add schoolId if it's valid
        if (schoolId !== null && !isNaN(schoolId)) {
          result.schoolId = schoolId;
        }
        
        return result;
      }),
      districtAverages: districtAverages.map(avg => ({
        period: avg.period,
        year: avg.year,
        assessmentPeriod: avg.assessment_period,
        averageRITScore: Math.round(avg.averageRITScore),
        studentCount: avg.studentCount
      })),
      periodDistributions: periodDistributions || [],
      comparisons: {
        latestYear,
        yoyGrowthBySchool,
        districtGrowth,
        bandShiftBySchool: bandShiftBySchoolResolved || [],
        gradeComparisons: gradeComparisons || []
      },
      totalAssessments: studentScores.length
    });

  } catch (error) {
    console.error('Error fetching growth data:', error);
    res.status(500).json({
      error: 'Failed to fetch growth data',
      code: 'FETCH_GROWTH_ERROR'
    });
  }
};

// Get student growth data
export const getStudentGrowth = async (req, res) => {
  try {
    const { studentId, subjectId } = req.params;
    
    // Get student's school and grade information
    const studentInfo = await executeQuery(`
      SELECT u.school_id, u.grade_id, s.name as school_name, g.name as grade_name
      FROM users u
      JOIN schools s ON u.school_id = s.id
      JOIN grades g ON u.grade_id = g.id
      WHERE u.id = ?
    `, [studentId]);

    if (studentInfo.length === 0) {
      return res.status(404).json({
        error: 'Student information not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const { school_id, grade_id, school_name, grade_name } = studentInfo[0];
    
    // Get subject name
    const subjectResult = await executeQuery('SELECT name FROM subjects WHERE id = ?', [subjectId]);
    if (subjectResult.length === 0) {
      return res.status(404).json({
        error: 'Subject not found',
        code: 'SUBJECT_NOT_FOUND'
      });
    }
    const subjectName = subjectResult[0].name;

    // Get all assessments for this student and subject (student's Growth Metric progression)
    // Use window function to get only the latest assessment for each year+season combination
    const studentScores = await executeQuery(`
      SELECT 
        CONCAT(assessment_period, ' ', year) as period,
        year,
        assessment_period,
        rit_score,
        date_taken
      FROM (
        SELECT 
          assessment_period,
          year,
          rit_score,
          date_taken,
          ROW_NUMBER() OVER (
            PARTITION BY year, assessment_period 
            ORDER BY date_taken DESC, id DESC
          ) as rn
        FROM assessments 
        WHERE student_id = ? 
        AND subject_id = ? 
        AND rit_score IS NOT NULL
      ) ranked
      WHERE rn = 1
      ORDER BY year ASC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [studentId, subjectId]);

    // Get class averages for each period (filtered by school and grade)
    const classAverages = await executeQuery(`
      SELECT 
        CONCAT(a.assessment_period, ' ', a.year) as period,
        a.year,
        a.assessment_period,
        AVG(a.rit_score) as averageRITScore,
        COUNT(DISTINCT a.student_id) as studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? 
      AND a.rit_score IS NOT NULL
      AND u.school_id = ?
      AND u.grade_id = ?
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [subjectId, school_id, grade_id]);

    // Get district averages for each period (filtered by grade only, across all schools)
    const districtAverages = await executeQuery(`
      SELECT 
        CONCAT(a.assessment_period, ' ', a.year) as period,
        a.year,
        a.assessment_period,
        AVG(a.rit_score) as averageRITScore,
        COUNT(DISTINCT a.student_id) as studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? 
      AND a.rit_score IS NOT NULL
      AND u.grade_id = ?
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [subjectId, grade_id]);

    // Calculate student distribution by period and Growth Metric score ranges
    const periodDistributions = await executeQuery(`
      SELECT 
        a.assessment_period,
        a.year,
        COUNT(*) as total_students,
        SUM(CASE WHEN rit_score BETWEEN 100 AND 150 THEN 1 ELSE 0 END) as red_count,
        SUM(CASE WHEN rit_score BETWEEN 151 AND 200 THEN 1 ELSE 0 END) as orange_count,
        SUM(CASE WHEN rit_score BETWEEN 201 AND 250 THEN 1 ELSE 0 END) as yellow_count,
        SUM(CASE WHEN rit_score BETWEEN 251 AND 300 THEN 1 ELSE 0 END) as green_count,
        SUM(CASE WHEN rit_score BETWEEN 301 AND 350 THEN 1 ELSE 0 END) as blue_count
       FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? 
      AND a.rit_score IS NOT NULL
      AND u.school_id = ?
      AND u.grade_id = ?
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year ASC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END ASC
    `, [subjectId, school_id, grade_id]);

    // Calculate percentages for each period
    const formattedDistributions = periodDistributions.map(period => ({
      period: `${period.assessment_period} ${period.year}`,
      year: period.year,
      assessmentPeriod: period.assessment_period,
      totalStudents: period.total_students,
      distributions: {
        red: Math.round((period.red_count / period.total_students) * 100),
        orange: Math.round((period.orange_count / period.total_students) * 100),
        yellow: Math.round((period.yellow_count / period.total_students) * 100),
        green: Math.round((period.green_count / period.total_students) * 100),
        blue: Math.round((period.blue_count / period.total_students) * 100)
      }
    }));

    res.json({
      subjectName,
      schoolName: school_name,
      gradeName: grade_name,
      studentScores: studentScores.map(score => ({
        period: score.period,
        year: score.year,
        assessmentPeriod: score.assessment_period,
        ritScore: score.rit_score,
        dateTaken: score.date_taken
      })),
      classAverages: classAverages.map(avg => ({
        period: avg.period,
        year: avg.year,
        assessmentPeriod: avg.assessment_period,
        averageRITScore: Math.round(avg.averageRITScore),
        studentCount: avg.studentCount
      })),
      districtAverages: districtAverages.map(avg => ({
        period: avg.period,
        year: avg.year,
        assessmentPeriod: avg.assessment_period,
        averageRITScore: Math.round(avg.averageRITScore),
        studentCount: avg.studentCount
      })),
      periodDistributions: formattedDistributions,
      totalAssessments: studentScores.length
    });

  } catch (error) {
    console.error('Error fetching student growth:', error);
    res.status(500).json({
      error: 'Failed to fetch student growth data',
      code: 'FETCH_GROWTH_ERROR'
    });
  }
};

// Get admin statistics
export const getAdminStats = async (req, res) => {
  try {
    // Some deployments may have partial schema migrations.
    // Keep core dashboard stats working even if optional analytics tables/columns are missing.
    const safeExecuteQuery = async (query, params = [], fallback = []) => {
      try {
        return await executeQuery(query, params);
      } catch (err) {
        console.warn('Optional stats query failed, using fallback:', err?.message || err);
        return fallback;
      }
    };

    // Get total questions
    const totalQuestionsResult = await executeQuery('SELECT COUNT(*) as count FROM questions');
    const totalQuestions = totalQuestionsResult[0].count;

    // Get total students
    const totalStudentsResult = await executeQuery("SELECT COUNT(*) as count FROM users WHERE role = 'student'");
    const totalStudents = totalStudentsResult[0].count;

    // Get total assessments
    const totalAssessmentsResult = await executeQuery('SELECT COUNT(*) as count FROM assessments WHERE rit_score IS NOT NULL');
    const totalAssessments = totalAssessmentsResult[0].count;

    // Get total schools
    const totalSchoolsResult = await executeQuery('SELECT COUNT(*) as count FROM schools');
    const totalSchools = totalSchoolsResult[0].count;

    // Calculate month-over-month trends
    // Compare current total vs total at end of last month
    const now = new Date();
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    // Questions trend - compare total now vs total at end of last month
    const questionsNow = totalQuestions;
    const questionsLastMonth = await executeQuery(
      'SELECT COUNT(*) as count FROM questions WHERE created_at <= ?',
      [lastMonthEnd]
    );
    const questionsLastMonthCount = questionsLastMonth[0]?.count || 0;
    const questionsTrend = questionsLastMonthCount > 0 
      ? ((questionsNow - questionsLastMonthCount) / questionsLastMonthCount) * 100 
      : (questionsNow > 0 ? 100 : 0);

    // Students trend - compare total now vs total at end of last month
    const studentsNow = totalStudents;
    const studentsLastMonth = await executeQuery(
      "SELECT COUNT(*) as count FROM users WHERE role = 'student' AND created_at <= ?",
      [lastMonthEnd]
    );
    const studentsLastMonthCount = studentsLastMonth[0]?.count || 0;
    const studentsTrend = studentsLastMonthCount > 0 
      ? ((studentsNow - studentsLastMonthCount) / studentsLastMonthCount) * 100 
      : (studentsNow > 0 ? 100 : 0);

    // Assessments trend - compare total now vs total at end of last month
    const assessmentsNow = totalAssessments;
    const assessmentsLastMonth = await executeQuery(
      'SELECT COUNT(*) as count FROM assessments WHERE rit_score IS NOT NULL AND date_taken <= ?',
      [lastMonthEnd]
    );
    const assessmentsLastMonthCount = assessmentsLastMonth[0]?.count || 0;
    const assessmentsTrend = assessmentsLastMonthCount > 0 
      ? ((assessmentsNow - assessmentsLastMonthCount) / assessmentsLastMonthCount) * 100 
      : (assessmentsNow > 0 ? 100 : 0);

    // Schools trend - compare total now vs total at end of last month
    const schoolsNow = totalSchools;
    const schoolsLastMonth = await executeQuery(
      'SELECT COUNT(*) as count FROM schools WHERE created_at <= ?',
      [lastMonthEnd]
    );
    const schoolsLastMonthCount = schoolsLastMonth[0]?.count || 0;
    const schoolsTrend = schoolsLastMonthCount > 0 
      ? ((schoolsNow - schoolsLastMonthCount) / schoolsLastMonthCount) * 100 
      : (schoolsNow > 0 ? 100 : 0);

    // Get difficulty distribution
    // Count all questions, including those outside the standard range (100-350)
    const difficultyDistribution = await executeQuery(`
      SELECT 
        CASE 
          WHEN difficulty_level BETWEEN 100 AND 150 THEN '100-150'
          WHEN difficulty_level BETWEEN 151 AND 200 THEN '151-200'
          WHEN difficulty_level BETWEEN 201 AND 250 THEN '201-250'
          WHEN difficulty_level BETWEEN 251 AND 300 THEN '251-300'
          WHEN difficulty_level BETWEEN 301 AND 350 THEN '301-350'
          WHEN difficulty_level IS NULL OR difficulty_level < 100 OR difficulty_level > 350 THEN 'Other'
          ELSE 'Other'
        END as difficulty_range,
        COUNT(*) as count
      FROM questions 
      GROUP BY 
        CASE 
          WHEN difficulty_level BETWEEN 100 AND 150 THEN '100-150'
          WHEN difficulty_level BETWEEN 151 AND 200 THEN '151-200'
          WHEN difficulty_level BETWEEN 201 AND 250 THEN '201-250'
          WHEN difficulty_level BETWEEN 251 AND 300 THEN '251-300'
          WHEN difficulty_level BETWEEN 301 AND 350 THEN '301-350'
          WHEN difficulty_level IS NULL OR difficulty_level < 100 OR difficulty_level > 350 THEN 'Other'
          ELSE 'Other'
        END
      ORDER BY 
        CASE 
          WHEN difficulty_range = '100-150' THEN 1
          WHEN difficulty_range = '151-200' THEN 2
          WHEN difficulty_range = '201-250' THEN 3
          WHEN difficulty_range = '251-300' THEN 4
          WHEN difficulty_range = '301-350' THEN 5
          ELSE 6
        END
    `);

    // Get subject distribution (questions)
    const subjectDistribution = await executeQuery(`
      SELECT 
        s.id,
        s.name,
        COUNT(q.id) as question_count
      FROM subjects s
      LEFT JOIN questions q ON s.id = q.subject_id
      GROUP BY s.id, s.name
      ORDER BY s.name
    `);

    // Get subject-wise assessment counts (total assessments per subject)
    const subjectAssessmentCounts = await executeQuery(`
      SELECT 
        s.id,
        s.name,
        COUNT(a.id) as assessment_count
      FROM subjects s
      LEFT JOIN assessments a ON s.id = a.subject_id
      GROUP BY s.id, s.name
      ORDER BY s.name
    `);

    // Get performance by grade (average RIT score as percentage)
    const gradePerformance = await executeQuery(`
      SELECT 
        g.id,
        g.display_name,
        g.grade_level,
        COALESCE(AVG(a.rit_score), 0) as average_rit_score,
        COUNT(DISTINCT a.id) as assessment_count,
        COUNT(DISTINCT u.id) as student_count
      FROM grades g
      LEFT JOIN users u ON g.id = u.grade_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      WHERE g.is_active = 1
      GROUP BY g.id, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `);

    // Calculate performance percentage (normalize RIT scores to 0-100 scale)
    // Assuming RIT scores range from 100-350, we'll normalize to percentage
    const gradePerformanceWithPercentage = gradePerformance.map((grade) => {
      const avgRit = grade.average_rit_score || 0;
      // Normalize RIT score (100-350 range) to percentage (0-100)
      // If no assessments, return 0
      let percentage = 0;
      if (avgRit > 0) {
        // Normalize: (rit - 100) / (350 - 100) * 100
        percentage = Math.max(0, Math.min(100, ((avgRit - 100) / 250) * 100));
      }
      return {
        id: grade.id,
        display_name: grade.display_name,
        grade_level: grade.grade_level,
        average_rit_score: avgRit,
        performance_percentage: Math.round(percentage),
        assessment_count: grade.assessment_count,
        student_count: grade.student_count
      };
    });

    // Get DOK distribution (questions by DOK level)
    // Count all questions, including those without DOK level (NULL = "Not Set")
    const dokDistribution = await safeExecuteQuery(`
      SELECT 
        CASE 
          WHEN dok_level IS NULL THEN 0
          WHEN dok_level = 1 THEN 1
          WHEN dok_level = 2 THEN 2
          WHEN dok_level = 3 THEN 3
          WHEN dok_level = 4 THEN 4
          ELSE 0
        END as dok_level,
        COUNT(*) as count
      FROM questions 
      GROUP BY 
        CASE 
          WHEN dok_level IS NULL THEN 0
          WHEN dok_level = 1 THEN 1
          WHEN dok_level = 2 THEN 2
          WHEN dok_level = 3 THEN 3
          WHEN dok_level = 4 THEN 4
          ELSE 0
        END
      ORDER BY dok_level
    `, [], []);

    // Format DOK distribution with labels - ensure all levels are represented
    const dokLevels = [0, 1, 2, 3, 4];
    const dokMap = new Map(dokDistribution.map(item => [item.dok_level, item.count]));
    
    const dokDistributionFormatted = dokLevels.map((dokLevel) => {
      const count = dokMap.get(dokLevel) || 0;
      let label = 'Not Set';
      if (dokLevel === 1) label = 'DOK 1 (Recall)';
      else if (dokLevel === 2) label = 'DOK 2 (Skill/Concept)';
      else if (dokLevel === 3) label = 'DOK 3 (Strategic Thinking)';
      else if (dokLevel === 4) label = 'DOK 4 (Extended Thinking)';
      
      return {
        dok_level: dokLevel,
        label: label,
        count: count
      };
    });

    // Get Competency distribution (questions by competency)
    // Count distinct questions per competency (a question can be linked to multiple competencies)
    // Join with questions table to ensure we're only counting existing questions
    const competencyDistribution = await safeExecuteQuery(`
      SELECT 
        c.id,
        c.code,
        c.name,
        q.subject_id AS subjectId,
        s.name AS subjectName,
        COUNT(DISTINCT qc.question_id) as question_count
      FROM competencies c
      INNER JOIN questions_competencies qc ON c.id = qc.competency_id
      INNER JOIN questions q ON qc.question_id = q.id
      INNER JOIN subjects s ON q.subject_id = s.id
      GROUP BY c.id, c.code, c.name, q.subject_id, s.name
      HAVING question_count > 0
      ORDER BY question_count DESC, c.name ASC
      LIMIT 100
    `, [], []);

    // Format competency distribution - ensure question_count is a number
    const competencyDistributionFormatted = competencyDistribution.map((item) => ({
      id: parseInt(item.id, 10),
      code: item.code || '',
      name: item.name || 'Unnamed Competency',
      subjectId: item.subjectId != null ? parseInt(item.subjectId, 10) : null,
      subjectName: item.subjectName || null,
      question_count: parseInt(item.question_count, 10) || 0
    }));

    // Get Lexile distribution (questions by Lexile ranges)
    // Lexile is stored on questions; range here is 0-2000 (as per validation on creation)
    const lexileDistribution = await safeExecuteQuery(`
      SELECT 
        CASE
          WHEN q.lexile IS NULL THEN 'Not Set'
          WHEN q.lexile BETWEEN 0 AND 200 THEN '0-200'
          WHEN q.lexile BETWEEN 201 AND 400 THEN '201-400'
          WHEN q.lexile BETWEEN 401 AND 600 THEN '401-600'
          WHEN q.lexile BETWEEN 601 AND 800 THEN '601-800'
          WHEN q.lexile BETWEEN 801 AND 1000 THEN '801-1000'
          WHEN q.lexile BETWEEN 1001 AND 1200 THEN '1001-1200'
          WHEN q.lexile BETWEEN 1201 AND 1400 THEN '1201-1400'
          WHEN q.lexile BETWEEN 1401 AND 1600 THEN '1401-1600'
          WHEN q.lexile BETWEEN 1601 AND 1800 THEN '1601-1800'
          WHEN q.lexile BETWEEN 1801 AND 2000 THEN '1801-2000'
          ELSE 'Other'
        END AS lexile_range,
        COUNT(*) AS count
      FROM questions q
      JOIN subjects s ON s.id = q.subject_id
      WHERE
        LOWER(s.name) LIKE '%english%'
        OR LOWER(s.name) LIKE '%ela%'
        OR LOWER(s.name) LIKE '%reading%'
        OR LOWER(s.name) LIKE '%language%'
      GROUP BY lexile_range
      ORDER BY 
        CASE
          WHEN lexile_range = 'Not Set' THEN 0
          WHEN lexile_range = '0-200' THEN 1
          WHEN lexile_range = '201-400' THEN 2
          WHEN lexile_range = '401-600' THEN 3
          WHEN lexile_range = '601-800' THEN 4
          WHEN lexile_range = '801-1000' THEN 5
          WHEN lexile_range = '1001-1200' THEN 6
          WHEN lexile_range = '1201-1400' THEN 7
          WHEN lexile_range = '1401-1600' THEN 8
          WHEN lexile_range = '1601-1800' THEN 9
          WHEN lexile_range = '1801-2000' THEN 10
          ELSE 11
        END
    `, [], []);

    const lexileDistributionFormatted = lexileDistribution.map((item) => ({
      lexile_range: item.lexile_range || 'Other',
      count: parseInt(item.count, 10) || 0
    }));

    // Ensure all count values are properly formatted as integers
    const formattedDifficultyDistribution = difficultyDistribution.map((item) => ({
      difficulty_range: item.difficulty_range || 'Other',
      count: parseInt(item.count, 10) || 0
    }));

    const formattedSubjectDistribution = subjectDistribution.map((item) => ({
      id: parseInt(item.id, 10),
      name: item.name || 'Unknown',
      question_count: parseInt(item.question_count, 10) || 0
    }));

    res.json({
      totalQuestions: parseInt(totalQuestions, 10) || 0,
      totalStudents: parseInt(totalStudents, 10) || 0,
      totalAssessments: parseInt(totalAssessments, 10) || 0,
      totalSchools: parseInt(totalSchools, 10) || 0,
      difficultyDistribution: formattedDifficultyDistribution,
      subjectDistribution: formattedSubjectDistribution,
      subjectAssessmentCounts: subjectAssessmentCounts?.map((item) => ({
        id: parseInt(item.id, 10),
        name: item.name || 'Unknown',
        assessment_count: parseInt(item.assessment_count, 10) || 0
      })) || [],
      gradePerformance: gradePerformanceWithPercentage,
      dokDistribution: dokDistributionFormatted,
      competencyDistribution: competencyDistributionFormatted,
      lexileDistribution: lexileDistributionFormatted,
      trends: {
        questions: {
          percentage: Math.round(questionsTrend * 10) / 10,
          direction: questionsTrend >= 0 ? 'up' : 'down'
        },
        students: {
          percentage: Math.round(studentsTrend * 10) / 10,
          direction: studentsTrend >= 0 ? 'up' : 'down'
        },
        assessments: {
          percentage: Math.round(assessmentsTrend * 10) / 10,
          direction: assessmentsTrend >= 0 ? 'up' : 'down'
        },
        schools: {
          percentage: Math.round(schoolsTrend * 10) / 10,
          direction: schoolsTrend >= 0 ? 'up' : 'down'
        }
      }
    });

  } catch (error) {
    console.error('Error fetching admin stats:', error);
    res.status(500).json({
      error: 'Failed to fetch admin statistics',
      code: 'FETCH_STATS_ERROR'
    });
  }
};

// Get top performing students
export const getTopPerformers = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 5;
    
    if (isNaN(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({
        error: 'Invalid limit parameter',
        code: 'INVALID_LIMIT'
      });
    }

    // Get top performing students - simplified approach
    // First get students with their max scores, then get assessment details separately
    // Embed limit directly in query (safe after validation - it's a validated integer)
    const studentsWithMaxScores = await executeQuery(`
      SELECT 
        u.id as student_id,
        u.username,
        u.first_name,
        u.last_name,
        s.name as school_name,
        g.display_name as grade_name,
        MAX(a.rit_score) as highest_score
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE a.rit_score IS NOT NULL
      AND u.role = 'student'
      GROUP BY u.id, u.username, u.first_name, u.last_name, s.name, g.display_name
      ORDER BY MAX(a.rit_score) DESC
      LIMIT ${limit}
    `);

    // For each student, get their best assessment details
    const topPerformers = await Promise.all(
      studentsWithMaxScores.map(async (student) => {
        const assessmentDetails = await executeQuery(`
          SELECT 
            sub.name as subject_name,
            a.date_taken
          FROM assessments a
          LEFT JOIN subjects sub ON a.subject_id = sub.id
          WHERE a.student_id = ?
          AND a.rit_score = ?
          ORDER BY a.date_taken DESC
          LIMIT 1
        `, [student.student_id, student.highest_score]);

        const details = assessmentDetails[0] || {};
        return {
          ...student,
          subject_name: details.subject_name || 'Unknown Subject',
          date_taken: details.date_taken
        };
      })
    );

    // Format the response
    const formatted = topPerformers.map((performer) => ({
      studentId: performer.student_id,
      studentName: `${performer.first_name || ''} ${performer.last_name || ''}`.trim() || performer.username,
      schoolName: performer.school_name || 'Unknown School',
      gradeName: performer.grade_name || 'Unknown Grade',
      highestScore: performer.highest_score,
      subjectName: performer.subject_name || 'Unknown Subject',
      dateTaken: performer.date_taken || null
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching top performers:', error);
    res.status(500).json({
      error: 'Failed to fetch top performers',
      code: 'FETCH_TOP_PERFORMERS_ERROR'
    });
  }
};

// Get top performing schools
export const getTopPerformingSchools = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 10;
    
    if (isNaN(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({
        error: 'Invalid limit parameter',
        code: 'INVALID_LIMIT'
      });
    }

    // Get schools with their average performance and student count
    const topSchools = await executeQuery(`
      SELECT 
        s.id as school_id,
        s.name as school_name,
        st.name as school_type,
        COUNT(DISTINCT u.id) as student_count,
        COUNT(DISTINCT a.id) as assessment_count,
        COALESCE(AVG(a.rit_score), 0) as average_score,
        COALESCE(MAX(a.rit_score), 0) as highest_score
      FROM schools s
      LEFT JOIN school_types st ON s.school_type_id = st.id
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      GROUP BY s.id, s.name, st.name
      HAVING COUNT(DISTINCT a.id) > 0
      ORDER BY average_score DESC, student_count DESC
      LIMIT ${limit}
    `);

    // Format the response
    const formatted = topSchools.map((school) => ({
      schoolId: school.school_id,
      schoolName: school.school_name,
      schoolType: school.school_type || 'Unknown',
      studentCount: school.student_count,
      assessmentCount: school.assessment_count,
      averageScore: Math.round(school.average_score * 10) / 10,
      highestScore: school.highest_score,
      performancePercentage: Math.round(((school.average_score - 100) / 250) * 100) // Normalize RIT score (100-350) to percentage
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching top performing schools:', error);
    res.status(500).json({
      error: 'Failed to fetch top performing schools',
      code: 'FETCH_TOP_SCHOOLS_ERROR'
    });
  }
};

// Get school comparison data
export const getSchoolComparison = async (req, res) => {
  try {
    // Get all schools with comprehensive metrics
    const schoolsData = await executeQuery(`
      SELECT 
        s.id as school_id,
        s.name as school_name,
        st.name as school_type,
        COUNT(DISTINCT u.id) as total_students,
        COUNT(DISTINCT CASE WHEN a.id IS NOT NULL THEN u.id END) as students_with_assessments,
        COUNT(DISTINCT a.id) as total_assessments,
        COALESCE(AVG(a.rit_score), 0) as average_score,
        COALESCE(MAX(a.rit_score), 0) as highest_score,
        COALESCE(MIN(a.rit_score), 0) as lowest_score
      FROM schools s
      LEFT JOIN school_types st ON s.school_type_id = st.id
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      GROUP BY s.id, s.name, st.name
      ORDER BY s.name
    `);

    // Calculate completion percentage and format data
    const formattedData = schoolsData.map((school) => {
      const completionPercentage = school.total_students > 0 
        ? Math.round((school.students_with_assessments / school.total_students) * 100)
        : 0;
      
      const performancePercentage = school.average_score > 0
        ? Math.round(((school.average_score - 100) / 250) * 100)
        : 0;

      return {
        schoolId: school.school_id,
        schoolName: school.school_name,
        schoolType: school.school_type || 'Unknown',
        totalStudents: school.total_students,
        studentsWithAssessments: school.students_with_assessments,
        totalAssessments: school.total_assessments,
        averageScore: Math.round(school.average_score * 10) / 10,
        highestScore: school.highest_score,
        lowestScore: school.lowest_score,
        completionPercentage,
        performancePercentage
      };
    });

    // Sort by average score to get rankings
    const sortedByPerformance = [...formattedData].sort((a, b) => b.averageScore - a.averageScore);
    
    // Get top 5 and bottom 5
    const top5 = sortedByPerformance.slice(0, 5);
    const bottom5 = sortedByPerformance.slice(-5).reverse();

    res.json({
      allSchools: formattedData,
      top5,
      bottom5,
      summary: {
        totalSchools: formattedData.length,
        totalStudents: formattedData.reduce((sum, s) => sum + s.totalStudents, 0),
        totalAssessments: formattedData.reduce((sum, s) => sum + s.totalAssessments, 0),
        averageCompletion: Math.round(
          formattedData.reduce((sum, s) => sum + s.completionPercentage, 0) / formattedData.length
        )
      }
    });
  } catch (error) {
    console.error('Error fetching school comparison:', error);
    res.status(500).json({
      error: 'Failed to fetch school comparison data',
      code: 'FETCH_SCHOOL_COMPARISON_ERROR'
    });
  }
};

// Get distribution data for pie charts
export const getDistributionData = async (req, res) => {
  try {
    // Get school type distribution
    const schoolTypeDistribution = await executeQuery(`
      SELECT 
        COALESCE(st.name, 'Unknown') as type,
        COUNT(*) as count
      FROM schools s
      LEFT JOIN school_types st ON s.school_type_id = st.id
      GROUP BY COALESCE(st.name, 'Unknown')
      ORDER BY count DESC
    `);

    // Get student distribution by grade
    const studentGradeDistribution = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level,
        COUNT(u.id) as student_count
      FROM grades g
      LEFT JOIN users u ON g.grade_id = u.grade_id AND u.role = 'student'
      GROUP BY g.id, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `);

    // Get student distribution by school type
    const studentSchoolTypeDistribution = await executeQuery(`
      SELECT 
        COALESCE(st.name, 'Unknown') as type,
        COUNT(u.id) as student_count
      FROM schools s
      LEFT JOIN school_types st ON s.school_type_id = st.id
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      GROUP BY COALESCE(st.name, 'Unknown')
      ORDER BY student_count DESC
    `);

    res.json({
      schoolTypeDistribution: schoolTypeDistribution.map(item => ({
        type: item.type,
        count: item.count,
        percentage: 0 // Will be calculated on frontend
      })),
      studentGradeDistribution: studentGradeDistribution.map(item => ({
        gradeId: item.grade_id,
        gradeName: item.grade_name,
        gradeLevel: item.grade_level,
        studentCount: item.student_count,
        percentage: 0 // Will be calculated on frontend
      })),
      studentSchoolTypeDistribution: studentSchoolTypeDistribution.map(item => ({
        type: item.type,
        studentCount: item.student_count,
        percentage: 0 // Will be calculated on frontend
      }))
    });
  } catch (error) {
    console.error('Error fetching distribution data:', error);
    res.status(500).json({
      error: 'Failed to fetch distribution data',
      code: 'FETCH_DISTRIBUTION_ERROR'
    });
  }
};

// Get grade-wise performance data
export const getGradeWisePerformance = async (req, res) => {
  try {
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId, 10) : null;
    
    // Build the WHERE clause based on schoolId
    const schoolFilter = schoolId ? 'AND u.school_id = ?' : '';
    const params = schoolId ? [schoolId] : [];

    // Get grade-wise performance across all schools or specific school
    const gradePerformance = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level,
        COUNT(DISTINCT u.id) as total_students,
        COUNT(DISTINCT a.id) as total_assessments,
        COALESCE(AVG(a.rit_score), 0) as average_score,
        COALESCE(MAX(a.rit_score), 0) as highest_score,
        COALESCE(MIN(CASE WHEN a.rit_score > 0 THEN a.rit_score END), 0) as lowest_score,
        COUNT(DISTINCT CASE WHEN a.rit_score >= 250 THEN a.id END) as high_performers,
        COUNT(DISTINCT CASE WHEN a.rit_score < 200 THEN a.id END) as low_performers
      FROM grades g
      LEFT JOIN users u ON g.id = u.grade_id AND u.role = 'student' ${schoolFilter}
      LEFT JOIN assessments a ON u.id = a.student_id AND a.rit_score IS NOT NULL
      GROUP BY g.id, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `, params);

    // Calculate performance metrics
    const formattedData = gradePerformance.map((grade) => {
      const performancePercentage = grade.average_score > 0
        ? Math.round(((grade.average_score - 100) / 250) * 100)
        : 0;
      
      const assessmentRate = grade.total_students > 0
        ? Math.round((grade.total_assessments / grade.total_students) * 100)
        : 0;

      return {
        grade: grade.grade_level || grade.grade_id, // Use grade_level as grade number
        gradeName: grade.grade_name,
        gradeLevel: grade.grade_level,
        studentCount: grade.total_students,
        totalAssessments: grade.total_assessments,
        averageScore: Math.round(grade.average_score * 10) / 10,
        highestScore: grade.highest_score,
        lowestScore: grade.lowest_score,
        performancePercentage,
        assessmentRate,
        highPerformers: grade.high_performers,
        lowPerformers: grade.low_performers
      };
    });

    // Filter out grades with no data for statistics calculation
    const gradesWithData = formattedData.filter(g => g.totalAssessments > 0);

    // Find highest and lowest performing grades (only from grades with data)
    const sortedByPerformance = [...gradesWithData].sort((a, b) => b.averageScore - a.averageScore);
    const highestPerformingGrade = sortedByPerformance[0] || null;
    const lowestPerformingGrade = sortedByPerformance[sortedByPerformance.length - 1] || null;

    // Calculate overall statistics
    const totalStudents = formattedData.reduce((sum, g) => sum + g.studentCount, 0);
    const totalAssessments = formattedData.reduce((sum, g) => sum + g.totalAssessments, 0);
    const overallAverage = gradesWithData.length > 0
      ? Math.round((gradesWithData.reduce((sum, g) => sum + g.averageScore, 0) / gradesWithData.length) * 10) / 10
      : 0;

    res.json({
      grades: formattedData, // Return ALL grades, including those without data
      highestPerformingGrade,
      lowestPerformingGrade,
      overallAverage,
      summary: {
        totalGrades: formattedData.length,
        gradesWithData: gradesWithData.length,
        totalStudents,
        totalAssessments,
        overallAverage
      }
    });
  } catch (error) {
    console.error('Error fetching grade-wise performance:', error);
    res.status(500).json({
      error: 'Failed to fetch grade-wise performance',
      code: 'FETCH_GRADE_PERFORMANCE_ERROR'
    });
  }
};

// Get assessment completion by grade
export const getAssessmentCompletionByGrade = async (req, res) => {
  try {
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId, 10) : null;
    
    // Build the WHERE clause based on schoolId
    const schoolFilter = schoolId ? 'AND u.school_id = ?' : '';
    const params = schoolId ? [schoolId] : [];

    // Get assessment completion data by grade
    // Using assessments table to track completion
    const gradeData = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level,
        COUNT(DISTINCT u.id) as student_count,
        COUNT(DISTINCT a.id) as total_assigned,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as total_completed,
        COUNT(DISTINCT CASE WHEN a.id IS NOT NULL THEN a.student_id END) as total_attended,
        COUNT(DISTINCT CASE WHEN a.id IS NULL THEN u.id END) as total_not_attended
      FROM grades g
      LEFT JOIN users u ON g.id = u.grade_id AND u.role = 'student' ${schoolFilter}
      LEFT JOIN assessments a ON u.id = a.student_id
      GROUP BY g.id, g.display_name, g.grade_level
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `, params);

    // Format the data
    const formattedData = gradeData.map((grade) => {
      const completionRate = grade.total_assigned > 0
        ? Math.round((grade.total_completed / grade.total_assigned) * 100)
        : 0;

      return {
        grade: grade.grade_level || grade.grade_id,
        gradeName: grade.grade_name,
        totalAssigned: grade.total_assigned,
        totalCompleted: grade.total_completed,
        totalAttended: grade.total_attended,
        totalNotAttended: grade.total_not_attended,
        studentCount: grade.student_count,
        completionRate
      };
    });

    // Calculate summary statistics
    const summary = {
      totalAssigned: formattedData.reduce((sum, g) => sum + g.totalAssigned, 0),
      totalCompleted: formattedData.reduce((sum, g) => sum + g.totalCompleted, 0),
      totalAttended: formattedData.reduce((sum, g) => sum + g.totalAttended, 0),
      totalNotAttended: formattedData.reduce((sum, g) => sum + g.totalNotAttended, 0),
      overallCompletionRate: 0
    };

    summary.overallCompletionRate = summary.totalAssigned > 0
      ? Math.round((summary.totalCompleted / summary.totalAssigned) * 100)
      : 0;

    res.json({
      grades: formattedData,
      summary
    });
  } catch (error) {
    console.error('Error fetching assessment completion by grade:', error);
    res.status(500).json({
      error: 'Failed to fetch assessment completion data',
      code: 'FETCH_ASSESSMENT_COMPLETION_ERROR',
      details: error.message
    });
  }
};

// Get completion rate by school type
export const getCompletionRateBySchoolType = async (req, res) => {
  try {
    // Get completion rate for each school grouped by school type
    const schoolData = await executeQuery(`
      SELECT 
        s.id as school_id,
        s.name as school_name,
        st.name as school_type,
        COUNT(DISTINCT a.id) as total_assigned,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as total_completed
      FROM schools s
      LEFT JOIN school_types st ON s.school_type_id = st.id
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id
      GROUP BY s.id, s.name, st.name
      ORDER BY st.name, s.name
    `);

    // Format and group by school type (dynamic: push into type-named buckets)
    const byType = {};
    schoolData.forEach((school) => {
      const completionRate = school.total_assigned > 0
        ? Math.round((school.total_completed / school.total_assigned) * 100)
        : 0;

      const schoolInfo = {
        schoolId: school.school_id,
        schoolName: school.school_name,
        schoolType: school.school_type,
        completionRate,
        totalAssigned: school.total_assigned,
        totalCompleted: school.total_completed
      };

      const type = school.school_type || 'Unknown';
      if (!byType[type]) byType[type] = [];
      byType[type].push(schoolInfo);
    });

    const international = byType['International'] || [];
    const national = byType['National'] || [];
    const nationalAndInternational = byType['National & International'] || [];

    res.json({
      international,
      national,
      nationalAndInternational
    });
  } catch (error) {
    console.error('Error fetching completion rate by school type:', error);
    res.status(500).json({
      error: 'Failed to fetch completion rate data',
      code: 'FETCH_COMPLETION_RATE_ERROR',
      details: error.message
    });
  }
};

// Get monthly trend data
export const getMonthlyTrends = async (req, res) => {
  try {
    const months = parseInt(req.query.months, 10) || 6; // Default to last 6 months
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId, 10) : null;
    
    if (isNaN(months) || months < 1 || months > 24) {
      return res.status(400).json({
        error: 'Invalid months parameter',
        code: 'INVALID_MONTHS'
      });
    }

    // Build the WHERE clause based on schoolId
    const schoolFilter = schoolId ? 'AND u.school_id = ?' : '';
    const params = schoolId ? [schoolId] : [];

    // Get monthly assessment growth
    const monthlyAssessments = await executeQuery(`
      SELECT 
        DATE_FORMAT(a.date_taken, '%Y-%m') as month,
        COUNT(DISTINCT a.id) as assessment_count,
        COUNT(DISTINCT a.student_id) as unique_students,
        COALESCE(AVG(a.rit_score), 0) as average_score
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
      AND a.date_taken >= DATE_SUB(CURDATE(), INTERVAL ${months} MONTH)
      ${schoolFilter}
      GROUP BY DATE_FORMAT(a.date_taken, '%Y-%m')
      ORDER BY month ASC
    `, params);

    // Get monthly student participation (unique students who took assessments)
    const monthlyParticipation = await executeQuery(`
      SELECT 
        DATE_FORMAT(a.date_taken, '%Y-%m') as month,
        COUNT(DISTINCT a.student_id) as active_students
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
      AND a.date_taken >= DATE_SUB(CURDATE(), INTERVAL ${months} MONTH)
      ${schoolFilter}
      GROUP BY DATE_FORMAT(a.date_taken, '%Y-%m')
      ORDER BY month ASC
    `, params);

    // Get total students for participation rate calculation
    const totalStudentsQuery = schoolId
      ? 'SELECT COUNT(*) as total FROM users WHERE role = "student" AND school_id = ?'
      : 'SELECT COUNT(*) as total FROM users WHERE role = "student"';
    const totalStudentsResult = await executeQuery(totalStudentsQuery, params);
    const totalStudents = totalStudentsResult[0]?.total || 0;

    // Format monthly data
    const monthlyData = monthlyAssessments.map((item) => {
      const participation = monthlyParticipation.find(p => p.month === item.month);
      const participationRate = totalStudents > 0
        ? Math.round((participation?.active_students || 0) / totalStudents * 100)
        : 0;

      return {
        month: item.month,
        monthLabel: new Date(item.month + '-01').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        assessmentCount: item.assessment_count,
        uniqueStudents: item.unique_students,
        averageScore: Math.round(item.average_score * 10) / 10,
        participationRate
      };
    });

    // Calculate growth percentages
    const calculateGrowth = (current, previous) => {
      if (!previous || previous === 0) return 0;
      return Math.round(((current - previous) / previous) * 100);
    };

    const latestMonth = monthlyData[monthlyData.length - 1];
    const previousMonth = monthlyData[monthlyData.length - 2];

    const assessmentGrowth = previousMonth 
      ? calculateGrowth(latestMonth?.assessmentCount || 0, previousMonth.assessmentCount)
      : 0;
    
    const scoreGrowth = previousMonth
      ? calculateGrowth(latestMonth?.averageScore || 0, previousMonth.averageScore)
      : 0;
    
    const participationGrowth = previousMonth
      ? calculateGrowth(latestMonth?.participationRate || 0, previousMonth.participationRate)
      : 0;

    res.json({
      monthlyData,
      summary: {
        totalMonths: monthlyData.length,
        latestMonth: latestMonth?.monthLabel || 'N/A',
        totalAssessments: monthlyData.reduce((sum, m) => sum + m.assessmentCount, 0),
        averageScore: monthlyData.length > 0
          ? Math.round((monthlyData.reduce((sum, m) => sum + m.averageScore, 0) / monthlyData.length) * 10) / 10
          : 0,
        averageParticipation: monthlyData.length > 0
          ? Math.round(monthlyData.reduce((sum, m) => sum + m.participationRate, 0) / monthlyData.length)
          : 0
      },
      growth: {
        assessmentGrowth,
        scoreGrowth,
        participationGrowth
      }
    });
  } catch (error) {
    console.error('Error fetching monthly trends:', error);
    res.status(500).json({
      error: 'Failed to fetch monthly trends',
      code: 'FETCH_MONTHLY_TRENDS_ERROR'
    });
  }
};

// Create bulk questions
export const createBulkQuestions = async (req, res) => {
  try {
    const { questions } = req.body;
    const userId = req.user.id;

    const createdQuestions = [];

    for (const questionData of questions) {
      const { subjectId, questionText, options, correctOptionIndex, difficultyLevel } = questionData;

      // Convert options to array if it's a string
      let optionsArray = options;
      if (typeof options === 'string') {
        optionsArray = options.split(',').map(opt => opt.trim());
      }

      // Validate correct option index
      if (correctOptionIndex < 0 || correctOptionIndex >= optionsArray.length) {
        return res.status(400).json({
          error: `Invalid correct option index for question: ${questionText}`,
          code: 'INVALID_CORRECT_OPTION'
        });
      }

      // Check if subject exists
      const subjects = await executeQuery(
        'SELECT id FROM subjects WHERE id = ?',
        [subjectId]
      );

      if (subjects.length === 0) {
        return res.status(404).json({
          error: `Subject not found for question: ${questionText}`,
          code: 'SUBJECT_NOT_FOUND'
        });
      }

      // Insert question
      const result = await executeQuery(
        'INSERT INTO questions (subject_id, question_text, options, correct_option_index, difficulty_level, created_by) VALUES (?, ?, ?, ?, ?, ?)',
        [subjectId, questionText, JSON.stringify(optionsArray), correctOptionIndex, difficultyLevel, userId]
      );

      // Get created question
      const questions = await executeQuery(
        'SELECT id, subject_id, question_text, options, correct_option_index, difficulty_level, created_at FROM questions WHERE id = ?',
        [result.insertId]
      );

      const question = questions[0];
      if (typeof question.options === 'string') {
        try {
          question.options = JSON.parse(question.options);
        } catch (parseError) {
          console.error('Error parsing options JSON:', parseError);
          question.options = [];
        }
      }

      createdQuestions.push({
        id: question.id,
        subjectId: question.subject_id,
        questionText: question.question_text,
        options: question.options,
        correctOptionIndex: question.correct_option_index,
        difficultyLevel: question.difficulty_level,
        createdAt: question.created_at
      });
    }

    res.status(201).json({
      message: `Successfully created ${createdQuestions.length} questions`,
      questions: createdQuestions
    });

  } catch (error) {
    console.error('Error creating bulk questions:', error);
    res.status(500).json({
      error: 'Failed to create questions',
      code: 'CREATE_BULK_QUESTIONS_ERROR'
    });
  }
};

// Create new question
export const createQuestion = async (req, res) => {
  try {
    let { subjectId, gradeId, questionText, options, correctOptionIndex, difficultyLevel, dokLevel, standard, standardFocus, contentFocus, feedbackCorrect, feedbackIncorrect, competencies, questionType, correctAnswer, questionMetadata, expectedTimeSec, maxTimeSec, timeSource, status, lexile } = req.body;

    // Debug log for optional fields
    console.log('=== CREATE QUESTION - Optional Fields Received ===');
    console.log('standardFocus:', standardFocus, '(type:', typeof standardFocus, ')');
    console.log('contentFocus:', contentFocus, '(type:', typeof contentFocus, ')');
    console.log('feedbackCorrect:', feedbackCorrect, '(type:', typeof feedbackCorrect, ')');
    console.log('feedbackIncorrect:', feedbackIncorrect, '(type:', typeof feedbackIncorrect, ')');
    console.log('Full req.body keys:', Object.keys(req.body));
    console.log('==================================================');

    // Convert image placeholders to img tags in question text
    questionText = convertImagePlaceholders(questionText, req);

    // Default to MCQ if not specified
    const qType = questionType || 'MCQ';

    // Handle options format - convert string to array if needed
    let optionsArray = options;
    if (qType === 'MCQ' || qType === 'MultipleSelect') {
      if (typeof options === 'string') {
        optionsArray = options.split(',').map(option => option.trim());
      } else if (!Array.isArray(options)) {
        return res.status(400).json({
          error: 'Options must be an array or comma-separated string',
          code: 'INVALID_OPTIONS_FORMAT'
        });
      }

      // Validate correct option index for MCQ
      if (qType === 'MCQ') {
        if (correctOptionIndex < 0 || correctOptionIndex >= optionsArray.length) {
          return res.status(400).json({
            error: 'Invalid correct option index',
            code: 'INVALID_OPTION_INDEX'
          });
        }
      } else if (qType === 'MultipleSelect') {
        // For MultipleSelect, validate correctAnswer is a JSON array of indices
        if (!correctAnswer) {
          return res.status(400).json({
            error: 'For MultipleSelect questions, correctAnswer must be a JSON array of correct option indices',
            code: 'INVALID_MULTIPLE_SELECT_ANSWER'
          });
        }
        let correctIndices;
        try {
          correctIndices = JSON.parse(correctAnswer);
          if (!Array.isArray(correctIndices) || correctIndices.length === 0) {
            return res.status(400).json({
              error: 'correctAnswer must be a non-empty array of indices',
              code: 'INVALID_MULTIPLE_SELECT_ANSWER'
            });
          }
          // Validate all indices are within range
          for (const idx of correctIndices) {
            if (idx < 0 || idx >= optionsArray.length) {
              return res.status(400).json({
                error: `Invalid correct answer index: ${idx}`,
                code: 'INVALID_OPTION_INDEX'
              });
            }
          }
        } catch (e) {
          return res.status(400).json({
            error: 'correctAnswer must be a valid JSON array',
            code: 'INVALID_MULTIPLE_SELECT_ANSWER'
          });
        }
      }
    } else if (qType === 'TrueFalse') {
      // For True/False, options are always ['True', 'False']
      optionsArray = ['True', 'False'];
      
      // Normalize correctAnswer to lowercase for validation/storage
      if (correctAnswer != null && typeof correctAnswer === 'string') {
        const normalized = correctAnswer.trim().toLowerCase();
        if (normalized === 'true' || normalized === 'false') correctAnswer = normalized;
      }
      // Validate correctAnswer
      if (!correctAnswer || (correctAnswer !== 'true' && correctAnswer !== 'false')) {
        return res.status(400).json({
          error: 'For True/False questions, correctAnswer must be "true" or "false"',
          code: 'INVALID_TRUE_FALSE_ANSWER'
        });
      }
    } else if (qType === 'FillInBlank') {
      // For FillInBlank, validate questionMetadata contains blanks structure
      if (!questionMetadata) {
        return res.status(400).json({
          error: 'For FillInBlank questions, questionMetadata with blanks structure is required',
          code: 'MISSING_FILLINBLANK_METADATA'
        });
      }
      
      let metadata;
      try {
        metadata = typeof questionMetadata === 'string' ? JSON.parse(questionMetadata) : questionMetadata;
        if (!metadata.blanks || !Array.isArray(metadata.blanks) || metadata.blanks.length === 0) {
          return res.status(400).json({
            error: 'questionMetadata must contain a non-empty blanks array',
            code: 'INVALID_FILLINBLANK_METADATA'
          });
        }
        
        // Validate each blank has options and correctIndex
        for (let i = 0; i < metadata.blanks.length; i++) {
          const blank = metadata.blanks[i];
          if (!blank.options || !Array.isArray(blank.options) || blank.options.length < 2) {
            return res.status(400).json({
              error: `Blank ${i + 1} must have at least 2 options`,
              code: 'INVALID_BLANK_OPTIONS'
            });
          }
          if (blank.correctIndex === undefined || blank.correctIndex < 0 || blank.correctIndex >= blank.options.length) {
            return res.status(400).json({
              error: `Blank ${i + 1} must have a valid correctIndex`,
              code: 'INVALID_BLANK_CORRECT_INDEX'
            });
          }
        }
      } catch (e) {
        return res.status(400).json({
          error: 'questionMetadata must be valid JSON',
          code: 'INVALID_METADATA_JSON'
        });
      }
      
        // Options array is empty for FillInBlank (options are in metadata)
        optionsArray = [];
      } else if (qType === 'Matching') {
        // For Matching, validate questionMetadata contains matching structure
        if (!questionMetadata) {
          return res.status(400).json({
            error: 'For Matching questions, questionMetadata with leftItems, rightItems, and correctPairs is required',
            code: 'MISSING_MATCHING_METADATA'
          });
        }
        
        let metadata;
        try {
          metadata = typeof questionMetadata === 'string' ? JSON.parse(questionMetadata) : questionMetadata;
          if (!metadata.leftItems || !Array.isArray(metadata.leftItems) || metadata.leftItems.length < 2) {
            return res.status(400).json({
              error: 'questionMetadata must contain a leftItems array with at least 2 items',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          if (!metadata.rightItems || !Array.isArray(metadata.rightItems) || metadata.rightItems.length < 2) {
            return res.status(400).json({
              error: 'questionMetadata must contain a rightItems array with at least 2 items',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          if (!metadata.correctPairs || !Array.isArray(metadata.correctPairs) || metadata.correctPairs.length === 0) {
            return res.status(400).json({
              error: 'questionMetadata must contain a non-empty correctPairs array',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          
          // Validate correctPairs structure
          for (let i = 0; i < metadata.correctPairs.length; i++) {
            const pair = metadata.correctPairs[i];
            if (typeof pair.left !== 'number' || typeof pair.right !== 'number') {
              return res.status(400).json({
                error: `Correct pair ${i + 1} must have numeric left and right indices`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
            if (pair.left < 0 || pair.left >= metadata.leftItems.length) {
              return res.status(400).json({
                error: `Correct pair ${i + 1} has invalid left index`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
            if (pair.right < 0 || pair.right >= metadata.rightItems.length) {
              return res.status(400).json({
                error: `Correct pair ${i + 1} has invalid right index`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
          }
        } catch (e) {
          return res.status(400).json({
            error: 'questionMetadata must be valid JSON',
            code: 'INVALID_METADATA_JSON'
          });
        }
        
        // Options array is empty for Matching
        optionsArray = [];
      }

    // Validate difficulty level (Growth Metric Score) - required for all question types
    if (difficultyLevel < 100 || difficultyLevel > 350) {
      return res.status(400).json({
        error: 'Growth Metric Score (Difficulty level) must be between 100 and 350',
        code: 'INVALID_DIFFICULTY_LEVEL'
      });
    }

    // Validate DOK level
    // Required for ShortAnswer and Essay, optional for other types
    if (qType === 'ShortAnswer' || qType === 'Essay') {
      if (dokLevel === undefined || dokLevel === null || !Number.isInteger(dokLevel) || dokLevel < 1 || dokLevel > 4) {
        return res.status(400).json({
          error: 'DOK level is required and must be an integer between 1 and 4 for Short Answer and Essay questions',
          code: 'INVALID_DOK_LEVEL'
        });
      }
    } else if (dokLevel !== undefined && dokLevel !== null) {
      // If DOK is provided for other question types, validate it
      if (!Number.isInteger(dokLevel) || dokLevel < 1 || dokLevel > 4) {
        return res.status(400).json({
          error: 'DOK level must be an integer between 1 and 4 if provided',
          code: 'INVALID_DOK_LEVEL'
        });
      }
    }

    // Check if subject exists
    const subjects = await executeQuery(
      'SELECT id FROM subjects WHERE id = ?',
      [subjectId]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        error: 'Subject not found',
        code: 'SUBJECT_NOT_FOUND'
      });
    }

    // Check if grade exists
    const grades = await executeQuery(
      'SELECT id FROM grades WHERE id = ?',
      [gradeId]
    );

    if (grades.length === 0) {
      return res.status(404).json({
        error: 'Grade not found',
        code: 'GRADE_NOT_FOUND'
      });
    }

    // Prepare correct_option_index and correct_answer based on question type
    let finalCorrectOptionIndex = correctOptionIndex;
    let finalCorrectAnswer = null;

    if (qType === 'TrueFalse') {
      // For True/False: 0 = True, 1 = False
      finalCorrectOptionIndex = correctAnswer === 'true' ? 0 : 1;
      finalCorrectAnswer = correctAnswer;
    } else if (qType === 'MCQ') {
      finalCorrectOptionIndex = correctOptionIndex;
      finalCorrectAnswer = null; // MCQ uses correct_option_index
    } else if (qType === 'MultipleSelect') {
      // For MultipleSelect: store first index in correct_option_index for backward compatibility
      // Store all correct indices as JSON in correct_answer
      if (!correctAnswer) {
        return res.status(400).json({
          error: 'For MultipleSelect questions, correctAnswer is required',
          code: 'MISSING_MULTIPLE_SELECT_ANSWER'
        });
      }
      const correctIndices = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctIndices[0] || 0;
      finalCorrectAnswer = correctAnswer; // Already a JSON string from frontend
      
      // Debug logging
      console.log('MultipleSelect question creation:', {
        correctAnswer,
        correctIndices,
        finalCorrectOptionIndex,
        finalCorrectAnswer
      });
    } else if (qType === 'FillInBlank') {
      // For FillInBlank: store correct indices array in correct_answer
      // Store blanks structure in question_metadata
      if (!correctAnswer) {
        return res.status(400).json({
          error: 'For FillInBlank questions, correctAnswer (array of correct indices) is required',
          code: 'MISSING_FILLINBLANK_ANSWER'
        });
      }
      const correctIndices = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctIndices[0] || 0; // First blank's correct index for backward compatibility
      finalCorrectAnswer = correctAnswer; // JSON array of correct indices for each blank
    } else if (qType === 'Matching') {
      // For Matching: store correct pairs in correct_answer
      // Store matching structure in question_metadata
      if (!correctAnswer) {
        return res.status(400).json({
          error: 'For Matching questions, correctAnswer (array of correct pairs) is required',
          code: 'MISSING_MATCHING_ANSWER'
        });
      }
      const correctPairs = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctPairs[0]?.right || 0; // First pair's right index for backward compatibility
      finalCorrectAnswer = correctAnswer; // JSON array of correct pairs
    } else if (qType === 'ShortAnswer' || qType === 'Essay') {
      // For ShortAnswer and Essay, no automatic validation
      finalCorrectOptionIndex = 0; // Default for backward compatibility
      finalCorrectAnswer = null; // No correct answer (automatic grading by AI)
    }

    // Prepare questionMetadata for insertion
    let finalQuestionMetadata = null;
    if ((qType === 'FillInBlank' || qType === 'Matching' || qType === 'ShortAnswer' || qType === 'Essay') && questionMetadata) {
      finalQuestionMetadata = typeof questionMetadata === 'string' ? questionMetadata : JSON.stringify(questionMetadata);
    }

    // Duplicate check: same type, same grade, same question text, same options
    const duplicateCheck = await checkDuplicateQuestion(gradeId, qType, questionText, optionsArray, finalQuestionMetadata);
    if (duplicateCheck.duplicate) {
      return res.status(409).json({
        error: 'This question already exists.',
        code: 'QUESTION_DUPLICATE',
        existingId: duplicateCheck.existingId
      });
    }

    // Per-question expected time (mandatory); optional maxTimeSec, timeSource
    const expectedTime = expectedTimeSec !== undefined && expectedTimeSec !== null && Number(expectedTimeSec) >= 1
      ? Math.min(3600, Math.max(1, Number(expectedTimeSec)))
      : 30;
    const maxTime = maxTimeSec !== undefined && maxTimeSec !== null && Number(maxTimeSec) >= 1 ? Number(maxTimeSec) : null;
    // Keep original case for timeSource (AI, author, empirical)
    const timeSourceVal = timeSource && ['author', 'AI', 'empirical'].includes(String(timeSource)) ? String(timeSource) : null;

    // Insert question - set dok_level for all question types (required for ShortAnswer/Essay, optional for others)
    const finalDokLevel = dokLevel !== undefined && dokLevel !== null ? dokLevel : null;
    // Validate status - default to 'Draft' for AI-generated, 'Operational' for manual creation
    const validStatuses = ['Draft', 'Operational', 'Rejected', 'Retired'];
    const questionStatus = status && validStatuses.includes(status) ? status : (timeSourceVal === 'AI' ? 'Draft' : 'Operational');
    
    // Debug log before INSERT
    console.log('=== BEFORE INSERT - Values to Database ===');
    console.log('standard:', standard || null);
    console.log('standardFocus:', standardFocus || null);
    console.log('contentFocus:', contentFocus || null);
    console.log('feedbackCorrect:', feedbackCorrect || null);
    console.log('feedbackIncorrect:', feedbackIncorrect || null);
    console.log('==========================================');
    
    const lexileVal = lexile !== undefined && lexile !== null && lexile !== '' ? Math.min(2000, Math.max(0, parseInt(lexile, 10))) : null;
    const result = await executeQuery(
      'INSERT INTO questions (subject_id, grade_id, question_text, question_type, options, correct_option_index, correct_answer, question_metadata, difficulty_level, dok_level, standard, standard_focus, content_focus, feedback_correct, feedback_incorrect, created_by, expected_time_sec, max_time_sec, time_source, status, lexile) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [subjectId, gradeId, questionText, qType, JSON.stringify(optionsArray), finalCorrectOptionIndex, finalCorrectAnswer, finalQuestionMetadata, difficultyLevel, finalDokLevel, standard || null, standardFocus || null, contentFocus || null, feedbackCorrect || null, feedbackIncorrect || null, req.user.id, expectedTime, maxTime, timeSourceVal, questionStatus, lexileVal]
    );
    
    console.log('=== INSERT COMPLETED ===');
    console.log('New question ID:', result.insertId);
    console.log('========================');
    
    // Verify the inserted data
    if (qType === 'MultipleSelect') {
      const verifyQuestion = await executeQuery(
        'SELECT correct_option_index, correct_answer FROM questions WHERE id = ?',
        [result.insertId]
      );
      console.log('MultipleSelect question inserted:', verifyQuestion[0]);
    }

    // Insert competency relationships if provided
    if (competencies && Array.isArray(competencies) && competencies.length > 0) {
      // Filter out invalid competency IDs (0, null, undefined) and duplicates
      const validCompetencies = competencies
        .filter(comp => comp && comp.id && Number(comp.id) > 0)
        .map(comp => Number(comp.id));
      
      // Remove duplicates
      const uniqueCompetencyIds = [...new Set(validCompetencies)];
      
      for (const competencyId of uniqueCompetencyIds) {
        try {
          await executeQuery(
            'INSERT IGNORE INTO questions_competencies (question_id, competency_id, weight) VALUES (?, ?, ?)',
            [result.insertId, competencyId, 100]
          );
        } catch (err) {
          // Log but don't fail the entire question creation if competency insertion fails
          console.error(`Failed to insert competency ${competencyId} for question ${result.insertId}:`, err);
        }
      }
    }

    // Get the created question
    const questions = await executeQuery(
      'SELECT id, subject_id, grade_id, question_text, question_type, options, correct_option_index, correct_answer, question_metadata, difficulty_level, dok_level, standard, standard_focus, content_focus, feedback_correct, feedback_incorrect, created_at, expected_time_sec, max_time_sec, time_source, status, lexile FROM questions WHERE id = ?',
      [result.insertId]
    );

    const question = questions[0];
    if (typeof question.options === 'string') {
      try {
        question.options = JSON.parse(question.options);
      } catch (parseError) {
        console.error('Error parsing options JSON:', parseError);
        question.options = [];
      }
    }

    // Parse question_metadata if present
    let parsedMetadata = question.question_metadata;
    if (parsedMetadata && typeof parsedMetadata === 'string') {
      try {
        parsedMetadata = JSON.parse(parsedMetadata);
      } catch (e) {
        console.error('Error parsing question_metadata:', e);
        parsedMetadata = null;
      }
    }

    res.status(201).json({
      message: 'Question created successfully',
      question: {
        id: question.id,
        subjectId: question.subject_id,
        gradeId: question.grade_id,
        questionText: question.question_text,
        questionType: question.question_type,
        options: question.options,
        correctOptionIndex: question.correct_option_index,
        correctAnswer: question.correct_answer,
        questionMetadata: parsedMetadata,
        difficultyLevel: question.difficulty_level,
        dokLevel: question.dok_level,
        standard: question.standard,
        standardFocus: question.standard_focus,
        contentFocus: question.content_focus,
        feedbackCorrect: question.feedback_correct,
        feedbackIncorrect: question.feedback_incorrect,
        status: question.status || 'Operational',
        createdAt: question.created_at,
        expectedTimeSec: question.expected_time_sec ?? 30,
        maxTimeSec: question.max_time_sec ?? undefined,
        lexile: question.lexile != null ? question.lexile : undefined,
        timeSource: question.time_source ?? undefined
      }
    });

  } catch (error) {
    console.error('Error creating question:', error);
    res.status(500).json({
      error: 'Failed to create question',
      code: 'CREATE_QUESTION_ERROR'
    });
  }
};

// Get single question by ID
export const getQuestionById = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if question exists
    const questions = await executeQuery(`
      SELECT 
        q.id,
        q.subject_id,
        q.grade_id,
        q.question_text,
        q.question_type,
        q.options,
        q.correct_option_index,
        q.correct_answer,
        q.question_metadata,
        q.difficulty_level,
        q.dok_level,
        q.standard,
        q.standard_focus,
        q.content_focus,
        q.feedback_correct,
        q.feedback_incorrect,
        q.status,
        q.created_at,
        q.expected_time_sec,
        q.max_time_sec,
        q.time_source,
        q.lexile,
        q.alignment_checked_at,
        q.alignment_status,
        q.alignment_reason,
        q.alignment_suggested_difficulty,
        q.alignment_suggested_dok,
        q.alignment_suggested_lexile,
        q.alignment_suggested_grade_id,
        u.username as created_by_username,
        g.display_name as grade_name,
        g_suggested.display_name as alignment_suggested_grade_name
      FROM questions q
      LEFT JOIN users u ON q.created_by = u.id
      LEFT JOIN grades g ON q.grade_id = g.id
      LEFT JOIN grades g_suggested ON q.alignment_suggested_grade_id = g_suggested.id
      WHERE q.id = ?
    `, [id]);

    if (questions.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    const question = questions[0];
    
    // Parse options JSON
    let parsedOptions = question.options;
    if (typeof question.options === 'string') {
      try {
        parsedOptions = JSON.parse(question.options);
      } catch (parseError) {
        console.error('Error parsing options JSON:', parseError);
        parsedOptions = [];
      }
    }

    // Get competency relationships
    const competencyRelationships = await executeQuery(`
      SELECT 
        c.id,
        c.code,
        c.name,
        qc.weight
      FROM questions_competencies qc
      JOIN competencies c ON qc.competency_id = c.id
      WHERE qc.question_id = ?
      ORDER BY qc.weight DESC
    `, [id]);

    // For True/False questions, set correctAnswer from correct_answer field
    let correctAnswer = question.correct_answer;
    if (question.question_type === 'TrueFalse' && !correctAnswer) {
      // Fallback: derive from correct_option_index (0 = True, 1 = False)
      correctAnswer = question.correct_option_index === 0 ? 'true' : 'false';
    } else if (question.question_type === 'MultipleSelect') {
      // For MultipleSelect, correctAnswer should already be a JSON string
      // If not, fallback to single index
      if (!correctAnswer) {
        correctAnswer = JSON.stringify([question.correct_option_index]);
      }
    }

    // Parse question_metadata if present
    let parsedMetadata = question.question_metadata;
    if (parsedMetadata && typeof parsedMetadata === 'string') {
      try {
        parsedMetadata = JSON.parse(parsedMetadata);
      } catch (e) {
        console.error('Error parsing question_metadata:', e);
        parsedMetadata = null;
      }
    }

    res.json({
      id: question.id,
      subjectId: question.subject_id,
      gradeId: question.grade_id,
      questionText: question.question_text,
      questionType: question.question_type || 'MCQ',
      options: parsedOptions,
      correctOptionIndex: question.correct_option_index,
      correctAnswer: correctAnswer,
      questionMetadata: parsedMetadata,
      difficultyLevel: question.difficulty_level,
      dokLevel: question.dok_level,
      standard: question.standard,
      standardFocus: question.standard_focus,
      contentFocus: question.content_focus,
      feedbackCorrect: question.feedback_correct,
      feedbackIncorrect: question.feedback_incorrect,
      status: question.status,
      competencies: competencyRelationships,
      createdAt: question.created_at,
      createdByUsername: question.created_by_username,
      gradeName: question.grade_name,
      expectedTimeSec: question.expected_time_sec ?? 30,
      maxTimeSec: question.max_time_sec ?? undefined,
      timeSource: question.time_source ?? undefined,
      lexile: question.lexile != null ? question.lexile : undefined,
      alignmentCheckedAt: question.alignment_checked_at ?? undefined,
      alignmentStatus: question.alignment_status ?? undefined,
      alignmentReason: question.alignment_reason ?? undefined,
      alignmentSuggestedDifficulty: question.alignment_suggested_difficulty ?? undefined,
      alignmentSuggestedDok: question.alignment_suggested_dok ?? undefined,
      alignmentSuggestedLexile: question.alignment_suggested_lexile ?? undefined,
      alignmentSuggestedGradeId: question.alignment_suggested_grade_id ?? undefined,
      alignmentSuggestedGradeName: question.alignment_suggested_grade_name ?? undefined
    });

  } catch (error) {
    console.error('Error fetching question:', error);
    res.status(500).json({
      error: 'Failed to fetch question',
      code: 'FETCH_QUESTION_ERROR'
    });
  }
};

const ALIGNMENT_BATCH_MAX = 50;

// Batch check question alignment (grade/difficulty/DOK and Lexile for English)
export const checkAlignmentBatch = async (req, res) => {
  try {
    const { questionIds } = req.body || {};
    if (!Array.isArray(questionIds) || questionIds.length === 0) {
      return res.status(400).json({
        error: 'questionIds must be a non-empty array',
        code: 'INVALID_INPUT'
      });
    }
    if (questionIds.length > ALIGNMENT_BATCH_MAX) {
      return res.status(400).json({
        error: `Maximum ${ALIGNMENT_BATCH_MAX} questions per request. Please chunk your request.`,
        code: 'BATCH_LIMIT_EXCEEDED'
      });
    }

    const ids = questionIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0);
    if (ids.length === 0) {
      return res.status(400).json({
        error: 'No valid question IDs provided',
        code: 'INVALID_INPUT'
      });
    }

    const placeholders = ids.map(() => '?').join(',');
    const rows = await executeQuery(`
      SELECT 
        q.id,
        q.question_text,
        q.question_type,
        q.options,
        q.difficulty_level,
        q.dok_level,
        s.name as subject_name,
        g.display_name as grade_name
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      JOIN grades g ON q.grade_id = g.id
      WHERE q.id IN (${placeholders})
      ORDER BY FIELD(q.id, ${placeholders})
    `, [...ids, ...ids]);

    if (rows.length === 0) {
      return res.json({ results: [], updated: 0 });
    }

    const questionsForAI = rows.map(r => {
      let options = r.options;
      if (typeof options === 'string') {
        try {
          options = JSON.parse(options);
        } catch (e) {
          options = [];
        }
      }
      return {
        id: r.id,
        questionText: r.question_text,
        questionType: r.question_type || 'MCQ',
        options: Array.isArray(options) ? options : [],
        gradeName: r.grade_name || 'Unknown',
        difficultyLevel: r.difficulty_level,
        dokLevel: r.dok_level,
        subjectName: r.subject_name || ''
      };
    });

    const { results } = await checkQuestionAlignmentBatch(questionsForAI);

    const now = new Date();
    const statusMap = { aligned: 'aligned', warning: 'warning', misaligned: 'misaligned' };
    const outputResults = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const r = results[i] || {};
      const status = statusMap[r.severity] || (r.aligned ? 'aligned' : 'misaligned');
      let suggestedGradeId = null;
      if (r.suggestedGrade && typeof r.suggestedGrade === 'string') {
        const gradeRows = await executeQuery('SELECT id FROM grades WHERE display_name = ?', [r.suggestedGrade.trim()]);
        if (gradeRows.length > 0) suggestedGradeId = gradeRows[0].id;
      }
      await executeQuery(`
        UPDATE questions SET
          alignment_checked_at = ?,
          alignment_status = ?,
          alignment_reason = ?,
          alignment_suggested_difficulty = ?,
          alignment_suggested_dok = ?,
          alignment_suggested_lexile = ?,
          alignment_suggested_grade_id = ?,
          status = IF(? = 'misaligned', 'Draft', status)
        WHERE id = ?
      `, [
        now,
        status,
        r.reason || null,
        r.suggestedDifficulty ?? null,
        r.suggestedDok ?? null,
        r.suggestedLexile ?? null,
        suggestedGradeId,
        status,
        row.id
      ]);
      outputResults.push({
        questionId: row.id,
        alignmentStatus: status,
        alignmentReason: r.reason || null,
        suggestedDifficulty: r.suggestedDifficulty ?? null,
        suggestedDok: r.suggestedDok ?? null,
        suggestedLexile: r.suggestedLexile ?? null,
        suggestedGrade: r.suggestedGrade ?? null,
        suggestedGradeId
      });
    }

    res.json({ results: outputResults, updated: rows.length });
  } catch (error) {
    console.error('Error in checkAlignmentBatch:', error);
    res.status(500).json({
      error: error.message || 'Alignment check failed',
      code: 'ALIGNMENT_CHECK_ERROR'
    });
  }
};

// Get AI-refactored question (aligned to question's intended grade, DOK, difficulty, Lexile)
export const remediateQuestionHandler = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid question ID', code: 'INVALID_ID' });
    }

    const rows = await executeQuery(`
      SELECT 
        q.id, q.question_text, q.question_type, q.options, q.correct_answer,
        q.feedback_correct, q.feedback_incorrect, q.difficulty_level, q.dok_level, q.lexile,
        q.alignment_suggested_difficulty, q.alignment_suggested_dok, q.alignment_suggested_lexile, q.alignment_suggested_grade_id,
        s.name as subject_name, g.display_name as grade_name,
        g_suggested.display_name as suggested_grade_name
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      JOIN grades g ON q.grade_id = g.id
      LEFT JOIN grades g_suggested ON q.alignment_suggested_grade_id = g_suggested.id
      WHERE q.id = ?
    `, [id]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Question not found', code: 'QUESTION_NOT_FOUND' });
    }

    const row = rows[0];
    let options = row.options;
    if (typeof options === 'string') {
      try {
        options = JSON.parse(options);
      } catch (e) {
        options = [];
      }
    }

    const question = {
      questionText: row.question_text,
      questionType: row.question_type || 'MCQ',
      options: Array.isArray(options) ? options : [],
      correctAnswer: row.correct_answer,
      feedbackCorrect: row.feedback_correct,
      feedbackIncorrect: row.feedback_incorrect,
      gradeName: row.grade_name,
      difficultyLevel: row.difficulty_level,
      dokLevel: row.dok_level,
      subjectName: row.subject_name || ''
    };

    const target = {
      gradeName: row.grade_name,
      difficultyLevel: row.difficulty_level,
      dokLevel: row.dok_level,
      lexile: row.lexile ?? null
    };

    // True/False cannot support DOK 3 or 4 (extended/strategic thinking)—reject without calling AI
    const qType = (row.question_type || 'MCQ').toString();
    const targetDok = target.dokLevel != null ? Number(target.dokLevel) : null;
    if ((qType === 'TrueFalse') && (targetDok === 3 || targetDok === 4)) {
      return res.json({
        canRefactor: false,
        reason: `True/False questions cannot support DOK ${targetDok} (extended/strategic thinking). Please apply the suggested grade/DOK or change the question type to Essay or Short Answer.`
      });
    }

    const remediation = await remediateQuestion(question, target);
    res.json(remediation);
  } catch (error) {
    console.error('Error in remediateQuestionHandler:', error);
    res.status(500).json({
      error: error.message || 'Remediation failed',
      code: 'REMEDIATION_ERROR'
    });
  }
};

/**
 * Refactor a duplicate question (not yet saved) so it becomes unique. Accepts question payload in body.
 */
export const refactorDuplicateQuestionHandler = async (req, res) => {
  try {
    const { questionText, questionType, options, correctAnswer, gradeId, gradeName, subjectId, subjectName } = req.body;
    if (!questionText || typeof questionText !== 'string') {
      return res.status(400).json({ error: 'questionText is required', code: 'MISSING_QUESTION_TEXT' });
    }
    let gradeNameVal = gradeName;
    let subjectNameVal = subjectName;
    if (!gradeNameVal && gradeId) {
      const grades = await executeQuery('SELECT display_name FROM grades WHERE id = ?', [gradeId]);
      if (grades.length > 0) gradeNameVal = grades[0].display_name;
    }
    if (!subjectNameVal && subjectId) {
      const subjects = await executeQuery('SELECT name FROM subjects WHERE id = ?', [subjectId]);
      if (subjects.length > 0) subjectNameVal = subjects[0].name;
    }
    const question = {
      questionText,
      questionType: questionType || 'MCQ',
      options: Array.isArray(options) ? options : (options ? [].concat(options) : []),
      correctAnswer: correctAnswer != null ? correctAnswer : undefined,
      gradeName: gradeNameVal || 'Unknown',
      subjectName: subjectNameVal || ''
    };
    const result = await refactorDuplicateQuestion(question);
    res.json(result);
  } catch (error) {
    console.error('Error in refactorDuplicateQuestionHandler:', error);
    res.status(500).json({
      error: error.message || 'Refactor failed',
      code: 'REFACTOR_DUPLICATE_ERROR'
    });
  }
};

// Get questions by subject with pagination
export const getQuestionsBySubject = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;
    const gradeId = req.query.gradeId && req.query.gradeId !== 'null' ? parseInt(req.query.gradeId) : null;
    // Status filter: if not specified, exclude Rejected by default. If 'all', show all. Otherwise filter by status.
    const statusFilter = req.query.status;
    
    console.log(`Pagination params: page=${page}, limit=${limit}, offset=${offset}, gradeId=${gradeId}, status=${statusFilter}, raw gradeId from query: ${req.query.gradeId}`);

    // Check if subject exists
    const subjects = await executeQuery(
      'SELECT id FROM subjects WHERE id = ?',
      [subjectId]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        error: 'Subject not found',
        code: 'SUBJECT_NOT_FOUND'
      });
    }

    // Get total count of questions for this subject (with grade and status filters)
    let countQuery = `
      SELECT COUNT(*) as total
      FROM questions q
      WHERE q.subject_id = ?
    `;
    let countParams = [subjectId];
    
    if (gradeId) {
      countQuery += ` AND q.grade_id = ?`;
      countParams.push(gradeId);
    }
    
    // Status filtering: exclude Draft and Rejected by default (only show Operational)
    if (statusFilter === 'all') {
      // Show all including Draft and Rejected
    } else if (statusFilter && ['Draft', 'Operational', 'Rejected', 'Retired'].includes(statusFilter)) {
      countQuery += ` AND q.status = ?`;
      countParams.push(statusFilter);
    } else {
      // Default: only show Operational (exclude Draft and Rejected)
      countQuery += ` AND (q.status = 'Operational' OR q.status IS NULL)`;
    }
    
    const countResult = await executeQuery(countQuery, countParams);

    const totalQuestions = countResult[0].total;
    const totalPages = Math.ceil(totalQuestions / limit);

    // Debug: Check what grades exist for this subject
    const gradeCheck = await executeQuery(`
      SELECT DISTINCT q.grade_id, g.display_name, COUNT(*) as question_count
      FROM questions q
      LEFT JOIN grades g ON q.grade_id = g.id
      WHERE q.subject_id = ?
      GROUP BY q.grade_id, g.display_name
      ORDER BY q.grade_id
    `, [subjectId]);
    
    console.log('Available grades for this subject:', gradeCheck);

    // Get questions with creator info and grade info (paginated with grade filter)
    let questionsQuery = `
      SELECT 
        q.id,
        q.subject_id,
        q.grade_id,
        q.question_text,
        q.question_type,
        q.options,
        q.correct_option_index,
        q.correct_answer,
        q.question_metadata,
        q.difficulty_level,
        q.dok_level,
        q.standard,
        q.standard_focus,
        q.content_focus,
        q.feedback_correct,
        q.feedback_incorrect,
        q.status,
        q.created_at,
        q.expected_time_sec,
        q.max_time_sec,
        q.time_source,
        q.lexile,
        u.username as created_by_username,
        g.display_name as grade_name,
        c.code
      FROM questions q
      LEFT JOIN users u ON q.created_by = u.id
      LEFT JOIN grades g ON q.grade_id = g.id
      LEFT JOIN questions_competencies qc ON q.id = qc.question_id
      LEFT JOIN competencies c ON qc.competency_id = c.id
      WHERE q.subject_id = ?
    `;
    let questionsParams = [subjectId];
    
    if (gradeId) {
      questionsQuery += ` AND q.grade_id = ?`;
      questionsParams.push(gradeId);
    }
    
    // Status filtering: exclude Draft and Rejected by default (only show Operational)
    if (statusFilter === 'all') {
      // Show all including Draft and Rejected
    } else if (statusFilter && ['Draft', 'Operational', 'Rejected', 'Retired'].includes(statusFilter)) {
      questionsQuery += ` AND q.status = ?`;
      questionsParams.push(statusFilter);
    } else {
      // Default: only show Operational (exclude Draft and Rejected)
      questionsQuery += ` AND (q.status = 'Operational' OR q.status IS NULL)`;
    }
    
    questionsQuery += ` ORDER BY q.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
    
    const questions = await executeQuery(questionsQuery, questionsParams);

    console.log(`Found ${questions.length} questions for subject ${subjectId} (page ${page})`);
    if (questions.length > 0) {
      console.log('First question:', questions[0]);
      console.log('Sample questions with grade info:');
      questions.slice(0, 3).forEach((q, i) => {
        console.log(`Question ${i + 1}: grade_id=${q.grade_id}, grade_name=${q.grade_name}`);
      });
    }

    // Group questions by ID to handle duplicates from LEFT JOIN with competencies
    // The LEFT JOIN creates multiple rows per question (one per competency)
    const questionsMap = new Map();
    questions.forEach(q => {
      if (!questionsMap.has(q.id)) {
        questionsMap.set(q.id, q);
      }
    });

    // Get unique question IDs
    const questionIds = Array.from(questionsMap.keys());
    
    // Fetch all competencies for these questions in one query
    let competenciesByQuestion = new Map();
    if (questionIds.length > 0) {
      const placeholders = questionIds.map(() => '?').join(',');
      const competenciesQuery = `
        SELECT 
          qc.question_id,
          c.id,
          c.code,
          c.name
        FROM questions_competencies qc
        JOIN competencies c ON qc.competency_id = c.id
        WHERE qc.question_id IN (${placeholders})
        ORDER BY qc.question_id, qc.weight DESC
      `;
      const allCompetencies = await executeQuery(competenciesQuery, questionIds);
      
      // Group competencies by question_id
      allCompetencies.forEach(comp => {
        if (!competenciesByQuestion.has(comp.question_id)) {
          competenciesByQuestion.set(comp.question_id, []);
        }
        competenciesByQuestion.get(comp.question_id).push({
          id: comp.id,
          code: comp.code,
          name: comp.name
        });
      });
    }

    // Parse options JSON and transform field names
    const formattedQuestions = Array.from(questionsMap.values()).map(q => {
      let parsedOptions = q.options;
      if (typeof q.options === 'string') {
        try {
          parsedOptions = JSON.parse(q.options);
        } catch (parseError) {
          console.error('Error parsing options JSON:', parseError);
          parsedOptions = [];
        }
      }
      
      // For True/False questions, set correctAnswer from correct_answer field
      let correctAnswer = q.correct_answer;
      if (q.question_type === 'TrueFalse' && !correctAnswer) {
        // Fallback: derive from correct_option_index (0 = True, 1 = False)
        correctAnswer = q.correct_option_index === 0 ? 'true' : 'false';
      } else if (q.question_type === 'MultipleSelect') {
        // For MultipleSelect, correctAnswer should already be a JSON string
        // If not, fallback to single index
        if (!correctAnswer || correctAnswer === null) {
          // If correct_answer is NULL, try to construct from correct_option_index
          // But this shouldn't happen if the question was created correctly
          console.warn(`MultipleSelect question ${q.id} has no correct_answer, using fallback`);
          correctAnswer = JSON.stringify([q.correct_option_index]);
        }
        // Ensure it's a valid JSON string (it should already be from the database)
        // If it's already a string, keep it; if it's somehow an object, stringify it
        if (typeof correctAnswer !== 'string') {
          correctAnswer = JSON.stringify(correctAnswer);
        }
      }
      // Parse question_metadata if present
      let parsedMetadata = q.question_metadata;
      if (parsedMetadata && typeof parsedMetadata === 'string') {
        try {
          parsedMetadata = JSON.parse(parsedMetadata);
        } catch (e) {
          console.error('Error parsing question_metadata:', e);
          parsedMetadata = null;
        }
      }

      return {
        id: q.id,
        subjectId: q.subject_id,
        gradeId: q.grade_id,
        questionText: q.question_text,
        questionType: q.question_type || 'MCQ',
        options: parsedOptions,
        correctOptionIndex: q.correct_option_index,
        correctAnswer: correctAnswer,
        questionMetadata: parsedMetadata,
        difficultyLevel: q.difficulty_level,
        dokLevel: q.dok_level,
        standard: q.standard,
        standardFocus: q.standard_focus,
        contentFocus: q.content_focus,
        feedbackCorrect: q.feedback_correct,
        feedbackIncorrect: q.feedback_incorrect,
        status: q.status || 'Operational',
        createdBy: q.created_by,
        createdAt: q.created_at,
        createdByUsername: q.created_by_username,
        gradeName: q.grade_name,
        expectedTimeSec: q.expected_time_sec ?? 30,
        comp_code: q.code || null,
        competencies: competenciesByQuestion.get(q.id) || [],
        maxTimeSec: q.max_time_sec ?? undefined,
        timeSource: q.time_source ?? undefined,
        lexile: q.lexile != null ? q.lexile : undefined
      };
    });

    res.json({
      questions: formattedQuestions,
      pagination: {
        currentPage: page,
        totalPages,
        totalQuestions,
        questionsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1
      }
    });

  } catch (error) {
    console.error('Error fetching questions:', error);
    res.status(500).json({
      error: 'Failed to fetch questions',
      code: 'FETCH_QUESTIONS_ERROR'
    });
  }
};

// Update question
export const updateQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    let { subjectId, gradeId, questionText, options, correctOptionIndex, difficultyLevel, dokLevel, standard, standardFocus, contentFocus, feedbackCorrect, feedbackIncorrect, competencies, questionType, correctAnswer, questionMetadata, expectedTimeSec, maxTimeSec, timeSource, status, lexile } = req.body;

    // Debug log for optional fields
    console.log('=== BACKEND RECEIVED - Optional Fields ===');
    console.log('Question ID:', id);
    console.log('standardFocus:', standardFocus);
    console.log('contentFocus:', contentFocus);
    console.log('feedbackCorrect:', feedbackCorrect);
    console.log('feedbackIncorrect:', feedbackIncorrect);
    console.log('==========================================');

    // Convert image placeholders to img tags in question text
    questionText = convertImagePlaceholders(questionText, req);

    // Check if question exists and get current question type
    const existingQuestions = await executeQuery(
      'SELECT id, question_type FROM questions WHERE id = ?',
      [id]
    );

    if (existingQuestions.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    const currentQuestionType = existingQuestions[0].question_type;
    const qType = questionType || currentQuestionType || 'MCQ';

    // Check if subject exists
    const subjects = await executeQuery(
      'SELECT id FROM subjects WHERE id = ?',
      [subjectId]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        error: 'Subject not found',
        code: 'SUBJECT_NOT_FOUND'
      });
    }

    // Check if grade exists
    const grades = await executeQuery(
      'SELECT id FROM grades WHERE id = ?',
      [gradeId]
    );

    if (grades.length === 0) {
      return res.status(404).json({
        error: 'Grade not found',
        code: 'GRADE_NOT_FOUND'
      });
    }

    // Handle options format based on question type
    let optionsArray = options;
    if (qType === 'MCQ' || qType === 'MultipleSelect') {
      if (typeof options === 'string') {
        optionsArray = options.split(',').map(option => option.trim());
      } else if (!Array.isArray(options)) {
        return res.status(400).json({
          error: 'Options must be an array or comma-separated string',
          code: 'INVALID_OPTIONS_FORMAT'
        });
      }

      // Validate correct option index for MCQ
      if (qType === 'MCQ') {
        if (correctOptionIndex < 0 || correctOptionIndex >= optionsArray.length) {
          return res.status(400).json({
            error: 'Invalid correct option index',
            code: 'INVALID_OPTION_INDEX'
          });
        }
      } else if (qType === 'MultipleSelect') {
        // For MultipleSelect, validate correctAnswer is a JSON array of indices
        if (!correctAnswer) {
          return res.status(400).json({
            error: 'For MultipleSelect questions, correctAnswer must be a JSON array of correct option indices',
            code: 'INVALID_MULTIPLE_SELECT_ANSWER'
          });
        }
        let correctIndices;
        try {
          correctIndices = JSON.parse(correctAnswer);
          if (!Array.isArray(correctIndices) || correctIndices.length === 0) {
            return res.status(400).json({
              error: 'correctAnswer must be a non-empty array of indices',
              code: 'INVALID_MULTIPLE_SELECT_ANSWER'
            });
          }
          // Validate all indices are within range
          for (const idx of correctIndices) {
            if (idx < 0 || idx >= optionsArray.length) {
              return res.status(400).json({
                error: `Invalid correct answer index: ${idx}`,
                code: 'INVALID_OPTION_INDEX'
              });
            }
          }
        } catch (e) {
          return res.status(400).json({
            error: 'correctAnswer must be a valid JSON array',
            code: 'INVALID_MULTIPLE_SELECT_ANSWER'
          });
        }
      }
    } else if (qType === 'TrueFalse') {
        optionsArray = ['True', 'False'];
        
        // Normalize correctAnswer to lowercase for validation/storage
        if (correctAnswer != null && typeof correctAnswer === 'string') {
          const normalized = correctAnswer.trim().toLowerCase();
          if (normalized === 'true' || normalized === 'false') correctAnswer = normalized;
        }
        // Validate correctAnswer for True/False
        if (!correctAnswer || (correctAnswer !== 'true' && correctAnswer !== 'false')) {
          return res.status(400).json({
            error: 'For True/False questions, correctAnswer must be "true" or "false"',
            code: 'INVALID_TRUE_FALSE_ANSWER'
          });
        }
      } else if (qType === 'FillInBlank') {
        // For FillInBlank, validate questionMetadata contains blanks structure
        if (!questionMetadata) {
          return res.status(400).json({
            error: 'For FillInBlank questions, questionMetadata with blanks structure is required',
            code: 'MISSING_FILLINBLANK_METADATA'
          });
        }
        
        let metadata;
        try {
          metadata = typeof questionMetadata === 'string' ? JSON.parse(questionMetadata) : questionMetadata;
          if (!metadata.blanks || !Array.isArray(metadata.blanks) || metadata.blanks.length === 0) {
            return res.status(400).json({
              error: 'questionMetadata must contain a non-empty blanks array',
              code: 'INVALID_FILLINBLANK_METADATA'
            });
          }
          
          // Validate each blank has options and correctIndex
          for (let i = 0; i < metadata.blanks.length; i++) {
            const blank = metadata.blanks[i];
            if (!blank.options || !Array.isArray(blank.options) || blank.options.length < 2) {
              return res.status(400).json({
                error: `Blank ${i + 1} must have at least 2 options`,
                code: 'INVALID_BLANK_OPTIONS'
              });
            }
            if (blank.correctIndex === undefined || blank.correctIndex < 0 || blank.correctIndex >= blank.options.length) {
              return res.status(400).json({
                error: `Blank ${i + 1} must have a valid correctIndex`,
                code: 'INVALID_BLANK_CORRECT_INDEX'
              });
            }
          }
        } catch (e) {
          return res.status(400).json({
            error: 'questionMetadata must be valid JSON',
            code: 'INVALID_METADATA_JSON'
          });
        }
        
        // Options array is empty for FillInBlank
        optionsArray = [];
      } else if (qType === 'Matching') {
        // For Matching, validate questionMetadata contains matching structure
        if (!questionMetadata) {
          return res.status(400).json({
            error: 'For Matching questions, questionMetadata with leftItems, rightItems, and correctPairs is required',
            code: 'MISSING_MATCHING_METADATA'
          });
        }
        
        let metadata;
        try {
          metadata = typeof questionMetadata === 'string' ? JSON.parse(questionMetadata) : questionMetadata;
          if (!metadata.leftItems || !Array.isArray(metadata.leftItems) || metadata.leftItems.length < 2) {
            return res.status(400).json({
              error: 'questionMetadata must contain a leftItems array with at least 2 items',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          if (!metadata.rightItems || !Array.isArray(metadata.rightItems) || metadata.rightItems.length < 2) {
            return res.status(400).json({
              error: 'questionMetadata must contain a rightItems array with at least 2 items',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          if (!metadata.correctPairs || !Array.isArray(metadata.correctPairs) || metadata.correctPairs.length === 0) {
            return res.status(400).json({
              error: 'questionMetadata must contain a non-empty correctPairs array',
              code: 'INVALID_MATCHING_METADATA'
            });
          }
          
          // Validate correctPairs structure
          for (let i = 0; i < metadata.correctPairs.length; i++) {
            const pair = metadata.correctPairs[i];
            if (typeof pair.left !== 'number' || typeof pair.right !== 'number') {
              return res.status(400).json({
                error: `Correct pair ${i + 1} must have numeric left and right indices`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
            if (pair.left < 0 || pair.left >= metadata.leftItems.length) {
              return res.status(400).json({
                error: `Correct pair ${i + 1} has invalid left index`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
            if (pair.right < 0 || pair.right >= metadata.rightItems.length) {
              return res.status(400).json({
                error: `Correct pair ${i + 1} has invalid right index`,
                code: 'INVALID_MATCHING_PAIR'
              });
            }
          }
        } catch (e) {
          return res.status(400).json({
            error: 'questionMetadata must be valid JSON',
            code: 'INVALID_METADATA_JSON'
          });
        }
        
        // Options array is empty for Matching
        optionsArray = [];
      }

    // Validate difficulty level (Growth Metric Score) - required for all question types
    if (difficultyLevel < 100 || difficultyLevel > 350) {
      return res.status(400).json({
        error: 'Growth Metric Score (Difficulty level) must be between 100 and 350',
        code: 'INVALID_DIFFICULTY_LEVEL'
      });
    }

    // Validate DOK level
    // Required for ShortAnswer and Essay, optional for other types
    if (qType === 'ShortAnswer' || qType === 'Essay') {
      if (dokLevel === undefined || dokLevel === null || !Number.isInteger(dokLevel) || dokLevel < 1 || dokLevel > 4) {
        return res.status(400).json({
          error: 'DOK level is required and must be an integer between 1 and 4 for Short Answer and Essay questions',
          code: 'INVALID_DOK_LEVEL'
        });
      }
    } else if (dokLevel !== undefined && dokLevel !== null) {
      // If DOK is provided for other question types, validate it
      if (!Number.isInteger(dokLevel) || dokLevel < 1 || dokLevel > 4) {
        return res.status(400).json({
          error: 'DOK level must be an integer between 1 and 4 if provided',
          code: 'INVALID_DOK_LEVEL'
        });
      }
    }

    // Prepare correct_option_index and correct_answer based on question type
    let finalCorrectOptionIndex = correctOptionIndex;
    let finalCorrectAnswer = null;

    if (qType === 'TrueFalse') {
      // For True/False: 0 = True, 1 = False
      finalCorrectOptionIndex = correctAnswer === 'true' ? 0 : 1;
      finalCorrectAnswer = correctAnswer;
    } else if (qType === 'MCQ') {
      finalCorrectOptionIndex = correctOptionIndex;
      finalCorrectAnswer = null; // MCQ uses correct_option_index
    } else if (qType === 'MultipleSelect') {
      // For MultipleSelect: store first index in correct_option_index for backward compatibility
      // Store all correct indices as JSON in correct_answer
      const correctIndices = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctIndices[0] || 0;
      finalCorrectAnswer = correctAnswer; // Already a JSON string
    } else if (qType === 'FillInBlank') {
      // For FillInBlank: store correct indices array in correct_answer
      // Store blanks structure in question_metadata
      if (!correctAnswer) {
        return res.status(400).json({
          error: 'For FillInBlank questions, correctAnswer (array of correct indices) is required',
          code: 'MISSING_FILLINBLANK_ANSWER'
        });
      }
      const correctIndices = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctIndices[0] || 0; // First blank's correct index for backward compatibility
      finalCorrectAnswer = correctAnswer; // JSON array of correct indices for each blank
    } else if (qType === 'Matching') {
      // For Matching: store correct pairs in correct_answer
      // Store matching structure in question_metadata
      if (!correctAnswer) {
        return res.status(400).json({
          error: 'For Matching questions, correctAnswer (array of correct pairs) is required',
          code: 'MISSING_MATCHING_ANSWER'
        });
      }
      const correctPairs = JSON.parse(correctAnswer);
      finalCorrectOptionIndex = correctPairs[0]?.right || 0; // First pair's right index for backward compatibility
      finalCorrectAnswer = correctAnswer; // JSON array of correct pairs
    } else if (qType === 'ShortAnswer' || qType === 'Essay') {
      // For ShortAnswer and Essay, no automatic validation
      finalCorrectOptionIndex = 0; // Default for backward compatibility
      finalCorrectAnswer = null; // No correct answer (automatic grading by AI)
    }

    // Prepare questionMetadata for update
    let finalQuestionMetadata = null;
    if ((qType === 'FillInBlank' || qType === 'Matching' || qType === 'ShortAnswer' || qType === 'Essay') && questionMetadata) {
      finalQuestionMetadata = typeof questionMetadata === 'string' ? questionMetadata : JSON.stringify(questionMetadata);
    }

    // Update question - set dok_level for all question types (required for ShortAnswer/Essay, optional for others)
    const finalDokLevel = dokLevel !== undefined && dokLevel !== null ? dokLevel : null;
    const expectedTime = expectedTimeSec !== undefined && expectedTimeSec !== null && Number(expectedTimeSec) >= 1
      ? Math.min(3600, Math.max(1, Number(expectedTimeSec)))
      : null; // null = leave existing value
    const maxTime = maxTimeSec !== undefined && maxTimeSec !== null && Number(maxTimeSec) >= 1 ? Number(maxTimeSec) : null;
    const timeSourceVal = timeSource !== undefined ? (timeSource && ['author', 'AI', 'empirical'].includes(String(timeSource)) ? String(timeSource) : null) : null;

    // Debug log before SQL UPDATE
    console.log('=== BEFORE SQL UPDATE ===');
    console.log('Values being sent to database:');
    console.log('standard:', standard || null);
    console.log('standardFocus:', standardFocus || null);
    console.log('contentFocus:', contentFocus || null);
    console.log('feedbackCorrect:', feedbackCorrect || null);
    console.log('feedbackIncorrect:', feedbackIncorrect || null);
    console.log('=========================');

    const lexileVal = lexile !== undefined && lexile !== null && lexile !== '' ? Math.min(2000, Math.max(0, parseInt(lexile, 10))) : null;
    await executeQuery(
      'UPDATE questions SET subject_id = ?, grade_id = ?, question_text = ?, question_type = ?, options = ?, correct_option_index = ?, correct_answer = ?, question_metadata = ?, difficulty_level = ?, dok_level = ?, standard = ?, standard_focus = ?, content_focus = ?, feedback_correct = ?, feedback_incorrect = ?, updated_at = CURRENT_TIMESTAMP, expected_time_sec = COALESCE(?, expected_time_sec), max_time_sec = ?, time_source = ?, status = COALESCE(?, status), lexile = ? WHERE id = ?',
      [subjectId, gradeId, questionText, qType, JSON.stringify(optionsArray), finalCorrectOptionIndex, finalCorrectAnswer, finalQuestionMetadata, difficultyLevel, finalDokLevel, standard || null, standardFocus || null, contentFocus || null, feedbackCorrect || null, feedbackIncorrect || null, expectedTime, maxTime, timeSourceVal, status || null, lexileVal, id]
    );

    console.log('=== SQL UPDATE COMPLETED ===');
    console.log('Question', id, 'updated successfully');
    console.log('============================');

    // Update competency relationships
    // First, remove existing relationships
    await executeQuery('DELETE FROM questions_competencies WHERE question_id = ?', [id]);
    
    // Then, insert new relationships if provided
    if (competencies && Array.isArray(competencies) && competencies.length > 0) {
      // Filter out invalid competency IDs (0, null, undefined) and duplicates
      const validCompetencies = competencies
        .filter(comp => comp && comp.id && Number(comp.id) > 0)
        .map(comp => Number(comp.id));
      
      // Remove duplicates
      const uniqueCompetencyIds = [...new Set(validCompetencies)];
      
      for (const competencyId of uniqueCompetencyIds) {
        try {
          await executeQuery(
            'INSERT INTO questions_competencies (question_id, competency_id, weight) VALUES (?, ?, ?)',
            [id, competencyId, 100]
          );
        } catch (err) {
          // Log but don't fail the entire question update if competency insertion fails
          console.error(`Failed to insert competency ${competencyId} for question ${id}:`, err);
        }
      }
    }

    // Get updated question
    const updatedQuestions = await executeQuery(`
      SELECT 
        q.id,
        q.subject_id,
        q.grade_id,
        q.question_text,
        q.question_type,
        q.options,
        q.correct_option_index,
        q.correct_answer,
        q.question_metadata,
        q.difficulty_level,
        q.dok_level,
        q.standard,
        q.standard_focus,
        q.content_focus,
        q.feedback_correct,
        q.feedback_incorrect,
        q.status,
        q.created_at,
        q.expected_time_sec,
        q.max_time_sec,
        q.time_source,
        q.lexile,
        u.username as created_by_username,
        g.display_name as grade_name
      FROM questions q
      LEFT JOIN users u ON q.created_by = u.id
      LEFT JOIN grades g ON q.grade_id = g.id
      WHERE q.id = ?
    `, [id]);

    const question = updatedQuestions[0];
    if (typeof question.options === 'string') {
      try {
        question.options = JSON.parse(question.options);
      } catch (parseError) {
        console.error('Error parsing options JSON:', parseError);
        question.options = [];
      }
    }

    // Parse question_metadata if present
    let parsedMetadata = question.question_metadata;
    if (parsedMetadata && typeof parsedMetadata === 'string') {
      try {
        parsedMetadata = JSON.parse(parsedMetadata);
      } catch (e) {
        console.error('Error parsing question_metadata:', e);
        parsedMetadata = null;
      }
    }

    res.json({
      message: 'Question updated successfully',
      question: {
        id: question.id,
        subjectId: question.subject_id,
        gradeId: question.grade_id,
        questionText: question.question_text,
        questionType: question.question_type,
        options: question.options,
        correctOptionIndex: question.correct_option_index,
        correctAnswer: question.correct_answer,
        questionMetadata: parsedMetadata,
        difficultyLevel: question.difficulty_level,
        dokLevel: question.dok_level,
        standard: question.standard,
        standardFocus: question.standard_focus,
        contentFocus: question.content_focus,
        feedbackCorrect: question.feedback_correct,
        feedbackIncorrect: question.feedback_incorrect,
        status: question.status || 'Operational',
        createdAt: question.created_at,
        createdByUsername: question.created_by_username,
        expectedTimeSec: question.expected_time_sec ?? 30,
        maxTimeSec: question.max_time_sec ?? undefined,
        timeSource: question.time_source ?? undefined,
        lexile: question.lexile != null ? question.lexile : undefined
      }
    });

  } catch (error) {
    console.error('Error updating question:', error);
    res.status(500).json({
      error: 'Failed to update question',
      code: 'UPDATE_QUESTION_ERROR'
    });
  }
};

// Debug endpoint to check all questions
export const debugQuestions = async (req, res) => {
  try {
    const questions = await executeQuery(`
      SELECT 
        q.id,
        q.subject_id,
        q.question_text,
        q.options,
        q.correct_option_index,
        q.difficulty_level,
        s.name as subject_name
      FROM questions q
      JOIN subjects s ON q.subject_id = s.id
      ORDER BY q.subject_id, q.id
    `);

    res.json({
      totalQuestions: questions.length,
      questions: questions.map(q => ({
        ...q,
        options: (() => {
          if (typeof q.options === 'string') {
            try {
              return JSON.parse(q.options);
            } catch (parseError) {
              return [];
            }
          }
          return q.options;
        })()
      }))
    });

  } catch (error) {
    console.error('Error in debug questions:', error);
    res.status(500).json({
      error: 'Failed to fetch debug questions',
      code: 'DEBUG_QUESTIONS_ERROR'
    });
  }
};

// Delete question
export const deleteQuestion = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if question exists
    const questions = await executeQuery(
      'SELECT id FROM questions WHERE id = ?',
      [id]
    );

    if (questions.length === 0) {
      return res.status(404).json({
        error: 'Question not found',
        code: 'QUESTION_NOT_FOUND'
      });
    }

    // Check if question is used in assessments
    const responses = await executeQuery(
      'SELECT id FROM assessment_responses WHERE question_id = ? LIMIT 1',
      [id]
    );

    if (responses.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete question that has been used in assessments',
        code: 'QUESTION_USED_IN_ASSESSMENTS'
      });
    }

    // Delete question
    await executeQuery('DELETE FROM questions WHERE id = ?', [id]);

    res.json({
      message: 'Question deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting question:', error);
    res.status(500).json({
      error: 'Failed to delete question',
      code: 'DELETE_QUESTION_ERROR'
    });
  }
};

// Create new student (admin only)
export const createStudent = async (req, res) => {
  try {
    const { username, password, firstName, lastName, schoolId, gradeId, gradeSectionId } = req.body;

    // Check if username already exists
    const existingUsers = await executeQuery(
      'SELECT id FROM users WHERE username = ?',
      [username]
    );

    if (existingUsers.length > 0) {
      return res.status(409).json({
        error: 'Username already exists',
        code: 'USERNAME_EXISTS'
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Check if grade_section_id column exists in users table
    let hasGradeSectionColumn = false;
    try {
      const columnCheck = await executeQuery(`
        SELECT COLUMN_NAME 
        FROM INFORMATION_SCHEMA.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'users' 
        AND COLUMN_NAME = 'grade_section_id'
      `);
      hasGradeSectionColumn = columnCheck.length > 0;
    } catch (e) {
      // If we can't check, assume it doesn't exist
      hasGradeSectionColumn = false;
    }

    // Insert new student - conditionally include grade_section_id if column exists
    let result;
    if (hasGradeSectionColumn) {
      result = await executeQuery(
        'INSERT INTO users (username, password, first_name, last_name, role, school_id, grade_id, grade_section_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [username, hashedPassword, firstName, lastName, 'student', schoolId, gradeId, gradeSectionId || null]
      );
    } else {
      result = await executeQuery(
        'INSERT INTO users (username, password, first_name, last_name, role, school_id, grade_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [username, hashedPassword, firstName, lastName, 'student', schoolId, gradeId]
      );
    }

    // Get the created student with school and grade info
    // Conditionally include grade_section_id in SELECT if column exists
    let newStudents;
    if (hasGradeSectionColumn) {
      newStudents = await executeQuery(`
        SELECT 
          u.id, u.username, u.first_name, u.last_name, u.role, u.created_at,
          s.name as school_name, s.id as school_id,
          g.display_name as grade_name, g.id as grade_id, g.grade_level,
          u.grade_section_id,
          gs.display_name as grade_section_name
        FROM users u
        LEFT JOIN schools s ON u.school_id = s.id
        LEFT JOIN grades g ON u.grade_id = g.id
        LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
        WHERE u.id = ?
      `, [result.insertId]);
    } else {
      newStudents = await executeQuery(`
        SELECT 
          u.id, u.username, u.first_name, u.last_name, u.role, u.created_at,
          s.name as school_name, s.id as school_id,
          g.display_name as grade_name, g.id as grade_id, g.grade_level
        FROM users u
        LEFT JOIN schools s ON u.school_id = s.id
        LEFT JOIN grades g ON u.grade_id = g.id
        WHERE u.id = ?
      `, [result.insertId]);
    }

    res.status(201).json({
      message: 'Student created successfully',
      student: newStudents[0]
    });

  } catch (error) {
    console.error('Error creating student:', error);
    res.status(500).json({
      error: 'Failed to create student',
      code: 'CREATE_STUDENT_ERROR'
    });
  }
};

// Update student (admin only)
export const updateStudent = async (req, res) => {
  try {
    const { id } = req.params;
    const { firstName, lastName, schoolId, gradeId, gradeSectionId, password } = req.body;

    // Check if student exists
    const existingStudents = await executeQuery(
      'SELECT id FROM users WHERE id = ? AND role = "student"',
      [id]
    );

    if (existingStudents.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    // Build update query
    let updateQuery = 'UPDATE users SET first_name = ?, last_name = ?, school_id = ?, grade_id = ?, grade_section_id = ?';
    let queryParams = [firstName, lastName, schoolId, gradeId, gradeSectionId || null];

    // Add password update if provided
    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      updateQuery += ', password = ?';
      queryParams.push(hashedPassword);
    }

    updateQuery += ' WHERE id = ?';
    queryParams.push(id);

    // Update student
    await executeQuery(updateQuery, queryParams);

    // Get updated student with school and grade info
    const updatedStudents = await executeQuery(`
      SELECT 
        u.id, u.username, u.first_name, u.last_name, u.role, u.created_at,
        s.name as school_name, s.id as school_id,
        g.display_name as grade_name, g.id as grade_id, g.grade_level,
        u.grade_section_id,
        gs.display_name as grade_section_name
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      WHERE u.id = ?
    `, [id]);

    res.json({
      message: 'Student updated successfully',
      student: updatedStudents[0]
    });

  } catch (error) {
    console.error('Error updating student:', error);
    res.status(500).json({
      error: 'Failed to update student',
      code: 'UPDATE_STUDENT_ERROR'
    });
  }
};

// Delete student (admin only)
export const deleteStudent = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if student exists
    const existingStudents = await executeQuery(
      'SELECT id FROM users WHERE id = ? AND role = "student"',
      [id]
    );

    if (existingStudents.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    // Check if student has assessments
    const assessments = await executeQuery(
      'SELECT id FROM assessments WHERE student_id = ? LIMIT 1',
      [id]
    );

    if (assessments.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete student with existing assessments',
        code: 'STUDENT_HAS_ASSESSMENTS'
      });
    }

    // Delete student
    await executeQuery('DELETE FROM users WHERE id = ?', [id]);

    res.json({
      message: 'Student deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting student:', error);
    res.status(500).json({
      error: 'Failed to delete student',
      code: 'DELETE_STUDENT_ERROR'
    });
  }
};

// Get students roster in one request (optional filters: schoolIds, gradeIds as comma-separated)
export const getStudentsRoster = async (req, res) => {
  try {
    const schoolIdsParam = req.query.schoolIds;
    const gradeIdsParam = req.query.gradeIds;
    const qParam = req.query.q;
    const schoolIds = [];
    if (schoolIdsParam) {
      const arr = Array.isArray(schoolIdsParam) ? schoolIdsParam : String(schoolIdsParam).split(',');
      for (const v of arr) {
        const id = parseInt(v, 10);
        if (!isNaN(id)) schoolIds.push(id);
      }
    }
    const gradeIds = [];
    if (gradeIdsParam) {
      const arr = Array.isArray(gradeIdsParam) ? gradeIdsParam : String(gradeIdsParam).split(',');
      for (const v of arr) {
        const id = parseInt(v, 10);
        if (!isNaN(id)) gradeIds.push(id);
      }
    }

    let sql = `
      SELECT 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name, 
        u.role, 
        u.created_at,
        s.name as school_name, 
        s.id as school_id,
        g.display_name as grade_name, 
        g.id as grade_id, 
        g.grade_level
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.role = 'student'
    `;
    const params = [];
    if (schoolIds.length > 0) {
      sql += ` AND u.school_id IN (${schoolIds.map(() => '?').join(',')})`;
      params.push(...schoolIds);
    }
    if (gradeIds.length > 0) {
      sql += ` AND u.grade_id IN (${gradeIds.map(() => '?').join(',')})`;
      params.push(...gradeIds);
    }

    if (qParam && String(qParam).trim()) {
      const rawQ = String(qParam).trim().replace(/^@/, '');
      const likeQ = `%${rawQ}%`;
      sql += ` AND (
        u.username LIKE ?
        OR u.first_name LIKE ?
        OR u.last_name LIKE ?
        OR s.name LIKE ?
      )`;
      params.push(likeQ, likeQ, likeQ, likeQ);
    }
    sql += ` ORDER BY u.first_name, u.last_name, u.username`;

    const students = await executeQuery(sql, params);
    res.json(students);
  } catch (error) {
    console.error('Error fetching students roster:', error);
    res.status(500).json({
      error: 'Failed to fetch students roster',
      code: 'FETCH_STUDENTS_ROSTER_ERROR'
    });
  }
};

// Get students by school and grade
export const getStudentsBySchoolAndGrade = async (req, res) => {
  try {
    const { schoolId, gradeId } = req.params;

    const students = await executeQuery(`
      SELECT 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name, 
        u.role, 
        u.created_at,
        s.name as school_name, 
        s.id as school_id,
        g.display_name as grade_name, 
        g.id as grade_id, 
        g.grade_level
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.role = 'student'
      AND u.school_id = ?
      AND u.grade_id = ?
      ORDER BY u.first_name, u.last_name, u.username
    `, [schoolId, gradeId]);

    res.json(students);
  } catch (error) {
    console.error('Error fetching students by school and grade:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_STUDENTS_ERROR'
    });
  }
};

// Performance Analytics Functions
export const getSubjectPerformanceDashboard = async (req, res) => {
  try {
    const { schoolId, schoolIds, gradeId, year } = req.query;
    const gradeIdsParam = req.query.gradeIds;

    // Parse school IDs for multiple selection
    let selectedSchools = [];
    if (schoolIds) {
      if (Array.isArray(schoolIds)) {
        selectedSchools = schoolIds.map(id => parseInt(id)).filter(id => !isNaN(id));
      } else if (typeof schoolIds === 'string') {
        selectedSchools = schoolIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
      } else {
        selectedSchools = [parseInt(schoolIds)].filter(id => !isNaN(id));
      }
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }

    // Parse grade IDs (single grade or multiple grades)
    let selectedGrades = [];
    if (gradeIdsParam) {
      const raw = Array.isArray(gradeIdsParam) ? gradeIdsParam : [gradeIdsParam];
      selectedGrades = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (gradeId) {
      selectedGrades = [parseInt(gradeId)].filter(id => !isNaN(id));
    }
    
    // Build where clause (support single school, multiple schools, or all schools)
    let whereClause = 'WHERE a.rit_score IS NOT NULL';
    let params = [];
    
    if (selectedSchools.length === 1) {
      whereClause += ' AND u.school_id = ?';
      params.push(selectedSchools[0]);
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      whereClause += ` AND u.school_id IN (${placeholders})`;
      params.push(...selectedSchools.map(id => parseInt(id)));
    }
    if (selectedGrades.length === 1) {
      whereClause += ' AND u.grade_id = ?';
      params.push(selectedGrades[0]);
    } else if (selectedGrades.length > 1) {
      const gradePlaceholders = selectedGrades.map(() => '?').join(',');
      whereClause += ` AND u.grade_id IN (${gradePlaceholders})`;
      params.push(...selectedGrades.map(id => parseInt(id)));
    }
    if (year) {
      // Try both year column and created_at year
      whereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
      params.push(year, year);
    }

    let subjectPerformance = [];
    let districtPerformance = [];
    let schoolBreakdown = [];
    let subjectBandDistribution = [];
    let schoolProficientPlus = [];
    let districtProficientPlus = null;
    let growthRates = [];
    let yearTrends = [];

    // Debug: Check what assessment periods exist
    try {
      const periodCheck = await executeQuery(`
        SELECT DISTINCT assessment_period, COUNT(*) as count 
        FROM assessments 
        WHERE rit_score IS NOT NULL 
        GROUP BY assessment_period
      `);
      console.log('Available assessment periods:', periodCheck);
    } catch (e) {
      console.log('Could not check assessment periods:', e.message);
    }

    try {
      // Get average scores by subject for selected schools/filters
      subjectPerformance = await executeQuery(`
        SELECT 
          s.id as subject_id,
          s.name as subject_name,
          AVG(a.rit_score) as average_rit_score,
          COUNT(DISTINCT a.student_id) as student_count,
          MIN(a.rit_score) as min_score,
          MAX(a.rit_score) as max_score,
          IFNULL(STDDEV_POP(a.rit_score), 0) as standard_deviation,
          'filtered' as data_type
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        JOIN subjects s ON a.subject_id = s.id
        ${whereClause}
        GROUP BY s.id, s.name
        HAVING AVG(a.rit_score) > 0
        ORDER BY AVG(a.rit_score) DESC
      `, params);

      // Band distribution by subject from RIT scores (100-150 Beginning, 151-200 Developing, 201-250 Approaching, 251-300 Proficient, 301-350 Advanced)
      // Use latest assessment per student per subject to avoid double-counting
      const bandParams = [...params];
      subjectBandDistribution = await executeQuery(`
        SELECT 
          s.id as subject_id,
          s.name as subject_name,
          COUNT(DISTINCT a.student_id) as student_count,
          SUM(CASE WHEN a.rit_score >= 100 AND a.rit_score <= 150 THEN 1 ELSE 0 END) as beginning_count,
          SUM(CASE WHEN a.rit_score >= 151 AND a.rit_score <= 200 THEN 1 ELSE 0 END) as developing_count,
          SUM(CASE WHEN a.rit_score >= 201 AND a.rit_score <= 250 THEN 1 ELSE 0 END) as approaching_count,
          SUM(CASE WHEN a.rit_score >= 251 AND a.rit_score <= 300 THEN 1 ELSE 0 END) as proficient_count,
          SUM(CASE WHEN a.rit_score >= 301 AND a.rit_score <= 350 THEN 1 ELSE 0 END) as advanced_count
        FROM assessments a
        INNER JOIN (
          SELECT student_id, subject_id, MAX(COALESCE(created_at, '1970-01-01')) as max_created
          FROM assessments
          WHERE rit_score IS NOT NULL
          GROUP BY student_id, subject_id
        ) latest ON a.student_id = latest.student_id AND a.subject_id = latest.subject_id
          AND COALESCE(a.created_at, '1970-01-01') = latest.max_created
        JOIN users u ON a.student_id = u.id
        JOIN subjects s ON a.subject_id = s.id
        ${whereClause}
        GROUP BY s.id, s.name
        HAVING COUNT(DISTINCT a.student_id) > 0
        ORDER BY s.name
      `, bandParams);
      
      // Get district-wide averages for comparison (same grade/year filters but no school filter)
      let districtWhereClause = 'WHERE a.rit_score IS NOT NULL';
      let districtParams = [];
      
      if (selectedGrades.length === 1) {
        districtWhereClause += ' AND u.grade_id = ?';
        districtParams.push(selectedGrades[0]);
      } else if (selectedGrades.length > 1) {
        const gradePh = selectedGrades.map(() => '?').join(',');
        districtWhereClause += ` AND u.grade_id IN (${gradePh})`;
        districtParams.push(...selectedGrades);
      }
      if (year) {
        districtWhereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
        districtParams.push(year, year);
      }
      
      console.log('District query clause:', districtWhereClause);
      console.log('District params:', districtParams);
      
      districtPerformance = await executeQuery(`
        SELECT 
          s.id as subject_id,
          s.name as subject_name,
          AVG(a.rit_score) as average_rit_score,
          COUNT(DISTINCT a.student_id) as student_count,
          MIN(a.rit_score) as min_score,
          MAX(a.rit_score) as max_score,
          IFNULL(STDDEV_POP(a.rit_score), 0) as standard_deviation,
          'district' as data_type
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        JOIN subjects s ON a.subject_id = s.id
        ${districtWhereClause}
        GROUP BY s.id, s.name
        HAVING AVG(a.rit_score) > 0
        ORDER BY AVG(a.rit_score) DESC
      `, districtParams);
      
      console.log('District query executed successfully. Results:', districtPerformance.length);
      console.log('districtPerformance variable after query:', districtPerformance);
      
      // Get school breakdown: all schools when none selected, otherwise selected schools only
      const schoolsToBreakdown = selectedSchools.length > 0
        ? selectedSchools
        : (await executeQuery('SELECT id FROM schools ORDER BY name', [])).map(r => r.id);
      if (schoolsToBreakdown.length > 0) {
        console.log('School breakdown - schoolsToBreakdown.length:', schoolsToBreakdown.length);
        
        for (const schoolId of schoolsToBreakdown) {
          console.log(`Processing school breakdown for schoolId: ${schoolId}`);
          let schoolWhereClause = 'WHERE a.rit_score IS NOT NULL AND u.school_id = ?';
          let schoolParams = [schoolId];
          
          if (selectedGrades.length === 1) {
            schoolWhereClause += ' AND u.grade_id = ?';
            schoolParams.push(selectedGrades[0]);
          } else if (selectedGrades.length > 1) {
            schoolWhereClause += ` AND u.grade_id IN (${selectedGrades.map(() => '?').join(',')})`;
            schoolParams.push(...selectedGrades);
          }
          if (year) {
            schoolWhereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
            schoolParams.push(year, year);
          }
          
          console.log(`School breakdown query for school ${schoolId}:`, schoolWhereClause, schoolParams);
          
          const schoolData = await executeQuery(`
            SELECT 
              s.id as subject_id,
              s.name as subject_name,
              AVG(a.rit_score) as average_rit_score,
              COUNT(DISTINCT a.student_id) as student_count,
              MIN(a.rit_score) as min_score,
              MAX(a.rit_score) as max_score,
              IFNULL(STDDEV_POP(a.rit_score), 0) as standard_deviation,
              ? as school_id,
              (SELECT name FROM schools WHERE id = ?) as school_name,
              'school' as data_type
            FROM assessments a
            JOIN users u ON a.student_id = u.id
            JOIN subjects s ON a.subject_id = s.id
            ${schoolWhereClause}
            GROUP BY s.id, s.name
            HAVING AVG(a.rit_score) > 0
            ORDER BY AVG(a.rit_score) DESC
          `, [schoolId, schoolId, ...schoolParams]);
          
          console.log(`School breakdown results for school ${schoolId}:`, schoolData.length);
          if (schoolData.length > 0) {
            console.log('Sample school data:', schoolData[0]);
          }
          
          schoolBreakdown.push(...schoolData);
        }
        
        console.log('Final schoolBreakdown length:', schoolBreakdown.length);
      }

      // Per-school Proficient+ rate: % of students whose average RIT (across their assessments) is >= 251 (aligned with band distribution)
      try {
        if (schoolsToBreakdown.length > 0) {
          for (const schoolId of schoolsToBreakdown) {
            let schoolWhereClause = 'WHERE a.rit_score IS NOT NULL AND u.school_id = ?';
            let schoolParams = [schoolId];
            if (selectedGrades.length === 1) {
              schoolWhereClause += ' AND u.grade_id = ?';
              schoolParams.push(selectedGrades[0]);
            } else if (selectedGrades.length > 1) {
              schoolWhereClause += ` AND u.grade_id IN (${selectedGrades.map(() => '?').join(',')})`;
              schoolParams.push(...selectedGrades);
            }
            if (year) {
              schoolWhereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
              schoolParams.push(year, year);
            }
            const pp = await executeQuery(`
              SELECT
                COUNT(*) as total_students,
                SUM(CASE WHEN avg_rit >= 251 THEN 1 ELSE 0 END) as proficient_plus_students
              FROM (
                SELECT a.student_id, AVG(a.rit_score) as avg_rit
                FROM assessments a
                JOIN users u ON a.student_id = u.id
                ${schoolWhereClause}
                GROUP BY a.student_id
              ) per_student
            `, schoolParams);
            const row = pp[0] || {};
            const total = Number(row.total_students ?? 0);
            const profPlus = Number(row.proficient_plus_students ?? 0);
            const schoolName = (await executeQuery('SELECT name FROM schools WHERE id = ?', [schoolId]))[0]?.name || `School ${schoolId}`;
            schoolProficientPlus.push({
              schoolId: Number(schoolId),
              schoolName,
              studentCount: total,
              proficientPlusPct: total > 0 ? Math.round((profPlus / total) * 100) : 0
            });
          }
        }

        let districtWhereClause = 'WHERE a.rit_score IS NOT NULL';
        let districtPpParams = [];
        if (selectedGrades.length === 1) {
          districtWhereClause += ' AND u.grade_id = ?';
          districtPpParams.push(selectedGrades[0]);
        } else if (selectedGrades.length > 1) {
          districtWhereClause += ` AND u.grade_id IN (${selectedGrades.map(() => '?').join(',')})`;
          districtPpParams.push(...selectedGrades);
        }
        if (year) {
          districtWhereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
          districtPpParams.push(year, year);
        }
        const dpp = await executeQuery(`
          SELECT
            COUNT(*) as total_students,
            SUM(CASE WHEN avg_rit >= 251 THEN 1 ELSE 0 END) as proficient_plus_students
          FROM (
            SELECT a.student_id, AVG(a.rit_score) as avg_rit
            FROM assessments a
            JOIN users u ON a.student_id = u.id
            ${districtWhereClause}
            GROUP BY a.student_id
          ) per_student
        `, districtPpParams);
        const dRow = dpp[0] || {};
        const dTotal = Number(dRow.total_students ?? 0);
        if (dTotal > 0) {
          const dProf = Number(dRow.proficient_plus_students ?? 0);
          districtProficientPlus = {
            studentCount: dTotal,
            proficientPlusPct: Math.round((dProf / dTotal) * 100)
          };
        }
      } catch (proficientErr) {
        console.error('Error computing school/district Proficient+:', proficientErr);
      }
      
      console.log('Found', subjectPerformance.length, 'subjects with performance data');
      console.log('Found', districtPerformance.length, 'district averages');
      console.log('Found', schoolBreakdown.length, 'school breakdown records');
      
      // Debug: Log sample data
      if (districtPerformance.length > 0) {
        console.log('Sample district data:', districtPerformance[0]);
      }
      if (schoolBreakdown.length > 0) {
        console.log('Sample school breakdown:', schoolBreakdown[0]);
      }

      // Get growth rates - handle both BOY/EOY and Fall/Spring/Winter periods
      // Use subquery to avoid MySQL alias reference issues in HAVING/ORDER BY
      if (selectedSchools && selectedSchools.length > 1) {
        // Multiple schools selected - get growth rates for each school
        console.log('Getting school-specific growth rates for multiple schools');
        
        // Create a separate schoolGrowthRates array for school-specific data
        let schoolGrowthRates = [];
        
        for (const schoolId of selectedSchools) {
          let schoolWhereClause = 'WHERE a.rit_score IS NOT NULL AND u.school_id = ?';
          let schoolParams = [schoolId];
          
          if (selectedGrades.length === 1) {
            schoolWhereClause += ' AND u.grade_id = ?';
            schoolParams.push(selectedGrades[0]);
          } else if (selectedGrades.length > 1) {
            schoolWhereClause += ` AND u.grade_id IN (${selectedGrades.map(() => '?').join(',')})`;
            schoolParams.push(...selectedGrades);
          }
          if (year) {
            schoolWhereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
            schoolParams.push(year, year);
          }
          
          const schoolGrowthData = await executeQuery(`
            SELECT 
              subject_id,
              subject_name,
              boy_avg,
              eoy_avg,
              student_count,
              (eoy_avg - boy_avg) as growth,
              ? as school_id,
              (SELECT name FROM schools WHERE id = ?) as school_name
            FROM (
              SELECT 
                s.id as subject_id,
                s.name as subject_name,
                AVG(CASE 
                  WHEN a.assessment_period IN ('BOY', 'Fall') THEN a.rit_score 
                  ELSE NULL 
                END) as boy_avg,
                AVG(CASE 
                  WHEN a.assessment_period IN ('EOY', 'Spring') THEN a.rit_score 
                  ELSE NULL 
                END) as eoy_avg,
                COUNT(DISTINCT a.student_id) as student_count
              FROM assessments a
              JOIN users u ON a.student_id = u.id
              JOIN subjects s ON a.subject_id = s.id
              ${schoolWhereClause}
              GROUP BY s.id, s.name
            ) as subquery
            WHERE boy_avg IS NOT NULL AND eoy_avg IS NOT NULL AND boy_avg > 0 AND eoy_avg > 0
            ORDER BY (eoy_avg - boy_avg) DESC
          `, [...schoolParams, schoolId, schoolId]);
          
          schoolGrowthRates.push(...schoolGrowthData);
        }
        
        // Also get combined growth rates for comparison
        growthRates = await executeQuery(`
          SELECT 
            subject_id,
            subject_name,
            boy_avg,
            eoy_avg,
            student_count,
            (eoy_avg - boy_avg) as growth
          FROM (
            SELECT 
              s.id as subject_id,
              s.name as subject_name,
              AVG(CASE 
                WHEN a.assessment_period IN ('BOY', 'Fall') THEN a.rit_score 
                ELSE NULL 
              END) as boy_avg,
              AVG(CASE 
                WHEN a.assessment_period IN ('EOY', 'Spring') THEN a.rit_score 
                ELSE NULL 
              END) as eoy_avg,
              COUNT(DISTINCT a.student_id) as student_count
            FROM assessments a
            JOIN users u ON a.student_id = u.id
            JOIN subjects s ON a.subject_id = s.id
            ${whereClause}
            GROUP BY s.id, s.name
          ) as subquery
          WHERE boy_avg IS NOT NULL AND eoy_avg IS NOT NULL AND boy_avg > 0 AND eoy_avg > 0
          ORDER BY (eoy_avg - boy_avg) DESC
        `, params);
        
        // Add school growth rates to schoolBreakdown for frontend access
        schoolBreakdown.push(...schoolGrowthRates);
        console.log('School growth rates added to schoolBreakdown:', schoolGrowthRates.length);
      } else {
        // Single school or no school selection - get combined growth rates
        growthRates = await executeQuery(`
          SELECT 
            subject_id,
            subject_name,
            boy_avg,
            eoy_avg,
            student_count,
            (eoy_avg - boy_avg) as growth
          FROM (
            SELECT 
              s.id as subject_id,
              s.name as subject_name,
              AVG(CASE 
                WHEN a.assessment_period IN ('BOY', 'Fall') THEN a.rit_score 
                ELSE NULL 
              END) as boy_avg,
              AVG(CASE 
                WHEN a.assessment_period IN ('EOY', 'Spring') THEN a.rit_score 
                ELSE NULL 
              END) as eoy_avg,
              COUNT(DISTINCT a.student_id) as student_count
            FROM assessments a
            JOIN users u ON a.student_id = u.id
            JOIN subjects s ON a.subject_id = s.id
            ${whereClause}
            GROUP BY s.id, s.name
          ) as subquery
          WHERE boy_avg IS NOT NULL AND eoy_avg IS NOT NULL AND boy_avg > 0 AND eoy_avg > 0
          ORDER BY (eoy_avg - boy_avg) DESC
        `, params);
      }

      // Get year-over-year trends by (year, assessment_period) so x-axis shows 2022 BOY, 2022 EOY, etc.
      // Exclude NULL assessment_period so we get distinct BOY and EOY rows (no NULL group).
      yearTrends = await executeQuery(`
        SELECT 
          s.id as subject_id,
          s.name as subject_name,
          COALESCE(a.year, YEAR(a.created_at)) as year,
          a.assessment_period,
          AVG(a.rit_score) as average_rit_score,
          COUNT(DISTINCT a.student_id) as student_count
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        JOIN subjects s ON a.subject_id = s.id
        ${whereClause}
        AND a.assessment_period IS NOT NULL
        GROUP BY s.id, s.name, COALESCE(a.year, YEAR(a.created_at)), a.assessment_period
        HAVING AVG(a.rit_score) > 0
        ORDER BY COALESCE(a.year, YEAR(a.created_at)) ASC,
          CASE a.assessment_period WHEN 'BOY' THEN 1 WHEN 'EOY' THEN 2 ELSE 3 END ASC,
          s.name
      `, params);
      
      console.log(`Found ${growthRates.length} growth rate records and ${yearTrends.length} year trend records`);

    } catch (queryError) {
      console.error('🚨 CATCH BLOCK TRIGGERED in getSubjectPerformanceDashboard!');
      console.error('Query error details:', {
        message: queryError.message,
        code: queryError.code,
        sqlState: queryError.sqlState,
        sqlMessage: queryError.sqlMessage,
        errno: queryError.errno,
        stack: queryError.stack
      });
      
      console.log('CATCH BLOCK - Before resetting variables:');
      console.log('- districtPerformance length:', districtPerformance.length);
      console.log('- subjectPerformance length:', subjectPerformance.length);
      console.log('- schoolBreakdown length:', schoolBreakdown.length);
      console.log('- growthRates length:', growthRates.length);
      console.log('- yearTrends length:', yearTrends.length);
      
      // Return empty arrays if query fails - don't throw 500 error
      subjectPerformance = [];
      districtPerformance = [];
      schoolBreakdown = [];
      subjectBandDistribution = [];
      growthRates = [];
      yearTrends = [];
      
      console.log('CATCH BLOCK - After resetting variables:');
      console.log('- districtPerformance length:', districtPerformance.length);
      console.log('- schoolBreakdown length:', schoolBreakdown.length);
    }

    // Always return success with data (even if empty)
    console.log('Before response - districtPerformance length:', districtPerformance.length);
    console.log('Before response - districtPerformance data:', districtPerformance);
    console.log('Before response - schoolBreakdown length:', schoolBreakdown.length);
    console.log('Before response - schoolBreakdown data:', schoolBreakdown);
    
    const responseData = {
      subjectPerformance: subjectPerformance || [],
      districtPerformance: districtPerformance || [],
      schoolBreakdown: schoolBreakdown || [],
      subjectBandDistribution: subjectBandDistribution || [],
      schoolProficientPlus: schoolProficientPlus || [],
      districtProficientPlus: districtProficientPlus,
      growthRates: growthRates || [],
      yearTrends: yearTrends || []
    };
    
    console.log('Response data lengths:', {
      subjectPerformance: responseData.subjectPerformance.length,
      districtPerformance: responseData.districtPerformance.length,
      schoolBreakdown: responseData.schoolBreakdown.length,
      subjectBandDistribution: responseData.subjectBandDistribution.length,
      schoolProficientPlus: responseData.schoolProficientPlus.length,
      districtProficientPlus: responseData.districtProficientPlus ? 'set' : 'null',
      growthRates: responseData.growthRates.length,
      yearTrends: responseData.yearTrends.length
    });
    
    res.json(responseData);
  } catch (error) {
    console.error('Error in getSubjectPerformanceDashboard:', error);
    console.error('Full error:', {
      message: error.message,
      stack: error.stack,
      code: error.code,
      errno: error.errno
    });
    
    // Return empty data instead of 500 error so frontend can still render
    res.json({
      subjectPerformance: [],
      districtPerformance: [],
      schoolBreakdown: [],
      subjectBandDistribution: [],
      schoolProficientPlus: [],
      districtProficientPlus: null,
      growthRates: [],
      yearTrends: [],
      error: 'Failed to fetch data',
      message: error.message
    });
  }
};

export const getAchievementGapAnalysis = async (req, res) => {
  try {
    const { schoolId, gradeId, year } = req.query;
    
    let whereClause = 'WHERE a.rit_score IS NOT NULL';
    let params = [];
    
    if (schoolId) {
      whereClause += ' AND u.school_id = ?';
      params.push(schoolId);
    }
    if (gradeId) {
      whereClause += ' AND u.grade_id = ?';
      params.push(gradeId);
    }
    if (year) {
      whereClause += ' AND a.year = ?';
      params.push(year);
    }

    // Performance by school
    const schoolGaps = await executeQuery(`
      SELECT 
        s.id as school_id,
        s.name as school_name,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count,
        STDDEV_POP(a.rit_score) as standard_deviation
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      JOIN schools s ON u.school_id = s.id
      ${whereClause}
      GROUP BY s.id, s.name
      ORDER BY average_rit_score DESC
    `, params);

    // Performance by grade
    const gradeGaps = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count,
        STDDEV_POP(a.rit_score) as standard_deviation
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      JOIN grades g ON u.grade_id = g.id
      ${whereClause}
      GROUP BY g.id, g.display_name
      ORDER BY average_rit_score DESC
    `, params);

    // Performance by subject
    const subjectGaps = await executeQuery(`
      SELECT 
        s.id as subject_id,
        s.name as subject_name,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count,
        STDDEV_POP(a.rit_score) as standard_deviation
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      JOIN subjects s ON a.subject_id = s.id
      ${whereClause}
      GROUP BY s.id, s.name
      ORDER BY average_rit_score DESC
    `, params);

    res.json({
      schoolGaps,
      gradeGaps,
      subjectGaps
    });
  } catch (error) {
    console.error('Error in getAchievementGapAnalysis:', error);
    res.status(500).json({ error: 'Failed to fetch achievement gap data' });
  }
};

// Competency-Based Analytics Functions
export const getCompetencyMasteryReport = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId, year, parentId } = req.query;
    // Support multiple schools: schoolIds array or single schoolId
    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }
    
    console.log('[CompetencyMastery] Request filters:', { schoolId, gradeId, subjectId, year, parentId, selectedSchools });
    
    // First, check if we have any competency scores at all
    const totalScoresCheck = await executeQuery(`
      SELECT COUNT(*) as total FROM student_competency_scores WHERE final_score IS NOT NULL
    `);
    console.log('[CompetencyMastery] Total competency scores with final_score:', totalScoresCheck[0]?.total || 0);
    
    // Check assessments with rit_score
    const assessmentsWithRit = await executeQuery(`
      SELECT COUNT(*) as total FROM assessments WHERE rit_score IS NOT NULL
    `);
    console.log('[CompetencyMastery] Assessments with rit_score:', assessmentsWithRit[0]?.total || 0);
    
    // Debug: Check if competency scores are linked to assessments with rit_score
    const scoresWithRitAssessments = await executeQuery(`
      SELECT COUNT(*) as total 
      FROM student_competency_scores scs
      JOIN assessments a ON scs.assessment_id = a.id
      WHERE scs.final_score IS NOT NULL AND a.rit_score IS NOT NULL
    `);
    console.log('[CompetencyMastery] Competency scores linked to assessments with rit_score:', scoresWithRitAssessments[0]?.total || 0);
    
    // Debug: Sample some competency scores to see their structure
    const sampleScores = await executeQuery(`
      SELECT scs.id, scs.assessment_id, scs.competency_id, scs.final_score, 
             a.id as assessment_id_check, a.rit_score, a.subject_id, a.year, a.student_id,
             u.school_id, u.grade_id
      FROM student_competency_scores scs
      LEFT JOIN assessments a ON scs.assessment_id = a.id
      LEFT JOIN users u ON a.student_id = u.id
      WHERE scs.final_score IS NOT NULL
      LIMIT 5
    `);
    console.log('[CompetencyMastery] Sample competency scores:', JSON.stringify(sampleScores, null, 2));
    
    // Debug: Check if the assessment IDs from competency scores actually exist
    const assessmentIds = sampleScores.map(s => s.assessment_id).filter(Boolean);
    if (assessmentIds.length > 0) {
    }
    
    // Build school filter: none (all schools), single school, or multiple schools
    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    let params = [...schoolFilterParams];
    if (gradeId) params.push(gradeId);
    if (subjectId) params.push(subjectId);
    if (year) { params.push(year); params.push(year); }

    // Add parent_id filter - show all competencies with data (not just top-level)
    let competencyFilter = '';
    console.log('[CompetencyMastery] Showing all competencies with available data');

    // Competency mastery by competency (works for 0 schools = all, 1 school, or many schools)
    const filteredParams = params.filter(p => p !== undefined && p !== null);
    let competencyMastery = await executeQuery(`
      SELECT 
        c.id as competency_id,
        c.code as competency_code,
        c.name as competency_name,
        AVG(latest_scores.final_score) as average_score,
        COUNT(DISTINCT latest_scores.student_id) as student_count,
        SUM(CASE WHEN latest_scores.final_score >= 70 THEN 1 ELSE 0 END) as proficient_count,
        SUM(CASE WHEN latest_scores.final_score >= 50 AND latest_scores.final_score < 70 THEN 1 ELSE 0 END) as developing_count,
        SUM(CASE WHEN latest_scores.final_score < 50 THEN 1 ELSE 0 END) as struggling_count,
        ROUND(STDDEV(latest_scores.final_score), 2) as standard_deviation
      FROM (
        SELECT 
          scs1.competency_id,
          scs1.student_id,
          scs1.final_score
        FROM student_competency_scores scs1
        LEFT JOIN users u ON scs1.student_id = u.id
        LEFT JOIN assessments a ON scs1.assessment_id = a.id
        LEFT JOIN competencies c ON scs1.competency_id = c.id
        WHERE scs1.final_score IS NOT NULL
          ${schoolFilterSql}
          ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
          ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          ${year ? 'AND (a.year = ? OR a.year IS NULL)' : ''}
          ${competencyFilter}
          AND scs1.id = (
            SELECT scs2.id
            FROM student_competency_scores scs2
            WHERE scs2.competency_id = scs1.competency_id
              AND scs2.student_id = scs1.student_id
              AND scs2.final_score IS NOT NULL
            ORDER BY COALESCE(scs2.date_calculated, '1970-01-01') DESC, scs2.id DESC
            LIMIT 1
          )
      ) latest_scores
      JOIN competencies c ON latest_scores.competency_id = c.id
      GROUP BY c.id, c.code, c.name
      HAVING AVG(latest_scores.final_score) != 0
    `, filteredParams);
    
    console.log('[CompetencyMastery] Query result (direct student join):', competencyMastery.length, 'rows');

    // Competency mastery by school - join directly via student_id
    let schoolCompetencyMastery = await executeQuery(`
      SELECT 
        s.id as school_id,
        s.name as school_name,
        AVG(scs.final_score) as average_score,
        COUNT(DISTINCT scs.student_id) as student_count
      FROM student_competency_scores scs
      LEFT JOIN users u ON scs.student_id = u.id
      LEFT JOIN assessments a ON scs.assessment_id = a.id
      LEFT JOIN schools s ON u.school_id = s.id
      WHERE scs.final_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
        ${year ? 'AND (a.year = ? OR a.year IS NULL)' : ''}
      GROUP BY s.id, s.name
      ORDER BY s.name
    `, filteredParams);

    // Competency mastery by grade - join directly via student_id
    let gradeCompetencyMastery = await executeQuery(`
      SELECT 
        g.id as grade_id,
        g.display_name as grade_name,
        AVG(scs.final_score) as average_score,
        COUNT(DISTINCT scs.student_id) as student_count
      FROM student_competency_scores scs
      LEFT JOIN users u ON scs.student_id = u.id
      LEFT JOIN assessments a ON scs.assessment_id = a.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE scs.final_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
        ${year ? 'AND (a.year = ? OR a.year IS NULL)' : ''}
      GROUP BY g.id, g.display_name
      ORDER BY g.display_name
    `, filteredParams);

    // When 2+ schools selected, also return per-school competency mastery for comparison view
    let competencyMasteryBySchool = [];
    if (selectedSchools.length >= 2) {
      const baseSubquery = `
        SELECT scs1.competency_id, scs1.student_id, scs1.final_score
        FROM student_competency_scores scs1
        LEFT JOIN users u ON scs1.student_id = u.id
        LEFT JOIN assessments a ON scs1.assessment_id = a.id
        LEFT JOIN competencies c ON scs1.competency_id = c.id
        WHERE scs1.final_score IS NOT NULL
          AND u.school_id = ?
          ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
          ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          ${year ? 'AND (a.year = ? OR a.year IS NULL)' : ''}
          AND scs1.id = (
            SELECT scs2.id
            FROM student_competency_scores scs2
            WHERE scs2.competency_id = scs1.competency_id
              AND scs2.student_id = scs1.student_id
              AND scs2.final_score IS NOT NULL
            ORDER BY COALESCE(scs2.date_calculated, '1970-01-01') DESC, scs2.id DESC
            LIMIT 1
          )
      `;
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + selectedSchools.map(() => '?').join(',') + ')',
        selectedSchools
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of selectedSchools) {
        const schoolParams = [sid];
        if (gradeId) schoolParams.push(gradeId);
        if (subjectId) schoolParams.push(subjectId);
        if (year) { schoolParams.push(year); schoolParams.push(year); }
        const perSchoolParams = schoolParams.filter(p => p !== undefined && p !== null);
        const rows = await executeQuery(`
          SELECT
            c.id as competency_id,
            c.code as competency_code,
            c.name as competency_name,
            AVG(latest_scores.final_score) as average_score,
            COUNT(DISTINCT latest_scores.student_id) as student_count,
            SUM(CASE WHEN latest_scores.final_score >= 70 THEN 1 ELSE 0 END) as proficient_count,
            SUM(CASE WHEN latest_scores.final_score >= 50 AND latest_scores.final_score < 70 THEN 1 ELSE 0 END) as developing_count,
            SUM(CASE WHEN latest_scores.final_score < 50 THEN 1 ELSE 0 END) as struggling_count,
            ROUND(STDDEV(latest_scores.final_score), 2) as standard_deviation
          FROM ( ${baseSubquery} ) latest_scores
          JOIN competencies c ON latest_scores.competency_id = c.id
          GROUP BY c.id, c.code, c.name
          HAVING AVG(latest_scores.final_score) != 0
        `, perSchoolParams);
        competencyMasteryBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          competencyMastery: rows
        });
      }
    }

    // Debug: Check what competencies exist
    const competencyCheck = await executeQuery(`
      SELECT id, code, name FROM competencies ORDER BY id
    `);
    console.log('Available competencies:', competencyCheck);
    
    console.log('Competency Mastery Data:', competencyMastery);
    console.log('School Competency Mastery Data:', schoolCompetencyMastery);
    console.log('Grade Competency Mastery Data:', gradeCompetencyMastery);
    
    // Set cache-control headers to prevent caching of analytics data
    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    
    res.json({
      competencyMastery,
      schoolCompetencyMastery,
      gradeCompetencyMastery,
      competencyMasteryBySchool: competencyMasteryBySchool.length ? competencyMasteryBySchool : undefined
    });
  } catch (error) {
    console.error('Error in getCompetencyMasteryReport:', error);
    res.status(500).json({ error: 'Failed to fetch competency mastery data' });
  }
};

export const postCompetencyChartSummary = async (req, res) => {
  try {
    const { mode, entityAName, entityBName, competencies } = req.body || {};
    if (!entityAName || !Array.isArray(competencies) || competencies.length === 0) {
      return res.status(400).json({ error: 'Missing entityAName or competencies' });
    }
    const summary = await generateCompetencyChartSummary({
      mode: mode || (entityBName ? 'schools' : 'single'),
      entityAName: String(entityAName),
      entityBName: entityBName ? String(entityBName) : undefined,
      competencies: competencies.map(c => ({
        code: c.code || '',
        name: c.name || c.code || '',
        pctA: Number(c.pctA) || 0,
        pctB: c.pctB != null ? Number(c.pctB) : undefined
      }))
    });
    res.json({ summary: summary || '' });
  } catch (error) {
    console.error('Error in postCompetencyChartSummary:', error);
    res.status(500).json({ error: 'Failed to generate competency summary', summary: '' });
  }
};

/**
 * POST /admin/analytics/competency-overview-interpretations
 * Body: { items: [{ competencyId, competencyCode, competencyName, scorePct }], context: { schoolNames?, gradeName?, subjectName? } }
 * Returns: { interpretations: { [competencyId]: string } } — AI-generated actionable/suggestive text per competency
 */
export const postCompetencyOverviewInterpretations = async (req, res) => {
  try {
    const { items = [], context = {} } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Missing or empty items array' });
    }
    const schoolNames = Array.isArray(context.schoolNames) ? context.schoolNames : (context.schoolNames ? [context.schoolNames] : []);
    const gradeName = context.gradeName ? String(context.gradeName) : '';
    const subjectName = context.subjectName ? String(context.subjectName) : '';
    const ctx = { schoolNames, gradeName, subjectName };

    const normalizedItems = items.map((item) => ({
      competencyId: item.competencyId != null ? Number(item.competencyId) : null,
      competencyCode: item.competencyCode != null ? String(item.competencyCode) : '',
      competencyName: item.competencyName != null ? String(item.competencyName) : '',
      scorePct: Number(item.scorePct) || 0,
      // Optional child breakdown to guide parent interpretations
      children: Array.isArray(item.children)
        ? item.children.map((c) => ({
            competencyId: c.competencyId != null ? Number(c.competencyId) : null,
            competencyCode: c.competencyCode != null ? String(c.competencyCode) : '',
            competencyName: c.competencyName != null ? String(c.competencyName) : '',
            scorePct: Number(c.scorePct) || 0,
          })).filter((c) => c.competencyId != null)
        : []
    })).filter((item) => item.competencyId != null);

    const interpretations = await generateAdminCompetencyInterpretationsBatch({ items: normalizedItems, context: ctx });
    res.json({ interpretations });
  } catch (error) {
    console.error('Error in postCompetencyOverviewInterpretations:', error);
    res.status(500).json({ error: 'Failed to generate competency overview interpretations', interpretations: {} });
  }
};

/**
 * POST /admin/analytics/competency-actionables
 * Body: { context?: { schoolNames?, gradeName?, subjectName? }, frameworkName?, frameworkCode?, competencySummary? }
 * Returns: { actionables: string[] } — at least 5 AI-generated bullet points (where to improve, what to do)
 */
export const postCompetencyActionables = async (req, res) => {
  try {
    const { context = {}, frameworkName = '', frameworkCode = '', competencySummary = '' } = req.body || {};
    const schoolNames = Array.isArray(context.schoolNames) ? context.schoolNames : (context.schoolNames ? [context.schoolNames] : []);
    const gradeName = context.gradeName ? String(context.gradeName) : '';
    const subjectName = context.subjectName ? String(context.subjectName) : '';
    const actionables = await generateCompetencyActionables({
      context: { schoolNames, gradeName, subjectName },
      frameworkName: String(frameworkName),
      frameworkCode: String(frameworkCode),
      competencySummary: String(competencySummary),
    });
    res.json({ actionables: Array.isArray(actionables) ? actionables : [] });
  } catch (error) {
    console.error('Error in postCompetencyActionables:', error);
    res.status(500).json({ error: 'Failed to generate competency actionables', actionables: [] });
  }
};

// DOK (Depth of Knowledge) report: % correct by DOK level (1–4), optionally by school for 2-school comparison
export const getDokReport = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId, sectionId } = req.query;
    const rawSectionIds = req.query.sectionIds;
    const sectionIds =
      rawSectionIds == null
        ? []
        : (Array.isArray(rawSectionIds) ? rawSectionIds : [rawSectionIds])
            .map((v) => parseInt(v, 10))
            .filter((n) => !isNaN(n));
    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    let sectionFilterSql = '';
    let sectionFilterParams = [];
    if (sectionIds.length === 1) {
      sectionFilterSql = 'AND u.grade_section_id = ?';
      sectionFilterParams = [sectionIds[0]];
    } else if (sectionIds.length > 1) {
      const placeholders = sectionIds.map(() => '?').join(',');
      sectionFilterSql = `AND u.grade_section_id IN (${placeholders})`;
      sectionFilterParams = [...sectionIds];
    } else if (sectionId) {
      sectionFilterSql = 'AND u.grade_section_id = ?';
      sectionFilterParams = [parseInt(sectionId)];
    }

    const params = [...schoolFilterParams];
    if (gradeId) params.push(gradeId);
    if (sectionFilterParams.length) params.push(...sectionFilterParams);
    if (subjectId) params.push(subjectId);
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    // Aggregate: % correct per DOK level (1–4) for selected schools/grades
    const dokLevels = await executeQuery(`
      SELECT
        COALESCE(q.dok_level, 0) AS dok_level,
        COUNT(*) AS total,
        SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN questions q ON ar.question_id = q.id
      WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${sectionFilterSql}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY q.dok_level
      ORDER BY q.dok_level
    `, filteredParams);

    const dokLevelsFormatted = [1, 2, 3, 4].map(level => {
      const row = dokLevels.find(r => Number(r.dok_level) === level);
      const total = row ? Number(row.total) : 0;
      const correct = row ? Number(row.correct) : 0;
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
      return { dokLevel: level, total, correct, pct };
    });

    // Per-section: % correct per DOK level (1–4)
    const dokBySectionRows = await executeQuery(`
      SELECT
        u.grade_section_id AS section_id,
        COALESCE(gs.display_name, gs.name, 'No section') AS section_name,
        COALESCE(q.dok_level, 0) AS dok_level,
        COUNT(*) AS total,
        SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      LEFT JOIN grade_sections gs ON u.grade_section_id = gs.id
      JOIN questions q ON ar.question_id = q.id
      WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${sectionFilterSql}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY u.grade_section_id, section_name, q.dok_level
      ORDER BY section_name, q.dok_level
    `, filteredParams);

    const sectionMap = new Map();
    for (const r of dokBySectionRows) {
      const sid = r.section_id != null ? Number(r.section_id) : null;
      const sname = r.section_name || 'No section';
      const key = sid != null ? sid : sname;
      if (!sectionMap.has(key)) {
        sectionMap.set(key, { sectionId: sid, sectionName: sname, dokLevels: new Map() });
      }
      sectionMap.get(key).dokLevels.set(Number(r.dok_level), {
        dokLevel: Number(r.dok_level),
        total: Number(r.total || 0),
        correct: Number(r.correct || 0),
        pct: Number(r.total || 0) > 0 ? Math.round((Number(r.correct || 0) / Number(r.total || 0)) * 100) : 0
      });
    }

    const dokBySection = Array.from(sectionMap.values())
      .map((s) => ({
        sectionId: s.sectionId,
        sectionName: s.sectionName,
        dokLevels: [1, 2, 3, 4].map((lvl) => s.dokLevels.get(lvl) || ({ dokLevel: lvl, total: 0, correct: 0, pct: 0 }))
      }))
      .filter((s) => s.dokLevels.some((d) => Number(d.total) > 0));

    // When 2+ schools, also return per-school DOK for comparison
    let dokBySchool = [];
    if (selectedSchools.length >= 2) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + selectedSchools.map(() => '?').join(',') + ')',
        selectedSchools
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of selectedSchools) {
        const schoolParams = [sid];
        if (gradeId) schoolParams.push(gradeId);
        if (subjectId) schoolParams.push(subjectId);
        const perSchoolParams = schoolParams.filter(p => p !== undefined && p !== null);
        const rows = await executeQuery(`
          SELECT
            COALESCE(q.dok_level, 0) AS dok_level,
            COUNT(*) AS total,
            SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
          FROM assessment_responses ar
          JOIN assessments a ON ar.assessment_id = a.id
          JOIN users u ON a.student_id = u.id
          JOIN questions q ON ar.question_id = q.id
          WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
            AND (u.school_id = ? OR u.school_id IS NULL)
            ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
            ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          GROUP BY q.dok_level
          ORDER BY q.dok_level
        `, perSchoolParams);
        const levels = [1, 2, 3, 4].map(level => {
          const row = rows.find(r => Number(r.dok_level) === level);
          const total = row ? Number(row.total) : 0;
          const correct = row ? Number(row.correct) : 0;
          const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
          return { dokLevel: level, total, correct, pct };
        });
        dokBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          dokLevels: levels
        });
      }
    }

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      dokLevels: dokLevelsFormatted,
      dokBySection: dokBySection.length ? dokBySection : undefined,
      dokBySchool: dokBySchool.length ? dokBySchool : undefined
    });
  } catch (error) {
    console.error('Error in getDokReport:', error);
    res.status(500).json({ error: 'Failed to fetch DOK report data' });
  }
};

// Difficulty band report: % correct by RIT difficulty band (100-150, 151-200, 201-250, 251-300, 301-351)
const DIFFICULTY_BANDS = [
  { key: '100-150', low: 100, high: 150 },
  { key: '151-200', low: 151, high: 200 },
  { key: '201-250', low: 201, high: 250 },
  { key: '251-300', low: 251, high: 300 },
  { key: '301-351', low: 301, high: 351 }
];

function difficultyBandCase(alias = 'difficulty') {
  return DIFFICULTY_BANDS.map(
    (b) => `WHEN COALESCE(${alias}.question_difficulty, q.difficulty_level) BETWEEN ${b.low} AND ${b.high} THEN '${b.key}'`
  ).join(' ');
}

export const getDifficultyBandReport = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId } = req.query;
    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }
    let selectedGrades = [];
    if (req.query.gradeIds) {
      const raw = Array.isArray(req.query.gradeIds) ? req.query.gradeIds : [req.query.gradeIds];
      selectedGrades = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (gradeId) {
      selectedGrades = [parseInt(gradeId)].filter(id => !isNaN(id));
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    let gradeFilterSql = '';
    if (selectedGrades.length === 1) {
      gradeFilterSql = 'AND (u.grade_id = ? OR u.grade_id IS NULL)';
    } else if (selectedGrades.length > 1) {
      const placeholders = selectedGrades.map(() => '?').join(',');
      gradeFilterSql = `AND u.grade_id IN (${placeholders})`;
    }

    const params = [...schoolFilterParams];
    if (selectedGrades.length >= 1) params.push(...selectedGrades);
    if (subjectId) params.push(subjectId);
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    const bandCaseSql = `CASE ${difficultyBandCase('ar')} ELSE NULL END`;

    // Aggregate: % correct per difficulty band
    const bandRows = await executeQuery(`
      SELECT
        ${bandCaseSql} AS band_key,
        COUNT(*) AS total,
        SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN questions q ON ar.question_id = q.id
      WHERE (COALESCE(ar.question_difficulty, q.difficulty_level) BETWEEN 100 AND 351)
        ${schoolFilterSql}
        ${gradeFilterSql}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY band_key
      ORDER BY band_key
    `, filteredParams);

    const bands = DIFFICULTY_BANDS.map(({ key }) => {
      const row = bandRows.find(r => r.band_key === key);
      const total = row ? Number(row.total) : 0;
      const correct = row ? Number(row.correct) : 0;
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
      return { band: key, total, correct, pct };
    });

    // When 2 schools: per-school bands for comparison
    let bandsBySchool = [];
    if (selectedSchools.length >= 2) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + selectedSchools.map(() => '?').join(',') + ')',
        selectedSchools
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of selectedSchools) {
        const perParams = [sid];
        if (selectedGrades.length >= 1) perParams.push(...selectedGrades);
        if (subjectId) perParams.push(subjectId);
        const perSchoolParams = perParams.filter(p => p !== undefined && p !== null);
        const rows = await executeQuery(`
          SELECT
            ${bandCaseSql} AS band_key,
            COUNT(*) AS total,
            SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
          FROM assessment_responses ar
          JOIN assessments a ON ar.assessment_id = a.id
          JOIN users u ON a.student_id = u.id
          JOIN questions q ON ar.question_id = q.id
          WHERE (COALESCE(ar.question_difficulty, q.difficulty_level) BETWEEN 100 AND 351)
            AND (u.school_id = ? OR u.school_id IS NULL)
            ${gradeFilterSql}
            ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          GROUP BY band_key
          ORDER BY band_key
        `, perSchoolParams);
        const schoolBands = DIFFICULTY_BANDS.map(({ key }) => {
          const row = rows.find(r => r.band_key === key);
          const total = row ? Number(row.total) : 0;
          const correct = row ? Number(row.correct) : 0;
          const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
          return { band: key, total, correct, pct };
        });
        bandsBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          bands: schoolBands
        });
      }
    }

    // When 2 grades: per-grade bands for comparison
    let bandsByGrade = [];
    if (selectedGrades.length >= 2) {
      const gradeRows = await executeQuery(
        'SELECT id, display_name FROM grades WHERE id IN (' + selectedGrades.map(() => '?').join(',') + ')',
        selectedGrades
      );
      const gradeNameMap = Object.fromEntries(gradeRows.map(r => [r.id, r.display_name || `Grade ${r.id}`]));
      for (const gid of selectedGrades) {
        const perParams = [...schoolFilterParams, gid];
        if (subjectId) perParams.push(subjectId);
        const perGradeParams = perParams.filter(p => p !== undefined && p !== null);
        const rows = await executeQuery(`
          SELECT
            ${bandCaseSql} AS band_key,
            COUNT(*) AS total,
            SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
          FROM assessment_responses ar
          JOIN assessments a ON ar.assessment_id = a.id
          JOIN users u ON a.student_id = u.id
          JOIN questions q ON ar.question_id = q.id
          WHERE (COALESCE(ar.question_difficulty, q.difficulty_level) BETWEEN 100 AND 351)
            ${schoolFilterSql}
            AND (u.grade_id = ? OR u.grade_id IS NULL)
            ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          GROUP BY band_key
          ORDER BY band_key
        `, perGradeParams);
        const gradeBands = DIFFICULTY_BANDS.map(({ key }) => {
          const row = rows.find(r => r.band_key === key);
          const total = row ? Number(row.total) : 0;
          const correct = row ? Number(row.correct) : 0;
          const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
          return { band: key, total, correct, pct };
        });
        bandsByGrade.push({
          gradeId: gid,
          gradeName: gradeNameMap[gid] || `Grade ${gid}`,
          bands: gradeBands
        });
      }
    }

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      bands,
      bandsBySchool: bandsBySchool.length ? bandsBySchool : undefined,
      bandsByGrade: bandsByGrade.length ? bandsByGrade : undefined
    });
  } catch (error) {
    console.error('Error in getDifficultyBandReport:', error);
    res.status(500).json({ error: 'Failed to fetch difficulty band report data' });
  }
};

export const postDokChartSummary = async (req, res) => {
  try {
    const { mode, entityAName, entityBName, dokLevels } = req.body || {};
    if (!entityAName || !Array.isArray(dokLevels) || dokLevels.length === 0) {
      return res.status(400).json({ error: 'Missing entityAName or dokLevels' });
    }
    const summary = await generateDokChartSummary({
      mode: mode || (entityBName ? 'schools' : 'single'),
      entityAName: String(entityAName),
      entityBName: entityBName ? String(entityBName) : undefined,
      dokLevels: dokLevels.map(d => ({
        level: Number(d.level) || d.dokLevel,
        name: d.name || `DOK ${d.level || d.dokLevel}`,
        pctA: Number(d.pctA) || 0,
        pctB: d.pctB != null ? Number(d.pctB) : undefined
      }))
    });
    res.json({ summary: summary || '' });
  } catch (error) {
    console.error('Error in postDokChartSummary:', error);
    res.status(500).json({ error: 'Failed to generate DOK summary', summary: '' });
  }
};

// Lexile distribution: median, 25th/75th percentile, at-benchmark % (when grade selected). English only.
function percentile(sortedArr, p) {
  if (!sortedArr.length) return null;
  if (sortedArr.length === 1) return sortedArr[0];
  const idx = (sortedArr.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedArr[lo];
  return Math.round(sortedArr[lo] + (idx - lo) * (sortedArr[hi] - sortedArr[lo]));
}

export const getLexileDistributionReport = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId } = req.query;
    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }

    let englishSubjectId = subjectId ? parseInt(subjectId) : null;
    if (!englishSubjectId) {
      const subj = await executeQuery(
        "SELECT id FROM subjects WHERE LOWER(name) IN ('english', 'reading') LIMIT 1"
      );
      englishSubjectId = subj[0]?.id ? parseInt(subj[0].id) : null;
    }
    if (!englishSubjectId) {
      return res.json({
        lexile: null,
        lexileBySchool: undefined,
        message: 'No English/Reading subject found. Lexile is only available for English.'
      });
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    const params = [englishSubjectId, ...schoolFilterParams];
    if (gradeId) params.push(gradeId);
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    const rows = await executeQuery(`
      SELECT a.student_id, a.estimated_lexile AS lexile, a.date_taken, u.school_id
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? AND a.estimated_lexile IS NOT NULL AND a.rit_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
      ORDER BY a.student_id, a.date_taken DESC, a.id DESC
    `, filteredParams);

    const latestByStudent = new Map();
    for (const r of rows) {
      const sid = r.student_id;
      if (!latestByStudent.has(sid)) {
        latestByStudent.set(sid, { lexile: Number(r.lexile), school_id: r.school_id });
      }
    }
    const allLexiles = [...latestByStudent.values()].map(v => v.lexile).filter(l => !isNaN(l));

    let gradeLevel = null;
    if (gradeId) {
      const g = await executeQuery(
        'SELECT grade_level, display_name FROM grades WHERE id = ?',
        [gradeId]
      );
      if (g[0]) {
        if (g[0].grade_level != null && g[0].grade_level >= 1 && g[0].grade_level <= 12) {
          gradeLevel = g[0].grade_level;
        } else {
          const m = (g[0].display_name || '').match(/(\d+)/);
          if (m) {
            const num = parseInt(m[1], 10);
            if (num >= 1 && num <= 12) gradeLevel = num;
          }
        }
      }
    }

    const benchmark = gradeLevel ? getLexileBenchmarkForGrade(gradeLevel) : null;
    const sorted = [...allLexiles].sort((a, b) => a - b);
    const n = sorted.length;
    const median = percentile(sorted, 0.5);
    const p25 = percentile(sorted, 0.25);
    const p75 = percentile(sorted, 0.75);
    let atBenchmarkPct = null;
    if (benchmark && n > 0) {
      const inRange = allLexiles.filter(l => l >= benchmark.min && l <= benchmark.max).length;
      atBenchmarkPct = Math.round((inRange / n) * 100);
    }

    const lexile = n > 0 ? {
      n,
      median: median != null ? Math.round(median) : null,
      p25: p25 != null ? Math.round(p25) : null,
      p75: p75 != null ? Math.round(p75) : null,
      min: sorted.length > 0 ? Math.round(sorted[0]) : null,
      max: sorted.length > 0 ? Math.round(sorted[sorted.length - 1]) : null,
      atBenchmarkPct,
      benchmarkMin: benchmark?.min ?? null,
      benchmarkMax: benchmark?.max ?? null,
      gradeLevel
    } : null;

    let lexileBySchool = [];
    if (selectedSchools.length >= 1) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + selectedSchools.map(() => '?').join(',') + ')',
        selectedSchools
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of selectedSchools) {
        const bySchool = [...latestByStudent.values()].filter(v => v.school_id === sid);
        const arr = bySchool.map(v => v.lexile).filter(l => !isNaN(l));
        const sSorted = [...arr].sort((a, b) => a - b);
        const sn = sSorted.length;
        const sMedian = percentile(sSorted, 0.5);
        const sP25 = percentile(sSorted, 0.25);
        const sP75 = percentile(sSorted, 0.75);
        let sAtBenchmark = null;
        if (benchmark && sn > 0) {
          const inRange = arr.filter(l => l >= benchmark.min && l <= benchmark.max).length;
          sAtBenchmark = Math.round((inRange / sn) * 100);
        }
        lexileBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          n: sn,
          median: sMedian != null ? Math.round(sMedian) : null,
          p25: sP25 != null ? Math.round(sP25) : null,
          p75: sP75 != null ? Math.round(sP75) : null,
          min: sn > 0 && sSorted.length > 0 ? Math.round(sSorted[0]) : null,
          max: sn > 0 && sSorted.length > 0 ? Math.round(sSorted[sSorted.length - 1]) : null,
          atBenchmarkPct: sAtBenchmark
        });
      }
    }

    // Lexile band distribution: grade-aware bands so chart is visible for all grades (e.g. Grade 1: 100–400L, Grade 3: 290–920L)
    function getLexileBandsForGrade(level, benchMin, benchMax) {
      if (level != null && benchMin != null && benchMax != null) {
        const range = benchMax - benchMin;
        const step = Math.max(50, Math.round(range / 4));
        const bands = [];
        const low = Math.max(0, benchMin - step);
        const high = Math.min(10000, benchMax + step);
        if (low < benchMin) bands.push({ key: 'below', label: low === 0 ? `<${benchMin}L` : `${low}-${benchMin}L`, min: low, max: benchMin });
        for (let a = benchMin; a < benchMax; a += step) {
          const b = Math.min(a + step, benchMax);
          const key = `b_${a}`;
          bands.push({ key, label: `${a}-${b}L`, min: a, max: b });
        }
        if (benchMax < high) bands.push({ key: 'above', label: `>${benchMax}L`, min: benchMax, max: 10000 });
        if (bands.length < 3) return getLexileBandsForGrade(null, null, null);
        return bands;
      }
      return [
        { key: 'under600', label: '<600L', min: 0, max: 600 },
        { key: 'band600_700', label: '600-700L', min: 600, max: 700 },
        { key: 'band700_800', label: '700-800L', min: 700, max: 800 },
        { key: 'band800_900', label: '800-900L', min: 800, max: 900 },
        { key: 'band900_1000', label: '900-1000L', min: 900, max: 1000 },
        { key: 'band1000_1100', label: '1000-1100L', min: 1000, max: 1100 },
        { key: 'over1100', label: '>1100L', min: 1100, max: 10000 }
      ];
    }
    const benchMin = benchmark?.min ?? null;
    const benchMax = benchmark?.max ?? null;
    const LEXILE_BANDS = getLexileBandsForGrade(gradeLevel, benchMin, benchMax);
    function bucketLexile(l) {
      for (let i = 0; i < LEXILE_BANDS.length; i++) {
        const b = LEXILE_BANDS[i];
        if (l >= b.min && l < b.max) return b.key;
        if (b.max >= 10000 && l >= b.min) return b.key;
      }
      return LEXILE_BANDS[0]?.key ?? 'under600';
    }
    const districtCounts = {};
    LEXILE_BANDS.forEach(b => { districtCounts[b.key] = 0; });
    for (const l of allLexiles) {
      const k = bucketLexile(l);
      if (districtCounts[k] !== undefined) districtCounts[k]++;
    }
    const districtTotal = allLexiles.length || 1;
    const districtPcts = LEXILE_BANDS.map((b, i) => ({
      band: b.label,
      bandOrder: i,
      district: districtTotal > 0 ? Math.round((districtCounts[b.key] / districtTotal) * 100) : 0
    }));
    if (lexileBySchool.length > 0) {
      for (const s of lexileBySchool) {
        const schoolArr = [...latestByStudent.values()].filter(v => v.school_id === s.schoolId).map(v => v.lexile).filter(l => !isNaN(l));
        const schoolCounts = {};
        LEXILE_BANDS.forEach(b => { schoolCounts[b.key] = 0; });
        for (const l of schoolArr) schoolCounts[bucketLexile(l)]++;
        const schoolTotal = schoolArr.length;
        for (let i = 0; i < LEXILE_BANDS.length; i++) {
          const b = LEXILE_BANDS[i];
          districtPcts[i][s.schoolName] = schoolTotal > 0 ? Math.round((schoolCounts[b.key] / schoolTotal) * 100) : 0;
        }
      }
    }
    const lexileBandDistribution = districtPcts;

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      lexile,
      lexileBySchool: lexileBySchool.length ? lexileBySchool : undefined,
      lexileBandDistribution: lexileBandDistribution ?? undefined,
      gradeLevel,
      benchmarkMin: benchmark?.min ?? null,
      benchmarkMax: benchmark?.max ?? null
    });
  } catch (error) {
    console.error('Error in getLexileDistributionReport:', error);
    res.status(500).json({ error: 'Failed to fetch Lexile distribution' });
  }
};

// Lexile aggregate by grade and school (no grade filter): for "Median Lexile vs Benchmark Floor" and "Benchmark Gap" when no grade selected.
export const getLexileAggregateReport = async (req, res) => {
  try {
    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (req.query.schoolId) {
      selectedSchools = [parseInt(req.query.schoolId)].filter(id => !isNaN(id));
    }

    let englishSubjectId = req.query.subjectId ? parseInt(req.query.subjectId) : null;
    if (!englishSubjectId) {
      const subj = await executeQuery(
        "SELECT id FROM subjects WHERE LOWER(name) IN ('english', 'reading') LIMIT 1"
      );
      englishSubjectId = subj[0]?.id ? parseInt(subj[0].id) : null;
    }
    if (!englishSubjectId) {
      return res.json({
        grades: [],
        totalStudentsEla: 0,
        message: 'No English/Reading subject found. Lexile is only available for English.'
      });
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    const rows = await executeQuery(`
      SELECT a.student_id, a.estimated_lexile AS lexile, a.date_taken, u.school_id, u.grade_id
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? AND a.estimated_lexile IS NOT NULL AND a.rit_score IS NOT NULL
        ${schoolFilterSql}
      ORDER BY a.student_id, a.date_taken DESC, a.id DESC
    `, [englishSubjectId, ...schoolFilterParams]);

    const latestByStudent = new Map();
    for (const r of rows) {
      const sid = r.student_id;
      if (!latestByStudent.has(sid)) {
        latestByStudent.set(sid, {
          lexile: Number(r.lexile),
          school_id: r.school_id,
          grade_id: r.grade_id
        });
      }
    }

    const entries = [...latestByStudent.values()].filter(v => !isNaN(v.lexile));
    const gradeIdsInData = [...new Set(entries.map(e => e.grade_id).filter(Boolean))];

    // Fetch all grades that appear in data, and also all grades with grade_level 1-12 so we can return all 12 for the chart
    const allGradeRows = await executeQuery(
      'SELECT id, grade_level, display_name FROM grades WHERE grade_level >= 1 AND grade_level <= 12 ORDER BY grade_level'
    );
    const gradeIdToLevel = {};
    const levelToGradeId = {}; // first grade_id per level for CTA
    for (const g of allGradeRows) {
      let level = g.grade_level != null && g.grade_level >= 1 && g.grade_level <= 12 ? g.grade_level : null;
      if (level == null && g.display_name) {
        const m = String(g.display_name).match(/(\d+)/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num >= 1 && num <= 12) level = num;
        }
      }
      if (level != null) {
        gradeIdToLevel[g.id] = level;
        if (levelToGradeId[level] == null) levelToGradeId[level] = g.id;
      }
    }
    // If DB has no grades 1-12, build levelToGradeId from data so we at least have display names
    const gradeRowsInData = gradeIdsInData.length > 0
      ? await executeQuery(
          'SELECT id, grade_level, display_name FROM grades WHERE id IN (' + gradeIdsInData.map(() => '?').join(',') + ')',
          gradeIdsInData
        )
      : [];
    for (const g of gradeRowsInData) {
      let level = g.grade_level != null && g.grade_level >= 1 && g.grade_level <= 12 ? g.grade_level : null;
      if (level == null && g.display_name) {
        const m = String(g.display_name).match(/(\d+)/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num >= 1 && num <= 12) level = num;
        }
      }
      if (level != null) {
        gradeIdToLevel[g.id] = level;
        if (levelToGradeId[level] == null) levelToGradeId[level] = g.id;
      }
    }

    const schoolIds = [...new Set(entries.map(e => e.school_id).filter(Boolean))];
    let schoolNameMap = {};
    if (schoolIds.length > 0) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + schoolIds.map(() => '?').join(',') + ')',
        schoolIds
      );
      schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
    }

    // Build one row per grade level 1-12 so chart can show all 12 with connecting lines
    const gradesOut = [];
    for (let level = 1; level <= 12; level++) {
      const chartBench = getLexileChartBenchmarkForGrade(level);
      const atBench = getLexileBenchmarkForGrade(level);
      if (!chartBench || !atBench) continue;

      const inGrade = entries.filter(e => gradeIdToLevel[e.grade_id] === level);
      const lexiles = inGrade.map(e => e.lexile);
      const n = lexiles.length;

      const sorted = n > 0 ? [...lexiles].sort((a, b) => a - b) : [];
      const median = n > 0 ? percentile(sorted, 0.5) : null;
      const districtAtBenchmark = n > 0 ? lexiles.filter(l => l >= atBench.min && l <= atBench.max).length : 0;
      const atBenchmarkPct = n > 0 ? Math.round((districtAtBenchmark / n) * 100) : null;

      const bySchool = [];
      if (n > 0) {
        const schoolsInGrade = [...new Set(inGrade.map(e => e.school_id).filter(Boolean))];
        for (const sid of schoolsInGrade) {
          const schoolEntries = inGrade.filter(e => e.school_id === sid);
          const arr = schoolEntries.map(e => e.lexile);
          const sSorted = [...arr].sort((a, b) => a - b);
          const sn = sSorted.length;
          const sMedian = percentile(sSorted, 0.5);
          const inRange = arr.filter(l => l >= atBench.min && l <= atBench.max).length;
          bySchool.push({
            schoolId: sid,
            schoolName: schoolNameMap[sid] || `School ${sid}`,
            n: sn,
            median: sMedian != null ? Math.round(sMedian) : null,
            atBenchmarkPct: Math.round((inRange / sn) * 100)
          });
        }
        bySchool.sort((a, b) => (a.schoolName || '').localeCompare(b.schoolName || ''));
      }

      gradesOut.push({
        gradeId: levelToGradeId[level] ?? null,
        gradeLevel: level,
        displayName: `Grade ${level}`,
        benchmarkMin: atBench.min,
        benchmarkMax: atBench.max,
        benchmarkFloor: chartBench.floor,
        benchmarkTarget: chartBench.target,
        district: {
          n,
          median: median != null ? Math.round(median) : null,
          atBenchmarkPct
        },
        bySchool
      });
    }

    const totalStudentsEla = entries.length;

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      grades: gradesOut,
      totalStudentsEla
    });
  } catch (error) {
    console.error('Error in getLexileAggregateReport:', error);
    res.status(500).json({ error: 'Failed to fetch Lexile aggregate' });
  }
};

// Lexile growth over time (median by assessment period) for a single grade. English only.
export const getLexileGrowthOverTimeReport = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId } = req.query;
    if (!gradeId) {
      return res.json({ gradeLevel: null, benchmarkFloor: null, benchmarkTarget: null, periods: [] });
    }

    let selectedSchools = [];
    if (req.query.schoolIds) {
      const raw = Array.isArray(req.query.schoolIds) ? req.query.schoolIds : [req.query.schoolIds];
      selectedSchools = raw.map(id => parseInt(id)).filter(id => !isNaN(id));
    } else if (schoolId) {
      selectedSchools = [parseInt(schoolId)].filter(id => !isNaN(id));
    }

    let englishSubjectId = subjectId ? parseInt(subjectId) : null;
    if (!englishSubjectId) {
      const subj = await executeQuery(
        "SELECT id FROM subjects WHERE LOWER(name) IN ('english', 'reading') LIMIT 1"
      );
      englishSubjectId = subj[0]?.id ? parseInt(subj[0].id) : null;
    }
    if (!englishSubjectId) {
      return res.json({
        gradeLevel: null,
        benchmarkFloor: null,
        benchmarkTarget: null,
        periods: [],
        message: 'No English/Reading subject found. Lexile is only available for English.'
      });
    }

    const gradeRows = await executeQuery('SELECT grade_level, display_name FROM grades WHERE id = ? LIMIT 1', [gradeId]);
    let gradeLevel = null;
    if (gradeRows[0]) {
      if (gradeRows[0].grade_level != null && gradeRows[0].grade_level >= 1 && gradeRows[0].grade_level <= 12) {
        gradeLevel = gradeRows[0].grade_level;
      } else {
        const m = String(gradeRows[0].display_name || '').match(/(\d+)/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num >= 1 && num <= 12) gradeLevel = num;
        }
      }
    }
    const chartBench = gradeLevel ? getLexileChartBenchmarkForGrade(gradeLevel) : null;

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (selectedSchools.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [selectedSchools[0]];
    } else if (selectedSchools.length > 1) {
      const placeholders = selectedSchools.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...selectedSchools];
    }

    const rows = await executeQuery(
      `
        SELECT
          a.student_id,
          u.school_id,
          a.estimated_lexile AS lexile,
          a.date_taken,
          COALESCE(a.year, YEAR(a.date_taken)) AS year,
          COALESCE(a.assessment_period, '') AS assessment_period
        FROM assessments a
        JOIN users u ON a.student_id = u.id
        WHERE a.subject_id = ?
          AND a.estimated_lexile IS NOT NULL
          AND a.rit_score IS NOT NULL
          ${schoolFilterSql}
          AND (u.grade_id = ? OR u.grade_id IS NULL)
        ORDER BY year ASC, a.date_taken ASC, a.id ASC
      `,
      [englishSubjectId, ...schoolFilterParams, gradeId]
    );

    // Helper: normalize period if missing.
    function normalizePeriod(p, dateTaken) {
      const up = String(p || '').toUpperCase().trim();
      if (up === 'BOY' || up === 'MOY' || up === 'EOY') return up;
      const d = dateTaken ? new Date(dateTaken) : null;
      const m = d ? (d.getMonth() + 1) : null;
      if (m == null) return 'EOY';
      if (m <= 4) return 'BOY';
      if (m <= 8) return 'MOY';
      return 'EOY';
    }
    const periodOrder = { BOY: 1, MOY: 2, EOY: 3 };
    function periodLabel(period, y) {
      const yy = String(y ?? '').slice(-2);
      return `${period} ${yy}`;
    }

    // Group assessments by (year, period). For each group, take the latest per student to avoid duplicates.
    const groups = new Map(); // key -> Map(studentId -> { lexile, school_id, date_taken })
    for (const r of rows) {
      const y = Number(r.year);
      const p = normalizePeriod(r.assessment_period, r.date_taken);
      const key = `${y}\t${p}`;
      if (!groups.has(key)) groups.set(key, new Map());
      const m = groups.get(key);
      const sid = r.student_id;
      const prev = m.get(sid);
      if (!prev || new Date(r.date_taken).getTime() >= new Date(prev.date_taken).getTime()) {
        m.set(sid, { lexile: Number(r.lexile), school_id: r.school_id, date_taken: r.date_taken });
      }
    }

    const schoolIdsInUse = selectedSchools.length ? selectedSchools : [...new Set(rows.map(r => r.school_id).filter(Boolean))];
    let schoolNameMap = {};
    if (schoolIdsInUse.length > 0) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + schoolIdsInUse.map(() => '?').join(',') + ')',
        schoolIdsInUse
      );
      schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
    }

    const periods = [...groups.entries()]
      .map(([key, studentMap]) => {
        const [yStr, p] = key.split('\t');
        const y = Number(yStr);
        const entries = [...studentMap.values()].filter(v => !isNaN(v.lexile));
        const lexiles = entries.map(e => e.lexile);
        const sorted = lexiles.length ? [...lexiles].sort((a, b) => a - b) : [];
        const districtMedian = sorted.length ? percentile(sorted, 0.5) : null;

        const bySchool = [];
        if (schoolIdsInUse.length) {
          for (const sid of schoolIdsInUse) {
            const arr = entries.filter(e => e.school_id === sid).map(e => e.lexile).filter(l => !isNaN(l));
            const sSorted = arr.length ? [...arr].sort((a, b) => a - b) : [];
            const med = sSorted.length ? percentile(sSorted, 0.5) : null;
            bySchool.push({
              schoolId: sid,
              schoolName: schoolNameMap[sid] || `School ${sid}`,
              n: arr.length,
              median: med != null ? Math.round(med) : null
            });
          }
          bySchool.sort((a, b) => (a.schoolName || '').localeCompare(b.schoolName || ''));
        }
        return {
          year: y,
          assessmentPeriod: p,
          label: periodLabel(p, y),
          district: { n: lexiles.length, median: districtMedian != null ? Math.round(districtMedian) : null },
          bySchool: bySchool.length ? bySchool : undefined
        };
      })
      .sort((a, b) => (a.year - b.year) || ((periodOrder[a.assessmentPeriod] || 99) - (periodOrder[b.assessmentPeriod] || 99)));

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      gradeLevel,
      benchmarkFloor: chartBench?.floor ?? null,
      benchmarkTarget: chartBench?.target ?? null,
      periods
    });
  } catch (error) {
    console.error('Error in getLexileGrowthOverTimeReport:', error);
    res.status(500).json({ error: 'Failed to fetch Lexile growth over time' });
  }
};

export const postLexileChartSummary = async (req, res) => {
  try {
    const { mode, entityAName, entityBName, single, schools, benchmarkMin, benchmarkMax } = req.body || {};
    if (!entityAName) {
      return res.status(400).json({ error: 'Missing entityAName' });
    }
    const summary = await generateLexileChartSummary({
      mode: mode || (entityBName && schools?.length >= 2 ? 'schools' : 'single'),
      entityAName: String(entityAName),
      entityBName: entityBName ? String(entityBName) : undefined,
      single: single || undefined,
      schools: schools || undefined,
      benchmarkMin: benchmarkMin != null ? Number(benchmarkMin) : undefined,
      benchmarkMax: benchmarkMax != null ? Number(benchmarkMax) : undefined
    });
    res.json({ summary: summary || '' });
  } catch (error) {
    console.error('Error in postLexileChartSummary:', error);
    res.status(500).json({ error: 'Failed to generate Lexile summary', summary: '' });
  }
};

export const getCompetencyGrowthTracking = async (req, res) => {
  try {
    const { schoolId, gradeId, subjectId, competencyId } = req.query;
    
    let whereClause = 'WHERE scs.final_score IS NOT NULL';
    let params = [];
    
    if (schoolId) {
      whereClause += ' AND u.school_id = ?';
      params.push(schoolId);
    }
    if (gradeId) {
      whereClause += ' AND u.grade_id = ?';
      params.push(gradeId);
    }
    if (subjectId) {
      whereClause += ' AND a.subject_id = ?';
      params.push(subjectId);
    }
    if (competencyId) {
      whereClause += ' AND c.id = ?';
      params.push(competencyId);
    }

    // Competency growth over time
    const competencyGrowth = await executeQuery(`
      SELECT 
        c.id as competency_id,
        c.name as competency_name,
        a.assessment_period,
        a.year,
        AVG(scs.final_score) as average_score,
        COUNT(DISTINCT scs.student_id) as student_count
      FROM student_competency_scores scs
      JOIN assessments a ON scs.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN competencies c ON scs.competency_id = c.id
      ${whereClause}
      GROUP BY c.id, c.name, a.assessment_period, a.year
      ORDER BY c.name, a.year, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END
    `, params);

    // Competency correlation with overall Growth Metric scores.
    // Use a SQL-compatible Pearson formula instead of CORR() for MySQL compatibility.
    const competencyCorrelation = await executeQuery(`
      SELECT 
        c.id as competency_id,
        c.name as competency_name,
        AVG(scs.final_score) as avg_competency_score,
        AVG(a.rit_score) as avg_rit_score,
        COUNT(DISTINCT scs.student_id) as student_count,
        CASE
          WHEN (
            (COUNT(*) * SUM(scs.final_score * scs.final_score) - POW(SUM(scs.final_score), 2)) <= 0
            OR
            (COUNT(*) * SUM(a.rit_score * a.rit_score) - POW(SUM(a.rit_score), 2)) <= 0
          )
          THEN 0
          ELSE
            (
              (COUNT(*) * SUM(scs.final_score * a.rit_score) - SUM(scs.final_score) * SUM(a.rit_score))
              /
              SQRT(
                (COUNT(*) * SUM(scs.final_score * scs.final_score) - POW(SUM(scs.final_score), 2))
                *
                (COUNT(*) * SUM(a.rit_score * a.rit_score) - POW(SUM(a.rit_score), 2))
              )
            )
        END as correlation_coefficient
      FROM student_competency_scores scs
      JOIN assessments a ON scs.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN competencies c ON scs.competency_id = c.id
      ${whereClause}
      GROUP BY c.id, c.name
      ORDER BY ABS(correlation_coefficient) DESC
    `, params);

    res.json({
      competencyGrowth,
      competencyCorrelation
    });
  } catch (error) {
    console.error('Error in getCompetencyGrowthTracking:', error);
    res.status(500).json({ error: 'Failed to fetch competency growth data' });
  }
};

// Get student competency scores for admin
export const getStudentCompetencyScores = async (req, res) => {
  try {
    const { studentId, assessmentId } = req.query;
    
    if (!studentId && !assessmentId) {
      return res.status(400).json({
        error: 'Either studentId or assessmentId is required',
        code: 'MISSING_PARAMETER'
      });
    }

    let query, params;

    if (assessmentId) {
      // Get competency scores for a specific assessment
      query = `
        SELECT 
          scs.id,
          scs.competency_id as competencyId,
          c.code as competencyCode,
          c.name as competencyName,
          scs.questions_attempted as questionsAttempted,
          scs.questions_correct as questionsCorrect,
          scs.raw_score as rawScore,
          scs.weighted_score as weightedScore,
          scs.final_score as finalScore,
          scs.feedback_type as feedbackType,
          scs.feedback_text as feedbackText,
          scs.date_calculated as dateCalculated
        FROM student_competency_scores scs
        JOIN competencies c ON scs.competency_id = c.id
        WHERE scs.assessment_id = ?
        ORDER BY scs.final_score DESC
      `;
      params = [assessmentId];
    } else {
      // Get latest competency scores for a student
      query = `
        SELECT 
          scs.id,
          scs.competency_id as competencyId,
          c.code as competencyCode,
          c.name as competencyName,
          scs.questions_attempted as questionsAttempted,
          scs.questions_correct as questionsCorrect,
          scs.raw_score as rawScore,
          scs.weighted_score as weightedScore,
          scs.final_score as finalScore,
          scs.feedback_type as feedbackType,
          scs.feedback_text as feedbackText,
          scs.date_calculated as dateCalculated,
          a.id as assessmentId,
          a.assessment_period,
          a.year,
          s.name as subjectName
        FROM student_competency_scores scs
        JOIN competencies c ON scs.competency_id = c.id
        JOIN assessments a ON scs.assessment_id = a.id
        JOIN subjects s ON a.subject_id = s.id
        WHERE scs.student_id = ?
        ORDER BY a.date_taken DESC, scs.final_score DESC
      `;
      params = [studentId];
    }

    let competencyScores = await executeQuery(query, params);

    console.log('Admin - Competency scores from student_competency_scores:', competencyScores);

    // If no data in student_competency_scores, try assessment_competency_breakdown
    if (competencyScores.length === 0 && assessmentId) {
      const breakdownScores = await executeQuery(`
        SELECT 
          acb.id,
          acb.competency_id as competencyId,
          c.code as competencyCode,
          c.name as competencyName,
          acb.questions_attempted as questionsAttempted,
          acb.questions_correct as questionsCorrect,
          CASE WHEN acb.questions_attempted > 0 THEN (acb.questions_correct / acb.questions_attempted) * 100 ELSE 0 END as rawScore,
          CASE WHEN acb.total_weight > 0 THEN (acb.weighted_correct / acb.total_weight) * 100 ELSE 0 END as weightedScore,
          acb.competency_score as finalScore,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN 'strong'
            WHEN acb.competency_score >= c.neutral_threshold THEN 'neutral'
            ELSE 'growth'
          END as feedbackType,
          CASE 
            WHEN acb.competency_score >= c.strong_threshold THEN c.strong_description
            WHEN acb.competency_score >= c.neutral_threshold THEN c.neutral_description
            ELSE c.growth_description
          END as feedbackText,
          acb.created_at as dateCalculated
        FROM assessment_competency_breakdown acb
        JOIN competencies c ON acb.competency_id = c.id
        WHERE acb.assessment_id = ?
        ORDER BY acb.competency_score DESC
      `, [assessmentId]);

      competencyScores = breakdownScores;
    }

    console.log('Admin - Final competency scores being sent:', competencyScores);
    res.json(competencyScores);
  } catch (error) {
    console.error('Error fetching student competency scores:', error);
    res.status(500).json({
      error: 'Failed to fetch student competency scores',
      code: 'FETCH_STUDENT_COMPETENCY_ERROR'
    });
  }
};

// Import students from CSV
export const importStudentsFromCSV = async (req, res) => {
  try {
    const { csvData } = req.body;
    
    if (!csvData || !Array.isArray(csvData) || csvData.length === 0) {
      return res.status(400).json({
        error: 'CSV data is required and must be an array',
        code: 'INVALID_CSV_DATA'
      });
    }

    const results = {
      success: [],
      errors: [],
      summary: {
        total: csvData.length,
        successful: 0,
        failed: 0
      }
    };

    // Get all schools and grades for matching
    const schools = await executeQuery('SELECT id, name FROM schools');
    const grades = await executeQuery('SELECT id, display_name FROM grades');

    // Create lookup maps
    const schoolMap = new Map();
    const gradeMap = new Map();
    
    schools.forEach(school => {
      // Store both exact match and normalized versions
      schoolMap.set(school.name.toLowerCase().trim(), school.id);
      schoolMap.set(school.name.trim(), school.id);
    });
    
    grades.forEach(grade => {
      // Store both exact match and normalized versions
      gradeMap.set(grade.display_name.toLowerCase().trim(), grade.id);
      gradeMap.set(grade.display_name.trim(), grade.id);
    });

    // Process each row
    for (let i = 0; i < csvData.length; i++) {
      const row = csvData[i];
      const rowNumber = i + 1; // 1-based row number for error reporting
      
      try {
        // Validate required fields
        if (!row.firstName || !row.lastName || !row.username || !row.password) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required fields: firstName, lastName, username, and password are required',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Clean and validate data
        const firstName = row.firstName.trim();
        const lastName = row.lastName.trim();
        const username = row.username.trim();
        const password = row.password.trim();
        const schoolName = row.school ? row.school.trim() : '';
        const gradeName = row.grade ? row.grade.trim() : '';

        // Validate username uniqueness
        const existingUser = await executeQuery(
          'SELECT id FROM users WHERE username = ?',
          [username]
        );

        if (existingUser.length > 0) {
          results.errors.push({
            row: rowNumber,
            error: `Username '${username}' already exists`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Find school ID
        let schoolId = null;
        if (schoolName) {
          const normalizedSchoolName = schoolName.toLowerCase();
          schoolId = schoolMap.get(normalizedSchoolName) || schoolMap.get(schoolName);
          
          if (!schoolId) {
            // Try fuzzy matching
            const fuzzyMatch = schools.find(school => 
              school.name.toLowerCase().includes(normalizedSchoolName) ||
              normalizedSchoolName.includes(school.name.toLowerCase())
            );
            if (fuzzyMatch) {
              schoolId = fuzzyMatch.id;
            }
          }
        }

        // Find grade ID
        let gradeId = null;
        if (gradeName) {
          const normalizedGradeName = gradeName.toLowerCase();
          gradeId = gradeMap.get(normalizedGradeName) || gradeMap.get(gradeName);
          
          if (!gradeId) {
            // Try fuzzy matching for common grade patterns
            const fuzzyMatch = grades.find(grade => {
              const gradeLower = grade.display_name.toLowerCase();
              return gradeLower.includes(normalizedGradeName) ||
                     normalizedGradeName.includes(gradeLower) ||
                     gradeLower.replace(/\s+/g, '') === normalizedGradeName.replace(/\s+/g, '');
            });
            if (fuzzyMatch) {
              gradeId = fuzzyMatch.id;
            }
          }
        }

        // Create user
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const insertResult = await executeQuery(
          'INSERT INTO users (username, password, first_name, last_name, role, school_id, grade_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [username, hashedPassword, firstName, lastName, 'student', schoolId, gradeId]
        );

        const newUserId = insertResult.insertId;

        results.success.push({
          row: rowNumber,
          userId: newUserId,
          username,
          firstName,
          lastName,
          schoolId,
          gradeId,
          schoolName: schoolId ? schools.find(s => s.id === schoolId)?.name : null,
          gradeName: gradeId ? grades.find(g => g.id === gradeId)?.display_name : null
        });

        results.summary.successful++;

      } catch (error) {
        console.error(`Error processing row ${rowNumber}:`, error);
        results.errors.push({
          row: rowNumber,
          error: error.message || 'Unknown error occurred',
          data: row
        });
        results.summary.failed++;
      }
    }

    res.json({
      message: 'CSV import completed',
      results
    });

  } catch (error) {
    console.error('Error importing students from CSV:', error);
    res.status(500).json({
      error: 'Failed to import students from CSV',
      code: 'CSV_IMPORT_ERROR'
    });
  }
};

// Import questions from CSV
export const importQuestionsFromCSV = async (req, res) => {
  try {
    const { csvData } = req.body;
    const userId = req.user.id;
    
    if (!csvData || !Array.isArray(csvData) || csvData.length === 0) {
      return res.status(400).json({
        error: 'CSV data is required and must be an array',
        code: 'INVALID_CSV_DATA'
      });
    }

    const results = {
      success: [],
      errors: [],
      summary: {
        total: csvData.length,
        successful: 0,
        failed: 0
      }
    };

    // Get all subjects, grades, and competencies for matching
    const subjects = await executeQuery('SELECT id, name FROM subjects');
    const grades = await executeQuery('SELECT id, display_name FROM grades');
    const competencies = await executeQuery('SELECT id, code FROM competencies WHERE is_active = 1');

    // Create lookup maps
    const subjectMap = new Map();
    const gradeMap = new Map();
    const competencyMap = new Map();
    
    subjects.forEach(subject => {
      subjectMap.set(subject.name.toLowerCase().trim(), subject.id);
      subjectMap.set(subject.name.trim(), subject.id);
    });
    
    grades.forEach(grade => {
      gradeMap.set(grade.display_name.toLowerCase().trim(), grade.id);
      gradeMap.set(grade.display_name.trim(), grade.id);
    });
    
    competencies.forEach(competency => {
      competencyMap.set(competency.code.trim(), competency.id);
    });

    // Process each row
    for (let i = 0; i < csvData.length; i++) {
      const row = csvData[i];
      const rowNumber = i + 1; // 1-based row number for error reporting
      
      try {
        // Determine question type
        const questionType = (row.questionType || '').trim().toLowerCase();
        const isMultipleSelect = questionType === 'multipleselect' || questionType === 'multiple select' || !!row.correctAnswers;
        const isShortAnswer = questionType === 'shortanswer' || questionType === 'short answer';
        const isEssay = questionType === 'essay';
        const isFillInBlank = questionType === 'fillinblank' || questionType === 'fill in blank' || questionType === 'fill-in-blank' || !!row.blankOptions;
        const isMatching = questionType === 'matching' || !!row.leftItems || !!row.rightItems || !!row.correctPairs;
        // More flexible True/False detection - handle various formats
        // Check for True/False in multiple ways to ensure detection
        const normalizedQuestionType = questionType.replace(/[\s_\-]/g, ''); // Remove spaces, underscores, hyphens
        const isTrueFalse = questionType === 'truefalse' || 
                           questionType === 'true/false' || 
                           questionType === 'true false' || 
                           questionType === 'true-false' ||
                           questionType === 'true_false' ||
                           normalizedQuestionType === 'truefalse' ||
                           (questionType.includes('true') && questionType.includes('false'));
        const isTextBased = isShortAnswer || isEssay;
        
        let qType = 'MCQ';
        if (isMultipleSelect) {
          qType = 'MultipleSelect';
        } else if (isShortAnswer) {
          qType = 'ShortAnswer';
        } else if (isEssay) {
          qType = 'Essay';
        } else if (isFillInBlank) {
          qType = 'FillInBlank';
        } else if (isMatching) {
          qType = 'Matching';
        } else if (isTrueFalse) {
          qType = 'TrueFalse';
        }
        
        // Debug: Log question type detection for troubleshooting (can be removed in production)
        if (row.questionType) {
          const detectedTypes = {
            isMultipleSelect,
            isShortAnswer,
            isEssay,
            isFillInBlank,
            isMatching,
            isTrueFalse,
            finalType: qType
          };
          if (!isMultipleSelect && !isShortAnswer && !isEssay && !isFillInBlank && !isMatching && !isTrueFalse) {
            console.log(`Warning: Question type "${row.questionType}" (normalized: "${questionType}") not recognized, defaulting to MCQ. Detection:`, detectedTypes);
          }
        }

        // Validate required fields
        if (!row.subject || !row.grade || !row.questionText || !row.difficultyLevel) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required fields: subject, grade, questionText, and difficultyLevel are required',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // For text-based, FillInBlank, Matching, and TrueFalse questions, questionType is required
        if ((isTextBased || isFillInBlank || isMatching || isTrueFalse) && !row.questionType) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required field: questionType is required for Short Answer, Essay, Fill in the Blanks, Matching, and True/False questions',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Validate correct answer(s) based on question type
        if (isMultipleSelect && !row.correctAnswers) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required field: correctAnswers is required for Multiple Select questions',
            data: row
          });
          results.summary.failed++;
          continue;
        } else if (isFillInBlank && (!row.blankOptions || !row.blankCorrects)) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required fields: blankOptions and blankCorrects are required for Fill in the Blanks questions',
            data: row
          });
          results.summary.failed++;
          continue;
        } else if (isMatching && (!row.leftItems || !row.rightItems || !row.correctPairs)) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required fields: leftItems, rightItems, and correctPairs are required for Matching questions',
            data: row
          });
          results.summary.failed++;
          continue;
        } else if (isTrueFalse && !row.correctAnswer) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required field: correctAnswer is required for True/False questions (must be "true" or "false")',
            data: row
          });
          results.summary.failed++;
          continue;
        } else if (!isMultipleSelect && !isTextBased && !isFillInBlank && !isMatching && !isTrueFalse && !row.correctAnswer) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required field: correctAnswer is required for MCQ questions',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Validate options (not required for ShortAnswer/Essay/FillInBlank/Matching/TrueFalse)
        // Only require options for MCQ and MultipleSelect
        if (!isTextBased && !isFillInBlank && !isMatching && !isTrueFalse && !isMultipleSelect) {
          if (!row.optionA || !row.optionB || !row.optionC || !row.optionD) {
            results.errors.push({
              row: rowNumber,
              error: 'Missing required options: optionA, optionB, optionC, and optionD are required',
              data: row
            });
            results.summary.failed++;
            continue;
          }
        }
        
        // For MultipleSelect, still need options
        if (isMultipleSelect && (!row.optionA || !row.optionB || !row.optionC || !row.optionD)) {
          results.errors.push({
            row: rowNumber,
            error: 'Missing required options: optionA, optionB, optionC, and optionD are required for Multiple Select questions',
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Clean and validate data
        const subjectName = row.subject.trim();
        const gradeName = row.grade.trim();
        // Convert image placeholders to img tags in question text
        let questionText = row.questionText.trim();
        questionText = convertImagePlaceholders(questionText, req);
        const optionA = row.optionA ? row.optionA.trim() : '';
        const optionB = row.optionB ? row.optionB.trim() : '';
        const optionC = row.optionC ? row.optionC.trim() : '';
        const optionD = row.optionD ? row.optionD.trim() : '';
        const description = row.description ? row.description.trim() : '';
        const difficultyLevel = parseInt(row.difficultyLevel);
        const dokLevel = row.dokLevel ? parseInt(row.dokLevel) : null;
        // Initialize standard, standardFocus, and contentFocus early to avoid ReferenceError
        let standard = null;
        let standardFocus = null;
        let contentFocus = null;
        if (row.standard !== undefined && row.standard !== null) {
          standard = typeof row.standard === 'string' ? row.standard.trim() : String(row.standard).trim();
          if (standard === '') standard = null;
        }
        if (row.standardFocus !== undefined && row.standardFocus !== null) {
          standardFocus = typeof row.standardFocus === 'string' ? row.standardFocus.trim() : String(row.standardFocus).trim();
          if (standardFocus === '') standardFocus = null;
        }
        if (row.contentFocus !== undefined && row.contentFocus !== null) {
          contentFocus = typeof row.contentFocus === 'string' ? row.contentFocus.trim() : String(row.contentFocus).trim();
          if (contentFocus === '') contentFocus = null;
        }
        const lexile = (row.lexile !== undefined && row.lexile !== null && row.lexile !== '')
          ? Math.min(2000, Math.max(0, parseInt(String(row.lexile).trim(), 10)))
          : null;

        // Extract competency codes - handle both single and multiple codes
        const competencyCodes = [];
        if (row.competencyCodes) {
          // Split by comma and clean each code
          const codes = row.competencyCodes.split(',').map(code => code.trim()).filter(code => code);
          competencyCodes.push(...codes);
        }

        // Validate and process correct answer(s) based on question type
        let correctOptionIndices = [];
        let correctAnswerJSON = null;
        let questionMetadata = null;

        if (isFillInBlank) {
          // For FillInBlank: parse blankOptions and blankCorrects
          // blankOptions format: "opt1,opt2,opt3;opt1,opt2,opt3" (semicolon separates blanks)
          // blankCorrects format: "A;B" or "0;1" (semicolon separates correct answers)
          const blankOptionsStr = row.blankOptions.trim();
          const blankCorrectsStr = row.blankCorrects.trim();
          
          // Split by semicolon to get options for each blank
          const blankOptionsArray = blankOptionsStr.split(';').map(blk => blk.trim()).filter(blk => blk);
          const blankCorrectsArray = blankCorrectsStr.split(';').map(blk => blk.trim()).filter(blk => blk);
          
          if (blankOptionsArray.length === 0 || blankCorrectsArray.length === 0) {
            results.errors.push({
              row: rowNumber,
              error: 'Fill in the Blanks questions must have at least one blank with options and correct answer',
              data: row
            });
            results.summary.failed++;
            continue;
          }
          
          if (blankOptionsArray.length !== blankCorrectsArray.length) {
            results.errors.push({
              row: rowNumber,
              error: `Number of blanks in blankOptions (${blankOptionsArray.length}) does not match blankCorrects (${blankCorrectsArray.length})`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
          
          // Parse each blank
          const blanks = [];
          const allCorrectIndices = [];
          let hasError = false;
          
          for (let i = 0; i < blankOptionsArray.length; i++) {
            const optionsForBlank = blankOptionsArray[i].split(',').map(opt => opt.trim()).filter(opt => opt);
            const correctForBlank = blankCorrectsArray[i].trim().toUpperCase();
            
            if (optionsForBlank.length < 2) {
              results.errors.push({
                row: rowNumber,
                error: `Blank ${i + 1} must have at least 2 options`,
                data: row
              });
              hasError = true;
              break;
            }
            
            // Convert correct answer to index (A=0, B=1, C=2, D=3, or numeric 0,1,2,3)
            let correctIndex;
            if (['A', 'B', 'C', 'D'].includes(correctForBlank)) {
              correctIndex = correctForBlank === 'A' ? 0 : correctForBlank === 'B' ? 1 : correctForBlank === 'C' ? 2 : 3;
            } else if (!isNaN(parseInt(correctForBlank))) {
              correctIndex = parseInt(correctForBlank);
            } else {
              results.errors.push({
                row: rowNumber,
                error: `Blank ${i + 1} correct answer must be A, B, C, D, or a number (0-${optionsForBlank.length - 1})`,
                data: row
              });
              hasError = true;
              break;
            }
            
            if (correctIndex < 0 || correctIndex >= optionsForBlank.length) {
              results.errors.push({
                row: rowNumber,
                error: `Blank ${i + 1} correct index ${correctIndex} is out of range (0-${optionsForBlank.length - 1})`,
                data: row
              });
              hasError = true;
              break;
            }
            
            blanks.push({
              options: optionsForBlank,
              correctIndex: correctIndex
            });
            allCorrectIndices.push(correctIndex);
          }
          
          if (hasError) {
            results.summary.failed++;
            continue;
          }
          
          // Store in questionMetadata
          questionMetadata = {
            blanks: blanks
          };
          correctAnswerJSON = JSON.stringify(allCorrectIndices);
          correctOptionIndices = [allCorrectIndices[0]]; // First blank's index for backward compatibility
          
        } else if (isTextBased) {
          // For ShortAnswer and Essay, no correct answer needed
          // Store description in questionMetadata
          questionMetadata = {
            description: description,
            maxWords: isShortAnswer ? 100 : null // ShortAnswer has 100 word limit
          };
          correctOptionIndices = [0]; // Default for backward compatibility
          correctAnswerJSON = null;
        } else if (isMultipleSelect) {
          // For Multiple Select: parse JSON array format (e.g., "[A,C]" or "[A,B,C]") or comma-separated as fallback
          let correctAnswersStr = row.correctAnswers.trim();
          
          // Remove outer quotes if present (from CSV parsing)
          if ((correctAnswersStr.startsWith('"') && correctAnswersStr.endsWith('"')) ||
              (correctAnswersStr.startsWith("'") && correctAnswersStr.endsWith("'"))) {
            correctAnswersStr = correctAnswersStr.slice(1, -1).trim();
          }
          
          let answerLetters = [];
          
          // Try to parse as JSON array first
          try {
            const parsed = JSON.parse(correctAnswersStr);
            if (Array.isArray(parsed)) {
              answerLetters = parsed.map(a => String(a).trim().toUpperCase()).filter(a => a);
            } else {
              // If parsed but not array, treat as single value
              answerLetters = [String(parsed).trim().toUpperCase()];
            }
          } catch (e) {
            // If not JSON, check if it's in bracket format like "[A,B]" and extract
            if (correctAnswersStr.startsWith('[') && correctAnswersStr.endsWith(']')) {
              // Remove brackets and split by comma
              const inner = correctAnswersStr.slice(1, -1).trim();
              answerLetters = inner.split(',').map(a => a.trim().toUpperCase()).filter(a => a);
            } else {
              // Treat as comma-separated string (backward compatibility)
              answerLetters = correctAnswersStr.toUpperCase().split(',').map(a => a.trim()).filter(a => a);
            }
          }
          
          if (answerLetters.length === 0) {
            results.errors.push({
              row: rowNumber,
              error: 'Multiple Select questions must have at least one correct answer',
              data: row
            });
            results.summary.failed++;
            continue;
          }

          // Convert letters to indices
          let hasInvalidLetter = false;
          for (const letter of answerLetters) {
            // Clean the letter - remove any brackets, quotes, or extra characters
            const cleanLetter = letter.replace(/[\[\]\"\']/g, '').trim().toUpperCase();
            if (!['A', 'B', 'C', 'D'].includes(cleanLetter)) {
              results.errors.push({
                row: rowNumber,
                error: `Invalid correct answer letter: '${letter}'. Must be A, B, C, or D`,
                data: row
              });
              hasInvalidLetter = true;
              break;
            }
            const index = cleanLetter === 'A' ? 0 : cleanLetter === 'B' ? 1 : cleanLetter === 'C' ? 2 : 3;
            if (!correctOptionIndices.includes(index)) {
              correctOptionIndices.push(index);
            }
          }

          if (hasInvalidLetter) {
            results.summary.failed++;
            continue;
          }

          if (correctOptionIndices.length === 0) {
            results.summary.failed++;
            continue;
          }

          // Store as JSON array for Multiple Select
          correctAnswerJSON = JSON.stringify(correctOptionIndices);
        } else if (isMatching) {
          // For Matching: parse leftItems, rightItems, and correctPairs
          const leftItemsStr = row.leftItems.trim();
          const rightItemsStr = row.rightItems.trim();
          const correctPairsStr = row.correctPairs.trim();
          
          // Parse comma-separated items
          const leftItems = leftItemsStr.split(',').map(item => item.trim()).filter(item => item);
          const rightItems = rightItemsStr.split(',').map(item => item.trim()).filter(item => item);
          
          if (leftItems.length === 0 || rightItems.length === 0) {
            results.errors.push({
              row: rowNumber,
              error: 'Matching questions must have at least one item in both leftItems and rightItems',
              data: row
            });
            results.summary.failed++;
            continue;
          }
          
          if (leftItems.length !== rightItems.length) {
            results.errors.push({
              row: rowNumber,
              error: `Number of left items (${leftItems.length}) must match number of right items (${rightItems.length})`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
          
          // Parse correctPairs format: "0-0,1-1,2-2" (leftIndex-rightIndex pairs)
          const pairs = correctPairsStr.split(',').map(p => p.trim()).filter(p => p);
          const correctPairs = [];
          
          for (const pairStr of pairs) {
            const parts = pairStr.split('-');
            if (parts.length !== 2) {
              results.errors.push({
                row: rowNumber,
                error: `Invalid correctPairs format: '${pairStr}'. Expected format: "leftIndex-rightIndex" (e.g., "0-0,1-1")`,
                data: row
              });
              results.summary.failed++;
              continue;
            }
            
            const leftIdx = parseInt(parts[0].trim());
            const rightIdx = parseInt(parts[1].trim());
            
            if (isNaN(leftIdx) || isNaN(rightIdx)) {
              results.errors.push({
                row: rowNumber,
                error: `Invalid pair indices in '${pairStr}'. Must be numbers`,
                data: row
              });
              results.summary.failed++;
              continue;
            }
            
            if (leftIdx < 0 || leftIdx >= leftItems.length || rightIdx < 0 || rightIdx >= rightItems.length) {
              results.errors.push({
                row: rowNumber,
                error: `Pair '${pairStr}' has out-of-range indices. Left index must be 0-${leftItems.length - 1}, right index must be 0-${rightItems.length - 1}`,
                data: row
              });
              results.summary.failed++;
              continue;
            }
            
            correctPairs.push({ left: leftIdx, right: rightIdx });
          }
          
          if (correctPairs.length !== leftItems.length) {
            results.errors.push({
              row: rowNumber,
              error: `Number of correct pairs (${correctPairs.length}) must match number of items (${leftItems.length})`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
          
          // Store in questionMetadata
          questionMetadata = {
            leftItems: leftItems,
            rightItems: rightItems,
            correctPairs: correctPairs
          };
          correctAnswerJSON = JSON.stringify(correctPairs);
          correctOptionIndices = [correctPairs[0]?.right || 0]; // First pair's right index for backward compatibility
          
        } else if (isTrueFalse) {
          // For True/False: validate and process correctAnswer
          const correctAnswer = row.correctAnswer.trim().toLowerCase();
          if (correctAnswer !== 'true' && correctAnswer !== 'false') {
            results.errors.push({
              row: rowNumber,
              error: `Invalid correct answer: '${row.correctAnswer}'. Must be "true" or "false"`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
          correctOptionIndices = [correctAnswer === 'true' ? 0 : 1]; // 0 = True, 1 = False
          correctAnswerJSON = correctAnswer;
        } else {
          // For MCQ: single answer
          const correctAnswer = row.correctAnswer.trim().toUpperCase();
          if (!['A', 'B', 'C', 'D'].includes(correctAnswer)) {
            results.errors.push({
              row: rowNumber,
              error: `Invalid correct answer: '${correctAnswer}'. Must be A, B, C, or D`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
          const correctOptionIndex = correctAnswer === 'A' ? 0 : 
                                    correctAnswer === 'B' ? 1 : 
                                    correctAnswer === 'C' ? 2 : 3;
          correctOptionIndices = [correctOptionIndex];
        }

        // Validate difficulty level
        if (isNaN(difficultyLevel) || difficultyLevel < 100 || difficultyLevel > 350) {
          results.errors.push({
            row: rowNumber,
            error: `Invalid difficulty level: ${row.difficultyLevel}. Must be between 100 and 350`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Validate DOK level
        // Required for ShortAnswer and Essay, optional for other types
        if (isShortAnswer || isEssay) {
          if (dokLevel === null || isNaN(dokLevel) || dokLevel < 1 || dokLevel > 4) {
            results.errors.push({
              row: rowNumber,
              error: `DOK level is required and must be between 1 and 4 for Short Answer and Essay questions`,
              data: row
            });
            results.summary.failed++;
            continue;
          }
        } else if (dokLevel !== null && (isNaN(dokLevel) || dokLevel < 1 || dokLevel > 4)) {
          // If DOK is provided for other question types, validate it
          results.errors.push({
            row: rowNumber,
            error: `Invalid DOK level: ${row.dokLevel}. DOK level must be between 1 and 4 if provided`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Find subject ID
        const normalizedSubjectName = subjectName.toLowerCase();
        let subjectId = subjectMap.get(normalizedSubjectName) || subjectMap.get(subjectName);
        
        if (!subjectId) {
          // Try fuzzy matching
          const fuzzyMatch = subjects.find(subject => 
            subject.name.toLowerCase().includes(normalizedSubjectName) ||
            normalizedSubjectName.includes(subject.name.toLowerCase())
          );
          if (fuzzyMatch) {
            subjectId = fuzzyMatch.id;
          }
        }

        if (!subjectId) {
          results.errors.push({
            row: rowNumber,
            error: `Subject not found: '${subjectName}'`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Find grade ID
        const normalizedGradeName = gradeName.toLowerCase();
        let gradeId = gradeMap.get(normalizedGradeName) || gradeMap.get(gradeName);
        
        if (!gradeId) {
          // Try fuzzy matching for common grade patterns
          const fuzzyMatch = grades.find(grade => {
            const gradeLower = grade.display_name.toLowerCase();
            return gradeLower.includes(normalizedGradeName) ||
                   normalizedGradeName.includes(gradeLower) ||
                   gradeLower.replace(/\s+/g, '') === normalizedGradeName.replace(/\s+/g, '');
          });
          if (fuzzyMatch) {
            gradeId = fuzzyMatch.id;
          }
        }

        if (!gradeId) {
          results.errors.push({
            row: rowNumber,
            error: `Grade not found: '${gradeName}'`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        // Create options array (empty for text-based, FillInBlank, and Matching questions)
        // For TrueFalse, options are always ['True', 'False']
        let options = [];
        if (isTrueFalse) {
          options = ['True', 'False'];
        } else if (isTextBased || isFillInBlank || isMatching) {
          options = [];
        } else {
          options = [optionA, optionB, optionC, optionD];
        }

        // Store correct answer and metadata based on question type
        const correctOptionIndex = correctOptionIndices[0];
        let finalCorrectAnswer = null;
        if (isMultipleSelect || isMatching || isTrueFalse) {
          finalCorrectAnswer = correctAnswerJSON;
        }
        const finalQuestionMetadata = questionMetadata ? JSON.stringify(questionMetadata) : null;

        // Insert question - set dok_level for all question types (required for ShortAnswer/Essay, optional for others)
        const finalDokLevel = dokLevel !== null && !isNaN(dokLevel) ? dokLevel : null;
        const expectedTime = (row.expectedTimeSec !== undefined && row.expectedTimeSec !== null && Number(row.expectedTimeSec) >= 1)
          ? Math.min(3600, Math.max(1, Number(row.expectedTimeSec)))
          : 30;
        const feedbackCorrect = row.feedbackCorrect ? row.feedbackCorrect.trim() : null;
        const feedbackIncorrect = row.feedbackIncorrect ? row.feedbackIncorrect.trim() : null;

        // Duplicate check: same type, grade, question text, and options
        const duplicateCheck = await checkDuplicateQuestion(gradeId, qType, questionText, options, questionMetadata);
        if (duplicateCheck.duplicate) {
          results.errors.push({
            row: rowNumber,
            error: `This question already exists (duplicate of question ID ${duplicateCheck.existingId}). Please refactor the question and re-import.`,
            data: row
          });
          results.summary.failed++;
          continue;
        }

        const insertResult = await executeQuery(
          'INSERT INTO questions (subject_id, grade_id, question_text, question_type, options, correct_option_index, correct_answer, question_metadata, difficulty_level, dok_level, standard, standard_focus, content_focus, feedback_correct, feedback_incorrect, created_by, expected_time_sec, lexile) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [subjectId, gradeId, questionText, qType, JSON.stringify(options), correctOptionIndex, finalCorrectAnswer, finalQuestionMetadata, difficultyLevel, finalDokLevel, standard, standardFocus, contentFocus, feedbackCorrect, feedbackIncorrect, userId, expectedTime, lexile]
        );

        const newQuestionId = insertResult.insertId;

        // Process competency codes and create relationships
        const competencyIds = [];
        const foundCompetencies = [];
        const notFoundCompetencies = [];

        for (const code of competencyCodes) {
          const competencyId = competencyMap.get(code);
          if (competencyId) {
            competencyIds.push(competencyId);
            foundCompetencies.push(code);
          } else {
            notFoundCompetencies.push(code);
          }
        }

        // Insert competency relationships with equal weight distribution
        if (competencyIds.length > 0) {
          // Filter out invalid competency IDs (0, null, undefined) and duplicates
          const validCompetencyIds = competencyIds
            .filter(id => id && Number(id) > 0)
            .map(id => Number(id));
          
          // Remove duplicates
          const uniqueCompetencyIds = [...new Set(validCompetencyIds)];
          
          if (uniqueCompetencyIds.length > 0) {
            const weightPerCompetency = 100 / uniqueCompetencyIds.length; // Distribute weight equally
            
            for (const competencyId of uniqueCompetencyIds) {
              try {
                await executeQuery(
                  'INSERT IGNORE INTO questions_competencies (question_id, competency_id, weight) VALUES (?, ?, ?)',
                  [newQuestionId, competencyId, weightPerCompetency]
                );
              } catch (err) {
                // Log but don't fail the entire import if competency insertion fails
                console.error(`Failed to insert competency ${competencyId} for question ${newQuestionId}:`, err);
              }
            }
          }
        }

        // Format correct answer for display
        let correctAnswerDisplay = '-';
        if (isFillInBlank) {
          correctAnswerDisplay = row.blankCorrects || '-';
        } else if (isTextBased) {
          correctAnswerDisplay = description || 'AI Graded';
        } else if (isMultipleSelect) {
          correctAnswerDisplay = correctOptionIndices.map(idx => ['A', 'B', 'C', 'D'][idx]).join(',');
        } else if (isMatching) {
          correctAnswerDisplay = row.correctPairs || '-';
        } else if (isTrueFalse) {
          correctAnswerDisplay = row.correctAnswer || '-';
        } else {
          correctAnswerDisplay = ['A', 'B', 'C', 'D'][correctOptionIndex];
        }

        results.success.push({
          row: rowNumber,
          questionId: newQuestionId,
          questionText,
          subjectName: subjects.find(s => s.id === subjectId)?.name,
          gradeName: grades.find(g => g.id === gradeId)?.display_name,
          correctAnswer: correctAnswerDisplay,
          difficultyLevel,
          competencyCount: competencyIds.length,
          foundCompetencies,
          notFoundCompetencies
        });

        results.summary.successful++;

      } catch (error) {
        console.error(`Error processing row ${rowNumber}:`, error);
        results.errors.push({
          row: rowNumber,
          error: error.message || 'Unknown error occurred',
          data: row
        });
        results.summary.failed++;
      }
    }

    res.json({
      message: 'CSV import completed',
      results
    });

  } catch (error) {
    console.error('Error importing questions from CSV:', error);
    res.status(500).json({
      error: 'Failed to import questions from CSV',
      code: 'CSV_IMPORT_ERROR'
    });
  }
};

// Get student competency growth for admin
export const getStudentCompetencyGrowth = async (req, res) => {
  try {
    const { studentId, subjectId } = req.query;
    
    if (!studentId || !subjectId) {
      return res.status(400).json({
        error: 'Both studentId and subjectId are required',
        code: 'MISSING_PARAMETER'
      });
    }

    // Get all competency scores for this student and subject
    const competencyScores = await executeQuery(`
      SELECT 
        scs.competency_id as competencyId,
        c.code as competencyCode,
        c.name as competencyName,
        a.id as assessmentId,
        a.assessment_period as assessmentPeriod,
        a.year,
        a.date_taken as dateTaken,
        scs.final_score as finalScore,
        scs.feedback_type as feedbackType
      FROM student_competency_scores scs
      JOIN competencies c ON scs.competency_id = c.id
      JOIN assessments a ON scs.assessment_id = a.id
      WHERE scs.student_id = ? AND scs.subject_id = ?
      ORDER BY c.name, a.year, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END
    `, [studentId, subjectId]);

    // Group by competency and calculate growth trends
    const competencyGrowth = [];
    const competencyGroups = {};

    // Group scores by competency
    competencyScores.forEach(score => {
      if (!competencyGroups[score.competencyId]) {
        competencyGroups[score.competencyId] = {
          competencyId: score.competencyId,
          competencyCode: score.competencyCode,
          competencyName: score.competencyName,
          scores: []
        };
      }
      competencyGroups[score.competencyId].scores.push({
        assessmentId: score.assessmentId,
        assessmentPeriod: score.assessmentPeriod,
        year: score.year,
        dateTaken: score.dateTaken,
        finalScore: score.finalScore,
        feedbackType: score.feedbackType
      });
    });

    // Calculate growth trends and average scores
    Object.values(competencyGroups).forEach(competency => {
      const scores = competency.scores;
      const averageScore = scores.reduce((sum, s) => sum + s.finalScore, 0) / scores.length;
      
      // Determine growth trend
      let growthTrend = 'stable';
      if (scores.length >= 2) {
        const firstScore = scores[0].finalScore;
        const lastScore = scores[scores.length - 1].finalScore;
        const difference = lastScore - firstScore;
        
        if (difference > 5) {
          growthTrend = 'improving';
        } else if (difference < -5) {
          growthTrend = 'declining';
        }
      }

      // Generate overall feedback
      let overallFeedback = '';
      if (averageScore >= 80) {
        overallFeedback = `Excellent performance in ${competency.competencyName}. This student consistently demonstrates strong mastery of this skill area.`;
      } else if (averageScore >= 60) {
        overallFeedback = `Good performance in ${competency.competencyName}. This student shows solid understanding with room for continued growth.`;
      } else {
        overallFeedback = `Focus on improving ${competency.competencyName}. This area offers significant opportunities for development.`;
      }

      competencyGrowth.push({
        ...competency,
        averageScore: Math.round(averageScore * 10) / 10,
        growthTrend,
        overallFeedback
      });
    });

    res.json(competencyGrowth);
  } catch (error) {
    console.error('Error fetching student competency growth:', error);
    res.status(500).json({
      error: 'Failed to fetch student competency growth data',
      code: 'GROWTH_ERROR'
    });
  }
};

// Override AI grade for a specific student response
export const overrideAIGrade = async (req, res) => {
  try {
    const { assessmentId, questionId } = req.params;
    const { isCorrect, overrideReason } = req.body;

    // Validate required fields
    if (typeof isCorrect !== 'boolean' || !overrideReason || !overrideReason.trim()) {
      return res.status(400).json({
        error: 'Missing required fields: isCorrect (boolean) and overrideReason (string)',
        code: 'MISSING_FIELDS'
      });
    }

    // Find the existing response and get student ID from assessment
    const existingResponse = await executeQuery(`
      SELECT ar.id, ar.is_correct, ar.ai_grading_result, a.student_id
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      WHERE ar.assessment_id = ? AND ar.question_id = ?
    `, [assessmentId, questionId]);

    if (existingResponse.length === 0) {
      return res.status(404).json({
        error: 'Assessment response not found',
        code: 'RESPONSE_NOT_FOUND'
      });
    }

    const currentResponse = existingResponse[0];
    const studentId = currentResponse.student_id;

    // Update the response
    await executeQuery(`
      UPDATE assessment_responses 
      SET is_correct = ?, 
          admin_override = 1,
          admin_override_reason = ?,
          admin_override_timestamp = NOW()
      WHERE assessment_id = ? AND question_id = ?
    `, [isCorrect ? 1 : 0, overrideReason, assessmentId, questionId]);

    // Log the override
    await executeQuery(`
      INSERT INTO admin_grade_overrides 
      (assessment_id, question_id, student_id, original_is_correct, new_is_correct, override_reason, admin_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
    `, [assessmentId, questionId, studentId, currentResponse.is_correct, isCorrect ? 1 : 0, overrideReason, req.user.id]);

    // Recalculate assessment score and RIT score using proper algorithm
    const scoreResult = await executeQuery(`
      SELECT 
        COUNT(*) as total_questions,
        SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct_answers
      FROM assessment_responses 
      WHERE assessment_id = ?
    `, [assessmentId]);

    const { total_questions, correct_answers } = scoreResult[0];
    const newScore = correct_answers;

    // Get assessment mode to use correct RIT score calculation
    const assessmentResult = await executeQuery(`
      SELECT assessment_mode FROM assessments WHERE id = ?
    `, [assessmentId]);
    
    const assessmentMode = assessmentResult[0]?.assessment_mode || 'Adaptive';
    
    let ritScore;
    
    // Use same RIT calculation logic as studentController
    if (assessmentMode === 'Standard' && total_questions > 0) {
      const accuracy = correct_answers / total_questions;
      
      // Calculate average difficulty of CORRECT questions only
      const avgCorrectResult = await executeQuery(
        'SELECT AVG(question_difficulty) as avg_correct_difficulty FROM assessment_responses WHERE assessment_id = ? AND is_correct = 1',
        [assessmentId]
      );
      const avgCorrectDifficulty = avgCorrectResult[0].avg_correct_difficulty || 0;
      
      // Apply Standard mode formula:
      // FinalScore = (AvgDifficultyOfCorrectQuestions × Accuracy) + (100 × (1 - Accuracy))
      ritScore = Math.round((avgCorrectDifficulty * accuracy) + (100 * (1 - accuracy)));
      
      console.log(`[OVERRIDE-SCORE-Standard] Assessment ${assessmentId}: avgCorrect=${avgCorrectDifficulty}, accuracy=${accuracy}, score=${ritScore}`);
    } else {
      // For Adaptive mode: Use average difficulty of all attempted questions
      const avgResult = await executeQuery(
        'SELECT AVG(question_difficulty) as avg_difficulty FROM assessment_responses WHERE assessment_id = ?',
        [assessmentId]
      );
      ritScore = Math.round(avgResult[0].avg_difficulty || 0);
      console.log(`[OVERRIDE-SCORE-Adaptive] Assessment ${assessmentId}: avgDifficulty=${avgResult[0].avg_difficulty}, score=${ritScore}`);
    }

    // Update the assessment table with new score and proper RIT score
    await executeQuery(`
      UPDATE assessments 
      SET correct_answers = ?, 
          rit_score = ?
      WHERE id = ?
    `, [newScore, ritScore, assessmentId]);

    // Recompute Lexile estimate for English assessments (IRT)
    try {
      await computeAndSaveEstimatedLexile(assessmentId);
    } catch (lexileErr) {
      console.error('Lexile estimation failed on override (non-critical):', lexileErr);
    }

    res.json({
      message: 'Grade override successful',
      data: {
        assessmentId: parseInt(assessmentId),
        questionId: parseInt(questionId),
        studentId: studentId,
        originalIsCorrect: currentResponse.is_correct,
        newIsCorrect: isCorrect ? 1 : 0,
        overrideReason: overrideReason,
        updatedScore: {
          totalQuestions: total_questions,
          correctAnswers: correct_answers,
          assessmentMode: assessmentMode,
          ritScore: ritScore
        }
      }
    });

  } catch (error) {
    console.error('Error overriding grade:', error);
    res.status(500).json({
      error: 'Failed to override grade',
      code: 'OVERRIDE_ERROR'
    });
  }
};

// Get all submissions for admin submissions management
export const getAllSubmissions = async (req, res) => {
  try {
    const { page = 1, limit = 10, subject, student, search } = req.query;
    
    // Convert and validate pagination parameters
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit) || 10)); // Limit between 1-100
    const offset = (pageNum - 1) * limitNum;

    // Build WHERE conditions
    let whereConditions = ['a.rit_score IS NOT NULL', 'a.assessment_mode = ?'];
    let queryParams = ['Standard'];

    if (subject && subject !== 'all') {
      whereConditions.push('s.name = ?');
      queryParams.push(subject);
    }

    if (student && student !== 'all') {
      whereConditions.push('u.username = ?');
      queryParams.push(student);
    }

    if (search) {
      whereConditions.push('(u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ?)');
      const searchPattern = `%${search}%`;
      queryParams.push(searchPattern, searchPattern, searchPattern);
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

    // Get total count
    const countResult = await executeQuery(`
      SELECT COUNT(*) as total
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN users u ON a.student_id = u.id
      ${whereClause}
    `, queryParams);

    const total = countResult[0]?.total || 0;

    // Get paginated submissions
    const submissions = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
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
      ${whereClause}
      ORDER BY a.date_taken DESC
      LIMIT ${limitNum} OFFSET ${offset}
    `, queryParams);

    res.json({
      submissions,
      pagination: {
        currentPage: pageNum,
        totalPages: Math.ceil(total / limitNum),
        totalSubmissions: total,
        limit: limitNum
      }
    });
  } catch (error) {
    console.error('Error fetching all submissions:', error);
    res.status(500).json({
      error: 'Failed to fetch submissions',
      code: 'FETCH_SUBMISSIONS_ERROR'
    });
  }
};

// Get Lexile progression for any assessment (admin - no student ownership check)
export const getLexileProgressionAdmin = async (req, res) => {
  try {
    const assessmentId = parseInt(req.params.assessmentId, 10);
    if (isNaN(assessmentId)) {
      return res.status(400).json({ error: 'Invalid assessment ID', code: 'INVALID_ASSESSMENT_ID' });
    }
    const data = await getLexileProgression(assessmentId);
    if (!data) {
      return res.status(404).json({
        error: 'Lexile progression not available for this assessment',
        code: 'LEXILE_NOT_AVAILABLE'
      });
    }
    res.json(data);
  } catch (error) {
    console.error('Error fetching Lexile progression (admin):', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile progression',
      code: 'FETCH_LEXILE_PROGRESSION_ERROR'
    });
  }
};

// Get student's latest assessment that has estimated Lexile (for admin Lexile report)
export const getStudentLatestLexileAssessment = async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (isNaN(studentId)) {
      return res.status(400).json({ error: 'Invalid student ID', code: 'INVALID_STUDENT_ID' });
    }
    const rows = await executeQuery(
      `SELECT a.id, a.estimated_lexile, a.estimated_lexile_low, a.estimated_lexile_high,
              a.subject_id, a.assessment_period, a.year, s.name AS subject_name
       FROM assessments a
       JOIN subjects s ON a.subject_id = s.id
       WHERE a.student_id = ? AND a.estimated_lexile IS NOT NULL AND a.rit_score IS NOT NULL
       ORDER BY a.date_taken DESC, a.id DESC
       LIMIT 1`,
      [studentId]
    );
    if (rows.length === 0) {
      return res.status(404).json({
        error: 'No Lexile assessment found for this student',
        code: 'NO_LEXILE_ASSESSMENT'
      });
    }
    const a = rows[0];
    res.json({
      id: a.id,
      estimatedLexile: a.estimated_lexile,
      estimatedLexileLow: a.estimated_lexile_low,
      estimatedLexileHigh: a.estimated_lexile_high,
      subjectId: a.subject_id,
      subjectName: a.subject_name,
      assessmentPeriod: a.assessment_period,
      year: a.year
    });
  } catch (error) {
    console.error('Error fetching student latest Lexile assessment:', error);
    res.status(500).json({
      error: 'Failed to fetch student Lexile assessment',
      code: 'FETCH_STUDENT_LEXILE_ASSESSMENT_ERROR'
    });
  }
};

// Get student assessment responses (admin version - no student_id check)
export const getStudentAssessmentResponses = async (req, res) => {
  try {
    const { assessmentId } = req.params;

    // Get assessment details (admin can view any assessment)
    const currentAssessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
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
      WHERE a.id = ? AND a.rit_score IS NOT NULL
    `, [assessmentId]);

    if (currentAssessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessment = currentAssessment[0];

    // Get previous Growth Metric score
    const previousAssessment = await executeQuery(`
      SELECT rit_score, date_taken, assessment_period, year
      FROM assessments 
      WHERE student_id = ? 
      AND subject_id = ? 
      AND id != ? 
      AND rit_score IS NOT NULL
      ORDER BY year DESC, 
        CASE assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
        END DESC,
        date_taken DESC 
      LIMIT 1
    `, [assessment.student_id, assessment.subject_id, assessmentId]);

    // Get assessment mode and assignment info for option shuffling
    const assessmentInfo = await executeQuery(`
      SELECT assessment_mode, assignment_id 
      FROM assessments 
      WHERE id = ?
    `, [assessmentId]);
    
    const isStandardMode = assessmentInfo.length > 0 && assessmentInfo[0].assessment_mode === 'Standard';
    const assignmentId = assessmentInfo.length > 0 ? assessmentInfo[0].assignment_id : null;
    
    // Get option sequence if Standard mode
    let optionSequence = 'fixed';
    if (isStandardMode && assignmentId) {
      const assignmentInfo = await executeQuery(
        'SELECT option_sequence FROM assignments WHERE id = ?',
        [assignmentId]
      );
      if (assignmentInfo.length > 0) {
        optionSequence = assignmentInfo[0].option_sequence || 'fixed';
      }
    }

    // Get detailed response data including AI grading results
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        ar.question_difficulty,
        q.question_text,
        q.options,
        ar.selected_option_index,
        q.correct_option_index,
        q.correct_answer,
        q.question_type,
        q.question_metadata,
        ar.ai_grading_result,
        q.id as question_id
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentId]);

    // Calculate statistics
    const totalQuestions = assessment.total_questions;
    const correctAnswers = assessment.correct_answers;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const previousRIT = previousAssessment.length > 0 ? previousAssessment[0].rit_score : null;
    const currentRIT = assessment.rit_score;

    // Format responses for frontend
    const formattedResponses = responses.map(response => {
      // Parse AI grading result if available
      let aiGradingResult = null;
      if (response.ai_grading_result) {
        try {
          aiGradingResult = typeof response.ai_grading_result === 'string' 
            ? JSON.parse(response.ai_grading_result) 
            : response.ai_grading_result;
        } catch (e) {
          console.error('Error parsing AI grading result:', e);
        }
      }
      
      // Parse options
      let options = [];
      if (typeof response.options === 'string') {
        try {
          options = JSON.parse(response.options);
        } catch (parseError) {
          options = [];
        }
      } else {
        options = response.options || [];
      }
      
      // Parse question metadata
      let questionMetadata = null;
      if (response.question_metadata) {
        try {
          questionMetadata = typeof response.question_metadata === 'string' 
            ? JSON.parse(response.question_metadata) 
            : response.question_metadata;
        } catch (e) {
          console.error('Error parsing question_metadata:', e);
        }
      }
      
      // Parse selected answer based on question type
      let parsedSelectedAnswer = response.selected_option_index;
      let formattedSelectedAnswer = 'N/A';
      let formattedCorrectAnswer = 'N/A';
      
      try {
        if (typeof response.selected_option_index === 'string' && 
            (response.selected_option_index.startsWith('[') || response.selected_option_index.startsWith('{'))) {
          parsedSelectedAnswer = JSON.parse(response.selected_option_index);
        }
      } catch (e) {
        parsedSelectedAnswer = response.selected_option_index;
      }
      
      // Format answer display based on question type
      if (response.question_type === 'Matching') {
        // For Matching: selectedAnswer is array of right indices [0, 1, 2]
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.leftItems && questionMetadata?.rightItems) {
          const pairs = parsedSelectedAnswer.map((rightIdx, leftIdx) => {
            const numRightIdx = Number(rightIdx);
            if (isNaN(numRightIdx) || numRightIdx < 0 || numRightIdx >= questionMetadata.rightItems.length) {
              return 'N/A';
            }
            const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
            const rightItem = questionMetadata.rightItems[numRightIdx] || 'N/A';
            return `${leftItem} → ${rightItem}`;
          });
          formattedSelectedAnswer = pairs.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        // Format correct answer - check both correct_answer and correct_option_index
        if (questionMetadata?.leftItems && questionMetadata?.rightItems) {
          let correctPairs = [];
          let correctAnswerData = null;
          
          // Try correct_answer first (for Matching questions, this is where the pairs are stored)
          if (response.correct_answer) {
            try {
              correctAnswerData = typeof response.correct_answer === 'string' 
                ? JSON.parse(response.correct_answer) 
                : response.correct_answer;
            } catch (e) {
              console.error('Error parsing correct_answer for Matching:', e);
            }
          }
          
          // Fallback to correct_option_index if correct_answer is not available
          if (!correctAnswerData && response.correct_option_index) {
            try {
              correctAnswerData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
            } catch (e) {
              console.error('Error parsing correct_option_index for Matching:', e);
            }
          }
          
          if (correctAnswerData) {
            if (Array.isArray(correctAnswerData)) {
              // Format: [{left: 0, right: 1}, {left: 1, right: 0}]
              correctPairs = correctAnswerData.map((pair) => {
                const leftItem = questionMetadata.leftItems[pair.left] || 'N/A';
                const rightItem = questionMetadata.rightItems[pair.right] || 'N/A';
                return `${leftItem} → ${rightItem}`;
              });
            } else if (typeof correctAnswerData === 'string' && correctAnswerData.includes('-')) {
              // Format: "0-1,1-0" (left-right pairs)
              const pairs = correctAnswerData.split(',').map((pair) => {
                const [leftIdx, rightIdx] = pair.split('-').map(Number);
                const leftItem = questionMetadata.leftItems[leftIdx] || 'N/A';
                const rightItem = questionMetadata.rightItems[rightIdx] || 'N/A';
                return `${leftItem} → ${rightItem}`;
              });
              correctPairs = pairs;
            }
          }
          
          if (correctPairs.length > 0) {
            formattedCorrectAnswer = correctPairs.join(', ');
          }
        }
      } else if (response.question_type === 'FillInBlank') {
        // For FillInBlank: selectedAnswer is array of option indices for each blank [0, 1]
        if (Array.isArray(parsedSelectedAnswer) && parsedSelectedAnswer.length > 0 && questionMetadata?.blanks) {
          const answers = parsedSelectedAnswer.map((optionIdx, blankIdx) => {
            const numOptionIdx = Number(optionIdx);
            const blank = questionMetadata.blanks[blankIdx];
            if (blank && blank.options && !isNaN(numOptionIdx) && numOptionIdx >= 0 && numOptionIdx < blank.options.length) {
              return blank.options[numOptionIdx];
            }
            return 'N/A';
          });
          formattedSelectedAnswer = answers.join(', ');
        } else if (parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = 'Invalid answer format';
        }
        
        // Format correct answer
        if (questionMetadata?.blanks) {
          try {
            let correctIndices = [];
            if (response.correct_option_index) {
              const correctData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              correctIndices = Array.isArray(correctData) ? correctData : [correctData];
            }
            
            const correctAnswers = correctIndices.map((optionIdx, blankIdx) => {
              const blank = questionMetadata.blanks[blankIdx];
              if (blank && blank.options && blank.options[optionIdx]) {
                return blank.options[optionIdx];
              }
              return 'N/A';
            });
            if (correctAnswers.length > 0) {
              formattedCorrectAnswer = correctAnswers.join(', ');
            }
          } catch (e) {
            console.error('Error parsing correct answer for FillInBlank:', e);
          }
        }
      } else if (response.question_type === 'MultipleSelect') {
        if (Array.isArray(parsedSelectedAnswer) && options.length > 0) {
          const selectedOptions = parsedSelectedAnswer
            .map((idx) => options[idx])
            .filter((opt) => opt !== undefined)
            .join(', ');
          formattedSelectedAnswer = selectedOptions || 'N/A';
        }
        
        try {
          let correctIndices = [];
          
          // For MultipleSelect, check correct_answer first (JSON array of indices)
          if (response.correct_answer) {
            try {
              const correctData = typeof response.correct_answer === 'string' 
                ? JSON.parse(response.correct_answer) 
                : response.correct_answer;
              if (Array.isArray(correctData)) {
                correctIndices = correctData;
                console.log(`[MultipleSelect] Parsed correct_answer:`, correctIndices);
              }
            } catch (e) {
              console.error('Error parsing correct_answer for MultipleSelect:', e, 'Raw value:', response.correct_answer);
            }
          }
          
          // Fallback to correct_option_index if correct_answer is not available
          if (correctIndices.length === 0 && response.correct_option_index !== null && response.correct_option_index !== undefined) {
            try {
              const correctData = typeof response.correct_option_index === 'string' 
                ? JSON.parse(response.correct_option_index) 
                : response.correct_option_index;
              correctIndices = Array.isArray(correctData) ? correctData : [correctData];
              console.log(`[MultipleSelect] Using correct_option_index fallback:`, correctIndices);
            } catch (e) {
              console.error('Error parsing correct_option_index for MultipleSelect:', e, 'Raw value:', response.correct_option_index);
            }
          }
          
          if (correctIndices.length > 0 && options.length > 0) {
            const correctOptions = correctIndices
              .map((idx) => {
                const numIdx = Number(idx);
                return options[numIdx];
              })
              .filter((opt) => opt !== undefined && opt !== null);
            formattedCorrectAnswer = correctOptions.length > 0 ? correctOptions.join(', ') : 'N/A';
            console.log(`[MultipleSelect] Formatted correct answer:`, formattedCorrectAnswer, 'from indices:', correctIndices, 'options:', options);
          } else {
            console.log(`[MultipleSelect] No correct indices found. correct_answer:`, response.correct_answer, 'correct_option_index:', response.correct_option_index);
            formattedCorrectAnswer = 'N/A';
          }
        } catch (e) {
          console.error('Error parsing correct answer for MultipleSelect:', e);
          formattedCorrectAnswer = 'N/A';
        }
      } else if (response.question_type === 'TrueFalse') {
        // For True/False: option index 0 = "True", option index 1 = "False"
        if (parsedSelectedAnswer === 0 || parsedSelectedAnswer === '0') {
          formattedSelectedAnswer = 'True';
        } else if (parsedSelectedAnswer === 1 || parsedSelectedAnswer === '1') {
          formattedSelectedAnswer = 'False';
        } else if (typeof parsedSelectedAnswer === 'string' && parsedSelectedAnswer.toLowerCase() === 'true') {
          formattedSelectedAnswer = 'True';
        } else if (typeof parsedSelectedAnswer === 'string' && parsedSelectedAnswer.toLowerCase() === 'false') {
          formattedSelectedAnswer = 'False';
        } else if (options.length >= 2) {
          formattedSelectedAnswer = options[Number(parsedSelectedAnswer)] || 'N/A';
        }
        
        if (response.correct_option_index !== null && response.correct_option_index !== undefined) {
          // For True/False: option index 0 = "True", option index 1 = "False"
          if (response.correct_option_index === 0 || response.correct_option_index === '0') {
            formattedCorrectAnswer = 'True';
          } else if (response.correct_option_index === 1 || response.correct_option_index === '1') {
            formattedCorrectAnswer = 'False';
          } else if (options.length >= 2) {
            formattedCorrectAnswer = options[Number(response.correct_option_index)] || 'N/A';
          }
        }
      } else if (response.question_type === 'ShortAnswer' || response.question_type === 'Essay') {
        if (response.selected_option_index && typeof response.selected_option_index === 'string') {
          formattedSelectedAnswer = response.selected_option_index.trim();
        } else if (parsedSelectedAnswer && typeof parsedSelectedAnswer === 'string') {
          formattedSelectedAnswer = parsedSelectedAnswer.trim();
        } else {
          formattedSelectedAnswer = 'N/A';
        }
        formattedCorrectAnswer = 'N/A';
      } else {
        // For MCQ and other types
        let displayOptions = options;
        let displayCorrectIndex = response.correct_option_index;
        
        if (isStandardMode && optionSequence === 'random' && options.length > 0) {
          const seed = assignmentId * 1000000 + response.question_id * 1000 + assessment.student_id;
          const optionsWithIndex = options.map((opt, idx) => ({ opt, originalIdx: idx }));
          const shuffled = shuffleWithSeed([...optionsWithIndex], seed);
          
          displayOptions = shuffled.map((item) => item.opt);
          displayCorrectIndex = shuffled.findIndex(item => item.originalIdx === response.correct_option_index);
        }
        
        if (displayOptions.length > 0 && parsedSelectedAnswer !== null && parsedSelectedAnswer !== undefined) {
          formattedSelectedAnswer = displayOptions[Number(parsedSelectedAnswer)] || 'N/A';
        }
        
        if (displayOptions.length > 0 && displayCorrectIndex !== null && displayCorrectIndex !== undefined) {
          formattedCorrectAnswer = displayOptions[Number(displayCorrectIndex)] || 'N/A';
        }
      }
      
      // Convert image placeholders in question text and options
      let processedQuestionText = convertImagePlaceholders(response.question_text, req);
      let processedOptions = options.map((opt) => convertImagePlaceholders(opt, req));
      
      // Parse correctAnswer for Matching and MultipleSelect questions to return as array
      let parsedCorrectAnswer = response.correct_answer || response.correct_option_index;
      if ((response.question_type === 'Matching' || response.question_type === 'MultipleSelect') && parsedCorrectAnswer) {
        try {
          if (typeof parsedCorrectAnswer === 'string') {
            parsedCorrectAnswer = JSON.parse(parsedCorrectAnswer);
          }
        } catch (e) {
          console.error(`Error parsing correctAnswer for ${response.question_type}:`, e);
          // Keep as is if parsing fails
        }
      }
      
      return {
        questionNumber: response.question_order,
        questionId: response.question_id,
        isCorrect: response.is_correct,
        difficulty: response.question_difficulty,
        questionText: processedQuestionText,
        questionType: response.question_type,
        options: processedOptions,
        questionMetadata: questionMetadata,
        selectedAnswer: parsedSelectedAnswer,
        formattedSelectedAnswer: formattedSelectedAnswer,
        correctAnswer: parsedCorrectAnswer,
        formattedCorrectAnswer: formattedCorrectAnswer,
        aiGradingResult: aiGradingResult
      };
    });

    // Create difficulty progression data
    const difficultyProgression = responses.map(response => ({
      questionNumber: response.question_order,
      difficulty: response.question_difficulty,
      isCorrect: response.is_correct
    }));

    res.json({
      assessment: {
        id: assessment.id,
        studentId: assessment.student_id,
        subjectId: assessment.subject_id,
        subjectName: assessment.subject_name,
        period: assessment.assessment_period,
        year: assessment.year,
        dateTaken: assessment.date_taken,
        duration: assessment.duration_minutes,
        mode: assessment.assessment_mode || 'Adaptive',
        studentName: `${assessment.first_name || ''} ${assessment.last_name || ''}`.trim() || assessment.username
      },
      statistics: {
        totalQuestions,
        correctAnswers,
        incorrectAnswers,
        previousRIT,
        currentRIT,
        accuracy: Math.round((correctAnswers / totalQuestions) * 100)
      },
      responses: formattedResponses,
      difficultyProgression: difficultyProgression,
      previousAssessment: previousAssessment.length > 0 ? {
        ritScore: previousAssessment[0].rit_score,
        dateTaken: previousAssessment[0].date_taken,
        period: previousAssessment[0].assessment_period,
        year: previousAssessment[0].year
      } : null
    });

  } catch (error) {
    console.error('Error fetching student assessment responses:', error);
    res.status(500).json({
      error: 'Failed to fetch assessment responses',
      code: 'FETCH_RESPONSES_ERROR'
    });
  }
};

// Generate questions using AI
export const generateQuestions = async (req, res) => {
  try {
    const {
      subjectId,
      gradeId,
      questionTypes, // Array of {type: string, count: number}
      dokLevels, // Array of numbers [1,2,3,4] or ['all']
      standard,
      contextTopic,
      totalQuestions,
      difficultyRange,
      imagesAllowed,
      constraints,
      lexileMin,
      lexileMax,
      competencyIds: selectedCompetencyIds // Optional: only use these competencies for generation and linking (max 1-3 per question)
    } = req.body;

    // Validate required fields
    if (!subjectId || !gradeId || !questionTypes || !dokLevels || !totalQuestions) {
      return res.status(400).json({
        error: 'Missing required fields: subjectId, gradeId, questionTypes, dokLevels, totalQuestions',
        code: 'MISSING_FIELDS'
      });
    }

    // Validate questionTypes
    if (!Array.isArray(questionTypes) || questionTypes.length === 0) {
      return res.status(400).json({
        error: 'questionTypes must be a non-empty array',
        code: 'INVALID_QUESTION_TYPES'
      });
    }

    // Validate total matches sum of counts
    const totalFromTypes = questionTypes.reduce((sum, qt) => sum + (qt.count || 0), 0);
    if (totalFromTypes !== totalQuestions) {
      return res.status(400).json({
        error: `Total questions (${totalQuestions}) must match sum of question type counts (${totalFromTypes})`,
        code: 'QUESTION_COUNT_MISMATCH'
      });
    }

    // Get subject and grade names
    const subjects = await executeQuery('SELECT name FROM subjects WHERE id = ?', [subjectId]);
    const grades = await executeQuery('SELECT display_name FROM grades WHERE id = ?', [gradeId]);

    if (!subjects || subjects.length === 0) {
      return res.status(404).json({
        error: 'Subject not found',
        code: 'SUBJECT_NOT_FOUND'
      });
    }

    if (!grades || grades.length === 0) {
      return res.status(404).json({
        error: 'Grade not found',
        code: 'GRADE_NOT_FOUND'
      });
    }

    const subjectName = subjects[0].name;
    const gradeName = grades[0].display_name;

    const isEnglish = subjectName && String(subjectName).toLowerCase() === 'english';
    if (isEnglish) {
      const min = lexileMin != null && lexileMin !== '' ? parseInt(lexileMin, 10) : NaN;
      const max = lexileMax != null && lexileMax !== '' ? parseInt(lexileMax, 10) : NaN;
      if (isNaN(min) || isNaN(max) || min < 0 || max > 2000 || min > max) {
        return res.status(400).json({
          error: 'For English subject, lexileMin and lexileMax are required and must be valid (0–2000, min ≤ max). Use K12 Lexile scale.',
          code: 'LEXILE_REQUIRED_FOR_ENGLISH'
        });
      }
    }

    // Use selected competencies if provided; otherwise all active competencies
    let competencies;
    if (selectedCompetencyIds && Array.isArray(selectedCompetencyIds) && selectedCompetencyIds.length > 0) {
      const ids = selectedCompetencyIds.filter(id => id != null && Number(id) > 0).map(id => Number(id));
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        const rows = await executeQuery(
          `SELECT id, code, name, description FROM competencies WHERE is_active = 1 AND id IN (${placeholders}) ORDER BY code ASC`,
          ids
        );
        competencies = rows;
      }
    }
    if (!competencies || competencies.length === 0) {
      competencies = await executeQuery(
        'SELECT id, code, name, description FROM competencies WHERE is_active = 1 ORDER BY code ASC'
      );
    }

    // Generate questions using AI (only passed competencies are used; AI returns 1-3 per question)
    const generatedQuestions = await generateQuestionsAI({
      subjectId,
      subjectName,
      gradeId,
      gradeName,
      questionTypes,
      dokLevels,
      standard: standard || '',
      contextTopic: contextTopic || '',
      totalQuestions,
      competencies: competencies || [],
      options: {
        difficultyRange,
        imagesAllowed: imagesAllowed !== false, // Default to true unless explicitly false
        constraints: constraints || '',
        lexileMin: isEnglish && lexileMin != null && lexileMin !== '' ? parseInt(lexileMin, 10) : undefined,
        lexileMax: isEnglish && lexileMax != null && lexileMax !== '' ? parseInt(lexileMax, 10) : undefined
      }
    });

    // Return generated questions (they will be saved as drafts after admin approval)
    res.json({
      success: true,
      questions: generatedQuestions,
      count: generatedQuestions.length,
      message: `Successfully generated ${generatedQuestions.length} question(s)`
    });

  } catch (error) {
    console.error('Error generating questions:', error);
    res.status(500).json({
      error: 'Failed to generate questions',
      code: 'GENERATE_QUESTIONS_ERROR',
      details: error.message
    });
  }
};


// Get student distribution by grade
export const getStudentDistributionByGrade = async (req, res) => {
  try {
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId, 10) : null;
    
    // Build the WHERE clause based on schoolId
    const schoolFilter = schoolId ? 'AND u.school_id = ?' : '';
    const params = schoolId ? [schoolId] : [];

    // Get student count by grade
    // Using grade_id from users table directly
    const gradeDistribution = await executeQuery(`
      SELECT 
        u.grade_id,
        COUNT(u.id) as student_count
      FROM users u
      WHERE u.role = 'student'
      ${schoolFilter}
      GROUP BY u.grade_id
      ORDER BY u.grade_id ASC
    `, params);

    // Format the data for grades 1-12
    const formattedData = [];
    for (let i = 1; i <= 12; i++) {
      const gradeData = gradeDistribution.find(g => g.grade_id === i);
      formattedData.push({
        grade: i,
        gradeName: `Grade ${i}`,
        studentCount: gradeData ? gradeData.student_count : 0
      });
    }

    res.json({
      grades: formattedData,
      totalStudents: formattedData.reduce((sum, g) => sum + g.studentCount, 0),
      schoolId: schoolId || 'all'
    });
  } catch (error) {
    console.error('Error fetching student distribution by grade:', error);
    res.status(500).json({
      error: 'Failed to fetch student distribution data',
      code: 'FETCH_GRADE_DISTRIBUTION_ERROR',
      details: error.message
    });
  }
};

// Get teacher distribution by grade
export const getTeacherDistributionByGrade = async (req, res) => {
  try {
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId, 10) : null;
    
    // Build the WHERE clause based on schoolId (filter using users.school_id so
    // deleted teachers or teachers from other schools are not counted)
    const schoolFilter = schoolId ? 'AND u.school_id = ?' : '';
    const params = schoolId ? [schoolId] : [];

    // Get teacher count by grade.
    // We join through the users table so that:
    // - only current teachers (role = 'teacher') are counted
    // - deleted teachers (no user row) are automatically excluded
    const gradeDistribution = await executeQuery(`
      SELECT 
        g.grade_level AS grade_id,
        COUNT(DISTINCT u.id) AS teacher_count
      FROM users u
      JOIN teacher_grade_assignments tga ON u.id = tga.teacher_id
      JOIN grades g ON tga.grade_id = g.id
      WHERE u.role = 'teacher'
        AND g.grade_level IS NOT NULL
        ${schoolFilter}
      GROUP BY g.grade_level
      ORDER BY g.grade_level ASC
    `, params);

    // Format the data for grades 1-12, ensuring all grades are included with 0 counts
    const formattedData = [];
    for (let i = 1; i <= 12; i++) {
      const gradeData = gradeDistribution.find(g => g.grade_id === i);
      formattedData.push({
        grade: i,
        gradeName: `Grade ${i}`,
        teacherCount: gradeData ? parseInt(gradeData.teacher_count, 10) : 0
      });
    }

    res.json({
      grades: formattedData,
      totalTeachers: formattedData.reduce((sum, g) => sum + g.teacherCount, 0),
      schoolId: schoolId || 'all'
    });
  } catch (error) {
    console.error('Error fetching teacher distribution by grade:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher distribution data',
      code: 'FETCH_TEACHER_GRADE_DISTRIBUTION_ERROR',
      details: error.message
    });
  }
};

// Get subject-wise assessment report (student assessments by schools and grades)
export const getSubjectWiseAssignmentReport = async (req, res) => {
  try {
    const { subjectId, gradeId, schoolId } = req.query;

    // Build dynamic WHERE clause
    let whereConditions = ['a.rit_score IS NOT NULL']; // Only completed assessments
    let params = [];

    if (subjectId) {
      whereConditions.push('a.subject_id = ?');
      params.push(parseInt(subjectId));
    }

    if (gradeId) {
      whereConditions.push('a.grade_id = ?');
      params.push(parseInt(gradeId));
    }

    if (schoolId) {
      whereConditions.push('u.school_id = ?');
      params.push(parseInt(schoolId));
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

    // Get assessments with their details
    const query = `
      SELECT 
        a.id as assessment_id,
        a.assessment_period,
        a.year,
        a.assessment_mode,
        s.id as subject_id,
        s.name as subject_name,
        g.id as grade_id,
        g.display_name as grade_name,
        g.grade_level,
        a.total_questions,
        a.correct_answers,
        a.time_limit_minutes,
        a.duration_minutes,
        a.rit_score,
        a.date_taken,
        u.id as student_id,
        u.username,
        u.first_name,
        u.last_name,
        sch.id as school_id,
        sch.name as school_name,
        st.name as school_type,
        ROUND((a.correct_answers / a.total_questions) * 100, 2) as accuracy_percentage
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      JOIN users u ON a.student_id = u.id
      LEFT JOIN schools sch ON u.school_id = sch.id
      LEFT JOIN school_types st ON sch.school_type_id = st.id
      ${whereClause}
      ORDER BY s.name, g.grade_level, a.date_taken DESC
    `;

    const assessments = await executeQuery(query, params);

    // Group by subject
    const groupedBySubject = assessments.reduce((acc, assessment) => {
      if (!acc[assessment.subject_name]) {
        acc[assessment.subject_name] = {
          subjectId: assessment.subject_id,
          subjectName: assessment.subject_name,
          assessments: []
        };
      }
      acc[assessment.subject_name].assessments.push(assessment);
      return acc;
    }, {});

    // Calculate summary statistics
    const totalAssessments = assessments.length;
    const totalStudents = new Set(assessments.map(a => a.student_id)).size;
    const averageAccuracy = assessments.length > 0
      ? assessments.reduce((sum, a) => sum + parseFloat(a.accuracy_percentage), 0) / assessments.length
      : 0;

    res.json({
      success: true,
      data: Object.values(groupedBySubject),
      totalAssessments,
      totalStudents,
      averageAccuracy: Math.round(averageAccuracy * 100) / 100,
      filters: {
        subjectId: subjectId || null,
        gradeId: gradeId || null,
        schoolId: schoolId || null
      }
    });

  } catch (error) {
    console.error('Error fetching subject-wise assessment report:', error);
    res.status(500).json({
      error: 'Failed to fetch assessment report',
      code: 'FETCH_ASSESSMENT_REPORT_ERROR',
      details: error.message
    });
  }
};

// Subject-wise Question Report for Admin Dashboard
export const getSubjectWiseQuestionReport = async (req, res) => {
  try {
    const { subjectId = 'all', questionType = 'all', dokLevel = 'all' } = req.query;

    const where = [];
    const params = [];

    if (subjectId !== 'all') {
      where.push('q.subject_id = ?');
      params.push(Number(subjectId));
    }
    if (questionType !== 'all') {
      where.push('q.question_type = ?');
      params.push(String(questionType));
    }
    if (dokLevel !== 'all') {
      where.push('q.dok_level = ?');
      params.push(Number(dokLevel));
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [subjectCounts, questionTypeCounts, dokLevelCounts, totalRows, subjects, questionTypes] = await Promise.all([
      executeQuery(
        `
        SELECT
          s.id AS subjectId,
          s.name AS subjectName,
          COUNT(q.id) AS count
        FROM questions q
        JOIN subjects s ON s.id = q.subject_id
        ${whereClause}
        GROUP BY s.id, s.name
        ORDER BY count DESC, s.name ASC
        `,
        params
      ),
      executeQuery(
        `
        SELECT
          COALESCE(q.question_type, 'Unknown') AS questionType,
          COUNT(q.id) AS count
        FROM questions q
        ${whereClause}
        GROUP BY COALESCE(q.question_type, 'Unknown')
        ORDER BY count DESC
        `,
        params
      ),
      executeQuery(
        `
        SELECT
          CASE
            WHEN q.dok_level IS NULL THEN 0
            ELSE q.dok_level
          END AS dokLevel,
          COUNT(q.id) AS count
        FROM questions q
        ${whereClause}
        GROUP BY CASE WHEN q.dok_level IS NULL THEN 0 ELSE q.dok_level END
        ORDER BY dokLevel ASC
        `,
        params
      ),
      executeQuery(
        `
        SELECT COUNT(q.id) AS total
        FROM questions q
        ${whereClause}
        `,
        params
      ),
      executeQuery(
        `
        SELECT id, name
        FROM subjects
        ORDER BY name ASC
        `
      ),
      executeQuery(
        `
        SELECT DISTINCT COALESCE(question_type, 'Unknown') AS questionType
        FROM questions
        ORDER BY questionType ASC
        `
      )
    ]);

    res.json({
      success: true,
      totalQuestions: Number(totalRows?.[0]?.total || 0),
      subjectCounts: subjectCounts.map((r) => ({
        subjectId: Number(r.subjectId),
        subjectName: r.subjectName,
        count: Number(r.count || 0)
      })),
      questionTypeCounts: questionTypeCounts.map((r) => ({
        questionType: r.questionType,
        count: Number(r.count || 0)
      })),
      dokLevelCounts: dokLevelCounts.map((r) => ({
        dokLevel: Number(r.dokLevel || 0),
        count: Number(r.count || 0)
      })),
      filterOptions: {
        subjects: subjects.map((s) => ({ id: Number(s.id), name: s.name })),
        questionTypes: questionTypes.map((t) => t.questionType),
        dokLevels: [1, 2, 3, 4]
      }
    });
  } catch (error) {
    console.error('Error fetching subject-wise question report:', error);
    res.status(500).json({
      error: 'Failed to fetch subject-wise question report',
      code: 'FETCH_SUBJECT_WISE_QUESTION_REPORT_ERROR'
    });
  }
};

