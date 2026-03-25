import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getTeachersBySchool,
  getTeacherDetails,
  createTeacher,
  updateTeacher,
  updateTeacherGrades,
  deleteTeacher,
  getTeacherGrades
} from '../controllers/teachersController.js';

const router = express.Router();

// All routes require authentication
router.use(authenticateToken);

// Get teachers by school (admin or school can access)
router.get('/school/:schoolId', authorizeRole(['admin', 'school']), getTeachersBySchool);

// Create teacher (admin or school can create)
router.post('/', authorizeRole(['admin', 'school']), createTeacher);

// Get teacher's assigned grades (must come before /:teacherId route)
router.get('/:teacherId/grades', authorizeRole(['admin', 'school', 'teacher']), getTeacherGrades);

// Get teacher details (admin or school can access)
router.get('/:teacherId/details', authorizeRole(['admin', 'school']), getTeacherDetails);

// Update teacher grade assignments (must come before /:teacherId route)
router.put('/:teacherId/grades', authorizeRole(['admin', 'school']), updateTeacherGrades);

// Update teacher (admin or school can update)
router.put('/:teacherId', authorizeRole(['admin', 'school']), updateTeacher);

// Delete teacher (admin or school can delete)
router.delete('/:teacherId', authorizeRole(['admin', 'school']), deleteTeacher);

export default router;
