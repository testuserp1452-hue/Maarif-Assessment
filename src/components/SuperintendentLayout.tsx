import React, { useState } from 'react';
import Navigation from './Navigation';
import SuperintendentSidebar from './SuperintendentSidebar';
import '../pages/superintendent.css';

type Props = {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
};

const SuperintendentLayout: React.FC<Props> = ({ title, subtitle, actions, children }) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="su-app">
      <Navigation />
      <div className="pt-16">
        <SuperintendentSidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
        <main className="su-main transition-all duration-200" style={{ marginLeft: collapsed ? 88 : 264 }}>
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h1 className="su-title">{title}</h1>
              {subtitle && <p className="su-subtitle">{subtitle}</p>}
            </div>
            {actions}
          </div>
          {children}
          
        </main>
      </div>
    </div>
  );
};

export default SuperintendentLayout;
