import React from 'react';
import { Question, AlertTriangle, Info, Clock, TrendingUp, TrendingDown } from 'lucide-react';

interface AssessmentWarningsProps {
  selectedQuestions: Question[];
  targetDurationSec?: number | null;
  computedDurationSec: number;
  bufferPercent: number;
}

const AssessmentWarnings: React.FC<AssessmentWarningsProps> = ({
  selectedQuestions,
  targetDurationSec,
  computedDurationSec,
  bufferPercent
}) => {
  const finalDurationSec = computedDurationSec + Math.round(computedDurationSec * (bufferPercent / 100));
  
  // Calculate DOK distribution
  const dokDistribution = selectedQuestions.reduce((acc, q) => {
    const dok = q.dokLevel || 0;
    acc[dok] = (acc[dok] || 0) + 1;
    return acc;
  }, {} as Record<number, number>);

  // Calculate difficulty distribution
  const difficultyDistribution = selectedQuestions.reduce((acc, q) => {
    const diff = q.difficultyLevel;
    let range = '';
    if (diff >= 100 && diff <= 150) range = '100-150';
    else if (diff >= 151 && diff <= 200) range = '151-200';
    else if (diff >= 201 && diff <= 250) range = '201-250';
    else if (diff >= 251 && diff <= 300) range = '251-300';
    else if (diff >= 301 && diff <= 350) range = '301-350';
    else range = 'Other';
    
    acc[range] = (acc[range] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const totalQuestions = selectedQuestions.length;
  const warnings: Array<{ type: 'warning' | 'info' | 'success'; message: string; icon?: React.ReactNode }> = [];

  // DOK Distribution Warnings
  if (totalQuestions > 0) {
    const dok1Count = dokDistribution[1] || 0;
    const dok2Count = dokDistribution[2] || 0;
    const dok3Count = dokDistribution[3] || 0;
    const dok4Count = dokDistribution[4] || 0;
    const dok1Percent = (dok1Count / totalQuestions) * 100;
    const dok4Percent = (dok4Count / totalQuestions) * 100;

    if (dok1Percent > 50) {
      warnings.push({
        type: 'warning',
        message: `Too many DOK Level 1 questions (${dok1Count}/${totalQuestions} = ${dok1Percent.toFixed(0)}%). Consider adding more higher-order thinking questions.`,
        icon: <AlertTriangle className="h-4 w-4" />
      });
    }

    if (dok4Percent > 30) {
      warnings.push({
        type: 'warning',
        message: `High proportion of DOK Level 4 questions (${dok4Count}/${totalQuestions} = ${dok4Percent.toFixed(0)}%). Ensure students have sufficient time for complex tasks.`,
        icon: <AlertTriangle className="h-4 w-4" />
      });
    }

    // Check for balanced DOK distribution
    const hasBalancedDOK = dok1Count > 0 && dok2Count > 0 && (dok3Count > 0 || dok4Count > 0);
    if (hasBalancedDOK && totalQuestions >= 5) {
      warnings.push({
        type: 'success',
        message: `Good DOK distribution: Level 1 (${dok1Count}), Level 2 (${dok2Count}), Level 3+ (${dok3Count + dok4Count})`,
        icon: <Info className="h-4 w-4" />
      });
    }
  }

  // Difficulty Balance Warnings
  if (totalQuestions > 0) {
    const easyCount = difficultyDistribution['100-150'] || 0;
    const mediumCount = (difficultyDistribution['151-200'] || 0) + (difficultyDistribution['201-250'] || 0);
    const hardCount = (difficultyDistribution['251-300'] || 0) + (difficultyDistribution['301-350'] || 0);
    const easyPercent = (easyCount / totalQuestions) * 100;
    const hardPercent = (hardCount / totalQuestions) * 100;

    if (easyPercent > 60) {
      warnings.push({
        type: 'warning',
        message: `Too many easy questions (${easyCount}/${totalQuestions} = ${easyPercent.toFixed(0)}%). Consider adding more challenging items.`,
        icon: <TrendingDown className="h-4 w-4" />
      });
    }

    if (hardPercent > 50) {
      warnings.push({
        type: 'warning',
        message: `High proportion of difficult questions (${hardCount}/${totalQuestions} = ${hardPercent.toFixed(0)}%). Ensure appropriate for grade level.`,
        icon: <TrendingUp className="h-4 w-4" />
      });
    }

    // Check for balanced difficulty
    if (easyCount > 0 && mediumCount > 0 && hardCount > 0 && totalQuestions >= 6) {
      warnings.push({
        type: 'success',
        message: `Balanced difficulty: Easy (${easyCount}), Medium (${mediumCount}), Hard (${hardCount})`,
        icon: <Info className="h-4 w-4" />
      });
    }
  }

  // Duration Warnings & Recommendations
  if (targetDurationSec) {
    const diffSec = finalDurationSec - targetDurationSec;
    const diffPercent = Math.abs((diffSec / targetDurationSec) * 100);

    if (diffSec > 60) {
      // Over target by more than 1 minute
      const questionsToRemove = Math.ceil(diffSec / (computedDurationSec / totalQuestions));
      warnings.push({
        type: 'warning',
        message: `Assessment exceeds target by ${Math.round(diffSec / 60)} min (${diffPercent.toFixed(0)}% over). Consider removing ~${questionsToRemove} question(s) or reducing buffer.`,
        icon: <Clock className="h-4 w-4" />
      });
    } else if (diffSec < -60) {
      // Under target by more than 1 minute
      const avgTimePerQuestion = totalQuestions > 0 ? computedDurationSec / totalQuestions : 30;
      const questionsToAdd = Math.ceil(Math.abs(diffSec) / avgTimePerQuestion);
      warnings.push({
        type: 'info',
        message: `Assessment is ${Math.round(Math.abs(diffSec) / 60)} min (${diffPercent.toFixed(0)}%) under target. Consider adding ~${questionsToAdd} question(s) or increasing buffer.`,
        icon: <Clock className="h-4 w-4" />
      });
    } else if (Math.abs(diffSec) <= 30) {
      warnings.push({
        type: 'success',
        message: `Duration matches target (${Math.abs(diffSec)}s difference)`,
        icon: <Clock className="h-4 w-4" />
      });
    }
  } else if (totalQuestions > 0) {
    // No target set - provide recommendation
    const avgTimePerQuestion = computedDurationSec / totalQuestions;
    const recommendedQuestions = targetDurationSec 
      ? Math.round(targetDurationSec / (avgTimePerQuestion * (1 + bufferPercent / 100)))
      : null;
    
    warnings.push({
      type: 'info',
      message: `Average time per question: ${Math.round(avgTimePerQuestion)}s. Set a target duration to get recommendations.`,
      icon: <Info className="h-4 w-4" />
    });
  }

  // Question count recommendation based on target duration
  if (targetDurationSec && totalQuestions > 0) {
    const avgTimePerQuestion = computedDurationSec / totalQuestions;
    const idealQuestionCount = Math.round(targetDurationSec / (avgTimePerQuestion * (1 + bufferPercent / 100)));
    const diff = idealQuestionCount - totalQuestions;
    
    if (Math.abs(diff) > 2) {
      warnings.push({
        type: 'info',
        message: `Based on target duration, ideal question count: ${idealQuestionCount} (currently ${totalQuestions}, ${diff > 0 ? 'add' : 'remove'} ${Math.abs(diff)})`,
        icon: <Info className="h-4 w-4" />
      });
    }
  }

  if (warnings.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      {warnings.map((warning, idx) => (
        <div
          key={idx}
          className={`flex items-start space-x-3 p-3 rounded-lg border ${
            warning.type === 'warning'
              ? 'bg-yellow-50 border-yellow-200 text-yellow-800'
              : warning.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          <div className="flex-shrink-0 mt-0.5">
            {warning.icon || <Info className="h-4 w-4" />}
          </div>
          <p className="text-sm font-medium flex-1">{warning.message}</p>
        </div>
      ))}
    </div>
  );
};

export default AssessmentWarnings;
