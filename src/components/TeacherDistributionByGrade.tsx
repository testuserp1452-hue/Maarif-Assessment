import React, { useEffect, useState } from 'react';
import { adminAPI } from '../services/api';
import { GraduationCap } from 'lucide-react';

interface GradeData {
  grade: number;
  gradeName: string;
  teacherCount: number;
}

interface TeacherDistributionByGradeProps {
  /** Optional filter – when provided, chart shows distribution for this school only */
  schoolId?: number | null;
  /** Refresh trigger - increment this to force a refresh of the graph */
  refreshTrigger?: number;
}

const TeacherDistributionByGrade: React.FC<TeacherDistributionByGradeProps> = ({ schoolId, refreshTrigger = 0 }) => {
  const [loading, setLoading] = useState(true);
  const [gradeData, setGradeData] = useState<GradeData[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const schoolIdParam = schoolId ?? undefined;

    adminAPI
      .getTeacherDistributionByGrade(schoolIdParam)
      .then(response => {
        if (!cancelled) {
          if (response.grades && response.grades.length > 0) {
            setGradeData(response.grades);
          } else {
            // If API returns empty, create empty data structure for all grades
            const emptyData = [];
            for (let i = 1; i <= 12; i++) {
              emptyData.push({
                grade: i,
                gradeName: `Grade ${i}`,
                teacherCount: 0
              });
            }
            setGradeData(emptyData);
          }
        }
      })
      .catch(error => {
        if (!cancelled) {
          console.error('Failed to fetch teacher grade distribution:', error);
          // Even on error, show empty graph with all grades at 0
          const emptyData = [];
          for (let i = 1; i <= 12; i++) {
            emptyData.push({
              grade: i,
              gradeName: `Grade ${i}`,
              teacherCount: 0
            });
          }
          setGradeData(emptyData);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [schoolId, refreshTrigger]);

  const getBarColor = () => '#6366f1'; // indigo

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin" />
      </div>
    );
  }

  // Always show the graph, even if all counts are 0
  // The API should return all grades 1-12 with counts (0 if no teachers)
  // If somehow we still have no data, show a message (shouldn't happen with the fix above)
  if (!gradeData.length) {
    return (
      <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-2">
          <GraduationCap className="h-5 w-5 text-indigo-600" />
          <h3 className="text-lg font-bold text-gray-900">Teacher Distribution by Grade</h3>
        </div>
        <p className="text-sm text-gray-600 mb-2">Total teacher count per grade level</p>
        <p className="text-sm text-gray-500">Loading teacher data...</p>
      </div>
    );
  }

  // Pre-compute max scale once
  // Always show at least scale of 10, even if max is 0 or 1
  const maxTeacherCount = Math.max(...gradeData.map(g => g.teacherCount), 1);
  let maxScale;
  if (maxTeacherCount === 0) maxScale = 10; // Show scale even with 0 teachers
  else if (maxTeacherCount === 1) maxScale = 10; // Show scale for single teacher
  else if (maxTeacherCount <= 10) maxScale = 10;
  else if (maxTeacherCount <= 20) maxScale = 20;
  else if (maxTeacherCount <= 50) maxScale = 50;
  else if (maxTeacherCount <= 100) maxScale = 100;
  else if (maxTeacherCount <= 200) maxScale = 200;
  else maxScale = Math.ceil(maxTeacherCount / 100) * 100;

  const step = maxScale / 10;
  const scaleValues: number[] = [];
  for (let i = 10; i >= 0; i--) {
    scaleValues.push(Math.round(step * i));
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <GraduationCap className="h-5 w-5 text-indigo-600" />
          <h3 className="text-lg font-bold text-gray-900">Teacher Distribution by Grade</h3>
        </div>
        <p className="text-sm text-gray-600">Total teacher count per grade level</p>
      </div>

      <div className="flex gap-4 pt-4">
        {/* Y-Axis Scale */}
        <div
          className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-56"
          style={{ minWidth: '45px' }}
        >
          {scaleValues.map((v, idx) => (
            <span key={idx}>{v}</span>
          ))}
        </div>

        {/* Chart Area */}
        <div className="flex-1 flex flex-col">
          {/* Bars Container */}
          <div className="flex justify-around gap-1 px-4 h-56 border-l-2 border-b-2 border-gray-300">
            {gradeData.map(grade => {
              const heightPercentage = (grade.teacherCount / maxScale) * 100;
              const color = getBarColor();

              return (
                <div
                  key={grade.grade}
                  className="flex flex-col items-center justify-end h-full"
                  style={{ width: '40px' }}
                >
                  <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                    {grade.teacherCount}
                  </span>
                  <div
                    className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                    style={{
                      backgroundColor: color,
                      height: `${Math.min(100, heightPercentage)}%`,
                      minHeight: grade.teacherCount > 0 ? '4px' : '0px'
                    }}
                    title={`${grade.gradeName}: ${grade.teacherCount} teachers`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/20 to-white/40 rounded-t-lg" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* X-Axis Labels */}
          <div className="flex justify-around gap-1 px-4 pt-3 pb-2">
            {gradeData.map(grade => (
              <div key={grade.grade} className="text-center" style={{ width: '40px' }}>
                <span className="text-xs font-medium text-gray-700">G{grade.grade}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TeacherDistributionByGrade;

