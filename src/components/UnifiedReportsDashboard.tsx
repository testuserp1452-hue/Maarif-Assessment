import React, { useState } from 'react';
import SchoolPerformanceOverviewReport from './SchoolPerformanceOverviewReport';
import GradeWisePerformanceReport from './GradeWisePerformanceReport';
import SubjectPerformanceReport from './SubjectPerformanceReport';
import CompetencyMasteryReport from './CompetencyMasteryReport';
import StudentPerformanceReport from './StudentPerformanceReport';
import AssessmentPerformanceReport from './AssessmentPerformanceReport';
import AdvancedAnalyticsReport from './AdvancedAnalyticsReport';
import SchoolComparison from './SchoolComparison';
import { BarChart3, GraduationCap, BookOpen, TrendingUp, Target, Users, FileText, BarChart, Building2 } from 'lucide-react';

type ReportType = 'school' | 'grade' | 'subject' | 'competency' | 'student' | 'assessment' | 'advanced' | 'comparison';

const UnifiedReportsDashboard: React.FC = () => {
  const [activeReport, setActiveReport] = useState<ReportType>('school');

  const reportTabs = [
    {
      id: 'school' as ReportType,
      label: 'School Performance',
      icon: TrendingUp,
      description: 'Overall school analytics and performance insights'
    },
    {
      id: 'grade' as ReportType,
      label: 'Grade Performance',
      icon: GraduationCap,
      description: 'Grade-level analytics and performance comparison'
    },
    {
      id: 'subject' as ReportType,
      label: 'Subject Performance',
      icon: BookOpen,
      description: 'Subject-level analytics and competency insights'
    },
    {
      id: 'competency' as ReportType,
      label: 'Competency Mastery',
      icon: Target,
      description: 'Measure student mastery across competencies and identify skill gaps'
    },
    {
      id: 'student' as ReportType,
      label: 'Student Performance',
      icon: Users,
      description: 'Analyze individual student performance, growth trends, and competency mastery'
    },
    {
      id: 'assessment' as ReportType,
      label: 'Assessment Performance',
      icon: FileText,
      description: 'Deep analysis of assessment quality, student performance patterns, and question-level effectiveness'
    },
    {
      id: 'advanced' as ReportType,
      label: 'Advanced Analytics',
      icon: BarChart,
      description: 'Comprehensive analysis of student growth, difficulty, DOK, Lexile, and competency mastery'
    },
    {
      id: 'comparison' as ReportType,
      label: 'School Comparison',
      icon: Building2,
      description: 'Compare academic performance across multiple schools within a region'
    }
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="px-6 py-4">
          <h1 className="text-2xl font-bold text-gray-900">Reports Dashboard</h1>
          <p className="text-sm text-gray-600 mt-1">Comprehensive analytics and performance insights</p>
        </div>

        {/* Report Type Tabs */}
        <div className="px-6 border-t border-gray-200">
          <div className="flex space-x-1">
            {reportTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeReport === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveReport(tab.id)}
                  className={`
                    flex items-center gap-2 px-6 py-3 font-medium text-sm transition-all
                    ${isActive
                      ? 'bg-blue-600 text-white border-b-2 border-blue-600'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50 border-b-2 border-transparent'
                    }
                  `}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Report Content */}
      <div>
        {activeReport === 'school' && <SchoolPerformanceOverviewReport />}
        {activeReport === 'grade' && <GradeWisePerformanceReport />}
        {activeReport === 'subject' && <SubjectPerformanceReport />}
        {activeReport === 'competency' && <CompetencyMasteryReport />}
        {activeReport === 'student' && <StudentPerformanceReport />}
        {activeReport === 'assessment' && <AssessmentPerformanceReport />}
        {activeReport === 'advanced' && <AdvancedAnalyticsReport />}
        {activeReport === 'comparison' && <SchoolComparison />}
      </div>
    </div>
  );
};

export default UnifiedReportsDashboard;
