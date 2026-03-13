import React, { useEffect, useState } from 'react';
import { Region } from '../types';
import { regionsAPI } from '../services/api';
import { UserPlus, MapPin, AlertCircle, Loader2, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';

interface RegionalAdminConfigPanelProps {
  initialRegions?: Region[];
}

interface RegionalAdmin {
  id: number;
  username: string;
  firstName?: string;
  lastName?: string;
  regionId: number;
  regionName?: string;
}

const RegionalAdminConfigPanel: React.FC<RegionalAdminConfigPanelProps> = ({ initialRegions = [] }) => {
  const [regions, setRegions] = useState<Region[]>(initialRegions);
  const [selectedRegionId, setSelectedRegionId] = useState<number | ''>('');
  const [regionalAdmins, setRegionalAdmins] = useState<RegionalAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<RegionalAdmin | null>(null);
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

  // Lazy-load regions if not provided
  useEffect(() => {
    const loadRegions = async () => {
      try {
        if (!initialRegions.length) {
          const res = await regionsAPI.getAll();
          // Backend typically returns { regions: [...] }
          const regionList = Array.isArray(res) ? res : (res?.regions || []);
          setRegions(regionList);
        }
      } catch (e) {
        console.error('Error loading regions for regional admin config:', e);
        setRegions([]);
      }
    };
    loadRegions();
  }, [initialRegions.length]);

  // Helper functions to manage passwords in localStorage
  const getStoredPasswords = (): Record<number, string> => {
    try {
      const stored = localStorage.getItem('regional_admin_passwords');
      if (!stored) return {};
      const parsed = JSON.parse(stored);
      const result: Record<number, string> = {};
      Object.keys(parsed).forEach(key => {
        result[Number(key)] = parsed[key];
      });
      return result;
    } catch (error) {
      console.error('Error reading regional admin passwords from localStorage:', error);
      return {};
    }
  };

  const savePasswordToStorage = (adminId: number, password: string) => {
    try {
      const stored = getStoredPasswords();
      stored[adminId] = password;
      localStorage.setItem('regional_admin_passwords', JSON.stringify(stored));
      setAdminPasswords(prev => ({
        ...prev,
        [adminId]: password
      }));
    } catch (error) {
      console.error('Error saving regional admin password to localStorage:', error);
    }
  };

  const removePasswordFromStorage = (adminId: number) => {
    try {
      const stored = getStoredPasswords();
      delete stored[adminId];
      localStorage.setItem('regional_admin_passwords', JSON.stringify(stored));
    } catch (error) {
      console.error('Error removing regional admin password from localStorage:', error);
    }
  };

  // Load passwords from localStorage on mount
  useEffect(() => {
    const stored = getStoredPasswords();
    setAdminPasswords(stored);
    const visible: Record<number, boolean> = {};
    Object.keys(stored).forEach(key => {
      visible[Number(key)] = true;
    });
    setVisiblePasswords(visible);
  }, []);

  // Load regional admins when region changes
  useEffect(() => {
    const loadRegionalAdmins = async () => {
      if (!selectedRegionId) {
        setRegionalAdmins([]);
        return;
      }
      setLoadingAdmins(true);
      try {
        const res = await regionsAPI.getRegionAdmins(selectedRegionId as number);
        const admins = res?.admins || (Array.isArray(res) ? res : []);
        setRegionalAdmins(admins);

        const stored = getStoredPasswords();
        setAdminPasswords(prev => {
          const updated = { ...prev };
          admins.forEach((admin: RegionalAdmin) => {
            if (stored[admin.id]) {
              updated[admin.id] = stored[admin.id];
            }
          });
          return updated;
        });

        setVisiblePasswords(prev => {
          const updated: Record<number, boolean> = { ...prev };
          admins.forEach((admin: RegionalAdmin) => {
            if (stored[admin.id] && updated[admin.id] === undefined) {
              updated[admin.id] = true;
            }
          });
          return updated;
        });
      } catch (e) {
        console.error('Error loading regional admins:', e);
        setRegionalAdmins([]);
      } finally {
        setLoadingAdmins(false);
      }
    };

    loadRegionalAdmins();
  }, [selectedRegionId]);

  const generateUsernameFromRegionName = (regionName: string) => {
    if (!regionName) return '';
    const base = regionName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    return base ? `${base}_regional` : 'regional_admin';
  };

  // Auto-fill username from selected region name, but allow manual override
  useEffect(() => {
    if (usernameTouched || !selectedRegionId) return;
    const regionArray = Array.isArray(regions) ? regions : [];
    const selectedRegion = regionArray.find(r => r.id === selectedRegionId);
    if (selectedRegion) {
      const auto = generateUsernameFromRegionName(selectedRegion.name);
      setFormData(prev => ({
        ...prev,
        username: auto
      }));
    }
  }, [selectedRegionId, regions, usernameTouched]);

  const generateRandomPassword = () => {
    return Math.random().toString(36).slice(-10);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRegionId) {
      setFormError('Please select a region before creating a regional admin.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    setCreatedCredentials(null);
    try {
      let autoUsername = formData.username.trim();
      if (!autoUsername && selectedRegionId) {
        const regionArray = Array.isArray(regions) ? regions : [];
        const selectedRegion = regionArray.find(r => r.id === selectedRegionId);
        if (selectedRegion) {
          autoUsername = generateUsernameFromRegionName(selectedRegion.name);
        }
      }

      let autoPassword = formData.password.trim();
      if (!autoPassword) {
        autoPassword = generateRandomPassword();
      }

      const payload: any = {
        regionId: selectedRegionId,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        username: autoUsername,
        password: autoPassword
      };

      const res = await regionsAPI.createRegionAdmin(payload);
      const created: RegionalAdmin | undefined = res?.admin;

      if (created) {
        setRegionalAdmins(prev => [created, ...prev]);
        savePasswordToStorage(created.id, autoPassword);
      }

      setCreatedCredentials({ username: autoUsername, password: autoPassword });

      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: ''
      });
      setUsernameTouched(false);
      setShowPassword(false);

      if (created) {
        setVisiblePasswords(prev => ({
          ...prev,
          [created.id]: true
        }));
      }

      setTimeout(() => {
        setShowForm(false);
        setCreatedCredentials(null);
      }, 3000);
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Failed to create regional admin');
    } finally {
      setFormLoading(false);
    }
  };

  const handleEditAdmin = (admin: RegionalAdmin) => {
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
    if (!editingAdmin || !selectedRegionId) return;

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

      const res = await regionsAPI.updateRegionAdmin(editingAdmin.id, payload);
      const updated: RegionalAdmin | undefined = res?.admin;

      if (updated) {
        setRegionalAdmins(prev =>
          prev.map(admin => (admin.id === editingAdmin.id ? updated : admin))
        );
      }

      if (formData.password.trim() && updated) {
        savePasswordToStorage(updated.id, formData.password.trim());
      }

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
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Failed to update regional admin');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteAdmin = async (adminId: number) => {
    if (!window.confirm('Are you sure you want to delete this regional admin? This action cannot be undone.')) {
      return;
    }

    try {
      await regionsAPI.deleteRegionAdmin(adminId);
      setRegionalAdmins(prev => prev.filter(admin => admin.id !== adminId));
      removePasswordFromStorage(adminId);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete regional admin');
    }
  };

  const handleResetPassword = async (adminId: number) => {
    try {
      const res = await regionsAPI.resetRegionAdminPassword(adminId);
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

  const regionArray = Array.isArray(regions) ? regions : [];
  const selectedRegion = regionArray.find(r => r.id === selectedRegionId);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
          <MapPin className="h-6 w-6 text-blue-600" />
          Regional Admin Management
        </h2>

        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Select Region
          </label>
          <select
            value={selectedRegionId}
            onChange={(e) => {
              const newRegionId = e.target.value ? Number(e.target.value) : '';
              setSelectedRegionId(newRegionId);
              setShowForm(false);
              setEditingAdmin(null);
              setUsernameTouched(false);
            }}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">-- Select a Region --</option>
            {regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </select>
        </div>

        {selectedRegionId && (
          <>
            {!showForm ? (
              <button
                onClick={() => {
                  setShowForm(true);
                  setEditingAdmin(null);
                  const regionArray = Array.isArray(regions) ? regions : [];
                  const region = regionArray.find(r => r.id === selectedRegionId);
                  const autoUsername = region ? generateUsernameFromRegionName(region.name) : '';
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
                Create New Regional Admin
              </button>
            ) : (
              <div className="mb-6 bg-gray-50 rounded-lg p-6 border border-gray-200">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                  {editingAdmin ? 'Edit Regional Admin' : 'Create New Regional Admin'}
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
                          placeholder={editingAdmin ? 'Enter new password to change' : 'Enter password'}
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
                      <p className="text-green-800 font-semibold mb-2">Regional Admin Created Successfully!</p>
                      <p className="text-sm text-green-700">
                        <strong>Username:</strong> {createdCredentials.username}
                      </p>
                      <p className="text-sm text-green-700">
                        <strong>Password:</strong> {createdCredentials.password}
                      </p>
                      <p className="text-xs text-green-600 mt-2">Please save these credentials. They may not be shown again.</p>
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


        {selectedRegionId && (
          <div className="mt-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              Regional Admins for {selectedRegion?.name}
            </h3>
            {loadingAdmins ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                <span className="ml-2 text-gray-600">Loading regional admins...</span>
              </div>
            ) : regionalAdmins.length === 0 ? (
              <div className="text-center py-8 bg-gray-50 rounded-lg border border-gray-200">
                <MapPin className="h-12 w-12 text-gray-400 mx-auto mb-3" />
                <p className="text-gray-500">No regional admins found for this region.</p>
                <p className="text-sm text-gray-400 mt-1">Create a new regional admin to get started.</p>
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
                    {regionalAdmins.map((admin) => (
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

export default RegionalAdminConfigPanel;

