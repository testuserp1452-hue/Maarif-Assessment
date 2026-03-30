import React, { useEffect, useMemo, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import { adminAPI } from '../services/api';

type SubjectCount = { subjectId: number; subjectName: string; count: number };
type QuestionTypeCount = { questionType: string; count: number };
type DokLevelCount = { dokLevel: number; count: number };

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#6366f1', '#ef4444', '#0ea5e9', '#14b8a6', '#f97316'];
const CHART_CARD_CLASS = 'border border-gray-200 rounded-xl p-4 bg-white';

const formatQuestionTypeLabel = (value: string) => {
  if (!value) return '';
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const SubjectWiseQuestionReport: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [subjectId, setSubjectId] = useState<string>('all');
  const [questionType, setQuestionType] = useState<string>('all');
  const [dokLevel, setDokLevel] = useState<string>('all');

  const [totalQuestions, setTotalQuestions] = useState(0);
  const [subjectCounts, setSubjectCounts] = useState<SubjectCount[]>([]);
  const [questionTypeCounts, setQuestionTypeCounts] = useState<QuestionTypeCount[]>([]);
  const [dokLevelCounts, setDokLevelCounts] = useState<DokLevelCount[]>([]);
  const [filterOptions, setFilterOptions] = useState<{
    subjects: Array<{ id: number; name: string }>;
    questionTypes: string[];
    dokLevels: number[];
  }>({ subjects: [], questionTypes: [], dokLevels: [1, 2, 3, 4] });

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        setLoading(true);
        const data = await adminAPI.getSubjectWiseQuestionReport({
          subjectId: subjectId === 'all' ? 'all' : Number(subjectId),
          questionType,
          dokLevel: dokLevel === 'all' ? 'all' : Number(dokLevel)
        });
        if (!alive) return;
        setTotalQuestions(Number(data?.totalQuestions || 0));
        setSubjectCounts(data?.subjectCounts || []);
        setQuestionTypeCounts(data?.questionTypeCounts || []);
        setDokLevelCounts(data?.dokLevelCounts || []);
        setFilterOptions(data?.filterOptions || { subjects: [], questionTypes: [], dokLevels: [1, 2, 3, 4] });
      } catch (error) {
        console.error('Failed to load subject-wise question report:', error);
        if (!alive) return;
        setTotalQuestions(0);
        setSubjectCounts([]);
        setQuestionTypeCounts([]);
        setDokLevelCounts([]);
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [subjectId, questionType, dokLevel]);

  const dokChartData = useMemo(
    () =>
      [1, 2, 3, 4].map((d) => ({
        dok: `DOK ${d}`,
        count: Number(dokLevelCounts.find((x) => Number(x.dokLevel) === d)?.count || 0)
      })),
    [dokLevelCounts]
  );

  const pieData = useMemo(
    () => subjectCounts.filter((item) => Number(item.count || 0) > 0),
    [subjectCounts]
  );

  const questionTypeChartData = useMemo(
    () =>
      questionTypeCounts.map((item) => ({
        ...item,
        questionTypeLabel: formatQuestionTypeLabel(item.questionType)
      })),
    [questionTypeCounts]
  );

  return (
    <div className="bg-white rounded-[14px] p-5 border border-gray-200" style={{ boxShadow: 'var(--shadow-sm)' }}>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-4">
        <div>
          <h3 className="text-[17px] font-bold text-gray-900">Subject-wise Question Report</h3>
          <p className="text-xs text-gray-500 mt-1">
            Subject question distribution, question type counts, and DOK level counts (real DB data).
          </p>
        </div>
        <div className="text-sm font-semibold text-gray-700 md:text-right">Total Questions: {totalQuestions}</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
        <div>
          <label className="block text-[11px] font-medium text-gray-600 mb-1">Subject</label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
          >
            <option value="all">All Subjects</option>
            {filterOptions.subjects.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-gray-600 mb-1">Question Type</label>
          <select
            value={questionType}
            onChange={(e) => setQuestionType(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
          >
            <option value="all">All Question Types</option>
            {filterOptions.questionTypes.map((qt) => (
              <option key={qt} value={qt}>
                {qt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-gray-600 mb-1">DOK Level</label>
          <select
            value={dokLevel}
            onChange={(e) => setDokLevel(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
          >
            <option value="all">All DOK Levels</option>
            {filterOptions.dokLevels.map((d) => (
              <option key={d} value={String(d)}>
                DOK {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-sm text-gray-500 text-center">Loading question report...</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className={CHART_CARD_CLASS}>
            <div className="text-sm font-semibold text-gray-800 mb-2">Subject-wise Question Count</div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="count"
                    nameKey="subjectName"
                    innerRadius={45}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="#ffffff"
                    strokeWidth={2}
                  >
                    {pieData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => [value, 'Questions']} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={CHART_CARD_CLASS}>
            <div className="text-sm font-semibold text-gray-800 mb-2">Question Type Count</div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionTypeChartData} margin={{ top: 10, right: 10, left: 0, bottom: 14 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis
                    dataKey="questionTypeLabel"
                    tick={{ fontSize: 11, fill: '#111827', fontWeight: 600 }}
                    angle={-20}
                    textAnchor="end"
                    interval={0}
                    height={48}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) => [value, 'Questions']}
                    labelFormatter={(label) => formatQuestionTypeLabel(String(label))}
                  />
                  <Bar dataKey="count" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={CHART_CARD_CLASS}>
            <div className="text-sm font-semibold text-gray-800 mb-2">DOK Level Count</div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dokChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="dok" tick={{ fontSize: 11, fill: '#111827', fontWeight: 600 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => [value, 'Questions']} />
                  <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubjectWiseQuestionReport;

