import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  BarChart3,
  Building,
  MapPin,
  Users,
  FileText,
  TrendingUp,
  Settings
} from 'lucide-react';

interface RegionalAdminSidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const RegionalAdminSidebar: React.FC<RegionalAdminSidebarProps> = ({
  sidebarOpen,
  setSidebarOpen
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const menuItems = [
    {
      icon: BarChart3,
      label: 'Dashboard',
      path: '/regional_admin_dashbord',
      active: location.pathname === '/regional_admin_dashbord'
    },
    {
      icon: Building,
      label: 'Schools',
      path: '/regional_admin_dashbord/schools',
      active: location.pathname === '/regional_admin_dashbord/schools'
    },
    {
      icon: MapPin,
      label: 'Regions',
      path: '/regional_admin_dashbord/regions',
      active: location.pathname === '/regional_admin_dashbord/regions'
    },
    {
      icon: Users,
      label: 'Students',
      path: '/regional_admin_dashbord/students',
      active: location.pathname === '/regional_admin_dashbord/students'
    },
    {
      icon: FileText,
      label: 'Reports',
      path: '/regional_admin_dashbord/reports',
      active: location.pathname === '/regional_admin_dashbord/reports'
    },
    {
      icon: TrendingUp,
      label: 'Analytics',
      path: '/regional_admin_dashbord',
      active: false
    },
    {
      icon: Settings,
      label: 'Settings',
      path: '/regional_admin_dashbord',
      active: false
    }
  ];

  return (
    <aside className={`${sidebarOpen ? 'w-64' : 'w-20'} bg-white border-r border-gray-200 fixed left-0 top-16 h-[calc(100vh-4rem)] transition-all duration-300 z-40 shadow-sm overflow-y-auto`}>
      <div className="p-4">
        {/* Sidebar Header */}
        <div className={`mb-6 ${!sidebarOpen && 'flex justify-center'}`}>
          {sidebarOpen ? (
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wider">
                Regional Admin
              </h2>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          ) : (
            <button
              onClick={() => setSidebarOpen(true)}
              className="w-full flex justify-center p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          )}
        </div>

        {/* Navigation Items */}
        <nav className="space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                onClick={() => {
                  navigate(item.path);
                  if (!sidebarOpen) setSidebarOpen(true);
                }}
                className={`w-full flex items-center ${sidebarOpen ? 'space-x-3 px-4' : 'justify-center px-2'} py-3 rounded-lg transition-colors group ${
                  item.active
                    ? 'bg-yellow-50 text-yellow-700 border-l-4 border-yellow-500'
                    : 'text-gray-700 hover:bg-yellow-50 hover:text-yellow-700'
                }`}
                title={!sidebarOpen ? item.label : undefined}
              >
                <Icon className={`h-5 w-5 flex-shrink-0 ${item.active ? 'text-yellow-600' : 'text-gray-500 group-hover:text-yellow-600'}`} />
                {sidebarOpen && (
                  <span className="text-sm font-medium">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </aside>
  );
};

export default RegionalAdminSidebar;
