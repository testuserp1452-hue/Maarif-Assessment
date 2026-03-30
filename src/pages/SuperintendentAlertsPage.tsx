import React from 'react';
import SuperintendentLayout from '../components/SuperintendentLayout';

const SuperintendentAlertsPage: React.FC = () => {
  return (
    <SuperintendentLayout title="Alerts / Insights" subtitle="Automated alerts for low performance and sudden drops.">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <div className="font-semibold text-rose-800">Low-performing regions</div>
          <div className="text-sm text-rose-700 mt-1">Regions below threshold are listed here.</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="font-semibold text-amber-800">Low completion schools</div>
          <div className="text-sm text-amber-700 mt-1">Schools with low completion rate.</div>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <div className="font-semibold text-indigo-800">Sudden performance drops</div>
          <div className="text-sm text-indigo-700 mt-1">Unexpected decline trends.</div>
        </div>
      </div>
    </SuperintendentLayout>
  );
};

export default SuperintendentAlertsPage;
