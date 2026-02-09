import React, { useMemo } from 'react';
import { ArrowRightLeft, Clock, X, Plus } from 'lucide-react';
import { Question } from '../types';

interface SwapSuggestion {
  removeQuestion: Question;
  addQuestion: Question | null; // null if just suggesting removal
  timeSaved: number; // seconds saved/added
  reason: string;
}

interface ItemSwapSuggestionsProps {
  selectedQuestions: Question[];
  availableQuestions: Question[];
  targetDurationSec?: number | null;
  computedDurationSec: number;
  bufferPercent: number;
  onSwap: (removeId: number, addId: number | null) => void;
}

const ItemSwapSuggestions: React.FC<ItemSwapSuggestionsProps> = ({
  selectedQuestions,
  availableQuestions,
  targetDurationSec,
  computedDurationSec,
  bufferPercent,
  onSwap
}) => {
  const finalDurationSec = computedDurationSec + Math.round(computedDurationSec * (bufferPercent / 100));

  const suggestions = useMemo(() => {
    if (!targetDurationSec || selectedQuestions.length === 0) {
      return [];
    }

    const diffSec = finalDurationSec - targetDurationSec;
    const suggestionsList: SwapSuggestion[] = [];

    // Get questions not currently selected
    const unselectedQuestions = availableQuestions.filter(
      q => !selectedQuestions.some(sq => sq.id === q.id)
    );

    if (diffSec > 30) {
      // Over target - suggest removing high-time questions
      const sortedByTime = [...selectedQuestions].sort(
        (a, b) => (b.expectedTimeSec || 30) - (a.expectedTimeSec || 30)
      );

      // Suggest removing top 3 longest questions
      for (let i = 0; i < Math.min(3, sortedByTime.length); i++) {
        const question = sortedByTime[i];
        const timeSaved = question.expectedTimeSec || 30;
        const timeSavedWithBuffer = timeSaved + Math.round(timeSaved * (bufferPercent / 100));

        // Try to find a replacement with similar characteristics but shorter time
        const similarShorter = unselectedQuestions
          .filter(q => {
            // Similar standard or standardFocus
            const standardMatch = q.standard === question.standard || 
              (question.standardFocus && q.standardFocus === question.standardFocus);
            // Similar DOK level (within 1 level)
            const dokMatch = !question.dokLevel || !q.dokLevel || 
              Math.abs((q.dokLevel || 0) - (question.dokLevel || 0)) <= 1;
            // Similar difficulty (within 50 points)
            const diffMatch = Math.abs(q.difficultyLevel - question.difficultyLevel) <= 50;
            // Shorter time
            const timeMatch = (q.expectedTimeSec || 30) < timeSaved;

            return standardMatch && dokMatch && diffMatch && timeMatch;
          })
          .sort((a, b) => (a.expectedTimeSec || 30) - (b.expectedTimeSec || 30))[0];

        if (similarShorter) {
          const replacementTimeSaved = timeSaved - (similarShorter.expectedTimeSec || 30);
          const replacementTimeSavedWithBuffer = replacementTimeSaved + 
            Math.round(replacementTimeSaved * (bufferPercent / 100));

          suggestionsList.push({
            removeQuestion: question,
            addQuestion: similarShorter,
            timeSaved: replacementTimeSavedWithBuffer,
            reason: `Replace with shorter similar question (${replacementTimeSavedWithBuffer}s saved)`
          });
        } else {
          // Just suggest removal
          suggestionsList.push({
            removeQuestion: question,
            addQuestion: null,
            timeSaved: timeSavedWithBuffer,
            reason: `Remove to save ${timeSavedWithBuffer}s`
          });
        }
      }
    } else if (diffSec < -30) {
      // Under target - suggest adding appropriate questions (no removal needed)
      const timeNeeded = Math.abs(diffSec);
      const timeNeededWithBuffer = timeNeeded + Math.round(timeNeeded * (bufferPercent / 100));

      // Find questions that fit the time gap
      const suitableQuestions = unselectedQuestions
        .filter(q => {
          const qTime = q.expectedTimeSec || 30;
          const qTimeWithBuffer = qTime + Math.round(qTime * (bufferPercent / 100));
          // Question should be close to the time needed (within 20% or at least fill some gap)
          return qTimeWithBuffer <= timeNeededWithBuffer * 1.2 && qTimeWithBuffer >= timeNeededWithBuffer * 0.5;
        })
        .sort((a, b) => {
          // Prefer questions closer to the needed time
          const aTime = (a.expectedTimeSec || 30) + Math.round((a.expectedTimeSec || 30) * (bufferPercent / 100));
          const bTime = (b.expectedTimeSec || 30) + Math.round((b.expectedTimeSec || 30) * (bufferPercent / 100));
          const aDiff = Math.abs(aTime - timeNeededWithBuffer);
          const bDiff = Math.abs(bTime - timeNeededWithBuffer);
          return aDiff - bDiff;
        })
        .slice(0, 3);

      for (const question of suitableQuestions) {
        const qTime = question.expectedTimeSec || 30;
        const qTimeWithBuffer = qTime + Math.round(qTime * (bufferPercent / 100));

        // For "add only" suggestions, create a dummy removeQuestion (won't be used)
        // We'll handle this in the UI to show it as "Add" only
        suggestionsList.push({
          removeQuestion: question, // Dummy - won't be removed, UI will handle this
          addQuestion: question,
          timeSaved: qTimeWithBuffer,
          reason: `Add to gain ${qTimeWithBuffer}s (${Math.round(qTimeWithBuffer / 60)} min)`
        });
      }
    }

    return suggestionsList;
  }, [selectedQuestions, availableQuestions, targetDurationSec, computedDurationSec, bufferPercent, finalDurationSec]);

  if (suggestions.length === 0) {
    return null;
  }

  const diffSec = targetDurationSec ? finalDurationSec - targetDurationSec : 0;
  const isOverTarget = diffSec > 30;
  const isUnderTarget = diffSec < -30;

  return (
    <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-lg p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <ArrowRightLeft className="h-5 w-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Item Swap Suggestions</h3>
        </div>
        <div className="text-sm text-gray-600">
          {isOverTarget && (
            <span className="text-orange-700 font-medium">
              Over target by {Math.round(Math.abs(diffSec) / 60)} min
            </span>
          )}
          {isUnderTarget && (
            <span className="text-blue-700 font-medium">
              Under target by {Math.round(Math.abs(diffSec) / 60)} min
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {suggestions.map((suggestion, idx) => {
          const isRemovalOnly = !suggestion.addQuestion;
          const isAddOnly = suggestion.addQuestion && suggestion.removeQuestion.id === suggestion.addQuestion.id;

          return (
            <div
              key={idx}
              className="bg-white rounded-lg p-4 border border-blue-200 shadow-sm"
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 mb-1">{suggestion.reason}</p>
                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                    <Clock className="h-3 w-3" />
                    <span>
                      {isRemovalOnly 
                        ? `Saves ${Math.round(suggestion.timeSaved / 60)} min`
                        : isAddOnly
                        ? `Adds ${Math.round(suggestion.timeSaved / 60)} min`
                        : `Net: ${suggestion.timeSaved > 0 ? '+' : ''}${Math.round(suggestion.timeSaved / 60)} min`
                      }
                    </span>
                  </div>
                </div>
                {isAddOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      if (suggestion.addQuestion) {
                        onSwap(-1, suggestion.addQuestion.id); // -1 means no removal, just add
                      }
                    }}
                    className="px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded hover:bg-green-700 transition-colors flex items-center space-x-1"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add</span>
                  </button>
                )}
                {!isRemovalOnly && !isAddOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      if (suggestion.addQuestion) {
                        onSwap(suggestion.removeQuestion.id, suggestion.addQuestion.id);
                      }
                    }}
                    className="px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded hover:bg-blue-700 transition-colors flex items-center space-x-1"
                  >
                    <ArrowRightLeft className="h-3 w-3" />
                    <span>Swap</span>
                  </button>
                )}
                {isRemovalOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      onSwap(suggestion.removeQuestion.id, null);
                    }}
                    className="px-3 py-1.5 bg-orange-600 text-white text-xs font-medium rounded hover:bg-orange-700 transition-colors flex items-center space-x-1"
                  >
                    <X className="h-3 w-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              <div className={`grid gap-3 ${isAddOnly ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
                {/* Remove/Replace Question - Only show if not add-only */}
                {!isAddOnly && (
                  <div className={`p-3 rounded border-2 ${isRemovalOnly ? 'border-red-200 bg-red-50' : 'border-orange-200 bg-orange-50'}`}>
                    <div className="flex items-center space-x-2 mb-2">
                      {isRemovalOnly ? (
                        <X className="h-4 w-4 text-red-600" />
                      ) : (
                        <ArrowRightLeft className="h-4 w-4 text-orange-600" />
                      )}
                      <span className="text-xs font-semibold text-gray-700">
                        {isRemovalOnly ? 'Remove' : 'Replace'}
                      </span>
                    </div>
                    <p className="text-sm text-gray-900 line-clamp-2 mb-2">
                      {suggestion.removeQuestion.questionText?.replace(/<[^>]*>/g, '').substring(0, 100)}...
                    </p>
                    <div className="flex flex-wrap gap-1 text-xs">
                      <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                        {suggestion.removeQuestion.questionType}
                      </span>
                      {suggestion.removeQuestion.dokLevel && (
                        <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                          DOK {suggestion.removeQuestion.dokLevel}
                        </span>
                      )}
                      <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                        {suggestion.removeQuestion.expectedTimeSec || 30}s
                      </span>
                      {suggestion.removeQuestion.standard && (
                        <span className="px-2 py-0.5 bg-white rounded text-gray-600 truncate max-w-[120px]">
                          {suggestion.removeQuestion.standard}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Add Question */}
                {suggestion.addQuestion && (
                  <div className="p-3 rounded border-2 border-green-200 bg-green-50">
                    <div className="flex items-center space-x-2 mb-2">
                      <Plus className="h-4 w-4 text-green-600" />
                      <span className="text-xs font-semibold text-gray-700">Add</span>
                    </div>
                    <p className="text-sm text-gray-900 line-clamp-2 mb-2">
                      {suggestion.addQuestion.questionText?.replace(/<[^>]*>/g, '').substring(0, 100)}...
                    </p>
                    <div className="flex flex-wrap gap-1 text-xs">
                      <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                        {suggestion.addQuestion.questionType}
                      </span>
                      {suggestion.addQuestion.dokLevel && (
                        <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                          DOK {suggestion.addQuestion.dokLevel}
                        </span>
                      )}
                      <span className="px-2 py-0.5 bg-white rounded text-gray-600">
                        {suggestion.addQuestion.expectedTimeSec || 30}s
                      </span>
                      {suggestion.addQuestion.standard && (
                        <span className="px-2 py-0.5 bg-white rounded text-gray-600 truncate max-w-[120px]">
                          {suggestion.addQuestion.standard}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ItemSwapSuggestions;
