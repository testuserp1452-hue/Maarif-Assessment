import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Navigation from '../components/Navigation';
import { schoolDashboardAPI } from '../services/api';
import { SchoolSidebar } from '../components/SchoolSidebar';
import Breadcrumbs from '../components/Breadcrumbs';
import { X, Eye } from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts';

interface Assignment {
  id: number;
  name: string;
  gradeName?: string;
  subjectName?: string;
  mode?: string;
}

interface AssignmentStudent {
  id: number;
  firstName?: string;
  lastName?: string;
  username: string;
  gradeName?: string;
  hasSubmitted?: boolean;
  latestScore?: number | null;
  latestAssessmentId?: number | null;
}

interface AssignmentQuestion {
  id: number;
  order: number;
  text: string;
  type: string;
  dokLevel: string | number | null;
}

const SchoolAssignmentStudentsPage: React.FC = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [assignment] = useState<Assignment | null>(
    (location.state as any)?.assignment || null
  );
  const [students, setStudents] = useState<AssignmentStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [submissionFilter, setSubmissionFilter] = useState<'all' | 'submitted' | 'not_submitted'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const studentsPerPage = 10;

  const [questionTypeData, setQuestionTypeData] = useState<Array<{ name: string; value: number }>>([]);

  const questionTypeColors = ['#3b82f6', '#10b981', '#f97316', '#a855f7'];

  const [dokLevelData, setDokLevelData] = useState<Array<{ level: string; count: number }>>([]);

  useEffect(() => {
    const loadStudents = async () => {
      if (!assignmentId) return;
      try {
        setLoading(true);
        const data = await schoolDashboardAPI.getAssignmentStudents(Number(assignmentId));
        setStudents(data.students || []);
      } catch (error) {
        console.error('Error loading assignment students:', error);
        setStudents([]);
      } finally {
        setLoading(false);
      }
    };

    loadStudents();
  }, [assignmentId]);

  useEffect(() => {
    const loadInsights = async () => {
      if (!assignmentId) return;
      try {
        setLoadingInsights(true);
        const data = await schoolDashboardAPI.getAssignmentQuestions(Number(assignmentId));
        const questions: AssignmentQuestion[] = data.questions || [];

        const typeCounts = new Map<string, number>();
        const dokCounts = new Map<number, number>([
          [1, 0],
          [2, 0],
          [3, 0],
          [4, 0]
        ]);

        for (const q of questions) {
          const t = (q.type || '').trim() || 'Not Set';
          typeCounts.set(t, (typeCounts.get(t) || 0) + 1);

          const rawDok = q.dokLevel;
          const dok =
            typeof rawDok === 'number'
              ? rawDok
              : typeof rawDok === 'string'
              ? Number(rawDok)
              : NaN;
          if ([1, 2, 3, 4].includes(dok)) {
            dokCounts.set(dok, (dokCounts.get(dok) || 0) + 1);
          }
        }

        const typesArr = Array.from(typeCounts.entries())
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value);

        const dokArr = [1, 2, 3, 4].map((n) => ({
          level: `DOK ${n}`,
          count: dokCounts.get(n) || 0
        }));

        setQuestionTypeData(typesArr);
        setDokLevelData(dokArr);
      } catch (error) {
        console.error('Error loading assignment insights:', error);
        setQuestionTypeData([]);
        setDokLevelData([]);
      } finally {
        setLoadingInsights(false);
      }
    };

    loadInsights();
  }, [assignmentId]);

  const summaryStats = useMemo(() => {
    const total = students.length;
    const submittedCount = students.filter((s) => s.hasSubmitted).length;
    const notSubmittedCount = total - submittedCount;

    const submittedScores = students
      .filter((s) => s.hasSubmitted && typeof s.latestScore === 'number')
      .map((s) => s.latestScore as number);

    const overallScores = students
      .filter((s) => typeof s.latestScore === 'number')
      .map((s) => s.latestScore as number);

    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((sum, v) => sum + v, 0) / arr.length : 0;

    const avgOverall = avg(overallScores);
    const avgSubmitted = avg(submittedScores);

    const participationRate = total ? (submittedCount / total) * 100 : 0;

    return {
      total,
      submittedCount,
      notSubmittedCount,
      avgOverall,
      avgSubmitted,
      participationRate
    };
  }, [students]);

  const filteredStudents = useMemo(() => {
    let list = [...students];

    if (studentSearch.trim()) {
      const q = studentSearch.toLowerCase();
      list = list.filter((s) => {
        const first = s.firstName?.toLowerCase() || '';
        const last = s.lastName?.toLowerCase() || '';
        const full = `${first} ${last}`.trim();
        const grade = s.gradeName?.toLowerCase() || '';
        return (
          first.includes(q) ||
          last.includes(q) ||
          full.includes(q) ||
          grade.includes(q)
        );
      });
    }

    if (submissionFilter === 'submitted') {
      list = list.filter((s) => s.hasSubmitted);
    } else if (submissionFilter === 'not_submitted') {
      list = list.filter((s) => !s.hasSubmitted);
    }

    return list;
  }, [students, studentSearch, submissionFilter]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(filteredStudents.length / studentsPerPage)),
    [filteredStudents.length]
  );

  const paginatedStudents = useMemo(() => {
    const start = (currentPage - 1) * studentsPerPage;
    return filteredStudents.slice(start, start + studentsPerPage);
  }, [filteredStudents, currentPage]);

  const title = assignment
    ? assignment.name
    : 'Assessment';

  return (
    <div style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}>
      <Navigation />
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          <SchoolSidebar
            activeTab="assessmentList"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-8 lg:px-10 2xl:px-14 py-12">
            <div
              className="w-full max-w-[2000px] mx-auto bg-white rounded-2xl p-8"
              style={{
                boxShadow: 'var(--shadow-lg)',
                marginTop: '2.5rem'
              }}
            >
            <div className="flex flex-col gap-4 mb-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Breadcrumbs
                    items={[
                      { label: 'School Dashboard', onClick: () => navigate('/school?tab=overview') },
                      { label: 'Assessment', onClick: () => navigate('/school?tab=assessmentList') },
                      { label: assignment?.name || 'Assessment' }
                    ]}
                  />
                  <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
                  {assignment && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {assignment.gradeName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                          {assignment.gradeName}
                        </span>
                      )}
                      {assignment.subjectName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
                          {assignment.subjectName}
                        </span>
                      )}
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-100">
                        {assignment.mode || 'Standard'}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {assignment?.id && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/school/assignments/${assignment.id}/questions`, {
                          state: { assignment }
                        })
                      }
                      className="inline-flex items-center gap-1 px-4 py-2 text-sm border border-blue-600 text-blue-600 rounded-full hover:bg-blue-50 shadow-sm"
                    >
                      View Assessment
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/school?tab=assessmentList')}
                    className="inline-flex items-center gap-1 px-4 py-2 text-sm border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50 shadow-sm"
                  >
                    <X className="h-4 w-4" />
                    Back
                  </button>
                </div>
              </div>
            </div>

            {/* Left-side assessment insights (charts) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
              <div className="bg-gray-50 rounded-xl px-4 py-3">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                  Question Types
                </p>
                {loadingInsights ? (
                  <div className="h-48 flex items-center justify-center text-sm text-gray-500">
                    Loading chart...
                  </div>
                ) : questionTypeData.length === 0 ? (
                  <div className="h-48 flex items-center justify-center text-sm text-gray-500">
                    No question data available.
                  </div>
                ) : (
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={questionTypeData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={60}
                          labelLine={false}
                        >
                          {questionTypeData.map((_, index) => (
                            <Cell
                              key={`qt-${index}`}
                              fill={questionTypeColors[index % questionTypeColors.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => [`${value} questions`, 'Count']} />
                        <Legend verticalAlign="bottom" height={24} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="bg-gray-50 rounded-xl px-4 py-3">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                  DOK Level Distribution
                </p>
                {loadingInsights ? (
                  <div className="h-48 flex items-center justify-center text-sm text-gray-500">
                    Loading chart...
                  </div>
                ) : dokLevelData.length === 0 ? (
                  <div className="h-48 flex items-center justify-center text-sm text-gray-500">
                    No question data available.
                  </div>
                ) : (
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={dokLevelData}
                        margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value: any) => [`${value} questions`, 'Count']} />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="#3b82f6" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
              <div className="bg-gray-50 rounded-xl px-4 py-3">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                  Total Students
                </p>
                <p className="text-2xl font-semibold text-gray-900">
                  {summaryStats.total}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  <span className="text-green-600 font-semibold">
                    {summaryStats.submittedCount} submitted
                  </span>{' '}
                  ·{' '}
                  <span className="text-red-600 font-semibold">
                    {summaryStats.notSubmittedCount} not submitted
                  </span>
                </p>
              </div>

              <div className="bg-gray-50 rounded-xl px-4 py-3">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                  Average Score
                </p>
                <p className="text-2xl font-semibold text-gray-900">
                  {summaryStats.avgOverall ? Math.round(summaryStats.avgOverall) : '—'}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  <span className="text-purple-600 font-semibold">
                    Submitted only: {summaryStats.avgSubmitted ? Math.round(summaryStats.avgSubmitted) : '—'}
                  </span>
                </p>
              </div>

              <div className="bg-gray-50 rounded-xl px-4 py-3">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                  Participation Rate
                </p>
                <p className="text-2xl font-semibold text-gray-900">
                  {summaryStats.participationRate ? `${Math.round(summaryStats.participationRate)}%` : '0%'}
                </p>
                <p className="text-xs mt-1 text-blue-600 font-semibold">
                  Share of students who have submitted this assessment.
                </p>
              </div>
            </div>

            {/* Filters and search below KPI cards */}
            <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between mb-6">
              <div className="w-full md:w-72 relative">
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => {
                    setStudentSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by name or grade..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex gap-2">
                <select
                  value={submissionFilter}
                  onChange={(e) => {
                    setSubmissionFilter(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Students</option>
                  <option value="submitted">Submitted</option>
                  <option value="not_submitted">Not Submitted</option>
                </select>
              </div>
            </div>


              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">Loading students...</div>
              ) : filteredStudents.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  No students assigned to this assessment yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 sticky top-0 z-10">
                      <tr className="border-b border-gray-200">
                        <th className="px-5 py-3 text-left font-semibold text-gray-700">
                          First Name
                        </th>
                        <th className="px-5 py-3 text-left font-semibold text-gray-700">
                          Last Name
                        </th>
                        <th className="px-5 py-3 text-left font-semibold text-gray-700">
                          Grade
                        </th>
                        <th className="px-5 py-3 text-left font-semibold text-gray-700">
                          Score
                        </th>
                        <th className="px-5 py-3 text-center font-semibold text-gray-700">
                          Status
                        </th>
                        <th className="px-5 py-3 text-center font-semibold text-gray-700">
                          View Report
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedStudents.map((s, index) => (
                        <tr
                          key={s.id}
                          className={`border-b border-gray-100 hover:bg-gray-50 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50/60'}`}
                        >
                        <td className="px-5 py-3 text-gray-900 font-medium whitespace-nowrap">
                          {s.firstName || '—'}
                        </td>
                        <td className="px-5 py-3 text-gray-900 font-medium whitespace-nowrap">
                          {s.lastName || '—'}
                        </td>
                          <td className="px-5 py-3 text-gray-700 whitespace-nowrap">
                            {s.gradeName || '—'}
                          </td>
                        <td className="px-5 py-3 text-gray-700 whitespace-nowrap">
                          {typeof s.latestScore === 'number' ? Math.round(s.latestScore) : '—'}
                        </td>
                          <td className="px-5 py-3 text-center">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                                s.hasSubmitted
                                  ? 'bg-green-100 text-green-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {s.hasSubmitted ? 'Submitted' : 'Not Submitted'}
                            </span>
                          </td>
                        <td className="px-5 py-3 text-center">
                          <button
                            type="button"
                            disabled={!s.hasSubmitted || !s.latestAssessmentId}
                            onClick={() => {
                              if (!assignment || !s.latestAssessmentId) return;
                              navigate(
                                `/school/assignments/${assignment.id}/students/${s.id}/report`,
                                {
                                  state: {
                                    assignment,
                                    student: s,
                                    assessmentId: s.latestAssessmentId,
                                    breadcrumbFrom: 'assignment'
                                  }
                                }
                              );
                            }}
                            className={`inline-flex items-center justify-center rounded-full p-1.5 transition ${
                              s.hasSubmitted && s.latestAssessmentId
                                ? 'text-gray-500 hover:text-blue-600 hover:bg-blue-50'
                                : 'text-gray-300 cursor-not-allowed'
                            }`}
                            title={
                              s.hasSubmitted && s.latestAssessmentId
                                ? 'View detailed report'
                                : 'Report available after submission'
                            }
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                        </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Pagination */}
            {filteredStudents.length > 0 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                <div className="text-sm text-gray-600">
                  Showing{' '}
                  {(currentPage - 1) * studentsPerPage + 1}
                  {'–'}
                  {Math.min(currentPage * studentsPerPage, filteredStudents.length)} of{' '}
                  {filteredStudents.length} students
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                  >
                    Previous
                  </button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .slice(
                        Math.max(0, currentPage - 3),
                        Math.max(0, currentPage - 3) + 5
                      )
                      .map((page) => (
                        <button
                          key={page}
                          type="button"
                          onClick={() => setCurrentPage(page)}
                          className={`px-3 py-1.5 text-sm border rounded-md ${
                            currentPage === page
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          {page}
                        </button>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};

export default SchoolAssignmentStudentsPage;

