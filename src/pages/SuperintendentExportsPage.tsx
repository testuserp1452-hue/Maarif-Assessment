import React from 'react';
import SuperintendentLayout from '../components/SuperintendentLayout';

const ExportCard = ({ title, desc }: { title: string; desc: string }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4">
    <div className="font-semibold text-gray-800">{title}</div>
    <div className="text-sm text-gray-500 mt-1">{desc}</div>
    <button className="mt-3 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm">Export</button>
  </div>
);

const SuperintendentExportsPage: React.FC = () => {
  return (
    <SuperintendentLayout title="Exports" subtitle="Download superintendent-level reports.">
      <div className="grid gap-3 md:grid-cols-3">
        <ExportCard title="Student reports" desc="Download filtered student performance reports." />
        <ExportCard title="School reports" desc="Download school-level summaries and trends." />
        <ExportCard title="Region reports" desc="Download region comparisons and growth reports." />
      </div>
    </SuperintendentLayout>
  );
};

export default SuperintendentExportsPage;
