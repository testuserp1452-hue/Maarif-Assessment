import React, { useMemo, useState } from 'react';
import { AdminStats } from '../types';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

interface AdminStatsCardProps {
  stats: AdminStats;
  /** The currently selected subject name (used to decide whether to show Lexile stats). */
  subjectName?: string | null;
}

const AdminStatsCard: React.FC<AdminStatsCardProps> = ({ stats, subjectName }) => {
  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444'];
  const [questionDistView, setQuestionDistView] = useState<'difficulty' | 'dok'>('difficulty');

  const showLexile = useMemo(() => {
    const name = (subjectName || '').trim();
    // Lexile is relevant to English/ELA/Reading/Language subjects
    return /english|ela|reading|language/i.test(name);
  }, [subjectName]);

  const hasDok = (stats.dokDistribution?.length || 0) > 0;
  const questionDistData = useMemo(() => {
    if (questionDistView === 'dok' && hasDok) {
      return {
        title: 'Questions by DOK Level',
        data: stats.dokDistribution || [],
        xKey: 'label',
        yKey: 'count',
        barFill: '#8B5CF6'
      };
    }
    return {
      title: 'Questions by Difficulty',
      data: stats.difficultyDistribution || [],
      xKey: 'difficulty_range',
      yKey: 'count',
      barFill: '#3B82F6'
    };
  }, [questionDistView, hasDok, stats.difficultyDistribution, stats.dokDistribution]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mt-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-6">Statistics</h3>
      
      {/* Question Distribution (Difficulty / DOK toggle) */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-medium text-gray-700">{questionDistData.title}</h4>

          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              onClick={() => setQuestionDistView('difficulty')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                questionDistView === 'difficulty'
                  ? 'bg-white text-gray-900 shadow-sm border border-gray-200'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
              aria-pressed={questionDistView === 'difficulty'}
            >
              Difficulty
            </button>
            <button
              type="button"
              onClick={() => setQuestionDistView('dok')}
              disabled={!hasDok}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                questionDistView === 'dok'
                  ? 'bg-white text-gray-900 shadow-sm border border-gray-200'
                  : 'text-gray-600 hover:text-gray-900'
              } ${!hasDok ? 'opacity-50 cursor-not-allowed' : ''}`}
              aria-pressed={questionDistView === 'dok'}
              title={!hasDok ? 'No DOK data available' : 'View DOK distribution'}
            >
              DOK
            </button>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={questionDistData.data} margin={{ top: 10, right: 10, left: 0, bottom: 30 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis 
              dataKey={questionDistData.xKey as any}
              tick={{ fontSize: 11 }}
              interval={0}
              angle={-45}
              textAnchor="end"
              height={90}
            />
            <YAxis />
            <Tooltip />
            <Bar dataKey={questionDistData.yKey as any} fill={questionDistData.barFill} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Competency Distribution */}
      {stats.competencyDistribution && stats.competencyDistribution.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-gray-700 mb-3">Questions by Competency</h4>
          <ResponsiveContainer width="100%" height={Math.min(400, stats.competencyDistribution.length * 30)}>
            <BarChart 
              data={stats.competencyDistribution.map(c => ({
                ...c,
                displayName: c.code ? `${c.code} - ${c.name}` : c.name
              }))} 
              layout="vertical" 
              margin={{ left: 10, right: 20, top: 5, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" />
              <YAxis 
                dataKey="displayName"
                type="category" 
                width={200}
                tick={{ fontSize: 10 }}
              />
              <Tooltip 
                formatter={(value: number) => [value, 'Questions']}
                labelFormatter={(label) => `Competency: ${label}`}
              />
              <Bar dataKey="question_count" fill="#10B981" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Lexile Distribution */}
      {showLexile && stats.lexileDistribution && stats.lexileDistribution.length > 0 && (
        <div className="mt-8">
          <h4 className="text-sm font-medium text-gray-700 mb-3">Questions by Lexile Range</h4>
          <ResponsiveContainer width="100%" height={320}>
            <PieChart>
              <Pie
                data={stats.lexileDistribution.filter(d => (d.count || 0) > 0)}
                dataKey="count"
                nameKey="lexile_range"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={2}
                label={false}
                labelLine={false}
              >
                {stats.lexileDistribution
                  .filter(d => (d.count || 0) > 0)
                  .map((_, index) => (
                    <Cell key={`lexile-cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
              </Pie>
              <Tooltip formatter={(value: number) => [value, 'Questions']} />
              <Legend
                layout="vertical"
                align="right"
                verticalAlign="middle"
                iconType="circle"
                content={({ payload }) => (
                  <div style={{ maxHeight: 280, overflowY: 'auto' }} className="pr-1">
                    <div className="text-xs font-semibold text-gray-800 mb-2">Lexile Ranges</div>
                    <ul className="space-y-1">
                      {(payload || []).map((entry: any, idx: number) => (
                        <li key={`lexile-legend-${idx}`} className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: entry.color }}
                          />
                          <span className="text-xs text-gray-700">{entry.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export default AdminStatsCard;