import React, { useState } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';

const RegionalAdminSettings: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />

      <div className="flex pt-16">
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        <main
          className={`flex-1 transition-all duration-300 ${
            sidebarOpen ? 'ml-64' : 'ml-20'
          } h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}
        >
          <div className="w-full px-6 py-6">
            <div className="page-header-card">
              <div className="page-header">
                <div>
                  <div className="page-title">Settings</div>
                  <div className="page-sub">
                    Configure regional preferences and account-level options.
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="ch">
                <div className="ct">Regional settings</div>
              </div>
              <div className="cb">
                <p className="text-sm text-gray-600">
                  This page is ready for your regional settings forms and
                  controls. You can add sections here to manage permissions,
                  notifications, and other options.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminSettings;

