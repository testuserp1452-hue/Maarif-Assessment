/**
 * RegionalAdminDashboard.tsx
 *
 * Same-to-same React port of regional_admin_dashboard_light.html
 *
 * Dependencies (add to your project):
 *   npm install chart.js leaflet
 *   npm install -D @types/leaflet
 *
 * In your app entry / index.css, import Leaflet CSS:
 *   import 'leaflet/dist/leaflet.css';
 *
 * In your global CSS / index.css, add the Google Fonts import:
 *   @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');
 */

import { useEffect, useRef, useState } from 'react';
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
  { name: 'Ajyal International',    address: '7 Prince Naif Rd, Al-Madinah', phone: '+966 580661498',   students: 32, perf: '95%', perfClass: 'score-high', lexile: '820L', type: 'intl',  typeLabel: 'International' },
  { name: 'Al-Kawthar Islamic',     address: 'Al-Atheel, Saudi Arabia',       phone: '+966 563704771',   students: 28, perf: '91%', perfClass: 'score-high', lexile: '790L', type: 'dom',   typeLabel: 'Domestic'      },
  { name: 'Khawarizmi Islamic School', address: 'An Nada, Riyadh 13317',     phone: '+966 9200 22896',  students: 25, perf: '89%', perfClass: 'score-high', lexile: '760L', type: 'intl',  typeLabel: 'International' },
  { name: 'Maatri Riyadha 1',       address: 'Saudi Arabia',                  phone: '+966 8025745',     students: 21, perf: '84%', perfClass: 'score-mid',  lexile: '710L', type: 'mixed', typeLabel: "Dom. & Int'l"  },
  { name: 'Maatri Riyadha 2',       address: 'Saudi Arabia',                  phone: '+966 8025745',     students: 19, perf: '81%', perfClass: 'score-mid',  lexile: '690L', type: 'intl',  typeLabel: 'International' },
  { name: 'Riyadh Training',        address: 'King Fahd Rd, Riyadh',          phone: '+966 11 276 1171', students: 18, perf: '79%', perfClass: 'score-mid',  lexile: '650L', type: 'dom',   typeLabel: 'Domestic'      },
  { name: 'Test School East Region', address: 'East region address',          phone: '+966 8025745',     students: 15, perf: '72%', perfClass: 'score-low',  lexile: '600L', type: 'intl',  typeLabel: 'International' },
];

// ─── Sub-components ──────────────────────────────────────────────────────────

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  school: SchoolPin | null;
}

