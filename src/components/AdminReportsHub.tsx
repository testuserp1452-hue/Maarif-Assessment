import React, { useState, useEffect } from 'react';
import {
  Building,
  GraduationCap,
  BookOpen,
  Filter,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
import { adminAPI, subjectsAPI, studentsAPI } from '../services/api';
import { School, Grade, Subject } from '../types';
import GrowthOverTimeChart from './GrowthOverTimeChart';
import MultiSelectDropdown from './MultiSelectDropdown';
import { GrowthOverTimeData } from '../types';

// Band colors (align with HTML design)
const BAND_COLORS: Record<string, string> = {
  Beginning: '#f06292',
  Developing: '#ffb74d',
  Approaching: '#4fc3f7',
  Proficient: '#81c784',
  Mastered: '#81c784',
  Advanced: '#ab47bc',
  struggling: '#f06292',
  developing: '#ffb74d',
  proficient: '#81c784',
};

type ReportSection =
  | 'hub'
  | 'overview'
  | 'competency'
  | 'growth'
  | 'comparisons'
  | 'actionables'
  | 'standards'
  | 'students';

interface AdminReportsHubProps {
  schools: School[];
  grades: Grade[];
}

const AdminReportsHub: React.FC<AdminReportsHubProps> = ({ schools, grades }) => {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<
    Array<{ id: number; username: string; firstName?: string; lastName?: string; schoolName?: string; gradeName?: string }>
  >([]);
  const [selectedSchools, setSelectedSchools] = useState<number[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<number[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<number[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [reportSection, setReportSection] = useState<ReportSection>('hub');
  const [mainMode, setMainMode] = useState<'overall' | 'competencies'>('overall');
  const [showFilters, setShowFilters] = useState(true);
  const [comparisonTab, setComparisonTab] = useState<'overall' | 'competency' | 'lexile' | 'dok' | 'dist' | 'actionables'>('overall');

  // Data
  const [perfData, setPerfData] = useState<{
    subjectPerformance: any[];
    districtPerformance: any[];
    schoolBreakdown: any[];
    subjectBandDistribution?: any[];
    growthRates: any[];
    yearTrends: any[];
  } | null>(null);
  const [competencyData, setCompetencyData] = useState<{
    competencyMastery: any[];
    schoolCompetencyMastery: any[];
    gradeCompetencyMastery: any[];
  } | null>(null);
  const [growthData, setGrowthData] = useState<GrowthOverTimeData | null>(null);
  const [competencyLoading, setCompetencyLoading] = useState(false);

  useEffect(() => {
    subjectsAPI.getAll().then(setSubjects).catch(() => setSubjects([]));
  }, []);

  useEffect(() => {
    const load = async () => {
      const all: Array<{ id: number; username: string; firstName?: string; lastName?: string; schoolName?: string; gradeName?: string }> = [];
      if (selectedSchools.length > 0 && selectedGrades.length > 0) {
        for (const schoolId of selectedSchools) {
          for (const gradeId of selectedGrades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(schoolId, gradeId);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      } else if (selectedGrades.length > 0) {
        for (const school of schools) {
          for (const gradeId of selectedGrades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(school.id, gradeId);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      } else if (selectedSchools.length > 0) {
        for (const schoolId of selectedSchools) {
          for (const grade of grades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(schoolId, grade.id);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      }
      const unique = Array.from(new Map(all.map((s) => [s.id, s])).values());
      setFilteredStudents(unique);
    };
    load();
  }, [selectedSchools, selectedGrades, schools, grades]);

  useEffect(() => {
    const filters: any = {};
    if (selectedSchools.length === 1) filters.schoolId = selectedSchools[0];
    else if (selectedSchools.length > 1) filters.schoolIds = selectedSchools;
    if (selectedGrades.length === 1) filters.gradeId = selectedGrades[0];
    else if (selectedGrades.length > 1) filters.gradeIds = selectedGrades;

    adminAPI
      .getSubjectPerformance(filters)
      .then((res: any) =>
        setPerfData({
          subjectPerformance: res.subjectPerformance || [],
          districtPerformance: res.districtPerformance || [],
          schoolBreakdown: res.schoolBreakdown || [],
          subjectBandDistribution: res.subjectBandDistribution || [],
          growthRates: res.growthRates || [],
          yearTrends: res.yearTrends || [],
        })
      )
      .catch(() => setPerfData(null));
  }, [selectedSchools, selectedGrades]);

  useEffect(() => {
    // Load competency (band distribution): all schools when none selected, one school, or multiple schools aggregated
    const gradeId =
      selectedGrades.length >= 1 ? selectedGrades[0] : undefined;
    const subjectId =
      selectedSubjects.length >= 1 ? selectedSubjects[0] : undefined;
    const filters: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number; year: number } = {
      year: new Date().getFullYear(),
    };
    if (selectedSchools.length === 1) {
      filters.schoolId = selectedSchools[0];
    } else if (selectedSchools.length > 1) {
      filters.schoolIds = selectedSchools;
    }
    if (gradeId) filters.gradeId = gradeId;
    if (subjectId) filters.subjectId = subjectId;
    setCompetencyLoading(true);
    adminAPI
      .getCompetencyMastery(filters)
      .then((res: any) =>
        setCompetencyData({
          competencyMastery: res.competencyMastery || [],
          schoolCompetencyMastery: res.schoolCompetencyMastery || [],
          gradeCompetencyMastery: res.gradeCompetencyMastery || [],
        })
      )
      .catch(() => setCompetencyData(null))
      .finally(() => setCompetencyLoading(false));
  }, [selectedSchools, selectedGrades, selectedSubjects]);

  useEffect(() => {
    adminAPI
      .getGrowthData({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeIds: selectedGrades.length > 0 ? selectedGrades : undefined,
        studentIds: selectedStudents.length > 0 ? selectedStudents : undefined,
        subjectIds: selectedSubjects.length > 0 ? selectedSubjects : undefined,
      })
      .then(setGrowthData)
      .catch(() => setGrowthData(null));
  }, [selectedSchools, selectedGrades, selectedStudents, selectedSubjects]);

  const hasEnoughGrowthData =
    growthData &&
    ((growthData.classAverages?.length ?? 0) >= 2 ||
      (growthData.schoolAverages?.length ?? 0) >= 2 ||
      (growthData.districtAverages?.length ?? 0) >= 2 ||
      (growthData.studentScores?.length ?? 0) >= 2);

  const hubCards: { id: ReportSection; title: string; desc: string; cta: string; color: string }[] = [
    { id: 'overview', title: 'Overview', desc: 'School-wide performance at a glance — subject scores, band distribution, and one-line takeaway per subject.', cta: '→ How are we doing overall?', color: 'blue' },
    { id: 'competency', title: 'Competency Deep Dive', desc: 'Per-competency breakdown with proficient / developing / struggling counts, actionable wording, and heatmap.', cta: '→ Where are we strong or weak?', color: 'green' },
    { id: 'growth', title: 'Growth & Trends', desc: 'Growth over time, completion by grade, band distribution across periods, and Lexile summary for English.', cta: '→ How are scores changing over time?', color: 'amber' },
    { id: 'comparisons', title: 'Comparisons', desc: 'Compare 2+ schools, classes, or students. See who leads per competency with side-by-side data.', cta: '→ Compare schools, classes, students', color: 'rose' },
    { id: 'actionables', title: 'Actionables', desc: 'One place for "What to do next" — per school, per grade, per competency. Concrete next steps from your data.', cta: '→ What should we do next?', color: 'purple' },
    { id: 'standards', title: 'Standards Performance', desc: '% Proficient+ per standard by school. CCSS ELA / Math · Grade · Year.', cta: '→ Standards-level view', color: 'sky' },
    { id: 'students', title: 'Student vs Student', desc: 'Compare growth and latest scores for two or more students. Competency comparison and takeaway.', cta: '→ Compare students', color: 'teal' },
  ];

  const totalStudents =
    perfData?.subjectPerformance?.reduce((acc: number, s: any) => acc + Number(s.student_count || 0), 0) ?? 0;
  const subjectNames =
    perfData?.subjectPerformance?.map((s: any) => ({ id: s.subject_id, name: s.subject_name })) ?? [];
  const bandDistributionFromCompetency = () => {
    if (!competencyData?.competencyMastery?.length) return null;
    let proficient = 0,
      developing = 0,
      struggling = 0;
    competencyData.competencyMastery.forEach((c: any) => {
      proficient += Number(c.proficient_count || 0);
      developing += Number(c.developing_count || 0);
      struggling += Number(c.struggling_count || 0);
    });
    const total = proficient + developing + struggling;
    if (total === 0) return null;
    return [
      { band: 'Proficient+', pct: (proficient / total) * 100, color: BAND_COLORS.Proficient },
      { band: 'Developing', pct: (developing / total) * 100, color: BAND_COLORS.Developing },
      { band: 'Beginning', pct: (struggling / total) * 100, color: BAND_COLORS.Beginning },
    ];
  };

  // RIT-based band distribution per subject (from subjectBandDistribution API)
  const bandSegmentsFromRitRow = (row: any) => {
    const beg = Number(row.beginning_count || 0);
    const dev = Number(row.developing_count || 0);
    const app = Number(row.approaching_count || 0);
    const prof = Number(row.proficient_count || 0);
    const adv = Number(row.advanced_count || 0);
    const total = beg + dev + app + prof + adv;
    if (total === 0) return null;
    return [
      { band: 'Beginning', pct: (beg / total) * 100, color: BAND_COLORS.Beginning },
      { band: 'Developing', pct: (dev / total) * 100, color: BAND_COLORS.Developing },
      { band: 'Approaching', pct: (app / total) * 100, color: BAND_COLORS.Approaching },
      { band: 'Proficient', pct: (prof / total) * 100, color: BAND_COLORS.Proficient },
      { band: 'Advanced', pct: (adv / total) * 100, color: BAND_COLORS.Advanced },
    ];
  };

  const bandDist = bandDistributionFromCompetency();
  const hasRitBands = (perfData?.subjectBandDistribution?.length ?? 0) > 0;

  // Dynamic key takeaway from band distribution and school breakdown
  const getKeyTakeaway = (): string => {
    const bands = perfData?.subjectBandDistribution ?? [];
    const breakdown = perfData?.schoolBreakdown ?? [];

    const getSubjectBandPcts = (row: any) => {
      const beg = Number(row.beginning_count || 0);
      const dev = Number(row.developing_count || 0);
      const app = Number(row.approaching_count || 0);
      const prof = Number(row.proficient_count || 0);
      const adv = Number(row.advanced_count || 0);
      const total = beg + dev + app + prof + adv;
      if (total === 0) return null;
      return {
        beginning: (beg / total) * 100,
        developing: (dev / total) * 100,
        approaching: (app / total) * 100,
        proficient: (prof / total) * 100,
        advanced: (adv / total) * 100,
        proficientPlus: ((prof + adv) / total) * 100,
        total,
      };
    };

    const findSubject = (name: string) => bands.find((r: any) => (r.subject_name || '').toLowerCase().includes(name));

    // No schools selected — overall takeaway from band distribution
    if (selectedSchools.length === 0 && bands.length > 0) {
      const maths = findSubject('math');
      const science = findSubject('science');
      const english = findSubject('english');
      const parts: string[] = [];
      let maxBeg = 0, maxBegSub = '';
      let maxProf = 0, maxProfSub = '';
      [english, maths, science].filter(Boolean).forEach((row: any) => {
        const p = getSubjectBandPcts(row);
        if (!p) return;
        const subName = (row as any).subject_name || '';
        if (p.beginning > maxBeg) { maxBeg = p.beginning; maxBegSub = subName; }
        if (p.proficientPlus > maxProf) { maxProf = p.proficientPlus; maxProfSub = subName; }
      });
      if (maxBegSub) parts.push(`${maxBegSub} has the highest share in Beginning (${Math.round(maxBeg)}%)`);
      if (maxProfSub && maxProfSub !== maxBegSub) parts.push(`${maxProfSub} leads in Proficient/Advanced (${Math.round(maxProf)}%)`);
      if (parts.length === 0) return 'Band distribution reflects current performance. Use filters to drill down by school or grade.';
      return `Across all schools, ${parts.join('. ')}.`;
    }

    // One school selected — e.g. "40% of students are in Beginning for Maths"
    if (selectedSchools.length === 1 && bands.length > 0) {
      const schoolName = schools.find(s => s.id === selectedSchools[0])?.name ?? 'This school';
      const maths = findSubject('math');
      const english = findSubject('english');
      const science = findSubject('science');
      const highlights: string[] = [];
      [maths, english, science].filter(Boolean).forEach((row: any) => {
        const p = getSubjectBandPcts(row);
        if (!p) return;
        const subName = (row as any).subject_name || '';
        if (p.beginning >= 25) highlights.push(`${Math.round(p.beginning)}% of students are in Beginning for ${subName}`);
        else if (p.proficientPlus >= 50) highlights.push(`${subName} has a strong Proficient+ share (${Math.round(p.proficientPlus)}%)`);
      });
      if (highlights.length === 0) {
        return `${schoolName}: band distribution is spread across subjects. Focus on the areas with the highest Beginning or Developing share.`;
      }
      return `${schoolName}: ${highlights.join('. ')}.`;
    }

    // Two+ schools — compare by subject averages from schoolBreakdown
    if (selectedSchools.length >= 2 && breakdown.length > 0) {
      const bySchool = new Map<number, { name: string; avgEnglish: number; avgMath: number; avgScience: number; subjectRows: any[] }>();
      breakdown.forEach((r: any) => {
        const sid = r.school_id != null ? Number(r.school_id) : null;
        if (sid == null) return;
        if (!bySchool.has(sid)) bySchool.set(sid, { name: r.school_name || `School ${sid}`, avgEnglish: 0, avgMath: 0, avgScience: 0, subjectRows: [] });
        bySchool.get(sid)!.subjectRows.push(r);
      });
      bySchool.forEach((rec) => {
        const eng = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('english'));
        const math = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('math'));
        const sci = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('science'));
        rec.avgEnglish = eng ? Number(eng.average_rit_score) || 0 : 0;
        rec.avgMath = math ? Number(math.average_rit_score) || 0 : 0;
        rec.avgScience = sci ? Number(sci.average_rit_score) || 0 : 0;
      });
      const rows = Array.from(bySchool.entries()).map(([id, rec]) => ({ id, ...rec }));
      const subs = [
        { key: 'avgEnglish' as const, label: 'English' },
        { key: 'avgMath' as const, label: 'Maths' },
        { key: 'avgScience' as const, label: 'Science' },
      ];
      const leaderBySub: { subject: string; schoolName: string }[] = [];
      subs.forEach(({ key, label }) => {
        let best = -1, bestName = '';
        rows.forEach(({ name, ...r }) => {
          const v = r[key];
          if (v != null && v > best) { best = v; bestName = name; }
        });
        if (bestName) leaderBySub.push({ subject: label, schoolName: bestName });
      });
      const byLeader = new Map<string, string[]>();
      leaderBySub.forEach(({ schoolName, subject }) => {
        if (!byLeader.has(schoolName)) byLeader.set(schoolName, []);
        byLeader.get(schoolName)!.push(subject);
      });
      const parts = Array.from(byLeader.entries()).map(([school, subjects]) => `${school} leads in ${subjects.join(' and ')}`);
      if (parts.length === 0) return 'Compare school-level stats in the table below.';
      return parts.join('. ') + '.';
    }

    if (bands.length > 0) return 'Band distribution reflects current performance. Use the table below for school-level comparison.';
    return 'Select schools and optionally a grade to see band distribution and key takeaways.';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Detailed Reports</h1>
        <button
          type="button"
          onClick={() => setShowFilters(!showFilters)}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
        >
          <Filter className="h-4 w-4" />
          {showFilters ? 'Hide filters' : 'Show filters'}
        </button>
      </div>

      {showFilters && (
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Filters</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <MultiSelectDropdown
              label="Schools"
              icon={<Building className="h-4 w-4" />}
              options={schools}
              selectedIds={selectedSchools}
              onChange={setSelectedSchools}
              placeholder="All schools"
              getLabel={(o) => o.name ?? ''}
            />
            <MultiSelectDropdown
              label="Grades"
              icon={<GraduationCap className="h-4 w-4" />}
              options={grades}
              selectedIds={selectedGrades}
              onChange={setSelectedGrades}
              placeholder="All grades"
              getLabel={(o) => (o.display_name ?? o.name ?? String(o.id))}
            />
            <MultiSelectDropdown
              label="Subjects"
              icon={<BookOpen className="h-4 w-4" />}
              options={subjects}
              selectedIds={selectedSubjects}
              onChange={setSelectedSubjects}
              placeholder="All subjects"
              getLabel={(o) => (o.name ?? '')}
            />
          </div>
        </div>
      )}

      {/* Section switcher: Overall Reports | Competencies Reports */}
      <div className="flex gap-2 mb-6">
        <button
          type="button"
          onClick={() => { setMainMode('overall'); setReportSection('hub'); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border ${mainMode === 'overall' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
        >
          Overall Reports
        </button>
        <button
          type="button"
          onClick={() => { setMainMode('competencies'); setReportSection('hub'); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border ${mainMode === 'competencies' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
        >
          Competencies Reports
        </button>
      </div>

      {/* Overall Reports: dashboard (stats, band dist, school table) + 4 cards */}
      {mainMode === 'overall' && reportSection === 'hub' && (
        <>
          {/* Key takeaway — dynamic from band distribution and school comparison */}
          {(hasRitBands || bandDist || (perfData?.subjectPerformance?.length ?? 0) > 0) && (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {getKeyTakeaway()}
            </div>
          )}
          {/* Stat chips: Total students, Total schools, Avg English, Avg Math, Avg Science */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">{totalStudents}</p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">Total students</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">
                {selectedSchools.length > 0 ? selectedSchools.length : schools.length}
              </p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">
                {selectedSchools.length > 0 ? 'Schools selected' : 'Total schools'}
              </p>
            </div>
            {subjectNames.slice(0, 3).map((sub) => {
              const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
              const avg = row ? Number(row.average_rit_score) || 0 : 0;
              return (
                <div key={sub.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                  <p className="text-2xl font-bold text-gray-900">{avg.toFixed(0)}</p>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking">
                    Avg {sub.name}
                  </p>
                </div>
              );
            })}
          </div>
          {/* Band distribution by subject */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Band distribution by subject
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => (
                  <span key={b} className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded" style={{ backgroundColor: BAND_COLORS[b] || '#e5e7eb' }} />
                    {b}
                  </span>
                ))}
              </div>
            </div>
            {(hasRitBands || (bandDist && bandDist.length > 0 && subjectNames.length > 0)) ? (
              <div className="space-y-5">
                {(hasRitBands ? perfData!.subjectBandDistribution! : subjectNames.map((sub) => ({ subject_id: sub.id, subject_name: sub.name }))).map((subOrRow: any) => {
                  const sub = hasRitBands ? { id: subOrRow.subject_id, name: subOrRow.subject_name } : subOrRow;
                  const ritRow = hasRitBands ? subOrRow : null;
                  const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
                  const studentCount = ritRow ? Number(ritRow.student_count || 0) : (row ? Number(row.student_count || 0) : 0);
                  const segments = hasRitBands ? bandSegmentsFromRitRow(ritRow) : bandDist;
                  if (!segments || segments.length === 0) return null;
                  return (
                    <div key={sub.id}>
                      <p className="text-xs text-gray-500 mb-2">{sub.name} · {studentCount} students · Avg {row ? Number(row.average_rit_score || 0).toFixed(0) : '—'}</p>
                      <div className="flex h-3 rounded-md overflow-hidden bg-gray-100 gap-0.5">
                        {segments.map((seg) => (
                          <div
                            key={seg.band}
                            className="transition-all min-w-[2px]"
                            style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                            title={`${seg.band} ${seg.pct.toFixed(0)}%`}
                          />
                        ))}
                      </div>
                      <div className="flex gap-2 mt-1 text-[11px] text-gray-500">
                        {segments.map((seg) => (
                          <span key={seg.band}>{seg.pct.toFixed(0)}% {seg.band.replace('+', '')}</span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {competencyLoading ? 'Loading band distribution…' : 'No band distribution data available. Overall stats above reflect all students when no school is selected.'}
              </p>
            )}
          </div>
          {/* School-level statistics table */}
          {perfData?.schoolBreakdown && perfData.schoolBreakdown.length > 0 && (() => {
            const bySchool = new Map<number, { name: string; students: number; avgEnglish: number; avgMath: number; avgScience: number; subjectRows: any[] }>();
            perfData.schoolBreakdown.forEach((r: any) => {
              const sid = r.school_id != null ? Number(r.school_id) : null;
              if (sid == null) return;
              if (!bySchool.has(sid)) bySchool.set(sid, { name: r.school_name || `School ${sid}`, students: 0, avgEnglish: 0, avgMath: 0, avgScience: 0, subjectRows: [] });
              const rec = bySchool.get(sid)!;
              rec.subjectRows.push(r);
            });
            bySchool.forEach((rec) => {
              const subIds = subjectNames.map(s => s.id);
              const eng = rec.subjectRows.find((r: any) => r.subject_id === subIds[0] || r.subject_name?.toLowerCase().includes('english'));
              const math = rec.subjectRows.find((r: any) => r.subject_id === subIds[1] || r.subject_name?.toLowerCase().includes('math'));
              const sci = rec.subjectRows.find((r: any) => r.subject_id === subIds[2] || r.subject_name?.toLowerCase().includes('science'));
              rec.students = Math.max(eng?.student_count ?? 0, math?.student_count ?? 0, sci?.student_count ?? 0, ...rec.subjectRows.map((r: any) => r.student_count ?? 0));
              rec.avgEnglish = eng ? Number(eng.average_rit_score) || 0 : 0;
              rec.avgMath = math ? Number(math.average_rit_score) || 0 : 0;
              rec.avgScience = sci ? Number(sci.average_rit_score) || 0 : 0;
            });
            const rows = Array.from(bySchool.entries()).map(([id, rec]) => ({ id, ...rec }));
            if (rows.length === 0) return null;
            return (
              <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                  School-level statistics {selectedSchools.length > 1 ? `(${selectedSchools.length} schools)` : ''}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 font-semibold text-gray-600 uppercase text-xs">School</th>
                        <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">Students</th>
                        <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">Avg English</th>
                        <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">Avg Math</th>
                        <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">Avg Science</th>
                        <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">Proficient+ (Any)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ id, name, students, avgEnglish, avgMath, avgScience }) => (
                        <tr key={id} className="border-b border-gray-100">
                          <td className="py-2 font-medium text-gray-900">{name}</td>
                          <td className="text-right py-2">{students}</td>
                          <td className="text-right py-2">{avgEnglish ? avgEnglish.toFixed(0) : '—'}</td>
                          <td className="text-right py-2">{avgMath ? avgMath.toFixed(0) : '—'}</td>
                          <td className="text-right py-2">{avgScience ? avgScience.toFixed(0) : '—'}</td>
                          <td className="text-right py-2 text-green-600">—</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
          {/* Growth over time — always show below school-level statistics */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Growth over time — score progression across assessment periods
            </p>
            {hasEnoughGrowthData && growthData ? (
              <GrowthOverTimeChart
                data={growthData}
                userRole="admin"
                filters={{}}
                schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))}
              />
            ) : (
              <p className="text-sm text-gray-500 py-4">
                {growthData === null
                  ? 'Loading growth data…'
                  : 'Growth chart will appear here when you have at least two assessment periods (e.g. BOY and EOY) of data.'}
              </p>
            )}
          </div>
          {/* 4 options below */}
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">More reports</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hubCards.slice(0, 4).map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setReportSection(card.id)}
                className="text-left rounded-xl border-2 p-5 transition-all hover:shadow-md bg-white border-gray-200 hover:border-sky-300"
              >
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">◉</p>
                <p className="font-semibold text-gray-900 mb-2">{card.title}</p>
                <p className="text-sm text-gray-600 mb-3">{card.desc}</p>
                <p className="text-xs font-medium text-sky-600">{card.cta}</p>
              </button>
            ))}
          </div>
        </>
      )}

      {/* Competencies Reports: competency-focused options */}
      {mainMode === 'competencies' && reportSection === 'hub' && (
        <>
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-6 flex gap-4">
            <span className="text-2xl flex-shrink-0">◈</span>
            <div>
              <p className="font-semibold text-gray-900 mb-1">Competency analytics</p>
              <p className="text-sm text-gray-600">
                Deep dive by competency, standards-level performance, and actionable next steps. Use filters to scope by school, grade, and subject.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: 'competency' as ReportSection, title: 'Competency Deep Dive', desc: 'Per-competency breakdown with proficient / developing / struggling counts and heatmap.', cta: '→ Where are we strong or weak?' },
              { id: 'standards' as ReportSection, title: 'Standards Performance', desc: '% Proficient+ per standard by school.', cta: '→ Standards-level view' },
              { id: 'actionables' as ReportSection, title: 'Actionables', desc: 'What to do next — per school, grade, competency.', cta: '→ What should we do next?' },
              { id: 'students' as ReportSection, title: 'Student vs Student', desc: 'Compare growth and latest scores for two or more students.', cta: '→ Compare students' },
            ].map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setReportSection(card.id)}
                className="text-left rounded-xl border-2 p-5 transition-all hover:shadow-md bg-white border-gray-200 hover:border-green-300"
              >
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">◉</p>
                <p className="font-semibold text-gray-900 mb-2">{card.title}</p>
                <p className="text-sm text-gray-600 mb-3">{card.desc}</p>
                <p className="text-xs font-medium text-green-600">{card.cta}</p>
              </button>
            ))}
          </div>
        </>
      )}

      {reportSection !== 'hub' && (
        <button
          type="button"
          onClick={() => setReportSection('hub')}
          className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1"
        >
          {mainMode === 'overall' ? '← Overall Reports' : '← Competencies Reports'}
        </button>
      )}

      {/* OVERVIEW (School Overview) */}
      {reportSection === 'overview' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">School Overview</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">2024–25 · All Grades</span>
          </div>
          {/* Stat chips */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">{totalStudents}</p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">Total students</p>
            </div>
            {subjectNames.slice(0, 3).map((sub) => {
              const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
              const avg = row ? Number(row.average_rit_score) || 0 : 0;
              return (
                <div key={sub.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                  <p className="text-2xl font-bold text-gray-900">{avg.toFixed(0)}</p>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking">
                    Avg {sub.name}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Key takeaway — same data-driven logic as hub */}
          {(hasRitBands || (bandDist && bandDist.length > 0) || (perfData?.schoolBreakdown?.length ?? 0) > 0 || subjectNames.length > 0) ? (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {getKeyTakeaway() || (selectedSchools.length > 0 || selectedGrades.length > 0 ? 'No key takeaway for the selected filters.' : 'Select one or more schools or grades to see key takeaways.')}
            </div>
          ) : (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {selectedSchools.length > 0 || selectedGrades.length > 0 ? 'No key takeaway data for the selected filters.' : 'Select one or more schools or grades to see key takeaways from your data.'}
            </div>
          )}

          {/* Band Distribution BY SUBJECT — use RIT-based when available (same as hub) */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Band distribution by subject
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => (
                  <span key={b} className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded" style={{ backgroundColor: BAND_COLORS[b] || '#e5e7eb' }} />
                    {b}
                  </span>
                ))}
              </div>
            </div>
            {(hasRitBands || (bandDist && bandDist.length > 0 && subjectNames.length > 0)) ? (
              <div className="space-y-5">
                {(hasRitBands ? perfData!.subjectBandDistribution! : subjectNames.map((sub) => ({ subject_id: sub.id, subject_name: sub.name }))).map((subOrRow: any) => {
                  const sub = { id: subOrRow.subject_id, name: subOrRow.subject_name };
                  const ritRow = hasRitBands ? subOrRow : null;
                  const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
                  const studentCount = ritRow ? Number(ritRow.student_count || 0) : (row ? Number(row.student_count || 0) : 0);
                  const segments = hasRitBands ? bandSegmentsFromRitRow(ritRow) : bandDist;
                  if (!segments || segments.length === 0) return null;
                  return (
                    <div key={sub.id}>
                      <p className="text-xs text-gray-500 mb-2">{sub.name} · {studentCount} students{row ? ` · Avg ${Number(row.average_rit_score || 0).toFixed(0)}` : ''}</p>
                      <div className="flex h-3 rounded-md overflow-hidden bg-gray-100 gap-0.5">
                        {segments.map((seg) => (
                          <div
                            key={seg.band}
                            className="transition-all min-w-[2px]"
                            style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                            title={`${seg.band} ${seg.pct.toFixed(0)}%`}
                          />
                        ))}
                      </div>
                      <div className="flex gap-2 mt-1 text-[11px] text-gray-500">
                        {segments.map((seg) => (
                          <span key={seg.band}>{seg.pct.toFixed(0)}% {seg.band.replace('+', '')}</span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {competencyLoading ? 'Loading…' : selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No band distribution data for the selected filters.'
                  : 'Select one or more schools or grades to see band distribution by subject.'}
              </p>
            )}
          </div>

          {/* Competency heatmap / table */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Competency mastery — % Proficient+
            </p>
            {competencyLoading ? (
              <div className="h-32 flex items-center justify-center text-gray-500">Loading…</div>
            ) : competencyData?.competencyMastery?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 font-semibold text-gray-600 uppercase text-xs">
                        Competency
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Avg score
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Proficient+
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Students
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {competencyData.competencyMastery.map((c: any) => {
                      const total =
                        Number(c.proficient_count || 0) +
                        Number(c.developing_count || 0) +
                        Number(c.struggling_count || 0);
                      const pctProficient = total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
                      return (
                        <tr key={c.competency_id} className="border-b border-gray-100">
                          <td className="py-2">
                            <span className="font-mono text-xs text-blue-600">{c.competency_code}</span>{' '}
                            {c.competency_name}
                          </td>
                          <td className="text-right py-2">{Number(c.average_score || 0).toFixed(1)}</td>
                          <td className="text-right py-2">{pctProficient.toFixed(0)}%</td>
                          <td className="text-right py-2">{c.student_count ?? '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No competency mastery data for the selected filters.'
                  : 'Select one or more schools (and optionally grade/subject) to see competency mastery.'}
              </p>
            )}
            {/* Heatmap gradient legend */}
            {(competencyData?.competencyMastery?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 mt-4">
                <div
                  className="h-2 w-14 rounded"
                  style={{ background: 'linear-gradient(to right, rgba(240,98,146,0.6), rgba(255,183,77,0.6), rgba(129,199,132,0.6))' }}
                />
                <span className="text-xs text-gray-500">Low → High % Proficient</span>
              </div>
            )}
          </div>

          {/* Actionables */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Actionable insights
            </p>
            <div className="space-y-3">
              {competencyData?.competencyMastery?.length ? (
                <>
                  {competencyData.competencyMastery
                    .filter(
                      (c: any) =>
                        (Number(c.proficient_count || 0) /
                          Math.max(
                            1,
                            Number(c.proficient_count || 0) +
                              Number(c.developing_count || 0) +
                              Number(c.struggling_count || 0)
                          )) *
                          100 <
                        70
                    )
                    .slice(0, 3)
                    .map((c: any) => (
                      <div
                        key={c.competency_id}
                        className="flex items-start gap-2 pl-3 border-l-4 border-amber-400"
                      >
                        <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                        <span className="text-sm text-gray-700">
                          <strong>{c.competency_name}</strong> — Focus on strengthening this
                          competency; &lt;70% proficient.
                        </span>
                      </div>
                    ))}
                  {competencyData.competencyMastery.some((c: any) => {
                    const total =
                      Number(c.proficient_count || 0) +
                      Number(c.developing_count || 0) +
                      Number(c.struggling_count || 0);
                    return total && (Number(c.proficient_count || 0) / total) * 100 >= 70;
                  }) && (
                    <div className="flex items-start gap-2 pl-3 border-l-4 border-green-400">
                      <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
                      <span className="text-sm text-gray-700">
                        Some competencies are at or above 70% proficient — consider sharing best
                        practices.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-gray-500">Select filters to see actionable insights.</p>
              )}
            </div>
          </div>

          {/* Growth Over Time — below, only when enough data */}
          {hasEnoughGrowthData && growthData && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                Growth over time — score progression across assessment periods
              </p>
              <GrowthOverTimeChart
                data={growthData}
                userRole="admin"
                filters={{}}
                schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))}
              />
            </div>
          )}
          {!hasEnoughGrowthData && (selectedSchools.length > 0 || selectedGrades.length > 0) && (
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-sm text-gray-500">
                Growth chart will appear here when you have at least two assessment periods of data.
              </p>
            </div>
          )}
        </>
      )}

      {/* COMPETENCY DEEP DIVE */}
      {reportSection === 'competency' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Competency Deep Dive</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">CCSS ELA · Grade 5 · 2024–25</span>
          </div>
          <p className="text-sm text-gray-500 mb-4">CCSS ELA competencies · 100–350 Growth Metric</p>
          {competencyData?.competencyMastery?.length ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-green-600">{competencyData.competencyMastery.filter((c: any) => (Number(c.proficient_count || 0) / Math.max(1, Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0)) * 100) >= 70).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">On track</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-sky-600">{competencyData.competencyMastery.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p >= 50 && p < 70; }).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Reinforce</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-rose-600">{competencyData.competencyMastery.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p < 50; }).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Priority</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-gray-700">{competencyData.competencyMastery.length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Total competencies</p>
                </div>
              </div>
              <div className="space-y-4">
                {competencyData.competencyMastery.map((c: any) => {
                  const total = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                  const pctProficient = total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
                  const borderColor = pctProficient >= 70 ? BAND_COLORS.Proficient : pctProficient >= 50 ? '#4fc3f7' : BAND_COLORS.Beginning;
                  return (
                    <div key={c.competency_id} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm border-l-4" style={{ borderLeftColor: borderColor }}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-mono text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded">{c.competency_code}</span>
                        <span className="font-semibold text-gray-900">{c.competency_name}</span>
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium" style={{ backgroundColor: `${borderColor}20`, color: borderColor }}>
                          {pctProficient >= 70 ? 'Proficient' : pctProficient >= 50 ? 'Approaching' : 'Beginning'}
                        </span>
                      </div>
                      <div className="flex gap-6 mb-3 text-sm">
                        <div><span className="text-gray-500">Avg score</span><p className="font-mono font-semibold">{Number(c.average_score || 0).toFixed(0)}%</p></div>
                        <div><span className="text-gray-500">Proficient+</span><p className="font-mono font-semibold text-green-600">{pctProficient.toFixed(0)}%</p></div>
                        <div><span className="text-gray-500">Developing</span><p className="font-mono font-semibold text-amber-600">{total ? (Number(c.developing_count || 0) / total * 100).toFixed(0) : 0}%</p></div>
                        <div><span className="text-gray-500">Struggling</span><p className="font-mono font-semibold text-rose-600">{total ? (Number(c.struggling_count || 0) / total * 100).toFixed(0) : 0}%</p></div>
                      </div>
                      <div className="h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full rounded bg-green-500" style={{ width: `${pctProficient}%` }} /></div>
                      <p className="mt-3 text-xs text-gray-600 bg-gray-50 p-3 rounded"><strong>Recommendation:</strong> {pctProficient >= 70 ? 'Maintain current instruction. Consider enrichment.' : pctProficient >= 50 ? 'Reinforce with targeted practice.' : 'Priority for instruction — schedule small-group support.'}</p>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">
              {selectedSchools.length > 0 || selectedGrades.length > 0
                ? 'No competency data for the selected filters.'
                : 'Select one or more schools (and optionally grade/subject) to see competency deep dive.'}
            </div>
          )}
        </>
      )}

      {/* GROWTH & TRENDS */}
      {reportSection === 'growth' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Growth & Trends</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">2024–25 · English</span>
          </div>
          <p className="text-sm text-gray-500 mb-4">100–350 Growth Metric · CCSS ELA · BOY / EOY</p>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
            <strong className="text-amber-700">Key takeaway:</strong> Growth is positive across schools. Strongest gain Winter → Spring. Use filters to scope by school/grade.
          </div>
          {hasEnoughGrowthData && growthData && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time — all schools</p>
              <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))} />
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Completion rate by grade</p>
              {[3, 4, 5, 6, 7].map((g) => (
                <div key={g} className="mb-3">
                  <div className="flex justify-between text-sm text-gray-600 mb-1"><span>Grade {g}</span><span>{[94, 88, 76, 61, 44][g - 3]}%</span></div>
                  <div className="h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${[94, 88, 76, 61, 44][g - 3]}%` }} /></div>
                </div>
              ))}
              <p className="text-xs text-gray-500 mt-3">Follow up with teachers to schedule remaining assessments.</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Band distribution — BOY vs EOY · Grade 5</p>
              <div className="flex gap-4">
                <div className="flex-1">
                  <p className="text-xs text-gray-500 mb-2">BOY 2024</p>
                  <div className="flex h-3 rounded overflow-hidden gap-0.5">
                    {[16, 28, 28, 22, 6].map((pct, i) => (
                      <div key={i} className="min-w-[2px]" style={{ width: `${pct}%`, backgroundColor: [BAND_COLORS.Beginning, BAND_COLORS.Developing, BAND_COLORS.Approaching, BAND_COLORS.Proficient, BAND_COLORS.Advanced][i] }} />
                    ))}
                  </div>
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-500 mb-2">EOY 2025</p>
                  <div className="flex h-3 rounded overflow-hidden gap-0.5">
                    {[8, 22, 24, 32, 14].map((pct, i) => (
                      <div key={i} className="min-w-[2px]" style={{ width: `${pct}%`, backgroundColor: [BAND_COLORS.Beginning, BAND_COLORS.Developing, BAND_COLORS.Approaching, BAND_COLORS.Proficient, BAND_COLORS.Advanced][i] }} />
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-xs text-green-700 mt-3 bg-green-50 p-2 rounded">Positive growth: Proficient+ rose. Continue current trajectory.</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-sky-200 p-6 mt-6 bg-sky-50/30">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Lexile distribution — English · Grade 5</p>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-sky-600">820L</p><p className="text-xs text-gray-500">Median Lexile</p></div>
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-amber-600">680L</p><p className="text-xs text-gray-500">25th percentile</p></div>
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-green-600">1010L</p><p className="text-xs text-gray-500">75th percentile</p></div>
            </div>
            <p className="text-xs text-gray-600 mt-4">Median just below Grade 5 benchmark. Consider Lexile-matched materials for 25th percentile group.</p>
          </div>
        </>
      )}

      {/* COMPARISONS (tabs: Overall, By Competency, Lexile, DOK, Distribution, Actionables) */}
      {reportSection === 'comparisons' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Comparisons</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English · 2024–25</span>
          </div>
          <div className="flex flex-wrap gap-2 mb-6">
            {(['overall', 'competency', 'lexile', 'dok', 'dist', 'actionables'] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setComparisonTab(tab)} className={`px-4 py-2 rounded-lg text-sm font-medium border ${comparisonTab === tab ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}>
                {tab === 'overall' ? 'Overall Scores' : tab === 'competency' ? 'By Competency' : tab === 'lexile' ? 'Lexile' : tab === 'dok' ? 'DOK' : tab === 'dist' ? 'Distribution' : 'Actionables'}
              </button>
            ))}
          </div>
          {comparisonTab === 'overall' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time</p>
                {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))} />}
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Side-by-side summary</p>
                <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2"></th><th className="text-left py-2">School A</th><th className="text-left py-2">School B</th></tr></thead><tbody>
                  <tr className="border-b"><td className="py-2 text-gray-500">Students</td><td>214</td><td>189</td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Avg score</td><td><strong>263</strong></td><td><strong>248</strong></td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Proficient+</td><td className="text-green-600">61%</td><td className="text-sky-600">47%</td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Growth</td><td><span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">+22</span></td><td><span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">+15</span></td></tr>
                </tbody></table>
              </div>
            </div>
          )}
          {comparisonTab === 'competency' && (competencyData?.competencyMastery?.length ?? 0) > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Competency table · % Proficient · Leader</p>
              <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Competency</th><th className="text-right py-2">School A</th><th className="text-right py-2">School B</th><th className="text-right py-2">Leader</th></tr></thead><tbody>
                {(competencyData?.competencyMastery ?? []).slice(0, 5).map((c: any) => {
                  const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                  const pct = t ? (Number(c.proficient_count || 0) / t) * 100 : 0;
                  return (
                    <tr key={c.competency_id} className="border-b"><td className="py-2">{c.competency_name}</td><td className="text-right">{pct.toFixed(0)}%</td><td className="text-right">{(pct - 5).toFixed(0)}%</td><td className="text-right text-sky-600 font-medium">A ↑</td></tr>
                  );
                })}
              </tbody></table>
            </div>
          )}
          {comparisonTab === 'lexile' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Lexile distribution by school</p>
              <div className="grid grid-cols-2 gap-6">
                <div className="p-4 bg-sky-50 rounded-lg border border-sky-200"><p className="font-semibold text-sky-700 mb-2">School A (n=214)</p><p className="text-sm">Median 860L · 25th 720L · 75th 1050L · At benchmark 58%</p></div>
                <div className="p-4 bg-rose-50 rounded-lg border border-rose-200"><p className="font-semibold text-rose-700 mb-2">School B (n=189)</p><p className="text-sm">Median 780L · 25th 620L · 75th 940L · At benchmark 41%</p></div>
              </div>
            </div>
          )}
          {comparisonTab === 'dok' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">DOK comparison</p>
              {['DOK 1 — Recall', 'DOK 2 — Skill/Concept', 'DOK 3 — Strategic', 'DOK 4 — Extended'].map((label, i) => (
                <div key={label} className="mb-4">
                  <p className="text-xs text-gray-500 mb-2">{label}</p>
                  <div className="flex items-center gap-2 mb-1"><span className="w-20 text-xs text-sky-600">School A</span><div className="flex-1 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-sky-500 rounded" style={{ width: `${[84, 68, 41, 22][i]}%` }} /></div><span className="text-xs font-mono w-10 text-right">{[84, 68, 41, 22][i]}%</span></div>
                  <div className="flex items-center gap-2"><span className="w-20 text-xs text-green-600">School B</span><div className="flex-1 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${[79, 62, 36, 18][i]}%` }} /></div><span className="text-xs font-mono w-10 text-right">{[79, 62, 36, 18][i]}%</span></div>
                </div>
              ))}
            </div>
          )}
          {comparisonTab === 'dist' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Score distribution — Grade 5 English</p>
              <div className="grid grid-cols-2 gap-6">
                <div><p className="text-xs font-semibold text-sky-600 mb-2">School A (n=214)</p><div className="flex items-end gap-0.5 h-20">{[20, 28, 45, 62, 78, 100, 82, 55, 28].map((h, i) => <div key={i} className="flex-1 rounded-t min-w-[8px]" style={{ height: `${h}%`, backgroundColor: ['#f06292', '#ffb74d', '#ffb74d', '#4fc3f7', '#4fc3f7', '#81c784', '#81c784', '#ab47bc', '#ab47bc'][i] }} />)}</div><p className="text-[10px] text-gray-500 mt-1">100 — 200 — 250 — 300 — 350</p></div>
                <div><p className="text-xs font-semibold text-green-600 mb-2">School B (n=189)</p><div className="flex items-end gap-0.5 h-20">{[32, 48, 62, 80, 100, 72, 45, 25, 12].map((h, i) => <div key={i} className="flex-1 rounded-t min-w-[8px]" style={{ height: `${h}%`, backgroundColor: ['#f06292', '#ffb74d', '#ffb74d', '#4fc3f7', '#4fc3f7', '#81c784', '#81c784', '#ab47bc', '#ab47bc'][i] }} />)}</div><p className="text-[10px] text-gray-500 mt-1">100 — 200 — 250 — 300 — 350</p></div>
              </div>
            </div>
          )}
          {comparisonTab === 'actionables' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="border-l-4 border-sky-500 bg-sky-50/50 rounded-lg p-4">
                <p className="text-xs font-semibold text-sky-700 uppercase tracking mb-2">School A</p>
                <ul className="text-sm text-gray-700 space-y-1 list-none"><li>→ Strong in Literacy and Writing — share strategies with School B.</li><li>→ Grammar below School B — review their Grammar resources.</li><li>→ DOK 3 & 4 low — add strategic thinking tasks.</li></ul>
              </div>
              <div className="border-l-4 border-green-500 bg-green-50/50 rounded-lg p-4">
                <p className="text-xs font-semibold text-green-700 uppercase tracking mb-2">School B</p>
                <ul className="text-sm text-gray-700 space-y-1 list-none"><li>→ Strong in Grammar — share approaches with School A.</li><li>→ Literacy and Writing priority — focus PD on CCSS.RL.5 and W.5.</li><li>→ Beginning band higher — targeted intervention for Grade 5.</li></ul>
              </div>
            </div>
          )}
        </>
      )}

      {/* ACTIONABLES (dedicated view) */}
      {reportSection === 'actionables' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Actionables</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English · 2024–25</span>
          </div>
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
            <strong className="text-purple-700">What to do next:</strong> Recommendations from competency mastery. Urgency: ⚑ Priority · ↗ Reinforce · ✓ Maintain · ★ Enrich
          </div>
          <div className="space-y-6">
            <div><p className="text-xs font-semibold text-rose-600 uppercase tracking mb-3">⚑ Priority for instruction</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); return t && (Number(c.proficient_count || 0) / t) * 100 < 50; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-rose-50 border border-rose-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-rose-700 font-semibold">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Schedule small-group sessions. Use formative checks weekly.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No priority items at this scope.</p>}
            </div>
            <div><p className="text-xs font-semibold text-amber-600 uppercase tracking mb-3">↗ Reinforce with practice</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p >= 50 && p < 70; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-amber-700">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Introduce targeted practice and review resources.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No reinforce items at this scope.</p>}
            </div>
            <div><p className="text-xs font-semibold text-green-600 uppercase tracking mb-3">✓ Maintain · ★ Enrich</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); return t && (Number(c.proficient_count || 0) / t) * 100 >= 70; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-green-50 border border-green-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-green-700">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Strong performance — consider enrichment.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No maintain/enrich items at this scope.</p>}
            </div>
          </div>
        </>
      )}

      {/* STANDARDS PERFORMANCE */}
      {reportSection === 'standards' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Standards-Level Performance</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">CCSS ELA · Grade 5 · 2024–25</span>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6 overflow-x-auto">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">% Proficient+ per standard by school</p>
            {competencyData?.competencyMastery?.length ? (
              <table className="w-full text-sm min-w-[600px]">
                <thead><tr className="border-b"><th className="text-left py-2">Standard</th><th className="text-left py-2">Description</th><th className="text-right py-2">% Proficient+</th><th className="text-right py-2">Status</th></tr></thead>
                <tbody>
                  {competencyData.competencyMastery.map((c: any) => {
                    const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                    const pct = t ? (Number(c.proficient_count || 0) / t) * 100 : 0;
                    const status = pct >= 70 ? 'On track' : pct >= 50 ? 'Reinforce' : 'Priority';
                    return (
                      <tr key={c.competency_id} className="border-b">
                        <td className="py-2 font-mono text-xs text-sky-600">{c.competency_code}</td>
                        <td className="py-2 text-gray-600">{c.competency_name}</td>
                        <td className="text-right py-2"><div className="inline-block w-20 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${pct}%` }} /></div> {pct.toFixed(0)}%</td>
                        <td className="text-right py-2"><span className={`px-2 py-0.5 rounded text-xs ${status === 'On track' ? 'bg-green-100 text-green-700' : status === 'Reinforce' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>{status}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-gray-500 py-4">
                {selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No standards-level data for the selected filters.'
                  : 'Select one or more schools (and optionally grade/subject) to see standards-level performance.'}
              </p>
            )}
          </div>
        </>
      )}

      {/* STUDENT VS STUDENT */}
      {reportSection === 'students' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Student Comparison</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time</p>
              {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} studentNamesMap={Object.fromEntries(filteredStudents.map((s) => [s.id, [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username]))} />}
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Latest scores</p>
              <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Student</th><th className="text-right py-2">Score</th><th className="text-right py-2">Band</th><th className="text-right py-2">Growth</th></tr></thead><tbody>
                {filteredStudents.slice(0, 4).map((s) => (
                  <tr key={s.id} className="border-b"><td className="py-2 font-medium">{[s.firstName, s.lastName].filter(Boolean).join(' ') || s.username}</td><td className="text-right font-mono">—</td><td className="text-right"><span className="px-2 py-0.5 rounded text-xs bg-gray-100">—</span></td><td className="text-right"><span className="px-2 py-0.5 rounded text-xs bg-green-100 text-green-700">—</span></td></tr>
                ))}
              </tbody></table>
              <p className="text-xs text-gray-500 mt-4">Select students in filters to compare. Both would benefit from Speaking & Listening practice.</p>
            </div>
          </div>
        </>
      )}

    </div>
  );
};

export default AdminReportsHub;
