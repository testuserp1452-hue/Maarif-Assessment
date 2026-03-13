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
  resetRegionAdminPassword
} from '../controllers/regionsController.js';

const router = express.Router();

// Public routes (require authentication)
router.get('/', authenticateToken, getAllRegions);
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
