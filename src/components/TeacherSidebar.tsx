import React, { useState } from 'react';
import { 
  BarChart3,
  Users,
  FileText,
  TrendingUp,
  Menu,
  ArrowLeft,
  User,
  Target,
  BookOpen
} from 'lucide-react';

interface TeacherSidebarProps {
  activeView: 'overview' | 'comparison' | 'reports' | 'detailed-reports';
  onViewChange: (view: 'overview' | 'comparison' | 'reports' | 'detailed-reports') => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const TeacherSidebar: React.FC<TeacherSidebarProps> = ({
  activeView,
  onViewChange,
  sidebarOpen,
  setSidebarOpen
}) => {
  return (
    <aside className={`${sidebarOpen ? 'w-64' : 'w-20'} bg-white border-r border-gray-200 fixed left-0 top-16 h-[calc(100vh-4rem)] transition-all duration-300 z-40 shadow-sm overflow-y-auto`}>
      <div className="p-4">
        {/* Sidebar Toggle Button */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="w-full flex items-center justify-end p-2 mb-4 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
        >
          {sidebarOpen ? <ArrowLeft className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        {/* Navigation Items */}
        <nav className="space-y-2">
          <button
            onClick={() => onViewChange('overview')}
            className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors group ${
              activeView === 'overview'
                ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
            }`}
          >
            <BarChart3 className="h-5 w-5 flex-shrink-0" />
            {sidebarOpen && <span className="font-medium">Overview</span>}
          </button>
          
          <button
            onClick={() => onViewChange('comparison')}
            className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors group ${
              activeView === 'comparison'
                ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
            }`}
          >
            <TrendingUp className="h-5 w-5 flex-shrink-0" />
            {sidebarOpen && <span className="font-medium">Student Comparison</span>}
          </button>
          
          <button
            onClick={() => onViewChange('reports')}
            className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors group ${
              activeView === 'reports'
                ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
            }`}
          >
            <FileText className="h-5 w-5 flex-shrink-0" />
            {sidebarOpen && <span className="font-medium">Assessment Reports</span>}
          </button>

          <button
            onClick={() => onViewChange('detailed-reports')}
            className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors group ${
              activeView === 'detailed-reports'
                ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
            }`}
          >
            <Target className="h-5 w-5 flex-shrink-0" />
            {sidebarOpen && <span className="font-medium">Detailed Analytics</span>}
          </button>

          <div className="border-t border-gray-200 my-4"></div>

          <div className={`px-4 py-2 ${sidebarOpen ? '' : 'text-center'}`}>
            {sidebarOpen ? (
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Quick Stats</p>
            ) : (
              <Target className="h-5 w-5 mx-auto text-gray-400" />
            )}
          </div>

          <div className={`px-4 py-2 ${sidebarOpen ? '' : 'text-center'}`}>
            {sidebarOpen ? (
              <p className="text-xs text-gray-600">Select a grade to view analytics and compare student performance</p>
            ) : (
              <BookOpen className="h-5 w-5 mx-auto text-gray-400" />
            )}
          </div>
        </nav>
      </div>
    </aside>
  );
};

export default TeacherSidebar;
