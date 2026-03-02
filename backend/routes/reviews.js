import express from 'express';
import {
  getDraftQuestions,
  getQuestionForReview,
  updateQuestionDuringReview,
  approveQuestion,
  rejectQuestion,
  bulkApproveQuestions,
  getReviewStats
} from '../controllers/reviewsController.js';
import { checkAlignmentBatch, remediateQuestionHandler } from '../controllers/adminController.js';
import { authenticateToken, adminOrReviewer } from '../middleware/auth.js';

const router = express.Router();

// All review routes require authentication and admin/reviewer role
router.use(authenticateToken);
router.use(adminOrReviewer);

// Review stats
router.get('/stats', getReviewStats);

// Draft questions pending review
router.get('/draft-questions', getDraftQuestions);

// Single question review endpoints
router.get('/questions/:id', getQuestionForReview);
router.put('/questions/:id', updateQuestionDuringReview);
router.post('/questions/:id/approve', approveQuestion);
router.post('/questions/:id/reject', rejectQuestion);

// Bulk operations
router.post('/questions/bulk-approve', bulkApproveQuestions);

// Alignment check (batch, max 50) - same handler as admin
router.post('/questions/check-alignment-batch', checkAlignmentBatch);
router.post('/questions/:id/remediate', remediateQuestionHandler);

export default router;
