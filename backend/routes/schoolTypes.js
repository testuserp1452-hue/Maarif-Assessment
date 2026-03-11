import express from 'express';
import { authenticateToken, adminOnly } from '../middleware/auth.js';
import { getAllSchoolTypes, createSchoolType } from '../controllers/schoolTypesController.js';

const router = express.Router();

router.get('/', authenticateToken, getAllSchoolTypes);
router.post('/', authenticateToken, adminOnly, createSchoolType);

export default router;
