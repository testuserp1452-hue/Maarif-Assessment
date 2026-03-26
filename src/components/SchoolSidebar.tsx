import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Building2, FileText, TrendingUp, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export type SchoolSidebarActiveTab =
  | 'overview'
  | 'teachers'
  | 'students'
  | 'assessmentList'
  | 'reports';

interface SchoolSidebarProps {
  activeTab?: SchoolSidebarActiveTab;
  isCollapsed: boolean;
  onToggleCollapsed: (next: boolean) => void;
  widthCollapsed?: number;
  widthExpanded?: number;
  hideOnMobile?: boolean;
}

export const SchoolSidebar: React.FC<SchoolSidebarProps> = ({
  activeTab,
  isCollapsed,
  onToggleCollapsed,
  widthCollapsed = 80,
  widthExpanded = 220,
  hideOnMobile = false
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Many school pages don't define the SchoolDashboard CSS variables.
  // Use CSS var fallbacks so the sidebar never renders "invisible".
  const colors = {
    accent: 'var(--accent, #1e3a5f)',
    gold: 'var(--gold, #c9a227)'
  } as const;

  const go = (tab: SchoolSidebarActiveTab) => {
    navigate(`/school?tab=${tab}`);
  };

  const btnClass = (tab: SchoolSidebarActiveTab) =>
    `w-full flex items-center ${isCollapsed ? 'justify-center' : 'justify-start gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
      activeTab === tab
        ? 'bg-white/12 text-white'
        : 'text-white/60 hover:bg-white/7 hover:text-white/90'
    }`;

  const iconOpacity = (tab: SchoolSidebarActiveTab) => (activeTab === tab ? 1 : 0.8);

  return (
    <aside
      className={`${hideOnMobile ? 'hidden md:flex' : 'flex'} flex-col transition-all duration-300`}
      style={{
        width: isCollapsed ? `${widthCollapsed}px` : `${widthExpanded}px`,
        background: colors.accent,
        height: '100%'
      }}
    >
      <div className="px-5 pt-5 pb-5 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: colors.gold }}>
            <Building2 className="h-5 w-5 text-white" />
          </div>
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => onToggleCollapsed(true)}
              className="text-white/60 hover:text-white"
              aria-label="Collapse sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {!isCollapsed && (
          <>
            <div className="font-serif text-white text-[19px] leading-tight mb-1">
              {user?.school?.name || 'Your School'}
            </div>
            <div className="text-[12px] text-white/55 tracking-wide">School Admin Portal</div>
          </>
        )}

        {isCollapsed && (
          <button
            type="button"
            onClick={() => onToggleCollapsed(false)}
            className="text-white/60 hover:text-white mt-2"
            aria-label="Expand sidebar"
          >
            <BarChart3 className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto hide-scrollbar px-3 py-4">
        <div className="mb-2">
          <button className={btnClass('overview')} onClick={() => go('overview')}>
            <BarChart3 className="h-[18px] w-[18px] flex-shrink-0" style={{ opacity: iconOpacity('overview') }} />
            {!isCollapsed && <span>Dashboard</span>}
          </button>

          <button className={btnClass('teachers')} onClick={() => go('teachers')}>
            <Users className="h-[18px] w-[18px] flex-shrink-0" style={{ opacity: iconOpacity('teachers') }} />
            {!isCollapsed && <span>Teachers</span>}
          </button>

          <button className={btnClass('students')} onClick={() => go('students')}>
            <Users className="h-[18px] w-[18px] flex-shrink-0" style={{ opacity: iconOpacity('students') }} />
            {!isCollapsed && <span>Students</span>}
          </button>

          <button className={btnClass('assessmentList')} onClick={() => go('assessmentList')}>
            <FileText className="h-[18px] w-[18px] flex-shrink-0" style={{ opacity: iconOpacity('assessmentList') }} />
            {!isCollapsed && <span>Assessment</span>}
          </button>

          <button className={btnClass('reports')} onClick={() => go('reports')}>
            <TrendingUp className="h-[18px] w-[18px] flex-shrink-0" style={{ opacity: iconOpacity('reports') }} />
            {!isCollapsed && <span>Reports</span>}
          </button>
        </div>
      </nav>

      <div className="px-3 py-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-[14px] font-semibold text-white"
            style={{ background: colors.gold }}
          >
            {user?.username?.[0]?.toUpperCase() || 'A'}
          </div>
          {!isCollapsed && (
            <div>
              <div className="text-[14px] font-medium text-white">Admin</div>
              <div className="text-[12px] text-white/40">School Principal</div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

