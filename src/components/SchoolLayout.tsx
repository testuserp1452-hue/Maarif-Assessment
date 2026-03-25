import React, { useState } from 'react';
import Navigation from './Navigation';
import { SchoolSidebar, type SchoolSidebarActiveTab } from './SchoolSidebar';

interface SchoolLayoutProps {
  activeTab: SchoolSidebarActiveTab;
  children: React.ReactNode;
}

const SchoolLayout: React.FC<SchoolLayoutProps> = ({ activeTab, children }) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  return (
    <>
      <style>{`
        :root {
          --bg: #f5f4f0;
          --surface: #ffffff;
          --surface-2: #f9f8f5;
          --border: #e8e5de;
          --text-primary: #1a1814;
          --text-secondary: #6b6459;
          --text-muted: #9e9589;
          --accent: #1e3a5f;
          --accent-light: #e8eef5;
          --green: #2d6a4f;
          --green-light: #e8f4ee;
          --amber: #b45309;
          --amber-light: #fef3cd;
          --rose: #9f1239;
          --rose-light: #fde8ec;
          --teal: #0f766e;
          --teal-light: #e6f4f3;
          --gold: #c9a227;
          --shadow-sm: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.06);
          --shadow: 0 4px 16px rgba(0,0,0,0.06), 0 1px 4px rgba(0,0,0,0.04);
          --shadow-lg: 0 12px 40px rgba(0,0,0,0.08), 0 4px 12px rgba(0,0,0,0.05);
          --radius: 14px;
          --radius-sm: 8px;
        }
        * { font-family: 'DM Sans', sans-serif; }
        .font-serif { font-family: 'DM Serif Display', serif; }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      <div
        className="h-screen flex flex-col overflow-hidden"
        style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}
      >
        <Navigation />
        <div className="flex-1 flex overflow-hidden" style={{ marginTop: '0' }}>
          <SchoolSidebar
            activeTab={activeTab}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
            hideOnMobile={false}
          />
          {children}
        </div>
      </div>
    </>
  );
};

export default SchoolLayout;

