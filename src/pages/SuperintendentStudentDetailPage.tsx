import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import { ArrowLeft } from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];

const SuperintendentStudentDetailPage: React.FC = () => {
  const { studentId } = useParams<{ studentId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState<any>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!studentId) return;
      setLoading(true);
      setError('');
      try {
        const res = await regionsAPI.getMyRegionStudentAssessments(Number(studentId));
        if (!alive) return;
        setPayload(res);
      } catch (e: any) {
        if (!alive) return;
        setError(e?.response?.data?.error || 'Failed to load student.');
        setPayload(null);
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [studentId]);

  const student = payload?.student;
  const assessments = (payload?.assessments || []) as any[];

  const trendData = useMemo(() => {
    return [...assessments]
      .reverse()
      .map((a) => ({
        label:
          `${a.assessment_period || ''} ${a.year || ''}`.trim() ||
          (a.date_taken ? String(a.date_taken).slice(0, 10) : `A${a.id}`),
        scorePct: a.rit_score != null ? Math.max(0, Math.min(100, (Number(a.rit_score) / 300) * 100)) : 0,
        subject: a.subject?.name || 'Subject'
      }));
  }, [assessments]);

  const subjectBars = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    assessments.forEach((a) => {
      const name = a.subject?.name || 'Subject';
      const pct = a.rit_score != null ? Math.max(0, Math.min(100, (Number(a.rit_score) / 300) * 100)) : 0;
      if (!pct) return;
      if (!m.has(name)) m.set(name, { sum: 0, n: 0 });
      const o = m.get(name)!;
      o.sum += pct;
      o.n += 1;
    });
    return Array.from(m.entries()).map(([subject, v]) => ({
      subject,
      avgScore: v.n ? v.sum / v.n : 0
    }));
  }, [assessments]);

  const withRit = assessments.filter((a) => a.rit_score != null);
  const avgScore =
    withRit.length > 0
      ? withRit.reduce((acc, a) => acc + (Number(a.rit_score) / 300) * 100, 0) / withRit.length
      : 0;

  const growthEst =
    assessments.length >= 2
      ? ((Math.max(...assessments.map((a) => Number(a.rit_score) || 0)) -
          Math.min(...assessments.map((a) => Number(a.rit_score) || 0))) /
          300) *
        100
      : 0;

  return (
    <SuperintendentLayout
      title={student ? `${student.firstName || ''} ${student.lastName || ''}`.trim() || 'Student' : 'Student'}
      subtitle="Individual performance and assessment history."
      actions={
        <button
          type="button"
          onClick={() => navigate('/superintendent/students')}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Students
        </button>
      }
    >
      {loading && <div className="text-sm text-gray-500">Loading…</div>}
      {error && <div className="text-sm text-rose-600">{error}</div>}

      {student && !loading && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="su-kpi p-4">
              <div className="su-kpi-label">School</div>
              <div className="text-lg font-semibold text-gray-900">{student.schoolName || '—'}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Grade</div>
              <div className="text-lg font-semibold text-gray-900">{student.gradeName || '—'}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Avg score (RIT→%)</div>
              <div className="su-kpi-value">{avgScore.toFixed(1)}%</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">RIT spread (est.)</div>
              <div className="su-kpi-value">{growthEst.toFixed(1)}%</div>
            </div>
          </div>

          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <div className="su-chart-card p-4">
              <div className="mb-2 text-sm font-semibold">Individual performance trend</div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: number) => [`${v.toFixed(1)}%`, 'Score']} />
                    <Line type="monotone" dataKey="scorePct" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="su-chart-card p-4">
              <div className="mb-2 text-sm font-semibold">Subject-wise performance</div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectBars} margin={{ bottom: 40 }}>
                    <CartesianGrid stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="subject" angle={-15} textAnchor="end" height={60} tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: number) => [`${v.toFixed(1)}%`, 'Avg']} />
                    <Bar dataKey="avgScore" radius={[6, 6, 0, 0]}>
                      {subjectBars.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="su-surface overflow-hidden p-4">
            <div className="mb-2 text-sm font-semibold text-gray-900">Assessment history</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase text-gray-600">
                    <th className="px-3 py-2">Period</th>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2 text-right">RIT</th>
                    <th className="px-3 py-2 text-right">Score %</th>
                    <th className="px-3 py-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {assessments.map((a) => {
                    const pct = a.rit_score != null ? (Number(a.rit_score) / 300) * 100 : null;
                    return (
                      <tr key={a.id} className="border-b border-gray-100">
                        <td className="px-3 py-2">{`${a.assessment_period || ''} ${a.year || ''}`.trim() || '—'}</td>
                        <td className="px-3 py-2">{a.subject?.name || '—'}</td>
                        <td className="px-3 py-2 text-right">{a.rit_score != null ? Number(a.rit_score).toFixed(1) : '—'}</td>
                        <td className="px-3 py-2 text-right">{pct != null ? `${pct.toFixed(1)}%` : '—'}</td>
                        <td className="px-3 py-2">{a.date_taken ? String(a.date_taken).slice(0, 10) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!assessments.length && <div className="py-6 text-center text-sm text-gray-500">No completed assessments.</div>}
            </div>
          </div>
        </>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentStudentDetailPage;
