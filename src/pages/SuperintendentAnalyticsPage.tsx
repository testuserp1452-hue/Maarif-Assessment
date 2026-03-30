import React, { useState } from 'react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import SuperintendentCompetencyAnalysisTab from '../components/superintendent/SuperintendentCompetencyAnalysisTab';
import SuperintendentDokAnalysisTab from '../components/superintendent/SuperintendentDokAnalysisTab';
import SuperintendentLexileAnalysisTab from '../components/superintendent/SuperintendentLexileAnalysisTab';

const TABS = ['Competency Analysis', 'DOK Analysis', 'Lexile Growth', 'Difficulty Analysis'];

const SuperintendentAnalyticsPage: React.FC = () => {
  const [tab, setTab] = useState('Competency Analysis');

  return (
    <SuperintendentLayout title="Analytics" subtitle="Advanced insights for performance diagnosis and decision support.">
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-2 rounded-lg text-sm border ${
              tab === t ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-300 text-gray-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Competency Analysis' && <SuperintendentCompetencyAnalysisTab />}
      {tab === 'DOK Analysis' && <SuperintendentDokAnalysisTab />}
      {tab === 'Lexile Growth' && <SuperintendentLexileAnalysisTab />}
      {tab === 'Difficulty Analysis' && (
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="font-semibold text-gray-800">{tab}</div>
          <div className="text-sm text-gray-500 mt-1">Interactive chart area for difficulty analysis.</div>
        </div>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentAnalyticsPage;
