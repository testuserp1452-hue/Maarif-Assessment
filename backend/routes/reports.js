import express from 'express';
import { authenticateToken, authorizeRole } from '../middleware/auth.js';
import {
  getSchoolOverviewSummary,
  getPerformanceTrend,
  getGrowthTrend,
  getParticipation,
  getScoreDistribution,
  getCompetencyHeatmap,
  getPassCompletionTrend,
  getReportFilterOptions,
  getGradeWiseSummary,
  getGradeWiseGrowthTrend,
  getGradeWiseParticipationTrend,
  getGradeWiseSlope
} from '../controllers/reportsController.js';

const router = express.Router();

router.use(authenticateToken);
router.use(authorizeRole(['school', 'admin']));

router.get('/school-overview', getSchoolOverviewSummary);
router.get('/filter-options', getReportFilterOptions);
router.get('/performance-trend', getPerformanceTrend);
router.get('/growth-trend', getGrowthTrend);
router.get('/participation', getParticipation);
router.get('/score-distribution', getScoreDistribution);
router.get('/competency-heatmap', getCompetencyHeatmap);
router.get('/pass-completion-trend', getPassCompletionTrend);
router.get('/grade-wise/summary', getGradeWiseSummary);
router.get('/grade-wise/growth-trend', getGradeWiseGrowthTrend);
router.get('/grade-wise/participation-trend', getGradeWiseParticipationTrend);
router.get('/grade-wise/slope', getGradeWiseSlope);

export default router;

