import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI, geocodeAPI } from '../services/api';
import {
  Chart,
  LineController, BarController, DoughnutController,
  LineElement, BarElement, ArcElement,
  PointElement, CategoryScale, LinearScale,
  Tooltip, Filler,
} from 'chart.js';
import type { ChartConfiguration } from 'chart.js';
import type { Map as LeafletMap, Marker } from 'leaflet';

// Register only what we need — avoids bundle bloat
Chart.register(
  LineController, BarController, DoughnutController,
  LineElement, BarElement, ArcElement,
  PointElement, CategoryScale, LinearScale,
  Tooltip, Filler,
);

// ─── Types ──────────────────────────────────────────────────────────────────

type SchoolType = 'intl' | 'dom' | 'mixed';
type MapFilter  = 'all' | SchoolType;

interface SchoolPin {
  name: string;
  lat: number;
  lng: number;
  students: number;
  perf: string;
  type: SchoolType;
  typeLabel: string;
  phone: string;
}

interface SchoolRow {
  id?: number;
  name: string;
  address: string;
  phone: string;
  students: number;
  perf: string;
  perfClass: 'score-high' | 'score-mid' | 'score-low';
  lexile: string;
  type: SchoolType;
  typeLabel: string;
}

// ─── Static data ─────────────────────────────────────────────────────────────

const SCHOOL_PINS: SchoolPin[] = [
  { name: 'Ajyal Althoraya (Ajyal International)', lat: 24.7585267, lng: 46.7773762, students: 32, perf: '95%', type: 'intl',  typeLabel: 'International', phone: '+966 50 196 1908' },
  { name: 'Al Alameen Intl (Al-Kawthar)',          lat: 24.686085,  lng: 46.7254527, students: 28, perf: '91%', type: 'dom',   typeLabel: 'Domestic',      phone: '+966 50 901 6296' },
  { name: 'Khawarizmi Private Schools',            lat: 24.8017476, lng: 46.6842841, students: 25, perf: '89%', type: 'intl',  typeLabel: 'International', phone: '+966 9200 22896' },
  { name: 'Manarat Al Riyadh (Maatri Riyadha)',    lat: 24.7885125, lng: 46.7205156, students: 21, perf: '84%', type: 'mixed', typeLabel: "Dom. & Int'l",  phone: '+966 11 466 3131' },
  { name: 'SaveFast Training (Riyadh Training)',   lat: 24.6653463, lng: 46.6986577, students: 18, perf: '79%', type: 'dom',   typeLabel: 'Domestic',      phone: '+966 11 276 1171' },
];

const PIN_COLORS: Record<SchoolType, string> = {
  intl:  '#0e7f5a',
  dom:   '#1a6fd4',
  mixed: '#b45309',
};

const SCHOOL_ROWS: SchoolRow[] = [
  { id: 1, name: 'Ajyal International',    address: '7 Prince Naif Rd, Al-Madinah', phone: '+966 580661498',   students: 32, perf: '95%', perfClass: 'score-high', lexile: '820L', type: 'intl',  typeLabel: 'International' },
  { id: 2, name: 'Al-Kawthar Islamic',     address: 'Al-Atheel, Saudi Arabia',       phone: '+966 563704771',   students: 28, perf: '91%', perfClass: 'score-high', lexile: '790L', type: 'dom',   typeLabel: 'Domestic'      },
  { id: 3, name: 'Khawarizmi Islamic School', address: 'An Nada, Riyadh 13317',     phone: '+966 9200 22896',  students: 25, perf: '89%', perfClass: 'score-high', lexile: '760L', type: 'intl',  typeLabel: 'International' },
  { id: 4, name: 'Maatri Riyadha 1',       address: 'Saudi Arabia',                  phone: '+966 8025745',     students: 21, perf: '84%', perfClass: 'score-mid',  lexile: '710L', type: 'mixed', typeLabel: "Dom. & Int'l"  },
  { id: 5, name: 'Maatri Riyadha 2',       address: 'Saudi Arabia',                  phone: '+966 8025745',     students: 19, perf: '81%', perfClass: 'score-mid',  lexile: '690L', type: 'intl',  typeLabel: 'International' },
  { id: 6, name: 'Riyadh Training',        address: 'King Fahd Rd, Riyadh',          phone: '+966 11 276 1171', students: 18, perf: '79%', perfClass: 'score-mid',  lexile: '650L', type: 'dom',   typeLabel: 'Domestic'      },
  { id: 7, name: 'Test School East Region', address: 'East region address',          phone: '+966 8025745',     students: 15, perf: '72%', perfClass: 'score-low',  lexile: '600L', type: 'intl',  typeLabel: 'International' },
];

// ─── Sub-components ──────────────────────────────────────────────────────────

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  school: SchoolPin | null;
}

// Map card — Leaflet initialised in useEffect
function MapCard({
  pins,
  legendItems,
}: {
  pins: SchoolPin[];
  legendItems: Array<{ label: string; color: string }>;
}) {
  const mapRef      = useRef<HTMLDivElement>(null);
  const leafletMap  = useRef<LeafletMap | null>(null);
  const markersRef  = useRef<(Marker & { schoolData: SchoolPin })[]>([]);
  const polygonRef  = useRef<any>(null);
  const leafletRef  = useRef<any>(null);
  const [filter, setFilter]     = useState<MapFilter>('all');
  const [pinCount, setPinCount] = useState(pins.length);
  const [tt, setTt]             = useState<TooltipState>({ visible: false, x: 0, y: 0, school: null });

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;

    // Delay map initialization slightly so the container has its final size
    const timer = setTimeout(() => {
      import('leaflet').then((L) => {
        if (!mapRef.current) return;
        leafletRef.current = L;

        const map = L.map(mapRef.current, {
          zoomControl: true,
          scrollWheelZoom: false,
          attributionControl: false,
        }).setView([24.730, 46.720], 12);

        // Free tile source (no API key): CARTO Positron (greyscale)
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          maxZoom: 19,
        }).addTo(map);

        // Clear any previous markers
        markersRef.current.forEach((m) => {
          try {
            m.removeFrom(map);
          } catch {
            // ignore
          }
        });
        markersRef.current = [];

        const bounds: any[] = [];

        // Add markers for schools
        pins.forEach((s) => {
          const c = PIN_COLORS[s.type];
          const icon = L.divIcon({
            html: `<div style="width:14px;height:14px;border-radius:50%;background:${c};border:2.5px solid white;box-shadow:0 2px 6px rgba(0,0,0,.18);cursor:pointer;"></div>`,
            className: '',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          });

          const marker = L.marker([s.lat, s.lng], { icon }).addTo(map) as Marker & {
            schoolData: SchoolPin;
          };
          marker.schoolData = s;

          marker.on('mouseover', () => {
            setTt({ visible: true, x: 0, y: 0, school: s });
          });
          marker.on('mousemove', (e: any) => {
            const rect = mapRef.current!.getBoundingClientRect();
            const x = e.originalEvent.clientX - rect.left;
            const y = e.originalEvent.clientY - rect.top;
            setTt((prev) => ({ ...prev, visible: true, x, y }));
          });
          marker.on('mouseout', () => setTt({ visible: false, x: 0, y: 0, school: null }));

          markersRef.current.push(marker);
          bounds.push([s.lat, s.lng]);
        });

        // Region outline intentionally disabled per request.
        if (polygonRef.current) {
          polygonRef.current.removeFrom(map);
          polygonRef.current = null;
        }

        // Fit to markers
        if (bounds.length > 0) {
          const latLngBounds = L.latLngBounds(bounds as any);
          map.fitBounds(latLngBounds, { padding: [30, 30] });
        }

        // Ensure tiles fill the container
        map.whenReady(() => {
          setTimeout(() => {
            map.invalidateSize();
          }, 0);
        });

        // Fix map when window is resized
        const handleResize = () => {
          map.invalidateSize();
        };
        window.addEventListener('resize', handleResize);

        leafletMap.current = map;
        (map as any)._handleResize = handleResize;
      });
    }, 350);

    return () => {
      clearTimeout(timer);
      if (leafletMap.current) {
        const anyMap = leafletMap.current as any;
        if (anyMap._handleResize) {
          window.removeEventListener('resize', anyMap._handleResize);
        }
        if (polygonRef.current) {
          polygonRef.current.removeFrom(leafletMap.current);
          polygonRef.current = null;
        }
        leafletMap.current.remove();
      }
      leafletMap.current = null;
      markersRef.current = [];
      leafletRef.current = null;
    };
  }, [pins]);

  // Apply filter whenever it changes
  useEffect(() => {
    if (!leafletMap.current) return;
    let count = 0;
    markersRef.current.forEach((m) => {
      if (filter === 'all' || m.schoolData.type === filter) {
        m.addTo(leafletMap.current!);
        count++;
      } else {
        m.removeFrom(leafletMap.current!);
      }
    });
    setPinCount(count);
  }, [filter]);

  // Tooltip position helper
  const ttLeft = tt.x + 190 > (mapRef.current?.offsetWidth ?? 600) ? tt.x - 195 : tt.x + 14;
  const ttTop  = Math.max(0, tt.y - 50);

  const chips: { id: MapFilter; label: string }[] = [
    { id: 'all',   label: 'All' },
    { id: 'intl',  label: 'International' },
    { id: 'dom',   label: 'Domestic' },
    { id: 'mixed', label: 'Mixed' },
  ];

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          <div className="card-dot" style={{ background: 'var(--accent)' }} />
          School locations — East Region
          <span className="card-badge cb-green">{pins.length} schools · East Region</span>
        </div>
        <div className="card-actions">
          {chips.map((c) => (
            <div
              key={c.id}
              className={`c-chip${filter === c.id ? ' active' : ''}`}
              onClick={() => setFilter(c.id)}
            >
              {c.label}
            </div>
          ))}
        </div>
      </div>

      <div className="map-wrap">
        <div ref={mapRef} id="map" />

        {/* Hover tooltip */}
        {tt.visible && tt.school && (
          <div className="map-tt" style={{ display: 'block', left: ttLeft, top: ttTop }}>
            <div className="tt-name">{tt.school.name}</div>
            <div className="tt-row"><span>Students</span><span className="tt-val">{tt.school.students} students</span></div>
            <div className="tt-row"><span>Performance</span><span className="tt-val">{tt.school.perf}</span></div>
            <div className="tt-row"><span>Type</span><span className="tt-val">{tt.school.typeLabel}</span></div>
            <div className="tt-row"><span>Phone</span><span className="tt-val" style={{ fontSize: 10 }}>{tt.school.phone}</span></div>
          </div>
        )}

        {/* Legend */}
        <div className="map-lgnd">
          <div className="map-lgnd-lbl">School type</div>
          {(legendItems.length
            ? legendItems
            : Array.from(
                new Map(
                  pins.map((p) => [
                    p.typeLabel,
                    { label: p.typeLabel, color: PIN_COLORS[p.type] },
                  ])
                ).values()
              )
          ).map((l) => (
            <div key={l.label} className="mli">
              <div className="mld" style={{ background: l.color }} />
              {l.label}
            </div>
          ))}
        </div>

        {/* Counter */}
        <div className="map-counter"><span>{pinCount}</span> schools shown</div>
      </div>
    </div>
  );
}

