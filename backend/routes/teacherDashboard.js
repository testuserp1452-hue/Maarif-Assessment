import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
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
  getTeacherGrowthData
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

export default router;
