import React, { useEffect, useMemo, useRef, useState } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI } from '../services/api';
import { Region, School } from '../types';
import { Building, MapPin, Search, X, Shield, ArrowUpDown } from 'lucide-react';
import {
  Chart,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  PolarAreaController,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  RadarController,
  RadialLinearScale,
  PointElement,
  LineElement,
  Filler,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  PolarAreaController,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  RadarController,
  RadialLinearScale,
  PointElement,
  LineElement,
  Filler
);

type SchoolTypeClass = 'International' | 'Domestic' | 'Mixed';

function classifySchoolType(raw: string | null | undefined): SchoolTypeClass {
  const v = String(raw || '').toLowerCase();
  if (!v) return 'International';
  const hasIntl = v.includes('international');
  const hasNat = v.includes('national') || v.includes('private') || v.includes('domestic');
  if (hasIntl && (hasNat || v.includes('&'))) return 'Mixed';
  if (hasNat && !hasIntl) return 'Domestic';
  return 'International';
}

function fmtInt(v: number | null) {
  return v == null || Number.isNaN(v) ? '—' : Math.round(v).toString();
}
function fmtPct(v: number | null) {
  return v == null || Number.isNaN(v) ? '—' : `${Math.round(v)}%`;
}

// (export removed along with header)

function PerfByTypeChart({ data }: { data: Array<{ label: string; value: number }> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = null;
    const sorted = [...data].sort((a, b) => b.value - a.value);
    const labels = sorted.map((d) => d.label);
    const vals = sorted.map((d) => d.value);
    const colors = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e'];
    chartRef.current = new Chart(ref.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            data: vals,
            backgroundColor: vals.map((_, idx) => `${colors[idx % colors.length]}cc`),
            borderColor: vals.map((_, idx) => colors[idx % colors.length]),
            borderWidth: 1.5,
            borderRadius: 10,
            borderSkipped: false,
            barThickness: 14,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => ` ${c.label}: ${c.raw}%`,
            },
          },
        },
        scales: {
          x: {
            min: 0,
            max: 100,
            grid: { color: 'rgba(0,0,0,.05)' },
            ticks: { color: '#6b7280', font: { size: 10 }, callback: (v) => `${v}` },
          },
          y: {
            grid: { display: false },
            ticks: { color: '#6b7280', font: { size: 10 } },
          },
        },
        indexAxis: 'y',
      },
    });
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

function ScoreDistributionChart({ buckets }: { buckets: Array<{ label: string; count: number; color: string }> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = null;
    chartRef.current = new Chart(ref.current, {
      type: 'doughnut',
      data: {
        labels: buckets.map((b) => b.label),
        datasets: [
          {
            data: buckets.map((b) => b.count),
            backgroundColor: buckets.map((b) => b.color),
            borderColor: '#ffffff',
            borderWidth: 3,
            hoverOffset: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              color: '#6b7280',
              font: { size: 10 },
              padding: 14,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const label = ctx.label || '';
                const v = Number(ctx.raw) || 0;
                return ` ${label}: ${v}`;
              },
            },
          },
        },
      },
    });
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [buckets]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