// Map card — Leaflet initialised in useEffect
function MapCard() {
  const mapRef      = useRef<HTMLDivElement>(null);
  const leafletMap  = useRef<LeafletMap | null>(null);
  const markersRef  = useRef<(Marker & { schoolData: SchoolPin })[]>([]);
  const [filter, setFilter]     = useState<MapFilter>('all');
  const [pinCount, setPinCount] = useState(SCHOOL_PINS.length);
  const [tt, setTt]             = useState<TooltipState>({ visible: false, x: 0, y: 0, school: null });

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;

    // Dynamic import so SSR / Jest don't break
    import('leaflet').then((L) => {
      const map = L.map(mapRef.current!, {
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: false,
      }).setView([24.730, 46.720], 12);

      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        subdomains: 'abcd',
      }).addTo(map);

      L.control.attribution({ prefix: '© OpenStreetMap · CartoDB' }).addTo(map);

      SCHOOL_PINS.forEach((s) => {
        const c = PIN_COLORS[s.type];
        const icon = L.divIcon({
          html: `<div style="width:14px;height:14px;border-radius:50%;background:${c};border:2.5px solid white;box-shadow:0 2px 6px rgba(0,0,0,.18);cursor:pointer;"></div>`,
          className: '',
          iconSize:   [14, 14],
          iconAnchor: [7, 7],
        });

        const marker = L.marker([s.lat, s.lng], { icon }).addTo(map) as Marker & { schoolData: SchoolPin };
        marker.schoolData = s;

        marker.on('mouseover', () => {
          const rect = mapRef.current!.getBoundingClientRect();
          // We'll update position on mousemove; just show here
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
      });

      leafletMap.current = map;
    });

    return () => {
      leafletMap.current?.remove();
      leafletMap.current = null;
      markersRef.current = [];
    };
  }, []);

  // Apply filter whenever it changes
  useEffect(() => {
    if (!leafletMap.current) return;
    import('leaflet').then((L) => {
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
    });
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
          <span className="card-badge cb-green">5 verified · Riyadh, KSA</span>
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
          <div className="mli"><div className="mld" style={{ background: 'var(--accent)' }} />International</div>
          <div className="mli"><div className="mld" style={{ background: 'var(--blue)' }} />Domestic</div>
          <div className="mli"><div className="mld" style={{ background: 'var(--amber)' }} />Dom. &amp; Int&apos;l</div>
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

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels: ['Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun','Jul'],
        datasets: [
          {
            label: 'Enrolled',
            data: [140,148,155,158,162,165,168,172,175,180,185,188],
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
            data: [132,140,147,151,155,158,162,166,170,174,179,183],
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
            data: [80,81,82,82,83,83,84,84,85,85,85,85],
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
            ticks: { color: '#7a8698', font: { size: 10.5, family: "'Plus Jakarta Sans'" } },
          },
          y: {
            grid: { color: 'rgba(0,0,0,.04)' },
            ticks: { color: '#7a8698', font: { size: 10.5 } },
            min: 120,
            max: 200,
          },
          y2: {
            position: 'right',
            grid: { display: false },
            ticks: { color: '#7a8698', font: { size: 10.5 } },
            min: 70,
            max: 100,
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, []);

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

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: ['Recall', 'Skill', 'Strategic', 'Extended'],
        datasets: [{
          data: [42, 68, 55, 23],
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
  }, []);

  const rows = [
    { label: 'Recall',            pct: 22, count: 42 },
    { label: 'Skill / Concept',   pct: 36, count: 68 },
    { label: 'Strategic thinking',pct: 29, count: 55 },
    { label: 'Extended thinking', pct: 12, count: 23 },
  ];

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
                <span style={{ fontSize: 11, color: 'var(--txt0)', fontFamily: "'JetBrains Mono',monospace", fontWeight: 500, minWidth: 30, textAlign: 'right' }}>{r.count}</span>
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

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) { chartRef.current.destroy(); }

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels: ['Grade 1–3', 'Grade 4–6', 'Grade 7–9', 'Grade 10–12'],
        datasets: [{
          data: [48, 55, 46, 39],
          backgroundColor: ['#0e7f5a', '#1a6fd4', '#6d28d9', '#b45309'],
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
  }, []);

  const legendItems = [
    { color: 'var(--accent)',  label: 'Grade 1–3 (48)' },
    { color: 'var(--blue)',    label: 'Grade 4–6 (55)' },
    { color: 'var(--purple)',  label: 'Grade 7–9 (46)' },
    { color: 'var(--amber)',   label: 'Grade 10–12 (39)' },
  ];

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          <div className="card-dot" style={{ background: 'var(--blue)' }} />
          Student grade distribution
        </div>
        <span className="card-badge cb-blue">188 enrolled</span>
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

// ─── Main component ───────────────────────────────────────────────────────────

export default function RegionalAdminDashboard() {
  const navItems = [
    { label: 'Dashboard', active: true, badge: null, icon: (
      <svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2" width="5.5" height="5.5" rx="1.5"/><rect x="8.5" y="2" width="5.5" height="5.5" rx="1.5"/><rect x="2" y="8.5" width="5.5" height="5.5" rx="1.5"/><rect x="8.5" y="8.5" width="5.5" height="5.5" rx="1.5"/></svg>
    )},
    { label: 'Schools', active: false, badge: '10', icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M8 1.5L1.5 5.5V7H2.5V13.5H6V10H10V13.5H13.5V7H14.5V5.5L8 1.5Z"/></svg>
    )},
    { label: 'Regions', active: false, badge: null, icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6"/><path d="M8 2C8 2 10.5 5 10.5 8S8 14 8 14M8 2C8 2 5.5 5 5.5 8S8 14 8 14M2 8H14"/></svg>
    )},
    { label: 'Students', active: false, badge: '188', icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="5" r="2.8"/><path d="M1.5 13.5C1.5 11 3.5 9 6 9"/><circle cx="12" cy="9.5" r="2.2"/></svg>
    )},
  ];

  const analyticsNav = [
    { label: 'Reports', icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 14V6.5L6 2H14V14H2Z"/><path d="M6 2V6.5H2"/><path d="M5 10H11M5 12H9"/></svg>
    )},
    { label: 'Analytics', icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="2,12 5,7.5 8,9.5 11.5,4.5 14,6.5"/></svg>
    )},
    { label: 'Settings', icon: (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="2.5"/><path d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5"/></svg>
    )},
  ];

  const kpis = [
    {
      label: 'Total Schools', value: '10', stripe: 'var(--accent)',
      iconBg: 'var(--accent-lt)', iconColor: 'var(--accent)',
      delta: '▲ +2 this year', deltaClass: 'up', meta: 'East Region',
      icon: <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M9 2L16 6V7.5H14.5V15.5H11V11.5H7V15.5H3.5V7.5H2V6L9 2Z"/></svg>,
    },
    {
      label: 'Total Students', value: '188', stripe: 'var(--blue)',
      iconBg: 'var(--blue-lt)', iconColor: 'var(--blue)',
      delta: '▲ +14.2%', deltaClass: 'up', meta: 'vs last term',
      icon: <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="7" cy="6" r="3"/><path d="M1.5 15.5C1.5 12.5 4 10 7 10"/><circle cx="13" cy="10" r="2.5"/></svg>,
    },
    {
      label: 'Avg Performance', value: '85%', stripe: 'var(--purple)',
      iconBg: 'var(--purple-lt)', iconColor: 'var(--purple)',
      delta: '▲ +3.1%', deltaClass: 'up', meta: 'above target',
      icon: <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"><polyline points="2,13 5.5,8 9,10.5 13,5 16,7"/></svg>,
    },
    {
      label: 'Assignments', value: '1.2K', stripe: 'var(--amber)',
      iconBg: 'var(--amber-lt)', iconColor: 'var(--amber)',
      delta: '89% complete', deltaClass: 'warn', meta: 'this term',
      icon: <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 2.5H13A1.5 1.5 0 0 1 14.5 4V15.5A1.5 1.5 0 0 1 13 17H5A1.5 1.5 0 0 1 3.5 15.5V4A1.5 1.5 0 0 1 5 2.5Z"/><path d="M7 7.5H11M7 10.5H11M7 13.5H9.5"/></svg>,
    },
  ];

  const subjects = [
    { name: 'Mathematics',    pct: 91, color: 'var(--accent)' },
    { name: 'Islamic Studies',pct: 88, color: 'var(--blue)' },
    { name: 'Science',        pct: 87, color: 'var(--purple)' },
    { name: 'Arabic Language',pct: 83, color: 'var(--accent)' },
    { name: 'English',        pct: 79, color: 'var(--blue)' },
    { name: 'Social Studies', pct: 76, color: 'var(--amber)' },
  ];

  const topSchools = [
    { rank: '01', rankClass: 'gold',   name: 'Ajyal International',  meta: 'International · 32 students', barPct: 95, scoreColor: 'var(--accent)', score: '95%' },
    { rank: '02', rankClass: 'silver', name: 'Al-Kawthar Islamic',   meta: 'Domestic · 28 students',      barPct: 91, scoreColor: 'var(--accent)', score: '91%' },
    { rank: '03', rankClass: 'bronze', name: 'Khawarizmi Islamic',   meta: 'International · 25 students', barPct: 89, scoreColor: 'var(--blue)',   score: '89%' },
    { rank: '04', rankClass: '',       name: 'Maatri Riyadha 1',     meta: "Dom. & Int'l · 21 students",  barPct: 84, scoreColor: 'var(--blue)',   score: '84%' },
    { rank: '05', rankClass: '',       name: 'Riyadh Training',      meta: 'Domestic · 18 students',      barPct: 79, scoreColor: 'var(--amber)', score: '79%' },
  ];

  const pillClass: Record<SchoolType, string> = { intl: 't-intl', dom: 't-dom', mixed: 't-mixed' };

  return (
    <>
      {/* ── Scoped styles ── */}
      <style>{`
        .rad { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 14px; color: var(--txt0); display: flex; min-height: 100vh; background: var(--bg0); }

        /* CSS custom props */
        .rad {
          --bg0:#f4f6f9; --bg1:#ffffff; --bg2:#f8f9fb; --bg3:#f1f3f7; --bg4:#eaecf2;
          --border:#e4e7ee; --border2:#d0d5e0; --border3:#b8bfce;
          --txt0:#0f1623; --txt1:#3d4a5c; --txt2:#7a8698; --txt3:#b0b8c5;
          --accent:#0e7f5a; --accent-lt:#e8f7f2; --accent-mid:#1aab79; --accent-brdr:#b5e4d4;
          --blue:#1a6fd4; --blue-lt:#e8f1fc; --blue-brdr:#b3d0f5;
          --amber:#b45309; --amber-lt:#fef3e2; --amber-brdr:#fcd59a;
          --red:#c0392b; --red-lt:#fdecea; --red-brdr:#f8b8b3;
          --purple:#6d28d9; --purple-lt:#f0ebfe; --purple-brdr:#c4b0f8;
          --shadow-sm:0 1px 3px rgba(15,22,35,.06),0 1px 2px rgba(15,22,35,.04);
          --shadow-md:0 4px 12px rgba(15,22,35,.08),0 2px 4px rgba(15,22,35,.04);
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
        .rad .nav-badge { margin-left:auto; font-size:9px; background:var(--accent); color:#fff; padding:2px 6px; border-radius:20px; font-weight:700; font-family:'JetBrains Mono',monospace; }
        .rad .sb-bottom { padding:14px; border-top:1px solid var(--border); margin-top:auto; }
        .rad .sb-user { background:var(--bg2); border:1px solid var(--border); border-radius:10px; padding:11px 12px; display:flex; align-items:center; gap:10px; }
        .rad .sb-avatar { width:32px; height:32px; border-radius:50%; background:var(--accent); display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:800; color:#fff; flex-shrink:0; }
        .rad .sb-user-name { font-size:12px; font-weight:600; color:var(--txt0); }
        .rad .sb-user-role { font-size:10px; color:var(--txt2); margin-top:1px; }

        /* Main */
        .rad .main { flex:1; display:flex; flex-direction:column; overflow:auto; background:var(--bg0); min-width:0; }
        .rad .topbar { display:flex; align-items:center; justify-content:space-between; padding:13px 24px; background:var(--bg1); border-bottom:1px solid var(--border); box-shadow:var(--shadow-sm); position:sticky; top:0; z-index:100; }
        .rad .topbar-title { font-size:17px; font-weight:800; color:var(--txt0); letter-spacing:-0.4px; }
        .rad .topbar-sub   { font-size:11px; color:var(--txt2); margin-top:2px; }
        .rad .topbar-right { display:flex; align-items:center; gap:8px; }
        .rad .topbar-status { display:flex; align-items:center; gap:6px; padding:6px 12px; background:var(--accent-lt); border:1px solid var(--accent-brdr); border-radius:20px; font-size:11px; color:var(--accent); font-weight:600; }
        .rad .tb-btn { font-family:'Plus Jakarta Sans',sans-serif; font-size:12px; padding:7px 14px; border-radius:8px; border:1px solid var(--border2); background:var(--bg1); color:var(--txt1); cursor:pointer; display:flex; align-items:center; gap:6px; font-weight:500; transition:all .14s; box-shadow:var(--shadow-sm); }
        .rad .tb-btn:hover { border-color:var(--border3); color:var(--txt0); background:var(--bg2); }
        .rad .tb-btn.primary { background:var(--accent); color:#fff; border-color:var(--accent); font-weight:600; box-shadow:0 2px 8px rgba(14,127,90,.25); }
        .rad .tb-btn.primary:hover { background:var(--accent-mid); }

        /* Content */
        .rad .content { padding:20px 24px; display:flex; flex-direction:column; gap:18px; }

        /* KPI */
        .rad .kpi-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; }
        .rad .kpi { background:var(--bg1); border:1px solid var(--border); border-radius:12px; padding:16px 18px; display:flex; flex-direction:column; gap:10px; box-shadow:var(--shadow-sm); transition:box-shadow .2s,border-color .2s; position:relative; overflow:hidden; }
        .rad .kpi:hover { box-shadow:var(--shadow-md); border-color:var(--border2); }
        .rad .kpi-stripe { position:absolute; top:0; left:0; right:0; height:3px; border-radius:12px 12px 0 0; }
        .rad .kpi-top { display:flex; align-items:flex-start; justify-content:space-between; }
        .rad .kpi-label { font-size:11px; color:var(--txt2); font-weight:600; letter-spacing:.3px; text-transform:uppercase; }
        .rad .kpi-icon { width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
        .rad .kpi-icon svg { width:18px; height:18px; }
        .rad .kpi-val { font-size:30px; font-weight:800; color:var(--txt0); letter-spacing:-1px; line-height:1; }
        .rad .kpi-footer { display:flex; align-items:center; justify-content:space-between; }
        .rad .kpi-delta { font-size:10.5px; font-weight:700; padding:3px 7px; border-radius:20px; }
        .rad .kpi-delta.up   { background:var(--accent-lt); color:var(--accent); border:1px solid var(--accent-brdr); }
        .rad .kpi-delta.warn { background:var(--amber-lt);  color:var(--amber);  border:1px solid var(--amber-brdr); }
        .rad .kpi-meta { font-size:10.5px; color:var(--txt3); font-weight:500; }

        /* Card */
        .rad .card { background:var(--bg1); border:1px solid var(--border); border-radius:12px; overflow:hidden; box-shadow:var(--shadow-sm); }
        .rad .card-head { padding:13px 18px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; }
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
        .rad #map { height:310px; width:100%; }
        .rad .map-wrap { position:relative; }
        .rad .map-tt { position:absolute; background:var(--bg1); border:1px solid var(--border2); border-radius:10px; padding:11px 14px; font-size:11.5px; pointer-events:none; z-index:2000; min-width:180px; box-shadow:var(--shadow-md); }
        .rad .tt-name { font-weight:700; color:var(--txt0); margin-bottom:7px; font-size:12.5px; }
        .rad .tt-row { display:flex; justify-content:space-between; gap:14px; color:var(--txt2); margin-top:4px; font-size:11px; }
        .rad .tt-val { color:var(--txt0); font-weight:600; font-family:'JetBrains Mono',monospace; font-size:11px; }
        .rad .map-lgnd { position:absolute; bottom:12px; left:12px; background:rgba(255,255,255,.95); border:1px solid var(--border); border-radius:10px; padding:9px 13px; z-index:999; box-shadow:var(--shadow-sm); }
        .rad .map-lgnd-lbl { font-size:9px; letter-spacing:1px; text-transform:uppercase; color:var(--txt2); margin-bottom:6px; font-weight:600; }
        .rad .mli { display:flex; align-items:center; gap:7px; font-size:11px; color:var(--txt1); margin-top:4px; font-weight:500; }
        .rad .mld { width:9px; height:9px; border-radius:50%; flex-shrink:0; }
        .rad .map-counter { position:absolute; top:12px; right:12px; background:rgba(255,255,255,.95); border:1px solid var(--border); border-radius:8px; padding:6px 11px; font-size:11px; color:var(--txt2); z-index:999; box-shadow:var(--shadow-sm); font-weight:500; display:flex; align-items:center; gap:5px; }
        .rad .map-counter span { color:var(--accent); font-family:'JetBrains Mono',monospace; font-weight:700; }

        /* Leaflet overrides */
        .rad .leaflet-container { background:var(--bg3) !important; }
        .rad .leaflet-control-zoom a { background:var(--bg1) !important; color:var(--txt1) !important; border-color:var(--border2) !important; }
        .rad .leaflet-control-attribution { background:rgba(255,255,255,.85) !important; color:var(--txt3) !important; font-size:9px !important; }

        /* Perf bars */
        .rad .perf-list { display:flex; flex-direction:column; gap:12px; }
        .rad .perf-row  { display:flex; flex-direction:column; gap:5px; }
        .rad .perf-head { display:flex; justify-content:space-between; align-items:center; }
        .rad .perf-subj { font-size:12px; color:var(--txt1); font-weight:600; }
        .rad .perf-pct  { font-size:11.5px; color:var(--txt0); font-family:'JetBrains Mono',monospace; font-weight:500; }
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
        .rad .ts-rank { font-size:11px; font-weight:800; color:var(--txt3); font-family:'JetBrains Mono',monospace; width:20px; flex-shrink:0; text-align:center; }
        .rad .ts-rank.gold   { color:#c59b2e; }
        .rad .ts-rank.silver { color:#778ca3; }
        .rad .ts-rank.bronze { color:#b57040; }
        .rad .ts-info { flex:1; min-width:0; }
        .rad .ts-name { font-size:12.5px; font-weight:600; color:var(--txt0); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .rad .ts-meta { font-size:10.5px; color:var(--txt2); margin-top:2px; }
        .rad .ts-bar-wrap { width:64px; flex-shrink:0; }
        .rad .ts-bar-track { height:4px; border-radius:2px; background:var(--bg3); overflow:hidden; }
        .rad .ts-bar-fill  { height:100%; border-radius:2px; }
        .rad .ts-score { font-size:12.5px; font-weight:700; font-family:'JetBrains Mono',monospace; flex-shrink:0; min-width:36px; text-align:right; }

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
        .rad .score-high { color:var(--accent); font-family:'JetBrains Mono',monospace; font-weight:600; font-size:12px; }
        .rad .score-mid  { color:var(--blue);   font-family:'JetBrains Mono',monospace; font-weight:600; font-size:12px; }
        .rad .score-low  { color:var(--amber);  font-family:'JetBrains Mono',monospace; font-weight:600; font-size:12px; }

        /* Grids */
        .rad .row-map      { display:grid; grid-template-columns:minmax(0,1.65fr) minmax(0,1fr); gap:14px; }
        .rad .row-analytics{ display:grid; grid-template-columns:minmax(0,1.4fr) minmax(0,1fr); gap:14px; }
        .rad .row-bottom   { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:14px; }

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
        {/* ── SIDEBAR ── */}
        <nav className="sidebar">
          <div className="sb-logo">
            <div className="sb-logo-icon">
              <svg viewBox="0 0 18 18" fill="none" style={{ color: 'white' }}>
                <path d="M9 2L15.5 5.5V12.5L9 16L2.5 12.5V5.5L9 2Z" stroke="white" strokeWidth="1.8" fill="none"/>
                <circle cx="9" cy="9" r="2.5" fill="white"/>
              </svg>
            </div>
            <div>
              <div className="sb-logo-name">Maatri</div>
              <div className="sb-logo-sub">Assessment Portal</div>
            </div>
          </div>

          <div style={{ padding: '12px 14px 0' }}>
            <div className="sb-region">
              <div className="sb-region-lbl">Active Region</div>
              <div className="sb-region-val">East Region</div>
              <div className="sb-region-sub">
                <div className="live-dot" />
                <span>All systems operational</span>
              </div>
            </div>
          </div>

          <div className="sb-nav">
            <div className="sb-sec-lbl">Main</div>
            {navItems.map((n) => (
              <div key={n.label} className={`nav-item${n.active ? ' active' : ''}`}>
                {n.icon}
                {n.label}
                {n.badge && <span className="nav-badge">{n.badge}</span>}
              </div>
            ))}

            <div className="sb-sec-lbl">Analytics</div>
            {analyticsNav.map((n) => (
              <div key={n.label} className="nav-item">
                {n.icon}
                {n.label}
              </div>
            ))}
          </div>

          <div className="sb-bottom">
            <div className="sb-user">
              <div className="sb-avatar">ER</div>
              <div>
                <div className="sb-user-name">East Region Admin</div>
                <div className="sb-user-role">Regional Administrator</div>
              </div>
            </div>
          </div>
        </nav>

        {/* ── MAIN ── */}
        <div className="main">

          {/* Topbar */}
          <div className="topbar">
            <div>
              <div className="topbar-title">Regional Admin Dashboard</div>
              <div className="topbar-sub">East Region · Real-time analytics and school performance overview</div>
            </div>
            <div className="topbar-right">
              <div className="topbar-status"><div className="live-dot" />Live · Updated just now</div>
              <button className="tb-btn">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M8 1V11M4 7L8 11L12 7M2 14H14"/></svg>
                Export
              </button>
              <button className="tb-btn">Q1 2025</button>
              <button className="tb-btn primary">+ Add School</button>
            </div>
          </div>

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

            {/* Map + Subject perf */}
            <div className="row-map">
              <MapCard />

              <div className="card">
                <div className="card-head">
                  <div className="card-title">
                    <div className="card-dot" style={{ background: 'var(--purple)' }} />
                    Subject performance
                  </div>
                  <span className="card-badge cb-muted">Term average</span>
                </div>
                <div className="card-body" style={{ paddingTop: 14 }}>
                  <div className="perf-list">
                    {subjects.map((s) => (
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
                      <div className="mini-stat-val" style={{ color: 'var(--accent)' }}>6</div>
                      <div className="mini-stat-lbl">Subjects</div>
                    </div>
                    <div className="mini-stat">
                      <div className="mini-stat-val">84%</div>
                      <div className="mini-stat-lbl">Region avg</div>
                    </div>
                    <div className="mini-stat">
                      <div className="mini-stat-val" style={{ color: 'var(--amber)' }}>2</div>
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
                  <span className="card-badge cb-green">10 schools</span>
                </div>
                <div className="card-actions">
                  <button className="tb-btn" style={{ fontSize: 11, padding: '5px 11px' }}>Filter</button>
                  <button className="tb-btn" style={{ fontSize: 11, padding: '5px 11px' }}>Sort</button>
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
                    {SCHOOL_ROWS.map((r) => (
                      <tr key={r.name}>
                        <td style={{ fontWeight: 600 }}>{r.name}</td>
                        <td style={{ color: 'var(--txt2)' }}>{r.address}</td>
                        <td style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 11, color: 'var(--txt2)' }}>{r.phone}</td>
                        <td style={{ fontFamily: "'JetBrains Mono',monospace", fontWeight: 500 }}>{r.students}</td>
                        <td><span className={r.perfClass}>{r.perf}</span></td>
                        <td style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 11, color: 'var(--txt1)' }}>{r.lexile}</td>
                        <td><span className={`type-pill ${pillClass[r.type]}`}>{r.typeLabel}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: '11px 18px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg2)' }}>
                <span style={{ fontSize: 11.5, color: 'var(--txt2)' }}>Showing 7 of 10 schools</span>
                <button className="tb-btn" style={{ fontSize: 11.5, padding: '6px 12px' }}>View all schools →</button>
              </div>
            </div>

          </div>{/* /content */}
        </div>{/* /main */}
      </div>
    </>
  );
}
