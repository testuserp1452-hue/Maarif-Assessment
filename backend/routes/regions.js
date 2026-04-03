import express from 'express';
import { authenticateToken, adminOnly, authorizeRole } from '../middleware/auth.js';
import { validateId } from '../middleware/validation.js';
import { getMyRegionStudentsOverview } from '../controllers/superintendentStudentsOverviewController.js';
import {
  getMyRegionTeachersMetrics,
  getMyRegionTeacherDetail,
  getAllTeachers
} from '../controllers/superintendentTeachersMetricsController.js';
import {
  getMyRegionAssessmentsDashboard,
  getMyRegionAssignmentSuperintendentDetail
} from '../controllers/superintendentAssessmentsDashboardController.js';
import { getStudentPerformanceAnalytics } from '../controllers/superintendentStudentPerformanceReportController.js';
import { getRegionComparisonAnalytics } from '../controllers/superintendentRegionComparisonReportController.js';
import { getSchoolComparisonAnalytics } from '../controllers/superintendentSchoolComparisonReportController.js';
import { getSubjectAnalysisAnalytics } from '../controllers/superintendentSubjectAnalysisReportController.js';
import { getCompetencyAnalysisAnalytics } from '../controllers/superintendentCompetencyAnalysisController.js';
import { getDokAnalysisAnalytics } from '../controllers/superintendentDokAnalysisController.js';
import { getLexileAnalysisAnalytics } from '../controllers/superintendentLexileAnalysisController.js';
import {
  getAllRegions,
  getRegionById,
  createRegion,
  updateRegion,
  deleteRegion,
  getSchoolRegions,
  assignRegionsToSchool,
  getRegionAdmins,
  createRegionAdmin,
  updateRegionAdmin,
  deleteRegionAdmin,
  resetRegionAdminPassword,
  getMyRegion,
  getMyRegionStudents,
  getMyRegionSchools,
  getMyRegionSchoolTypeDistribution,
  getMyRegionSchoolReports,
  getMyRegionSchoolStudents,
  getMyRegionSchoolTopPerformers,
  getMyRegionStudentAssessments,
  getMyRegionStudentAssessmentResult,
  getMyRegionDokReport,
  getMyRegionLexileDistribution,
  getMyRegionLexileAggregate,
  getMyRegionLexileGrowth,
  getMyRegionCompetencyMastery,
  getMyRegionCompetencyGrowth,
  getMyRegionGrowthData,
  getMyRegionSubjectPerformance,
  getMyRegionSubjectPerformanceByType,
  getMyRegionAssignments,
  getMyRegionSchoolComparison,
  getSuperintendentAdmins,
  createSuperintendentAdmin,
  updateSuperintendentAdmin,
  deleteSuperintendentAdmin,
  resetSuperintendentAdminPassword,
  getSchoolsByRegions
} from '../controllers/regionsController.js';

const router = express.Router();

/** Superintendent / regional admins need /me/* report routes; adminOnly alone blocked them (admin + school only). */
router.use(authenticateToken, authorizeRole(['admin', 'school', 'regional', 'superintendent']));

// Public routes (require authentication)
router.get('/', authenticateToken, getAllRegions);
router.get('/me', authenticateToken, getMyRegion); // Get current user's region
router.get('/me/schools', authenticateToken, getMyRegionSchools); // Get schools in user's region
router.get('/me/reports/school-type-distribution', authenticateToken, getMyRegionSchoolTypeDistribution); // Region-wise school type distribution
router.get('/me/reports/students-overview', authenticateToken, getMyRegionStudentsOverview);
router.get('/me/reports/teachers-metrics', authenticateToken, getMyRegionTeachersMetrics);
router.get('/me/reports/assessments-dashboard', authenticateToken, getMyRegionAssessmentsDashboard);
router.get('/me/reports/student-performance-analytics', authenticateToken, getStudentPerformanceAnalytics);
router.get('/me/reports/region-comparison-analytics', authenticateToken, getRegionComparisonAnalytics);
router.get('/me/reports/school-comparison-analytics', authenticateToken, getSchoolComparisonAnalytics);
router.get('/me/reports/subject-analysis-analytics', authenticateToken, getSubjectAnalysisAnalytics);
router.get('/me/reports/competency-analysis-analytics', authenticateToken, getCompetencyAnalysisAnalytics);
router.get('/me/reports/dok-analysis-analytics', authenticateToken, getDokAnalysisAnalytics);
router.get('/me/reports/lexile-analysis-analytics', authenticateToken, getLexileAnalysisAnalytics);
router.get('/me/assignments/:assignmentId/superintendent-detail', authenticateToken, getMyRegionAssignmentSuperintendentDetail);
router.get('/me/students', authenticateToken, getMyRegionStudents); // Get students from user's region
router.get('/me/assignments', authenticateToken, getMyRegionAssignments); // Assignments filtered to user's region

