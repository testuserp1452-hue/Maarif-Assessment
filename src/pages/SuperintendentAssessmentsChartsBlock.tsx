import React, { useMemo } from 'react';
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
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { DashboardData } from './SuperintendentAssessmentsPage.types';

const COLORS = {
  primary: '#2563eb',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  grid: '#e2e8f0'
};

const STATUS_PIE = ['#94a3b8', '#3b82f6', '#10b981'];

const shortName = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Fixed heights for html2pdf capture (ResponsiveContainer + html2canvas is unreliable). */
const PDF_PERF_BAR_H = 308;
const PDF_PIE_H = 328;
const PDF_LINE_H = 268;
const PDF_PARTICIPATION_BAR_H = 268;

type Props = {
  data: DashboardData;
  onOpenAssessment: (id: number) => void;
  /** When true, use fixed pixel charts so PDF capture fills the card width. */
  pdfMode?: boolean;
  /** Inner chart width (root width minus card padding); required when pdfMode. */
  pdfChartWidth?: number;
};

const SuperintendentAssessmentsChartsBlock: React.FC<Props> = ({
  data,
  onOpenAssessment,
  pdfMode,
  pdfChartWidth = 0
}) => {
  const usePdfCharts = Boolean(pdfMode && pdfChartWidth > 0);

  const perfData = useMemo(() => {
    const rows = data?.performanceComparison || [];
    if (!rows.length) return [];
    const maxLabel = usePdfCharts ? 16 : 22;
    const scores = rows.map((r) => r.avgScorePct);
    const max = Math.max(...scores);
    const min = Math.min(...scores);
    return rows.map((r) => ({
      ...r,
      short: shortName(r.name, maxLabel),
      isHigh: r.avgScorePct === max,
      isLow: r.avgScorePct === min && scores.length > 1
    }));
  }, [data, usePdfCharts]);

  const participationRows = useMemo(() => {
    const maxLabel = usePdfCharts ? 14 : 20;
    return data.participationByAssessment.map((r) => ({
      ...r,
      short: shortName(r.name, maxLabel)
    }));
  }, [data.participationByAssessment, usePdfCharts]);

  const pieData = useMemo(() => {
    const d = data?.statusDistribution || [];
    return d.map((x) => ({ name: x.name, value: x.value, pct: x.pct }));
  }, [data]);

  const chartGrid = (pdf: boolean) => ['grid gap-4', pdf ? 'grid-cols-1' : 'lg:grid-cols-2'].filter(Boolean).join(' ');
  const listsGrid = (pdf: boolean) => ['grid gap-4', pdf ? 'grid-cols-1' : 'md:grid-cols-2'].filter(Boolean).join(' ');

  return (
    <>
      <div className={chartGrid(usePdfCharts)}>
        <div className="su-chart-card p-4">
          <div className="mb-2 text-sm font-semibold text-gray-900">Assessment Performance Comparison</div>
          <div className={usePdfCharts ? 'min-w-0' : 'h-72 min-w-0'}>
            {perfData.length ? (
              usePdfCharts ? (
                <div className="pdf-assessments-chart-host">
                  <BarChart
                    width={pdfChartWidth}
                    height={PDF_PERF_BAR_H}
                    data={perfData}
                    margin={{ top: 8, right: 10, left: 4, bottom: 78 }}
                  >
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis
                      dataKey="short"
                      angle={-32}
                      textAnchor="end"
                      height={92}
                      interval={0}
                      tick={{ fontSize: 8 }}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Avg score']} />
                    <Bar dataKey="avgScorePct" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                      {perfData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.isHigh ? COLORS.emerald : entry.isLow ? COLORS.rose : COLORS.primary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={288} minWidth={0}>
                  <BarChart data={perfData} margin={{ top: 8, right: 8, left: 0, bottom: 56 }}>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis dataKey="short" angle={-25} textAnchor="end" height={70} tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Avg score']} />
                    <Bar dataKey="avgScorePct" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {perfData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.isHigh ? COLORS.emerald : entry.isLow ? COLORS.rose : COLORS.primary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-500">No scored data.</div>
            )}
          </div>
        </div>

        <div className="su-chart-card p-4">
          <div className="mb-2 text-sm font-semibold text-gray-900">Assessment Status Distribution</div>
          <div className={usePdfCharts ? 'min-w-0' : 'h-72 min-w-0'}>
            {pieData.some((p) => p.value > 0) ? (
              usePdfCharts ? (
                <div className="pdf-assessments-chart-host">
                  <PieChart width={pdfChartWidth} height={PDF_PIE_H}>
                    <Tooltip formatter={(v: any, n: any, p: any) => [`${v} (${p?.payload?.pct ?? 0}%)`, n]} />
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="44%"
                      innerRadius={62}
                      outerRadius={104}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {pieData.map((_, i) => (
                        <Cell key={i} fill={STATUS_PIE[i % STATUS_PIE.length]} />
                      ))}
                    </Pie>
                    <Legend wrapperStyle={{ fontSize: 10, paddingTop: 8 }} verticalAlign="bottom" />
                  </PieChart>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={288} minWidth={0}>
                  <PieChart>
                    <Tooltip formatter={(v: any, n: any, p: any) => [`${v} (${p.payload.pct}%)`, n]} />
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={96} paddingAngle={2}>
                      {pieData.map((_, i) => (
                        <Cell key={i} fill={STATUS_PIE[i % STATUS_PIE.length]} />
                      ))}
                    </Pie>
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-500">No assignment slots.</div>
            )}
          </div>
        </div>
      </div>

      <div className={chartGrid(usePdfCharts)}>
        <div className="su-chart-card p-4">
          <div className="mb-2 text-sm font-semibold text-gray-900">Completion Rate Trend</div>
          <p className="mb-2 text-xs text-gray-500">Cumulative share of student slots completed over time.</p>
          <div className={usePdfCharts ? 'min-w-0' : 'h-64 min-w-0'}>
            {data.completionTrend.length ? (
              usePdfCharts ? (
                <div className="pdf-assessments-chart-host">
                  <LineChart
                    width={pdfChartWidth}
                    height={PDF_LINE_H}
                    data={data.completionTrend}
                    margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                  >
                    <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Cumulative']} />
                    <Line
                      type="monotone"
                      dataKey="completionRatePct"
                      stroke={COLORS.primary}
                      strokeWidth={2}
                      dot={{ r: 2 }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={256} minWidth={0}>
                  <LineChart data={data.completionTrend}>
                    <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Cumulative']} />
                    <Line type="monotone" dataKey="completionRatePct" stroke={COLORS.primary} strokeWidth={2} dot={{ r: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-500">No completions in range.</div>
            )}
          </div>
        </div>

        <div className="su-chart-card p-4">
          <div className="mb-2 text-sm font-semibold text-gray-900">Participation Analysis</div>
          <p className="mb-2 text-xs text-gray-500">Lower bars may indicate engagement risk.</p>
          <div className={usePdfCharts ? 'min-w-0' : 'h-64 min-w-0'}>
            {data.participationByAssessment.length ? (
              usePdfCharts ? (
                <div className="pdf-assessments-chart-host">
                  <BarChart
                    width={pdfChartWidth}
                    height={PDF_PARTICIPATION_BAR_H}
                    data={participationRows}
                    margin={{ bottom: 64, left: 4, right: 10, top: 8 }}
                  >
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis
                      dataKey="short"
                      angle={-30}
                      textAnchor="end"
                      height={78}
                      interval={0}
                      tick={{ fontSize: 8 }}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Participation']} />
                    <Bar dataKey="participationPct" fill={COLORS.amber} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
                  </BarChart>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={256} minWidth={0}>
                  <BarChart data={participationRows} margin={{ bottom: 48, left: 0, right: 8, top: 8 }}>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis dataKey="short" angle={-20} textAnchor="end" height={60} tick={{ fontSize: 9 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Participation']} />
                    <Bar dataKey="participationPct" fill={COLORS.amber} radius={[6, 6, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-500">No data.</div>
            )}
          </div>
        </div>
      </div>

      <div className={listsGrid(usePdfCharts)}>
        <div className="su-surface p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            Top assessments (score)
          </div>
          <ul className="space-y-2">
            {(data.topAssessments || []).map((a) => (
              <li key={a.assignmentId}>
                <button
                  type="button"
                  onClick={() => onOpenAssessment(a.assignmentId)}
                  className="flex w-full items-center justify-between rounded-lg border border-transparent px-2 py-1.5 text-left text-sm hover:border-gray-200 hover:bg-gray-50"
                >
                  <span className="truncate pr-2">{a.name}</span>
                  <span className="shrink-0 font-semibold text-emerald-700">{a.avgScorePct.toFixed(1)}%</span>
                </button>
              </li>
            ))}
            {!data.topAssessments?.length && <li className="text-sm text-gray-500">No data.</li>}
          </ul>
        </div>
        <div className="su-surface p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
            <TrendingDown className="h-4 w-4 text-rose-600" />
            Lowest assessments (score)
          </div>
          <ul className="space-y-2">
            {(data.lowAssessments || []).map((a) => (
              <li key={a.assignmentId}>
                <button
                  type="button"
                  onClick={() => onOpenAssessment(a.assignmentId)}
                  className="flex w-full items-center justify-between rounded-lg border border-transparent px-2 py-1.5 text-left text-sm hover:border-gray-200 hover:bg-rose-50"
                >
                  <span className="truncate pr-2">{a.name}</span>
                  <span className="shrink-0 font-semibold text-rose-600">{a.avgScorePct.toFixed(1)}%</span>
                </button>
              </li>
            ))}
            {!data.lowAssessments?.length && <li className="text-sm text-gray-500">No data.</li>}
          </ul>
        </div>
      </div>
    </>
  );
};

export default SuperintendentAssessmentsChartsBlock;
