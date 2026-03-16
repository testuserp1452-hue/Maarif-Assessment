import React, { useEffect, useMemo, useState, useRef } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI } from '../services/api';
import {
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts';
import {
  Chart,
  LineElement,
  PointElement,
  LineController,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip as ChartTooltip,
  Legend as ChartLegend,
} from 'chart.js';

Chart.register(
  LineElement,
  PointElement,
  LineController,
  CategoryScale,
  LinearScale,
  Filler,
  ChartTooltip,
  ChartLegend,
);

const COLORS = ['#1D9E75', '#378ADD', '#7F77DD', '#EF9F27', '#D4537E', '#5DCAA5'];

const RegionalAdminAnalytics: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<any | null>(null);
  const [subjectPerformance, setSubjectPerformance] = useState<any[]>([]);
  const growthCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Static demo data for charts that mirror the HTML prototype
  const studentDistributionData = [
    { name: 'Gr. 1–3', value: 48, color: '#1D9E75' },
    { name: 'Gr. 4–6', value: 55, color: '#378ADD' },
    { name: 'Gr. 7–9', value: 46, color: '#7F77DD' },
    { name: 'Gr. 10–12', value: 39, color: '#EF9F27' },
  ];

  const dokLevelData = [
    { name: 'Recall', value: 42 },
    { name: 'Skill', value: 68 },
    { name: 'Strategic', value: 55 },
    { name: 'Extended', value: 23 },
  ];

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setLoadingAnalytics(true);
        const [growthData, competencyData] = await Promise.all([
          regionsAPI.getMyRegionGrowthData(),
          regionsAPI.getMyRegionCompetencyMastery(),
        ]);

        setAnalyticsData({
          growth: growthData,
          competency: competencyData,
        });
      } catch (error) {
        console.error('Error loading regional analytics page data:', error);
      } finally {
        setLoadingAnalytics(false);
      }
    };

    loadAnalytics();
  }, []);

  // Map analytics data into chart-friendly shapes
  useEffect(() => {
    if (analyticsData?.competency?.subjects && Array.isArray(analyticsData.competency.subjects)) {
      setSubjectPerformance(
        analyticsData.competency.subjects.map((s: any, idx: number) => ({
          name: s.name || s.subject || `Subject ${idx + 1}`,
          percent: s.score || s.percentage || 0,
          color: COLORS[idx % COLORS.length],
        }))
      );
    } else {
      setSubjectPerformance([]);
    }
  }, [analyticsData]);

  const hasSubjectData = useMemo(() => subjectPerformance.length > 0, [subjectPerformance]);

  // Initialize Student growth trend chart (match HTML prototype exactly)
  useEffect(() => {
    const canvas = growthCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
        datasets: [
          {
            label: 'Enrolled',
            data: [140, 148, 155, 158, 162, 165, 168, 172, 175, 180, 185, 188],
            borderColor: '#1D9E75',
            backgroundColor: 'rgba(29,158,117,0.07)',
            fill: true,
            tension: 0.4,
            pointRadius: 2.5,
            pointBackgroundColor: '#1D9E75',
            borderWidth: 2,
          },
          {
            label: 'Active',
            data: [132, 140, 147, 151, 155, 158, 162, 166, 170, 174, 179, 183],
            borderColor: '#378ADD',
            backgroundColor: 'rgba(55,138,221,0.04)',
            fill: true,
            tension: 0.4,
            pointRadius: 2.5,
            pointBackgroundColor: '#378ADD',
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { mode: 'index', intersect: false },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 10 }, color: '#888' },
          },
          y: {
            grid: { color: 'rgba(0,0,0,0.04)' },
            ticks: { font: { size: 10 }, color: '#888' },
            min: 120,
            max: 200,
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />

      <div className="flex pt-16">
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        <main
          className={`flex-1 transition-all duration-300 ${
            sidebarOpen ? 'ml-64' : 'ml-20'
          } h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}
        >
          <div className="w-full px-6 py-6">
            <div className="page-header-card">
              <div className="page-header">
                <div>
                  <div className="page-title">Analytics</div>
                  <div className="page-sub">
                    Deep-dive analytics and visualizations for your region.
                  </div>
                </div>
              </div>
            </div>

            {/* Student growth trend + Subject performance grid (HTML-style g2 layout) */}
            <div className="g2">
              {/* Student growth trend */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#1D9E75' }} />
                    Student growth trend
                  </div>
                  <div className="cas">
                    <div className="chip active">Monthly</div>
                    <div className="chip">Quarterly</div>
                  </div>
                </div>
                <div className="cb">
                  <div className="lgr">
                    <div className="li">
                      <div className="ls" style={{ background: '#1D9E75' }} />
                      Enrolled
                    </div>
                    <div className="li">
                      <div className="ls" style={{ background: '#378ADD' }} />
                      Active
                    </div>
                  </div>
                  <div style={{ position: 'relative', height: 200 }}>
                    <canvas
                      ref={growthCanvasRef}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Subject performance */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#7F77DD' }} />
                    Subject performance
                  </div>
                </div>
                <div className="cb" style={{ paddingTop: 10 }}>
                  {loadingAnalytics ? (
                    <div className="text-sm text-gray-500">Loading analytics…</div>
                  ) : !hasSubjectData ? (
                    <div className="text-sm text-gray-500">No subject performance data.</div>
                  ) : (
                    <div className="pbar-wrap">
                      {subjectPerformance.map((subject) => (
                        <div key={subject.name} className="prow">
                          <div className="prt">
                            <span className="sj">{subject.name}</span>
                            <span className="pc">{`${subject.percent}%`}</span>
                          </div>
                          <div className="ptr">
                            <div
                              className="pf"
                              style={{
                                width: `${Math.max(0, Math.min(100, subject.percent))}%`,
                                background: subject.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Second row: Student distribution, DOK levels, Top schools (HTML-style g3 layout) */}
            <div className="g3">
              {/* Student distribution doughnut */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#378ADD' }} />
                    Student distribution
                  </div>
                </div>
                <div className="cb">
                  <div className="lgr" style={{ marginBottom: 4 }}>
                    {studentDistributionData.map((item) => (
                      <div className="li" key={item.name}>
                        <div className="ls" style={{ background: item.color }} />
                        {item.name}
                      </div>
                    ))}
                  </div>
                  <div style={{ position: 'relative', height: 150 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={studentDistributionData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="60%"
                          outerRadius="90%"
                          paddingAngle={2}
                        >
                          {studentDistributionData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} stroke="transparent" />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div
                    style={{
                      textAlign: 'center',
                      fontSize: 12,
                      color: 'var(--color-text-secondary)',
                      marginTop: 6,
                    }}
                  >
                    188 total students
                  </div>
                </div>
              </div>

              {/* DOK level distribution bar chart */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#EF9F27' }} />
                    DOK level distribution
                  </div>
                </div>
                <div className="cb">
                  <div style={{ position: 'relative', height: 178 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dokLevelData}>
                        <CartesianGrid vertical={false} stroke="#e5e7eb" />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: '#64748b', fontSize: 10 }}
                          axisLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#64748b', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip />
                        <Bar
                          dataKey="value"
                          radius={[5, 5, 0, 0]}
                          fill="#5DCAA5"
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Top performing schools (static demo list) */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#D4537E' }} />
                    Top performing schools
                  </div>
                </div>
                <div>
                  {[
                    { name: 'Ajyal International', meta: 'International', score: 95 },
                    { name: 'Al-Faisaliah Islamic', meta: 'National', score: 91 },
                    { name: 'Al Faisaliah Islamic School 2', meta: 'International', score: 87 },
                    { name: 'Maatri Riyadha', meta: 'National & International', score: 83 },
                    { name: 'Maatri Riyadha 2', meta: 'International', score: 79 },
                  ].map((school, index) => (
                    <div className="tsr" key={school.name}>
                      <div className="trk">{`0${index + 1}`}</div>
                      <div className="tni">
                        <div className="nm">{school.name}</div>
                        <div className="mt">{school.meta}</div>
                      </div>
                      <div className="sbw">
                        <div className="sbt">
                          <div
                            className="sbf"
                            style={{ width: `${school.score}%` }}
                          />
                        </div>
                      </div>
                      <div className="tsc">{`${school.score}%`}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminAnalytics;