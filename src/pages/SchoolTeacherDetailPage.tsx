import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import SchoolLayout from '../components/SchoolLayout';
import { teachersAPI } from '../services/api';
import { ArrowLeft, Eye, FileText } from 'lucide-react';

type TeacherDetailPayload = Awaited<ReturnType<typeof teachersAPI.getDetails>>;

const SchoolTeacherDetailPage: React.FC = () => {
  const { teacherId } = useParams<{ teacherId: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TeacherDetailPayload | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!teacherId) return;
      try {
        setLoading(true);
        setError(null);
        const res = await teachersAPI.getDetails(Number(teacherId));
        setData(res);
      } catch (err: any) {
        setError(err?.response?.data?.error || 'Failed to load teacher details.');
        setData(null);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [teacherId]);

  const teacherName = useMemo(() => {
    const t = data?.teacher;
    if (!t) return 'Teacher';
    const full = `${t.firstName || ''} ${t.lastName || ''}`.trim();
    return full || t.username || 'Teacher';
  }, [data]);

  const stats = useMemo(() => {
    const assignedGradesCount = data?.assignedGrades?.length || 0;
    const totalStudents = (data?.gradeStats || []).reduce((sum, g) => sum + (g.studentCount || 0), 0);
    const completed = (data?.gradeStats || []).reduce((sum, g) => sum + (g.completedAssessments || 0), 0);
    const avgRitAll = (() => {
      const arr = (data?.gradeStats || []).map((g) => g.avgRit).filter((v): v is number => typeof v === 'number');
      if (!arr.length) return null;
      return arr.reduce((s, v) => s + v, 0) / arr.length;
    })();
    const createdCount = data?.createdAssignments?.length || 0;
    return { assignedGradesCount, totalStudents, completed, avgRitAll, createdCount };
  }, [data]);

  return (
    <SchoolLayout activeTab="teachers">
      <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-8 lg:px-10 2xl:px-14 py-12">
            <div
              className="w-full max-w-[1800px] mx-auto bg-white rounded-2xl p-8"
              style={{ boxShadow: 'var(--shadow-lg)', marginTop: '2.5rem' }}
            >
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <h1 className="text-2xl font-semibold text-gray-900">{teacherName}</h1>
                  {data?.teacher?.username && (
                    <p className="text-sm text-gray-600 mt-1">@{data.teacher.username}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/school?tab=teachers')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50 shadow-sm"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">Loading teacher details...</div>
              ) : error ? (
                <div className="py-10 text-center text-red-500 text-sm">{error}</div>
              ) : !data ? (
                <div className="py-10 text-center text-gray-500 text-sm">No data.</div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Assigned Grades</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats.assignedGradesCount}</p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Students</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats.totalStudents}</p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Completed Assessments</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats.completed}</p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Avg RIT (Grades)</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats.avgRitAll != null ? Math.round(stats.avgRitAll) : '—'}</p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Created Assessments</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats.createdCount}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <div className="border border-gray-200 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-900">Assigned grades (summary)</h2>
                      </div>
                      {data.gradeStats.length === 0 ? (
                        <div className="text-sm text-gray-500">No assigned grades.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-50">
                              <tr className="border-b">
                                <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Students</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Avg RIT</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Completed</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.gradeStats.map((g) => (
                                <tr key={g.gradeId} className="border-b hover:bg-gray-50">
                                  <td className="py-3 px-4 font-medium">{g.gradeName}</td>
                                  <td className="py-3 px-4 text-center">{g.studentCount}</td>
                                  <td className="py-3 px-4 text-center">{g.avgRit != null ? Math.round(g.avgRit) : '—'}</td>
                                  <td className="py-3 px-4 text-center">{g.completedAssessments}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="border border-gray-200 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-900">Assessments created by teacher</h2>
                      </div>
                      {data.createdAssignments.length === 0 ? (
                        <div className="text-sm text-gray-500">No created assessments found.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-50">
                              <tr className="border-b">
                                <th className="text-left py-3 px-4 font-semibold text-gray-700">Name</th>
                                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                                <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Assigned</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Submitted</th>
                                <th className="text-center py-3 px-4 font-semibold text-gray-700">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.createdAssignments.map((a) => (
                                <tr key={a.id} className="border-b hover:bg-gray-50">
                                  <td className="py-3 px-4 font-medium">{a.name}</td>
                                  <td className="py-3 px-4 text-gray-700">{a.subjectName || '—'}</td>
                                  <td className="py-3 px-4 text-gray-700">{a.gradeName || '—'}</td>
                                  <td className="py-3 px-4 text-center font-semibold">{a.assignedStudents || 0}</td>
                                  <td className="py-3 px-4 text-center font-semibold">{a.submittedStudents || 0}</td>
                                  <td className="py-3 px-4 text-center">
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/school/assignments/${a.id}/students`, { state: { assignment: a } })}
                                      className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50"
                                    >
                                      <Eye className="h-4 w-4" />
                                      View
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-6 pt-6 border-t border-gray-200 text-xs text-gray-500 flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    This page is school-scoped and shows only data for your school.
                  </div>
                </>
              )}
            </div>
      </main>
    </SchoolLayout>
  );
};

export default SchoolTeacherDetailPage;

