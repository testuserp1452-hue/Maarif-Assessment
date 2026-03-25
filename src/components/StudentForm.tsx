import React, { useState, useEffect } from 'react';
import { studentsAPI, schoolsAPI, gradesAPI, schoolDashboardAPI } from '../services/api';
import { School, Grade, GradeSection } from '../types';
import { Eye, EyeOff } from 'lucide-react';

interface StudentFormProps {
  student?: any | null;
  onClose: () => void;
  onStudentCreated: () => void;
  onStudentUpdated: () => void;
  /**
   * - `admin`: uses `/admin/students` endpoints.
   * - `school`: uses `/school/students` endpoints and locks the student to `lockedSchoolId`.
   */
  mode?: 'admin' | 'school';
  lockedSchoolId?: number;
}

const StudentForm: React.FC<StudentFormProps> = ({
  student,
  onClose,
  onStudentCreated,
  onStudentUpdated,
  mode = 'admin',
  lockedSchoolId
}) => {
  const effectiveLockedSchoolId =
    mode === 'school' ? Number(lockedSchoolId || 0) : 0;
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    firstName: '',
    lastName: '',
    schoolId: effectiveLockedSchoolId,
    gradeId: 0,
    gradeSectionId: 0
  });
  const [schools, setSchools] = useState<School[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<GradeSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isEditing = !!student;

  useEffect(() => {
    const fetchData = async () => {
      try {
        // For school mode we don't need the full list of schools.
        if (mode === 'school' && effectiveLockedSchoolId) {
          const gradesData = await gradesAPI.getActive();
          setSchools([]);
          setGrades(gradesData);
          return;
        }

        const [schoolsResponse, gradesData] = await Promise.all([
          schoolsAPI.getAll(1, 1000), // Get all schools with large limit
          gradesAPI.getActive()
        ]);
        // Handle paginated response structure
        const schoolsData = Array.isArray(schoolsResponse) ? schoolsResponse : (schoolsResponse.schools || []);
        setSchools(schoolsData);
        setGrades(gradesData);
      } catch (err: any) {
        setError('Failed to load schools and grades');
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    if (student) {
      setFormData({
        username: student.username || '',
        password: '',
        firstName: student.first_name || '',
        lastName: student.last_name || '',
        schoolId: mode === 'school' ? effectiveLockedSchoolId : (student.school_id || 0),
        gradeId: student.grade_id || 0,
        gradeSectionId: student.grade_section_id || 0
      });
    } else {
      // Reset form when creating new student
      setFormData({
        username: '',
        password: '',
        firstName: '',
        lastName: '',
        schoolId: effectiveLockedSchoolId,
        gradeId: 0,
        gradeSectionId: 0
      });
    }
  }, [student, effectiveLockedSchoolId]);

  // Load sections when grade changes
  useEffect(() => {
    const loadSections = async () => {
      if (!formData.gradeId) {
        setSections([]);
        setFormData(prev => ({ ...prev, gradeSectionId: 0 }));
        return;
      }
      try {
        const data = await gradesAPI.getSections(formData.gradeId);
        setSections(data || []);
        // If current section doesn't belong to this grade, reset
        if (!data.find((s: GradeSection) => s.id === formData.gradeSectionId)) {
          setFormData(prev => ({ ...prev, gradeSectionId: 0 }));
        }
      } catch {
        setSections([]);
      }
    };
    loadSections();
  }, [formData.gradeId, formData.gradeSectionId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isEditing && student) {
        const updateData: any = {
          firstName: formData.firstName,
          lastName: formData.lastName,
          schoolId: mode === 'school' ? effectiveLockedSchoolId : formData.schoolId,
          gradeId: formData.gradeId,
          gradeSectionId: formData.gradeSectionId || undefined
        };
        
        if (formData.password) {
          updateData.password = formData.password;
        }

        if (mode === 'school') {
          await schoolDashboardAPI.updateStudent(student.id, updateData);
        } else {
          await studentsAPI.update(student.id, updateData);
        }
        onStudentUpdated();
      } else {
        if (mode === 'school') {
          await schoolDashboardAPI.createStudent({
            username: formData.username,
            password: formData.password,
            firstName: formData.firstName,
            lastName: formData.lastName,
            schoolId: effectiveLockedSchoolId,
            gradeId: formData.gradeId,
            gradeSectionId: formData.gradeSectionId || undefined
          });
        } else {
          await studentsAPI.create({
            ...formData,
            gradeSectionId: formData.gradeSectionId || undefined
          });
        }
        onStudentCreated();
      }
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save student');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'schoolId' || name === 'gradeId' || name === 'gradeSectionId' ? parseInt(value) : value
    }));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">
            {isEditing ? 'Edit Student' : 'Add New Student'}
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
            <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-1">
              Username *
            </label>
            <input
              type="text"
              id="username"
              name="username"
              value={formData.username}
              onChange={handleChange}
              required
              disabled={isEditing}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
              placeholder="Enter username"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Password {isEditing ? '(leave blank to keep current)' : '*'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                required={!isEditing}
                className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none"
                tabIndex={-1}
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="firstName" className="block text-sm font-medium text-gray-700 mb-1">
              First Name *
            </label>
            <input
              type="text"
              id="firstName"
              name="firstName"
              value={formData.firstName}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter first name"
            />
          </div>

          <div>
            <label htmlFor="lastName" className="block text-sm font-medium text-gray-700 mb-1">
              Last Name *
            </label>
            <input
              type="text"
              id="lastName"
              name="lastName"
              value={formData.lastName}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter last name"
            />
          </div>

          <div>
            <label htmlFor="schoolId" className="block text-sm font-medium text-gray-700 mb-1">
              {mode === 'school' ? 'Assigned School' : 'School *'}
            </label>
            {mode === 'school' ? (
              <select
                id="schoolId"
                name="schoolId"
                value={effectiveLockedSchoolId}
                disabled
                className="w-full px-3 py-2 border border-gray-200 rounded-md focus:outline-none focus:ring-0 disabled:bg-gray-100"
              >
                <option value={effectiveLockedSchoolId}>Your school</option>
              </select>
            ) : (
              <select
                id="schoolId"
                name="schoolId"
                value={formData.schoolId}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={0}>Select a school</option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor="gradeId" className="block text-sm font-medium text-gray-700 mb-1">
              Grade *
            </label>
            <select
              id="gradeId"
              name="gradeId"
              value={formData.gradeId}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value={0}>Select a grade</option>
              {grades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.display_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="gradeSectionId" className="block text-sm font-medium text-gray-700 mb-1">
              Section (optional)
            </label>
            <select
              id="gradeSectionId"
              name="gradeSectionId"
              value={formData.gradeSectionId}
              onChange={handleChange}
              disabled={!formData.gradeId || sections.length === 0}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
            >
              <option value={0}>{sections.length ? 'No section' : 'No sections for this grade'}</option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.display_name}
                </option>
              ))}
            </select>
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
              {loading ? 'Saving...' : (isEditing ? 'Update Student' : 'Create Student')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default StudentForm;
