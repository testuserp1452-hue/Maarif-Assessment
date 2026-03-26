import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Navigation from '../components/Navigation';
import { schoolDashboardAPI } from '../services/api';
import { SchoolSidebar } from '../components/SchoolSidebar';
import Breadcrumbs from '../components/Breadcrumbs';
import { ArrowLeft, Eye, Search, X } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';

type Student = {
  id: number;
  firstName?: string;
  lastName?: string;
  username: string;
  gradeName?: string;
};

type StudentAssessment = {
  id: number;
  subject: { id: number; name: string };
  assignment: { id: number; name: string } | null;
  assessmentPeriod: string;
  year: number;
  dateTaken: string;
  assessmentMode?: string;
  ritScore: number;
  correctAnswers?: number;
  totalQuestions?: number;
  durationMinutes?: number | null;
};

type AssignmentSummary = {
  assigned: number;
  attended: number;
  notAttended: number;
};

const SchoolStudentAssessmentsPage: React.FC = () => {
  const { studentId } = useParams<{ studentId: string }>();
  const navigate = useNavigate();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [student, setStudent] = useState<Student | null>(null);
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [assignmentSummary, setAssignmentSummary] = useState<AssignmentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const assessmentsPerPage = 10;

  useEffect(() => {
    const load = async () => {
      if (!studentId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await schoolDashboardAPI.getStudentAssessments(
          Number(studentId)
        );
        setStudent(data.student);
        setAssessments(data.assessments || []);
        setAssignmentSummary(data.assignmentSummary || null);
      } catch (err: any) {
        console.error('Error loading school student assessments:', err);
        setError(
          err?.response?.data?.error ||
            'Failed to load student assessments.'
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [studentId]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const a of assessments) set.add(a.subject?.name || '');
    return Array.from(set).filter(Boolean).sort();
  }, [assessments]);

  const periods = useMemo(() => {
    const set = new Set<string>();
    for (const a of assessments) set.add(a.assessmentPeriod || '');
    return Array.from(set).filter(Boolean).sort();
  }, [assessments]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return assessments.filter((a) => {
      const matchesSearch =
        !q ||
        (a.subject?.name || '').toLowerCase().includes(q) ||
        (a.assignment?.name || '').toLowerCase().includes(q);

      const matchesSubject =
        subjectFilter === 'all' || a.subject?.name === subjectFilter;

      const matchesPeriod =
        periodFilter === 'all' || a.assessmentPeriod === periodFilter;

      return matchesSearch && matchesSubject && matchesPeriod;
    });
  }, [assessments, searchTerm, subjectFilter, periodFilter]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(filtered.length / assessmentsPerPage)),
    [filtered.length]
  );

  const paginatedAssessments = useMemo(() => {
    const start = (currentPage - 1) * assessmentsPerPage;
    return filtered.slice(start, start + assessmentsPerPage);
  }, [filtered, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, subjectFilter, periodFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const summary = useMemo(() => {
    const attended = assessments.length;
    const avg =
      attended > 0
        ? assessments.reduce((sum, a) => sum + (a.ritScore || 0), 0) / attended
        : 0;
    const best =
      attended > 0 ? Math.max(...assessments.map((a) => a.ritScore || 0)) : 0;
    const last =
      attended > 0
        ? [...assessments]
            .sort((a, b) => (a.dateTaken < b.dateTaken ? 1 : -1))[0]?.ritScore
        : 0;
    return { attended, avg, best, last };
  }, [assessments]);

  const trendData = useMemo(() => {
    const ordered = [...assessments].sort((a, b) =>
      a.dateTaken > b.dateTaken ? 1 : -1
    );
    return ordered.map((a) => ({
      date: a.dateTaken
        ? new Date(a.dateTaken).toLocaleDateString('en-US', {
            month: 'short',
            year: '2-digit'
          })
        : '',
      rit: a.ritScore,
      subject: a.subject?.name
    }));
  }, [assessments]);

  const subjectBars = useMemo(() => {
    const acc: Record<string, { total: number; n: number }> = {};
    for (const a of assessments) {
      const key = a.subject?.name || 'Unknown';
      acc[key] = acc[key] || { total: 0, n: 0 };
      acc[key].total += a.ritScore || 0;
      acc[key].n += 1;
    }
    return Object.entries(acc)
      .map(([subject, v]) => ({
        subject,
        avgRit: v.n ? Math.round(v.total / v.n) : 0,
        count: v.n
      }))
      .sort((a, b) => b.count - a.count);
  }, [assessments]);

  const subjectPie = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const a of assessments) {
      const key = a.subject?.name || 'Unknown';
      acc[key] = (acc[key] || 0) + 1;
    }
    return Object.entries(acc)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [assessments]);

  const pieColors = ['#3b82f6', '#10b981', '#f97316', '#a855f7', '#22c55e', '#0ea5e9', '#ef4444'];

  const studentName =
    student?.firstName || student?.lastName
      ? `${student?.firstName || ''} ${student?.lastName || ''}`.trim()
      : student?.username || 'Student';

  const breadcrumbStudentLabel =
    studentName && studentName !== 'Student' ? studentName : `Student #${studentId || ''}`.trim();

  const breadcrumbReportsLabel = `${breadcrumbStudentLabel} Reports`;

  return (
    <div style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}>
      <Navigation />
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          <SchoolSidebar
            activeTab="students"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-8 lg:px-10 2xl:px-14 py-12">
            <div
              className="w-full max-w-[1800px] mx-auto bg-white rounded-2xl p-8"
              style={{ boxShadow: 'var(--shadow-lg)', marginTop: '2.5rem' }}
            >
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <Breadcrumbs
                    items={[
                      { label: 'School Dashboard', onClick: () => navigate('/school?tab=overview') },
                      { label: 'Students', onClick: () => navigate('/school?tab=students') },
                      { label: breadcrumbReportsLabel }
                    ]}
                  />
                  <h1 className="text-2xl font-semibold text-gray-900">
                    {studentName} — Reports
                  </h1>
                  {student?.gradeName && (
                    <p className="text-sm text-gray-600 mt-1">
                      {student.gradeName}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/school?tab=students')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50 shadow-sm"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  Loading student reports...
                </div>
              ) : error ? (
                <div className="py-10 text-center text-red-500 text-sm">
                  {error}
                </div>
              ) : (
                <>
                  {/* Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Assessments Attended
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {summary.attended}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Not Attended Assessments
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {assignmentSummary?.notAttended ?? 0}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Average RIT
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {summary.attended ? Math.round(summary.avg) : '—'}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Best RIT
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {summary.attended ? summary.best : '—'}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Latest RIT
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {summary.attended ? summary.last : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        RIT Trend
                      </p>
                      {trendData.length === 0 ? (
                        <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                          No attended assessments yet.
                        </div>
                      ) : (
                        <div className="h-56">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={trendData} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} />
                              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                              <YAxis tick={{ fontSize: 11 }} />
                              <Tooltip />
                              <Line type="monotone" dataKey="rit" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Average RIT by Subject
                      </p>
                      {subjectBars.length === 0 ? (
                        <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                          No attended assessments yet.
                        </div>
                      ) : (
                        <div className="h-56">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={subjectBars} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} />
                              <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                              <YAxis tick={{ fontSize: 11 }} />
                              <Tooltip />
                              <Bar dataKey="avgRit" fill="#10b981" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Subject-wise Attended Assessments
                      </p>
                      {subjectPie.length === 0 ? (
                        <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                          No attended assessments yet.
                        </div>
                      ) : (
                        <div className="h-56">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={subjectPie}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="45%"
                                outerRadius={70}
                                labelLine={false}
                              >
                                {subjectPie.map((_, idx) => (
                                  <Cell
                                    key={`sub-${idx}`}
                                    fill={pieColors[idx % pieColors.length]}
                                  />
                                ))}
                              </Pie>
                              <Tooltip formatter={(value: any) => [`${value} assessments`, 'Count']} />
                              <Legend verticalAlign="bottom" height={40} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Filters + List */}
                  <div className="flex flex-col md:flex-row gap-3 md:items-end md:justify-between mb-4">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Period
                        </label>
                        <select
                          value={periodFilter}
                          onChange={(e) => setPeriodFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="all">All</option>
                          {periods.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Subject
                        </label>
                        <select
                          value={subjectFilter}
                          onChange={(e) => setSubjectFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="all">All</option>
                          {subjects.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="w-full md:w-96">
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Search
                      </label>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Search by subject or assignment..."
                          className="w-full pl-9 pr-9 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            aria-label="Clear search"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {filtered.length === 0 ? (
                    <div className="py-10 text-center text-gray-500 text-sm">
                      No attended assessments match your filters.
                    </div>
                  ) : (
                    <>
                    <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr className="border-b border-gray-200">
                            <th className="px-5 py-3 text-left font-semibold text-gray-700">
                              Assessment
                            </th>
                            <th className="px-5 py-3 text-left font-semibold text-gray-700">
                              Subject
                            </th>
                            <th className="px-5 py-3 text-center font-semibold text-gray-700">
                              Period
                            </th>
                            <th className="px-5 py-3 text-center font-semibold text-gray-700">
                              RIT
                            </th>
                            <th className="px-5 py-3 text-center font-semibold text-gray-700">
                              Date
                            </th>
                            <th className="px-5 py-3 text-center font-semibold text-gray-700">
                              View
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedAssessments.map((a) => (
                            <tr key={a.id} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="px-5 py-3 text-gray-900 font-medium whitespace-nowrap">
                                {a.assignment?.name || 'Assessment'}
                              </td>
                              <td className="px-5 py-3 text-gray-700 whitespace-nowrap">
                                {a.subject?.name || '—'}
                              </td>
                              <td className="px-5 py-3 text-center text-gray-700 whitespace-nowrap">
                                {a.assessmentPeriod} {a.year}
                              </td>
                              <td className="px-5 py-3 text-center font-semibold text-gray-900 whitespace-nowrap">
                                {a.ritScore ?? '—'}
                              </td>
                              <td className="px-5 py-3 text-center text-gray-700 whitespace-nowrap">
                                {a.dateTaken
                                  ? new Date(a.dateTaken).toLocaleDateString('en-US', {
                                      year: 'numeric',
                                      month: 'short',
                                      day: 'numeric'
                                    })
                                  : '—'}
                              </td>
                              <td className="px-5 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      `/school/students/${student?.id}/assessments/${a.id}/results`,
                                      {
                                        state: {
                                          breadcrumbStudentName: breadcrumbStudentLabel,
                                          breadcrumbAssessmentName:
                                            a.assignment?.name || a.subject?.name || 'Assessment'
                                        }
                                      }
                                    )
                                  }
                                  className="inline-flex items-center justify-center rounded-full p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition"
                                  title="View detailed report"
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <p className="text-xs text-gray-500">
                      Showing {(currentPage - 1) * assessmentsPerPage + 1}
                      –
                      {Math.min(currentPage * assessmentsPerPage, filtered.length)} of {filtered.length}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className={`px-3 py-1.5 text-xs rounded-md border ${
                          currentPage === 1
                            ? 'text-gray-300 border-gray-200 cursor-not-allowed'
                            : 'text-gray-600 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        Previous
                      </button>
                      <span className="text-xs text-gray-600">
                        Page {currentPage} of {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className={`px-3 py-1.5 text-xs rounded-md border ${
                          currentPage === totalPages
                            ? 'text-gray-300 border-gray-200 cursor-not-allowed'
                            : 'text-gray-600 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                    </>
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default SchoolStudentAssessmentsPage;

