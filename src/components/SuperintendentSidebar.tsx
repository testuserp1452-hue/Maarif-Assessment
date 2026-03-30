import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Map,
  Building2,
  Users,
  ClipboardList,
  FileText,
  BarChart3,
  Bell,
  Download,
  Settings,
  ChevronDown
} from 'lucide-react';

type Props = {
  collapsed: boolean;
  onToggle: () => void;
};

const SuperintendentSidebar: React.FC<Props> = ({ collapsed, onToggle }) => {
  const location = useLocation();

  const linkClass = (active: boolean) =>
    `su-sidebar-link ${active ? 'active' : ''} flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
      active ? 'text-indigo-700' : 'text-gray-700'
    }`;

  return (
    <aside className="su-sidebar fixed top-16 left-0 h-[calc(100vh-4rem)] z-30 transition-all" style={{ width: collapsed ? 88 : 264 }}>
      <div className="h-full overflow-y-auto p-3">
        <div className="flex items-center justify-between px-2 py-2 mb-2">
          {!collapsed && (
            <div>
              <div className="text-sm font-semibold text-gray-900">Superintendent</div>
              <div className="text-[11px] text-gray-500">Assessment Portal</div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${collapsed ? '-rotate-90' : 'rotate-90'}`} />
          </button>
        </div>

        <div className="space-y-1">
          {!collapsed && <div className="px-2 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Overview</div>}
          <Link to="/superintendent/dashboard" className={linkClass(location.pathname === '/superintendent/dashboard')}>
            <LayoutDashboard className="h-4 w-4" />
            {!collapsed && <span>Dashboard</span>}
          </Link>
          <Link to="/superintendent/regions" className={linkClass(location.pathname === '/superintendent/regions')}>
            <Map className="h-4 w-4" />
            {!collapsed && <span>Regions Overview</span>}
          </Link>
          <Link to="/superintendent/schools" className={linkClass(location.pathname === '/superintendent/schools')}>
            <Building2 className="h-4 w-4" />
            {!collapsed && <span>Schools</span>}
          </Link>
          <Link to="/superintendent/students" className={linkClass(location.pathname === '/superintendent/students')}>
            <Users className="h-4 w-4" />
            {!collapsed && <span>Students</span>}
          </Link>
          {!collapsed && <div className="px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Insights</div>}
          <Link to="/superintendent/assessments" className={linkClass(location.pathname === '/superintendent/assessments')}>
            <ClipboardList className="h-4 w-4" />
            {!collapsed && <span>Assessments</span>}
          </Link>
          <Link to="/superintendent/reports" className={linkClass(location.pathname === '/superintendent/reports')}>
            <FileText className="h-4 w-4" />
            {!collapsed && <span>Reports</span>}
          </Link>
          <Link to="/superintendent/analytics" className={linkClass(location.pathname === '/superintendent/analytics')}>
            <BarChart3 className="h-4 w-4" />
            {!collapsed && <span>Analytics</span>}
          </Link>
          <Link to="/superintendent/alerts" className={linkClass(location.pathname === '/superintendent/alerts')}>
            <Bell className="h-4 w-4" />
            {!collapsed && <span>Alerts / Insights</span>}
          </Link>
          <Link to="/superintendent/exports" className={linkClass(location.pathname === '/superintendent/exports')}>
            <Download className="h-4 w-4" />
            {!collapsed && <span>Exports</span>}
          </Link>
          {!collapsed && <div className="px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">System</div>}
          <Link to="/superintendent/settings" className={linkClass(location.pathname === '/superintendent/settings')}>
            <Settings className="h-4 w-4" />
            {!collapsed && <span>Profile / Settings</span>}
          </Link>
        </div>

        {!collapsed && (
          <div className="su-surface mt-6 p-3 text-xs text-gray-600">
            <div className="font-semibold text-gray-800">Reports</div>
            <div className="mt-1">Student Performance</div>
            <div>Region Comparison</div>
            <div>School Comparison</div>
            <div>Subject Analysis</div>
            <div className="mt-2 font-semibold text-gray-800">Analytics</div>
            <div className="mt-1">Competency Analysis</div>
            <div>DOK Analysis</div>
            <div>Lexile Growth</div>
            <div>Difficulty Analysis</div>
          </div>
        )}
      </div>
    </aside>
  );
};

export default SuperintendentSidebar;
