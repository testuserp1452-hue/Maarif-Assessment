import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';

const SuperintendentSchoolDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { schoolId } = useParams();
  const sid = Number(schoolId || 0);

  const [school, setSchool] = useState<any>(null);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [topStudents, setTopStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [allSchools, reports, schoolStudents, top] = await Promise.all([
          regionsAPI.getMyRegionSchools().catch(() => ({ schools: [] })),
          regionsAPI.getMyRegionSchoolReports(sid).catch(() => ({ assessments: [] })),
          regionsAPI.getMyRegionSchoolStudents(sid).catch(() => ({ students: [] })),
          regionsAPI.getMyRegionSchoolTopPerformers(sid, { limit: 10 }).catch(() => ({ topPerformers: [] }))
        ]);
        const schools = Array.isArray(allSchools?.schools) ? allSchools.schools : [];
        setSchool(schools.find((s: any) => Number(s.id) === sid) || null);
        setAssessments(Array.isArray(reports?.assessments) ? reports.assessments : []);
        setStudents(Array.isArray(schoolStudents?.students) ? schoolStudents.students : []);
        setTopStudents(Array.isArray(top?.topPerformers) ? top.topPerformers : []);
      } catch (e: any) {
        setError(e?.response?.data?.error || 'Failed to load school detail');
      } finally {
        setLoading(false);
      }
    };
    if (sid) load();
  }, [sid]);

  const kpis = useMemo(() => {
    const totalStudents = students.length;
    const avgRit = assessments.length
      ? assessments.reduce((a, b) => a + Number(b.ritScore || 0), 0) / assessments.length
      : 0;
    const avgScore = (avgRit / 300) * 100;
    const trend = assessments
      .map((a) => ({ k: `${a.assessmentPeriod || ''} ${a.year || ''}`.trim(), v: Number(a.ritScore || 0) }))
      .filter((x) => x.v > 0);
    const growth = trend.length >= 2 ? ((trend[0].v - trend[trend.length - 1].v) / Math.max(1, trend[trend.length - 1].v)) * 100 : 0;
    return { totalStudents, avgScore, growth };
  }, [students, assessments]);

  const performanceTrend = useMemo(() => {
    const by = new Map<string, { sum: number; count: number }>();
    assessments.forEach((a) => {
      const key = `${a.assessmentPeriod || ''} ${a.year || ''}`.trim() || 'N/A';
      if (!by.has(key)) by.set(key, { sum: 0, count: 0 });
      const obj = by.get(key)!;
      obj.sum += Number(a.ritScore || 0);
      obj.count += 1;
    });
    return Array.from(by.entries()).map(([x, v]) => ({ x, y: v.count ? (v.sum / v.count / 300) * 100 : 0 }));
  }, [assessments]);

  const subjectPerf = useMemo(() => {
    const by = new Map<string, { sum: number; count: number }>();
    assessments.forEach((a) => {
      const key = a?.subject?.name || 'Subject';
      if (!by.has(key)) by.set(key, { sum: 0, count: 0 });
      const obj = by.get(key)!;
      obj.sum += Number(a.ritScore || 0);
      obj.count += 1;
    });
    return Array.from(by.entries()).map(([subject, v]) => ({ subject, score: v.count ? (v.sum / v.count / 300) * 100 : 0 }));
  }, [assessments]);

  const classwise = useMemo(() => {
    const by = new Map<string, { sum: number; count: number }>();
    assessments.forEach((a) => {
      const key = a?.grade?.name || 'Class';
      if (!by.has(key)) by.set(key, { sum: 0, count: 0 });
      const obj = by.get(key)!;
      obj.sum += Number(a.ritScore || 0);
      obj.count += 1;
    });
    return Array.from(by.entries()).map(([klass, v]) => ({ klass, score: v.count ? (v.sum / v.count / 300) * 100 : 0 }));
  }, [assessments]);

  const lowStudents = useMemo(() => {
    const rows = assessments
      .map((a) => ({
        id: a?.student?.id,
        name: `${a?.student?.firstName || ''} ${a?.student?.lastName || ''}`.trim() || a?.student?.username || '-',
        score: (Number(a.ritScore || 0) / 300) * 100
      }))
      .sort((a, b) => a.score - b.score);
    return rows.slice(0, 10);
  }, [assessments]);

  return (
    <SuperintendentLayout title={`School Detail${school?.name ? ` - ${school.name}` : ''}`} subtitle="Deep-dive view with performance, growth and student-level insights.">
      <div className="mb-3">
        <button type="button" className="text-sm text-blue-600 hover:underline" onClick={() => navigate('/superintendent/schools')}>
          Back to Schools
        </button>
      </div>

      <div className="mb-3 grid gap-3 md:grid-cols-3">
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Students</div><div className="su-kpi-value">{kpis.totalStudents}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Average Score</div><div className="su-kpi-value">{kpis.avgScore.toFixed(1)}%</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Growth</div><div className="su-kpi-value">{kpis.growth.toFixed(1)}%</div></div>
      </div>

      <div className="grid gap-3 xl:grid-cols-3 mb-3">
        <div className="su-chart-card p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Performance Trend</div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={performanceTrend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="x" />
                <YAxis />
                <Tooltip />
                <Line dataKey="y" stroke="#2563eb" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="su-chart-card p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Subject-wise Performance</div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectPerf}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="subject" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="score" fill="#10b981" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="su-chart-card p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Class-wise Performance</div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classwise}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="klass" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="score" fill="#f59e0b" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <div className="su-surface p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Student List</div>
          <div className="max-h-64 overflow-auto text-sm space-y-1">
            {students.map((s) => (
              <div key={s.id} className="flex items-center justify-between">
                <span>{`${s.first_name || s.firstName || ''} ${s.last_name || s.lastName || ''}`.trim() || s.username}</span>
                <span className="text-gray-500">{s.grade_name || '-'}</span>
              </div>
            ))}
            {!students.length && <div className="text-gray-500">No students found.</div>}
          </div>
        </div>
        <div className="su-surface p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Top-performing Students</div>
          <div className="max-h-64 overflow-auto text-sm space-y-1">
            {topStudents.map((s: any) => (
              <div key={s.id || s.studentId} className="flex items-center justify-between">
                <span>{`${s.firstName || ''} ${s.lastName || ''}`.trim() || s.username || '-'}</span>
                <span className="text-emerald-600 font-semibold">{Number(s.averageScore || s.score || 0).toFixed(1)}%</span>
              </div>
            ))}
            {!topStudents.length && <div className="text-gray-500">No top performers found.</div>}
          </div>
        </div>
        <div className="su-surface p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-2">Low-performing Students</div>
          <div className="max-h-64 overflow-auto text-sm space-y-1">
            {lowStudents.map((s) => (
              <div key={`${s.id}-${s.name}`} className="flex items-center justify-between">
                <span>{s.name}</span>
                <span className="text-rose-600 font-semibold">{s.score.toFixed(1)}%</span>
              </div>
            ))}
            {!lowStudents.length && <div className="text-gray-500">No low performers found.</div>}
          </div>
        </div>
      </div>

      {loading && <div className="mt-3 text-sm text-gray-500">Loading school detail...</div>}
      {error && <div className="mt-3 text-sm text-rose-600">{error}</div>}
    </SuperintendentLayout>
  );
};

export default SuperintendentSchoolDetailPage;

