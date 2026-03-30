import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cell,
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Download, Lightbulb, RefreshCw } from 'lucide-react';

const kpiCardClass = 'su-kpi p-4';
const chartCardClass = 'su-chart-card p-4';
const PIE_COLORS = ['#10b981', '#f59e0b'];

const SuperintendentDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [growthData, setGrowthData] = useState<any[]>([]);
  const [subjectPerformance, setSubjectPerformance] = useState<any[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [r, s, st, a, g, sp] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools(),
          regionsAPI.getMyRegionStudents(1, 5000),
          regionsAPI.getMyRegionAssignments(),
          regionsAPI.getMyRegionGrowthData(),
          regionsAPI.getMyRegionSubjectPerformance()
        ]);
        const pickArray = (obj: any, keys: string[]) => {
          if (Array.isArray(obj)) return obj;
          for (const key of keys) {
            if (Array.isArray(obj?.[key])) return obj[key];
          }
          return [];
        };

        setRegions(pickArray(r, ['regions']));
        setSchools(pickArray(s, ['schools']));
        setStudents(pickArray(st, ['students']));
        setAssignments(pickArray(a, ['assignments']));
        setGrowthData(pickArray(g, ['data', 'series']));
        setSubjectPerformance(pickArray(sp, ['data', 'subjectPerformance', 'subjects', 'rows']));
        setLastUpdated(new Date());
      } catch (e: any) {
        setError(e?.response?.data?.error || 'Failed to load superintendent dashboard.');
      } finally {
        setLoading(false);
      }
    };
  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const timer = setInterval(load, 180000);
    return () => clearInterval(timer);
  }, []);

  const kpis = useMemo(() => {
    const totalRegions = regions.length;
    const totalStudents = students.length;
    const totalSchools = schools.length;
    const averageScore =
      subjectPerformance.length > 0
        ? (
            subjectPerformance.reduce(
              (acc, item) =>
                acc +
                Number(
                  item.avgScore ??
                    item.avg_score ??
                    item.averageScore ??
                    item.average_score ??
                    item.score ??
                    item.scorePct ??
                    0
                ),
              0
            ) /
            subjectPerformance.length
          ).toFixed(1)
        : '0.0';
    const completionRate =
      assignments.length > 0
        ? (
            assignments.reduce((acc, a) => acc + Number(a.completionRate || a.completion_rate || 0), 0) /
            assignments.length
          ).toFixed(1)
        : '0.0';
    const growthPct =
      growthData.length > 0
        ? (() => {
            const directValues = growthData
              .map((item) => Number(item.growth ?? item.growthPct ?? item.growthPercentage))
              .filter((v) => Number.isFinite(v) && v !== 0);
            if (directValues.length > 0) {
              return (directValues.reduce((a, b) => a + b, 0) / directValues.length).toFixed(1);
            }

            // Fallback from BOY vs EOY series in latest year
            const latestYear = Math.max(
              ...growthData.map((item) => Number(item.year)).filter((v) => Number.isFinite(v))
            );
            const boy = growthData.find(
              (item) =>
                Number(item.year) === latestYear &&
                String(item.assessmentPeriod || item.assessment_period).toUpperCase() === 'BOY'
            );
            const eoy = growthData.find(
              (item) =>
                Number(item.year) === latestYear &&
                String(item.assessmentPeriod || item.assessment_period).toUpperCase() === 'EOY'
            );
            const boyScore = Number(boy?.averageRITScore ?? boy?.score);
            const eoyScore = Number(eoy?.averageRITScore ?? eoy?.score);
            if (Number.isFinite(boyScore) && Number.isFinite(eoyScore) && boyScore > 0) {
              return (((eoyScore - boyScore) / boyScore) * 100).toFixed(1);
            }
            return '0.0';
          })()
        : '0.0';
    const prevAvg = growthData.length >= 2 ? Number(growthData[growthData.length - 2]?.averageRITScore || 0) : 0;
    const lastAvg = growthData.length >= 1 ? Number(growthData[growthData.length - 1]?.averageRITScore || 0) : 0;
    const avgChange = prevAvg > 0 ? ((lastAvg - prevAvg) / prevAvg) * 100 : 0;
    return { totalRegions, totalStudents, totalSchools, averageScore, completionRate, growthPct, avgChange };
  }, [regions, students, schools, subjectPerformance, assignments, growthData]);

  const performanceTrend = useMemo(
    () =>
      growthData.map((d: any) => ({
        month: d.label || d.monthLabel || d.month || 'N/A',
        performance: Number(d.score || d.avgScore || d.averageRITScore || 0)
      })),
    [growthData]
  );

  const regionComparison = useMemo(
    () =>
      regions.map((r) => ({
        region: r.region_name || r.name || `Region ${r.region_id || r.id}`,
        regionId: Number(r.region_id || r.id),
        avg: Number(r.avg_score || r.averageScore || 0)
      })),
    [regions]
  );

  const scoreDistribution = useMemo(() => {
    const buckets = [
      { label: '0-20', value: 0 },
      { label: '21-40', value: 0 },
      { label: '41-60', value: 0 },
      { label: '61-80', value: 0 },
      { label: '81-100', value: 0 }
    ];
    students.forEach((s) => {
      const score = Number(s.score || s.avgScore || 0);
      if (score <= 20) buckets[0].value += 1;
      else if (score <= 40) buckets[1].value += 1;
      else if (score <= 60) buckets[2].value += 1;
      else if (score <= 80) buckets[3].value += 1;
      else buckets[4].value += 1;
    });
    return buckets;
  }, [students]);

  const topSchools = useMemo(
    () =>
      [...schools]
        .sort((a, b) => Number(b.avg_score || 0) - Number(a.avg_score || 0))
        .slice(0, 5),
    [schools]
  );

  const topRegion = useMemo(() => [...regionComparison].sort((a, b) => b.avg - a.avg)[0], [regionComparison]);
  const lowRegion = useMemo(() => [...regionComparison].sort((a, b) => a.avg - b.avg)[0], [regionComparison]);
  const top3Regions = useMemo(() => [...regionComparison].sort((a, b) => b.avg - a.avg).slice(0, 3), [regionComparison]);
  const bottom3Regions = useMemo(() => [...regionComparison].sort((a, b) => a.avg - b.avg).slice(0, 3), [regionComparison]);

  const completionStats = useMemo(() => {
    const assigned = assignments.reduce((acc, a) => acc + Number(a.assignedCount || 0), 0);
    const completed = assignments.reduce((acc, a) => acc + Number(a.completedCount || 0), 0);
    const pending = Math.max(0, assigned - completed);
    return [
      { name: 'Completed', value: completed },
      { name: 'Pending', value: pending }
    ];
  }, [assignments]);

  const lowSchools = useMemo(
    () => [...schools].sort((a, b) => Number(a.avg_score || 0) - Number(b.avg_score || 0)).slice(0, 8),
    [schools]
  );

  const subjectBars = useMemo(() => {
    const rows = subjectPerformance.map((s) => ({
      name: s.subjectName || s.subject || 'Subject',
      avg: Number(s.avgScore ?? s.avg_score ?? s.averageScore ?? s.average_score ?? s.score ?? 0)
    }));
    const min = Math.min(...rows.map((r) => r.avg), Number.POSITIVE_INFINITY);
    return rows.map((r) => ({ ...r, low: r.avg === min }));
  }, [subjectPerformance]);

  const insights = useMemo(() => {
    const belowAverage = scoreDistribution.slice(0, 2).reduce((sum, b) => sum + b.value, 0);
    const total = scoreDistribution.reduce((sum, b) => sum + b.value, 0) || 1;
    const belowPct = Math.round((belowAverage / total) * 100);
    const lowestSubject = [...subjectBars].sort((a, b) => a.avg - b.avg)[0];
    return [
      {
        icon: AlertTriangle,
        color: 'text-rose-600',
        text: lowRegion ? `${lowRegion.region} is currently the lowest performing region.` : 'Region performance baseline is being computed.'
      },
      {
        icon: Lightbulb,
        color: 'text-amber-600',
        text: `${belowPct}% of students are below average score bands.`
      },
      {
        icon: AlertTriangle,
        color: 'text-orange-600',
        text: lowestSubject ? `${lowestSubject.name} is the lowest-performing subject.` : 'Subject trend not available.'
      }
    ];
  }, [lowRegion, scoreDistribution, subjectBars]);

  const handleExport = () => {
    const data = {
      kpis,
      top3Regions,
      bottom3Regions,
      topSchools
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'superintendent-dashboard-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SuperintendentLayout
      title="Superintendent Dashboard"
      subtitle="Multi-region performance monitoring with cross-region insights."
      actions={
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className="px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white inline-flex items-center gap-1"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
          <button type="button" onClick={handleExport} className="px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" />Export</button>
        </div>
      }
    >
      <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <div className={kpiCardClass}><div className="su-kpi-label">Total Students</div><div className="su-kpi-value">{kpis.totalStudents}</div></div>
        <div className={kpiCardClass}><div className="su-kpi-label">Total Schools</div><div className="su-kpi-value">{kpis.totalSchools}</div></div>
        <div className={kpiCardClass}><div className="su-kpi-label">Total Regions</div><div className="su-kpi-value">{kpis.totalRegions}</div></div>
        <div className={kpiCardClass}><div className="su-kpi-label">Average Score</div><div className="su-kpi-value">{kpis.averageScore}%</div><div className={`text-xs mt-1 inline-flex items-center gap-1 ${kpis.avgChange >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{kpis.avgChange >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(kpis.avgChange).toFixed(1)}%</div></div>
        <div className={kpiCardClass}><div className="su-kpi-label">Assessment Completion Rate</div><div className="su-kpi-value">{kpis.completionRate}%</div></div>
        <div className={kpiCardClass}><div className="su-kpi-label">Growth (Last vs Previous)</div><div className="su-kpi-value">{kpis.growthPct}%</div></div>
      </div>

      <div className="mb-4 grid gap-3 xl:grid-cols-4">
        <div className="su-surface p-4 xl:col-span-1">
          <div className="text-sm font-semibold mb-3">Insights & Alerts</div>
          <div className="space-y-3">
            {insights.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <item.icon className={`h-4 w-4 mt-0.5 ${item.color}`} />
                <div className="text-xs text-gray-700">{item.text}</div>
              </div>
            ))}
            {lastUpdated && <div className="text-[11px] text-gray-400 pt-2 border-t">Updated: {lastUpdated.toLocaleTimeString()}</div>}
          </div>
        </div>
        <div className="xl:col-span-3 grid gap-3 lg:grid-cols-2">
        <div className={chartCardClass}>
          <div className="mb-2 text-sm font-semibold">Overall Performance Trend</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={performanceTrend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="performance" name="Performance" stroke="#4f46e5" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={chartCardClass}>
          <div className="text-sm font-semibold mb-2">Region Performance Comparison</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regionComparison}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="region" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="avg" fill="#0ea5e9" onClick={(d: any) => navigate(`/superintendent/schools?regionId=${d.regionId}`)}>
                  {regionComparison.map((entry, idx) => {
                    const max = Math.max(...regionComparison.map((r) => r.avg), 0);
                    const min = Math.min(...regionComparison.map((r) => r.avg), 0);
                    const fill = entry.avg === max ? '#10b981' : entry.avg === min ? '#ef4444' : '#0ea5e9';
                    return <Cell key={`cell-${idx}`} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <div className={chartCardClass}>
          <div className="text-sm font-semibold mb-2">Student Score Distribution</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreDistribution}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="#22c55e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={chartCardClass}>
          <div className="text-sm font-semibold mb-2">Subject-wise Performance</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectBars}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="avg" onClick={(d: any) => navigate(`/superintendent/students?subject=${encodeURIComponent(d.name)}`)}>
                  {subjectBars.map((entry, idx) => <Cell key={`sub-${idx}`} fill={entry.low ? '#ef4444' : '#f59e0b'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Top & Bottom Regions</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <div className="text-xs text-emerald-700 font-semibold mb-1">Top 3</div>
              {top3Regions.map((r) => <div key={r.region} className="text-xs flex justify-between"><span>{r.region}</span><span className="font-semibold text-emerald-700">{r.avg.toFixed(1)}%</span></div>)}
            </div>
            <div>
              <div className="text-xs text-rose-700 font-semibold mb-1">Bottom 3</div>
              {bottom3Regions.map((r) => <div key={r.region} className="text-xs flex justify-between"><span>{r.region}</span><span className="font-semibold text-rose-700">{r.avg.toFixed(1)}%</span></div>)}
            </div>
          </div>
        </div>
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Top Performing Schools</div>
          <div className="max-h-48 overflow-auto">
            <table className="su-table text-xs">
              <thead><tr><th className="px-2 py-2 text-left">School</th><th className="px-2 py-2 text-left">Region</th><th className="px-2 py-2 text-right">Score</th></tr></thead>
              <tbody>
                {topSchools.map((s) => (
                  <tr key={s.id} onClick={() => navigate(`/superintendent/students?schoolId=${s.id}`)} className="cursor-pointer">
                    <td className="px-2 py-2">{s.school_name || s.name}</td>
                    <td className="px-2 py-2">{s.region_name || '-'}</td>
                    <td className="px-2 py-2 text-right font-semibold text-emerald-700">{Number(s.avg_score || 0).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Low Performing Schools</div>
          <div className="max-h-48 overflow-auto">
            <table className="su-table text-xs">
              <thead><tr><th className="px-2 py-2 text-left">School</th><th className="px-2 py-2 text-left">Region</th><th className="px-2 py-2 text-right">Score</th></tr></thead>
              <tbody>
                {lowSchools.map((s) => (
                  <tr key={s.id} onClick={() => navigate(`/superintendent/students?schoolId=${s.id}`)} className="cursor-pointer">
                    <td className="px-2 py-2">{s.school_name || s.name}</td>
                    <td className="px-2 py-2">{s.region_name || '-'}</td>
                    <td className="px-2 py-2 text-right font-semibold text-rose-700">{Number(s.avg_score || 0).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="mb-4">
        <div className={chartCardClass}>
          <div className="text-sm font-semibold mb-2">Assessment Completion Rate</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={completionStats} dataKey="value" nameKey="name" innerRadius={70} outerRadius={110} label={(d) => `${d.name}: ${d.value}`}>
                  {completionStats.map((entry, idx) => <Cell key={`pie-${idx}`} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {loading && <div className="mt-4 text-sm text-gray-500">Loading dashboard data...</div>}
      {error && <div className="mt-4 text-sm text-rose-600">{error}</div>}
    </SuperintendentLayout>
  );
};

export default SuperintendentDashboard;
