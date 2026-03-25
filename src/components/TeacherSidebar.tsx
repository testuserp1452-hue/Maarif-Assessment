import React from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  TrendingUp,
  Menu,
  ArrowLeft,
  GraduationCap,
  ChevronRight,
  Layers,
  BookMarked,
  Users,
  FileText
} from 'lucide-react';

interface TeacherSidebarProps {
  activeView: 'overview' | 'reports' | 'students' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'offline';
  onViewChange: (view: 'overview' | 'reports' | 'students' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'offline') => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const navItems: { id: 'overview' | 'reports' | 'students' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'offline'; label: string; shortLabel: string; icon: React.ElementType; description: string }[] = [
  { id: 'overview', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard, description: 'Overview of your assigned grades & students' },
  { id: 'reports', label: 'Assessments', shortLabel: 'Assessments', icon: ClipboardList, description: 'View all assessment submissions' },
  { id: 'competencies', label: 'Competencies', shortLabel: 'Competencies', icon: TrendingUp, description: 'Competency health & framework insights' },
  { id: 'dok', label: 'DOK Levels', shortLabel: 'DOK', icon: Layers, description: 'Depth of Knowledge performance across levels' },
  { id: 'lexile', label: 'Lexile Level', shortLabel: 'Lexile', icon: BookMarked, description: 'Lexile performance vs benchmarks' },
  { id: 'growth', label: 'Growth Metric', shortLabel: 'Growth', icon: TrendingUp, description: 'Growth over time and band shifts' },
  { id: 'students', label: 'Student Reports', shortLabel: 'Students', icon: Users, description: 'Student growth and detailed reports' },
  { id: 'offline', label: 'Offline Assessments', shortLabel: 'Offline', icon: FileText, description: 'Upload offline attempt papers for parsing' }
];

const TeacherSidebar: React.FC<TeacherSidebarProps> = ({
  activeView,
  onViewChange,
  sidebarOpen,
  setSidebarOpen
}) => {
  return (
    <aside
      className={`${
        sidebarOpen ? 'w-64' : 'w-20'
      } bg-white border-r border-gray-200 fixed left-0 top-16 h-[calc(100vh-4rem)] transition-all duration-300 z-40 shadow-sm overflow-y-auto flex flex-col`}
    >
      {/* Header: Teacher Panel branding */}
      <div className="p-4 border-b border-gray-100 shrink-0">
        <div className="flex items-center justify-between">
          {sidebarOpen ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-indigo-100 text-indigo-600">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Teacher Panel</p>
                <p className="text-sm text-gray-700 font-medium">Your assigned grades</p>
              </div>
            </div>
          ) : (
            <div className="flex justify-center w-full">
              <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-indigo-100 text-indigo-600">
                <GraduationCap className="h-5 w-5" />
              </div>
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors"
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {sidebarOpen ? <ArrowLeft className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1">
        {sidebarOpen ? (
          <>
            <p className="px-3 mb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Reports & analytics
            </p>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onViewChange(item.id)}
                  className={`w-full text-left rounded-lg transition-all group ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <div className="flex items-center gap-3 px-3 py-3">
                    <div
                      className={`flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${
                        isActive ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-100 text-gray-600 group-hover:bg-gray-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`font-medium ${isActive ? 'text-indigo-800' : 'text-gray-900'}`}>
                        {item.label}
                      </p>
                      <p className="text-xs text-gray-500 truncate">{item.description}</p>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-500' : 'text-gray-400'}`}
                    />
                  </div>
                </button>
              );
            })}
          </>
        ) : (
          <div className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onViewChange(item.id)}
                  title={item.label}
                  className={`w-full flex flex-col items-center justify-center py-3 rounded-lg transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-600'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-medium mt-1 truncate w-full text-center">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </nav>
    </aside>
  );
};

export default TeacherSidebar;
