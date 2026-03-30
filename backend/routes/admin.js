import express from 'express';
import {
  getAdminStats,
  getStudents,
  getStudentGrowth,
  getGrowthData,
  getStudentsRoster,
  getStudentsBySchoolAndGrade,
  createStudent,
  updateStudent,
  deleteStudent,
  createQuestion,
  createBulkQuestions,
  getQuestionsBySubject,
  getQuestionById,
  updateQuestion,
  deleteQuestion,
  debugQuestions,
  getSubjectPerformanceDashboard,
  getAchievementGapAnalysis,
  getCompetencyMasteryReport,
  postCompetencyChartSummary,
  postCompetencyOverviewInterpretations,
  postCompetencyActionables,
  getDokReport,
  postDokChartSummary,
  getDifficultyBandReport,
  getLexileDistributionReport,
  getLexileAggregateReport,
  getLexileGrowthOverTimeReport,
  postLexileChartSummary,
  getCompetencyGrowthTracking,
  getStudentCompetencyScores,
  getStudentCompetencyGrowth,
  importStudentsFromCSV,
  importQuestionsFromCSV,
  getTopPerformers,
  getTopPerformingSchools,
  getSchoolComparison,
  getDistributionData,
  getGradeWisePerformance,
  getAssessmentCompletionByGrade,
  getCompletionRateBySchoolType,
  getMonthlyTrends,
  getStudentDistributionByGrade,
  getTeacherDistributionByGrade,
  getStudentAssessmentResponses,
  getLexileProgressionAdmin,
  getStudentLatestLexileAssessment,
  generateQuestions,
  checkAlignmentBatch,
  remediateQuestionHandler,
  refactorDuplicateQuestionHandler,
  overrideAIGrade,
  getAllSubmissions,
  getSubjectWiseAssignmentReport,
  getSubjectWiseQuestionReport
} from '../controllers/adminController.js';
import { authenticateToken, adminOnly } from '../middleware/auth.js';
import { validateId, validateSubjectId, validateQuestion, validateBulkQuestions, validateStudent } from '../middleware/validation.js';

const router = express.Router();

// All admin routes require admin role
router.use(authenticateToken);
router.use(adminOnly);

// Stats
router.get('/stats', getAdminStats);
router.get('/top-performers', getTopPerformers);
router.get('/top-performing-schools', getTopPerformingSchools);
router.get('/school-comparison', getSchoolComparison);
router.get('/distribution-data', getDistributionData);
router.get('/grade-wise-performance', getGradeWisePerformance);
router.get('/assessment-completion-by-grade', getAssessmentCompletionByGrade);
router.get('/completion-rate-by-school-type', getCompletionRateBySchoolType);
router.get('/monthly-trends', getMonthlyTrends);
router.get('/student-distribution-by-grade', getStudentDistributionByGrade);
router.get('/teacher-distribution-by-grade', getTeacherDistributionByGrade);
router.get('/subject-wise-assignment-report', getSubjectWiseAssignmentReport);
router.get('/subject-wise-question-report', getSubjectWiseQuestionReport);

// Students
router.get('/students', getStudents);
router.get('/students/roster', getStudentsRoster);
router.get('/students/:studentId/growth/:subjectId', getStudentGrowth);
router.get('/students/school/:schoolId/grade/:gradeId', getStudentsBySchoolAndGrade);

// Student management
router.post('/students', validateStudent, createStudent);
router.post('/students/import-csv', importStudentsFromCSV);
router.put('/students/:id', validateId, updateStudent);
router.delete('/students/:id', validateId, deleteStudent);

// Debug endpoint
router.get('/debug/questions', debugQuestions);

// Analytics
router.get('/analytics/subject-performance', getSubjectPerformanceDashboard);
router.get('/analytics/achievement-gaps', getAchievementGapAnalysis);
router.get('/analytics/competency-mastery', getCompetencyMasteryReport);
router.post('/analytics/competency-summary', postCompetencyChartSummary);
router.post('/analytics/competency-overview-interpretations', postCompetencyOverviewInterpretations);
router.post('/analytics/competency-actionables', postCompetencyActionables);
router.get('/analytics/dok-report', getDokReport);
router.post('/analytics/dok-summary', postDokChartSummary);
router.get('/analytics/difficulty-band-report', getDifficultyBandReport);
router.get('/analytics/lexile-distribution', getLexileDistributionReport);
router.get('/analytics/lexile-aggregate', getLexileAggregateReport);
router.get('/analytics/lexile-growth-over-time', getLexileGrowthOverTimeReport);
router.post('/analytics/lexile-summary', postLexileChartSummary);
router.get('/analytics/competency-growth', getCompetencyGrowthTracking);
router.get('/analytics/growth-data', getGrowthData);
router.post('/analytics/growth-data', getGrowthData);

// Student Competency Analytics
router.get('/student-competency-scores', getStudentCompetencyScores);
router.get('/student-competency-growth', getStudentCompetencyGrowth);

// Student Assessment Responses (Admin can view any student's responses)
router.get('/assessments/:assessmentId/responses', getStudentAssessmentResponses);
router.get('/assessments/:assessmentId/lexile-progression', getLexileProgressionAdmin);

// Student Lexile report (latest assessment with Lexile for dashboard)
router.get('/students/:studentId/latest-lexile-assessment', getStudentLatestLexileAssessment);

// All Submissions (Admin can view and manage all submissions)
router.get('/submissions', getAllSubmissions);

// Grade Override (Admin can override AI grades)
router.put('/assessments/:assessmentId/questions/:questionId/override-grade', overrideAIGrade);

// Questions
router.post('/questions', validateQuestion, createQuestion);
router.post('/questions/bulk', validateBulkQuestions, createBulkQuestions);
router.post('/questions/import-csv', importQuestionsFromCSV);
router.post('/questions/generate-ai', generateQuestions);
router.post('/questions/check-alignment-batch', checkAlignmentBatch);
router.post('/questions/refactor-duplicate', refactorDuplicateQuestionHandler);
router.post('/questions/:id/remediate', validateId, remediateQuestionHandler);
router.get('/questions/:subjectId', validateSubjectId, getQuestionsBySubject);
router.get('/question/:id', validateId, getQuestionById);
router.put('/questions/:id', validateId, validateQuestion, updateQuestion);
router.delete('/questions/:id', validateId, deleteQuestion);

export default router;
