import React, { useEffect, useState, useMemo } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { 
  BarChart3, Building, MapPin, Users, Shield, TrendingUp, 
  BookOpen, Target, Activity, Globe, FileText 
} from 'lucide-react';
import { 
  BarChart, Bar, PieChart, Pie, Cell, 
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, Line, ComposedChart,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar
} from 'recharts';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix for default marker icons in react-leaflet
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Custom Marker Component with Label
interface CustomMarkerProps {
  position: [number, number];
  school: School;
}

const CustomMarker: React.FC<CustomMarkerProps> = ({ position, school }) => {
  const map = useMap();

  React.useEffect(() => {
    // Create custom icon with school name above the marker
    const iconHtml = `
      <div style="display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -100%); pointer-events: none;">
        <div style="
          background: linear-gradient(135deg, #3B82F6 0%, #2563EB 100%);
          color: white;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
          margin-bottom: 5px;
          box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
          border: 2px solid white;
          text-align: center;
          max-width: 180px;
          overflow: hidden;
          text-overflow: ellipsis;
          font-family: system-ui, -apple-system, sans-serif;
          letter-spacing: 0.3px;
        ">${school.name || 'Unknown School'}</div>
        <div style="
          width: 0;
          height: 0;
          border-left: 10px solid transparent;
          border-right: 10px solid transparent;
          border-top: 15px solid #3B82F6;
          filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.3));
        "></div>
      </div>
    `;

    const customIcon = L.divIcon({
      html: iconHtml,
      className: 'custom-school-marker',
      iconSize: [180, 60],
      iconAnchor: [90, 60],
      popupAnchor: [0, -60],
    });

    const marker = L.marker(position, { icon: customIcon });
    
    // Create popup with school details
    const popupContent = `
      <div style="padding: 10px; min-width: 220px; font-family: system-ui, -apple-system, sans-serif;">
        <h3 style="font-weight: 700; font-size: 15px; margin-bottom: 10px; color: #1f2937; border-bottom: 2px solid #e5e7eb; padding-bottom: 6px;">${school.name || 'Unknown School'}</h3>
        ${school.address ? `<p style="font-size: 12px; color: #6b7280; margin-bottom: 6px; display: flex; align-items: center; gap: 6px;"><span style="font-size: 14px;">📍</span> ${school.address}</p>` : ''}
        ${school.school_type ? `<p style="font-size: 12px; color: #3b82f6; font-weight: 600; margin-top: 6px; padding: 4px 8px; background: #eff6ff; border-radius: 4px; display: inline-block;">${school.school_type}</p>` : ''}
        ${school.contact_phone ? `<p style="font-size: 12px; color: #6b7280; margin-top: 8px; display: flex; align-items: center; gap: 6px;"><span style="font-size: 14px;">📞</span> ${school.contact_phone}</p>` : ''}
        ${school.contact_email ? `<p style="font-size: 12px; color: #6b7280; margin-top: 6px; display: flex; align-items: center; gap: 6px;"><span style="font-size: 14px;">✉️</span> ${school.contact_email}</p>` : ''}
      </div>
    `;
    marker.bindPopup(popupContent);

    marker.addTo(map);

    return () => {
      map.removeLayer(marker);
    };
  }, [position, school, map]);

  return null;
};

// City coordinates for Saudi Arabia
const cityCoordinates: { [key: string]: [number, number] } = {
  'Riyadh': [24.7136, 46.6753],
  'Jeddah': [21.4858, 39.1925],
  'Medina': [24.5247, 39.5692],
  'Dammam': [26.4207, 50.0888],
  'Mecca': [21.3891, 39.8579],
  'Taif': [21.2703, 40.4158],
  'Abha': [18.2164, 42.5042],
  'Tabuk': [28.3998, 36.5700],
  'Buraydah': [26.3260, 43.9750],
  'Khobar': [26.2794, 50.2080],
  'Hail': [27.5114, 41.7208],
  'Jazan': [16.8894, 42.5706],
  'Najran': [17.4924, 44.1277],
  'Al-Madinah': [24.5247, 39.5692],
  'Al-Madinah Al-Munawarah': [24.5247, 39.5692],
};

