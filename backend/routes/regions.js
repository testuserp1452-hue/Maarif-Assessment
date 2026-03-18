import express from 'express';
import { authenticateToken, adminOnly } from '../middleware/auth.js';
import { validateId } from '../middleware/validation.js';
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
  getMyRegionSchoolComparison
} from '../controllers/regionsController.js';

const router = express.Router();

// Public routes (require authentication)
router.get('/', authenticateToken, getAllRegions);
router.get('/me', authenticateToken, getMyRegion); // Get current user's region
router.get('/me/schools', authenticateToken, getMyRegionSchools); // Get schools in user's region
router.get('/me/students', authenticateToken, getMyRegionStudents); // Get students from user's region
router.get('/me/reports', authenticateToken, getMyRegionSchoolReports); // Get reports for schools in user's region
router.get('/me/schools/:schoolId/students', authenticateToken, getMyRegionSchoolStudents); // Get students list for a specific school
router.get('/me/schools/:schoolId/top-performers', authenticateToken, getMyRegionSchoolTopPerformers); // Get top performing students for a specific school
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
router.get('/:id', authenticateToken, validateId, getRegionById);
// schoolId is a separate param; basic numeric validation happens inside the controller
router.get('/school/:schoolId', authenticateToken, getSchoolRegions);
// Regional admin management
router.get('/:id/admins', authenticateToken, adminOnly, validateId, getRegionAdmins);
router.post('/:id/admins', authenticateToken, adminOnly, validateId, createRegionAdmin);
router.put('/admins/:adminId', authenticateToken, adminOnly, updateRegionAdmin);
router.delete('/admins/:adminId', authenticateToken, adminOnly, deleteRegionAdmin);
router.post('/admins/:adminId/reset-password', authenticateToken, adminOnly, resetRegionAdminPassword);

// Admin-only routes
router.post('/', authenticateToken, adminOnly, createRegion);
router.put('/:id', authenticateToken, adminOnly, validateId, updateRegion);
router.delete('/:id', authenticateToken, adminOnly, validateId, deleteRegion);
router.post('/school/:schoolId/assign', authenticateToken, adminOnly, assignRegionsToSchool);

export default router;
