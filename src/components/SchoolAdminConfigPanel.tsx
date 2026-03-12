import React, { useEffect, useState } from 'react';
import { School } from '../types';
import { schoolsAPI } from '../services/api';
import { UserPlus, Building, AlertCircle, Loader2, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';

interface SchoolAdminConfigPanelProps {
  initialSchools?: School[];
}

interface SchoolAdmin {
  id: number;
  username: string;
  firstName?: string;
  lastName?: string;
  schoolId: number;
  schoolName?: string;
}

const SchoolAdminConfigPanel: React.FC<SchoolAdminConfigPanelProps> = ({ initialSchools = [] }) => {
  const [schools, setSchools] = useState<School[]>(initialSchools);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | ''>('');
  const [schoolAdmins, setSchoolAdmins] = useState<SchoolAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<SchoolAdmin | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string } | null>(null);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({});
  const [adminPasswords, setAdminPasswords] = useState<Record<number, string>>({});
  const [formData, setFormData] = useState<{
    firstName: string;
    lastName: string;
    username: string;
    password: string;
  }>({
    firstName: '',
    lastName: '',
    username: '',
    password: ''
  });

  // Lazy-load schools if not provided
  useEffect(() => {
    const loadLookups = async () => {
      try {
        if (!initialSchools.length) {
          const res = await schoolsAPI.getAll(1, 1000);
          setSchools(res.schools || (Array.isArray(res) ? res : []));
        }
      } catch (e) {
        console.error('Error loading schools for admin config:', e);
      }
    };
    loadLookups();
  }, [initialSchools.length]);

  // Helper functions to manage passwords in localStorage
  const getStoredPasswords = (): Record<number, string> => {
    try {
      const stored = localStorage.getItem('school_admin_passwords');
      if (!stored) return {};
      const parsed = JSON.parse(stored);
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

  const savePasswordToStorage = (adminId: number, password: string) => {
    try {
      const stored = getStoredPasswords();
      stored[adminId] = password;
      localStorage.setItem('school_admin_passwords', JSON.stringify(stored));
      setAdminPasswords(prev => ({
        ...prev,
        [adminId]: password
      }));
    } catch (error) {
      console.error('Error saving password to localStorage:', error);
    }
  };

  const removePasswordFromStorage = (adminId: number) => {
    try {
      const stored = getStoredPasswords();
      delete stored[adminId];
      localStorage.setItem('school_admin_passwords', JSON.stringify(stored));
    } catch (error) {
      console.error('Error removing password from localStorage:', error);
    }
  };

  // Load passwords from localStorage on mount
  useEffect(() => {
    const stored = getStoredPasswords();
    setAdminPasswords(stored);
    // Set all passwords to visible by default
    const visible: Record<number, boolean> = {};
    Object.keys(stored).forEach(key => {
      visible[Number(key)] = true;
    });
    setVisiblePasswords(visible);
  }, []);

  // Load school admins when school changes
  useEffect(() => {
    const loadSchoolAdmins = async () => {
      if (!selectedSchoolId) {
        setSchoolAdmins([]);
        return;
      }
      setLoadingAdmins(true);
      try {
        const res = await schoolsAPI.getSchoolAdmins(selectedSchoolId as number);
        setSchoolAdmins(res.admins || []);
        // Load passwords from localStorage for these admins
        const stored = getStoredPasswords();
        setAdminPasswords(prev => {
          const updated = { ...prev };
          res.admins?.forEach((admin: SchoolAdmin) => {
            if (stored[admin.id]) {
              updated[admin.id] = stored[admin.id];
            }
          });
          return updated;
        });
        // Set all passwords to visible by default
        setVisiblePasswords(prev => {
          const updated = { ...prev };
          res.admins?.forEach((admin: SchoolAdmin) => {
            if (stored[admin.id] && updated[admin.id] === undefined) {
              updated[admin.id] = true; // Show by default
            }
          });
          return updated;
        });
      } catch (e) {
        console.error('Error loading school admins:', e);
        setSchoolAdmins([]);
      } finally {
        setLoadingAdmins(false);
      }
    };
    loadSchoolAdmins();
  }, [selectedSchoolId]);

  const generateUsernameFromSchoolName = (schoolName: string) => {
    if (!schoolName) return '';
    // Convert school name to lowercase, replace spaces and special chars with underscores
    const base = schoolName.toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    return base || 'admin';
  };

  // Auto-fill username from selected school name, but allow manual override
  useEffect(() => {
    if (usernameTouched || !selectedSchoolId) return;
    const selectedSchool = schools.find(s => s.id === selectedSchoolId);
    if (selectedSchool) {
      const auto = generateUsernameFromSchoolName(selectedSchool.name);
      setFormData(prev => ({
        ...prev,
        username: auto
      }));
    }
  }, [selectedSchoolId, schools, usernameTouched]);

  const generateRandomPassword = () => {
    return Math.random().toString(36).slice(-10);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId) {
      setFormError('Please select a school before creating a school admin.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    setCreatedCredentials(null);
    try {
      let autoUsername = formData.username.trim();
      if (!autoUsername && selectedSchoolId) {
        const selectedSchool = schools.find(s => s.id === selectedSchoolId);
        if (selectedSchool) {
          autoUsername = generateUsernameFromSchoolName(selectedSchool.name);
        }
      }

      let autoPassword = formData.password.trim();
      if (!autoPassword) {
        autoPassword = generateRandomPassword();
      }

      const payload: any = {
        schoolId: selectedSchoolId,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        username: autoUsername,
        password: autoPassword
      };

      const res = await schoolsAPI.createSchoolAdmin(payload);
      
      // Save password to localStorage
      if (res.admin?.id) {
        savePasswordToStorage(res.admin.id, autoPassword);
      }

      setCreatedCredentials({ username: autoUsername, password: autoPassword });
      
      // Reset form
      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: ''
      });
      setUsernameTouched(false);
      setShowPassword(false);
      
      // Reload admins
      const refreshRes = await schoolsAPI.getSchoolAdmins(selectedSchoolId as number);
      setSchoolAdmins(refreshRes.admins || []);
      
      // Set password visibility to true for the newly created admin
      if (res.admin?.id) {
        setVisiblePasswords(prev => ({
          ...prev,
          [res.admin.id]: true
        }));
      }
      
      // Auto-hide form after 3 seconds
      setTimeout(() => {
        setShowForm(false);
        setCreatedCredentials(null);
      }, 3000);
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Failed to create school admin');
    } finally {
      setFormLoading(false);
    }
  };

  const handleEditAdmin = (admin: SchoolAdmin) => {
    setEditingAdmin(admin);
    setFormData({
      firstName: admin.firstName || '',
      lastName: admin.lastName || '',
      username: admin.username,
      password: adminPasswords[admin.id] || ''
    });
    setUsernameTouched(true);
    setShowForm(true);
    setCreatedCredentials(null);
    setFormError(null);
  };

  const handleUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin || !selectedSchoolId) return;
    
    setFormLoading(true);
    setFormError(null);
    try {
      const payload: any = {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        username: formData.username.trim()
      };

      if (formData.password.trim()) {
        payload.password = formData.password.trim();
      }

      await schoolsAPI.updateSchoolAdmin(editingAdmin.id, payload);
      
      // Update password in localStorage if provided
      if (formData.password.trim()) {
        savePasswordToStorage(editingAdmin.id, formData.password.trim());
      }

      // Reset form
      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: ''
      });
      setEditingAdmin(null);
      setShowForm(false);
      setUsernameTouched(false);
      setShowPassword(false);
      
      // Reload admins
      const refreshRes = await schoolsAPI.getSchoolAdmins(selectedSchoolId as number);
      setSchoolAdmins(refreshRes.admins || []);
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Failed to update school admin');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteAdmin = async (adminId: number) => {
    if (!window.confirm('Are you sure you want to delete this school admin? This action cannot be undone.')) {
      return;
    }

    try {
      await schoolsAPI.deleteSchoolAdmin(adminId);
      removePasswordFromStorage(adminId);
      
      // Reload admins
      if (selectedSchoolId) {
        const refreshRes = await schoolsAPI.getSchoolAdmins(selectedSchoolId as number);
        setSchoolAdmins(refreshRes.admins || []);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete school admin');
    }
  };

  const handleResetPassword = async (adminId: number) => {
    try {
      const res = await schoolsAPI.resetSchoolAdminPassword(adminId);
      if (res?.password) {
        savePasswordToStorage(adminId, res.password);
        setVisiblePasswords(prev => ({ ...prev, [adminId]: true }));
        alert('Password reset successfully. It is now visible in the list.');
      } else {
        alert('Password reset succeeded but password was not returned.');
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to reset password');
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingAdmin(null);
    setFormData({
      firstName: '',
      lastName: '',
      username: '',
      password: ''
    });
    setUsernameTouched(false);
    setShowPassword(false);
    setFormError(null);
    setCreatedCredentials(null);
  };

  const togglePasswordVisibility = (adminId: number) => {
    setVisiblePasswords(prev => ({
      ...prev,
      [adminId]: !prev[adminId]
    }));
  };

  const selectedSchool = schools.find(s => s.id === selectedSchoolId);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
          <Building className="h-6 w-6 text-blue-600" />
          School Admin Management
        </h2>

        {/* School Selection */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Select School
          </label>
          <select
            value={selectedSchoolId}
            onChange={(e) => {
              const newSchoolId = e.target.value ? Number(e.target.value) : '';
              setSelectedSchoolId(newSchoolId);
              setShowForm(false);
              setEditingAdmin(null);
              // Reset username touched when school changes
              setUsernameTouched(false);
            }}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">-- Select a School --</option>
            {schools.map((school) => (
              <option key={school.id} value={school.id}>
                {school.name}
              </option>
            ))}
          </select>
        </div>

        {/* Create/Edit Form */}
        {selectedSchoolId && (
          <>
            {!showForm ? (
              <button
                onClick={() => {
                  setShowForm(true);
                  setEditingAdmin(null);
                  // Generate username from selected school name
                  const selectedSchool = schools.find(s => s.id === selectedSchoolId);
                  const autoUsername = selectedSchool ? generateUsernameFromSchoolName(selectedSchool.name) : '';
                  setFormData({
                    firstName: '',
                    lastName: '',
                    username: autoUsername,
                    password: ''
                  });
                  setUsernameTouched(false);
                  setShowPassword(false);
                  setFormError(null);
                  setCreatedCredentials(null);
                }}
                className="mb-6 flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <UserPlus className="h-5 w-5" />
                Create New School Admin
              </button>
            ) : (
              <div className="mb-6 bg-gray-50 rounded-lg p-6 border border-gray-200">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                  {editingAdmin ? 'Edit School Admin' : 'Create New School Admin'}
                </h3>
                <form onSubmit={editingAdmin ? handleUpdateAdmin : handleCreateAdmin}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        First Name *
                      </label>
                      <input
                        type="text"
                        value={formData.firstName}
                        onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                        required
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Last Name *
                      </label>
                      <input
                        type="text"
                        value={formData.lastName}
                        onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                        required
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Username *
                      </label>
                      <input
                        type="text"
                        value={formData.username}
                        onChange={(e) => {
                          setFormData(prev => ({ ...prev, username: e.target.value }));
                          setUsernameTouched(true);
                        }}
                        required
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Password {editingAdmin ? '(leave blank to keep current)' : '*'}
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={formData.password}
                          onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                          required={!editingAdmin}
                          placeholder={editingAdmin ? 'Enter new password to change' : 'Auto-generated if empty'}
                          className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700"
                        >
                          {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  {formError && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700">
                      <AlertCircle className="h-5 w-5" />
                      {formError}
                    </div>
                  )}
                  {createdCredentials && (
                    <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg">
                      <p className="text-green-800 font-semibold mb-2">School Admin Created Successfully!</p>
                      <p className="text-sm text-green-700">
                        <strong>Username:</strong> {createdCredentials.username}
                      </p>
                      <p className="text-sm text-green-700">
                        <strong>Password:</strong> {createdCredentials.password}
                      </p>
                      <p className="text-xs text-green-600 mt-2">Please save these credentials. They will not be shown again.</p>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button
                      type="submit"
                      disabled={formLoading}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {formLoading ? 'Saving...' : editingAdmin ? 'Update Admin' : 'Create Admin'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            )}
          </>
        )}

        {/* School Admins List */}
        {selectedSchoolId && (
          <div className="mt-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              School Admins for {selectedSchool?.name}
            </h3>
            {loadingAdmins ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                <span className="ml-2 text-gray-600">Loading admins...</span>
              </div>
            ) : schoolAdmins.length === 0 ? (
              <div className="text-center py-8 bg-gray-50 rounded-lg border border-gray-200">
                <Building className="h-12 w-12 text-gray-400 mx-auto mb-3" />
                <p className="text-gray-500">No school admins found for this school.</p>
                <p className="text-sm text-gray-400 mt-1">Create a new school admin to get started.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Name</th>
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Username</th>
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Password</th>
                      <th className="text-center py-3 px-4 font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {schoolAdmins.map((admin) => (
                      <tr key={admin.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4 font-medium text-gray-900">
                          {admin.firstName || ''} {admin.lastName || ''}
                          {!admin.firstName && !admin.lastName && (
                            <span className="text-gray-400">N/A</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-700">{admin.username}</td>
                        <td className="py-3 px-4">
                          {adminPasswords[admin.id] ? (
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm">
                                {visiblePasswords[admin.id] !== false ? adminPasswords[admin.id] : '••••••••'}
                              </span>
                              <button
                                onClick={() => togglePasswordVisibility(admin.id)}
                                className="text-gray-500 hover:text-gray-700"
                                title={visiblePasswords[admin.id] !== false ? 'Hide password' : 'Show password'}
                              >
                                {visiblePasswords[admin.id] !== false ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="text-gray-400 text-sm">Not available</span>
                              <button
                                onClick={() => handleEditAdmin(admin)}
                                className="text-blue-600 hover:text-blue-800 text-xs underline"
                                title="Edit to set password"
                              >
                                Set Password
                              </button>
                              <button
                                onClick={() => handleResetPassword(admin.id)}
                                className="text-red-600 hover:text-red-800 text-xs underline"
                                title="Reset and fetch a new password"
                              >
                                Reset & Fetch
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleEditAdmin(admin)}
                              className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Edit admin"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteAdmin(admin.id)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete admin"
                            >
                              <Trash2 className="h-4 w-4" />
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
        )}
      </div>
    </div>
  );
};

export default SchoolAdminConfigPanel;
export { SchoolAdminConfigPanel };
