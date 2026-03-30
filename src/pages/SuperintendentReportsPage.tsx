import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import SuperintendentLayout from '../components/SuperintendentLayout';
import SuperintendentStudentPerformanceTab from '../components/superintendent/SuperintendentStudentPerformanceTab';
import SuperintendentRegionComparisonTab from '../components/superintendent/SuperintendentRegionComparisonTab';
import SuperintendentSchoolComparisonTab from '../components/superintendent/SuperintendentSchoolComparisonTab';
import SuperintendentSubjectAnalysisTab from '../components/superintendent/SuperintendentSubjectAnalysisTab';

const TABS = [
  'Student Performance',
  'Region Comparison',
  'School Comparison',
  'Subject Analysis'
];

const SuperintendentReportsPage: React.FC = () => {
  const [tab, setTab] = useState('Student Performance');
  const [schoolTabRegionIds, setSchoolTabRegionIds] = useState<number[]>([]);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const st = location.state as { openSchoolTab?: boolean; regionIds?: number[] } | null | undefined;
    if (st?.openSchoolTab && st.regionIds?.length) {
      setTab('School Comparison');
      setSchoolTabRegionIds(st.regionIds);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  return (
    <SuperintendentLayout title="Reports" subtitle="Superintendent-level reporting across all assigned regions.">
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

      {tab === 'Student Performance' && <SuperintendentStudentPerformanceTab />}
      {tab === 'Region Comparison' && <SuperintendentRegionComparisonTab />}
      {tab === 'School Comparison' && (
        <SuperintendentSchoolComparisonTab initialRegionIds={schoolTabRegionIds} />
      )}
      {tab === 'Subject Analysis' && <SuperintendentSubjectAnalysisTab />}
    </SuperintendentLayout>
  );
};

export default SuperintendentReportsPage;
