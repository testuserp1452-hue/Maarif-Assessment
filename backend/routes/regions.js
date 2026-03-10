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
  assignRegionsToSchool
} from '../controllers/regionsController.js';

const router = express.Router();

// Public routes (require authentication)
router.get('/', authenticateToken, getAllRegions);
router.get('/:id', authenticateToken, validateId, getRegionById);
router.get('/school/:schoolId', authenticateToken, validateId, getSchoolRegions);

// Admin-only routes
router.post('/', authenticateToken, adminOnly, createRegion);
router.put('/:id', authenticateToken, adminOnly, validateId, updateRegion);
router.delete('/:id', authenticateToken, adminOnly, validateId, deleteRegion);
router.post('/school/:schoolId/assign', authenticateToken, adminOnly, validateId, assignRegionsToSchool);

export default router;
