import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { Users } from 'lucide-react';

interface GradeData {
  grade: number;
  gradeName: string;
  studentCount: number;
}

interface SchoolData {
  schoolId: number;
  schoolName: string;
  schoolType?: string;
}

const StudentDistributionByGrade: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [gradeData, setGradeData] = useState<GradeData[]>([]);
  const [schools, setSchools] = useState<SchoolData[]>([]);
  const [selectedSchoolType, setSelectedSchoolType] = useState<string>('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      // Fetch schools for the filter dropdown
      const schoolsResponse = await adminAPI.getSchoolComparison();
      if (schoolsResponse.allSchools) {
        setSchools(schoolsResponse.allSchools.map((s: any) => ({
          schoolId: s.schoolId,
          schoolName: s.schoolName,
          schoolType: s.schoolType
        })));
      }
      
      // Fetch real grade distribution data
      await fetchGradeData();
    } catch (error) {
      console.error('Failed to load student distribution data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchGradeData = async () => {
    try {
      const schoolIdParam = selectedSchool === 'all' ? undefined : parseInt(selectedSchool);
      const response = await adminAPI.getStudentDistributionByGrade(schoolIdParam);
      
      if (response.grades) {
        setGradeData(response.grades);
      }
      
      // Update selected school type
      if (selectedSchool !== 'all') {
        const school = schools.find(s => s.schoolId.toString() === selectedSchool);
        setSelectedSchoolType(school?.schoolType || '');
      } else {
        setSelectedSchoolType('');
      }
    } catch (error) {
      console.error('Failed to fetch grade distribution:', error);
      setGradeData([]);
    }
  };

  // Refetch data when school filter changes
  useEffect(() => {
    if (!loading && schools.length > 0) {
      fetchGradeData();
    }
  }, [selectedSchool]);

  const getBarColor = () => {
    if (selectedSchool === 'all') {
      return '#3b82f6'; // Default blue for all schools
    }
    
    // Match colors with school type badges
    switch (selectedSchoolType) {
      case 'International':
        return '#10b981'; // Green
      case 'National':
        return '#ec4899'; // Pink
      case 'National & International':
        return '#3b82f6'; // Blue
      default:
        return '#3b82f6'; // Default blue
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-5 w-5 text-blue-600" />
            <h3 className="text-lg font-bold text-gray-900">Student Distribution by Grade</h3>
          </div>
          <p className="text-sm text-gray-600">Total student count per grade level</p>
        </div>
        
        {/* School Filter */}
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Filter by School:</label>
          <select
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Schools</option>
            {schools.map((school) => (
              <option key={school.schoolId} value={school.schoolId.toString()}>
                {school.schoolName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vertical Bar Chart for Grades */}
      <div className="flex gap-4 pt-4">
        {/* Y-Axis Scale */}
        <div className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-56" style={{ minWidth: '45px' }}>
          {(() => {
            // Calculate dynamic max value based on actual data
            const maxStudentCount = Math.max(...gradeData.map(g => g.studentCount), 10);
            // Round up to nearest 10, 20, 50, 100, or 200
            let maxScale;
            if (maxStudentCount <= 10) maxScale = 10;
            else if (maxStudentCount <= 20) maxScale = 20;
            else if (maxStudentCount <= 50) maxScale = 50;
            else if (maxStudentCount <= 100) maxScale = 100;
            else if (maxStudentCount <= 200) maxScale = 200;
            else maxScale = Math.ceil(maxStudentCount / 100) * 100;
            
            const step = maxScale / 10;
            const scaleValues = [];
            for (let i = 10; i >= 0; i--) {
              scaleValues.push(
                <span key={i}>{Math.round(step * i)}</span>
              );
            }
            return scaleValues;
          })()}
        </div>

        {/* Chart Area */}
        <div className="flex-1 flex flex-col">
          {/* Bars Container */}
          <div className="flex justify-around gap-1 px-4 h-56 border-l-2 border-b-2 border-gray-300">
            {gradeData.map((grade) => {
              // Calculate dynamic max value
              const maxStudentCount = Math.max(...gradeData.map(g => g.studentCount), 10);
              let maxScale;
              if (maxStudentCount <= 10) maxScale = 10;
              else if (maxStudentCount <= 20) maxScale = 20;
              else if (maxStudentCount <= 50) maxScale = 50;
              else if (maxStudentCount <= 100) maxScale = 100;
              else if (maxStudentCount <= 200) maxScale = 200;
              else maxScale = Math.ceil(maxStudentCount / 100) * 100;
              
              const heightPercentage = (grade.studentCount / maxScale) * 100;
              const color = getBarColor(); // Dynamic color based on school type

              return (
                <div 
                  key={grade.grade} 
                  className="flex flex-col items-center justify-end h-full"
                  style={{ width: '40px' }}
                >
                  {/* Student count label */}
                  <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                    {grade.studentCount}
                  </span>
                  {/* Bar */}
                  <div 
                    className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                    style={{ 
                      backgroundColor: color,
                      height: `${Math.min(100, heightPercentage)}%`,
                      minHeight: grade.studentCount > 0 ? '4px' : '0px'
                    }}
                    title={`${grade.gradeName}: ${grade.studentCount} students`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/20 to-white/40 rounded-t-lg"></div>
                  </div>
                </div>
              );
            })}
          </div>
          
          {/* X-Axis Labels */}
          <div className="flex justify-around gap-1 px-4 pt-3 pb-2">
            {gradeData.map((grade) => (
              <div key={grade.grade} className="text-center" style={{ width: '40px' }}>
                <span className="text-xs font-medium text-gray-700">
                  G{grade.grade}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDistributionByGrade;
