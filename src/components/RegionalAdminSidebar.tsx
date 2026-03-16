import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  BarChart3,
  Building,
  MapPin,
  Users,
  FileText,
  TrendingUp,
  Settings
} from 'lucide-react';
import '../pages/regionalAdminDashboard.css';

interface RegionalAdminSidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const RegionalAdminSidebar: React.FC<RegionalAdminSidebarProps> = () => {
  const location = useLocation();

  const menuItems = [
    {
      section: 'Overview',
      items: [
        {
          icon: BarChart3,
          label: 'Dashboard',
          path: '/regional_admin_dashbord',
          badge: null,
        },
        {
          icon: Building,
          label: 'Schools',
          path: '/regional_admin_dashbord/schools',
          badge: '10',
        },
        {
          icon: MapPin,
          label: 'Regions',
          path: '/regional_admin_dashbord/regions',
          badge: null,
        },
        {
          icon: Users,
          label: 'Students',
          path: '/regional_admin_dashbord/students',
          badge: '188',
        },
      ],
    },
    {
      section: 'Insights',
      items: [
        {
          icon: FileText,
          label: 'Reports',
          path: '/regional_admin_dashbord/reports',
          badge: null,
        },
        {
          icon: TrendingUp,
          label: 'Analytics',
          path: '/regional_admin_dashbord/analytics',
          badge: null,
        },
      ],
    },
    {
      section: 'System',
      items: [
        {
          icon: Settings,
          label: 'Settings',
          path: '/regional_admin_dashbord/settings',
          badge: null,
        },
      ],
    },
  ];

  const [isOpen, setIsOpen] = useState(true);
  const sidebarClass = `ra-sidebar ${isOpen ? 'ra-sidebar-open' : 'ra-sidebar-collapsed'}`;

  return (
    <aside className={sidebarClass}>
      {/* Logo / brand */}
      <div className="ra-logo-area">
        <div className="ra-logo-mark" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="ra-logo-icon">
              <BarChart3 className="w-3 h-3" />
            </div>
            <div>
              <div className="ra-logo-text">Maarif</div>
              <div className="ra-logo-sub">Assessment Portal</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#6b7280',
              cursor: 'pointer',
              padding: '4px',
            }}
            title={isOpen ? 'Collapse' : 'Expand'}
          >
            {isOpen ? (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                <path d="M10 4L6 8L10 12" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                <path d="M6 4L10 8L6 12" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Navigation sections */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {menuItems.map((section) => (
          <div className="ra-nav-sec" key={section.section}>
            <div className="ra-nav-label">{section.section}</div>
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.label}
                  to={item.path}
                  className={`ra-nav-item ${active ? 'active' : ''}`}
                >
                  <Icon className="ra-nav-icon" />
                  <span>{item.label}</span>
                  {item.badge && <span className="ra-nav-badge">{item.badge}</span>}
                </Link>
              );
            })}
          </div>
        ))}

        {/* Footer / profile summary */}
        <div className="ra-sidebar-foot">
          <div className="ra-sidebar-foot-inner">
            <div className="ra-sidebar-foot-title">East Region Admin</div>
            <div className="ra-sidebar-foot-sub">Regional Admin</div>
            <div className="ra-sidebar-foot-status">
              <div className="ra-sidebar-foot-status-dot" />
              <span>Active session</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default RegionalAdminSidebar;
