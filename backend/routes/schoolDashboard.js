import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getSchoolDashboard,
  getSchoolReportsByGrade,
  getSchoolStudentComparisons,
  getSchoolGrowthSnapshot,
  getSchoolStudentsWithStats,
  getSchoolAssignments,
  getSchoolAssignmentStudents,
  getSchoolAssignmentQuestions,
  getSchoolDetailedAssessmentReport,
  getSchoolStudentAssessments,
  getSchoolStudentAssessmentResults,
  getSchoolStudentAssessmentCompetencies,
  getSchoolStudentAssessmentLexileProgression,
  createSchoolStudent,
  importSchoolStudentsFromCSV,
  updateSchoolStudent,
  deleteSchoolStudent
} from '../controllers/schoolDashboardController.js';

const router = express.Router();

// All routes require authentication and school role
router.use(authenticateToken);
router.use(authorizeRole(['school']));

router.get('/dashboard', getSchoolDashboard);
router.get('/reports', getSchoolReportsByGrade);
router.get('/comparisons', getSchoolStudentComparisons);
router.get('/growth-snapshot', getSchoolGrowthSnapshot);
router.get('/students', getSchoolStudentsWithStats);
router.post('/students', createSchoolStudent);
router.post('/students/import-csv', importSchoolStudentsFromCSV);
router.put('/students/:id', updateSchoolStudent);
router.delete('/students/:id', deleteSchoolStudent);
router.get('/assignments', getSchoolAssignments);
router.get('/assignments/:assignmentId/students', getSchoolAssignmentStudents);
router.get('/assignments/:assignmentId/questions', getSchoolAssignmentQuestions);
router.get('/detailed-report/:assessmentId/:studentId', getSchoolDetailedAssessmentReport);
router.get('/students/:studentId/assessments', getSchoolStudentAssessments);
router.get('/students/:studentId/assessments/:assessmentId/results', getSchoolStudentAssessmentResults);
router.get('/students/:studentId/assessments/:assessmentId/competencies', getSchoolStudentAssessmentCompetencies);
router.get('/students/:studentId/assessments/:assessmentId/lexile-progression', getSchoolStudentAssessmentLexileProgression);

export default router;
