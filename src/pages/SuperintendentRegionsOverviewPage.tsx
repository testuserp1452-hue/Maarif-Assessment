import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI } from '../services/api';
import { ArrowUpRight, Download, FileSpreadsheet, Loader2, Search } from 'lucide-react';

/** Match `.regions-pdf-root.regions-pdf-capture-active` width for html2canvas/Recharts */
const PDF_REGIONS_ROOT_PX = 700;
/** Fixed pixel charts for PDF — ResponsiveContainer + html2canvas often captures empty SVGs (see SuperintendentSchoolsPage). */
const PDF_REGIONS_CHART_INSET = 32;
const PDF_REGIONS_CHART_W = PDF_REGIONS_ROOT_PX - PDF_REGIONS_CHART_INSET;
/** Compact heights for PDF (smaller than on-screen). */
const PDF_REGIONS_FOCUS_CHART_H = 200;
const PDF_REGIONS_BAR_BLOCK_H = 190;

type SortKey = 'avg_score' | 'growth_pct' | 'student_count';
type Option = { id: number; name: string };

const MultiSelectFilter: React.FC<{
  label: string;
  options: Option[];
  selected: number[];
  onChange: (ids: number[]) => void;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}> = ({ label, options, selected, onChange, open, onToggle, onClose }) => {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const el = rootRef.current;
      if (el && !el.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open, onClose]);

  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((v) => v !== id));
    else onChange([...selected, id]);
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseLeave={() => {
        if (open) onClose();
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full cursor-pointer select-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
      >
        <span className="mr-2 text-gray-500">{label}</span>
        <span className="text-gray-800">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      {/* top-full + pt-1 keeps pointer inside this root while moving from button to panel (mt-1 gap was outside the hit target and closed the menu). */}
      <div
        className={['absolute left-0 right-0 top-full z-40 pt-1', open ? '' : 'pointer-events-none'].join(' ')}
      >
        <div
          className={[
            'max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
            'origin-top transition-all duration-150 ease-out',
            open ? 'pointer-events-auto scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
          ].join(' ')}
        >
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
          {!options.length && <div className="py-1 text-xs text-gray-500">No options</div>}
        </div>
      </div>
    </div>
  );
};

const SmallGrowthTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #d8e3f0',
        borderRadius: 8,
        boxShadow: '0 6px 16px rgba(15,23,42,.12)',
        padding: '8px 10px',
        minWidth: 120
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((item: any) => (
          <div key={item.dataKey} style={{ fontSize: 11, color: item.color }}>
            {item.name}: {Number(item.value || 0).toFixed(1)}
          </div>
        ))}
      </div>
    </div>
  );
};

const SmallBarTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #d8e3f0',
        borderRadius: 8,
        boxShadow: '0 6px 16px rgba(15,23,42,.12)',
        padding: '8px 10px',
        minWidth: 110
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((item: any) => (
          <div key={item.dataKey} style={{ fontSize: 11, color: item.color }}>
            {item.name}: {Number(item.value || 0)}
          </div>
        ))}
      </div>
    </div>
  );
};

const SmallPercentTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #d8e3f0',
        borderRadius: 8,
        boxShadow: '0 6px 16px rgba(15,23,42,.12)',
        padding: '8px 10px',
        minWidth: 120
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((item: any) => (
          <div key={item.dataKey} style={{ fontSize: 11, color: item.color }}>
            {item.name}: {Number(item.value || 0).toFixed(1)}%
          </div>
        ))}
      </div>
    </div>
  );
};

const getSubjectOrderRank = (value: string) => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'english') return 1;
  if (normalized === 'maths' || normalized === 'mathematics' || normalized === 'math') return 2;
  if (normalized === 'science') return 3;
  return 99;
};

const SmallPieTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #d8e3f0',
        borderRadius: 8,
        boxShadow: '0 6px 16px rgba(15,23,42,.12)',
        padding: '8px 10px',
        minWidth: 120
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((item: any) => (
          <div key={item.dataKey} style={{ fontSize: 11, color: item.color }}>
            {item.name}: {Number(item.value || 0)}
          </div>
        ))}
      </div>
    </div>
  );
};

const SuperintendentRegionsOverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [growthSeries, setGrowthSeries] = useState<any[]>([]);
  const [perRegionGrowthSeries, setPerRegionGrowthSeries] = useState<any[]>([]);
  const [schoolBreakdown, setSchoolBreakdown] = useState<any[]>([]);
  const [schoolTypeDistributionRows, setSchoolTypeDistributionRows] = useState<any[]>([]);
  const [filters, setFilters] = useState({
    regionIds: [] as number[],
    schoolIds: [] as number[],
    gradeIds: [] as number[]
  });
  const [search, setSearch] = useState('');
  const [openFilter, setOpenFilter] = useState<'region' | 'school' | 'grade' | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('avg_score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [r, s, st, a, sp, std] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools().catch(() => ({ schools: [] })),
          regionsAPI.getMyRegionStudents(1, 5000).catch(() => ({ students: [] })),
          regionsAPI.getMyRegionAssignments().catch(() => []),
          regionsAPI.getMyRegionSubjectPerformance().catch(() => ({ schoolBreakdown: [] })),
          regionsAPI.getMyRegionSchoolTypeDistribution().catch(() => ({ distribution: [] }))
        ]);
        setRegions(Array.isArray(r?.regions) ? r.regions : []);
        setSchools(Array.isArray(s?.schools) ? s.schools : []);
        setStudents(Array.isArray(st?.students) ? st.students : []);
        setAssignments(Array.isArray(a) ? a : a?.assignments || []);
        setGrowthSeries([]);
        setPerRegionGrowthSeries([]);
        setSchoolBreakdown(Array.isArray(sp?.schoolBreakdown) ? sp.schoolBreakdown : []);
        setSchoolTypeDistributionRows(Array.isArray(std?.distribution) ? std.distribution : []);
      } catch (e: any) {
        setError(e?.response?.data?.error || 'Failed to load regions page.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  useEffect(() => {
    let active = true;
    const loadSchoolTypeDistribution = async () => {
      try {
        const res = await regionsAPI.getMyRegionSchoolTypeDistribution({
          schoolIds: filters.schoolIds
        });
        if (active) setSchoolTypeDistributionRows(Array.isArray(res?.distribution) ? res.distribution : []);
      } catch {
        if (active) setSchoolTypeDistributionRows([]);
      }
    };
    loadSchoolTypeDistribution();
    return () => {
      active = false;
    };
  }, [filters.schoolIds]);

  useEffect(() => {
    let alive = true;
    const loadGrowth = async () => {
      try {
        const g = await regionsAPI.getMyRegionGrowthData({
          schoolIds: filters.schoolIds.length ? filters.schoolIds : undefined
        });
        if (!alive) return;
        setGrowthSeries(Array.isArray(g?.series) ? g.series : []);
        setPerRegionGrowthSeries(Array.isArray(g?.perRegionSeries) ? g.perRegionSeries : []);
      } catch {
        if (!alive) return;
        setGrowthSeries([]);
        setPerRegionGrowthSeries([]);
      }
    };
    loadGrowth();
    return () => {
      alive = false;
    };
  }, [filters.schoolIds]);

  const regionOptions = useMemo(
    () => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || r.region_name })),
    [regions]
  );

  const schoolOptions = useMemo(() => {
    return schools
      .filter((s) => !filters.regionIds.length || filters.regionIds.includes(Number(s.region_id || s.regionId)))
      .map((s) => ({ id: Number(s.id), name: s.name || s.school_name || `School ${s.id}` }));
  }, [schools, filters.regionIds]);

  const gradeOptions = useMemo(() => {
    const list = students.filter((s) => {
      const byRegion = !filters.regionIds.length || filters.regionIds.includes(Number(s.region_id || s.regionId));
      const bySchool = !filters.schoolIds.length || filters.schoolIds.includes(Number(s.school_id || s.schoolId));
      return byRegion && bySchool;
    });
    const ids = Array.from(new Set(list.map((s) => Number(s.grade_id || s.gradeId)).filter((v) => Number.isFinite(v))));
    return ids.sort((a, b) => a - b).map((id) => ({ id, name: `Grade ${id}` }));
  }, [students, filters.regionIds, filters.schoolIds]);

  const filteredRegions = useMemo(() => {
    return regions
      .filter((r) => !filters.regionIds.length || filters.regionIds.includes(Number(r.id || r.region_id)))
      .filter((r) => (r.name || r.region_name || '').toLowerCase().includes(search.toLowerCase()));
  }, [regions, filters.regionIds, search]);

  /** Avg score per region from subject/school breakdown when available, so school filter applies */
  const regionPerformance = useMemo(() => {
    const selectedRegionIds = new Set(filteredRegions.map((r) => Number(r.id || r.region_id)));
    const schoolToRegion = new Map<number, number>();
    schools.forEach((s) => {
      const sid = Number(s.id);
      const rid = Number(s.region_id || s.regionId);
      if (Number.isFinite(sid) && Number.isFinite(rid) && selectedRegionIds.has(rid)) {
        schoolToRegion.set(sid, rid);
      }
    });

    const byRegion = new Map<number, { sum: number; count: number }>();
    schoolBreakdown.forEach((row) => {
      const schoolId = Number(row.school_id || row.schoolId);
      const regionId = schoolToRegion.get(schoolId);
      if (!regionId) return;
      if (filters.schoolIds.length && !filters.schoolIds.includes(schoolId)) return;
      const avgRit = Number(row.average_rit_score || row.avg_rit_score || 0);
      if (!Number.isFinite(avgRit) || avgRit <= 0) return;
      if (!byRegion.has(regionId)) byRegion.set(regionId, { sum: 0, count: 0 });
      const agg = byRegion.get(regionId)!;
      agg.sum += avgRit;
      agg.count += 1;
    });

    return filteredRegions.map((r) => {
      const rid = Number(r.id || r.region_id);
      const agg = byRegion.get(rid);
      const fromBreakdown =
        agg && agg.count > 0 ? Math.max(0, Math.min(100, (agg.sum / agg.count / 300) * 100)) : null;
      const avg = fromBreakdown != null ? fromBreakdown : Number(r.avg_score || 0);
      return {
        regionId: rid,
        region: r.name || r.region_name,
        avg
      };
    });
  }, [filteredRegions, schoolBreakdown, schools, filters.schoolIds]);

  const kpis = useMemo(() => {
    const totalRegions = filteredRegions.length;
    const selectedRegionIds = filteredRegions.map((r) => Number(r.id || r.region_id));
    const totalSchools = schools.filter((s) => {
      const regionMatch = selectedRegionIds.includes(Number(s.region_id || s.regionId));
      const schoolMatch = !filters.schoolIds.length || filters.schoolIds.includes(Number(s.id));
      return regionMatch && schoolMatch;
    }).length;
    const totalStudents = students.filter((s) => {
      const regionMatch = selectedRegionIds.includes(Number(s.region_id || s.regionId));
      const schoolMatch = !filters.schoolIds.length || filters.schoolIds.includes(Number(s.school_id || s.schoolId));
      const gradeMatch = !filters.gradeIds.length || filters.gradeIds.includes(Number(s.grade_id || s.gradeId));
      return regionMatch && schoolMatch && gradeMatch;
    }).length;
    const averageScore =
      totalRegions > 0 && regionPerformance.length
        ? regionPerformance.reduce((sum, r) => sum + r.avg, 0) / totalRegions
        : 0;

    let averageGrowth = 0;
    if (totalStudents > 0) {
      let weighted = 0;
      filteredRegions.forEach((r) => {
        const rid = Number(r.id || r.region_id);
        const cnt = students.filter((s) => {
          if (Number(s.region_id || s.regionId) !== rid) return false;
          const sid = Number(s.school_id || s.schoolId);
          if (filters.schoolIds.length && !filters.schoolIds.includes(sid)) return false;
          if (filters.gradeIds.length && !filters.gradeIds.includes(Number(s.grade_id || s.gradeId))) return false;
          return true;
        }).length;
        weighted += Number(r.growth_pct || 0) * cnt;
      });
      averageGrowth = weighted / totalStudents;
    } else if (totalRegions > 0) {
      averageGrowth = filteredRegions.reduce((sum, r) => sum + Number(r.growth_pct || 0), 0) / totalRegions;
    }

    return { totalRegions, totalSchools, totalStudents, averageScore, averageGrowth };
  }, [filteredRegions, schools, students, filters.schoolIds, filters.gradeIds, regionPerformance]);

  const regionGrowthTrend = useMemo(() => {
    const selectedRegionNames = new Set(filteredRegions.map((r) => r.name || r.region_name));
    const filtered = perRegionGrowthSeries.filter((row) => selectedRegionNames.has(row.regionName));
    const labelOrder = new Map<string, { year: number; periodRank: number }>();
    // Prefer real per-region labels; fallback to overall growth labels so lines still render.
    filtered.forEach((row) => {
      const label = row.label || `${row.assessmentPeriod || ''} ${row.year || ''}`.trim() || 'N/A';
      const period = String(row.assessmentPeriod || '').toUpperCase();
      const periodRank = period === 'BOY' ? 1 : period === 'EOY' ? 2 : 3;
      labelOrder.set(label, { year: Number(row.year) || 0, periodRank });
    });
    if (!labelOrder.size) {
      growthSeries.forEach((row) => {
        const label = row.label || `${row.assessment_period || ''} ${row.year || ''}`.trim() || 'N/A';
        const period = String(row.assessment_period || '').toUpperCase();
        const periodRank = period === 'BOY' ? 1 : period === 'EOY' ? 2 : 3;
        labelOrder.set(label, { year: Number(row.year) || 0, periodRank });
      });
    }
    if (!labelOrder.size) return [];

    const labels = Array.from(labelOrder.entries())
      .sort((a, b) => {
        const ay = a[1].year;
        const by = b[1].year;
        if (ay !== by) return ay - by;
        return a[1].periodRank - b[1].periodRank;
      })
      .map(([label]) => label);

    const byLabel = new Map<string, any>();
    labels.forEach((l) => {
      const row: any = { x: l };
      // Always include all region keys so all lines render, even without real points.
      filteredRegions.forEach((r) => {
        const key = r.name || r.region_name;
        row[key] = 0;
      });
      byLabel.set(l, row);
    });

    filtered.forEach((row) => {
      const label = row.label || `${row.assessmentPeriod || ''} ${row.year || ''}`.trim() || 'N/A';
      if (!byLabel.has(label)) byLabel.set(label, { x: label });
      byLabel.get(label)[row.regionName] = Number(row.averageScorePct || 0);
    });

    return labels.map((l) => byLabel.get(l));
  }, [perRegionGrowthSeries, growthSeries, filteredRegions]);

  const subjectAssignmentsByRegion = useMemo(() => {
    const selectedRegionIds = new Set(filteredRegions.map((r) => Number(r.id || r.region_id)));
    const regionNameById = new Map<number, string>();
    filteredRegions.forEach((r) => {
      regionNameById.set(Number(r.id || r.region_id), r.name || r.region_name);
    });

    const subjectMap = new Map<string, Record<string, number>>();

    assignments.forEach((a) => {
      const subjectName = a?.subjectName || a?.subject_name || 'Unspecified Subject';
      const assignmentSchools = Array.isArray(a?.schoolIds)
        ? a.schoolIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
        : [];
      const schoolFiltered = assignmentSchools.filter((id: number) => !filters.schoolIds.length || filters.schoolIds.includes(id));
      if (!schoolFiltered.length) return;

      const matchedRegionIds = new Set<number>();
      schoolFiltered.forEach((schoolId: number) => {
        const school = schools.find((s) => Number(s.id) === schoolId);
        const regionId = Number(school?.region_id || school?.regionId);
        if (Number.isFinite(regionId) && selectedRegionIds.has(regionId)) matchedRegionIds.add(regionId);
      });
      if (!matchedRegionIds.size) return;

      if (!subjectMap.has(subjectName)) subjectMap.set(subjectName, {});
      const row = subjectMap.get(subjectName)!;
      matchedRegionIds.forEach((regionId) => {
        const regionName = regionNameById.get(regionId);
        if (!regionName) return;
        row[regionName] = (row[regionName] || 0) + 1;
      });
    });

    return Array.from(subjectMap.entries())
      .map(([subject, values]) => {
        const row: any = { subject };
        filteredRegions.forEach((r) => {
          const name = r.name || r.region_name;
          row[name] = values[name] || 0;
        });
        return row;
      })
      .sort((a, b) => {
        const ra = getSubjectOrderRank(a.subject);
        const rb = getSubjectOrderRank(b.subject);
        if (ra !== rb) return ra - rb;
        return String(a.subject).localeCompare(String(b.subject));
      });
  }, [assignments, filteredRegions, schools, filters.schoolIds]);

  const studentDistribution = useMemo(() => {
    return filteredRegions.map((r) => {
      const rid = Number(r.id || r.region_id);
      const n = students.filter((s) => {
        if (Number(s.region_id || s.regionId) !== rid) return false;
        const sid = Number(s.school_id || s.schoolId);
        if (filters.schoolIds.length && !filters.schoolIds.includes(sid)) return false;
        if (filters.gradeIds.length && !filters.gradeIds.includes(Number(s.grade_id || s.gradeId))) return false;
        return true;
      }).length;
      return { region: r.name || r.region_name, students: n };
    });
  }, [filteredRegions, students, filters.schoolIds, filters.gradeIds]);

  const schoolTypeDistribution = useMemo(() => {
    const orderedRegions = filteredRegions.map((r) => r.name || r.region_name);
    const selectedRegionNames = new Set(orderedRegions);
    const rows = schoolTypeDistributionRows.filter((r) => selectedRegionNames.has(r.region_name || r.regionName));

    const typeNames = Array.from(
      new Set(rows.map((r) => String(r.school_type || r.schoolType || 'Unknown').trim() || 'Unknown'))
    );
    const byRegion = new Map<string, Record<string, number>>();
    rows.forEach((r) => {
      const region = r.region_name || r.regionName || 'Unknown Region';
      const type = String(r.school_type || r.schoolType || 'Unknown').trim() || 'Unknown';
      if (!byRegion.has(region)) byRegion.set(region, {});
      byRegion.get(region)![type] = Number(r.school_count || r.schoolCount || 0);
    });

    const data = orderedRegions.map((region) => {
      const row: any = { region };
      const counts = byRegion.get(region) || {};
      typeNames.forEach((type) => {
        row[type] = counts[type] || 0;
      });
      return row;
    });

    return { data, typeNames };
  }, [schoolTypeDistributionRows, filteredRegions]);

  const schoolTypeColors = useMemo(() => {
    const palette = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];
    return schoolTypeDistribution.typeNames.reduce((acc, type, idx) => {
      acc[type] = palette[idx % palette.length];
      return acc;
    }, {} as Record<string, string>);
  }, [schoolTypeDistribution.typeNames]);

  const completionIncompletionByRegion = useMemo(() => {
    const selectedRegionIds = new Set(filteredRegions.map((r) => Number(r.id || r.region_id)));
    const regionNameById = new Map<number, string>();
    filteredRegions.forEach((r) => regionNameById.set(Number(r.id || r.region_id), r.name || r.region_name));

    const buckets = new Map<string, { completed: number; incomplete: number }>();
    filteredRegions.forEach((r) => {
      const name = r.name || r.region_name;
      buckets.set(name, { completed: 0, incomplete: 0 });
    });

    assignments.forEach((a) => {
      const schoolIdsArr = Array.isArray(a?.schoolIds)
        ? a.schoolIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
        : [];
      const relevantSchoolIds = schoolIdsArr.filter((id: number) => !filters.schoolIds.length || filters.schoolIds.includes(id));
      if (!relevantSchoolIds.length) return;

      const regionNames = new Set<string>();
      relevantSchoolIds.forEach((schoolId: number) => {
        const school = schools.find((s) => Number(s.id) === schoolId);
        const regionId = Number(school?.region_id || school?.regionId);
        if (!Number.isFinite(regionId) || !selectedRegionIds.has(regionId)) return;
        const regionName = regionNameById.get(regionId);
        if (regionName) regionNames.add(regionName);
      });
      if (!regionNames.size) return;

      const completed = Number(a?.completedCount || 0);
      const assigned = Number(a?.assignedCount || 0);
      const incomplete = Math.max(0, assigned - completed);
      regionNames.forEach((regionName) => {
        const row = buckets.get(regionName) || { completed: 0, incomplete: 0 };
        row.completed += completed;
        row.incomplete += incomplete;
        buckets.set(regionName, row);
      });
    });

    return filteredRegions.map((r) => {
      const region = r.name || r.region_name;
      const row = buckets.get(region) || { completed: 0, incomplete: 0 };
      return { region, completed: row.completed, incomplete: row.incomplete };
    });
  }, [assignments, schools, filteredRegions, filters.schoolIds]);

  const subjectPerformanceByRegion = useMemo(() => {
    const selectedRegionIds = new Set(filteredRegions.map((r) => Number(r.id || r.region_id)));
    const regionNameById = new Map<number, string>();
    filteredRegions.forEach((r) => regionNameById.set(Number(r.id || r.region_id), r.name || r.region_name));
    const schoolToRegion = new Map<number, number>();
    schools.forEach((s) => {
      const sid = Number(s.id);
      const rid = Number(s.region_id || s.regionId);
      if (Number.isFinite(sid) && Number.isFinite(rid) && selectedRegionIds.has(rid)) schoolToRegion.set(sid, rid);
    });

    const perfMap = new Map<string, Record<string, { sum: number; count: number }>>();
    schoolBreakdown.forEach((row) => {
      const schoolId = Number(row.school_id || row.schoolId);
      if (filters.schoolIds.length && !filters.schoolIds.includes(schoolId)) return;
      const regionId = schoolToRegion.get(schoolId);
      if (!regionId) return;
      const regionName = regionNameById.get(regionId);
      if (!regionName) return;
      const subject = row.subject_name || row.subjectName || 'Subject';
      const avgRit = Number(row.average_rit_score || row.avg_rit_score || 0);
      if (!Number.isFinite(avgRit) || avgRit <= 0) return;
      if (!perfMap.has(subject)) perfMap.set(subject, {});
      const byRegion = perfMap.get(subject)!;
      if (!byRegion[regionName]) byRegion[regionName] = { sum: 0, count: 0 };
      byRegion[regionName].sum += avgRit;
      byRegion[regionName].count += 1;
    });

    return Array.from(perfMap.entries())
      .map(([subject, byRegion]) => {
        const row: any = { subject };
        filteredRegions.forEach((r) => {
          const name = r.name || r.region_name;
          const cell = byRegion[name];
          const avgRit = cell && cell.count > 0 ? cell.sum / cell.count : 0;
          row[name] = Math.max(0, Math.min(100, (avgRit / 300) * 100));
        });
        return row;
      })
      .sort((a, b) => {
        const ra = getSubjectOrderRank(a.subject);
        const rb = getSubjectOrderRank(b.subject);
        if (ra !== rb) return ra - rb;
        return String(a.subject).localeCompare(String(b.subject));
      });
  }, [schoolBreakdown, schools, filteredRegions, filters.schoolIds]);

  const regionCards = useMemo(() => {
    return filteredRegions.map((r, idx) => {
      const rid = Number(r.id || r.region_id);
      const perf = regionPerformance.find((p) => p.regionId === rid);
      const avg = perf ? perf.avg : Number(r.avg_score || 0);
      const regionStudents = students.filter((s) => {
        if (Number(s.region_id || s.regionId) !== rid) return false;
        const sid = Number(s.school_id || s.schoolId);
        if (filters.schoolIds.length && !filters.schoolIds.includes(sid)) return false;
        if (filters.gradeIds.length && !filters.gradeIds.includes(Number(s.grade_id || s.gradeId))) return false;
        return true;
      }).length;
      const regionSchools = schools.filter((s) => {
        if (Number(s.region_id || s.regionId) !== rid) return false;
        const sid = Number(s.id);
        if (filters.schoolIds.length && !filters.schoolIds.includes(sid)) return false;
        return true;
      }).length;
      const spark = growthSeries.slice(-6).map((g, i) => ({ x: i, y: Math.max(0, Math.min(100, Number((g.averageRITScore || 0) / 3) + idx - 2)) }));
      return {
        id: rid,
        name: r.name || r.region_name,
        avg,
        students: regionStudents,
        schools: regionSchools,
        growth: Number(r.growth_pct || 0),
        completion: Number(r.completion_rate || 0),
        spark
      };
    });
  }, [filteredRegions, regionPerformance, students, schools, filters.schoolIds, filters.gradeIds, growthSeries]);

  const sortedTableRows = useMemo(() => {
    const rows = [...regionCards];
    rows.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      return (Number((a as any)[sortKey]) - Number((b as any)[sortKey])) * dir;
    });
    return rows;
  }, [regionCards, sortKey, sortDir]);

  const onSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const regionsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMode, setPdfMode] = useState(false);

  const exportCsv = () => {
    if (!sortedTableRows.length) return;
    const cols = ['Region Name', 'Schools', 'Students', 'Average Score %', 'Growth %', 'Completion Rate %'];
    const rows = sortedTableRows.map((r) =>
      [r.name, r.schools, r.students, r.avg.toFixed(1), r.growth.toFixed(1), r.completion.toFixed(1)].join(',')
    );
    const blob = new Blob([[cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `regions-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadRegionsPdf = async () => {
    const el = regionsPdfRef.current;
    if (!el || loading) return;
    setPdfExporting(true);
    try {
      flushSync(() => setPdfMode(true));
      await new Promise<void>((r) => setTimeout(r, 600));
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => setTimeout(r, 500));
      window.dispatchEvent(new Event('resize'));
      await new Promise<void>((r) => setTimeout(r, 400));
      const html2pdf = (await import('html2pdf.js')).default;
      const filename = `regions-analytics-${new Date().toISOString().slice(0, 10)}.pdf`;
      const captureW = Math.max(el.scrollWidth, PDF_REGIONS_ROOT_PX);
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename,
          pagebreak: {
            mode: ['css', 'legacy'],
            avoid: [
              '.regions-pdf-root .su-chart-card',
              '.regions-pdf-root .su-surface',
              '.regions-pdf-root .su-kpi',
              '.regions-pdf-root .pdf-regions-table-block'
            ]
          },
          image: { type: 'jpeg', quality: 0.92 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            logging: false,
            scrollX: 0,
            scrollY: 0,
            backgroundColor: '#ffffff',
            windowWidth: captureW,
            windowHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
            onclone: (doc: Document) => {
              doc.querySelectorAll('[data-pdf-hide]').forEach((node) => {
                (node as HTMLElement).style.setProperty('display', 'none', 'important');
              });
              const root = doc.querySelector('.regions-pdf-root');
              if (root) {
                const r = root as HTMLElement;
                r.style.width = `${PDF_REGIONS_ROOT_PX}px`;
                r.style.maxWidth = `${PDF_REGIONS_ROOT_PX}px`;
                r.style.minWidth = `${PDF_REGIONS_ROOT_PX}px`;
                r.classList.add('regions-pdf-capture-active');
              }
            }
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        } as Record<string, unknown>)
        .from(el)
        .save();
    } finally {
      setPdfMode(false);
      setPdfExporting(false);
    }
  };

  const regionColors = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#0ea5e9'];

  return (
    <SuperintendentLayout
      title="Regions Page"
      subtitle="Comparison dashboard for region-level performance and decision support."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!sortedTableRows.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void downloadRegionsPdf()}
            disabled={loading || pdfExporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pdfExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {pdfExporting ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        </div>
      }
    >
      <div
        ref={regionsPdfRef}
        className={['regions-pdf-root w-full min-w-0 space-y-4', pdfMode ? 'regions-pdf-capture-active' : ''].filter(Boolean).join(' ')}
      >
      <div className="mb-3 grid gap-3 md:grid-cols-5 pdf-regions-kpi-row">
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Regions</div><div className="su-kpi-value">{kpis.totalRegions}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Schools</div><div className="su-kpi-value">{kpis.totalSchools}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Total Students</div><div className="su-kpi-value">{kpis.totalStudents}</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Average Score</div><div className="su-kpi-value">{kpis.averageScore.toFixed(1)}%</div></div>
        <div className="su-kpi p-4"><div className="su-kpi-label">Average Growth</div><div className="su-kpi-value">{kpis.averageGrowth.toFixed(1)}%</div></div>
      </div>

      <div className="su-surface p-3 mb-3" data-pdf-hide>
        <div className="grid gap-2 md:grid-cols-3">
          <MultiSelectFilter
            label="Select Region"
            options={regionOptions}
            selected={filters.regionIds}
            onChange={(ids) => setFilters((p) => ({ ...p, regionIds: ids, schoolIds: [], gradeIds: [] }))}
            open={openFilter === 'region'}
            onToggle={() => setOpenFilter((prev) => (prev === 'region' ? null : 'region'))}
            onClose={() => setOpenFilter(null)}
          />
          <MultiSelectFilter
            label="Select School"
            options={schoolOptions}
            selected={filters.schoolIds}
            onChange={(ids) => setFilters((p) => ({ ...p, schoolIds: ids, gradeIds: [] }))}
            open={openFilter === 'school'}
            onToggle={() => setOpenFilter((prev) => (prev === 'school' ? null : 'school'))}
            onClose={() => setOpenFilter(null)}
          />
          <MultiSelectFilter
            label="Select Grade"
            options={gradeOptions}
            selected={filters.gradeIds}
            onChange={(ids) => setFilters((p) => ({ ...p, gradeIds: ids }))}
            open={openFilter === 'grade'}
            onToggle={() => setOpenFilter((prev) => (prev === 'grade' ? null : 'grade'))}
            onClose={() => setOpenFilter(null)}
          />
        </div>
      </div>

      <div className={['grid gap-3 mb-3 pdf-regions-charts-top', pdfMode ? 'grid-cols-1' : 'xl:grid-cols-4'].join(' ')}>
        <div className={['su-chart-card su-region-focus-card', pdfMode ? '' : 'xl:col-span-2'].filter(Boolean).join(' ')}>
          <div className="su-region-focus-head">
            <div className="su-region-focus-title">Region Performance Comparison</div>
          </div>
          <div className="su-region-focus-body min-w-0">
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_FOCUS_CHART_H }}>
                <BarChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_FOCUS_CHART_H}
                  data={regionPerformance}
                  margin={{ top: 10, right: 16, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="region" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={36} />
                  <Tooltip />
                  <Bar dataKey="avg" isAnimationActive={false} onClick={(d: any) => navigate(`/superintendent/regions/${d.regionId}`)}>
                    {regionPerformance.map((entry, idx) => {
                      const max = Math.max(...regionPerformance.map((r) => r.avg), 0);
                      const min = Math.min(...regionPerformance.map((r) => r.avg), 0);
                      const fill = entry.avg === max ? '#16a34a' : entry.avg === min ? '#dc2626' : '#2563eb';
                      return <Cell key={`rp-${idx}`} fill={fill} />;
                    })}
                  </Bar>
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <BarChart data={regionPerformance} margin={{ top: 10, right: 16, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="region" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="avg" onClick={(d: any) => navigate(`/superintendent/regions/${d.regionId}`)}>
                    {regionPerformance.map((entry, idx) => {
                      const max = Math.max(...regionPerformance.map((r) => r.avg), 0);
                      const min = Math.min(...regionPerformance.map((r) => r.avg), 0);
                      const fill = entry.avg === max ? '#16a34a' : entry.avg === min ? '#dc2626' : '#2563eb';
                      return <Cell key={`rp-${idx}`} fill={fill} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className={['su-chart-card su-region-focus-card', pdfMode ? '' : 'xl:col-span-2'].filter(Boolean).join(' ')}>
          <div className="su-region-focus-head">
            <div className="su-region-focus-title">Region Growth Trend</div>
          </div>
          <div className="su-region-focus-body su-region-growth-chart min-w-0">
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_FOCUS_CHART_H }}>
                <LineChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_FOCUS_CHART_H}
                  data={regionGrowthTrend}
                  margin={{ top: 10, right: 20, left: 8, bottom: 22 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8eef6" />
                  <XAxis
                    dataKey="x"
                    type="category"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600, textAnchor: 'middle' }}
                    tickMargin={6}
                    interval={0}
                    padding={{ left: 12, right: 12 }}
                    height={36}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 10 }}
                    width={40}
                    domain={[0, 'auto']}
                  />
                  <Tooltip content={<SmallGrowthTooltip />} />
                  <Legend verticalAlign="bottom" height={22} iconType="circle" align="center" wrapperStyle={{ paddingTop: 2 }} />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        stroke={regionColors[idx % regionColors.length]}
                        strokeWidth={2.5}
                        dot={{ r: 2.5 }}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </LineChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <LineChart data={regionGrowthTrend} margin={{ top: 12, right: 28, left: 8, bottom: 28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8eef6" />
                  <XAxis
                    dataKey="x"
                    type="category"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 11, fontWeight: 600, textAnchor: 'middle' }}
                    tickMargin={8}
                    interval={0}
                    padding={{ left: 16, right: 16 }}
                    height={44}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 12 }}
                    width={44}
                    domain={[0, 'auto']}
                  />
                  <Tooltip content={<SmallGrowthTooltip />} />
                  <Legend verticalAlign="bottom" height={28} iconType="circle" align="center" wrapperStyle={{ paddingTop: 4 }} />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        stroke={regionColors[idx % regionColors.length]}
                        strokeWidth={2}
                        dot={{ r: 2.5 }}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className={['grid gap-3 mb-3 pdf-regions-charts-mid', pdfMode ? 'grid-cols-1' : 'xl:grid-cols-2'].join(' ')}>
        <div className="su-chart-card su-assigned-region-report p-4 xl:col-span-1">
          <div className="su-report-title mb-2">Subject-wise Assessments Assigned to Regions</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_BAR_BLOCK_H }}>
                <BarChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_BAR_BLOCK_H}
                  data={subjectAssignmentsByRegion}
                  margin={{ top: 14, right: 10, left: 4, bottom: 4 }}
                >
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="subject"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 10 }}
                    width={32}
                    allowDecimals={false}
                  />
                  <Tooltip content={<SmallBarTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Bar
                        key={key}
                        dataKey={key}
                        fill={regionColors[idx % regionColors.length]}
                        minPointSize={3}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                        isAnimationActive={false}
                      >
                        <LabelList dataKey={key} position="top" formatter={(v: any) => `${Number(v || 0)}`} className="su-assigned-bar-label" />
                      </Bar>
                    );
                  })}
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={subjectAssignmentsByRegion} margin={{ top: 18, right: 10, left: 6, bottom: 6 }}>
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="subject"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 12, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 12 }}
                    allowDecimals={false}
                  />
                  <Tooltip content={<SmallBarTooltip />} />
                  <Legend />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Bar
                        key={key}
                        dataKey={key}
                        fill={regionColors[idx % regionColors.length]}
                        minPointSize={3}
                        radius={[5, 5, 0, 0]}
                        maxBarSize={26}
                      >
                        <LabelList dataKey={key} position="top" formatter={(v: any) => `${Number(v || 0)}`} className="su-assigned-bar-label" />
                      </Bar>
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="su-chart-card su-assigned-region-report p-4 xl:col-span-1">
          <div className="su-report-title mb-2">Subject-wise Performance by Region</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_BAR_BLOCK_H }}>
                <BarChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_BAR_BLOCK_H}
                  data={subjectPerformanceByRegion}
                  margin={{ top: 14, right: 10, left: 4, bottom: 4 }}
                >
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="subject"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 10 }}
                    width={32}
                    allowDecimals={false}
                    domain={[0, 100]}
                  />
                  <Tooltip content={<SmallPercentTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Bar
                        key={key}
                        dataKey={key}
                        fill={regionColors[idx % regionColors.length]}
                        minPointSize={3}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={subjectPerformanceByRegion} margin={{ top: 18, right: 10, left: 6, bottom: 6 }}>
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="subject"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 12, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 12 }}
                    allowDecimals={false}
                    domain={[0, 100]}
                  />
                  <Tooltip content={<SmallPercentTooltip />} />
                  <Legend />
                  {filteredRegions.map((r, idx) => {
                    const key = r.name || r.region_name;
                    return (
                      <Bar key={key} dataKey={key} fill={regionColors[idx % regionColors.length]} minPointSize={3} radius={[5, 5, 0, 0]} maxBarSize={26} />
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className={['grid gap-3 mb-3 pdf-regions-charts-bottom', pdfMode ? 'grid-cols-1' : 'xl:grid-cols-3'].join(' ')}>
        <div className="su-chart-card su-student-region-report p-4 xl:col-span-1">
          <div className="su-report-title mb-2">Student Distribution by Region</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_BAR_BLOCK_H }}>
                <BarChart width={PDF_REGIONS_CHART_W} height={PDF_REGIONS_BAR_BLOCK_H} data={studentDistribution} margin={{ top: 14, right: 10, left: 4, bottom: 4 }}>
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="region"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 10 }}
                    width={32}
                    allowDecimals={false}
                  />
                  <Tooltip content={<SmallBarTooltip />} />
                  <Bar dataKey="students" minPointSize={3} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false}>
                    <LabelList dataKey="students" position="top" formatter={(v: any) => `${Number(v || 0)}`} className="su-assigned-bar-label" />
                    {studentDistribution.map((entry, idx) => (
                      <Cell key={`sd-bottom-${entry.region}-${idx}`} fill={regionColors[idx % regionColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={studentDistribution} margin={{ top: 18, right: 10, left: 6, bottom: 6 }}>
                  <CartesianGrid vertical={false} stroke="#e8eef6" />
                  <XAxis
                    dataKey="region"
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#2f4360', fontSize: 12, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={{ stroke: '#c8d3e1' }}
                    tick={{ fill: '#5b6f86', fontSize: 12 }}
                    allowDecimals={false}
                  />
                  <Tooltip content={<SmallBarTooltip />} />
                  <Bar dataKey="students" minPointSize={3} radius={[5, 5, 0, 0]} maxBarSize={34}>
                    <LabelList dataKey="students" position="top" formatter={(v: any) => `${Number(v || 0)}`} className="su-assigned-bar-label" />
                    {studentDistribution.map((entry, idx) => (
                      <Cell key={`sd-bottom-${entry.region}-${idx}`} fill={regionColors[idx % regionColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="su-chart-card su-student-region-report su-school-type-report p-4 xl:col-span-1">
          <div className="su-report-title mb-2">School Type Distribution (Region-wise)</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_BAR_BLOCK_H }}>
                <BarChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_BAR_BLOCK_H}
                  data={schoolTypeDistribution.data}
                  margin={{ top: 14, right: 10, left: 4, bottom: 2 }}
                  barCategoryGap="22%"
                  barGap={3}
                >
                  <CartesianGrid vertical={false} strokeDasharray="4 6" stroke="#e8eef6" />
                  <XAxis dataKey="region" tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600 }} />
                  <YAxis tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#5b6f86', fontSize: 10 }} width={32} allowDecimals={false} />
                  <Tooltip content={<SmallPieTooltip />} cursor={{ fill: 'rgba(37, 99, 235, 0.06)' }} />
                  <Legend verticalAlign="bottom" height={20} iconType="circle" wrapperStyle={{ fontSize: 9 }} />
                  {schoolTypeDistribution.typeNames.map((type) => (
                    <Bar
                      key={type}
                      dataKey={type}
                      stackId="schoolTypes"
                      fill={schoolTypeColors[type]}
                      radius={[8, 8, 8, 8]}
                      maxBarSize={32}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={schoolTypeDistribution.data} margin={{ top: 18, right: 10, left: 6, bottom: 6 }} barCategoryGap="26%" barGap={4}>
                  <CartesianGrid vertical={false} strokeDasharray="4 6" stroke="#e8eef6" />
                  <XAxis dataKey="region" tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#2f4360', fontSize: 12, fontWeight: 600 }} />
                  <YAxis tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#5b6f86', fontSize: 12 }} allowDecimals={false} />
                  <Tooltip content={<SmallPieTooltip />} cursor={{ fill: 'rgba(37, 99, 235, 0.06)' }} />
                  <Legend verticalAlign="bottom" height={24} iconType="circle" />
                  {schoolTypeDistribution.typeNames.map((type) => (
                    <Bar key={type} dataKey={type} stackId="schoolTypes" fill={schoolTypeColors[type]} radius={[10, 10, 10, 10]} maxBarSize={36} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="su-chart-card su-student-region-report p-4 xl:col-span-1">
          <div className="su-report-title mb-2">Completion vs Incompletion (Region-wise)</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div className="mx-auto w-full max-w-full" style={{ width: PDF_REGIONS_CHART_W, height: PDF_REGIONS_BAR_BLOCK_H }}>
                <BarChart
                  width={PDF_REGIONS_CHART_W}
                  height={PDF_REGIONS_BAR_BLOCK_H}
                  data={completionIncompletionByRegion}
                  margin={{ top: 14, right: 10, left: 4, bottom: 2 }}
                  barCategoryGap="18%"
                >
                  <CartesianGrid vertical={false} strokeDasharray="4 6" stroke="#e8eef6" />
                  <XAxis dataKey="region" tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#2f4360', fontSize: 10, fontWeight: 600 }} />
                  <YAxis tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#5b6f86', fontSize: 10 }} width={32} allowDecimals={false} />
                  <Tooltip content={<SmallPieTooltip />} />
                  <Legend verticalAlign="bottom" height={20} iconType="circle" wrapperStyle={{ fontSize: 9 }} />
                  <Bar dataKey="completed" name="Completed" stackId="status" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                  <Bar dataKey="incomplete" name="Incomplete" stackId="status" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={completionIncompletionByRegion} margin={{ top: 18, right: 10, left: 6, bottom: 6 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} strokeDasharray="4 6" stroke="#e8eef6" />
                  <XAxis dataKey="region" tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#2f4360', fontSize: 11, fontWeight: 600 }} />
                  <YAxis tickLine={false} axisLine={{ stroke: '#c8d3e1' }} tick={{ fill: '#5b6f86', fontSize: 11 }} allowDecimals={false} />
                  <Tooltip content={<SmallPieTooltip />} />
                  <Legend verticalAlign="bottom" height={24} iconType="circle" />
                  <Bar dataKey="completed" name="Completed" stackId="status" fill="#10b981" radius={[8, 8, 0, 0]} maxBarSize={30} />
                  <Bar dataKey="incomplete" name="Incomplete" stackId="status" fill="#ef4444" radius={[8, 8, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="su-surface p-4 pdf-regions-table-block">
        <div className="text-sm font-semibold mb-2">Region Detailed View</div>
        <div className="overflow-x-auto pdf-regions-table-scroll">
          <table className="su-table text-sm pdf-regions-table">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left">Region Name</th>
                <th className="px-3 py-2 text-right">Schools</th>
                <th className="px-3 py-2 text-right">Students</th>
                <th className="px-3 py-2 text-right cursor-pointer" onClick={() => onSort('avg_score')}>Average Score</th>
                <th className="px-3 py-2 text-right cursor-pointer" onClick={() => onSort('growth_pct')}>Growth (%)</th>
                <th className="px-3 py-2 text-right">Completion Rate (%)</th>
              </tr>
            </thead>
            <tbody>
              {sortedTableRows.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => navigate(`/superintendent/regions/${r.id}`)}>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2 text-right">{r.schools}</td>
                  <td className="px-3 py-2 text-right">{r.students}</td>
                  <td className="px-3 py-2 text-right">{r.avg.toFixed(1)}%</td>
                  <td className={`px-3 py-2 text-right font-semibold ${r.growth >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{r.growth.toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right">{r.completion.toFixed(1)}%</td>
                </tr>
              ))}
              {!sortedTableRows.length && (
                <tr><td colSpan={6} className="px-3 py-6 text-sm text-gray-500">No regions found for current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {loading && <div className="mt-3 text-sm text-gray-500">Loading region analytics...</div>}
      {error && <div className="mt-3 text-sm text-rose-600">{error}</div>}
    </SuperintendentLayout>
  );
};

export default SuperintendentRegionsOverviewPage;