function SubjectRadarByTypeChart({
  labels,
  series,
}: {
  labels: string[];
  series: Array<{ label: string; values: number[]; color: string }>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = null;
    chartRef.current = new Chart(ref.current, {
      type: 'radar',
      data: {
        labels,
        datasets: series.map((s) => ({
          label: s.label,
          data: s.values,
          borderColor: s.color,
          backgroundColor: s.color.replace('1)', '0.14)'),
          pointBackgroundColor: s.color,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointRadius: 3,
          pointHoverRadius: 5,
          borderWidth: 2.5,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              color: '#6b7280',
              font: { size: 10 },
              padding: 14,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.dataset.label}: ${ctx.formattedValue}%`,
            },
          },
        },
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { display: false },
            grid: { color: 'rgba(0,0,0,.07)' },
            angleLines: { color: 'rgba(0,0,0,.07)' },
            pointLabels: { color: '#6b7280', font: { size: 10, weight: 600 } },
          },
        },
        elements: {
          line: { tension: 0.25 },
        },
      },
    });
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [labels, series]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

const RegionalAdminSchools: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [allSchools, setAllSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [, setInsightsLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<
    'name' | 'school_type' | 'students' | 'performance' | 'lexile'
  >('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [statsBySchoolId, setStatsBySchoolId] = useState<
    Map<number, { students: number | null; avgRit: number | null; performancePct: number | null }>
  >(new Map());
  const [lexileBySchoolId, setLexileBySchoolId] = useState<Map<number, number | null>>(new Map());
  const [subjectRadar, setSubjectRadar] = useState<{
    labels: string[];
    series: Array<{ label: string; values: number[]; color: string }>;
  }>({ labels: [], series: [] });

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setInsightsLoading(true);
        setError(null);

        // Load the essentials first (region + region schools list)
        const [regionData, regionSchoolsRes] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools().catch(() => ({ schools: [] })),
        ]);
        setMyRegion(regionData);
        const regionSchoolList =
          (regionSchoolsRes as any)?.schools ||
          (Array.isArray(regionSchoolsRes) ? (regionSchoolsRes as any) : []);
        setAllSchools(regionSchoolList);
        setLoading(false); // page can render immediately; insights will stream in

        // Load heavier insights in background (don’t block table render)
        (async () => {
          const [comparisonRes, lexileRes, radarRes] = await Promise.all([
            regionsAPI.getMyRegionSchoolComparison({}).catch(() => null),
            regionsAPI.getMyRegionLexileDistribution({}).catch(() => null),
            regionsAPI.getMyRegionSubjectPerformanceByType({}).catch(() => null),
          ]);

          const overall = Array.isArray((comparisonRes as any)?.schools)
            ? (comparisonRes as any).schools
            : Array.isArray((comparisonRes as any)?.overallScores)
            ? (comparisonRes as any).overallScores
            : [];
          const statsMap = new Map<number, { students: number | null; avgRit: number | null; performancePct: number | null }>();
          overall.forEach((r: any) => {
            const sid = Number(r?.schoolId);
            if (!sid) return;
            const students =
              r?.totalStudents != null
                ? Number(r.totalStudents)
                : r?.total_students != null
                ? Number(r.total_students)
                : r?.studentCount != null
                ? Number(r.studentCount)
                : r?.student_count != null
                ? Number(r.student_count)
                : null;
            const avgRit =
              r?.averageRITScore != null
                ? Number(r.averageRITScore)
                : r?.average_rit_score != null
                ? Number(r.average_rit_score)
                : null;
            const performancePct =
              avgRit != null && Number.isFinite(avgRit)
                ? Math.max(0, Math.min(100, (avgRit / 300) * 100))
                : null;
            statsMap.set(sid, {
              students: students != null && Number.isFinite(students) ? students : null,
              avgRit: avgRit != null && Number.isFinite(avgRit) ? avgRit : null,
              performancePct,
            });
          });
          setStatsBySchoolId(statsMap);

          const lexList = Array.isArray((lexileRes as any)?.lexileBySchool) ? (lexileRes as any).lexileBySchool : [];
          const lexMap = new Map<number, number | null>();
          lexList.forEach((r: any) => {
            const sid = Number(r?.schoolId);
            if (!sid) return;
            const med = r?.median != null ? Number(r.median) : null;
            lexMap.set(sid, med != null && Number.isFinite(med) ? med : null);
          });
          setLexileBySchoolId(lexMap);

          try {
            const labels = Array.isArray((radarRes as any)?.subjects) ? (radarRes as any).subjects : [];
            const s = (radarRes as any)?.series || {};
            const keys = Object.keys(s).filter((k) => Array.isArray((s as any)[k]));
            const palette = [
              'rgba(99,102,241,1)',
              'rgba(16,185,129,1)',
              'rgba(245,158,11,1)',
              'rgba(236,72,153,1)',
              'rgba(139,92,246,1)',
              'rgba(34,197,94,1)',
              'rgba(14,165,233,1)',
              'rgba(244,63,94,1)',
            ];
            const mk = (k: string, idx: number) => ({
              label: k,
              values: (Array.isArray((s as any)?.[k]) ? (s as any)[k] : []).map((v: any) =>
                v == null || Number.isNaN(Number(v)) ? 0 : Math.max(0, Math.min(100, Number(v)))
              ),
              color: palette[idx % palette.length],
            });
            if (labels.length) {
              const rawSeries = keys.map((k, idx) => mk(k, idx));
              const nonEmpty = rawSeries.filter((ser) => ser.values.some((v: number) => Number(v) > 0));
              const ranked = [...nonEmpty].sort((a, b) => {
                const aNonZero = a.values.filter((v: number) => v > 0).length;
                const bNonZero = b.values.filter((v: number) => v > 0).length;
                if (bNonZero !== aNonZero) return bNonZero - aNonZero;
                const aAvg = a.values.reduce((sum: number, v: number) => sum + v, 0) / Math.max(1, a.values.length);
                const bAvg = b.values.reduce((sum: number, v: number) => sum + v, 0) / Math.max(1, b.values.length);
                return bAvg - aAvg;
              });

              const MAX_TYPES = 5;
              const kept = ranked.slice(0, MAX_TYPES);
              const rest = ranked.slice(MAX_TYPES);
              const other =
                rest.length > 0
                  ? {
                      label: 'Other',
                      values: labels.map((_: string, i: number) => {
                        const nums = rest.map((r) => Number(r.values[i] ?? 0)).filter((v) => v > 0);
                        if (!nums.length) return 0;
                        return nums.reduce((sum, v) => sum + v, 0) / nums.length;
                      }),
                      color: 'rgba(107,114,128,1)',
                    }
                  : null;

              setSubjectRadar({ labels, series: other ? [...kept, other] : kept });
            }
          } catch {
            // ignore
          } finally {
            setInsightsLoading(false);
          }
        })();
      } catch (error: any) {
        console.error('Error loading schools data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load schools data. Please try again later.');
        }
      } finally {
        // If essentials failed, ensure spinner stops.
        setLoading(false);
        setInsightsLoading(false);
      }
    };
    loadData();
  }, []);

  // Filter schools by search term (schools are already region-scoped from the API)
  const filteredSchools = useMemo(() => {
    let filtered = allSchools;

    // Filter by search term
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter((school) => {
        return (
          (school.name && school.name.toLowerCase().includes(searchLower)) ||
          (school.address && school.address.toLowerCase().includes(searchLower)) ||
          (school.contact_email && school.contact_email.toLowerCase().includes(searchLower)) ||
          (school.contact_phone && school.contact_phone.toLowerCase().includes(searchLower)) ||
          (school.school_type && school.school_type.toLowerCase().includes(searchLower))
        );
      });
    }

    return filtered;
  }, [allSchools, searchTerm]);

  const enhancedSchools = useMemo(() => {
    return filteredSchools.map((s) => {
      const sid = Number((s as any).id);
      const stats = sid ? statsBySchoolId.get(sid) : undefined;
      const lex = sid ? lexileBySchoolId.get(sid) : undefined;
      return {
        school: s,
        students: stats?.students ?? null,
        performancePct: stats?.performancePct ?? null,
        lexile: lex ?? null,
      };
    });
  }, [filteredSchools, statsBySchoolId, lexileBySchoolId]);

  const sortedSchools = useMemo(() => {
    const list = [...enhancedSchools];
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === 'students') {
        return ((a.students ?? -1) - (b.students ?? -1)) * dir;
      }
      if (sortKey === 'performance') {
        return ((a.performancePct ?? -1) - (b.performancePct ?? -1)) * dir;
      }
      if (sortKey === 'lexile') {
        return ((a.lexile ?? -1) - (b.lexile ?? -1)) * dir;
      }
      const aVal =
        sortKey === 'name'
          ? (a.school.name || '').toString().toLowerCase()
          : (a.school.school_type || '').toString().toLowerCase();
      const bVal =
        sortKey === 'name'
          ? (b.school.name || '').toString().toLowerCase()
          : (b.school.school_type || '').toString().toLowerCase();
      return aVal.localeCompare(bVal) * dir;
    });
    return list;
  }, [enhancedSchools, sortKey, sortDir]);

  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const rawTypeCards = useMemo(() => {
    const counts = new Map<string, number>();
    enhancedSchools.forEach(({ school }) => {
      const raw = ((school as any).school_type ?? 'Unknown').toString().trim() || 'Unknown';
      counts.set(raw, (counts.get(raw) ?? 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const palette = [
      { border: 'border-t-indigo-500', pctBg: 'text-indigo-600' },
      { border: 'border-t-amber-500', pctBg: 'text-amber-600' },
      { border: 'border-t-purple-500', pctBg: 'text-purple-600' },
    ];
    return sorted.slice(0, 3).map(([label, count], idx) => ({
      label,
      count,
      pct: sortedSchools.length ? Math.round((count / sortedSchools.length) * 100) : 0,
      style: palette[idx % palette.length],
    }));
  }, [enhancedSchools, sortedSchools.length]);

  const perfByType = useMemo(() => {
    // Aggregate by the original school_type strings so the chart
    // matches the types shown elsewhere (cards/table).
    const acc = new Map<string, { sum: number; n: number }>();
    // Ensure ALL types appear (even with no performance yet)
    enhancedSchools.forEach(({ school }) => {
      const raw = ((school as any).school_type ?? 'Unknown').toString().trim() || 'Unknown';
      if (!acc.has(raw)) acc.set(raw, { sum: 0, n: 0 });
    });
    enhancedSchools.forEach(({ school, performancePct }) => {
      if (performancePct == null) return;
      const raw = ((school as any).school_type ?? 'Unknown').toString().trim() || 'Unknown';
      const current = acc.get(raw) ?? { sum: 0, n: 0 };
      current.sum += performancePct;
      current.n += 1;
      acc.set(raw, current);
    });
    return Array.from(acc.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, { sum, n }]) => ({
        label,
        value: n ? Math.round(sum / n) : 0,
      }));
  }, [enhancedSchools]);

  const radarFallback = useMemo(() => {
    const types = Array.from(
      new Set(
        enhancedSchools.map(({ school }) => {
          const raw = ((school as any).school_type ?? 'Unknown').toString().trim();
          return raw || 'Unknown';
        })
      )
    )
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 6);
    const labels = ['Maths', 'Science', 'English', 'Arabic', 'Social Studies'];
    const palette = [
      'rgba(99,102,241,1)',
      'rgba(16,185,129,1)',
      'rgba(245,158,11,1)',
      'rgba(236,72,153,1)',
      'rgba(139,92,246,1)',
      'rgba(34,197,94,1)',
    ];
    return {
      labels,
      series: types.map((t, idx) => ({
        label: t,
        values: [0, 0, 0, 0, 0],
        color: palette[idx % palette.length],
      })),
    };
  }, [enhancedSchools]);

  const scoreBuckets = useMemo(() => {
    const bins = [
      { label: '0–49', min: 0, max: 49, color: '#ef4444' },
      { label: '50–59', min: 50, max: 59, color: '#f97316' },
      { label: '60–69', min: 60, max: 69, color: '#f59e0b' },
      { label: '70–79', min: 70, max: 79, color: '#84cc16' },
      { label: '80–89', min: 80, max: 89, color: '#10b981' },
      { label: '90–100', min: 90, max: 100, color: '#059669' },
    ];
    const counts = bins.map((b) => ({ ...b, count: 0 }));
    enhancedSchools.forEach(({ performancePct }) => {
      if (performancePct == null) return;
      const v = Math.round(performancePct);
      const idx = counts.findIndex((b) => v >= b.min && v <= b.max);
      if (idx >= 0) counts[idx].count += 1;
    });
    return counts.map((b) => ({ label: b.label, count: b.count, color: b.color }));
  }, [enhancedSchools]);

  const hasSubjectRadar = subjectRadar.labels.length > 0 && subjectRadar.series.length > 0;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      {/* Main Layout with Sidebar */}
      <div className="flex pt-16">
        {/* Sidebar */}
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        {/* Main Content Area - Full Width */}
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
          <div className="w-full px-6 py-6">
            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading schools…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">
                  Access Restricted
                </h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : myRegion ? (
              <div className="space-y-5">
                {/* KPI cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Total schools</div>
                    <div className="mt-2 text-2xl font-semibold text-gray-900">{sortedSchools.length}</div>
                    <div className="mt-1 text-xs text-gray-500">Last updated just now</div>
                  </div>
                  {rawTypeCards.map((c) => (
                    <div
                      key={c.label}
                      className={`bg-white border border-gray-200 rounded-xl p-4 shadow-sm border-t-2 ${c.style.border}`}
                      title={c.label}
                    >
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide truncate">
                        {c.label}
                      </div>
                      <div className="mt-2 text-2xl font-semibold text-gray-900">{c.count}</div>
                      <div className="mt-1 text-xs text-gray-500">
                        <span className={`font-semibold ${c.style.pctBg}`}>{c.pct}%</span> of schools
                      </div>
                    </div>
                  ))}
                </div>

                {/* Charts row */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Performance by type</div>
                      <div className="text-xs text-gray-500">Average score % (normalized)</div>
                    </div>
                    <div className="p-4 h-[150px]">
                      <PerfByTypeChart data={perfByType} />
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Score distribution</div>
                      <div className="text-xs text-gray-500">Number of schools by score bucket</div>
                    </div>
                    <div className="p-4 h-[150px]">
                      <ScoreDistributionChart buckets={scoreBuckets} />
                    </div>
                    <div className="px-4 pb-4">
                      <div className="text-xs text-gray-500">
                        Total scored schools:{' '}
                        <span className="font-semibold text-gray-900">
                          {scoreBuckets.reduce((sum, b) => sum + b.count, 0)}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 text-xs">
                        {scoreBuckets.map((b) => (
                          <div key={b.label} className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-gray-600">
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-[3px]"
                                style={{ background: b.color }}
                              />
                              {b.label}
                            </span>
                            <span className="font-semibold text-gray-900 tabular-nums">{b.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Subject radar by type</div>
                      <div className="text-xs text-gray-500">Average subject score (%) by school type</div>
                    </div>
                    <div className="p-4 h-[210px]">
                      <SubjectRadarByTypeChart
                        labels={hasSubjectRadar ? subjectRadar.labels : radarFallback.labels}
                        series={
                          hasSubjectRadar
                            ? subjectRadar.series
                            : radarFallback.series
                        }
                      />
                    </div>
                    {hasSubjectRadar && (
                      <div className="px-4 pb-4">
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Live values</div>
                        <div className="mt-2 overflow-x-auto">
                          <table className="min-w-full text-xs">
                            <thead>
                              <tr className="text-gray-500">
                                <th className="text-left py-1 pr-3">Type</th>
                                {subjectRadar.labels.map((l) => (
                                  <th key={l} className="text-right py-1 px-2 whitespace-nowrap">{l}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {subjectRadar.series.map((s) => (
                                <tr key={s.label} className="border-t border-gray-100">
                                  <td className="py-1 pr-3 font-semibold text-gray-800">{s.label}</td>
                                  {s.values.map((v, i) => (
                                    <td key={`${s.label}-${i}`} className="text-right py-1 px-2 tabular-nums text-gray-700">
                                      {Math.round(v)}%
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Schools Table */}
                {sortedSchools.length === 0 ? (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                    <Building className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-700 mb-2">
                      {searchTerm ? 'No schools found' : 'No schools assigned'}
                    </h3>
                    <p className="text-gray-500">
                      {searchTerm 
                        ? 'Try adjusting your search to see more results.'
                        : 'No schools are assigned to this region yet.'}
                    </p>
                    {searchTerm && (
                      <button
                        onClick={() => setSearchTerm('')}
                        className="mt-4 inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-gray-900">All schools directory</div>
                      <div className="relative w-full max-w-[420px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Search schools..."
                          className="w-full pl-9 pr-9 py-2 text-sm border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50 sticky top-0 z-10">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider w-[44px]">#</th>
                            <th
                              className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none"
                              onClick={() => toggleSort('name')}
                            >
                              <div className="inline-flex items-center gap-2">School <ArrowUpDown className="h-4 w-4 text-gray-400" /></div>
                            </th>
                            <th
                              className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none"
                              onClick={() => toggleSort('school_type')}
                            >
                              <div className="inline-flex items-center gap-2">Type <ArrowUpDown className="h-4 w-4 text-gray-400" /></div>
                            </th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Location</th>
                            <th
                              className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none"
                              onClick={() => toggleSort('students')}
                            >
                              <div className="inline-flex items-center gap-2">Students <ArrowUpDown className="h-4 w-4 text-gray-400" /></div>
                            </th>
                            <th
                              className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none"
                              onClick={() => toggleSort('performance')}
                            >
                              <div className="inline-flex items-center gap-2">Score <ArrowUpDown className="h-4 w-4 text-gray-400" /></div>
                            </th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {sortedSchools.map(({ school, students, performancePct }, idx) => {
                            const score = performancePct == null ? null : Math.round(performancePct);
                            const status =
                              score == null ? { label: '—', cls: 'bg-gray-100 text-gray-600 border-gray-200' } :
                              score >= 80 ? { label: 'On target', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' } :
                              score >= 65 ? { label: 'Developing', cls: 'bg-amber-50 text-amber-700 border-amber-200' } :
                              { label: 'Needs support', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
                            const rawType = ((school as any).school_type ?? '').toString().trim();
                            const type = classifySchoolType(rawType);
                            const typePill =
                              type === 'International'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : type === 'Domestic'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-purple-50 text-purple-700 border-purple-200';
                            return (
                              <tr key={school.id} className="hover:bg-gray-50">
                                <td className="px-4 py-3 text-sm text-gray-500">{String(idx + 1).padStart(2, '0')}</td>
                                <td className="px-4 py-3">
                                  <div className="text-sm font-semibold text-gray-900">{school.name || '—'}</div>
                                  <div className="text-xs text-gray-500">ID: {school.id}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${typePill}`}>
                                    {rawType || '—'}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-start gap-2 text-sm text-gray-700 max-w-[340px]">
                                    <MapPin className="h-4 w-4 text-gray-400 mt-0.5 flex-shrink-0" />
                                    <span className="line-clamp-2">{(school as any).address || '—'}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right text-sm font-semibold text-gray-900">{fmtInt(students)}</td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3 min-w-[220px]">
                                    <div className="w-[140px] h-2 rounded-full bg-gray-100 overflow-hidden">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${score ?? 0}%`,
                                          background:
                                            score == null ? '#e5e7eb' : score >= 80 ? '#10b981' : score >= 65 ? '#f59e0b' : '#ef4444',
                                        }}
                                      />
                                    </div>
                                    <div className="text-sm font-semibold text-gray-700 tabular-nums w-[48px] text-right">{fmtPct(score)}</div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${status.cls}`}>
                                    {status.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                <Shield className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-700 mb-2">
                  No Region Assigned
                </h3>
                <p className="text-gray-500">
                  Your account is not assigned to any region. Please contact an administrator.
                </p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminSchools;
