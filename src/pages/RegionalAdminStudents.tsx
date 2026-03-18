import React, { useEffect, useState, useMemo, useRef } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI, gradesAPI } from '../services/api';
import { Region, School } from '../types';
import { Users, Building, MapPin, Shield, Search, X, GraduationCap, ArrowLeft, ChevronLeft, ChevronRight, TrendingUp } from 'lucide-react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

function StudentsByGradeChart({ buckets }: { buckets: Array<{ label: string; count: number }> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, {
      type: 'line',
      data: {
        labels: buckets.map((b) => b.label),
        datasets: [
          {
            data: buckets.map((b) => b.count),
            borderColor: '#0ea5e9',
            backgroundColor: 'rgba(14,165,233,.12)',
            tension: 0.35,
            pointRadius: 3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#6b7280', font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#6b7280', font: { size: 10 } } },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [buckets]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

function RiskByGradeChart({ buckets }: { buckets: Array<{ label: string; count: number }> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, {
      type: 'doughnut',
      data: {
        labels: buckets.map((b) => b.label),
        datasets: [
          {
            data: buckets.map((b) => b.count),
            backgroundColor: buckets.map((_, idx) =>
              idx === 0
                ? 'rgba(239,68,68,0.9)'
                : idx <= 2
                ? 'rgba(249,115,22,0.9)'
                : 'rgba(16,185,129,0.9)'
            ),
            borderColor: '#ffffff',
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${c.raw} at-risk` } },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [buckets]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} />;
}

const RegionalAdminStudents: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [topPerformers, setTopPerformers] = useState<any[]>([]);
  const [loadingTopPerformers, setLoadingTopPerformers] = useState(false);
  
  // Filter states
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [grades, setGrades] = useState<any[]>([]);
  const [loadingGrades, setLoadingGrades] = useState(false);
  
  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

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
        console.error('Error loading data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Load grades for filter
  useEffect(() => {
    const loadGrades = async () => {
      try {
        setLoadingGrades(true);
        const gradesData = await gradesAPI.getActive();
        setGrades(gradesData || []);
      } catch (error: any) {
        console.error('Error loading grades:', error);
        setGrades([]);
      } finally {
        setLoadingGrades(false);
      }
    };
    loadGrades();
  }, []);

  // Filter schools by region
  const regionSchools = useMemo(() => {
    if (!myRegion) return [];
    return schools.filter((school) =>
      (school.regions || []).some((r) => r.id === myRegion.id)
    );
  }, [schools, myRegion]);

  // Fetch students when a school is selected
  useEffect(() => {
    const fetchStudentsForSchool = async () => {
      if (!selectedSchoolId) {
        setStudents([]);
        return;
      }

      try {
        setLoadingStudents(true);
        // Fetch students from the regional admin's region, filtered by school
        const chunkSize = 1000;
        const first = await regionsAPI.getMyRegionStudents(1, chunkSize, selectedSchoolId);
        const firstPageStudents: any[] = first.students || [];
        const totalPagesFromApi = Number(first.pagination?.totalPages || 1);

        let allStudentsData = firstPageStudents;

        if (totalPagesFromApi > 1) {
          const pagePromises: Array<Promise<any>> = [];
          for (let p = 2; p <= totalPagesFromApi; p++) {
            pagePromises.push(regionsAPI.getMyRegionStudents(p, chunkSize, selectedSchoolId));
          }
          const rest = await Promise.all(pagePromises);
          const restStudents = rest.flatMap((r) => r.students || []);
          allStudentsData = [...firstPageStudents, ...restStudents];
        }

        setStudents(allStudentsData);
      } catch (error: any) {
        console.error('Error fetching students:', error);
        setError('Failed to fetch students. Please try again.');
      } finally {
        setLoadingStudents(false);
      }
    };

    fetchStudentsForSchool();
  }, [selectedSchoolId]);

  // Load top performing students for the selected school (and optional grade)
  useEffect(() => {
    const fetchTopPerformers = async () => {
      if (!selectedSchoolId) {
        setTopPerformers([]);
        return;
      }

      try {
        setLoadingTopPerformers(true);
        const gradeIdNum = selectedGradeId ? parseInt(selectedGradeId, 10) : undefined;
        const data = await regionsAPI.getMyRegionSchoolTopPerformers(selectedSchoolId, {
          gradeId: gradeIdNum,
          limit: 5,
        });
        setTopPerformers(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Error fetching top performers:', error);
        setTopPerformers([]);
      } finally {
        setLoadingTopPerformers(false);
      }
    };

    fetchTopPerformers();
  }, [selectedSchoolId, selectedGradeId]);

  // Filter students by search term and grade
  const filteredStudents = useMemo(() => {
    let filtered = students;
    
    // Filter by grade if selected
    if (selectedGradeId) {
      const gradeIdNum = parseInt(selectedGradeId);
      filtered = filtered.filter((student) => {
        return student.grade_id === gradeIdNum;
      });
    }
    
    // Filter by search term if provided
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter((student) => {
        const firstName = (student.first_name || student.firstName || '').toLowerCase();
        const lastName = (student.last_name || student.lastName || '').toLowerCase();
        const username = (student.username || '').toLowerCase();
        const fullName = `${firstName} ${lastName}`.trim();
        
        return (
          firstName.includes(searchLower) ||
          lastName.includes(searchLower) ||
          username.includes(searchLower) ||
          fullName.includes(searchLower)
        );
      });
    }
    
    return filtered;
  }, [students, searchTerm, selectedGradeId]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredStudents.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedStudents = filteredStudents.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedGradeId, selectedSchoolId]);

  const selectedSchool = regionSchools.find((s) => s.id === selectedSchoolId);

  const analytics = useMemo(() => {
    const total = students.length;
    const byGrade = new Map<number, number>();
    const atRiskByGrade = new Map<number, number>();
    students.forEach((s: any) => {
      if (s.grade_id != null) {
        const g = Number(s.grade_id);
        byGrade.set(g, (byGrade.get(g) ?? 0) + 1);
      }
      // Simple at-risk heuristic: explicit flag OR low score if available
      const riskFlag =
        Boolean(s.is_at_risk) ||
        (typeof s.risk_level === 'string' &&
          (s.risk_level.toLowerCase().includes('high') || s.risk_level.toLowerCase().includes('risk'))) ||
        (typeof s.average_score_pct === 'number' && s.average_score_pct < 60) ||
        (typeof s.average_rit_score === 'number' && s.average_rit_score < 180);
      if (riskFlag && s.grade_id != null) {
        const g = Number(s.grade_id);
        atRiskByGrade.set(g, (atRiskByGrade.get(g) ?? 0) + 1);
      }
    });
    const gradeBuckets = Array.from(byGrade.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([id, count]) => ({
        label: grades.find((g) => g.id === id)?.display_name || `Gr ${id}`,
        count,
      }));
    let riskBuckets = Array.from(atRiskByGrade.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({
        label: grades.find((g) => g.id === id)?.display_name || `Gr ${id}`,
        count,
      }));
    // If no explicit at-risk indicators yet, fall back to showing total students per grade
    const totalAtRisk = riskBuckets.reduce((sum, b) => sum + b.count, 0);
    if (!totalAtRisk) {
      riskBuckets = gradeBuckets.map((b) => ({ ...b }));
    }
    const highestRiskBucket =
      riskBuckets.length > 0
        ? riskBuckets.reduce(
            (max, b) => (b.count > max.count ? b : max),
            riskBuckets[0]
          )
        : null;
    return { total, gradeBuckets, riskBuckets, totalAtRisk, highestRiskBucket };
  }, [students, grades]);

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
                  <Users className="h-8 w-8 text-blue-600" />
                  Students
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
                Select a school to view its students.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading data…</span>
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
                {!selectedSchoolId ? (
                  <>
                    {/* Schools Grid - Card Layout */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                      <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <Building className="h-5 w-5 text-blue-600" />
                        Select a School
                      </h2>
                      {regionSchools.length === 0 ? (
                        <div className="text-center py-12">
                          <Building className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                          <p className="text-gray-500 font-medium">
                            No schools are assigned to this region yet.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                          {regionSchools.map((school) => (
                            <button
                              key={school.id}
                              onClick={() => setSelectedSchoolId(school.id)}
                              className="p-4 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:shadow-md transition-all duration-200 text-left group"
                            >
                              <div className="flex items-start justify-between mb-2">
                                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center group-hover:bg-blue-200 transition-colors">
                                  <Building className="h-5 w-5 text-blue-600" />
                                </div>
                              </div>
                              <h3 className="text-base font-bold text-gray-900 mb-1.5 group-hover:text-blue-700 transition-colors line-clamp-2">
                                {school.name}
                              </h3>
                              {school.school_type && (
                                <p className="text-xs text-gray-600 mb-2 px-2 py-0.5 bg-white rounded-md inline-block">
                                  {school.school_type}
                                </p>
                              )}
                              {school.address && (
                                <div className="flex items-start gap-1.5 mt-2">
                                  <MapPin className="h-3.5 w-3.5 text-gray-400 mt-0.5 flex-shrink-0" />
                                  <p className="text-xs text-gray-600 line-clamp-2">
                                    {school.address}
                                  </p>
                                </div>
                              )}
                              <div className="mt-3 pt-3 border-t border-blue-200">
                                <p className="text-xs text-blue-600 font-medium group-hover:text-blue-700">
                                  View students →
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Back Button */}
                    <button
                      onClick={() => {
                        setSelectedSchoolId(null);
                        setStudents([]);
                        setSearchTerm('');
                        setSelectedGradeId('');
                        setCurrentPage(1);
                      }}
                      className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
                    >
                      <ArrowLeft className="h-5 w-5" />
                      <span className="font-medium">Back to Schools</span>
                    </button>

                    {/* Selected School header + KPI cards */}
                    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl shadow-sm border border-blue-200 p-6">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-4">
                          <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center">
                            <Building className="h-7 w-7 text-blue-600" />
                          </div>
                          <div>
                            <h2 className="text-xl font-bold text-gray-900">
                              {selectedSchool?.name}
                            </h2>
                            {selectedSchool?.address && (
                              <p className="mt-1 text-xs text-gray-600 flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5" />
                                {selectedSchool.address}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs">
                          <div className="bg-white/80 border border-blue-100 rounded-lg px-3 py-2">
                            <div className="text-[10px] uppercase tracking-wide text-gray-500">Total enrolled</div>
                            <div className="mt-1 text-lg font-semibold text-gray-900">{analytics.total}</div>
                          </div>
                          <div className="bg-white/80 border border-blue-100 rounded-lg px-3 py-2">
                            <div className="text-[10px] uppercase tracking-wide text-gray-500">Grades</div>
                            <div className="mt-1 text-lg font-semibold text-gray-900">
                              {analytics.gradeBuckets.length}
                            </div>
                          </div>
                          <div className="bg-white/80 border border-blue-100 rounded-lg px-3 py-2">
                            <div className="text-[10px] uppercase tracking-wide text-gray-500">Grades with at-risk</div>
                            <div className="mt-1 text-lg font-semibold text-gray-900">
                              {analytics.riskBuckets.length}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Analytics row */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-200">
                          <div className="text-sm font-semibold text-gray-900">Enrollment by grade</div>
                          <div className="text-xs text-gray-500">Current roster</div>
                        </div>
                        <div className="p-4 h-[220px]">
                          {analytics.gradeBuckets.length ? (
                            <StudentsByGradeChart buckets={analytics.gradeBuckets} />
                          ) : (
                            <div className="h-full flex items-center justify-center text-xs text-gray-400">
                              No grade data yet.
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-200">
                          <div className="text-sm font-semibold text-gray-900">At-risk students by grade</div>
                          <div className="text-xs text-gray-500">
                            Derived from performance / risk flags. Shows students who may need additional support.
                          </div>
                        </div>
                        <div className="p-4 h-[220px]">
                          {analytics.riskBuckets.length ? (
                            <div className="h-full flex">
                              <div className="flex-1">
                                <RiskByGradeChart buckets={analytics.riskBuckets} />
                              </div>
                              <div className="w-40 pl-4 flex flex-col justify-center gap-2 text-xs text-gray-600">
                                <div>
                                  <div className="font-semibold text-gray-900">Total at-risk</div>
                                  <div className="text-lg font-bold text-red-600">
                                    {analytics.totalAtRisk || analytics.riskBuckets.reduce((s, b) => s + b.count, 0)}
                                  </div>
                                  {analytics.total > 0 && (
                                    <div className="text-[11px] text-gray-500">
                                      {Math.round(
                                        ((analytics.totalAtRisk || analytics.riskBuckets.reduce((s, b) => s + b.count, 0)) /
                                          analytics.total) *
                                          100
                                      )}
                                      % of enrolled students
                                    </div>
                                  )}
                                </div>
                                {analytics.highestRiskBucket && (
                                  <div className="mt-1">
                                    <div className="font-semibold text-gray-900">Highest-risk grade</div>
                                    <div className="text-sm">
                                      {analytics.highestRiskBucket.label}{' '}
                                      <span className="text-gray-500">
                                        ({analytics.highestRiskBucket.count}{' '}
                                        {analytics.highestRiskBucket.count === 1 ? 'student' : 'students'})
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="h-full flex items-center justify-center text-xs text-gray-400">
                              No at-risk indicators yet.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Top Performing Students */}
                    <div className="mt-4 bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                          <TrendingUp className="h-5 w-5 text-blue-600" />
                          Top performing students
                        </h3>
                        {selectedGradeId && (
                          <span className="text-xs text-gray-500">
                            Filtered by selected grade
                          </span>
                        )}
                      </div>
                      {loadingTopPerformers ? (
                        <div className="flex items-center gap-2 text-gray-500 text-sm">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />
                          <span>Loading top students…</span>
                        </div>
                      ) : topPerformers.length === 0 ? (
                        <p className="text-sm text-gray-500">
                          No performance data available for this school yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {topPerformers.map((student, index) => (
                            <div
                              key={student.studentId || index}
                              className="flex items-center justify-between text-sm"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                                  <span className="text-xs font-semibold text-blue-700">
                                    {index + 1}
                                  </span>
                                </div>
                                <div>
                                  <p className="font-medium text-gray-900">
                                    {student.studentName}
                                  </p>
                                  {student.gradeName && (
                                    <p className="text-xs text-gray-500">
                                      {student.gradeName}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 text-xs text-gray-700">
                                <TrendingUp className="h-3 w-3 text-green-600" />
                                <span className="font-semibold">
                                  {student.highestScore?.toFixed
                                    ? student.highestScore.toFixed(1)
                                    : student.highestScore}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Search and Filter Bar */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <Search className="h-5 w-5 text-blue-600" />
                        Search & Filter Students
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            Search
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              value={searchTerm}
                              onChange={(e) => setSearchTerm(e.target.value)}
                              placeholder="Search by name or username..."
                              className="w-full px-4 py-3 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                            />
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                            {searchTerm && (
                              <button
                                onClick={() => setSearchTerm('')}
                                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                              >
                                <X className="h-5 w-5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                            <GraduationCap className="h-4 w-4 text-blue-600" />
                            Grade
                          </label>
                          <select
                            value={selectedGradeId}
                            onChange={(e) => setSelectedGradeId(e.target.value)}
                            className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white hover:border-blue-400 transition-colors"
                            disabled={loadingGrades}
                            style={{ minHeight: '42px' }}
                          >
                            <option value="">All Grades</option>
                            {grades.length > 0 ? (
                              grades
                                .sort((a, b) => {
                                  // Sort by grade_level if available, otherwise by display_name
                                  if (a.grade_level !== null && b.grade_level !== null) {
                                    return a.grade_level - b.grade_level;
                                  }
                                  if (a.grade_level !== null) return -1;
                                  if (b.grade_level !== null) return 1;
                                  return (a.display_name || a.name || '').localeCompare(b.display_name || b.name || '');
                                })
                                .map((grade) => (
                                  <option key={grade.id} value={grade.id}>
                                    {grade.display_name || grade.name}
                                  </option>
                                ))
                            ) : (
                              <option value="" disabled>Loading grades...</option>
                            )}
                          </select>
                        </div>
                      </div>
                      {(searchTerm || selectedGradeId) && (
                        <div className="mt-4 flex items-center gap-2">
                          <button
                            onClick={() => {
                              setSearchTerm('');
                              setSelectedGradeId('');
                            }}
                            className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1"
                          >
                            <X className="h-4 w-4" />
                            Clear Filters
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Students List */}
                    {loadingStudents ? (
                      <div className="flex items-center justify-center py-12">
                        <div className="flex items-center gap-3 text-gray-600">
                          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                          <span>Loading students…</span>
                        </div>
                      </div>
                    ) : filteredStudents.length === 0 ? (
                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                        <Users className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-semibold text-gray-700 mb-2">
                          {searchTerm ? 'No students found' : 'No students found'}
                        </h3>
                        <p className="text-gray-500">
                          {searchTerm
                            ? 'Try adjusting your search to see more results.'
                            : 'This school does not have any students yet.'}
                        </p>
                        {searchTerm && (
                          <button
                            onClick={() => setSearchTerm('')}
                            className="mt-4 inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700"
                          >
                            Clear Search
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                            <Users className="h-5 w-5 text-blue-600" />
                            Students in {selectedSchool?.name}
                          </h2>
                          <span className="text-sm text-gray-500">
                            Showing {startIndex + 1} to {Math.min(endIndex, filteredStudents.length)} of {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
                          </span>
                        </div>
                        <div className="w-full overflow-x-auto">
                          <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50">
                              <tr>
                                <th
                                  scope="col"
                                  className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider"
                                >
                                  Student
                                </th>
                                <th
                                  scope="col"
                                  className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider"
                                >
                                  Username
                                </th>
                                <th
                                  scope="col"
                                  className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider"
                                >
                                  Grade
                                </th>
                                <th
                                  scope="col"
                                  className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider"
                                >
                                  Risk status
                                </th>
                                <th
                                  scope="col"
                                  className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider"
                                >
                                  Performance
                                </th>
                              </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                              {paginatedStudents.map((student) => {
                                const firstName = student.first_name || student.firstName || '';
                                const lastName = student.last_name || student.lastName || '';
                                const fullName = `${firstName} ${lastName}`.trim();
                                const displayName = fullName || 'No name';
                                const username = student.username || '—';
                                const gradeName = student.grade_name || '—';
                                const isAtRisk = Boolean(
                                  student.is_at_risk ||
                                    (typeof student.risk_level === 'string' &&
                                      (student.risk_level.toLowerCase().includes('high') ||
                                        student.risk_level.toLowerCase().includes('risk'))) ||
                                    (typeof student.average_score_pct === 'number' && student.average_score_pct < 60) ||
                                    (typeof student.average_rit_score === 'number' && student.average_rit_score < 180)
                                );
                                const riskLabel =
                                  (typeof student.risk_level === 'string' && student.risk_level) ||
                                  (isAtRisk ? 'At risk' : 'On track');
                                const avgScore =
                                  typeof student.average_score_pct === 'number'
                                    ? `${student.average_score_pct.toFixed(1)}%`
                                    : typeof student.average_rit_score === 'number'
                                    ? `${student.average_rit_score.toFixed(1)} RIT`
                                    : null;

                                return (
                                  <tr key={student.id} className="hover:bg-gray-50">
                                    <td className="px-6 py-4 whitespace-nowrap">
                                      <div className="flex items-center gap-3">
                                        <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                                          <Users className="h-5 w-5 text-blue-600" />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-sm font-semibold text-gray-900 truncate">
                                            {displayName}
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                      <span className="text-sm font-mono text-gray-700">{username}</span>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        <GraduationCap className="h-4 w-4 text-gray-400" />
                                        <span className="text-sm text-gray-700">{gradeName}</span>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                                          isAtRisk
                                            ? 'bg-red-50 text-red-700 border border-red-100'
                                            : 'bg-green-50 text-green-700 border border-green-100'
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                                            isAtRisk ? 'bg-red-500' : 'bg-green-500'
                                          }`}
                                        />
                                        {riskLabel}
                                      </span>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                                      {avgScore || '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        
                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 text-sm text-gray-700">
                                <span>Page</span>
                                <span className="font-medium">{currentPage}</span>
                                <span>of</span>
                                <span className="font-medium">{totalPages}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                  disabled={currentPage === 1}
                                  className={`px-3 py-2 rounded-lg border transition-colors flex items-center gap-1 ${
                                    currentPage === 1
                                      ? 'border-gray-200 text-gray-400 cursor-not-allowed bg-white'
                                      : 'border-gray-300 text-gray-700 hover:bg-blue-50 hover:border-blue-300 bg-white'
                                  }`}
                                  aria-label="Previous page"
                                >
                                  <ChevronLeft className="h-4 w-4" />
                                  <span className="text-sm">Previous</span>
                                </button>
                                
                                {/* Page Numbers */}
                                <div className="flex items-center gap-1">
                                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    let pageNum: number;
                                    if (totalPages <= 5) {
                                      pageNum = i + 1;
                                    } else if (currentPage <= 3) {
                                      pageNum = i + 1;
                                    } else if (currentPage >= totalPages - 2) {
                                      pageNum = totalPages - 4 + i;
                                    } else {
                                      pageNum = currentPage - 2 + i;
                                    }
                                    
                                    return (
                                      <button
                                        key={pageNum}
                                        onClick={() => setCurrentPage(pageNum)}
                                        className={`px-3 py-2 rounded-lg border transition-colors text-sm ${
                                          currentPage === pageNum
                                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                                            : 'border-gray-300 text-gray-700 hover:bg-blue-50 hover:border-blue-300 bg-white'
                                        }`}
                                      >
                                        {pageNum}
                                      </button>
                                    );
                                  })}
                                </div>
                                
                                <button
                                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                  disabled={currentPage === totalPages}
                                  className={`px-3 py-2 rounded-lg border transition-colors flex items-center gap-1 ${
                                    currentPage === totalPages
                                      ? 'border-gray-200 text-gray-400 cursor-not-allowed bg-white'
                                      : 'border-gray-300 text-gray-700 hover:bg-blue-50 hover:border-blue-300 bg-white'
                                  }`}
                                  aria-label="Next page"
                                >
                                  <span className="text-sm">Next</span>
                                  <ChevronRight className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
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

export default RegionalAdminStudents;
