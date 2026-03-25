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
  getGradeWiseScoreTrend,
  getGradeWiseParticipationTrend,
  getGradeWiseSlope,
  getAssignedCompletedTrend,
  getGradeWiseAssignedBySubject,
  getStudentPerformanceReport
} from '../controllers/reportsController.js';
import {
  getDokReport,
  getDifficultyBandReport,
  getLexileDistributionReport,
  getCompetencyMasteryReport,
  getCompetencyGrowthTracking
} from '../controllers/adminController.js';

const router = express.Router();

router.use(authenticateToken);
router.use(authorizeRole(['school', 'admin']));

const withScopedSchoolId = (handler) => (req, res, next) => {
  try {
    if (req.user?.role === 'school' && req.user.school_id && !req.query.schoolId) {
      req.query.schoolId = String(req.user.school_id);
    }
    return handler(req, res, next);
  } catch (e) {
    return next(e);
  }
};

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
router.get('/grade-wise/score-trend', getGradeWiseScoreTrend);
router.get('/grade-wise/participation-trend', getGradeWiseParticipationTrend);
router.get('/grade-wise/slope', getGradeWiseSlope);
router.get('/grade-wise/assigned-by-subject', getGradeWiseAssignedBySubject);
router.get('/assigned-completed-trend', getAssignedCompletedTrend);
router.get('/student-performance', getStudentPerformanceReport);
router.get('/dok-report', withScopedSchoolId(getDokReport));
router.get('/difficulty-band-report', withScopedSchoolId(getDifficultyBandReport));
router.get('/lexile-distribution', withScopedSchoolId(getLexileDistributionReport));
router.get('/competency-mastery', withScopedSchoolId(getCompetencyMasteryReport));
router.get('/competency-growth', withScopedSchoolId(getCompetencyGrowthTracking));

export default router;