// Growth line chart
function GrowthChart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef  = useRef<Chart | null>(null);
  const [, setLoading] = useState(true);
  const [series, setSeries] = useState<
    { label?: string; assessmentPeriod?: string; year?: number; averageRITScore?: number; studentCount?: number }[]
  >([]);

  // Fetch live regional growth data
  useEffect(() => {
    let cancelled = false;

    const loadGrowth = async () => {
      try {
        setLoading(true);
        const res = await regionsAPI.getMyRegionGrowthData({});
        if (cancelled) return;
        const incoming = Array.isArray(res?.series) ? res.series : [];
        // Oldest first by year and assessment period order
        const ordered = [...incoming].sort((a: any, b: any) => {
          const ya = Number(a.year) || 0;
          const yb = Number(b.year) || 0;
          if (ya !== yb) return ya - yb;
          const order = (p: string | undefined) =>
            p === 'BOY' ? 1 : p === 'MOY' ? 2 : p === 'EOY' ? 3 : 4;
          return order(a.assessmentPeriod) - order(b.assessmentPeriod);
        });
        setSeries(ordered);
      } catch (error) {
        console.error('Failed to load regional growth data:', error);
        setSeries([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadGrowth();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    // Build chart data from live series; fall back to static demo if empty
    let labels: string[] = [];
    let enrolledData: number[] = [];
    let activeData: number[] = [];
    let avgPerfData: number[] = [];

    if (series.length > 0) {
      labels = series.map((s: any) => s.label || `${s.assessmentPeriod || ''} ${s.year || ''}`.trim());

      enrolledData = series.map((s: any) => Number(s.studentCount) || 0);
      // We do not currently track an "active vs enrolled" split at regional level,
      // so we mirror the enrolled trend for the Active series.
      activeData = [...enrolledData];

      avgPerfData = series.map((s: any) => {
        const rit = Number(s.averageRITScore) || 0;
        // Map typical RIT range [100, 300] to [0, 100]% and clamp
        const pct = ((rit - 100) / 200) * 100;
        const clamped = Math.max(0, Math.min(100, pct));
        return parseFloat(clamped.toFixed(1));
      });
    } else {
      labels = ['Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun','Jul'];
      enrolledData = [140,148,155,158,162,165,168,172,175,180,185,188];
      activeData   = [132,140,147,151,155,158,162,166,170,174,179,183];
      avgPerfData  = [80,81,82,82,83,83,84,84,85,85,85,85];
    }

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Enrolled',
            data: enrolledData,
            borderColor: '#0e7f5a',
            backgroundColor: 'rgba(14,127,90,0.07)',
            fill: true,
            tension: 0.4,
            pointRadius: 3.5,
            pointBackgroundColor: '#0e7f5a',
            pointBorderColor: 'white',
            pointBorderWidth: 2,
            borderWidth: 2.5,
          },
          {
            label: 'Active',
            data: activeData,
            borderColor: '#1a6fd4',
            backgroundColor: 'rgba(26,111,212,0.05)',
            fill: true,
            tension: 0.4,
            pointRadius: 3.5,
            pointBackgroundColor: '#1a6fd4',
            pointBorderColor: 'white',
            pointBorderWidth: 2,
            borderWidth: 2.5,
          },
          {
            label: 'Avg Performance',
            data: avgPerfData,
            borderColor: '#b45309',
            backgroundColor: 'transparent',
            fill: false,
            tension: 0.4,
            pointRadius: 2.5,
            pointBackgroundColor: '#b45309',
            borderWidth: 2,
            borderDash: [5, 4],
            yAxisID: 'y2',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'white',
            borderColor: '#e4e7ee',
            borderWidth: 1,
            titleColor: '#0f1623',
            bodyColor: '#7a8698',
            padding: 11,
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(0,0,0,.04)' },
            ticks: { color: '#7a8698', font: { size: 10.5, family: "'DM Sans'" } },
          },
          y: {
            grid: { color: 'rgba(0,0,0,.04)' },
            ticks: { color: '#7a8698', font: { size: 10.5 } },
            min: 0,
            max: Math.max(...enrolledData, 10) * 1.2,
          },
          y2: {
            position: 'right',
            grid: { display: false },
            ticks: { color: '#7a8698', font: { size: 10.5 } },
            min: 0,
            max: 100,
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, [series]);

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          <div className="card-dot" style={{ background: 'var(--accent)' }} />
          Student growth trend
        </div>
        <div className="card-actions">
          <div className="c-chip active">Monthly</div>
          <div className="c-chip">Quarterly</div>
          <div className="c-chip">Yearly</div>
        </div>
      </div>
      <div className="card-body">
        <div className="ch-legend">
          <div className="ch-legend-item"><div className="ch-legend-swatch" style={{ background: 'var(--accent)' }} />Enrolled</div>
          <div className="ch-legend-item"><div className="ch-legend-swatch" style={{ background: 'var(--blue)' }} />Active</div>
          <div className="ch-legend-item"><div className="ch-legend-swatch" style={{ background: 'var(--amber)', borderRadius: '50%' }} />Avg Performance %</div>
        </div>
        <div style={{ position: 'relative', height: 210 }}>
          <canvas ref={canvasRef} />
        </div>
      </div>
    </div>
  );
}

// DOK bar chart
function DokChart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef  = useRef<Chart | null>(null);
  const [levels, setLevels] = useState<
    { dokLevel: number; label: string; total: number }[]
  >([]);
  const [, setLoading] = useState(true);

  // Fetch live DOK distribution for the regional admin's region
  useEffect(() => {
    let cancelled = false;

    const loadDok = async () => {
      try {
        setLoading(true);
        const res = await regionsAPI.getMyRegionDokReport({});
        if (cancelled) return;

        const apiLevels = Array.isArray(res?.dokLevels) ? res.dokLevels : [];

        if (apiLevels.length === 0) {
          setLevels([]);
          return;
        }

        const byLevel: Record<number, number> = {};
        apiLevels.forEach((lvl: any) => {
          const key = Number(lvl.dokLevel || lvl.level);
          if (!key) return;
          const total = Number(lvl.total) || 0;
          byLevel[key] = (byLevel[key] || 0) + total;
        });

        const mapped = [
          { dokLevel: 1, label: 'Recall',            total: byLevel[1] || 0 },
          { dokLevel: 2, label: 'Skill / Concept',   total: byLevel[2] || 0 },
          { dokLevel: 3, label: 'Strategic thinking',total: byLevel[3] || 0 },
          { dokLevel: 4, label: 'Extended thinking', total: byLevel[4] || 0 },
        ];

        setLevels(mapped);
      } catch (error) {
        console.error('Failed to load regional DOK data:', error);
        setLevels([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadDok();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    const fallbackLabels = ['Recall', 'Skill', 'Strategic', 'Extended'];
    const fallbackData   = [42, 68, 55, 23];

    const chartLabels = levels.length
      ? levels.map((l) => {
          if (l.dokLevel === 2) return 'Skill';
          if (l.dokLevel === 3) return 'Strategic';
          if (l.dokLevel === 4) return 'Extended';
          return 'Recall';
        })
      : fallbackLabels;

    const chartData = levels.length
      ? levels.map((l) => l.total)
      : fallbackData;

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: chartLabels,
        datasets: [{
          data: chartData,
          backgroundColor: [
            'rgba(14,127,90,.2)',
            'rgba(14,127,90,.45)',
            'rgba(14,127,90,.72)',
            '#0e7f5a',
          ],
          borderRadius: 6,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { 
          legend: { display: false },
          tooltip: { 
            backgroundColor: 'white',
            borderColor: '#e4e7ee',
            borderWidth: 1,
            titleColor: '#0f1623',
            bodyColor: '#7a8698',
            padding: 10,
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#7a8698', font: { size: 10.5 } } },
          y: { grid: { color: 'rgba(0,0,0,.04)' }, ticks: { color: '#7a8698', font: { size: 10.5 } } },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, [levels]);

  const rows = (() => {
    if (!levels.length) {
      return [
        { label: 'Recall',            pct: 22, count: 42 },
        { label: 'Skill / Concept',   pct: 36, count: 68 },
        { label: 'Strategic thinking',pct: 29, count: 55 },
        { label: 'Extended thinking', pct: 12, count: 23 },
      ];
    }

    const totalQuestions = levels.reduce((sum, l) => sum + (l.total || 0), 0) || 1;

    return levels.map((l) => ({
      label:
        l.dokLevel === 1 ? 'Recall' :
        l.dokLevel === 2 ? 'Skill / Concept' :
        l.dokLevel === 3 ? 'Strategic thinking' :
        'Extended thinking',
      count: l.total || 0,
      pct: Math.round(((l.total || 0) / totalQuestions) * 100),
    }));
  })();

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          <div className="card-dot" style={{ background: 'var(--amber)' }} />
          DOK level distribution
        </div>
        <span className="card-badge cb-muted">188 questions</span>
      </div>
      <div className="card-body">
        <div style={{ position: 'relative', height: 160 }}>
          <canvas ref={canvasRef} />
        </div>
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 7 }}>
          {rows.map((r) => (
            <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11.5, color: 'var(--txt1)', fontWeight: 500 }}>{r.label}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 80, height: 4, background: 'var(--bg3)', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ width: `${r.pct}%`, height: '100%', background: 'var(--accent)', borderRadius: 2, opacity: r.pct < 20 ? 1 : r.pct < 30 ? 0.8 : r.pct < 35 ? 0.72 : 0.45 }} />
                </div>
                <span style={{ fontSize: 11, color: 'var(--txt0)', fontFamily: "'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace", fontWeight: 500, minWidth: 30, textAlign: 'right' }}>{r.count}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Distribution doughnut chart
function DistributionChart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef  = useRef<Chart | null>(null);
  const [buckets, setBuckets] = useState<
    { label: string; count: number; color: string }[]
  >([]);
  const [totalEnrolled, setTotalEnrolled] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadDistribution = async () => {
      try {
        // Fetch all students in the regional admin's region (no school filter)
        const pageSize = 1000;
        const first = await regionsAPI.getMyRegionStudents(1, pageSize);
        if (cancelled) return;

        const firstStudents: any[] = first.students || [];
        const totalPagesFromApi = Number(first.pagination?.totalPages || 1);

        let allStudents = firstStudents;
        if (totalPagesFromApi > 1) {
          const pagePromises: Array<Promise<any>> = [];
          for (let p = 2; p <= totalPagesFromApi; p++) {
            pagePromises.push(regionsAPI.getMyRegionStudents(p, pageSize));
          }
          const rest = await Promise.all(pagePromises);
          const restStudents = rest.flatMap((r) => r.students || []);
          allStudents = [...firstStudents, ...restStudents];
        }

        if (!allStudents.length) {
          setBuckets([]);
          setTotalEnrolled(0);
          return;
        }

        // Derive grade level for each student; fall back from grade object or display name
        const getGradeLevel = (student: any): number | null => {
          if (student.grade_level != null) return Number(student.grade_level);
          if (student.grade?.grade_level != null) return Number(student.grade.grade_level);
          const name =
            student.grade?.display_name ||
            student.grade?.name ||
            student.grade_name ||
            '';
          const match = String(name).match(/(\d+)/);
          return match ? Number(match[1]) : null;
        };

        const bucketMap: Record<string, number> = {};

        allStudents.forEach((s) => {
          const level = getGradeLevel(s);
          if (!level || Number.isNaN(level)) return;

          let label: string;
          if (level >= 1 && level <= 3) label = 'Grade 1–3';
          else if (level >= 4 && level <= 6) label = 'Grade 4–6';
          else if (level >= 7 && level <= 9) label = 'Grade 7–9';
          else label = 'Grade 10–12';

          bucketMap[label] = (bucketMap[label] || 0) + 1;
        });

        const labelsInOrder = ['Grade 1–3', 'Grade 4–6', 'Grade 7–9', 'Grade 10–12'];
        const colors = ['#0e7f5a', '#1a6fd4', '#6d28d9', '#b45309'];

        const derivedBuckets = labelsInOrder
          .map((label, idx) => ({
            label,
            count: bucketMap[label] || 0,
            color: colors[idx % colors.length],
          }))
          .filter((b) => b.count > 0);

        const total = derivedBuckets.reduce((sum, b) => sum + b.count, 0);

        setBuckets(derivedBuckets);
        setTotalEnrolled(total || null);
      } catch (error) {
        console.error('Failed to load regional student grade distribution:', error);
        setBuckets([]);
        setTotalEnrolled(null);
      }
    };

    loadDistribution();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    const hasBuckets = buckets.length > 0;
    const labels = hasBuckets
      ? buckets.map((b) => b.label)
      : ['Grade 1–3', 'Grade 4–6', 'Grade 7–9', 'Grade 10–12'];
    const data = hasBuckets
      ? buckets.map((b) => b.count)
      : [48, 55, 46, 39];
    const colors = hasBuckets
      ? buckets.map((b) => b.color)
      : ['#0e7f5a', '#1a6fd4', '#6d28d9', '#b45309'];

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderWidth: 3,
          borderColor: '#ffffff',
          hoverOffset: 8,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: { 
          legend: { display: false },
          tooltip: { 
            backgroundColor: 'white',
            borderColor: '#e4e7ee',
            borderWidth: 1,
            titleColor: '#0f1623',
            bodyColor: '#7a8698',
            padding: 10,
            callbacks: { label: (c) => ` ${c.label}: ${c.raw} students` },
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, [buckets]);

  const legendItems = (() => {
    if (!buckets.length) {
      return [
        { color: 'var(--accent)',  label: 'Grade 1–3 (48)' },
        { color: 'var(--blue)',    label: 'Grade 4–6 (55)' },
        { color: 'var(--purple)',  label: 'Grade 7–9 (46)' },
        { color: 'var(--amber)',   label: 'Grade 10–12 (39)' },
      ];
    }

    return buckets.map((b) => ({
      color: b.color,
      label: `${b.label} (${b.count})`,
    }));
  })();

    return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          <div className="card-dot" style={{ background: 'var(--blue)' }} />
          Student grade distribution
        </div>
        <span className="card-badge cb-blue">
          {totalEnrolled != null ? `${totalEnrolled} enrolled` : '188 enrolled'}
        </span>
              </div>
      <div className="card-body">
        <div className="ch-legend">
          {legendItems.map((l) => (
            <div key={l.label} className="ch-legend-item">
              <div className="ch-legend-swatch" style={{ background: l.color }} />
              {l.label}
            </div>
          ))}
        </div>
        <div style={{ position: 'relative', height: 190 }}>
          <canvas ref={canvasRef} />
      </div>
        </div>
      </div>
    );
  }

function SubjectPerformanceChart({ items }: { items: Array<{ name: string; pct: number; color: string }> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const labels = items.map((s) => s.name);
    const data = items.map((s) => s.pct);
    const colors = items.map((s) => {
      // Convert CSS var colors to fixed hex-ish fallback; Chart.js can't resolve CSS vars reliably in canvas.
      // We'll map known palette vars used in this page.
      if (s.color === 'var(--accent)') return '#0e7f5a';
      if (s.color === 'var(--blue)') return '#1a6fd4';
      if (s.color === 'var(--purple)') return '#6d28d9';
      if (s.color === 'var(--amber)') return '#b45309';
      return '#0e7f5a';
    });

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: colors,
            borderWidth: 3,
            borderColor: '#ffffff',
            hoverOffset: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '0%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'white',
            borderColor: '#e4e7ee',
            borderWidth: 1,
            titleColor: '#0f1623',
            bodyColor: '#7a8698',
            padding: 10,
            callbacks: {
              label: (c) => ` ${c.label}: ${c.raw}%`,
            },
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [items]);

  if (!items.length) return null;

  return (
    <div style={{ position: 'relative', height: 190, marginBottom: 10 }}>
      <canvas ref={canvasRef} />
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function RegionalAdminDashboard() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [kpiLoading, setKpiLoading] = useState(true);
  const [totalSchools, setTotalSchools] = useState<number | null>(null);
  const [totalStudents, setTotalStudents] = useState<number | null>(null);
  const [avgPerformancePct, setAvgPerformancePct] = useState<number | null>(null);
  const [assignmentsCount, setAssignmentsCount] = useState<number | null>(null);
  const [assignmentsCompletionPct, setAssignmentsCompletionPct] = useState<number | null>(null);
  const [topSchools, setTopSchools] = useState<
    { rank: string; rankClass: string; name: string; meta: string; barPct: number; scoreColor: string; score: string }[]
  >([]);
  const [regionSchools, setRegionSchools] = useState<SchoolRow[]>([]);
  const [subjectPerf, setSubjectPerf] = useState<Array<{ name: string; pct: number; color: string }>>([]);
  const [subjectPerfLoading, setSubjectPerfLoading] = useState(true);
  const [mapPins, setMapPins] = useState<SchoolPin[]>(SCHOOL_PINS);
  const [mapLegendItems, setMapLegendItems] = useState<Array<{ label: string; color: string }>>([]);

  useEffect(() => {
    const loadKpis = async () => {
      try {
        setKpiLoading(true);

        // Get current region and all schools, then filter to this region
        const [regionData, schoolsRes] = await Promise.all([
          regionsAPI.getMyRegion().catch((err) => {
            throw err;
          }),
          schoolsAPI.getAll(1, 1000).catch(() => ({ schools: [] })),
        ]);

        const allSchools = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        const regionSchoolList = allSchools.filter((school: any) =>
          (school.regions || []).some((r: any) => r.id === regionData.id)
        );
        setTotalSchools(regionSchoolList.length);

        // Map live school data into table rows
        const mappedRows: SchoolRow[] = regionSchoolList.map((s: any) => {
          const avgLexile = s.lexile_avg ?? s.lexileAvg ?? null;

          // Use backend school_type name as-is for display
          const rawTypeName = (s.school_type || s.schoolType || 'Unknown').toString();
          const rawLower = rawTypeName.toLowerCase();

          // Only use SchoolType enum to choose pill colour family
          let typeClass: SchoolType = 'intl';
          if (rawLower.includes('national & international') || rawLower.includes('&')) {
            typeClass = 'mixed';
          } else if (rawLower.includes('national') || rawLower.includes('private')) {
            typeClass = 'dom';
          }

          return {
            id: s.id,
            name: s.name || s.schoolName,
            address: s.address || s.location || '',
            phone: s.contact_phone || s.contactPhone || '',
            students: 0,
            perf: '—',
            perfClass: 'score-mid',
            lexile: avgLexile != null ? `${Math.round(avgLexile)}L` : '—',
            type: typeClass,
            typeLabel: rawTypeName, // exact type from DB (International, National, Private School, etc.)
          };
        });
        setRegionSchools(mappedRows);

        // Build map legend from the real school types in this region
        try {
          const map = new Map<string, { label: string; color: string }>(
            regionSchoolList.map((s: any) => {
              const rawTypeName = (s.school_type || s.schoolType || 'Unknown').toString();
              const rawLower = rawTypeName.toLowerCase();
              let type: SchoolType = 'intl';
              if (rawLower.includes('national & international') || rawLower.includes('&')) type = 'mixed';
              else if (rawLower.includes('national') || rawLower.includes('private')) type = 'dom';
              return [rawTypeName, { label: rawTypeName, color: PIN_COLORS[type] }];
            })
          );
          const items = Array.from(map.values());
          setMapLegendItems(items);
        } catch {
          setMapLegendItems([]);
        }

        // Geocode schools by address/name and build map pins.
        // No fallback/jitter: only show schools with real geocoded coordinates.
        try {
          const equalsIgnoreCase = (a: any, b: any) =>
            String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

          const parseAddressGeoTail = (addr: string) => {
            const parts = String(addr || '')
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean);
            if (parts.length < 4) return null;
            const country = parts[parts.length - 1];
            const state = parts[parts.length - 2];
            const city = parts[parts.length - 3];
            const actualAddress = parts.slice(0, parts.length - 3).join(', ');
            return { actualAddress, city, state, country };
          };

          const buildGeocodeAddress = (s: any) => {
            const name = String(s.name || '').trim();
            const rawAddress = String(s.address || '').trim();
            const city = String(s.city || '').trim();
            const state = String(s.state || '').trim();
            const country = String(s.country || '').trim();

            const parsed = parseAddressGeoTail(rawAddress);

            // If `address` already includes the geo tail and it matches the selected fields,
            // strip it once to prevent duplication when we append city/state/country below.
            const tailMatches =
              parsed &&
              (!city || equalsIgnoreCase(parsed.city, city)) &&
              (!state || equalsIgnoreCase(parsed.state, state)) &&
              (!country || equalsIgnoreCase(parsed.country, country));

            const actualAddress = tailMatches ? parsed!.actualAddress : rawAddress;
            const tail = [actualAddress, city, state, country].filter(Boolean).join(', ');

            // Include school name to help disambiguate when multiple cities share similar addresses.
            return [name, tail].filter(Boolean).join(', ').replace(/^,/, '').trim();
          };

          const regionOnlySchoolList = regionSchoolList;
          const items = regionOnlySchoolList
            .map((s: any) => ({
              id: s.id,
              // Use hierarchy to improve city-level geocoding accuracy.
              address: buildGeocodeAddress(s),
              country: s.country ? String(s.country) : undefined,
            }));
          const geoMap = new Map<number, { lat: number; lng: number }>();

          const chunkSize = 25;
          for (let i = 0; i < items.length; i += chunkSize) {
            const chunk = items.slice(i, i + chunkSize);
            const geoRes = await geocodeAPI.batch(chunk);
            (geoRes.results || []).forEach((r) => {
              if (r?.id && r.lat != null && r.lng != null) {
                geoMap.set(Number(r.id), { lat: Number(r.lat), lng: Number(r.lng) });
              }
            });

            // Update pins progressively as geocodes resolve (only include geocoded schools)
            const pins: SchoolPin[] = regionOnlySchoolList
              .filter((s: any) => {
                const c = geoMap.get(s.id);
                return !!c && Number.isFinite(c.lat) && Number.isFinite(c.lng);
              })
              .map((s: any) => {
              const rawTypeName = (s.school_type || s.schoolType || 'Unknown').toString();
              const rawLower = rawTypeName.toLowerCase();
              let type: SchoolType = 'intl';
              let typeLabel = rawTypeName;
              if (rawLower.includes('national & international') || rawLower.includes('&')) type = 'mixed';
              else if (rawLower.includes('national') || rawLower.includes('private')) type = 'dom';

              const coord = geoMap.get(s.id)!;

              return {
                name: s.name || `School ${s.id}`,
                lat: coord.lat,
                lng: coord.lng,
                students: Number(s.studentCount || 0),
                perf: '—',
                type,
                typeLabel,
                phone: s.contact_phone || s.contactPhone || '',
              } satisfies SchoolPin;
            });

            setMapPins(pins);
          }

          if (items.length === 0) setMapPins([]);
        } catch (e) {
          console.error('Failed to geocode school addresses for map:', e);
          setMapPins([]);
        }

        // Fetch live statistics per school (student count, performance, lexile)
        try {
          const statsPromises = regionSchoolList.map(async (s: any) => {
            try {
              const statsRes = await schoolsAPI.getStats(s.id);
              const stats = statsRes?.statistics || {};
              const avgRit = Number(stats.average_rit_score || stats.averageRitScore || 0);
              const totalStudents = Number(stats.total_students || stats.totalStudents || 0);
              return { id: s.id, avgRit, totalStudents };
            } catch {
              return { id: s.id, avgRit: 0, totalStudents: 0 };
            }
          });

          const statsList = await Promise.all(statsPromises);
          setRegionSchools((prev) =>
            prev.map((row) => {
              if (!row.id) return row;
              const match = statsList.find((c) => c.id === row.id);
              if (!match) return row;

              const pctScore = match.avgRit
                ? Math.max(0, Math.min(100, (match.avgRit / 300) * 100))
                : null;
              let perfDisplay = row.perf;
              let perfClass = row.perfClass;
              if (pctScore != null) {
                const displayPct = Math.round(pctScore);
                perfDisplay = `${displayPct}%`;
                perfClass =
                  displayPct >= 90
                    ? 'score-high'
                    : displayPct >= 80
                    ? 'score-mid'
                    : 'score-low';
              }

              return {
                ...row,
                students: match.totalStudents || row.students,
                perf: perfDisplay,
                perfClass,
              };
            })
          );
        } catch (e) {
          console.error('Failed to load school statistics for table:', e);
        }

        // Fetch live Lexile median per school for the region (English/Reading only)
        try {
          const lexileRes = await regionsAPI.getMyRegionLexileDistribution({});
          const lexileBySchool = Array.isArray(lexileRes?.lexileBySchool) ? lexileRes.lexileBySchool : [];
          if (lexileBySchool.length > 0) {
            const lexileMap = new Map<number, number | null>();
            lexileBySchool.forEach((s: any) => {
              const sid = Number(s.schoolId);
              if (!sid) return;
              const med = s.median != null ? Number(s.median) : null;
              lexileMap.set(sid, Number.isNaN(med as any) ? null : med);
            });

            setRegionSchools((prev) =>
              prev.map((row) => {
                if (!row.id) return row;
                const med = lexileMap.get(row.id);
                if (med == null) return row;
                return { ...row, lexile: `${Math.round(med)}L` };
              })
            );
          }
        } catch (e) {
          console.error('Failed to load regional Lexile averages:', e);
        }

        // Students in region (use API total if available, otherwise length)
        const studentsRes = await regionsAPI.getMyRegionStudents(1, 10000).catch(() => null);
        if (studentsRes) {
          const studentsTotal =
            typeof studentsRes.total === 'number'
              ? studentsRes.total
              : Array.isArray(studentsRes.students)
              ? studentsRes.students.length
              : null;
          setTotalStudents(studentsTotal);
        }

        // Subject performance for region to derive an overall average %
        const perfRes = await regionsAPI.getMyRegionSubjectPerformance({}).catch(() => null);
        if (perfRes && Array.isArray(perfRes.subjectPerformance) && perfRes.subjectPerformance.length > 0) {
          const subjects = perfRes.subjectPerformance;
          const pctValues = subjects
            .map((s: any) => {
              if (typeof s.average_percent_correct === 'number') {
                return s.average_percent_correct;
              }
              if (typeof s.average_score_pct === 'number') {
                return s.average_score_pct;
              }
              // Fallback: scale RIT score (out of ~300) to %
              if (typeof s.average_rit_score === 'number') {
                return Math.min(100, (s.average_rit_score / 300) * 100);
              }
              return null;
            })
            .filter((v: number | null) => v !== null) as number[];

          if (pctValues.length > 0) {
            const avg =
              pctValues.reduce((sum: number, v: number) => sum + v, 0) / pctValues.length;
            setAvgPerformancePct(parseFloat(avg.toFixed(1)));
          }
        }

        // Assignments overview (region-scoped; avoids admin-only endpoint)
        const assignmentsRes = await regionsAPI.getMyRegionAssignments().catch(() => []);
        let regionAssignments = Array.isArray(assignmentsRes) ? assignmentsRes : assignmentsRes.assignments || [];
        setAssignmentsCount(regionAssignments.length);

        const completedCount = regionAssignments.filter(
          (a: any) =>
            a.status === 'Completed' ||
            a.status === 'closed' ||
            a.isCompleted === true ||
            a.completion_rate === 100
        ).length;
        if (regionAssignments.length > 0) {
          const pct = (completedCount / regionAssignments.length) * 100;
          setAssignmentsCompletionPct(parseFloat(pct.toFixed(1)));
        } else {
          setAssignmentsCompletionPct(null);
        }

        // Top-performing schools for the region (by growth metric: BOY -> EOY)
        try {
          const growthRes = await regionsAPI.getMyRegionGrowthData({});
          const yoy = Array.isArray(growthRes?.yoyGrowthBySchool) ? growthRes.yoyGrowthBySchool : [];

          if (yoy.length > 0) {
            const sorted = [...yoy].sort(
              (a: any, b: any) => (Number(b.growth) || -999999) - (Number(a.growth) || -999999)
            );

            const topFive = sorted.slice(0, 5).map((s: any, idx: number) => {
              const growth = Number(s.growth) || 0;
              const boy = s.boyAvg != null ? Number(s.boyAvg) : null;
              const eoy = s.eoyAvg != null ? Number(s.eoyAvg) : null;

              // Bar scaling: clamp growth to a reasonable range for display
              const clamped = Math.max(-30, Math.min(30, growth));
              const barPct = Math.round(((clamped + 30) / 60) * 100);

              const rank = (idx + 1).toString().padStart(2, '0');
              const rankClass =
                idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : '';

              const scoreColor =
                growth >= 10
                  ? 'var(--accent)'
                  : growth >= 3
                  ? 'var(--blue)'
                  : growth >= 0
                  ? 'var(--amber)'
                  : 'var(--red)';

              const metaParts = [boy != null && eoy != null ? `BOY ${boy} → EOY ${eoy}` : null].filter(Boolean);

              return {
                rank,
                rankClass,
                name: s.schoolName || `School ${s.schoolId || ''}`,
                meta: metaParts.join(' · '),
                barPct,
                scoreColor,
                score: `${growth >= 0 ? '+' : ''}${growth}`,
              };
            });

            setTopSchools(topFive);
          } else {
            // Fallback: rank by overall average RIT score when BOY/EOY growth isn't available
            try {
              const compRes = await regionsAPI.getMyRegionSchoolComparison({});
              const schools = Array.isArray(compRes?.schools) ? compRes.schools : [];
              const overall = Array.isArray(compRes?.overallScores) ? compRes.overallScores : [];
              const list =
                overall.length > 0
                  ? overall
                  : schools.map((s: any) => ({
                      schoolId: s.schoolId ?? s.id,
                      schoolName: s.schoolName ?? s.name,
                      averageRITScore: s.averageRITScore ?? s.average_rit_score ?? 0,
                    }));

              const sorted = [...list].sort(
                (a: any, b: any) => (Number(b.averageRITScore) || -999999) - (Number(a.averageRITScore) || -999999)
              );

              const topFive = sorted.slice(0, 5).map((s: any, idx: number) => {
                const avgRit = Number(s.averageRITScore) || 0;
                const pct = avgRit ? Math.max(0, Math.min(100, (avgRit / 300) * 100)) : 0;
                const rank = (idx + 1).toString().padStart(2, '0');
                const rankClass = idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : '';
                const scoreColor = pct >= 90 ? 'var(--accent)' : pct >= 80 ? 'var(--blue)' : 'var(--amber)';
                return {
                  rank,
                  rankClass,
                  name: s.schoolName || `School ${s.schoolId || ''}`,
                  meta: avgRit ? `Avg RIT ${Math.round(avgRit)}` : 'Avg RIT —',
                  barPct: Math.round(pct),
                  scoreColor,
                  score: `${Math.round(pct)}%`,
                };
              });

              setTopSchools(topFive);
            } catch (e) {
              console.error('Failed to load regional top schools fallback:', e);
              setTopSchools([]);
            }
          }
        } catch (e) {
          console.error('Failed to load regional top schools:', e);
          setTopSchools([]);
        }
      } catch (error: any) {
        console.error('Failed to load regional KPI data:', error);
      } finally {
        setKpiLoading(false);
      }
    };

    loadKpis();
  }, []);

  const formatNumber = (value: number | null, fallback: string = '—') => {
    if (value === null || value === undefined || Number.isNaN(value)) return fallback;
    if (value >= 1000) {
      return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K`;
    }
    return value.toString();
  };

  const kpis = [
    {
      label: 'Total Schools',
      value: totalSchools !== null ? formatNumber(totalSchools) : kpiLoading ? '…' : '0',
      stripe: 'var(--accent)',
      iconBg: 'var(--accent-lt)',
      iconColor: 'var(--accent)',
      delta: '▲ +2 this year',
      deltaClass: 'up',
      meta: 'East Region',
      icon: (
        <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M9 2L16 6V7.5H14.5V15.5H11V11.5H7V15.5H3.5V7.5H2V6L9 2Z" />
        </svg>
      ),
    },
    {
      label: 'Total Students',
      value: totalStudents !== null ? formatNumber(totalStudents) : kpiLoading ? '…' : '0',
      stripe: 'var(--blue)',
      iconBg: 'var(--blue-lt)',
      iconColor: 'var(--blue)',
      delta: '▲ +14.2%',
      deltaClass: 'up',
      meta: 'vs last term',
      icon: (
        <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="7" cy="6" r="3" />
          <path d="M1.5 15.5C1.5 12.5 4 10 7 10" />
          <circle cx="13" cy="10" r="2.5" />
        </svg>
      ),
    },
    {
      label: 'Avg Performance',
      value:
        avgPerformancePct !== null
          ? `${avgPerformancePct.toFixed(1).replace(/\.0$/, '')}%`
          : kpiLoading
          ? '…'
          : '—',
      stripe: 'var(--purple)',
      iconBg: 'var(--purple-lt)',
      iconColor: 'var(--purple)',
      delta: '▲ +3.1%',
      deltaClass: 'up',
      meta: 'above target',
      icon: (
        <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
          <polyline points="2,13 5.5,8 9,10.5 13,5 16,7" />
        </svg>
      ),
    },
    {
      label: 'Assignments',
      value:
        assignmentsCount !== null
          ? formatNumber(assignmentsCount)
          : kpiLoading
          ? '…'
          : '0',
      stripe: 'var(--amber)',
      iconBg: 'var(--amber-lt)',
      iconColor: 'var(--amber)',
      delta:
        assignmentsCompletionPct !== null
          ? `${assignmentsCompletionPct.toFixed(1).replace(/\.0$/, '')}% complete`
          : kpiLoading
          ? '…'
          : '—',
      deltaClass: 'warn',
      meta: 'this term',
      icon: (
        <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M5 2.5H13A1.5 1.5 0 0 1 14.5 4V15.5A1.5 1.5 0 0 1 13 17H5A1.5 1.5 0 0 1 3.5 15.5V4A1.5 1.5 0 0 1 5 2.5Z" />
          <path d="M7 7.5H11M7 10.5H11M7 13.5H9.5" />
        </svg>
      ),
    },
  ];

  useEffect(() => {
    let cancelled = false;

    const loadSubjectPerformance = async () => {
      try {
        setSubjectPerfLoading(true);
        const res = await regionsAPI.getMyRegionSubjectPerformance({});
        if (cancelled) return;

        const subjects = Array.isArray(res?.subjectPerformance) ? res.subjectPerformance : [];
        if (!subjects.length) {
          setSubjectPerf([]);
          return;
        }

        const palette = ['var(--accent)', 'var(--blue)', 'var(--purple)', 'var(--amber)'];

        const mapped = subjects
          .map((s: any, idx: number) => {
            const name = s.subject_name || s.subjectName || '—';
            const rit = Number(s.average_rit_score ?? s.averageRITScore ?? s.average_rit ?? s.averageRitScore);
            const explicitPct = Number(s.average_percent_correct ?? s.average_score_pct ?? s.averagePct);

            let pct: number | null = null;
            if (!Number.isNaN(explicitPct) && explicitPct > 0) pct = explicitPct;
            else if (!Number.isNaN(rit) && rit > 0) {
              // Map typical RIT [100..300] to [0..100]%
              pct = ((rit - 100) / 200) * 100;
            }

            if (pct == null) return null;
            const clamped = Math.max(0, Math.min(100, pct));

            return {
              name,
              pct: Math.round(clamped),
              color: palette[idx % palette.length],
            };
          })
          .filter(Boolean) as Array<{ name: string; pct: number; color: string }>;

        // Sort descending for nicer visual hierarchy
        mapped.sort((a, b) => b.pct - a.pct);
        setSubjectPerf(mapped);
      } catch (e) {
        console.error('Failed to load regional subject performance:', e);
        setSubjectPerf([]);
      } finally {
        if (!cancelled) setSubjectPerfLoading(false);
      }
    };

    loadSubjectPerformance();
    return () => {
      cancelled = true;
    };
  }, []);

  const subjectCount = subjectPerf.length;
  const subjectRegionAvg =
    subjectPerf.length > 0
      ? Math.round(subjectPerf.reduce((sum, s) => sum + s.pct, 0) / subjectPerf.length)
      : null;
  const belowTargetCount =
    subjectPerf.length > 0 ? subjectPerf.filter((s) => s.pct < 80).length : null;

  const pillClass: Record<SchoolType, string> = { intl: 't-intl', dom: 't-dom', mixed: 't-mixed' };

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
          <div className="w-full h-full p-0">
      {/* ── Scoped styles ── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap');
        .rad { font-family: 'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; color: var(--txt0); display: flex; width: 100%; height: 100%; min-height: 100%; background: var(--bg0); }

        /* CSS custom props */
        .rad {
          --bg0:#fbfcfe; --bg1:#ffffff; --bg2:#fafbff; --bg3:#f5f7fc; --bg4:#eef2f8;
          --border:#e9edf6; --border2:#dbe3f2; --border3:#c7d3ea;
          --txt0:#0f1623; --txt1:#3d4a5c; --txt2:#7a8698; --txt3:#b0b8c5;
          --accent:#0e7f5a; --accent-lt:#e8f7f2; --accent-mid:#1aab79; --accent-brdr:#b5e4d4;
          --blue:#1a6fd4; --blue-lt:#e8f1fc; --blue-brdr:#b3d0f5;
          --amber:#b45309; --amber-lt:#fef3e2; --amber-brdr:#fcd59a;
          --red:#c0392b; --red-lt:#fdecea; --red-brdr:#f8b8b3;
          --purple:#6d28d9; --purple-lt:#f0ebfe; --purple-brdr:#c4b0f8;
          --shadow-sm:0 1px 3px rgba(15,22,35,.06),0 1px 2px rgba(15,22,35,.04);
          --shadow-md:0 4px 12px rgba(15,22,35,.08),0 2px 4px rgba(15,22,35,.04);
          --shadow-lg:0 10px 30px rgba(15,22,35,.10),0 6px 12px rgba(15,22,35,.06);
        }

        /* Scrollbar */
        .rad ::-webkit-scrollbar { width:5px; height:5px; }
        .rad ::-webkit-scrollbar-track { background:var(--bg2); }
        .rad ::-webkit-scrollbar-thumb { background:var(--bg4); border-radius:3px; }

        /* Sidebar */
        .rad .sidebar { width:232px; flex-shrink:0; background:var(--bg1); border-right:1px solid var(--border); box-shadow:var(--shadow-sm); display:flex; flex-direction:column; position:sticky; top:0; height:100vh; overflow-y:auto; }
        .rad .sb-logo { padding:18px 18px 16px; border-bottom:1px solid var(--border); display:flex; align-items:center; gap:10px; }
        .rad .sb-logo-icon { width:34px; height:34px; border-radius:10px; background:var(--accent); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 8px rgba(14,127,90,.3); }
        .rad .sb-logo-icon svg { width:18px; height:18px; color:white; }
        .rad .sb-logo-name { font-size:15px; font-weight:800; color:var(--txt0); letter-spacing:-0.4px; }
        .rad .sb-logo-sub  { font-size:10px; color:var(--txt2); margin-top:1px; }
        .rad .sb-region { margin:14px 14px 0; background:linear-gradient(135deg,var(--accent-lt) 0%,#f0faf7 100%); border:1px solid var(--accent-brdr); border-radius:10px; padding:11px 13px; }
        .rad .sb-region-lbl { font-size:9px; letter-spacing:1.2px; text-transform:uppercase; color:var(--accent); font-weight:600; margin-bottom:3px; }
        .rad .sb-region-val { font-size:14px; font-weight:700; color:var(--txt0); }
        .rad .sb-region-sub { font-size:10px; color:var(--txt1); margin-top:3px; display:flex; align-items:center; gap:5px; }
        .rad .live-dot { width:6px; height:6px; border-radius:50%; background:var(--accent-mid); animation:rad-blink 2s infinite; flex-shrink:0; }
        @keyframes rad-blink { 0%,100%{opacity:1} 50%{opacity:.25} }
        .rad .sb-nav { padding:14px 10px 0; flex:1; }
        .rad .sb-sec-lbl { font-size:9px; letter-spacing:1.2px; text-transform:uppercase; color:var(--txt3); padding:0 8px; margin-bottom:4px; margin-top:12px; font-weight:600; }
        .rad .nav-item { display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:8px; cursor:pointer; font-size:12.5px; color:var(--txt2); transition:all .14s; margin-bottom:2px; font-weight:500; border:1px solid transparent; }
        .rad .nav-item:hover { background:var(--bg3); color:var(--txt0); }
        .rad .nav-item.active { background:var(--accent-lt); color:var(--accent); border-color:var(--accent-brdr); font-weight:600; }
        .rad .nav-item svg { width:15px; height:15px; flex-shrink:0; }
        .rad .nav-badge { margin-left:auto; font-size:9px; background:var(--accent); color:#fff; padding:2px 6px; border-radius:20px; font-weight:700; font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; }
        .rad .sb-bottom { padding:14px; border-top:1px solid var(--border); margin-top:auto; }
        .rad .sb-user { background:var(--bg2); border:1px solid var(--border); border-radius:10px; padding:11px 12px; display:flex; align-items:center; gap:10px; }
        .rad .sb-avatar { width:32px; height:32px; border-radius:50%; background:var(--accent); display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:800; color:#fff; flex-shrink:0; }
        .rad .sb-user-name { font-size:12px; font-weight:600; color:var(--txt0); }
        .rad .sb-user-role { font-size:10px; color:var(--txt2); margin-top:1px; }

        /* Main */
        .rad .main { flex:1; display:flex; flex-direction:column; width: 100%; min-height: 100%; overflow:visible; background:
          radial-gradient(900px 500px at 20% -10%, rgba(26,111,212,.10), transparent 60%),
          radial-gradient(900px 500px at 85% 0%, rgba(14,127,90,.10), transparent 55%),
          var(--bg0);
          min-width:0; }
        .rad .topbar { display:flex; align-items:center; justify-content:space-between; padding:13px 24px; background:var(--bg1); border-bottom:1px solid var(--border); box-shadow:var(--shadow-sm); position:sticky; top:0; z-index:100; }
        .rad .topbar-title { font-size:17px; font-weight:800; color:var(--txt0); letter-spacing:-0.4px; }
        .rad .topbar-sub   { font-size:11px; color:var(--txt2); margin-top:2px; }
        .rad .topbar-right { display:flex; align-items:center; gap:8px; }
        .rad .topbar-status { display:flex; align-items:center; gap:6px; padding:6px 12px; background:var(--accent-lt); border:1px solid var(--accent-brdr); border-radius:20px; font-size:11px; color:var(--accent); font-weight:600; }
        .rad .tb-btn { font-family:'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size:12px; padding:7px 14px; border-radius:8px; border:1px solid var(--border2); background:var(--bg1); color:var(--txt1); cursor:pointer; display:flex; align-items:center; gap:6px; font-weight:500; transition:all .14s; box-shadow:var(--shadow-sm); }
        .rad .tb-btn:hover { border-color:var(--border3); color:var(--txt0); background:var(--bg2); }
        .rad .tb-btn.primary { background:var(--accent); color:#fff; border-color:var(--accent); font-weight:600; box-shadow:0 2px 8px rgba(14,127,90,.25); }
        .rad .tb-btn.primary:hover { background:var(--accent-mid); }

        /* Content */
        .rad .content { padding:18px 22px 28px; display:flex; flex-direction:column; gap:16px; width: 100%; }

        /* Page header */
        .rad .page-head {
          background: linear-gradient(135deg, rgba(255,255,255,.90) 0%, rgba(255,255,255,.72) 100%);
          border: 1px solid var(--border);
          border-radius: 14px;
          box-shadow: var(--shadow-md);
          padding: 16px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          backdrop-filter: blur(8px);
        }
        .rad .page-head-left { min-width:0; }
        .rad .page-title { font-size: 18px; font-weight: 850; letter-spacing: -0.5px; color: var(--txt0); line-height: 1.15; }
        .rad .page-sub { font-size: 11.5px; color: var(--txt2); margin-top: 4px; display:flex; align-items:center; gap:10px; flex-wrap: wrap; }
        .rad .pill { font-size: 10px; font-weight: 650; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--border2); background: rgba(255,255,255,.85); color: var(--txt1); }
        .rad .pill.good { border-color: var(--accent-brdr); background: var(--accent-lt); color: var(--accent); }
        .rad .pill.blue { border-color: var(--blue-brdr); background: var(--blue-lt); color: var(--blue); }
        .rad .page-actions { display:flex; align-items:center; gap:8px; flex-shrink:0; }
        .rad .ghost-btn {
          font-family:'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          font-size: 12px;
          padding: 8px 12px;
          border-radius: 10px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,.8);
          color: var(--txt1);
          cursor: pointer;
          display:flex;
          align-items:center;
          gap:8px;
          box-shadow: var(--shadow-sm);
          transition: transform .12s, box-shadow .12s, border-color .12s, background .12s;
        }
        .rad .ghost-btn:hover { transform: translateY(-1px); box-shadow: var(--shadow-md); border-color: var(--border2); background: rgba(255,255,255,.92); }
        .rad .ghost-btn:active { transform: translateY(0px); }

        /* KPI */
        .rad .kpi-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; }
        .rad .kpi { background:rgba(255,255,255,.92); border:1px solid var(--border); border-radius:14px; padding:16px 18px; display:flex; flex-direction:column; gap:10px; box-shadow:var(--shadow-sm); transition:transform .12s, box-shadow .18s,border-color .18s; position:relative; overflow:hidden; backdrop-filter: blur(8px); }
        .rad .kpi:hover { transform: translateY(-2px); box-shadow:var(--shadow-lg); border-color:var(--border2); }
        .rad .kpi-stripe { position:absolute; top:0; left:0; right:0; height:3px; border-radius:12px 12px 0 0; }
        .rad .kpi-top { display:flex; align-items:flex-start; justify-content:space-between; }
        .rad .kpi-label { font-size:11px; color:var(--txt2); font-weight:600; letter-spacing:.3px; text-transform:uppercase; }
        .rad .kpi-icon { width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
        .rad .kpi-icon svg { width:18px; height:18px; }
        .rad .kpi-val { font-size:30px; font-weight:850; color:var(--txt0); letter-spacing:-1px; line-height:1; }
        .rad .kpi-footer { display:flex; align-items:center; justify-content:space-between; }
        .rad .kpi-delta { font-size:10.5px; font-weight:700; padding:3px 7px; border-radius:20px; }
        .rad .kpi-delta.up   { background:var(--accent-lt); color:var(--accent); border:1px solid var(--accent-brdr); }
        .rad .kpi-delta.warn { background:var(--amber-lt);  color:var(--amber);  border:1px solid var(--amber-brdr); }
        .rad .kpi-meta { font-size:10.5px; color:var(--txt3); font-weight:500; }

        /* Card */
        .rad .card { background:rgba(255,255,255,.92); border:1px solid var(--border); border-radius:14px; overflow:hidden; box-shadow:var(--shadow-sm); transition: box-shadow .18s, transform .12s, border-color .18s; backdrop-filter: blur(8px); }
        .rad .card:hover { box-shadow: var(--shadow-md); border-color: var(--border2); }
        .rad .card-head { padding:13px 16px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; background: linear-gradient(180deg, rgba(248,249,252,.95), rgba(255,255,255,.92)); }
        .rad .card-title { font-size:13px; font-weight:700; color:var(--txt0); display:flex; align-items:center; gap:8px; }
        .rad .card-dot { width:7px; height:7px; border-radius:50%; flex-shrink:0; }
        .rad .card-badge { font-size:10px; padding:2px 8px; border-radius:20px; font-weight:600; }
        .rad .cb-green  { background:var(--accent-lt); color:var(--accent); border:1px solid var(--accent-brdr); }
        .rad .cb-muted  { background:var(--bg3); color:var(--txt2); border:1px solid var(--border); }
        .rad .cb-blue   { background:var(--blue-lt); color:var(--blue); border:1px solid var(--blue-brdr); }
        .rad .card-actions { display:flex; gap:5px; align-items:center; }
        .rad .c-chip { font-size:10.5px; padding:4px 10px; border-radius:20px; border:1px solid var(--border); background:var(--bg2); color:var(--txt2); cursor:pointer; font-weight:500; transition:all .14s; }
        .rad .c-chip:hover { border-color:var(--border2); color:var(--txt1); background:var(--bg3); }
        .rad .c-chip.active { background:var(--accent-lt); border-color:var(--accent-brdr); color:var(--accent); font-weight:600; }
        .rad .card-body { padding:16px 18px; }

        /* Map */
        .rad #map { height:420px; width:100% !important;}
        .rad .map-wrap { position:relative; }
        .rad .map-tt { position:absolute; background:var(--bg1); border:1px solid var(--border2); border-radius:10px; padding:11px 14px; font-size:11.5px; pointer-events:none; z-index:2000; min-width:180px; box-shadow:var(--shadow-md); }
        .rad .tt-name { font-weight:700; color:var(--txt0); margin-bottom:7px; font-size:12.5px; }
        .rad .tt-row { display:flex; justify-content:space-between; gap:14px; color:var(--txt2); margin-top:4px; font-size:11px; }
        .rad .tt-val { color:var(--txt0); font-weight:600; font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-size:11px; }
        .rad .map-lgnd { position:absolute; bottom:12px; left:12px; background:rgba(255,255,255,.95); border:1px solid var(--border); border-radius:10px; padding:9px 13px; z-index:999; box-shadow:var(--shadow-sm); }
        .rad .map-lgnd-lbl { font-size:9px; letter-spacing:1px; text-transform:uppercase; color:var(--txt2); margin-bottom:6px; font-weight:600; }
        .rad .mli { display:flex; align-items:center; gap:7px; font-size:11px; color:var(--txt1); margin-top:4px; font-weight:500; }
        .rad .mld { width:9px; height:9px; border-radius:50%; flex-shrink:0; }
        .rad .map-counter { position:absolute; top:12px; right:12px; background:rgba(255,255,255,.95); border:1px solid var(--border); border-radius:8px; padding:6px 11px; font-size:11px; color:var(--txt2); z-index:999; box-shadow:var(--shadow-sm); font-weight:500; display:flex; align-items:center; gap:5px; }
        .rad .map-counter span { color:var(--accent); font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-weight:700; }

        /* Leaflet overrides */
        .rad .leaflet-container { background:var(--bg3) !important; }
        /* Grey-scale basemap look */
        .rad .leaflet-tile {
          filter: grayscale(1) contrast(1.06) brightness(0.98);
        }
        .rad .leaflet-control-zoom a { background:var(--bg1) !important; color:var(--txt1) !important; border-color:var(--border2) !important; }
        .rad .leaflet-control-attribution { background:rgba(255,255,255,.85) !important; color:var(--txt3) !important; font-size:9px !important; }

        /* Perf bars */
        .rad .perf-list { display:flex; flex-direction:column; gap:12px; }
        .rad .perf-row  { display:flex; flex-direction:column; gap:5px; }
        .rad .perf-head { display:flex; justify-content:space-between; align-items:center; }
        .rad .perf-subj { font-size:12px; color:var(--txt1); font-weight:600; }
        .rad .perf-pct  { font-size:11.5px; color:var(--txt0); font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-weight:500; }
        .rad .perf-track { height:6px; border-radius:3px; background:var(--bg3); overflow:hidden; }
        .rad .perf-fill  { height:100%; border-radius:3px; }
        .rad .mini-stats-row { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-top:16px; padding-top:16px; border-top:1px solid var(--border); }
        .rad .mini-stat { background:var(--bg2); border:1px solid var(--border); border-radius:8px; padding:11px 13px; }
        .rad .mini-stat-val { font-size:20px; font-weight:800; color:var(--txt0); letter-spacing:-0.5px; }
        .rad .mini-stat-lbl { font-size:10px; color:var(--txt2); margin-top:2px; font-weight:500; }

        /* Chart legend */
        .rad .ch-legend { display:flex; flex-wrap:wrap; gap:14px; margin-bottom:12px; }
        .rad .ch-legend-item { display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--txt2); font-weight:500; }
        .rad .ch-legend-swatch { width:10px; height:10px; border-radius:2px; flex-shrink:0; }

        /* Top schools */
        .rad .ts-row { display:flex; align-items:center; gap:12px; padding:11px 18px; border-bottom:1px solid var(--border); transition:background .12s; }
        .rad .ts-row:last-child { border-bottom:none; }
        .rad .ts-row:hover { background:var(--bg2); }
        .rad .ts-rank { font-size:11px; font-weight:800; color:var(--txt3); font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; width:20px; flex-shrink:0; text-align:center; }
        .rad .ts-rank.gold   { color:#c59b2e; }
        .rad .ts-rank.silver { color:#778ca3; }
        .rad .ts-rank.bronze { color:#b57040; }
        .rad .ts-info { flex:1; min-width:0; }
        .rad .ts-name { font-size:12.5px; font-weight:600; color:var(--txt0); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .rad .ts-meta { font-size:10.5px; color:var(--txt2); margin-top:2px; }
        .rad .ts-bar-wrap { width:64px; flex-shrink:0; }
        .rad .ts-bar-track { height:4px; border-radius:2px; background:var(--bg3); overflow:hidden; }
        .rad .ts-bar-fill  { height:100%; border-radius:2px; }
        .rad .ts-score { font-size:12.5px; font-weight:700; font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; flex-shrink:0; min-width:36px; text-align:right; }

        /* Data table */
        .rad .data-table { width:100%; border-collapse:collapse; }
        .rad .data-table th { font-size:10.5px; font-weight:700; color:var(--txt2); text-transform:uppercase; letter-spacing:.5px; padding:10px 18px; text-align:left; border-bottom:1px solid var(--border); background:var(--bg2); white-space:nowrap; }
        .rad .data-table td { padding:11px 18px; font-size:12.5px; color:var(--txt0); border-bottom:1px solid var(--border); }
        .rad .data-table tr:last-child td { border-bottom:none; }
        .rad .data-table tr:hover td { background:var(--bg2); }
        .rad .type-pill { font-size:10.5px; font-weight:600; padding:3px 9px; border-radius:20px; }
        .rad .t-intl  { background:var(--blue-lt);   color:var(--blue);   }
        .rad .t-dom   { background:var(--accent-lt); color:var(--accent); }
        .rad .t-mixed { background:var(--amber-lt);  color:var(--amber);  }
        .rad .score-high { color:var(--accent); font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-weight:600; font-size:12px; }
        .rad .score-mid  { color:var(--blue);   font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-weight:600; font-size:12px; }
        .rad .score-low  { color:var(--amber);  font-family:'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-weight:600; font-size:12px; }

        /* Grids */
        .rad .row-map      { display:grid; grid-template-columns:minmax(0,1.65fr) minmax(0,1fr); gap:14px; }
        .rad .row-analytics{ display:grid; grid-template-columns:minmax(0,1.4fr) minmax(0,1fr); gap:14px; }
        .rad .row-bottom   { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:14px; }

        /* Responsive */
        @media (max-width: 1180px) {
          .rad .row-map { grid-template-columns: 1fr; }
          .rad .row-analytics { grid-template-columns: 1fr; }
          .rad .row-bottom { grid-template-columns: 1fr; }
        }
        @media (max-width: 980px) {
          .rad .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .rad .content { padding: 16px 16px 22px; }
        }
        @media (max-width: 560px) {
          .rad .kpi-grid { grid-template-columns: 1fr; }
          .rad .page-head { flex-direction: column; align-items: flex-start; }
          .rad .page-actions { width: 100%; justify-content: flex-start; }
        }

        @media (prefers-reduced-motion: reduce) {
          .rad .kpi, .rad .card, .rad .ghost-btn { transition: none !important; animation: none !important; }
          .rad .kpi:hover, .rad .card:hover, .rad .ghost-btn:hover { transform: none !important; }
        }

        /* Animations */
        @keyframes rad-fadeUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        .rad .kpi  { animation:rad-fadeUp .4s ease both; }
        .rad .kpi:nth-child(1) { animation-delay:.04s }
        .rad .kpi:nth-child(2) { animation-delay:.09s }
        .rad .kpi:nth-child(3) { animation-delay:.14s }
        .rad .kpi:nth-child(4) { animation-delay:.19s }
        .rad .card { animation:rad-fadeUp .4s ease both; animation-delay:.1s; }
      `}</style>

      <div className="rad">
        <div className="main">

          {/* Content */}
          <div className="content">

            {/* KPI row */}
            <div className="kpi-grid">
              {kpis.map((k) => (
                <div key={k.label} className="kpi">
                  <div className="kpi-stripe" style={{ background: k.stripe }} />
                  <div className="kpi-top">
                    <div className="kpi-label">{k.label}</div>
                    <div className="kpi-icon" style={{ background: k.iconBg, color: k.iconColor }}>
                      {k.icon}
                  </div>
                  </div>
                  <div className="kpi-val">{k.value}</div>
                  <div className="kpi-footer">
                    <span className={`kpi-delta ${k.deltaClass}`}>{k.delta}</span>
                    <span className="kpi-meta">{k.meta}</span>
                </div>
                    </div>
              ))}
              </div>

            {/* Map + Subject performance (match HTML prototype) */}
            <div className="row-map">
              <MapCard pins={mapPins} legendItems={mapLegendItems} />

              <div className="card">
                <div className="card-head">
                  <div className="card-title">
                    <div className="card-dot" style={{ background: 'var(--purple)' }} />
                    Subject performance
                  </div>
                  <span className="card-badge cb-muted">Term average</span>
                </div>
                <div className="card-body" style={{ paddingTop: 14 }}>
                  <SubjectPerformanceChart
                    items={(subjectPerf.length ? subjectPerf : [
                      { name: 'Mathematics',    pct: 91, color: 'var(--accent)' },
                      { name: 'Islamic Studies',pct: 88, color: 'var(--blue)' },
                      { name: 'Science',        pct: 87, color: 'var(--purple)' },
                      { name: 'Arabic Language',pct: 83, color: 'var(--accent)' },
                      { name: 'English',        pct: 79, color: 'var(--blue)' },
                      { name: 'Social Studies', pct: 76, color: 'var(--amber)' },
                    ])}
                  />
                  <div className="perf-list">
                    {(subjectPerf.length ? subjectPerf : [
                      { name: 'Mathematics',    pct: 91, color: 'var(--accent)' },
                      { name: 'Islamic Studies',pct: 88, color: 'var(--blue)' },
                      { name: 'Science',        pct: 87, color: 'var(--purple)' },
                      { name: 'Arabic Language',pct: 83, color: 'var(--accent)' },
                      { name: 'English',        pct: 79, color: 'var(--blue)' },
                      { name: 'Social Studies', pct: 76, color: 'var(--amber)' },
                    ]).map((s) => (
                      <div key={s.name} className="perf-row">
                        <div className="perf-head">
                          <span className="perf-subj">{s.name}</span>
                          <span className="perf-pct">{s.pct}%</span>
                        </div>
                        <div className="perf-track">
                          <div className="perf-fill" style={{ width: `${s.pct}%`, background: s.color }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mini-stats-row">
                    <div className="mini-stat">
                      <div className="mini-stat-val" style={{ color: 'var(--accent)' }}>
                        {subjectPerfLoading ? '—' : subjectCount || 0}
                      </div>
                      <div className="mini-stat-lbl">Subjects</div>
                    </div>
                    <div className="mini-stat">
                      <div className="mini-stat-val">
                        {subjectPerfLoading ? '—' : subjectRegionAvg != null ? `${subjectRegionAvg}%` : '—'}
                      </div>
                      <div className="mini-stat-lbl">Region avg</div>
                    </div>
                    <div className="mini-stat">
                      <div className="mini-stat-val" style={{ color: 'var(--amber)' }}>
                        {subjectPerfLoading ? '—' : belowTargetCount != null ? belowTargetCount : '—'}
                      </div>
                      <div className="mini-stat-lbl">Below target</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Growth chart + DOK chart */}
            <div className="row-analytics">
              <GrowthChart />
              <DokChart />
              </div>

            {/* Top schools + Distribution */}
            <div className="row-bottom">
              <div className="card">
                <div className="card-head">
                  <div className="card-title">
                    <div className="card-dot" style={{ background: '#c59b2e' }} />
                    Top performing schools
                  </div>
                  <span className="card-badge cb-muted">By overall score</span>
                </div>
                <div>
                  {topSchools.map((s) => (
                    <div key={s.rank} className="ts-row">
                      <div className={`ts-rank ${s.rankClass}`}>{s.rank}</div>
                      <div className="ts-info">
                        <div className="ts-name">{s.name}</div>
                        <div className="ts-meta">{s.meta}</div>
                      </div>
                      <div className="ts-bar-wrap">
                        <div className="ts-bar-track">
                          <div className="ts-bar-fill" style={{ width: `${s.barPct}%`, background: s.scoreColor }} />
                        </div>
                      </div>
                      <div className="ts-score" style={{ color: s.scoreColor }}>{s.score}</div>
                    </div>
                  ))}
                    </div>
                </div>

              <DistributionChart />
              </div>

            {/* Schools table */}
            <div className="card">
              <div className="card-head">
                <div className="card-title">
                  <div className="card-dot" style={{ background: 'var(--accent)' }} />
                  Schools in East Region
                  <span className="card-badge cb-green">
                    {totalSchools != null ? `${totalSchools} schools` : '10 schools'}
                  </span>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>School name</th>
                      <th>Address</th>
                      <th>Contact</th>
                      <th>Students</th>
                      <th>Performance</th>
                      <th>Lexile avg</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(regionSchools.length ? regionSchools : SCHOOL_ROWS).map((r) => (
                      <tr key={r.name}>
                        <td style={{ fontWeight: 600 }}>{r.name}</td>
                        <td style={{ color: 'var(--txt2)' }}>{r.address}</td>
                        <td style={{ fontFamily: "'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace", fontSize: 11, color: 'var(--txt2)' }}>{r.phone}</td>
                        <td style={{ fontFamily: "'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace", fontWeight: 500 }}>{r.students}</td>
                        <td><span className={r.perfClass}>{r.perf}</span></td>
                        <td style={{ fontFamily: "'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace", fontSize: 11, color: 'var(--txt1)' }}>{r.lexile}</td>
                        <td><span className={`type-pill ${pillClass[r.type]}`}>{r.typeLabel}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: '11px 18px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg2)' }}>
                <span style={{ fontSize: 11.5, color: 'var(--txt2)' }}>
                  {regionSchools.length
                    ? `Showing ${regionSchools.length} of ${totalSchools ?? regionSchools.length} schools`
                    : `Showing ${SCHOOL_ROWS.length} of ${SCHOOL_ROWS.length} schools`}
                </span>
                <button
                  className="tb-btn"
                  style={{ fontSize: 11.5, padding: '6px 12px' }}
                  onClick={() => navigate('/regional_admin_dashbord/schools')}
                >
                  View all schools →
                </button>
              </div>
            </div>

          </div>{/* /content */}
        </div>{/* /main */}
      </div>
          </div>
        </main>
      </div>
    </div>
  );
}
