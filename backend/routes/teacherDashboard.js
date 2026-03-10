import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getTeacherDashboard,
  getTeacherReportsByGrade,
  getTeacherStudentComparisons
} from '../controllers/teacherDashboardController.js';

const router = express.Router();

// All routes require authentication and teacher role
router.use(authenticateToken);
router.use(authorizeRole(['teacher']));

router.get('/dashboard', getTeacherDashboard);
router.get('/reports', getTeacherReportsByGrade);
router.get('/comparisons', getTeacherStudentComparisons);

export default router;
