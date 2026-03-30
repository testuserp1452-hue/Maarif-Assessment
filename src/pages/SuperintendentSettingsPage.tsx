import React from 'react';
import SuperintendentLayout from '../components/SuperintendentLayout';

const SuperintendentSettingsPage: React.FC = () => {
  return (
    <SuperintendentLayout title="Profile / Settings" subtitle="Manage superintendent profile and dashboard preferences.">
      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
        <div>
          <div className="text-sm font-semibold text-gray-800">Profile</div>
          <div className="text-sm text-gray-500">Name, username, password reset and security.</div>
        </div>
        <div>
          <div className="text-sm font-semibold text-gray-800">Dashboard Preferences</div>
          <div className="text-sm text-gray-500">Default filters, saved views, and report defaults.</div>
        </div>
      </div>
    </SuperintendentLayout>
  );
};

export default SuperintendentSettingsPage;
