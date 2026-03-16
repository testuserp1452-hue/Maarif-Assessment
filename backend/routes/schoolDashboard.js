import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getSchoolDashboard,
  getSchoolReportsByGrade,
  getSchoolStudentComparisons,
  getSchoolGrowthSnapshot,
  getSchoolStudentsWithStats,
  getSchoolAssignments,
  getSchoolAssignmentStudents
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
router.get('/assignments', getSchoolAssignments);
router.get('/assignments/:assignmentId/students', getSchoolAssignmentStudents);

export default router;
