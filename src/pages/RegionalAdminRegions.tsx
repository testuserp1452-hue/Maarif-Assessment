import React, { useEffect, useMemo, useRef, useState } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { MapPin, Shield, Calendar } from 'lucide-react';
import {
  Chart,
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend,
  RadarController,
  RadialLinearScale,
} from 'chart.js';

Chart.register(
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend,
  RadarController,
  RadialLinearScale
);

type SimpleType = 'International' | 'Domestic' | 'Mixed';
function classifyType(raw: any): SimpleType {
  const v = String(raw || '').toLowerCase();
  const hasIntl = v.includes('international');
  const hasNat = v.includes('national') || v.includes('private') || v.includes('domestic');
  if (hasIntl && (hasNat || v.includes('&'))) return 'Mixed';
  if (hasNat && !hasIntl) return 'Domestic';
  return 'International';
}

function pctFromRit(avgRit: number | null) {
  if (avgRit == null || !Number.isFinite(avgRit)) return null;
  return Math.max(0, Math.min(100, (avgRit / 300) * 100));
}

function Donut({
  title,
  subtitle,
  labels,
  values,
  colors,
}: {
  title: string;
  subtitle: string;
  labels: string[];
  values: number[];
  colors: string[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, {
      type: 'doughnut',
      data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 3, borderColor: '#fff' }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, font: { size: 10 }, color: '#6b7280' } },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${c.raw}` } },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [labels.join('|'), values.join('|'), colors.join('|')]);
  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-200">
        <div className="text-sm font-semibold text-gray-900">{title}</div>
        <div className="text-xs text-gray-500">{subtitle}</div>
      </div>
      <div className="p-4 h-[180px]">
        <canvas ref={ref} style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  );
}

function StackedByCity({
  cities,
  intl,
  dom,
  mixed,
}: {
  cities: string[];
  intl: number[];
  dom: number[];
  mixed: number[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, {
      type: 'bar',
      data: {
        labels: cities,
        datasets: [
          { label: 'International', data: intl, backgroundColor: '#6366f1', borderRadius: 8, borderSkipped: false },
          { label: 'Domestic', data: dom, backgroundColor: '#10b981', borderRadius: 8, borderSkipped: false },
          { label: 'Mixed', data: mixed, backgroundColor: '#f59e0b', borderRadius: 8, borderSkipped: false },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, font: { size: 10 }, color: '#6b7280' } } },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: '#6b7280', font: { size: 10 } } },
          y: { stacked: true, beginAtZero: true, grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#6b7280', font: { size: 10 } } },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [cities.join('|'), intl.join('|'), dom.join('|'), mixed.join('|')]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

function TrendLine({ labels, values }: { labels: string[]; values: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Region avg',
            data: values,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16,185,129,.12)',
            fill: true,
            tension: 0.35,
            pointRadius: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.raw}%` } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#6b7280', font: { size: 10 } } },
          y: { min: 0, max: 100, grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#6b7280', font: { size: 10 } } },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [labels.join('|'), values.join('|')]);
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

const RegionalAdminRegions: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalStudents, setTotalStudents] = useState<number | null>(null);
  const [comparison, setComparison] = useState<any>(null);
  const [lexileRes, setLexileRes] = useState<any>(null);
  const [growthRes, setGrowthRes] = useState<any>(null);
  const [radarRes, setRadarRes] = useState<any>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Get the current user's assigned region
        const regionData = await regionsAPI.getMyRegion();
        setMyRegion(regionData);

        const [schoolsRes, studentsRes, compRes, lexRes, groRes, radarData] = await Promise.all([
          schoolsAPI.getAll(1, 1000).catch(() => ({ schools: [] })),
          regionsAPI.getMyRegionStudents(1, 1).catch(() => null),
          regionsAPI.getMyRegionSchoolComparison({}).catch(() => null),
          regionsAPI.getMyRegionLexileDistribution({}).catch(() => null),
          regionsAPI.getMyRegionGrowthData({}).catch(() => null),
          regionsAPI.getMyRegionSubjectPerformanceByType({}).catch(() => null),
        ]);

        const schoolList = (schoolsRes as any)?.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setSchools(schoolList);
        setTotalStudents(typeof (studentsRes as any)?.total === 'number' ? (studentsRes as any).total : null);
        setComparison(compRes);
        setLexileRes(lexRes);
        setGrowthRes(groRes);
        setRadarRes(radarData);
      } catch (error: any) {
        console.error('Error loading region data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load region data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Filter schools by region
  const regionSchools = React.useMemo(() => {
    if (!myRegion) return [];
    return schools.filter((school) =>
      (school.regions || []).some((r) => r.id === myRegion.id)
    );
  }, [schools, myRegion]);

  const schoolRows = useMemo(() => {
    // Build lookup from comparison data (metrics) keyed by schoolId
    const rows = Array.isArray(comparison?.schools) ? comparison.schools : [];
    const metrics = new Map<
      number,
      { avgRit: number | null; scorePct: number | null; students: number | null }
    >();
    rows.forEach((r: any) => {
      const sid = Number(r.schoolId);
      if (!sid) return;
      const avgRit = r.averageRITScore != null ? Number(r.averageRITScore) : null;
      const scorePct = pctFromRit(avgRit);
      const enrolled =
        r.totalStudents != null
          ? Number(r.totalStudents)
          : r.total_students != null
          ? Number(r.total_students)
          : null;
      metrics.set(sid, { avgRit, scorePct, students: enrolled });
    });
    const lexBySchool = new Map<number, number | null>();
    const lexList = Array.isArray(lexileRes?.lexileBySchool) ? lexileRes.lexileBySchool : [];
    lexList.forEach((r: any) => {
      const sid = Number(r?.schoolId);
      if (!sid) return;
      const med = r?.median != null ? Number(r.median) : null;
      lexBySchool.set(sid, med != null && Number.isFinite(med) ? med : null);
    });

    // Now map over all region schools so every school appears,
    // enriching with metrics when available.
    return regionSchools
      .map((s: any) => {
        const sid = Number(s.id);
        const m = metrics.get(sid) || { avgRit: null, scorePct: null, students: null };
        return {
          id: sid,
          name: s.name || `School ${sid}`,
          avgRit: m.avgRit,
          scorePct: m.scorePct,
          students: m.students,
          lexile: lexBySchool.get(sid) ?? null,
          type: classifyType(s.school_type),
          rawType: s.school_type || 'Unknown',
          address: s.address || '',
        };
      })
      .sort((a: any, b: any) => (b.scorePct ?? -1) - (a.scorePct ?? -1));
  }, [comparison, lexileRes, regionSchools]);

  const typeDonut = useMemo(() => {
    const counts: Record<SimpleType, number> = { International: 0, Domestic: 0, Mixed: 0 };
    regionSchools.forEach((s: any) => counts[classifyType(s.school_type)]++);
    return {
      labels: ['International', 'Domestic', 'Mixed'],
      values: [counts.International, counts.Domestic, counts.Mixed],
      colors: ['#6366f1', '#10b981', '#f59e0b'],
    };
  }, [regionSchools]);

  const perfCutoff = useMemo(() => {
    let on = 0;
    let near = 0;
    let below = 0;
    schoolRows.forEach((r: any) => {
      const v = r.scorePct;
      if (v == null) return;
      if (v >= 80) on++;
      else if (v >= 65) near++;
      else below++;
    });
    return {
      labels: ['On target', 'Near target', 'Below target'],
      values: [on, near, below],
      colors: ['#10b981', '#f59e0b', '#ef4444'],
    };
  }, [schoolRows]);

  const topCities = useMemo(() => {
    const cityOf = (addr: string) => {
      const a = String(addr || '');
      // take last comma chunk as "city" fallback
      const parts = a.split(',').map((p) => p.trim()).filter(Boolean);
      return parts.length ? parts[parts.length - 1] : 'Unknown';
    };
    const cityMap = new Map<string, { International: number; Domestic: number; Mixed: number }>();
    regionSchools.forEach((s: any) => {
      const city = cityOf(s.address || '');
      const t = classifyType(s.school_type);
      if (!cityMap.has(city)) cityMap.set(city, { International: 0, Domestic: 0, Mixed: 0 });
      cityMap.get(city)![t] += 1;
    });
    const sorted = Array.from(cityMap.entries()).sort((a, b) => (b[1].International + b[1].Domestic + b[1].Mixed) - (a[1].International + a[1].Domestic + a[1].Mixed));
    const top = sorted.slice(0, 6);
    return {
      cities: top.map((t) => t[0]),
      intl: top.map((t) => t[1].International),
      dom: top.map((t) => t[1].Domestic),
      mixed: top.map((t) => t[1].Mixed),
    };
  }, [regionSchools]);

  const trend = useMemo(() => {
    const series = Array.isArray(growthRes?.series) ? growthRes.series : [];
    // Use label + averageRITScore
    const sorted = [...series].sort((a: any, b: any) => String(a.label).localeCompare(String(b.label)));
    const labels = sorted.map((s: any) => s.label || `${s.assessmentPeriod} ${s.year}`);
    const values = sorted.map((s: any) => Math.round(pctFromRit(Number(s.averageRITScore)) ?? 0));
    return { labels, values };
  }, [growthRes]);

  const subjectRadar = useMemo(() => {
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
    ];
    const mk = (k: string, idx: number) => ({
      label: k,
      values: (Array.isArray((s as any)?.[k]) ? (s as any)[k] : []).map((v: any) =>
        v == null || Number.isNaN(Number(v)) ? 0 : Math.max(0, Math.min(100, Number(v)))
      ),
      color: palette[idx % palette.length],
    });
    if (labels.length && keys.length) {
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
      return { labels, series: other ? [...kept, other] : kept };
    }
    return null;
  }, [radarRes]);

  const radarFallback = useMemo(() => {
    const types = Array.from(
      new Set(regionSchools.map((s: any) => (s.school_type ?? 'Unknown').toString().trim() || 'Unknown'))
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
        values: labels.map(() => 0),
        color: palette[idx % palette.length],
      })),
    };
  }, [regionSchools]);

  const hasSubjectRadar = subjectRadar != null && subjectRadar.series.length > 0;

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
                  <span className="text-lg">Loading region data…</span>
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
              <div className="space-y-4">
                {/* Header strip */}
                <div className="bg-blue-50/60 border border-blue-100 rounded-xl px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                      <MapPin className="h-4 w-4 text-blue-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 truncate">
                        {myRegion.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        {myRegion.code && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white border border-blue-100 text-gray-700">
                            <span className="text-gray-500">Code:</span>
                            <span className="font-mono">{myRegion.code}</span>
                          </span>
                        )}
                        {myRegion.created_at && (
                          <span className="inline-flex items-center gap-1.5 text-gray-500">
                            <Calendar className="h-3.5 w-3.5 text-gray-400" />
                            Created: {new Date(myRegion.created_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ml-auto hidden sm:flex items-center gap-2 text-xs text-gray-600">
                      <span className="inline-flex items-center px-2 py-1 rounded-full bg-white border border-blue-100">
                        Overall {schoolRows[0]?.scorePct != null ? `${Math.round(schoolRows[0].scorePct)}%` : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* KPI strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Total schools</div>
                    <div className="mt-1 text-2xl font-semibold text-gray-900">{regionSchools.length}</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Total students</div>
                    <div className="mt-1 text-2xl font-semibold text-gray-900">{totalStudents ?? '—'}</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Region status</div>
                    <div className="mt-1 text-sm font-semibold text-emerald-700">Active</div>
                  </div>
                </div>

                {/* Donuts row */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <Donut
                    title="School type distribution"
                    subtitle="International / Domestic / Mixed"
                    labels={typeDonut.labels}
                    values={typeDonut.values}
                    colors={typeDonut.colors}
                  />
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">School performance radar</div>
                      <div className="text-xs text-gray-500">Average subject score (%) by school type</div>
                    </div>
                    <div className="p-4 h-[180px]">
                      <SubjectRadarByTypeChart
                        labels={hasSubjectRadar ? subjectRadar!.labels : radarFallback.labels}
                        series={hasSubjectRadar ? subjectRadar!.series : radarFallback.series}
                      />
                    </div>
                  </div>
                  <Donut
                    title="School cutoff breakdown"
                    subtitle="On / Near / Below target"
                    labels={perfCutoff.labels}
                    values={perfCutoff.values}
                    colors={perfCutoff.colors}
                  />
                </div>

                {/* Performance bars + stacked */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">District performance (top schools)</div>
                      <div className="text-xs text-gray-500">Top 6 by score</div>
                    </div>
                    <div className="p-4">
                      <div className="space-y-2">
                        {schoolRows.slice(0, 6).map((r: any) => (
                          <div key={r.id} className="flex items-center gap-3">
                            <div className="w-[180px] text-xs text-gray-700 truncate">{r.name}</div>
                            <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.round(r.scorePct ?? 0)}%`,
                                  background: (r.scorePct ?? 0) >= 80 ? '#10b981' : (r.scorePct ?? 0) >= 65 ? '#f59e0b' : '#ef4444',
                                }}
                              />
                            </div>
                            <div className="w-[44px] text-right text-xs font-semibold text-gray-700 tabular-nums">
                              {r.scorePct == null ? '—' : `${Math.round(r.scorePct)}%`}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Schools by city</div>
                      <div className="text-xs text-gray-500">Stacked by type (top 6)</div>
                    </div>
                    <div className="p-4 h-[220px]">
                      <StackedByCity cities={topCities.cities} intl={topCities.intl} dom={topCities.dom} mixed={topCities.mixed} />
                    </div>
                  </div>
                </div>

                {/* Trend row */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Regional performance trend</div>
                      <div className="text-xs text-gray-500">Average RIT mapped to %</div>
                    </div>
                    <div className="p-4 h-[220px]">
                      <TrendLine labels={trend.labels} values={trend.values} />
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <div className="text-sm font-semibold text-gray-900">Enrolled students (by school)</div>
                      <div className="text-xs text-gray-500">Top 8</div>
                    </div>
                    <div className="p-4">
                      <div className="space-y-2">
                        {schoolRows.slice(0, 8).map((r: any) => (
                          <div key={r.id} className="flex items-center justify-between text-sm">
                            <span className="text-gray-700 truncate">{r.name}</span>
                            <span className="font-semibold text-gray-900 tabular-nums">{r.students ?? '—'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Schools table */}
                <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-200">
                    <div className="text-sm font-semibold text-gray-900">Schools in {myRegion.name}</div>
                    <div className="text-xs text-gray-500">Live region metrics</div>
                  </div>
                  <div className="w-full overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                      <thead className="bg-gray-50">
                        <tr className="text-xs text-gray-500 uppercase tracking-wider">
                          <th className="px-4 py-3 text-left">School</th>
                          <th className="px-4 py-3 text-left">Type</th>
                          <th className="px-4 py-3 text-right">Students</th>
                          <th className="px-4 py-3 text-right">Score</th>
                          <th className="px-4 py-3 text-right">Lexile</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {schoolRows.map((r: any) => (
                          <tr key={r.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-gray-900">{r.name}</div>
                              <div className="text-xs text-gray-500 truncate max-w-[460px]">{r.address || ''}</div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border bg-gray-50 text-gray-700 border-gray-200">
                                {String(r.rawType || 'Unknown')}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-gray-900 tabular-nums">{r.students ?? '—'}</td>
                            <td className="px-4 py-3 text-right font-semibold text-gray-900 tabular-nums">
                              {r.scorePct == null ? '—' : `${Math.round(r.scorePct)}%`}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-gray-900 tabular-nums">
                              {r.lexile == null ? '—' : `${Math.round(r.lexile)}L`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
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

export default RegionalAdminRegions;
