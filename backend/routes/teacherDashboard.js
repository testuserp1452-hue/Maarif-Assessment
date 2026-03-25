import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import {
  getTeacherDashboard,
  getTeacherReportsByGrade,
  getTeacherStudentComparisons,
  getTeacherStudentsByGrade,
  getTeacherDetailedAssessmentReport,
  getTeacherUpcomingAssignments,
  getTeacherBandDistributionBySection,
  getTeacherCompetencyHeatmap,
  getTeacherDokOverview,
  getTeacherLexileDistribution,
  getTeacherLexileAggregate,
  getTeacherLexileGrowthOverTime,
  getTeacherDifficultyBandReport,
  getTeacherCompetencyMastery,
  getTeacherCompetencyFrameworks,
  getTeacherGrowthData,
  createTeacherAssignment,
  getTeacherAssignments,
  getTeacherAssignmentById,
  updateTeacherAssignment,
  deleteTeacherAssignment,
  getTeacherQuestions,
  parseTeacherOfflineAssessmentPdf
} from '../controllers/teacherDashboardController.js';

const router = express.Router();

// All routes require authentication and teacher role
router.use(authenticateToken);
router.use(authorizeRole(['teacher']));

router.get('/dashboard', getTeacherDashboard);
router.get('/reports', getTeacherReportsByGrade);
router.get('/comparisons', getTeacherStudentComparisons);
router.get('/students', getTeacherStudentsByGrade);
router.get('/upcoming-assignments', getTeacherUpcomingAssignments);
router.get('/band-distribution-by-section', getTeacherBandDistributionBySection);
router.get('/competency-heatmap', getTeacherCompetencyHeatmap);
router.get('/dok-report', getTeacherDokOverview);
router.post('/growth-data', getTeacherGrowthData);
router.get('/lexile-distribution', getTeacherLexileDistribution);
router.get('/lexile-aggregate', getTeacherLexileAggregate);
router.get('/lexile-growth', getTeacherLexileGrowthOverTime);
router.get('/difficulty-band-report', getTeacherDifficultyBandReport);
router.get('/competency-mastery', getTeacherCompetencyMastery);
router.get('/competency-frameworks', getTeacherCompetencyFrameworks);
router.get('/detailed-report/:assessmentId/:studentId', getTeacherDetailedAssessmentReport);

// Endpoints for Teacher to manage limited Practice assessments
router.get('/assignments', getTeacherAssignments);
router.post('/assignments', createTeacherAssignment);
router.get('/assignments/:id', getTeacherAssignmentById);
router.put('/assignments/:id', updateTeacherAssignment);
router.delete('/assignments/:id', deleteTeacherAssignment);
router.get('/questions/:subjectId', getTeacherQuestions);

// Teacher: parse an uploaded offline paper assessment PDF (first version: identity + questions)
router.post(
  '/offline-assessments/parse',
  uploadSingle('file'),
  parseTeacherOfflineAssessmentPdf
);

export default router;
