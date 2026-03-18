import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { reportsAPI } from '../services/api';
import GradeWisePerformanceReport from '../components/reports/GradeWisePerformanceReport';

type Filters = {
  academicYear: string;
  term: string;
  subjectId: string;
  startDate: string;
  endDate: string;
};

const fmtMonth = (isoMonth: string) => {
  try {
    const d = new Date(isoMonth);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  } catch {
    return isoMonth;
  }
};

const Skeleton: React.FC<{ h?: string }> = ({ h = 'h-40' }) => (
  <div className={`w-full ${h} rounded-xl bg-gray-100 animate-pulse`} />
);

const SchoolGradeWiseReportPage: React.FC = () => {
  const [filters, setFilters] = useState<Filters>({
    academicYear: new Date().getFullYear().toString(),
    term: 'all',
    subjectId: 'all',
    startDate: '',
    endDate: ''
  });
  const [filterOptions, setFilterOptions] = useState<{
    years: Array<{ year: number }>;
    subjects: Array<{ id: number; name: string }>;
    terms: Array<{ id: string; name: string }>;
  } | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<any[]>([]);
  const [scoreTrend, setScoreTrend] = useState<any[]>([]);
  const [growthTrend, setGrowthTrend] = useState<any[]>([]);
  const [participationTrend, setParticipationTrend] = useState<any[]>([]);
  const [slope, setSlope] = useState<any[]>([]);
  const [assignedBySubject, setAssignedBySubject] = useState<any>(null);

  const apiFilters = useMemo(() => {
    const f: any = {
      academicYear: filters.academicYear || 'all',
      term: filters.term || 'all',
      subjectId: filters.subjectId || 'all'
    };
    if (filters.startDate) f.startDate = filters.startDate;
    if (filters.endDate) f.endDate = filters.endDate;
    return f;
  }, [filters]);

  useEffect(() => {
    let alive = true;
    const loadOptions = async () => {
      try {
        setOptionsLoading(true);
        const data = await reportsAPI.getFilterOptions();
        if (!alive) return;
        setFilterOptions({ years: data.years || [], subjects: data.subjects || [], terms: data.terms || [] });
        const topYear = data?.years?.[0]?.year;
        if (topYear && filters.academicYear !== String(topYear)) {
          setFilters((p) => ({ ...p, academicYear: String(topYear) }));
        }
      } catch {
        // ignore
      } finally {
        if (!alive) return;
        setOptionsLoading(false);
      }
    };
    loadOptions();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const [s, st, g, p, sl, abs] = await Promise.all([
          reportsAPI.getGradeWiseSummary(apiFilters),
          reportsAPI.getGradeWiseScoreTrend(apiFilters),
          reportsAPI.getGradeWiseGrowthTrend(apiFilters),
          reportsAPI.getGradeWiseParticipationTrend(apiFilters),
          reportsAPI.getGradeWiseSlope({ academicYear: apiFilters.academicYear, subjectId: apiFilters.subjectId }),
          reportsAPI.getGradeWiseAssignedBySubject(apiFilters)
        ]);
        if (!alive) return;
        setSummary(s?.grades || []);
        setScoreTrend((st?.points || []).map((r: any) => ({ ...r, label: fmtMonth(r.month) })));
        setGrowthTrend((g?.points || []).map((r: any) => ({ ...r, label: fmtMonth(r.month) })));
        setParticipationTrend((p?.points || []).map((r: any) => ({ ...r, label: fmtMonth(r.month) })));
        setSlope(sl?.rows || []);
        setAssignedBySubject(abs || null);
      } catch (e: any) {
        if (!alive) return;
        setError(e?.response?.data?.error || 'Failed to load grade-wise report data.');
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    };
    load();
  }, [apiFilters]);

  return (
    <div className="bg-white rounded-[14px] p-5 border border-gray-200" style={{ boxShadow: 'var(--shadow-sm)' }}>
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Grade-wise Performance Report</h2>
        <p className="text-sm text-gray-600 mt-1">All charts below are based on real database data (grades 1–12).</p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Academic Year</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white disabled:bg-gray-100"
              disabled={optionsLoading || !filterOptions}
              value={filters.academicYear}
              onChange={(e) => setFilters((p) => ({ ...p, academicYear: e.target.value }))}
            >
              <option value="all">All Years</option>
              {(filterOptions?.years?.length ? filterOptions.years : [{ year: Number(filters.academicYear) }]).map((y) => (
                <option key={y.year} value={String(y.year)}>
                  {y.year}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Term</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.term}
              onChange={(e) => setFilters((p) => ({ ...p, term: e.target.value }))}
            >
              {(filterOptions?.terms?.length
                ? filterOptions.terms
                : [
                    { id: 'all', name: 'All' },
                    { id: 'BOY', name: 'BOY' },
                    { id: 'MOY', name: 'MOY' },
                    { id: 'EOY', name: 'EOY' }
                  ]
              ).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-gray-600 mb-1">Subject</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white disabled:bg-gray-100"
              disabled={optionsLoading || !filterOptions}
              value={filters.subjectId}
              onChange={(e) => setFilters((p) => ({ ...p, subjectId: e.target.value }))}
            >
              <option value="all">All Subjects</option>
              {(filterOptions?.subjects || []).map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Start Date</label>
            <input
              type="date"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.startDate}
              onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">End Date</label>
            <input
              type="date"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.endDate}
              onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton h="h-64" />
          <Skeleton h="h-64" />
        </div>
      ) : (
        <GradeWisePerformanceReport
          summary={summary}
          scoreTrend={scoreTrend}
          growthTrend={growthTrend}
          participationTrend={participationTrend}
          slope={slope}
          assignedBySubject={assignedBySubject}
        />
      )}
    </div>
  );
};

export default SchoolGradeWiseReportPage;

