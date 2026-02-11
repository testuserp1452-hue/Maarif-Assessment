import React, { useState, useEffect } from 'react';
import { Question } from '../types';
import { adminAPI } from '../services/api';
import { X, Search, Tag, Plus, Loader2 } from 'lucide-react';

interface StandardFocusSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (focusAreas: string[]) => void;
  selectedFocusAreas?: string[];
  subjectId?: number;
  gradeId?: number;
}

const StandardFocusSelectorModal: React.FC<StandardFocusSelectorModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  selectedFocusAreas = [],
  subjectId,
  gradeId
}) => {
  const [availableQuestions, setAvailableQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedKeywords, setSelectedKeywords] = useState<Set<string>>(new Set());
  const [customKeyword, setCustomKeyword] = useState('');

  useEffect(() => {
    if (isOpen && subjectId && gradeId) {
      loadQuestionsAndExtractKeywords();
    }
    // Initialize selected keywords from props
    setSelectedKeywords(new Set(selectedFocusAreas));
  }, [isOpen, selectedFocusAreas, subjectId, gradeId]);

  const loadQuestionsAndExtractKeywords = async () => {
    try {
      setLoading(true);
      if (!subjectId || !gradeId) return;
      
      const response = await adminAPI.getQuestions(subjectId, 1, 1000, gradeId);
      const questions = response.questions || [];
      setAvailableQuestions(questions);
    } catch (error) {
      console.error('Error loading questions for keyword extraction:', error);
      setAvailableQuestions([]);
    } finally {
      setLoading(false);
    }
  };

  // Extract and categorize keywords from questions
  const extractKeywords = (questions: Question[]) => {
    const keywordMap = new Map<string, { count: number; examples: string[] }>();
    
    questions.forEach(question => {
      if (question.standardFocus) {
        // Split by common delimiters and clean up
        const focusAreas = question.standardFocus
          .split(/[,;\/\|]/)
          .map(area => area.trim().toLowerCase())
          .filter(area => area.length > 2); // Filter out very short terms
        
        focusAreas.forEach(area => {
          const existing = keywordMap.get(area) || { count: 0, examples: [] };
          existing.count++;
          if (existing.examples.length < 3) {
            existing.examples.push(question.standardFocus || '');
          }
          keywordMap.set(area, existing);
        });
      }

      // Note: We're NOT extracting from contentFocus to match the filter behavior
      // The filter only checks standardFocus, so the modal should only show keywords from standardFocus
    });

    return keywordMap;
  };

  const keywords = extractKeywords(availableQuestions);
  
  // Filter keywords based on search term
  const filteredKeywords = Array.from(keywords.entries())
    .filter(([keyword]) => keyword.includes(searchTerm.toLowerCase()))
    .sort((a, b) => b[1].count - a[1].count) // Sort by frequency
    .slice(0, 50); // Limit to top 50

  // Group keywords by common themes
  const groupedKeywords = {
    'High Frequency': filteredKeywords.filter(([_, data]) => data.count >= 10),
    'Medium Frequency': filteredKeywords.filter(([_, data]) => data.count >= 5 && data.count < 10),
    'Low Frequency': filteredKeywords.filter(([_, data]) => data.count < 5),
    'Custom': []
  };

  const toggleKeyword = (keyword: string) => {
    setSelectedKeywords(prev => {
      const newSet = new Set(prev);
      if (newSet.has(keyword)) {
        newSet.delete(keyword);
      } else {
        newSet.add(keyword);
      }
      return newSet;
    });
  };

  const addCustomKeyword = () => {
    if (customKeyword.trim() && customKeyword.trim().length > 2) {
      toggleKeyword(customKeyword.trim().toLowerCase());
      setCustomKeyword('');
    }
  };

  const handleConfirm = () => {
    onSelect(Array.from(selectedKeywords));
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Select Standard Focus Areas</h2>
            <p className="text-sm text-gray-500 mt-1">
              Choose focus areas and keywords from existing questions or add custom ones
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        {/* Search and Custom Input */}
        <div className="p-4 border-b border-gray-200 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search focus areas and keywords..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          
          <div className="flex items-center space-x-2">
            <input
              type="text"
              placeholder="Add custom keyword..."
              value={customKeyword}
              onChange={(e) => setCustomKeyword(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && addCustomKeyword()}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <button
              onClick={addCustomKeyword}
              disabled={!customKeyword.trim()}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Keywords List */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            </div>
          ) : availableQuestions.length === 0 ? (
            <div className="text-center py-12">
              <Tag className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Focus Areas Found</h3>
              <p className="text-gray-600">
                No questions available to extract focus areas from. Try adding custom keywords.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedKeywords).map(([category, keywords]) => 
                keywords.length > 0 && (
                  <div key={category}>
                    <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center space-x-2">
                      <div className={`w-3 h-3 rounded-full ${
                        category === 'High Frequency' ? 'bg-red-500' :
                        category === 'Medium Frequency' ? 'bg-yellow-500' :
                        category === 'Low Frequency' ? 'bg-green-500' : 'bg-blue-500'
                      }`} />
                      <span>{category}</span>
                      <span className="text-xs text-gray-500">({keywords.length})</span>
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {keywords.map(([keyword, data]) => (
                        <button
                          key={keyword}
                          onClick={() => toggleKeyword(keyword)}
                          className={`px-3 py-2 rounded-lg border-2 text-sm font-medium transition-all ${
                            selectedKeywords.has(keyword)
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                          }`}
                          title={`Used in ${data.count} questions`}
                        >
                          <div className="flex items-center space-x-2">
                            <span>{keyword}</span>
                            <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                              {data.count}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* Selected Keywords Preview */}
        {selectedKeywords.size > 0 && (
          <div className="p-4 border-t border-gray-200">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold text-gray-700">Selected Focus Areas</h4>
              <span className="text-xs text-gray-500">{selectedKeywords.size} selected</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {Array.from(selectedKeywords).map(keyword => (
                <span key={keyword} className="px-3 py-1 bg-blue-100 text-blue-800 text-sm rounded-full">
                  {keyword}
                  <button
                    onClick={() => toggleKeyword(keyword)}
                    className="ml-2 text-blue-600 hover:text-blue-800"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-gray-200">
          <div className="text-sm text-gray-600">
            {selectedKeywords.size} focus area{selectedKeywords.size !== 1 ? 's' : ''} selected
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={selectedKeywords.size === 0}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
            >
              <Tag className="h-4 w-4" />
              <span>Confirm Selection</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StandardFocusSelectorModal;
