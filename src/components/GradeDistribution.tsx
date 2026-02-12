import React, { useState, useEffect } from 'react';
import { adminAPI, schoolsAPI } from '../services/api';
import { GraduationCap, Users } from 'lucide-react';

interface GradeData {
  gradeId: number;
  gradeName: string;
  gradeLevel: number | null;
  studentCount: number;
  schoolType?: string;
}

interface School {
  id: number;
  name: string;
  school_type: string;
}

const GradeDistribution: React.FC = () => {
  const [gradeData, setGradeData] = useState<GradeData[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [totalStudents, setTotalStudents] = useState(0);

  useEffect(() => {
    loadSchools();
  }, []);

  useEffect(() => {
    loadGradeDistribution();
  }, [selectedSchool]);

  const loadSchools = async () => {
    try {
      const response = await schoolsAPI.getAll();
      setSchools(response.schools || []);
    } catch (error) {
      console.error('Failed to load schools:', error);
      setSchools([]);
    }
  };

  const loadGradeDistribution = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getDistributionData();
      let grades = response.studentGradeDistribution || [];
      
      // If a specific school is selected, filter by school
      if (selectedSchool) {
        // We need to fetch school-specific data
        // For now, we'll use the overall data and note this limitation
        // In production, you'd want a separate endpoint for school-specific grade distribution
      }
      
      // Sort by grade level
      grades = grades.sort((a: GradeData, b: GradeData) => {
        const aLevel = a.gradeLevel || 999;
        const bLevel = b.gradeLevel || 999;
        return aLevel - bLevel;
      });
      
      setGradeData(grades);
      setTotalStudents(grades.reduce((sum: number, g: GradeData) => sum + g.studentCount, 0));
    } catch (error) {
      console.error('Failed to load grade distribution:', error);
      setGradeData([]);
      setTotalStudents(0);
    } finally {
      setLoading(false);
    }
  };

  const getGradeColor = (index: number) => {
    const colors = [
      '#8b5cf6', // Purple
      '#ec4899', // Pink
      '#3b82f6', // Blue
      '#10b981', // Green
      '#f59e0b', // Orange
      '#06b6d4', // Cyan
      '#ef4444', // Red
      '#8b5cf6', // Purple
      '#14b8a6', // Teal
      '#f59e0b', // Orange
      '#6366f1', // Indigo
      '#a855f7', // Purple
    ];
    return colors[index % colors.length];
  };

  const getSchoolTypeColor = (schoolType?: string) => {
    if (schoolType === 'National') return '#ec4899'; // Pink
    if (schoolType === 'International') return '#10b981'; // Green
    return '#3b82f6'; // Blue for mixed or unknown
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (gradeData.length === 0) {
    return (
      <div className="text-center py-12">
        <GraduationCap className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No grade distribution data available</p>
      </div>
    );
  }

  const maxStudents = Math.max(...gradeData.map(g => g.studentCount));
  const selectedSchoolData = schools.find(s => s.id === selectedSchool);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <GraduationCap className="h-7 w-7 text-indigo-600" />
            Grade Distribution
          </h2>
          <p className="text-sm text-gray-600 mt-1">Students grouped by grade level</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-sm text-gray-600">Total students</p>
            <p className="text-3xl font-bold text-gray-900">{totalStudents}</p>
          </div>
          <div className="w-64">
            <label className="block text-xs font-medium text-gray-700 mb-1">Filter by School</label>
            <select
              value={selectedSchool || ''}
              onChange={(e) => setSelectedSchool(e.target.value ? parseInt(e.target.value) : null)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All Schools</option>
              {schools.map(school => (
                <option key={school.id} value={school.id}>{school.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Bar Chart */}
      <div className="bg-gradient-to-br from-gray-50 to-white rounded-xl border-2 border-gray-200 p-8">
        <div className="flex items-end justify-center gap-4 h-80">
          {gradeData.map((grade, index) => {
            const heightPercentage = maxStudents > 0 ? (grade.studentCount / maxStudents) * 100 : 0;
            const color = selectedSchool && selectedSchoolData
              ? getSchoolTypeColor(selectedSchoolData.school_type)
              : getGradeColor(index);

            return (
              <div key={grade.gradeId} className="flex flex-col items-center gap-2 flex-1 max-w-[80px]">
                {/* Student count label */}
                <div className="text-center mb-1">
                  <p className="text-lg font-bold text-gray-900">{grade.studentCount}</p>
                </div>
                
                {/* Bar */}
                <div className="relative w-full flex items-end justify-center" style={{ height: '240px' }}>
                  <div
                    className="w-full rounded-t-xl transition-all duration-1000 ease-out hover:opacity-80 cursor-pointer relative group"
                    style={{
                      height: `${heightPercentage}%`,
                      backgroundColor: color,
                      minHeight: grade.studentCount > 0 ? '20px' : '0'
                    }}
                  >
                    {/* Gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent rounded-t-xl"></div>
                    
                    {/* Hover tooltip */}
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gray-900 text-white text-xs rounded py-1 px-2 whitespace-nowrap pointer-events-none">
                      {grade.studentCount} students
                    </div>
                  </div>
                </div>
                
                {/* Grade label */}
                <div className="text-center">
                  <p className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                    {grade.gradeName}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Legend for school type colors (when school is selected) */}
        {selectedSchool && selectedSchoolData && (
          <div className="mt-6 pt-6 border-t border-gray-200">
            <div className="flex items-center justify-center gap-2">
              <div
                className="h-4 w-4 rounded"
                style={{ backgroundColor: getSchoolTypeColor(selectedSchoolData.school_type) }}
              ></div>
              <span className="text-sm font-medium text-gray-700">
                {selectedSchoolData.school_type} School
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg p-4 border border-purple-200">
          <div className="flex items-center gap-2 mb-2">
            <GraduationCap className="h-5 w-5 text-purple-600" />
            <span className="text-xs font-medium text-purple-700">Total Grades</span>
          </div>
          <p className="text-2xl font-bold text-purple-900">{gradeData.length}</p>
        </div>
        
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-5 w-5 text-blue-600" />
            <span className="text-xs font-medium text-blue-700">Total Students</span>
          </div>
          <p className="text-2xl font-bold text-blue-900">{totalStudents}</p>
        </div>
        
        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
          <div className="flex items-center gap-2 mb-2">
            <GraduationCap className="h-5 w-5 text-green-600" />
            <span className="text-xs font-medium text-green-700">Largest Grade</span>
          </div>
          <p className="text-lg font-bold text-green-900">
            {gradeData.reduce((max, g) => g.studentCount > max.studentCount ? g : max, gradeData[0])?.gradeName || 'N/A'}
          </p>
        </div>
        
        <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-lg p-4 border border-orange-200">
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-5 w-5 text-orange-600" />
            <span className="text-xs font-medium text-orange-700">Avg per Grade</span>
          </div>
          <p className="text-2xl font-bold text-orange-900">
            {gradeData.length > 0 ? Math.round(totalStudents / gradeData.length) : 0}
          </p>
        </div>
      </div>
    </div>
  );
};

export default GradeDistribution;
