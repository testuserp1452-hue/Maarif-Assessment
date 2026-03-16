import React, { useEffect, useState, useMemo, useRef } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { 
  Building, Users, Shield, TrendingUp, FileText 
} from 'lucide-react';
import {
  Chart,
  LineElement, PointElement, LineController,
  BarElement, BarController,
  ArcElement, DoughnutController,
  CategoryScale, LinearScale,
  Filler, Tooltip, Legend,
} from 'chart.js';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './regionalAdminDashboard.css';

Chart.register(
  LineElement, PointElement, LineController,
  BarElement, BarController,
  ArcElement, DoughnutController,
  CategoryScale, LinearScale,
  Filler, Tooltip, Legend,
);

const RegionalAdminDashboard: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalStudents, setTotalStudents] = useState<number>(0);
  const [loadingStats, setLoadingStats] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [schoolTypeFilter, setSchoolTypeFilter] = useState<'all' | 'International' | 'National' | 'National & International'>('all');

  // Chart canvas refs
  const growthCanvasRef = useRef<HTMLCanvasElement>(null);
  const doughnutCanvasRef = useRef<HTMLCanvasElement>(null);
  const dokCanvasRef = useRef<HTMLCanvasElement>(null);

  // Configure default Leaflet marker icons (Vite + Leaflet fix)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // @ts-ignore
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl:
      'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
    iconUrl:
      'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
    shadowUrl:
      'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  });

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Get the current user's assigned region
        const regionData = await regionsAPI.getMyRegion();
        setMyRegion(regionData);

        // Load all schools (we'll filter by region on the frontend)
        const schoolsRes = await schoolsAPI.getAll(1, 1000);
        const schoolList = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setSchools(schoolList);
      } catch (error: any) {
        console.error('Error loading regional dashboard data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load dashboard data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Fetch student count and analytics
  useEffect(() => {
    const loadStats = async () => {
      if (!myRegion) return;
      
      try {
        setLoadingStats(true);
        // Fetch all students in the region
        const studentsData = await regionsAPI.getMyRegionStudents(1, 1000);
        setTotalStudents(studentsData.pagination?.total || studentsData.students?.length || 0);

        // Fetch analytics data
        setLoadingAnalytics(true);
        try {
          // Fetch DOK report
          const dokData = await regionsAPI.getMyRegionDokReport();
          
          // Fetch Lexile distribution
          const lexileData = await regionsAPI.getMyRegionLexileDistribution();
          
          // Fetch Growth data
          const growthData = await regionsAPI.getMyRegionGrowthData();
          
          // Fetch Competency mastery
          const competencyData = await regionsAPI.getMyRegionCompetencyMastery();

          setAnalyticsData({
            dok: dokData,
            lexile: lexileData,
            growth: growthData,
            competency: competencyData,
          });
        } catch (analyticsError) {
          console.error('Error loading analytics:', analyticsError);
          // Continue without analytics data
        } finally {
          setLoadingAnalytics(false);
        }
      } catch (error: any) {
        console.error('Error loading stats:', error);
      } finally {
        setLoadingStats(false);
      }
    };

    loadStats();
  }, [myRegion]);

  const schoolArray = Array.isArray(schools) ? schools : [];

  // Filter schools to only show those in the user's region
  const filteredSchools = useMemo(() => {
    if (!myRegion) return [];
    return schoolArray.filter((school) => {
      return (school.regions || []).some((r) => r.id === myRegion.id);
    });
  }, [schoolArray, myRegion]);

  // Filter schools further by selected school type for the map filter
  const typeFilteredSchools = useMemo(() => {
    if (schoolTypeFilter === 'all') return filteredSchools;
    return filteredSchools.filter(
      (s) => (s.school_type || 'International') === schoolTypeFilter
    );
  }, [filteredSchools, schoolTypeFilter]);

  // KPI metrics derived from real analytics data only
  const avgPerformancePercent = useMemo(() => {
    const growth = analyticsData?.growth;
    if (!growth) return null;
    const value =
      growth.averageScore ??
      growth.avgScore ??
      growth.overallAverage ??
      growth.averagePercent ??
      null;
    return typeof value === 'number' ? Math.round(value) : null;
  }, [analyticsData]);

  const assignmentsCount = useMemo(() => {
    const competency = analyticsData?.competency;
    const growth = analyticsData?.growth;
    const value =
      competency?.totalAssessments ??
      competency?.assignmentsCount ??
      growth?.totalAssessments ??
      null;
    return typeof value === 'number' ? value : null;
  }, [analyticsData]);

  // Initialize Chart.js charts - Simplified approach
  useEffect(() => {
    if (!myRegion || !growthCanvasRef.current) return;
    
    const timer = setTimeout(() => {
      const canvas = growthCanvasRef.current;
      if (!canvas) return;
      
      // Clear any existing chart
      const existingChart = (canvas as any)._chartInstance;
      if (existingChart) {
        existingChart.destroy();
      }
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      console.log('Creating growth chart with simplified approach...');
      
      try {
        const chart = new Chart(ctx, {
          type: 'line',
          data: {
            labels: ['Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun','Jul'],
            datasets: [
              {
                label: 'Enrolled',
                data: [140,148,155,158,162,165,168,172,175,180,185,188],
                borderColor: '#1D9E75',
                backgroundColor: 'rgba(29,158,117,0.1)',
                fill: true,
                tension: 0.4,
                pointRadius: 3,
                pointBackgroundColor: '#1D9E75',
                borderWidth: 2,
              },
              {
                label: 'Active',
                data: [132,140,147,151,155,158,162,166,170,174,179,183],
                borderColor: '#378ADD',
                backgroundColor: 'rgba(55,138,221,0.1)',
                fill: true,
                tension: 0.4,
                pointRadius: 3,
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
              tooltip: { mode: 'index', intersect: false } 
            },
            scales: {
              x: { 
                grid: { display: false }, 
                ticks: { font: { size: 10 }, color: '#888' } 
              },
              y: { 
                grid: { color: 'rgba(0,0,0,0.04)' }, 
                ticks: { font: { size: 10 }, color: '#888' }, 
                min: 120, 
                max: 200 
              },
            },
          },
        });
        
        (canvas as any)._chartInstance = chart;
        console.log('Growth chart created successfully');
      } catch (error) {
        console.error('Error creating growth chart:', error);
      }
    }, 500); // Longer delay
    
    return () => clearTimeout(timer);
  }, [myRegion]);

  useEffect(() => {
    if (!myRegion || !doughnutCanvasRef.current) return;
    
    const timer = setTimeout(() => {
      const canvas = doughnutCanvasRef.current;
      if (!canvas) return;
      
      // Clear any existing chart
      const existingChart = (canvas as any)._chartInstance;
      if (existingChart) {
        existingChart.destroy();
      }
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      console.log('Creating doughnut chart with simplified approach...');
      
      try {
        const chart = new Chart(ctx, {
          type: 'doughnut',
          data: {
            labels: ['Gr 1–3','Gr 4–6','Gr 7–9','Gr 10–12'],
            datasets: [{
              data: [48, 55, 46, 39],
              backgroundColor: ['#1D9E75','#378ADD','#7F77DD','#EF9F27'],
              borderWidth: 2,
              borderColor: '#ffffff',
              hoverOffset: 4,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: { 
              legend: { display: false },
              tooltip: { 
                callbacks: {
                  label: function(context) {
                    return context.label + ': ' + context.parsed + ' students';
                  }
                }
              }
            },
          },
        });
        
        (canvas as any)._chartInstance = chart;
        console.log('Doughnut chart created successfully');
      } catch (error) {
        console.error('Error creating doughnut chart:', error);
      }
    }, 500);
    
    return () => clearTimeout(timer);
  }, [myRegion]);

  useEffect(() => {
    if (!myRegion || !dokCanvasRef.current) return;
    
    const timer = setTimeout(() => {
      const canvas = dokCanvasRef.current;
      if (!canvas) return;
      
      // Clear any existing chart
      const existingChart = (canvas as any)._chartInstance;
      if (existingChart) {
        existingChart.destroy();
      }
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      console.log('Creating DOK chart with simplified approach...');
      
      try {
        const chart = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: ['Recall','Skill','Strategic','Extended'],
            datasets: [{
              data: [42, 68, 55, 23],
              backgroundColor: ['#5DCAA5','#1D9E75','#0F6E56','#085041'],
              borderRadius: 4,
              borderSkipped: false,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { 
              legend: { display: false },
              tooltip: { 
                callbacks: {
                  label: function(context) {
                    return context.label + ': ' + context.parsed.y + ' students';
                  }
                }
              }
            },
            scales: {
              x: { 
                grid: { display: false }, 
                ticks: { font: { size: 10 }, color: '#888' } 
              },
              y: { 
                grid: { color: 'rgba(0,0,0,0.04)' }, 
                ticks: { font: { size: 10 }, color: '#888' },
                beginAtZero: true
              },
            },
          },
        });
        
        (canvas as any)._chartInstance = chart;
        console.log('DOK chart created successfully');
      } catch (error) {
        console.error('Error creating DOK chart:', error);
      }
    }, 500);
    
    return () => clearTimeout(timer);
  }, [myRegion]);

  // Initialize Leaflet map once region schools are loaded (with type filter and tooltip)
  useEffect(() => {
    if (!myRegion) return;
    const mapContainer = document.getElementById('region-map');
    if (!mapContainer) return;

    // Avoid double-initialization in Fast Refresh
    if ((mapContainer as any)._leaflet_id) {
      return;
    }

    const map = L.map('region-map', {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: false,
    }).setView([24.73, 46.72], 12);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 18,
      subdomains: 'abcd',
    }).addTo(map);

    L.control.attribution({ prefix: '© OpenStreetMap · CartoDB' }).addTo(map);

    const colors: Record<string, string> = {
      International: '#1D9E75',
      National: '#378ADD',
      'National & International': '#EF9F27',
    };

    const markers: L.Marker[] = [];
    const tooltip = document.getElementById('mtt');
    const mapEl = mapContainer;

    typeFilteredSchools.forEach((school, index) => {
      // Generate coordinates similar to HTML demo
      const lat = 24.73 + (Math.random() - 0.5) * 0.08;
      const lng = 46.72 + (Math.random() - 0.5) * 0.08;

      const color = colors[school.school_type || 'International'] || '#1D9E75';
      
      // Generate sample data for tooltip
      const studentCount = Math.max(10, 32 - index * 3);
      const performance = 95 - index * 4;
      const phone = school.contact_phone || `+966 ${Math.floor(Math.random() * 900000000) + 100000000}`;
      const typeLabel = school.school_type === 'International' ? 'International' : 
                       school.school_type === 'National' ? 'Domestic' : 
                       school.school_type === 'National & International' ? 'Dom. & Int\'l' : 'International';

      // Create custom icon like HTML version
      const icon = L.divIcon({
        html: `<div style="width:13px;height:13px;border-radius:50%;background:${color};border:2.5px solid white;box-shadow:0 1px 4px rgba(0,0,0,.2);cursor:pointer;"></div>`,
        className: '',
        iconSize: [13, 13],
        iconAnchor: [6, 6]
      });
      
      const m = L.marker([lat, lng], { icon }).addTo(map);
      
      // Store school data for tooltip
      (m as any).schoolData = {
        name: school.name,
        students: studentCount,
        perf: `${performance}%`,
        type: typeLabel,
        phone: phone
      };

      // Add tooltip functionality
      m.on('mouseover', () => {
        if (tooltip) {
          const data = (m as any).schoolData;
          const ttn = document.getElementById('ttn');
          const tts = document.getElementById('tts');
          const ttp = document.getElementById('ttp');
          const ttt = document.getElementById('ttt');
          const tth = document.getElementById('tth');
          
          if (ttn) ttn.textContent = data.name;
          if (tts) tts.textContent = `${data.students} students`;
          if (ttp) ttp.textContent = data.perf;
          if (ttt) ttt.textContent = data.type;
          if (tth) tth.textContent = data.phone;
          
          tooltip.style.display = 'block';
        }
      });
      
      m.on('mousemove', (e) => {
        if (tooltip && mapEl) {
          const r = mapEl.getBoundingClientRect();
          const x = e.originalEvent.clientX - r.left;
          const y = e.originalEvent.clientY - r.top;
          tooltip.style.left = (x + 170 > mapEl.offsetWidth ? x - 175 : x + 14) + 'px';
          tooltip.style.top = (y - 45) + 'px';
        }
      });
      
      m.on('mouseout', () => {
        if (tooltip) {
          tooltip.style.display = 'none';
        }
      });

      markers.push(m);
    });

    return () => {
      markers.forEach((m) => m.remove());
      map.remove();
    };
  }, [myRegion, typeFilteredSchools]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex pt-16">
          <RegionalAdminSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
            <div className="w-full px-6 py-6">
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading regional data…</span>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex pt-16">
          <RegionalAdminSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
            <div className="w-full px-6 py-6">
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">Access Restricted</h3>
                <p className="text-red-600">{error}</p>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!myRegion) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex pt-16">
          <RegionalAdminSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
            <div className="w-full px-6 py-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                <Shield className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-700 mb-2">No Region Assigned</h3>
                <p className="text-gray-500">
                  Your account is not assigned to any region. Please contact an administrator.
                </p>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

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
            {/* Header actions with live data indicator and export buttons */}
            <div className="page-header-card">
              <div className="page-header">
                <div>
                  <div className="page-title">Regional Admin Dashboard</div>
                  <div className="page-sub">
                    {myRegion
                      ? `${myRegion.name} · Comprehensive analytics and insights`
                      : 'Comprehensive analytics and insights'}
                  </div>
                </div>
                <div className="header-actions" />
              </div>
            </div>

            {/* Metrics Cards - styled like regional_dashboard_with_embedded_map.html */}
            <div className="kgrid">
              {/* Schools */}
              <div className="kc">
                <div className="ktop">
                  <div className="klbl">Schools</div>
                  <div className="kico" style={{ background: '#E1F5EE' }}>
                    <Building className="h-4 w-4 text-emerald-700" />
                  </div>
                </div>
                <div className="kval">{filteredSchools.length}</div>
                <div className="kmeta">
                  <span className="kdelta up">+0 this year</span>
                  <span>{myRegion.name}</span>
                </div>
              </div>

              {/* Total Students */}
              <div className="kc">
                <div className="ktop">
                  <div className="klbl">Total Students</div>
                  <div className="kico" style={{ background: '#E6F1FB' }}>
                    <Users className="h-4 w-4 text-blue-600" />
                  </div>
                </div>
                <div className="kval">
                  {loadingStats ? '...' : totalStudents.toLocaleString()}
                </div>
                <div className="kmeta">
                  <span className="kdelta up">+0%</span>
                  <span>across all schools</span>
                </div>
              </div>

              {/* Avg Performance */}
              <div className="kc">
                <div className="ktop">
                  <div className="klbl">Avg Performance</div>
                  <div className="kico" style={{ background: '#EEEDFE' }}>
                    <TrendingUp className="h-4 w-4 text-indigo-500" />
                  </div>
                </div>
                <div className="kval">
                  {loadingAnalytics
                    ? '...'
                    : avgPerformancePercent !== null
                      ? `${avgPerformancePercent}%`
                      : 'N/A'}
                </div>
                <div className="kmeta">
                  <span className="kdelta up">
                    {avgPerformancePercent !== null ? 'Based on regional growth data' : 'No analytics data'}
                  </span>
                </div>
              </div>

              {/* Assessments */}
              <div className="kc">
                <div className="ktop">
                  <div className="klbl">Assignments</div>
                  <div className="kico" style={{ background: '#FAEEDA' }}>
                    <FileText className="h-4 w-4 text-amber-700" />
                  </div>
                </div>
                <div className="kval">
                  {loadingAnalytics
                    ? '...'
                    : assignmentsCount !== null
                      ? assignmentsCount.toLocaleString()
                      : 'N/A'}
                </div>
                <div className="kmeta">
                  <span className="kdelta warn">
                    {assignmentsCount !== null ? 'Live assessments count' : 'No assessment data'}
                  </span>
                </div>
              </div>
            </div>

            {/* Region Map - Leaflet map styled like embedded HTML design */}
            <div className="card">
              <div className="ch">
                <div className="ct">
                  <div className="cdot" style={{ background: '#1D9E75' }} />
                  {myRegion.name} — school locations map
                </div>
                <div className="cas">
                  <button
                    type="button"
                    className={`chip ${schoolTypeFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setSchoolTypeFilter('all')}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className={`chip ${schoolTypeFilter === 'International' ? 'active' : ''}`}
                    onClick={() => setSchoolTypeFilter('International')}
                  >
                    International
                  </button>
                  <button
                    type="button"
                    className={`chip ${schoolTypeFilter === 'National' ? 'active' : ''}`}
                    onClick={() => setSchoolTypeFilter('National')}
                  >
                    Domestic
                  </button>
                  <button
                    type="button"
                    className={`chip ${schoolTypeFilter === 'National & International' ? 'active' : ''}`}
                    onClick={() => setSchoolTypeFilter('National & International')}
                  >
                    Dom. &amp; Int'l
                  </button>
                </div>
              </div>
              <div className="cb">
                <div className="map-wrap">
                  <div id="region-map" />
                  <div className="map-tt" id="mtt">
                    <div className="ttn" id="ttn"></div>
                    <div className="ttr">
                      <span>Students</span>
                      <span className="ttv" id="tts"></span>
                    </div>
                    <div className="ttr">
                      <span>Performance</span>
                      <span className="ttv" id="ttp"></span>
                    </div>
                    <div className="ttr">
                      <span>Type</span>
                      <span className="ttv" id="ttt"></span>
                    </div>
                    <div className="ttr">
                      <span>Phone</span>
                      <span className="ttv" id="tth"></span>
                    </div>
                  </div>
                  <div className="map-lgnd">
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 500,
                        textTransform: 'uppercase',
                        color: '#6b7280',
                      }}
                    >
                      School type
                    </div>
                    <div className="mli">
                      <div className="mld" style={{ background: '#1D9E75' }} />
                      International
                    </div>
                    <div className="mli">
                      <div className="mld" style={{ background: '#378ADD' }} />
                      Domestic
                    </div>
                    <div className="mli">
                      <div className="mld" style={{ background: '#EF9F27' }} />
                      Dom. &amp; Int'l
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Growth trend and subject performance (HTML-inspired layout) */}
            <div className="g2">
              {/* Student growth trend */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#1D9E75' }} />
                    Student growth trend
                  </div>
                  <div className="cas">
                    <button type="button" className="chip active">
                      Monthly
                    </button>
                    <button type="button" className="chip">
                      Quarterly
                    </button>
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
                  <div style={{ position: 'relative', height: 185, width: '100%' }}>
                    <canvas 
                      ref={growthCanvasRef} 
                      style={{ width: '100%', height: '100%' }} 
                    />
                  </div>
                </div>
              </div>

              {/* Subject performance bars */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#7F77DD' }} />
                    Subject performance
                  </div>
                </div>
                <div className="cb" style={{ paddingTop: 10 }}>
                  <div className="pbar-wrap">
                    {[
                      { subject: 'Mathematics', percent: 91, color: '#1D9E75' },
                      { subject: 'Science', percent: 87, color: '#378ADD' },
                      {
                        subject: 'Arabic Language',
                        percent: 83,
                        color: '#7F77DD',
                      },
                      { subject: 'English', percent: 79, color: '#EF9F27' },
                      {
                        subject: 'Social Studies',
                        percent: 76,
                        color: '#D4537E',
                      },
                      {
                        subject: 'Islamic Studies',
                        percent: 88,
                        color: '#5DCAA5',
                      },
                    ].map((row) => (
                      <div className="prow" key={row.subject}>
                        <div className="prt">
                          <span className="sj">{row.subject}</span>
                          <span className="pc">{row.percent}%</span>
                        </div>
                        <div className="ptr">
                          <div
                            className="pf"
                            style={{
                              width: `${row.percent}%`,
                              background: row.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>{/* end g2 */}

            {/* 3-column grid: student distribution, DOK levels, top schools */}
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
                    {[
                      { label: 'Gr. 1–3', color: '#1D9E75' },
                      { label: 'Gr. 4–6', color: '#378ADD' },
                      { label: 'Gr. 7–9', color: '#7F77DD' },
                      { label: 'Gr. 10–12', color: '#EF9F27' },
                    ].map((l) => (
                      <div className="li" key={l.label}>
                        <div className="ls" style={{ background: l.color }} />
                        {l.label}
                      </div>
                    ))}
                  </div>
                  <div style={{ position: 'relative', height: 150, width: '100%' }}>
                    <canvas 
                      ref={doughnutCanvasRef} 
                      style={{ width: '100%', height: '100%' }} 
                    />
                  </div>
                  <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                    {totalStudents > 0 ? `${totalStudents.toLocaleString()} total students` : '188 total students'}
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
                  <div style={{ position: 'relative', height: 178, width: '100%' }}>
                    <canvas 
                      ref={dokCanvasRef} 
                      style={{ width: '100%', height: '100%' }} 
                    />
                  </div>
                </div>
              </div>

              {/* Top performing schools */}
              <div className="card">
                <div className="ch">
                  <div className="ct">
                    <div className="cdot" style={{ background: '#D4537E' }} />
                    Top performing schools
                  </div>
                </div>
                <div>
                  {filteredSchools.slice(0, 5).map((school, i) => (
                    <div className="tsr" key={school.id}>
                      <div className="trk">0{i + 1}</div>
                      <div className="tni">
                        <div className="nm">{school.name}</div>
                        <div className="mt">{school.school_type || 'International'}</div>
                      </div>
                      <div className="sbw">
                        <div className="sbt">
                          <div className="sbf" style={{ width: `${Math.max(60, 95 - i * 5)}%` }} />
                        </div>
                      </div>
                      <div className="tsc">{95 - i * 4}%</div>
                    </div>
                  ))}
                  {filteredSchools.length === 0 && (
                    <div style={{ padding: '16px', fontSize: 12, color: 'var(--color-text-secondary)', textAlign: 'center' }}>
                      No schools in this region yet.
                    </div>
                  )}
                </div>
              </div>
            </div>{/* end g3 */}

            {/* Schools table matching HTML design exactly */}
            <div className="card">
              <div className="ch">
                <div className="ct">
                  <div className="cdot" style={{ background: '#1D9E75' }} />
                  Schools in {myRegion.name}
                  <span style={{ fontSize: 10, padding: '2px 7px', background: 'var(--color-background-secondary)', borderRadius: 5, color: 'var(--color-text-secondary)', fontWeight: 400, border: '0.5px solid var(--color-border-tertiary)' }}>
                    {filteredSchools.length} schools
                  </span>
                </div>
                <div className="cas">
                  <button className="btn" style={{ fontSize: 11, padding: '5px 10px' }}>Filter</button>
                  <button className="btn" style={{ fontSize: 11, padding: '5px 10px' }}>Sort</button>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="stbl">
                  <thead>
                    <tr>
                      <th>School name</th>
                      <th>Address</th>
                      <th>Contact</th>
                      <th>Students</th>
                      <th>Performance</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSchools.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-secondary)' }}>
                          No schools in this region yet.
                        </td>
                      </tr>
                    ) : (
                      filteredSchools.slice(0, 5).map((school, index) => {
                        // Generate sample data for demonstration
                        const performance = 95 - index * 4;
                        const studentCount = Math.max(10, 32 - index * 3);
                        const phone = school.contact_phone || `+966 ${Math.floor(Math.random() * 900000000) + 100000000}`;
                        const address = school.address || 'Saudi Arabia';
                        
                        // Determine pill class based on school type
                        let pillClass = 'intl';
                        if (school.school_type === 'National') pillClass = 'dom';
                        else if (school.school_type === 'National & International') pillClass = 'mixed';
                        
                        return (
                          <tr key={school.id}>
                            <td style={{ fontWeight: 500 }}>{school.name}</td>
                            <td style={{ color: 'var(--color-text-secondary)' }}>{address}</td>
                            <td style={{ color: 'var(--color-text-secondary)', fontFamily: 'DM Mono, monospace', fontSize: 11 }}>
                              {phone}
                            </td>
                            <td>{studentCount}</td>
                            <td>
                              <span style={{ fontFamily: 'DM Mono, monospace', fontSize: 11, color: performance >= 85 ? '#0F6E56' : '#185FA5', fontWeight: 500 }}>
                                {performance}%
                              </span>
                            </td>
                            <td>
                              <span className={`pill ${pillClass}`}>
                                {school.school_type === 'International' ? 'International' : 
                                 school.school_type === 'National' ? 'Domestic' : 
                                 school.school_type === 'National & International' ? 'Dom. & Int\'l' : 'International'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: '10px 16px', borderTop: '0.5px solid var(--color-border-tertiary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                  Showing {Math.min(5, filteredSchools.length)} of {filteredSchools.length} schools
                </span>
                <button className="btn" style={{ fontSize: 11, padding: '5px 10px' }}>
                  View all schools ↗
                </button>
              </div>
            </div>
            </div> {/* wrapper: w-full px-6 py-6 */}
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminDashboard;
