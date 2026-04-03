import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  ChevronLeft,
  ChevronRight,
  History,
  Search,
  TrendingUp,
  Users
} from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];
const HISTORY_LIMIT = 10;

type HistSortKey = 'date' | 'student' | 'subject' | 'score' | 'rit' | 'period';

function initialsFromName(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  if (p.length >= 2) return `${p[0][0] ?? ''}${p[p.length - 1][0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || '—';
}

function scoreClass(pct: number | null | undefined) {
  if (pct == null) return 'text-slate-500';
  if (pct >= 80) return 'font-semibold text-emerald-700';
  if (pct >= 60) return 'font-medium text-amber-700';
  return 'font-medium text-rose-700';
}


const SuperintendentTeacherDetailPage: React.FC = () => {
  const { teacherId } = useParams<{ teacherId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [payload, setPayload] = useState<Awaited<ReturnType<typeof regionsAPI.getMyRegionTeacherDetail>> | null>(
    null
  );
  const [rosterQuery, setRosterQuery] = useState('');
  const [histSortKey, setHistSortKey] = useState<HistSortKey>('date');
  const [histSortDir, setHistSortDir] = useState<'asc' | 'desc'>('desc');

  const filterArgs = useMemo(() => {
    const parseCsv = (key: string) => {
      const raw = searchParams.get(key);
      if (!raw?.trim()) return undefined;
      const ids = raw
        .split(',')
        .map((x) => parseInt(x.trim(), 10))
        .filter((n) => Number.isFinite(n));
      return ids.length ? ids : undefined;
    };
    const subjectRaw = searchParams.get('subjectId');
    const subjectId = subjectRaw ? parseInt(subjectRaw, 10) : undefined;
    return {
      regionIds: parseCsv('regionIds'),
      schoolIds: parseCsv('schoolIds'),
      gradeIds: parseCsv('gradeIds'),
      subjectId: Number.isFinite(subjectId) ? subjectId : undefined,
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
      historyPage,
      historyLimit: HISTORY_LIMIT
    };
  }, [searchParams, historyPage]);

  const students = useMemo(() => payload?.students ?? [], [payload]);
  const trendData = useMemo(() => payload?.performanceTrend ?? [], [payload]);
  const subjectBars = useMemo(() => payload?.subjectPerformance ?? [], [payload]);
  const hist = useMemo(() => payload?.assessmentHistory, [payload]);

  const filteredStudents = useMemo(() => {
    const q = rosterQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.gradeName.toLowerCase().includes(q)
    );
  }, [students, rosterQuery]);

  const sortedHistoryRows = useMemo(() => {
    const rows = [...(hist?.rows || [])];
    const dir = histSortDir === 'asc' ? 1 : -1;
    const getVal = (x: (typeof rows)[0]) => {
      switch (histSortKey) {
        case 'date':
          return x.date || '';
        case 'student':
          return x.studentName.toLowerCase();
        case 'subject':
          return x.subject.toLowerCase();
        case 'period':
          return x.period.toLowerCase();
        case 'rit':
          return x.rit ?? -1;
        case 'score':
          return x.scorePct ?? -1;
        default:
          return '';
      }
    };
    rows.sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      if (typeof va === 'number' && typeof vb === 'number') return dir * (va - vb);
      return dir * String(va).localeCompare(String(vb), undefined, { numeric: true });
    });
    return rows;
  }, [hist?.rows, histSortKey, histSortDir]);

  const searchKey = searchParams.toString();

  useLayoutEffect(() => {
    setHistoryPage(1);
  }, [teacherId, searchKey]);

  useLayoutEffect(() => {
    setHistSortKey('date');
    setHistSortDir('desc');
  }, [historyPage, searchKey, teacherId]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!teacherId) return;
      const id = parseInt(teacherId, 10);
      if (!Number.isFinite(id)) {
        setError('Invalid teacher.');
        setPayload(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await regionsAPI.getMyRegionTeacherDetail(id, filterArgs);
        if (!alive) return;
        setPayload(res);
      } catch (e: unknown) {
        if (!alive) return;
        const msg =
          e && typeof e === 'object' && 'response' in e
            ? (e as { response?: { data?: { error?: string } } }).response?.data?.error
            : undefined;
        setError(msg || 'Failed to load teacher.');
        setPayload(null);
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [teacherId, searchKey, historyPage, filterArgs]);

  const t = payload?.teacher;
  const trendGradId = `trend-${teacherId ?? '0'}`;

  const setHistSort = (key: HistSortKey) => {
    if (histSortKey === key) {
      setHistSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setHistSortKey(key);
      setHistSortDir(key === 'date' || key === 'score' || key === 'rit' ? 'desc' : 'asc');
    }
  };

  return (
    <SuperintendentLayout
      title={t?.name || 'Teacher'}
      subtitle="Teacher profile, class performance (aggregated from students’ assessments), and roster."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/superintendent/Teachers')}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Teachers
          </button>
          {t?.schoolId != null && (
            <button
              type="button"
              onClick={() => navigate(`/superintendent/schools/${t.schoolId}`)}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
            >
              <Building2 className="h-4 w-4" />
              View school
            </button>
          )}
        </div>
      }
    >
      {loading && <div className="text-sm text-gray-500">Loading…</div>}
      {error && <div className="text-sm text-rose-600">{error}</div>}

      {t && !loading && (
        <>
          {t.username ? (
            <p className="mb-4 text-sm text-gray-600">
              <span className="text-gray-500">Username</span> @{t.username}
            </p>
          ) : null}

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Region</div>
              <div className="text-lg font-semibold text-gray-900">{t.region}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">School</div>
              <div className="text-lg font-semibold text-gray-900">{t.school}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Subject(s)</div>
              <div className="text-lg font-semibold text-gray-900">{t.subject}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Grade(s)</div>
              <div className="text-lg font-semibold text-gray-900">{t.grade}</div>
            </div>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Students (assignments)</div>
              <div className="su-kpi-value">{t.assigned}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Avg score</div>
              <div className="su-kpi-value">{t.avgScorePct != null ? `${t.avgScorePct.toFixed(1)}%` : '—'}</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Completion</div>
              <div className="su-kpi-value">{t.completionPct.toFixed(1)}%</div>
            </div>
            <div className="su-kpi p-4">
              <div className="su-kpi-label">Participation</div>
              <div className="su-kpi-value">{t.participationPct.toFixed(1)}%</div>
            </div>
          </div>

          <p className="mb-4 text-xs text-gray-500">
            Assignment metrics use the same filters as the teachers list. Charts and assessment history use completed
            assessments (RIT→%) for students in this teacher’s scope; dates filter by assessment date taken.
          </p>

          <div className="mb-4 space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="group su-chart-card relative overflow-hidden rounded-xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/50 p-4 shadow-sm transition-all duration-300 hover:border-teal-200/60 hover:shadow-md">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/10 text-blue-700">
                    <TrendingUp className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Class performance trend</div>
                    <div className="text-[11px] text-slate-500">Avg score % by assessment period</div>
                  </div>
                </div>
                <div className="h-64">
                  {trendData.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                        <defs>
                          <linearGradient id={trendGradId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2563eb" stopOpacity={0.32} />
                            <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
                        <Tooltip
                          cursor={{ stroke: '#94a3b8', strokeWidth: 1, strokeDasharray: '4 4' }}
                          contentStyle={{
                            borderRadius: '12px',
                            border: '1px solid #e2e8f0',
                            boxShadow: '0 18px 50px -12px rgba(15, 23, 42, 0.2)',
                            fontSize: '12px'
                          }}
                          formatter={(v) => [`${typeof v === 'number' ? v.toFixed(1) : '—'}%`, 'Avg score']}
                        />
                        <Area
                          type="monotone"
                          dataKey="scorePct"
                          fill={`url(#${trendGradId})`}
                          stroke="transparent"
                          isAnimationActive
                        />
                        <Line
                          type="monotone"
                          dataKey="scorePct"
                          stroke="#2563eb"
                          strokeWidth={2.5}
                          dot={{ r: 4, strokeWidth: 2, fill: '#fff', stroke: '#2563eb' }}
                          activeDot={{ r: 6, strokeWidth: 0, fill: '#1d4ed8' }}
                          isAnimationActive
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 text-center">
                      <p className="text-sm text-slate-500">No assessment data for this scope.</p>
                      <p className="max-w-xs text-xs text-slate-400">Adjust filters from the teachers list to widen the window.</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="group su-chart-card relative overflow-hidden rounded-xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/50 p-4 shadow-sm transition-all duration-300 hover:border-teal-200/60 hover:shadow-md">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700">
                    <BarChart3 className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Subject-wise performance</div>
                    <div className="text-[11px] text-slate-500">Average % across students</div>
                  </div>
                </div>
                <div className="h-64">
                  {subjectBars.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={subjectBars} margin={{ bottom: 40, top: 8, left: 0, right: 8 }} barCategoryGap="18%">
                        <CartesianGrid stroke="#e2e8f0" vertical={false} strokeDasharray="3 3" />
                        <XAxis
                          dataKey="subject"
                          angle={-12}
                          textAnchor="end"
                          height={56}
                          tick={{ fontSize: 10, fill: '#64748b' }}
                          tickLine={false}
                          axisLine={{ stroke: '#e2e8f0' }}
                        />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
                        <Tooltip
                          cursor={{ fill: 'rgba(37, 99, 235, 0.06)' }}
                          contentStyle={{
                            borderRadius: '12px',
                            border: '1px solid #e2e8f0',
                            boxShadow: '0 18px 50px -12px rgba(15, 23, 42, 0.2)',
                            fontSize: '12px'
                          }}
                          formatter={(v) => [`${typeof v === 'number' ? v.toFixed(1) : '—'}%`, 'Average']}
                        />
                        <Bar dataKey="avgScore" radius={[8, 8, 0, 0]} maxBarSize={48} isAnimationActive>
                          {subjectBars.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 text-center">
                      <p className="text-sm text-slate-500">No subject breakdown yet.</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="su-chart-card flex max-h-[min(420px,58vh)] flex-col rounded-xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/30 p-4 shadow-sm transition-shadow hover:shadow-md lg:sticky lg:top-20 lg:self-start">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600/10 text-violet-700">
                      <Users className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Students in scope</div>
                      <div className="text-[11px] text-slate-500">Search and open a profile</div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                    {filteredStudents.length}
                    {rosterQuery.trim() ? ` / ${students.length}` : ''}
                  </span>
                </div>
                <div className="relative mb-3">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    type="search"
                    value={rosterQuery}
                    onChange={(e) => setRosterQuery(e.target.value)}
                    placeholder="Filter by name or grade…"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-inner outline-none ring-teal-500/20 transition-shadow focus:border-teal-400 focus:ring-2"
                    aria-label="Filter students"
                  />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-100 bg-white/60 shadow-inner">
                  {students.length === 0 ? (
                    <div className="p-4 text-sm text-slate-500">No students in this scope.</div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="p-4 text-center text-sm text-slate-500">No matches. Try another search.</div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {filteredStudents.map((s) => (
                        <li key={s.studentId}>
                          <button
                            type="button"
                            onClick={() => navigate(`/superintendent/students/${s.studentId}`)}
                            className="group/row flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-teal-50/80 focus-visible:bg-teal-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/30"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-cyan-600 text-[11px] font-bold text-white shadow-sm">
                                {initialsFromName(s.name)}
                              </span>
                              <span className="min-w-0 font-medium text-slate-900 group-hover/row:text-teal-900">
                                {s.name}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-right text-[11px] font-semibold text-slate-600 group-hover/row:bg-white">
                                {s.gradeName}
                              </span>
                              <ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-teal-600" aria-hidden />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            <div className="su-surface overflow-hidden rounded-xl border border-slate-200/80 shadow-sm">
              <div className="border-b border-slate-100 bg-gradient-to-r from-slate-50/80 to-white px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/5 text-slate-700">
                    <History className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Assessment history</div>
                    <div className="text-[11px] text-slate-500">Click column headers to sort this page. Most recent first from the server.</div>
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-5">
                <div className="overflow-x-auto rounded-lg border border-slate-100">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/90 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        {(
                          [
                            ['student', 'Student'],
                            ['period', 'Period'],
                            ['subject', 'Subject'],
                            ['rit', 'RIT'],
                            ['score', 'Score %'],
                            ['date', 'Date']
                          ] as const
                        ).map(([key, label]) => (
                          <th key={key} className={key === 'rit' || key === 'score' ? 'px-3 py-2.5 text-right' : 'px-3 py-2.5'}>
                            <button
                              type="button"
                              onClick={() => setHistSort(key)}
                              className={`inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:bg-white hover:text-slate-900 ${
                                histSortKey === key ? 'text-teal-700' : ''
                              }`}
                            >
                              {label}
                              {histSortKey === key && (
                                <span className="text-[10px] font-bold text-teal-600" aria-hidden>
                                  {histSortDir === 'asc' ? '↑' : '↓'}
                                </span>
                              )}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedHistoryRows.map((row, idx) => (
                        <tr
                          key={`${row.date}-${row.subject}-${row.studentName}-${idx}`}
                          className="border-b border-slate-100/90 transition-colors hover:bg-teal-50/40"
                        >
                          <td className="px-3 py-2.5 font-medium text-slate-900">{row.studentName}</td>
                          <td className="px-3 py-2.5 text-slate-700">{row.period}</td>
                          <td className="px-3 py-2.5">
                            <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {row.subject}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-800">
                            {row.rit != null ? row.rit.toFixed(1) : '—'}
                          </td>
                          <td className={`px-3 py-2.5 text-right tabular-nums ${scoreClass(row.scorePct)}`}>
                            {row.scorePct != null ? `${row.scorePct.toFixed(1)}%` : '—'}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums text-slate-600">{row.date || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!hist?.total && (
                    <div className="py-10 text-center text-sm text-slate-500">No completed assessments in scope.</div>
                  )}
                </div>
                {hist && hist.total > 0 && (
                  <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row">
                    <p className="text-xs text-slate-500">
                      Showing {(hist.page - 1) * hist.limit + 1}–{Math.min(hist.page * hist.limit, hist.total)} of{' '}
                      {hist.total}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={hist.page <= 1}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          hist.page <= 1
                            ? 'cursor-not-allowed border-slate-100 text-slate-300'
                            : 'border-slate-200 text-slate-700 hover:border-teal-300 hover:bg-teal-50'
                        }`}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                        Previous
                      </button>
                      <span className="px-2 text-xs font-medium text-slate-600">
                        Page {hist.page} of {hist.totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setHistoryPage((p) => Math.min(hist.totalPages, p + 1))}
                        disabled={hist.page >= hist.totalPages}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          hist.page >= hist.totalPages
                            ? 'cursor-not-allowed border-slate-100 text-slate-300'
                            : 'border-slate-200 text-slate-700 hover:border-teal-300 hover:bg-teal-50'
                        }`}
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentTeacherDetailPage;