router.get('/me/assignments/:assignmentId/superintendent-detail', authenticateToken, getMyRegionAssignmentSuperintendentDetail);
router.get('/me/reports', authenticateToken, getMyRegionSchoolReports); // Get reports for schools in user's region
router.get('/me/schools/:schoolId/students', authenticateToken, getMyRegionSchoolStudents); // Get students list for a specific school
router.get('/me/schools/:schoolId/top-performers', authenticateToken, getMyRegionSchoolTopPerformers); // Get top performing students for a specific school
router.get('/me/teachers/:teacherId', authenticateToken, getMyRegionTeacherDetail);
router.get('/me/students/:studentId/assessments', authenticateToken, getMyRegionStudentAssessments); // Get all assessments for a specific student
router.get('/me/students/:studentId/assessments/:assessmentId/results', authenticateToken, getMyRegionStudentAssessmentResult); // Detailed assessment result for a specific student
router.get('/me/reports/dok', authenticateToken, getMyRegionDokReport); // Get DOK report for region
router.get('/me/reports/lexile/distribution', authenticateToken, getMyRegionLexileDistribution); // Get Lexile distribution for region
router.get('/me/reports/lexile/aggregate', authenticateToken, getMyRegionLexileAggregate); // Get Lexile aggregate for region
router.get('/me/reports/lexile/growth', authenticateToken, getMyRegionLexileGrowth); // Get Lexile growth for region
router.get('/me/reports/competency/mastery', authenticateToken, getMyRegionCompetencyMastery); // Get Competency mastery for region
router.get('/me/reports/competency/growth', authenticateToken, getMyRegionCompetencyGrowth); // Get Competency growth for region
router.get('/me/reports/growth', authenticateToken, getMyRegionGrowthData); // Get Growth data for region
router.get('/me/reports/performance', authenticateToken, getMyRegionSubjectPerformance); // Get Subject Performance for region
router.get('/me/reports/performance-by-type', authenticateToken, getMyRegionSubjectPerformanceByType); // Subject performance split by school type
router.get('/me/assignments', authenticateToken, getMyRegionAssignments); // Assignments filtered to user's region
router.get('/me/reports/school-comparison', authenticateToken, getMyRegionSchoolComparison); // Get School Comparison for region
router.get('/superintendent-admins', authenticateToken, adminOnly, getSuperintendentAdmins);
router.post('/superintendent-admins', authenticateToken, adminOnly, createSuperintendentAdmin);
router.put('/superintendent-admins/:adminId', authenticateToken, adminOnly, updateSuperintendentAdmin);
router.delete('/superintendent-admins/:adminId', authenticateToken, adminOnly, deleteSuperintendentAdmin);
router.get('/teachers/count', authenticateToken, adminOnly, getAllTeachers);
router.post('/superintendent-admins/:adminId/reset-password', authenticateToken, adminOnly, resetSuperintendentAdminPassword);
router.get('/schools-by-regions', authenticateToken, adminOnly, getSchoolsByRegions);
// schoolId is a separate param; basic numeric validation happens inside the controller
router.get('/school/:schoolId', authenticateToken, getSchoolRegions);
// Regional admin management
router.get('/:id/admins', authenticateToken, adminOnly, validateId, getRegionAdmins);
router.post('/:id/admins', authenticateToken, adminOnly, validateId, createRegionAdmin);
router.put('/admins/:adminId', authenticateToken, adminOnly, updateRegionAdmin);
router.delete('/admins/:adminId', authenticateToken, adminOnly, deleteRegionAdmin);
router.post('/admins/:adminId/reset-password', authenticateToken, adminOnly, resetRegionAdminPassword);
router.get('/:id', authenticateToken, validateId, getRegionById);

// Admin-only routes
router.post('/', authenticateToken, adminOnly, createRegion);
router.put('/:id', authenticateToken, adminOnly, validateId, updateRegion);
router.delete('/:id', authenticateToken, adminOnly, validateId, deleteRegion);
router.post('/school/:schoolId/assign', authenticateToken, adminOnly, assignRegionsToSchool);

export default router;
