import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI, gradesAPI, subjectsAPI } from '../services/api';

type ActiveDropdown = 'regions' | 'schools' | 'grades' | 'subjects' | null;

const MultiSelect: React.FC<{
  dropdownKey: Exclude<ActiveDropdown, null>;
  activeDropdown: ActiveDropdown;
  setActiveDropdown: React.Dispatch<React.SetStateAction<ActiveDropdown>>;
  label: string;
  options: { id: number; name: string }[];
  selected: number[];
  onChange: (ids: number[]) => void;
}> = ({ dropdownKey, activeDropdown, setActiveDropdown, label, options, selected, onChange }) => {
  const open = activeDropdown === dropdownKey;
  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  };
  return (
    <div
      className="relative"
      onMouseEnter={() => setActiveDropdown(dropdownKey)}
      onMouseLeave={() => setActiveDropdown(null)}
    >
      <button
        type="button"
        onClick={() => setActiveDropdown((cur) => (cur === dropdownKey ? null : dropdownKey))}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
      >
        <span className="text-gray-500 mr-2">{label}</span>
        <span className="text-gray-900">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      <div
        className={[
          'absolute z-40 mt-1 w-full rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
          'origin-top transition-all duration-150 ease-out',
          open ? 'pointer-events-auto opacity-100 scale-100' : 'pointer-events-none opacity-0 scale-95',
          'max-h-52 overflow-auto'
        ].join(' ')}
      >
        {options.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
            <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
            {o.name}
          </label>
        ))}
        {!options.length && <div className="text-xs text-gray-500">No options</div>}
      </div>
    </div>
  );
};

/** Parses `dd-mm-yyyy` to `yyyy-mm-dd` or null if invalid. */
function parseDdMmYyyy(s: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const SuperintendentTeachersPage: React.FC = () => {
  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [fromDdMmYyyy, setFromDdMmYyyy] = useState('');
  const [toDdMmYyyy, setToDdMmYyyy] = useState('');
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdown>(null);

  /** Placeholder until a teachers overview API is wired; CSV exports when this has rows. */
  const teacherRows: Array<{ name: string; school: string; region: string; grade: string; subject: string }> = [];

  useEffect(() => {
    const loadOpts = async () => {
      try {
        const [reg, sch, gr, sub] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools(),
          gradesAPI.getActive().catch(() => []),
          subjectsAPI.getAll().catch(() => [])
        ]);
        setRegions(Array.isArray(reg?.regions) ? reg.regions : []);
        setSchools(Array.isArray(sch?.schools) ? sch.schools : []);
        setGrades(Array.isArray(gr) ? gr : []);
        setSubjects(Array.isArray(sub) ? sub : []);
      } catch {
        /* ignore */
      }
    };
    loadOpts();
  }, []);

  const regionOptions = useMemo(
    () => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || r.region_name || `Region ${r.id}` })),
    [regions]
  );

  const schoolOptions = useMemo(() => {
    return schools
      .filter((s) => !regionIds.length || regionIds.includes(Number(s.region_id || s.regionId)))
      .map((s) => ({ id: Number(s.id), name: s.name || s.school_name || `School ${s.id}` }));
  }, [schools, regionIds]);

  const gradeOptions = useMemo(
    () => grades.map((g) => ({ id: Number(g.id), name: g.display_name || g.name || `Grade ${g.id}` })),
    [grades]
  );

  const subjectOptions = useMemo(
    () => subjects.map((s) => ({ id: Number(s.id), name: s.name || `Subject ${s.id}` })),
    [subjects]
  );

  const fromIso = fromDdMmYyyy.trim() ? parseDdMmYyyy(fromDdMmYyyy) : '';
  const toIso = toDdMmYyyy.trim() ? parseDdMmYyyy(toDdMmYyyy) : '';
  const fromInvalid = fromDdMmYyyy.trim() !== '' && fromIso === null;
  const toInvalid = toDdMmYyyy.trim() !== '' && toIso === null;

  const exportCsv = () => {
    if (!teacherRows.length) return;
    const cols = ['Teacher Name', 'School', 'Region', 'Grade', 'Subject'];
    const rows = teacherRows.map((r) =>
      [r.name, r.school, r.region, r.grade, r.subject].join(',')
    );
    const blob = new Blob([[cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teachers-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SuperintendentLayout
      title="Teachers"
      subtitle="Analyze and compare teacher performance across your regions with live data."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            <Download className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      }
    >
      <div className="su-surface mb-4 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Filters</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <MultiSelect
            dropdownKey="regions"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Regions"
            options={regionOptions}
            selected={regionIds}
            onChange={(ids) => {
              setRegionIds(ids);
              setSchoolIds([]);
            }}
          />
          <MultiSelect
            dropdownKey="schools"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Schools"
            options={schoolOptions}
            selected={schoolIds}
            onChange={setSchoolIds}
          />
          <MultiSelect
            dropdownKey="grades"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Grades"
            options={gradeOptions}
            selected={gradeIds}
            onChange={setGradeIds}
          />
          <MultiSelect
            dropdownKey="subjects"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Subjects"
            options={subjectOptions}
            selected={subjectIds}
            onChange={setSubjectIds}
          />
          <div className="md:col-span-2 xl:col-span-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] text-gray-500">From: dd-mm-yyyy</div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="dd-mm-yyyy"
                  className={[
                    'w-full rounded-lg border px-2 py-2 text-sm',
                    fromInvalid ? 'border-rose-400' : 'border-gray-300'
                  ].join(' ')}
                  value={fromDdMmYyyy}
                  onChange={(e) => setFromDdMmYyyy(e.target.value)}
                />
                {fromInvalid && <div className="mt-1 text-xs text-rose-600">Use format dd-mm-yyyy</div>}
              </div>
              <div>
                <div className="mb-1 text-[11px] text-gray-500">To: dd-mm-yyyy</div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="dd-mm-yyyy"
                  className={[
                    'w-full rounded-lg border px-2 py-2 text-sm',
                    toInvalid ? 'border-rose-400' : 'border-gray-300'
                  ].join(' ')}
                  value={toDdMmYyyy}
                  onChange={(e) => setToDdMmYyyy(e.target.value)}
                />
                {toInvalid && <div className="mt-1 text-xs text-rose-600">Use format dd-mm-yyyy</div>}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-8 text-center text-sm text-gray-600">
        Teacher analytics and listings will use the filters above once connected to the overview API.
      </div>
    </SuperintendentLayout>
  );
};

export default SuperintendentTeachersPage;
