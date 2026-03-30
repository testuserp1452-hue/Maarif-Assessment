import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';

const SuperintendentRegionDetailPage: React.FC = () => {
  const { regionId } = useParams<{ regionId: string }>();
  const navigate = useNavigate();
  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [growthSeries, setGrowthSeries] = useState<any[]>([]);
  const [subjectPerformance, setSubjectPerformance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [r, s, st, g, sp] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools().catch(() => ({ schools: [] })),
          regionsAPI.getMyRegionStudents(1, 5000).catch(() => ({ students: [] })),
          regionsAPI.getMyRegionGrowthData().catch(() => ({ series: [] })),
          regionsAPI.getMyRegionSubjectPerformance().catch(() => ({ subjectPerformance: [] }))
        ]);
        setRegions(Array.isArray(r?.regions) ? r.regions : []);
        setSchools(Array.isArray(s?.schools) ? s.schools : []);
        setStudents(Array.isArray(st?.students) ? st.students : []);
        setGrowthSeries(Array.isArray(g?.series) ? g.series : []);
        setSubjectPerformance(Array.isArray(sp?.subjectPerformance) ? sp.subjectPerformance : []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [regionId]);

  const targetRegionId = Number(regionId);
  const region = useMemo(() => regions.find((r) => Number(r.id || r.region_id) === targetRegionId), [regions, targetRegionId]);
  const regionSchools = useMemo(
    () => schools.filter((s) => Number(s.region_id || s.regionId) === targetRegionId),
    [schools, targetRegionId]
  );
  const regionStudents = useMemo(
    () => students.filter((s) => Number(s.region_id || s.regionId) === targetRegionId),
    [students, targetRegionId]
  );
  const topStudents = useMemo(() => [...regionStudents].slice(0, 10), [regionStudents]);

  const trend = useMemo(
    () =>
      growthSeries.map((g) => ({
        x: g.label || `${g.assessment_period || ''} ${g.year || ''}`.trim() || 'N/A',
        y: Number((g.averageRITScore || 0) / 3)
      })),
    [growthSeries]
  );

  const schoolComparison = useMemo(
    () =>
      regionSchools.map((s) => ({
        name: s.name || s.school_name || `School ${s.id}`,
        avg: Number(s.avg_score || 0)
      })),
    [regionSchools]
  );

  const subjectBars = useMemo(
    () =>
      subjectPerformance.map((s) => ({
        subject: s.subject_name || s.subjectName || s.subject || 'Subject',
        avg: Number(s.average_score || s.avg_score || s.score || 0)
      })),
    [subjectPerformance]
  );

  return (
    <SuperintendentLayout
      title={`Region Detail${region ? ` - ${region.name || region.region_name}` : ''}`}
      subtitle="Region-level KPIs, trends, school comparison, and top students."
      actions={<button className="px-3 py-2 rounded-lg border border-gray-300 text-xs bg-white" onClick={() => navigate('/superintendent/regions')}>Back to Regions</button>}
    >
      <div className="grid gap-3 md:grid-cols-3 mb-3">
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Students</div><div className="su-kpi-value">{regionStudents.length}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Schools</div><div className="su-kpi-value">{regionSchools.length}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Average Score</div><div className="su-kpi-value">{Number(region?.avg_score || 0).toFixed(1)}%</div></div>
      </div>

      <div className="grid gap-3 xl:grid-cols-3 mb-3">
        <div className="su-chart-card p-4 xl:col-span-2">
          <div className="text-sm font-semibold mb-2">Performance Trend</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="x" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="y" stroke="#2563eb" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="su-chart-card p-4">
          <div className="text-sm font-semibold mb-2">Subject-wise Performance</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectBars}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="subject" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="avg" fill="#10b981" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">School Comparison</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={schoolComparison}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="avg" fill="#f59e0b" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Top Students</div>
          <div className="overflow-auto max-h-64">
            <table className="su-table text-sm">
              <thead><tr><th className="px-3 py-2 text-left">Student</th><th className="px-3 py-2 text-left">School</th></tr></thead>
              <tbody>
                {topStudents.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2">{`${s.first_name || ''} ${s.last_name || ''}`.trim() || s.username}</td>
                    <td className="px-3 py-2">{s.school_name || '-'}</td>
                  </tr>
                ))}
                {!topStudents.length && <tr><td className="px-3 py-4 text-gray-500" colSpan={2}>No students found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {loading && <div className="mt-3 text-sm text-gray-500">Loading region details...</div>}
    </SuperintendentLayout>
  );
};

export default SuperintendentRegionDetailPage;
