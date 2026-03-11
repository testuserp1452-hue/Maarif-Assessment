import React, { useMemo } from 'react';
import { AdminStats } from '../types';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';

interface SubjectDistributionCardProps {
  stats: AdminStats;
}

const SubjectDistributionCard: React.FC<SubjectDistributionCardProps> = ({ stats }) => {
  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4'];

  const data = useMemo(
    () => (stats.subjectDistribution || []).filter(s => (s.question_count || 0) > 0),
    [stats.subjectDistribution]
  );

  if (data.length === 0) return null;

  return (
    <div className="h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            outerRadius={75}
            dataKey="question_count"
            nameKey="name"
            labelLine={false}
            label={({ name, value }) => `${name}: ${value}`}
          >
            {data.map((_, index) => (
              <Cell key={`subject-cell-${index}`} fill={COLORS[index % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(value: number) => [value, 'Questions']} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SubjectDistributionCard;

