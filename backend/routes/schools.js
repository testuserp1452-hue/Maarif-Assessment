import express from 'express';
import { 
  getAllSchools, 
  getSchoolById, 
  createSchool, 
  updateSchool, 
  deleteSchool,
  getSchoolStats,
  getSchoolAdmins,
  createSchoolAdmin,
  updateSchoolAdmin,
  deleteSchoolAdmin,
  resetSchoolAdminPassword,
  importSchoolsFromCSV
} from '../controllers/schoolsController.js';
import { authenticateToken, adminOnly } from '../middleware/auth.js';
import { validateId } from '../middleware/validation.js';

const router = express.Router();

// Public routes (require authentication)
router.get('/', authenticateToken, getAllSchools);
router.get('/:id', authenticateToken, validateId, getSchoolById);
router.get('/:id/stats', authenticateToken, validateId, getSchoolStats);

// School admin routes (admin only)
router.get('/:id/admins', authenticateToken, adminOnly, validateId, getSchoolAdmins);
router.post('/:id/admins', authenticateToken, adminOnly, validateId, createSchoolAdmin);
router.put('/admins/:adminId', authenticateToken, adminOnly, updateSchoolAdmin);
router.post('/admins/:adminId/reset-password', authenticateToken, adminOnly, resetSchoolAdminPassword);
router.delete('/admins/:adminId', authenticateToken, adminOnly, deleteSchoolAdmin);

// Admin-only routes
router.post('/', authenticateToken, adminOnly, createSchool);
router.post('/import', authenticateToken, adminOnly, importSchoolsFromCSV);
router.put('/:id', authenticateToken, adminOnly, validateId, updateSchool);
router.delete('/:id', authenticateToken, adminOnly, validateId, deleteSchool);

export default router;
