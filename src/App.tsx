import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import AdminDashboard from './pages/AdminDashboard';
import SubmissionsManagement from './pages/AdminGradingDashboard';
import StudentDashboard from './pages/StudentDashboard';
import AssessmentPage from './pages/AssessmentPage';
import ResultsPage from './pages/ResultsPage';
import GrowthPage from './pages/GrowthPage';
import CreateAssessmentPage from './pages/CreateAssessmentPage';
import EditAssessmentPage from './pages/EditAssessmentPage';
import AssessmentsPage from './pages/AssessmentsPage';
import ReportsPage from './pages/ReportsPage';
import SubjectReportPage from './pages/SubjectReportPage';
import ReviewerDashboard from './pages/ReviewerDashboard';
import QuestionReviewDetail from './pages/QuestionReviewDetail';
import SchoolDashboard from './pages/SchoolDashboard';
import SchoolAssignmentStudentsPage from './pages/SchoolAssignmentStudentsPage';
import SchoolAssignmentQuestionsPage from './pages/SchoolAssignmentQuestionsPage';
import SchoolStudentAssessmentReportPage from './pages/SchoolStudentAssessmentReportPage';
import SchoolStudentAssessmentsPage from './pages/SchoolStudentAssessmentsPage';
import SchoolStudentAssessmentDetailPage from './pages/SchoolStudentAssessmentDetailPage';
import SchoolStudentResultsPage from './pages/SchoolStudentResultsPage';
import SchoolTeacherDetailPage from './pages/SchoolTeacherDetailPage';
import TeacherDashboard from './pages/TeacherDashboard';
import RegionalAdminDashboard from './pages/RegionalAdminDashboard';
import RegionalAdminSchools from './pages/RegionalAdminSchools';
import RegionalAdminRegions from './pages/RegionalAdminRegions';
import RegionalAdminStudents from './pages/RegionalAdminStudents';
import RegionalAdminReports from './pages/RegionalAdminReports';
import RegionalAdminAnalytics from './pages/RegionalAdminAnalytics';
import RegionalAdminSettings from './pages/RegionalAdminSettings';
import RegionalAdminStudentAssessments from './pages/RegionalAdminStudentAssessments';
import RegionalAdminStudentAssessmentDetails from './pages/RegionalAdminStudentAssessmentDetails';
import SuperintendentDashboard from './pages/SuperintendentDashboard';
import SuperintendentTeachersPage from './pages/SuperintendentTeachersPage';
import SuperintendentRegionsOverviewPage from './pages/SuperintendentRegionsOverviewPage';
import SuperintendentRegionDetailPage from './pages/SuperintendentRegionDetailPage';
import SuperintendentSchoolsPage from './pages/SuperintendentSchoolsPage';
import SuperintendentSchoolDetailPage from './pages/SuperintendentSchoolDetailPage';
import SuperintendentStudentsPage from './pages/SuperintendentStudentsPage';
import SuperintendentStudentDetailPage from './pages/SuperintendentStudentDetailPage';
import SuperintendentTeacherDetailPage from './pages/SuperintendentTeacherDetailPage';
import SuperintendentAssessmentsPage from './pages/SuperintendentAssessmentsPage';
import SuperintendentAssessmentDetailPage from './pages/SuperintendentAssessmentDetailPage';
import SuperintendentReportsPage from './pages/SuperintendentReportsPage';
import SuperintendentAnalyticsPage from './pages/SuperintendentAnalyticsPage';
import SuperintendentAlertsPage from './pages/SuperintendentAlertsPage';
import SuperintendentExportsPage from './pages/SuperintendentExportsPage';
import SuperintendentSettingsPage from './pages/SuperintendentSettingsPage';

// Component to redirect users to their appropriate dashboard
const DashboardRedirect: React.FC = () => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === 'regional') {
    return <Navigate to="/regional_admin_dashbord" replace />;
  }
  if (user.role === 'superintendent') {
    return <Navigate to="/superintendent/dashboard" replace />;
  }

  if (user.role !== 'student') {
    // Redirect non-students to their appropriate dashboard
    const redirectPath =
      user.role === 'admin' ? '/admin'
        : user.role === 'reviewer' ? '/reviewer'
          : user.role === 'school' ? '/school'
            : user.role === 'teacher' ? '/teacher'
              : '/dashboard';
    return <Navigate to={redirectPath} replace />;
  }

  return <StudentDashboard />;
};

