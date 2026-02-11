import React, { useState, useEffect } from 'react';
import { Competency } from '../types';
import { competenciesAPI } from '../services/api';
import { X, Search, ChevronRight, ChevronDown, Check, Loader2 } from 'lucide-react';

interface CompetencySelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (competencies: Competency[]) => void;
  selectedCompetencies?: Competency[];
}

const CompetencySelectorModal: React.FC<CompetencySelectorModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  selectedCompetencies = []
}) => {
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedCompetencies, setExpandedCompetencies] = useState<Set<number>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (isOpen) {
      loadCompetencies();
      // Initialize selected IDs from props
      setSelectedIds(new Set(selectedCompetencies.map(c => c.id)));
    }
  }, [isOpen, selectedCompetencies]);

  const loadCompetencies = async () => {
    try {
      setLoading(true);
      const response = await competenciesAPI.getAll(1, 1000, searchTerm); // Get all competencies
      setCompetencies(response.competencies);
    } catch (error) {
      console.error('Error loading competencies:', error);
    } finally {
      setLoading(false);
    }
  };

  // Build hierarchical tree structure
  const buildHierarchy = (competencies: Competency[]): Map<number, Competency & { children: Competency[] }> => {
    const competencyMap = new Map<number, Competency & { children: Competency[] }>();

    // Create map of all competencies
    competencies.forEach(comp => {
      competencyMap.set(comp.id, { ...comp, children: [] });
    });

    // Build tree structure
    competencies.forEach(comp => {
      const parentId = comp.parent_id || 0;
      if (parentId !== 0) {
        const parent = competencyMap.get(parentId);
        if (parent) {
          parent.children.push(competencyMap.get(comp.id)!);
        }
      }
    });

    return competencyMap;
  };

  // Get root competencies (parent_id is 0 or null)
  const getRootCompetencies = (competencyMap: Map<number, Competency & { children: Competency[] }>): (Competency & { children: Competency[] })[] => {
    return Array.from(competencyMap.values()).filter(comp => {
      const parentId = comp.parent_id || 0;
      return parentId === 0;
    });
  };

  // Toggle expand/collapse
  const toggleExpand = (competencyId: number) => {
    setExpandedCompetencies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(competencyId)) {
        newSet.delete(competencyId);
      } else {
        newSet.add(competencyId);
      }
      return newSet;
    });
  };

  // Toggle competency selection
  const toggleSelection = (competencyId: number, isChecked: boolean) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (isChecked) {
        newSet.add(competencyId);
      } else {
        newSet.delete(competencyId);
      }
      return newSet;
    });
  };

  // Select all children when parent is selected
  const handleParentSelection = (competency: Competency & { children: Competency[] }, isChecked: boolean, competencyMap: Map<number, Competency & { children: Competency[] }>) => {
    const allChildIds: number[] = [];
    
    const collectAllChildren = (comp: Competency & { children: Competency[] }) => {
      allChildIds.push(comp.id);
      comp.children.forEach(child => {
        const childWithChildren = competencyMap.get(child.id);
        if (childWithChildren) {
          collectAllChildren(childWithChildren);
        }
      });
    };

    collectAllChildren(competency);
    
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      allChildIds.forEach(id => {
        if (isChecked) {
          newSet.add(id);
        } else {
          newSet.delete(id);
        }
      });
      return newSet;
    });
  };

  // Render competency row with children recursively
  const renderCompetencyRow = (
    competency: Competency & { children: Competency[] },
    level: number = 0,
    competencyMap: Map<number, Competency & { children: Competency[] }>
  ) => {
    const hasChildren = competency.children && competency.children.length > 0;
    const isExpanded = expandedCompetencies.has(competency.id);
    const isSelected = selectedIds.has(competency.id);
    const indent = level * 24;

    return (
      <React.Fragment key={competency.id}>
        <div className="flex items-center py-2 hover:bg-gray-50 rounded-lg px-2">
          {/* Expand/Collapse */}
          <div className="flex items-center" style={{ paddingLeft: `${indent}px` }}>
            {hasChildren ? (
              <button
                onClick={() => toggleExpand(competency.id)}
                className="mr-2 p-1 hover:bg-gray-200 rounded transition-colors"
                title={isExpanded ? 'Collapse' : 'Expand'}
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 text-gray-600" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-gray-600" />
                )}
              </button>
            ) : (
              <span className="w-6"></span>
            )}
          </div>

          {/* Checkbox */}
          <div className="mr-3">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={(e) => {
                if (hasChildren) {
                  handleParentSelection(competency, e.target.checked, competencyMap);
                } else {
                  toggleSelection(competency.id, e.target.checked);
                }
              }}
              className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
            />
          </div>

          {/* Competency Info */}
          <div className="flex-1">
            <div className="flex items-center space-x-2">
              <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded">
                {competency.code}
              </span>
              <span className="font-medium text-gray-900">{competency.name}</span>
              {!competency.is_active && (
                <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs font-medium rounded">
                  Inactive
                </span>
              )}
            </div>
            {competency.description && (
              <p className="text-sm text-gray-500 mt-1">{competency.description}</p>
            )}
          </div>
        </div>

        {/* Render children if expanded */}
        {hasChildren && isExpanded && competency.children.map(child => {
          const childWithChildren = competencyMap.get(child.id);
          if (childWithChildren) {
            return renderCompetencyRow(childWithChildren, level + 1, competencyMap);
          }
          return null;
        })}
      </React.Fragment>
    );
  };

  const handleConfirm = () => {
    const selectedCompetencyList = competencies.filter(c => selectedIds.has(c.id));
    onSelect(selectedCompetencyList);
    onClose();
  };

  const competencyMap = buildHierarchy(competencies);
  const rootCompetencies = getRootCompetencies(competencyMap);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Select Competencies</h2>
            <p className="text-sm text-gray-500 mt-1">
              Choose multiple competencies from the hierarchical list below
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        {/* Search */}
        <div className="p-4 border-b border-gray-200">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search competencies by code, name, or description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>

        {/* Competencies List */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            </div>
          ) : competencies.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-gray-400 text-6xl mb-4">📊</div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                {searchTerm ? 'No Competencies Found' : 'No Competencies Available'}
              </h3>
              <p className="text-gray-600">
                {searchTerm 
                  ? `No competencies match "${searchTerm}". Try a different search term.`
                  : 'No competencies have been created yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {rootCompetencies.map(competency => 
                renderCompetencyRow(competency, 0, competencyMap)
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-gray-200">
          <div className="text-sm text-gray-600">
            {selectedIds.size} competenc{selectedIds.size !== 1 ? 'ies' : 'y'} selected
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
              disabled={selectedIds.size === 0}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
            >
              <Check className="h-4 w-4" />
              <span>Confirm Selection</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CompetencySelectorModal;
