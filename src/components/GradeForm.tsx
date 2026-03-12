import React, { useState, useEffect } from 'react';
import { Grade, GradeSection } from '../types';
import { gradesAPI } from '../services/api';

interface GradeFormProps {
  grade?: Grade | null;
  onClose: () => void;
  onGradeCreated: () => void;
  onGradeUpdated: () => void;
}

const GradeForm: React.FC<GradeFormProps> = ({ grade, onClose, onGradeCreated, onGradeUpdated }) => {
  const [formData, setFormData] = useState({
    name: '',
    display_name: '',
    grade_level: null as number | null,
    description: '',
    is_active: true
  });
  const [section, setSection] = useState('');
  const [sections, setSections] = useState<GradeSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isEditing = !!grade;

  useEffect(() => {
    if (grade) {
      setFormData({
        name: grade.name || '',
        display_name: grade.display_name || '',
        grade_level: grade.grade_level ?? null,
        description: grade.description || '',
        is_active: grade.is_active
      });
      setSection('');
    }
  }, [grade]);

  // Load existing sections for this grade when editing
  useEffect(() => {
    const loadSections = async () => {
      if (!grade) {
        setSections([]);
        return;
      }
      try {
        const data = await gradesAPI.getSections(grade.id);
        setSections(data || []);
      } catch {
        setSections([]);
      }
    };
    loadSections();
  }, [grade]);

  const handleAddSection = async () => {
    const trimmed = section.trim();
    if (!grade || !trimmed) return;
    setLoading(true);
    setError('');
    try {
      // Reuse grade update endpoint to upsert a section for this grade
      const submitData = {
        ...formData,
        display_name: formData.display_name.trim(),
        section: trimmed
      };
      await gradesAPI.update(grade.id, submitData);
      const data = await gradesAPI.getSections(grade.id);
      setSections(data || []);
      setSection('');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to add section');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const submitData = {
        ...formData,
        display_name: formData.display_name.trim(),
        section: section.trim() || undefined
      };

      if (isEditing && grade) {
        await gradesAPI.update(grade.id, submitData);
        onGradeUpdated();
      } else {
        await gradesAPI.create(submitData);
        onGradeCreated();
      }
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save grade');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? parseInt(value) : value
    }));
  };

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: checked
    }));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">
            {isEditing ? 'Edit Grade' : 'Add New Grade'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
              Grade Name *
            </label>
            <input
              type="text"
              id="name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g., grade-1"
            />
          </div>

          <div>
            <label htmlFor="display_name" className="block text-sm font-medium text-gray-700 mb-1">
              Display Name *
            </label>
            <input
              type="text"
              id="display_name"
              name="display_name"
              value={formData.display_name}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g., Grade 1"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="section" className="block text-sm font-medium text-gray-700">
                Sections
              </label>
              {isEditing && (
                <button
                  type="button"
                  onClick={handleAddSection}
                  disabled={loading || !section.trim()}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:opacity-50"
                >
                  + Add Section
                </button>
              )}
            </div>
            <input
              type="text"
              id="section"
              name="section"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={isEditing ? 'e.g., A, B, C (add one at a time)' : 'e.g., A, B, C (optional)'}
            />
            <p className="text-xs text-gray-500 mt-1">
              {isEditing
                ? 'Use + Add Section to create sections for this grade. Existing sections are listed below.'
                : 'Leave empty if no section/division is needed'}
            </p>
            {isEditing && sections.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {sections.map((sec) => (
                  <span
                    key={sec.id}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200"
                  >
                    {sec.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleChange}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter grade description"
            />
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              id="is_active"
              name="is_active"
              checked={formData.is_active}
              onChange={handleCheckboxChange}
              className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
            />
            <label htmlFor="is_active" className="ml-2 block text-sm text-gray-900">
              Active Grade
            </label>
          </div>

          {error && (
            <div className="text-red-600 text-sm bg-red-50 p-3 rounded-md">
              {error}
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Saving...' : (isEditing ? 'Update Grade' : 'Create Grade')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default GradeForm;
