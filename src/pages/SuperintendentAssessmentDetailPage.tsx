import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import { ArrowLeft, School, User } from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';

const COLORS = { primary: '#2563eb', grid: '#e2e8f0', rose: '#f43f5e', emerald: '#10b981' };
const BUCKETS = ['#f43f5e', '#f59e0b', '#3b82f6', '#10b981'];

const SuperintendentAssessmentDetailPage: React.FC = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const id = assignmentId ? parseInt(assignmentId, 10) : NaN;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!Number.isFinite(id)) {
      setError('Invalid assignment');
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const res = await regionsAPI.getMyRegionAssignmentSuperintendentDetail(id);
        if (alive) setData(res);
      } catch (e: any) {
        if (alive) {
          setError(e?.response?.data?.error || 'Failed to load assessment.');
          setData(null);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const title = data?.assignment?.name || `Assessment ${id}`;
  const kpis = data?.kpis;

  return (
    <SuperintendentLayout
      title={title}
      subtitle="Detailed performance and participation for this assignment."
      actions={
        <button
          type="button"
          onClick={() => navigate('/superintendent/assessments')}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to list
        </button>
      }
    >
      {loading && <div className="text-sm text-gray-500">Loading…</div>}
      {error && <div className="mb-4 text-sm text-rose-600">{error}</div>}

      {data && kpis && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Total students</div>
              <div className="su-kpi-value">{kpis.totalStudents}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Completed</div>
              <div className="su-kpi-value">{kpis.completedStudents}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Average score</div>
              <div className="su-kpi-value">{kpis.averageScorePct.toFixed(1)}%</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Completion rate</div>
              <div className="su-kpi-value">{kpis.completionRatePct.toFixed(1)}%</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Participation rate</div>
              <div className="su-kpi-value">{kpis.participationRatePct.toFixed(1)}%</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Subject</div>
              <div className="mt-2 text-sm font-medium text-gray-800">{data.assignment?.subjectName || '—'}</div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="su-chart-card p-4">
              <div className="mb-2 text-sm font-semibold text-gray-900">Performance distribution</div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.scoreDistribution || []}>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {(data.scoreDistribution || []).map((_: any, i: number) => (
                        <Cell key={i} fill={BUCKETS[i % BUCKETS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="su-chart-card p-4">
              <div className="mb-2 text-sm font-semibold text-gray-900">Subject focus</div>
              <div className="h-64">
                {data.subjectPerformance?.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.subjectPerformance} layout="vertical">
                      <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="subject" width={100} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Avg']} />
                      <Bar dataKey="avgScorePct" fill={COLORS.primary} radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No subject data.</div>
                )}
              </div>
            </div>
          </div>

          <div className="su-chart-card mb-4 p-4">
            <div className="mb-2 text-sm font-semibold text-gray-900">Question-level performance</div>
            <p className="mb-2 text-xs text-gray-500">Average correct rate per question (sample of attempts).</p>
            <div className="h-72">
              {(data.questionPerformance || []).length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(data.questionPerformance || []).map((q: any, i: number) => ({
                      ...q,
                      label: `Q${i + 1}`
                    }))}
                  >
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Avg correct']}
                      labelFormatter={(_, payload) =>
                        payload?.[0]?.payload?.questionText
                          ? String(payload[0].payload.questionText).slice(0, 120)
                          : ''
                      }
                    />
                    <Bar dataKey="avgPct" fill={COLORS.emerald} radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">
                  No question-level responses in scope yet.
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="su-surface p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">Top students</div>
              <ul className="space-y-2 text-sm">
                {(data.topStudents || []).map((s: any) => (
                  <li key={s.studentId} className="flex items-center justify-between gap-2 border-b border-gray-50 py-1">
                    <Link
                      to={`/superintendent/students/${s.studentId}`}
                      className="flex items-center gap-2 truncate text-indigo-700 hover:underline"
                    >
                      <User className="h-4 w-4 shrink-0" />
                      <span className="truncate">{s.name}</span>
                    </Link>
                    <span className="shrink-0 font-semibold text-emerald-700">
                      {s.scorePct != null ? `${s.scorePct.toFixed(1)}%` : '—'}
                    </span>
                  </li>
                ))}
                {!data.topStudents?.length && <li className="text-gray-500">No scores yet.</li>}
              </ul>
            </div>
            <div className="su-surface p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">Students to watch</div>
              <ul className="space-y-2 text-sm">
                {(data.lowStudents || []).map((s: any) => (
                  <li key={s.studentId} className="flex items-center justify-between gap-2 border-b border-gray-50 py-1">
                    <Link
                      to={`/superintendent/students/${s.studentId}`}
                      className="flex items-center gap-2 truncate text-indigo-700 hover:underline"
                    >
                      <User className="h-4 w-4 shrink-0" />
                      <span className="truncate">{s.name}</span>
                    </Link>
                    <span className="shrink-0 font-semibold text-rose-600">
                      {s.scorePct != null ? `${s.scorePct.toFixed(1)}%` : '—'}
                    </span>
                  </li>
                ))}
                {!data.lowStudents?.length && <li className="text-gray-500">No scores yet.</li>}
              </ul>
            </div>
          </div>

          <div className="su-surface mt-4 overflow-hidden p-4">
            <div className="mb-3 text-sm font-semibold text-gray-900">All students</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase text-gray-600">
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">School</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.students || []).map((s: any) => (
                    <tr key={s.studentId} className="border-b border-gray-100">
                      <td className="px-3 py-2">
                        <Link className="text-indigo-700 hover:underline" to={`/superintendent/students/${s.studentId}`}>
                          {s.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-gray-700">
                        <span className="inline-flex items-center gap-1">
                          <School className="h-3.5 w-3.5 text-gray-400" />
                          {s.school}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">{s.scorePct != null ? `${s.scorePct.toFixed(1)}%` : '—'}</td>
                      <td className="px-3 py-2">{s.isCompleted ? 'Completed' : 'Pending'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentAssessmentDetailPage;
