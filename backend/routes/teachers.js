import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getTeachersBySchool,
  createTeacher,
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

// Update teacher grade assignments (admin or school can update)
router.put('/:teacherId/grades', authorizeRole(['admin', 'school']), updateTeacherGrades);

// Get teacher's assigned grades
router.get('/:teacherId/grades', authorizeRole(['admin', 'school', 'teacher']), getTeacherGrades);

// Delete teacher (admin or school can delete)
router.delete('/:teacherId', authorizeRole(['admin', 'school']), deleteTeacher);

export default router;
