import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { batchGeocode } from '../controllers/geocodeController.js';

const router = express.Router();

// Batch geocode school addresses (authenticated)
router.post('/batch', authenticateToken, batchGeocode);

export default router;