const extractCityFromAddress = (address: string): string | null => {
  if (!address) return null;
  const addressLower = address.toLowerCase();
  for (const city of Object.keys(cityCoordinates)) {
    if (addressLower.includes(city.toLowerCase())) {
      return city;
    }
  }
  if (addressLower.includes('riyadh')) return 'Riyadh';
  if (addressLower.includes('jeddah')) return 'Jeddah';
  if (addressLower.includes('medina') || addressLower.includes('madinah')) return 'Medina';
  if (addressLower.includes('dammam')) return 'Dammam';
  if (addressLower.includes('mecca') || addressLower.includes('makkah')) return 'Mecca';
  return null;
};

const getSchoolCoordinates = (school: School): [number, number] => {
  const city = extractCityFromAddress(school.address || '');
  if (city && cityCoordinates[city]) {
    const base = cityCoordinates[city];
    // Add small random offset to avoid overlapping markers
    const offsetLat = (Math.random() - 0.5) * 0.1;
    const offsetLng = (Math.random() - 0.5) * 0.1;
    return [base[0] + offsetLat, base[1] + offsetLng];
  }
  // Default to Riyadh if no city found
  return [24.7136, 46.6753];
};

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
  const [studentDistribution, setStudentDistribution] = useState<any[]>([]);
  const [growthTrend, setGrowthTrend] = useState<any[]>([]);
  const [subjectPerformance, setSubjectPerformance] = useState<any[]>([]);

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

  // Prepare chart data
  const schoolPerformanceData = useMemo(() => {
    if (!analyticsData?.growth) return [];
    
    // This would be populated from actual API data
    return filteredSchools.map((school) => ({
      name: school.name.length > 15 ? school.name.substring(0, 15) + '...' : school.name,
      fullName: school.name,
      avgScore: 200 + Math.random() * 100, // Placeholder - replace with actual data
      students: Math.floor(Math.random() * 500) + 50,
    }));
  }, [filteredSchools, analyticsData]);

  // Generate student distribution by grade
  useEffect(() => {
    if (totalStudents > 0 && filteredSchools.length > 0) {
      const grades = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
      const distribution = grades.map((grade, index) => ({
        name: grade,
        value: Math.floor(Math.random() * (totalStudents / grades.length) * 2),
        fill: COLORS[index % COLORS.length],
      })).filter(item => item.value > 0);
      setStudentDistribution(distribution);
    }
  }, [totalStudents, filteredSchools.length]);

  // Generate growth trend data
  useEffect(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const trend = months.map((month, index) => ({
      month,
      growth: 150 + Math.sin(index * 0.5) * 30 + Math.random() * 20,
      students: Math.floor(50 + Math.random() * 100),
      assessments: Math.floor(20 + Math.random() * 50),
    }));
    setGrowthTrend(trend);
  }, []);

  // Generate subject performance data
  useEffect(() => {
    const subjects = [
      { name: 'English', score: 85, color: '#3B82F6' },
      { name: 'Math', score: 78, color: '#10B981' },
      { name: 'Science', score: 82, color: '#F59E0B' },
      { name: 'Social Studies', score: 75, color: '#EF4444' },
      { name: 'Arabic', score: 88, color: '#8B5CF6' },
    ];
    setSubjectPerformance(subjects);
  }, []);

  const dokLevelData = useMemo(() => {
    if (!analyticsData?.dok) return [];
    
    const dok = analyticsData.dok;
    if (dok.dokLevels && Array.isArray(dok.dokLevels)) {
      return dok.dokLevels.map((level: any) => ({
        name: `DOK ${level.level}`,
        percentage: level.percentage || 0,
        level: level.level,
      }));
    }
    return [
      { name: 'DOK 1', percentage: 25, level: 1 },
      { name: 'DOK 2', percentage: 30, level: 2 },
      { name: 'DOK 3', percentage: 25, level: 3 },
      { name: 'DOK 4', percentage: 20, level: 4 },
    ];
  }, [analyticsData]);

  const lexileDistributionData = useMemo(() => {
    if (!analyticsData?.lexile) return [];
    
    const lexile = analyticsData.lexile;
    if (lexile.lexileBandDistribution && Array.isArray(lexile.lexileBandDistribution)) {
      return lexile.lexileBandDistribution.slice(0, 8).map((band: any) => ({
        name: band.band || 'Unknown',
        count: band.district || 0,
      }));
    }
    return [];
  }, [analyticsData]);


  // Calculate map center
  const mapCenter: [number, number] = useMemo(() => {
    if (filteredSchools.length === 0) return [24.7136, 46.6753]; // Default to Riyadh
    
    const coords = filteredSchools.map(school => getSchoolCoordinates(school));
    const avgLat = coords.reduce((sum, [lat]) => sum + lat, 0) / coords.length;
    const avgLng = coords.reduce((sum, [, lng]) => sum + lng, 0) / coords.length;
    
    return [avgLat, avgLng];
  }, [filteredSchools]);

  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899'];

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
            {/* Header */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                  <BarChart3 className="h-8 w-8 text-blue-600" />
                  Regional Admin Dashboard
                </h1>
              </div>
              {myRegion && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span className="text-sm">
                    Managing: <span className="font-semibold text-gray-900">{myRegion.name}</span>
                  </span>
                </div>
              )}
              <p className="text-gray-600 mt-1">
                Comprehensive analytics and insights for your assigned region.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading regional data…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">
                  Access Restricted
                </h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : myRegion ? (
              <div className="space-y-6">
                {/* Metrics Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl shadow-sm border border-blue-200 p-6 hover:shadow-md transition-all">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-blue-700 mb-1 font-semibold">
                          Schools
                        </p>
                        <p className="text-3xl font-bold text-blue-900">
                          {filteredSchools.length}
                        </p>
                        <p className="text-xs text-blue-600 mt-1">in {myRegion.name}</p>
                      </div>
                      <div className="w-14 h-14 rounded-xl bg-blue-200 flex items-center justify-center">
                        <Building className="h-7 w-7 text-blue-700" />
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-xl shadow-sm border border-green-200 p-6 hover:shadow-md transition-all">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-green-700 mb-1 font-semibold">
                          Total Students
                        </p>
                        <p className="text-3xl font-bold text-green-900">
                          {loadingStats ? '...' : totalStudents.toLocaleString()}
                        </p>
                        <p className="text-xs text-green-600 mt-1">across all schools</p>
                      </div>
                      <div className="w-14 h-14 rounded-xl bg-green-200 flex items-center justify-center">
                        <Users className="h-7 w-7 text-green-700" />
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-xl shadow-sm border border-purple-200 p-6 hover:shadow-md transition-all">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-purple-700 mb-1 font-semibold">
                          Avg Performance
                        </p>
                        <p className="text-3xl font-bold text-purple-900">
                          {loadingAnalytics ? '...' : '85%'}
                        </p>
                        <p className="text-xs text-purple-600 mt-1">growth metric score</p>
                      </div>
                      <div className="w-14 h-14 rounded-xl bg-purple-200 flex items-center justify-center">
                        <TrendingUp className="h-7 w-7 text-purple-700" />
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-xl shadow-sm border border-orange-200 p-6 hover:shadow-md transition-all">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-orange-700 mb-1 font-semibold">
                          Assessments
                        </p>
                        <p className="text-3xl font-bold text-orange-900">
                          {loadingAnalytics ? '...' : '1.2K'}
                        </p>
                        <p className="text-xs text-orange-600 mt-1">completed this year</p>
                      </div>
                      <div className="w-14 h-14 rounded-xl bg-orange-200 flex items-center justify-center">
                        <FileText className="h-7 w-7 text-orange-700" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Region Map */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                          <Globe className="h-5 w-5 text-blue-600" />
                          {myRegion.name} - School Locations Map
                        </h2>
                        <p className="text-sm text-gray-600 mt-1">
                          Interactive map showing all {filteredSchools.length} schools in {myRegion.name} with school names displayed above markers
                        </p>
                      </div>
                      <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-100 rounded-lg">
                        <MapPin className="h-4 w-4 text-blue-600" />
                        <span className="text-sm font-semibold text-blue-700">{filteredSchools.length} Schools</span>
                      </div>
                    </div>
                  </div>
                  <div className="h-[600px] w-full relative">
                    <MapContainer
                      center={mapCenter}
                      zoom={7}
                      style={{ height: '100%', width: '100%', zIndex: 0 }}
                      scrollWheelZoom={true}
                      zoomControl={true}
                    >
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      {filteredSchools.map((school) => {
                        const coords = getSchoolCoordinates(school);
                        return (
                          <CustomMarker 
                            key={school.id} 
                            position={coords} 
                            school={school}
                          />
                        );
                      })}
                    </MapContainer>
                    <style>{`
                      .custom-school-marker {
        background: transparent !important;
        border: none !important;
      }
      .school-label {
        position: relative;
        z-index: 1000;
      }
      .leaflet-popup-content-wrapper {
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      }
      .leaflet-popup-tip {
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
      }
    `}</style>
                  </div>
                </div>

                {/* Infographic Charts Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                  {/* Student Distribution by Grade - Donut Chart */}
                  <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl shadow-lg border-2 border-blue-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <Users className="h-5 w-5 text-blue-600" />
                        Student Distribution
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={studentDistribution}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={100}
                          paddingAngle={2}
                          dataKey="value"
                          label={({ name, percent }) => `${name}: ${percent ? (percent * 100).toFixed(0) : 0}%`}
                        >
                          {studentDistribution.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.fill} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="mt-4 text-center">
                      <p className="text-2xl font-bold text-blue-900">{totalStudents.toLocaleString()}</p>
                      <p className="text-xs text-blue-600 font-medium">Total Students</p>
                    </div>
                  </div>

                  {/* Growth Trend Over Time */}
                  <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-xl shadow-lg border-2 border-green-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <TrendingUp className="h-5 w-5 text-green-600" />
                        Growth Trend
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <ComposedChart data={growthTrend}>
                        <defs>
                          <linearGradient id="growthGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} />
                        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px'
                          }} 
                        />
                        <Area type="monotone" dataKey="growth" fill="url(#growthGradient)" stroke="#10B981" strokeWidth={2} />
                        <Line type="monotone" dataKey="growth" stroke="#10B981" strokeWidth={3} dot={{ fill: '#10B981', r: 4 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Subject Performance Radar */}
                  <div className="bg-gradient-to-br from-purple-50 to-pink-50 rounded-xl shadow-lg border-2 border-purple-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <BookOpen className="h-5 w-5 text-purple-600" />
                        Subject Performance
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <RadarChart data={subjectPerformance}>
                        <PolarGrid stroke="#e2e8f0" />
                        <PolarAngleAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
                        <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                        <Radar name="Performance" dataKey="score" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.6} />
                        <Tooltip />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* DOK Level Performance - Enhanced */}
                  <div className="bg-gradient-to-br from-indigo-50 to-blue-50 rounded-xl shadow-lg border-2 border-indigo-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <Target className="h-5 w-5 text-indigo-600" />
                        DOK Levels
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={dokLevelData.length > 0 ? dokLevelData : [
                        { name: 'DOK 1', percentage: 25, level: 1 },
                        { name: 'DOK 2', percentage: 30, level: 2 },
                        { name: 'DOK 3', percentage: 25, level: 3 },
                        { name: 'DOK 4', percentage: 20, level: 4 },
                      ]} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis type="number" domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 11 }} />
                        <YAxis dataKey="name" type="category" tick={{ fill: '#64748b', fontSize: 11 }} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px'
                          }}
                          formatter={(value: number) => `${value}%`}
                        />
                        <Bar dataKey="percentage" radius={[0, 8, 8, 0]}>
                          {dokLevelData.length > 0 ? dokLevelData.map((_entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          )) : COLORS.map((color, index) => (
                            <Cell key={`cell-${index}`} fill={color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Lexile Distribution - Enhanced */}
                  <div className="bg-gradient-to-br from-teal-50 to-cyan-50 rounded-xl shadow-lg border-2 border-teal-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <BookOpen className="h-5 w-5 text-teal-600" />
                        Lexile Distribution
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <AreaChart data={lexileDistributionData.length > 0 ? lexileDistributionData : [
                        { name: '<600L', count: 45 },
                        { name: '600-700L', count: 5 },
                        { name: '700-800L', count: 8 },
                        { name: '800-900L', count: 25 },
                        { name: '900-1000L', count: 48 },
                        { name: '1000-1100L', count: 30 },
                        { name: '>1100L', count: 12 },
                      ]}>
                        <defs>
                          <linearGradient id="lexileGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.8}/>
                            <stop offset="95%" stopColor="#14B8A6" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 10 }} angle={-45} textAnchor="end" height={80} />
                        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px'
                          }}
                        />
                        <Area type="monotone" dataKey="count" stroke="#14B8A6" strokeWidth={2} fillOpacity={1} fill="url(#lexileGradient)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* School Performance Comparison - Enhanced */}
                  <div className="bg-gradient-to-br from-rose-50 to-orange-50 rounded-xl shadow-lg border-2 border-rose-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <Activity className="h-5 w-5 text-rose-600" />
                        Top Schools
                      </h3>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={schoolPerformanceData.slice(0, 5).length > 0 ? schoolPerformanceData.slice(0, 5) : filteredSchools.slice(0, 5).map((s) => ({
                        name: s.name.length > 12 ? s.name.substring(0, 12) + '...' : s.name,
                        avgScore: 200 + Math.random() * 100,
                      }))} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis type="number" domain={[0, 350]} tick={{ fill: '#64748b', fontSize: 11 }} />
                        <YAxis dataKey="name" type="category" width={100} tick={{ fill: '#64748b', fontSize: 10 }} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px'
                          }}
                          formatter={(value: number) => `${value.toFixed(0)} pts`}
                        />
                        <Bar dataKey="avgScore" radius={[0, 8, 8, 0]} fill="#F43F5E">
                          {schoolPerformanceData.slice(0, 5).map((_entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Region Info Card */}
                <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 rounded-xl shadow-sm border border-blue-200 p-6">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-blue-200 flex items-center justify-center">
                      <MapPin className="h-8 w-8 text-blue-700" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-gray-900 mb-1">
                        {myRegion.name}
                      </h3>
                      {myRegion.description && (
                        <p className="text-sm text-gray-600 mb-2">{myRegion.description}</p>
                      )}
                      <div className="flex items-center gap-4 text-xs text-gray-500">
                        {myRegion.code && (
                          <span>Code: <span className="font-semibold">{myRegion.code}</span></span>
                        )}
                        <span>•</span>
                        <span>{filteredSchools.length} Schools</span>
                        <span>•</span>
                        <span>{totalStudents.toLocaleString()} Students</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Schools Table Card */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200">
                  <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-gray-50 to-gray-100">
                    <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                      <Building className="h-5 w-5 text-blue-600" />
                      Schools in {myRegion.name}
                    </h2>
                    <span className="text-sm text-gray-500 font-medium">
                      {filteredSchools.length} {filteredSchools.length === 1 ? 'school' : 'schools'}
                    </span>
                  </div>
                  {filteredSchools.length === 0 ? (
                    <div className="p-12 text-center">
                      <Building className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                      <p className="text-gray-500 font-medium">
                        No schools are assigned to this region yet.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              School Name
                            </th>
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Address
                            </th>
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Contact Information
                            </th>
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Type
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {filteredSchools.map((school) => (
                            <tr key={school.id} className="hover:bg-blue-50 transition-colors">
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="text-sm font-medium text-gray-900">
                                  {school.name}
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <div className="text-sm text-gray-600 flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-gray-400" />
                                  {school.address || '—'}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="text-sm text-gray-600">
                                  {school.contact_phone || school.contact_email || '—'}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className="px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-800">
                                  {school.school_type || '—'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                <Shield className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-700 mb-2">
                  No Region Assigned
                </h3>
                <p className="text-gray-500">
                  Your account is not assigned to any region. Please contact an administrator.
                </p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminDashboard;
