import React, { useEffect, useState } from 'react';
import { Grade, School, Teacher } from '../types';
import { gradesAPI, schoolsAPI, teachersAPI } from '../services/api';
import { UserPlus, School as SchoolIcon, GraduationCap, AlertCircle, Loader2, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';
import TeacherDistributionByGrade from './TeacherDistributionByGrade';

interface TeacherConfigPanelProps {
  initialSchools?: School[];
  initialGrades?: Grade[];
}

const TeacherConfigPanel: React.FC<TeacherConfigPanelProps> = ({ initialSchools = [], initialGrades = [] }) => {
  const [schools, setSchools] = useState<School[]>(initialSchools);
  const [grades, setGrades] = useState<Grade[]>(initialGrades);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | ''>('');
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string } | null>(null);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({});
  const [teacherPasswords, setTeacherPasswords] = useState<Record<number, string>>({});
  const [graphRefreshTrigger, setGraphRefreshTrigger] = useState(0);
  const [formData, setFormData] = useState<{
    firstName: string;
    lastName: string;
    username: string;
    password: string;
    gradeIds: number[];
  }>({
    firstName: '',
    lastName: '',
    username: '',
    password: '',
    gradeIds: []
  });

  // Lazy-load schools/grades if not provided
  useEffect(() => {
    const loadLookups = async () => {
      try {
        if (!initialSchools.length) {
          const res = await schoolsAPI.getAll(1, 1000);
          setSchools(res.schools || (Array.isArray(res) ? res : []));
        }
        if (!initialGrades.length) {
          const resGrades = await gradesAPI.getActive();
          setGrades(resGrades || []);
        }
      } catch (e) {
        console.error('Error loading lookups for teacher config:', e);
      }
    };
    loadLookups();
  }, [initialSchools.length, initialGrades.length]);

  // Helper functions to manage passwords in localStorage
  const getStoredPasswords = (): Record<number, string> => {
    try {
      const stored = localStorage.getItem('teacher_passwords');
      if (!stored) return {};
      const parsed = JSON.parse(stored);
      // Convert string keys to numbers (localStorage keys are always strings in JSON)
      const result: Record<number, string> = {};
      Object.keys(parsed).forEach(key => {
        result[Number(key)] = parsed[key];
      });
      return result;
    } catch (error) {
      console.error('Error reading passwords from localStorage:', error);
      return {};
    }
  };

  const savePasswordToStorage = (teacherId: number, password: string) => {
    try {
      const stored = getStoredPasswords();
      // Ensure teacherId is stored as a number key (JSON.stringify will convert it)
      stored[teacherId] = password;
      localStorage.setItem('teacher_passwords', JSON.stringify(stored));
      // Also update state immediately
      setTeacherPasswords(prev => ({
        ...prev,
        [teacherId]: password
      }));
    } catch (error) {
      console.error('Error saving password to localStorage:', error);
    }
  };

  const removePasswordFromStorage = (teacherId: number) => {
    try {
      const stored = getStoredPasswords();
      delete stored[teacherId];
      localStorage.setItem('teacher_passwords', JSON.stringify(stored));
    } catch (error) {
      console.error('Error removing password from localStorage:', error);
    }
  };

  // Load passwords from localStorage on mount
  useEffect(() => {
    const stored = getStoredPasswords();
    setTeacherPasswords(stored);
  }, []);

  // Load teachers when school changes
  useEffect(() => {
    const loadTeachers = async () => {
      if (!selectedSchoolId) {
        setTeachers([]);
        return;
      }
      setLoadingTeachers(true);
      try {
        const res = await teachersAPI.getBySchool(selectedSchoolId as number);
        setTeachers(res.teachers || []);
        // Load passwords from localStorage for these teachers
        const stored = getStoredPasswords();
        setTeacherPasswords(prev => {
          const updated = { ...prev };
          res.teachers?.forEach((teacher: Teacher) => {
            if (stored[teacher.id]) {
              updated[teacher.id] = stored[teacher.id];
            }
          });
          return updated;
        });
      } catch (e) {
        console.error('Error loading teachers for school:', e);
        setTeachers([]);
      } finally {
        setLoadingTeachers(false);
      }
    };
    loadTeachers();
  }, [selectedSchoolId]);

  const toggleGrade = (gradeId: number) => {
    setFormData(prev => ({
      ...prev,
      gradeIds: prev.gradeIds.includes(gradeId)
        ? prev.gradeIds.filter(id => id !== gradeId)
        : [...prev.gradeIds, gradeId]
    }));
  };

  const generateUsernameFromName = (firstRaw: string, lastRaw: string) => {
    const first = firstRaw.trim().toLowerCase();
    const last = lastRaw.trim().toLowerCase();
    if (!first && !last) return '';
    const base = [first || 'teacher', last]
      .filter(Boolean)
      .join('.')
      .replace(/[^a-z0-9.]/g, '');
    return base || 'teacher';
  };

  // Auto-fill username as admin types first/last name, but allow manual override
  useEffect(() => {
    if (usernameTouched) return;
    const auto = generateUsernameFromName(formData.firstName, formData.lastName);
    setFormData(prev => ({
      ...prev,
      username: auto
    }));
  }, [formData.firstName, formData.lastName, usernameTouched]);

  const generateRandomPassword = () => {
    return Math.random().toString(36).slice(-10);
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId) {
      setFormError('Please select a school before creating a teacher.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    setCreatedCredentials(null);
    try {
      // Auto-generate username and password if not provided, using first/last name
      let autoUsername = formData.username.trim();
      if (!autoUsername) {
        autoUsername = generateUsernameFromName(formData.firstName, formData.lastName);
      }

      let autoPassword = formData.password.trim();
      if (!autoPassword) {
        autoPassword = generateRandomPassword();
      }

      const payload: any = {
        schoolId: selectedSchoolId,
        firstName: formData.firstName.trim() || undefined,
        lastName: formData.lastName.trim() || undefined,
        gradeIds: formData.gradeIds
      };
      if (autoUsername) payload.username = autoUsername;
      if (autoPassword) payload.password = autoPassword;

      const res = await teachersAPI.create(payload);
      // Refresh teacher list
      const teachersRes = await teachersAPI.getBySchool(selectedSchoolId as number);
      setTeachers(teachersRes.teachers || []);

      // Trigger graph refresh
      setGraphRefreshTrigger(prev => prev + 1);

      if (res.credentials?.username && res.credentials?.password) {
        const password = res.credentials.password;
        setCreatedCredentials({
          username: res.credentials.username,
          password: password
        });
        
        // Find the newly created teacher by username to get the ID
        const newTeacher = teachersRes.teachers?.find((t: Teacher) => t.username === res.credentials.username);
        if (newTeacher) {
          // Store password for the newly created teacher in state and localStorage
          savePasswordToStorage(newTeacher.id, password);
        } else if (res.teacher?.id) {
          // Fallback: use teacher ID from response if available
          savePasswordToStorage(res.teacher.id, password);
        }
      }

      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: '',
        gradeIds: []
      });
      setUsernameTouched(false);
      setEditingTeacher(null);
      setShowForm(false);
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Failed to create teacher. Please try again.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleEditTeacher = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    // If no password is stored, generate a new one as placeholder (user can change it)
    const currentPassword = teacherPasswords[teacher.id] || generateRandomPassword();
    setFormData({
      firstName: teacher.firstName || '',
      lastName: teacher.lastName || '',
      username: teacher.username,
      password: currentPassword,
      gradeIds: teacher.grades.map(g => g.id)
    });
    setUsernameTouched(true);
    setFormError(null);
    setShowForm(true);
  };

  const handleUpdateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !editingTeacher) {
      setFormError('Please select a school and teacher to update.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    try {
      const payload: any = {
        firstName: formData.firstName.trim() || undefined,
        lastName: formData.lastName.trim() || undefined,
        username: formData.username.trim(),
        gradeIds: formData.gradeIds
      };
      if (formData.password.trim()) {
        payload.password = formData.password.trim();
      }

      await teachersAPI.update(editingTeacher.id, payload);
      // Refresh teacher list
      const teachersRes = await teachersAPI.getBySchool(selectedSchoolId as number);
      setTeachers(teachersRes.teachers || []);

      // Trigger graph refresh
      setGraphRefreshTrigger(prev => prev + 1);

      // Store password if it was updated in state and localStorage
      // Always save password if provided (required for teachers without stored passwords)
      if (formData.password.trim()) {
        const password = formData.password.trim();
        savePasswordToStorage(editingTeacher.id, password);
      } else if (!teacherPasswords[editingTeacher.id]) {
        // If teacher has no stored password and user didn't provide one, show error
        setFormError('Please enter a password for this teacher.');
        setFormLoading(false);
        return;
      }

      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: '',
        gradeIds: []
      });
      setUsernameTouched(false);
      setEditingTeacher(null);
      setShowForm(false);
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Failed to update teacher. Please try again.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteTeacher = async (teacherId: number) => {
    if (!selectedSchoolId) return;
    if (!window.confirm('Are you sure you want to remove this teacher?')) return;
    try {
      await teachersAPI.delete(teacherId);
      const res = await teachersAPI.getBySchool(selectedSchoolId as number);
      setTeachers(res.teachers || []);
      // Trigger graph refresh
      setGraphRefreshTrigger(prev => prev + 1);
      // Remove password from state and localStorage
      setTeacherPasswords(prev => {
        const updated = { ...prev };
        delete updated[teacherId];
        return updated;
      });
      removePasswordFromStorage(teacherId);
    } catch (e) {
      console.error('Error deleting teacher:', e);
      alert('Failed to delete teacher.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <SchoolIcon className="h-5 w-5 text-blue-600" />
              <span>Teachers</span>
            </h2>
            <p className="text-sm text-gray-600 mt-1">
              Create teacher accounts and assign them to schools and grades. Teachers can log in to the Teacher Dashboard with these credentials.
            </p>
          </div>
            <button
              type="button"
              onClick={() => {
                setEditingTeacher(null);
                setFormData({
                  firstName: '',
                  lastName: '',
                  username: '',
                  // Pre-generate a password so it shows in the field and can be edited
                  password: generateRandomPassword(),
                  gradeIds: []
                });
                setUsernameTouched(false);
                setFormError(null);
                setShowForm(true);
              }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
          >
            <UserPlus className="h-4 w-4" />
            Add Teacher
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">School</label>
            <select
              value={selectedSchoolId}
              onChange={e => setSelectedSchoolId(e.target.value ? Number(e.target.value) : '')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">Select a school</option>
              {schools.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedSchoolId && (
          <div className="mt-6 space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 mb-3">Teachers in this school</h3>
              {loadingTeachers ? (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading teachers...</span>
                </div>
              ) : teachers.length === 0 ? (
                <p className="text-sm text-gray-500">No teachers yet for this school. Add the first teacher.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-2 px-3 font-semibold text-gray-700">Name</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-700">Username</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-700">Password</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-700">Grades</th>
                        <th className="text-right py-2 px-3 font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teachers.map(t => (
                        <tr key={t.id} className="border-b last:border-b-0">
                          <td className="py-2 px-3">
                            {t.firstName} {t.lastName}
                          </td>
                          <td className="py-2 px-3 text-gray-600">{t.username}</td>
                          <td className="py-2 px-3">
                            {teacherPasswords[t.id] ? (
                              <div className="flex items-center gap-2">
                                <span className="text-gray-700 font-mono text-xs">
                                  {visiblePasswords[t.id] ? teacherPasswords[t.id] : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setVisiblePasswords(prev => ({
                                    ...prev,
                                    [t.id]: !prev[t.id]
                                  }))}
                                  className="text-gray-400 hover:text-gray-600"
                                  aria-label={visiblePasswords[t.id] ? 'Hide password' : 'Show password'}
                                >
                                  {visiblePasswords[t.id] ? (
                                    <EyeOff className="h-3 w-3" />
                                  ) : (
                                    <Eye className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs">Not available</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex flex-wrap gap-1">
                              {t.grades.map(g => (
                                <span
                                  key={g.id}
                                  className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded text-[11px] font-medium"
                                >
                                  {g.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditTeacher(t)}
                                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
                              >
                                <Edit2 className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTeacher(t.id)}
                                className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-800"
                              >
                                <Trash2 className="h-3 w-3" />
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Teacher Distribution chart for this school */}
            <TeacherDistributionByGrade schoolId={selectedSchoolId as number} refreshTrigger={graphRefreshTrigger} />
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-semibold text-gray-900">
                  {editingTeacher ? 'Edit Teacher' : 'Create Teacher'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setFormError(null);
                  setEditingTeacher(null);
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>
            <form onSubmit={editingTeacher ? handleUpdateTeacher : handleCreateTeacher} className="p-4 space-y-3">
              {formError && (
                <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                  <AlertCircle className="h-4 w-4" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">First Name</label>
                  <input
                    type="text"
                    value={formData.firstName}
                    onChange={e => {
                      const value = e.target.value;
                      setFormData(prev => ({ ...prev, firstName: value }));
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="e.g., Aisha"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    value={formData.lastName}
                    onChange={e => {
                      const value = e.target.value;
                      setFormData(prev => ({ ...prev, lastName: value }));
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="e.g., Khan"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Username</label>
                <input
                  type="text"
                  value={formData.username}
                  onChange={e => {
                    setUsernameTouched(true);
                    const value = e.target.value;
                    setFormData(prev => ({ ...prev, username: value }));
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Enter username or it will be auto-generated"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                    className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder={editingTeacher && !teacherPasswords[editingTeacher.id] ? "Enter a new password (required if not stored)" : editingTeacher ? "Enter a new password or leave to keep current" : "Enter a password or use the suggested one"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {editingTeacher && (
                  <p className="text-xs text-gray-500 mt-1">
                    {!teacherPasswords[editingTeacher.id] 
                      ? "No password stored. Please enter a new password to save it."
                      : "Enter a new password to change it, or leave as is to keep current password."}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1">
                  Assigned Grades
                  <GraduationCap className="h-3 w-3 text-gray-400" />
                </label>
                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto border border-gray-200 rounded-lg p-2">
                  {grades.map(g => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGrade(g.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        formData.gradeIds.includes(g.id)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {g.display_name || g.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setFormError(null);
                    setEditingTeacher(null);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="px-4 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-2 disabled:opacity-60"
                >
                  {formLoading ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>{editingTeacher ? 'Updating...' : 'Creating...'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3 w-3" />
                      <span>{editingTeacher ? 'Update Teacher' : 'Create Teacher'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createdCredentials && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg text-xs">
          <p className="font-semibold mb-1">Teacher account created successfully.</p>
          <p>Share these credentials with the teacher so they can log in to the Teacher Dashboard:</p>
          <p className="mt-1">
            <span className="font-semibold">Username:</span> {createdCredentials.username}
          </p>
          <p>
            <span className="font-semibold">Password:</span> {createdCredentials.password}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700">
            For security, ask the teacher to change their password after first login.
          </p>
        </div>
      )}
    </div>
  );
};

export default TeacherConfigPanel;