const AppContent: React.FC = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="bg-white p-8 rounded-xl shadow-lg">
          <div className="flex items-center space-x-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <span className="text-lg text-gray-700">Loading Metronome Assessment Portal...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute requiredRole="admin">
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/assessments/new"
        element={
          <ProtectedRoute requiredRole="admin">
            <CreateAssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/assessments/edit/:id"
        element={
          <ProtectedRoute requiredRole="admin">
            <EditAssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/grading"
        element={
          <ProtectedRoute requiredRole="admin">
            <SubmissionsManagement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reviewer"
        element={
          <ProtectedRoute requiredRole={['admin', 'reviewer']}>
            <ReviewerDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reviewer/questions/:id"
        element={
          <ProtectedRoute requiredRole={['admin', 'reviewer']}>
            <QuestionReviewDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardRedirect />
          </ProtectedRoute>
        }
      />
      <Route
        path="/assessment"
        element={
          <ProtectedRoute requiredRole="student">
            <AssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/assessments"
        element={
          <ProtectedRoute requiredRole="student">
            <AssessmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/results"
        element={
          <ProtectedRoute requiredRole="student">
            <ResultsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute requiredRole="student">
            <ReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports/subject/:subjectId"
        element={
          <ProtectedRoute requiredRole="student">
            <SubjectReportPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/growth/:subjectId"
        element={
          <ProtectedRoute requiredRole="student">
            <GrowthPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/assessments/new"
        element={
          <ProtectedRoute requiredRole="school">
            <CreateAssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/teachers/:teacherId"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolTeacherDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/assignments/:assignmentId/students"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolAssignmentStudentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/assignments/:assignmentId/questions"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolAssignmentQuestionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/assignments/:assignmentId/students/:studentId/report"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolStudentAssessmentReportPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/students/:studentId/reports"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolStudentAssessmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/students/:studentId/assessments/:assessmentId"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolStudentAssessmentDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/school/students/:studentId/assessments/:assessmentId/results"
        element={
          <ProtectedRoute requiredRole="school">
            <SchoolStudentResultsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher"
        element={
          <ProtectedRoute requiredRole="teacher">
            <TeacherDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher/assessments/new"
        element={
          <ProtectedRoute requiredRole="teacher">
            <CreateAssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher/assessments/edit/:id"
        element={
          <ProtectedRoute requiredRole="teacher">
            <EditAssessmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/dashboard"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/regions"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentRegionsOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/regions/:regionId"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentRegionDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/schools"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentSchoolsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/schools/:schoolId"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentSchoolDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/students"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentStudentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/students/:studentId"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentStudentDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/teachers/:teacherId"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentTeacherDetailPage />
          </ProtectedRoute>
        }
      />
  <Route
        path="/superintendent/Teachers"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentTeachersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/assessments"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentAssessmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/assessments/:assignmentId"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentAssessmentDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/reports"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/analytics"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentAnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/alerts"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentAlertsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/exports"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentExportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superintendent/settings"
        element={
          <ProtectedRoute requiredRole="superintendent">
            <SuperintendentSettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashboard"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/schools"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminSchools />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/regions"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminRegions />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/students"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminStudents />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/reports"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminReports />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/analytics"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminAnalytics />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/settings"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminSettings />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/student/:studentId/assessments"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminStudentAssessments />
          </ProtectedRoute>
        }
      />
      <Route
        path="/regional_admin_dashbord/student/:studentId/assessment/:assessmentId"
        element={
          <ProtectedRoute requiredRole="regional">
            <RegionalAdminStudentAssessmentDetails />
          </ProtectedRoute>
        }
      />
      <Route
        path="/"
        element={
          user ? (
            <Navigate to={
              user.role === 'admin' ? '/admin'
                : user.role === 'reviewer' ? '/reviewer'
                  : user.role === 'school' ? '/school'
                    : user.role === 'teacher' ? '/teacher'
                      : user.role === 'regional' ? '/regional_admin_dashboard'
                        : user.role === 'superintendent' ? '/superintendent/dashboard'
                        : '/dashboard'
            } replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Router>
  );
}

export default App;