import React, { useEffect, useState } from 'react';
import { regionsAPI } from '../services/api';
import { Region } from '../types';
import { UserPlus, Trash2, Edit2, Eye, EyeOff, AlertCircle } from 'lucide-react';

type SuperintendentAdmin = {
  id: number;
  username: string;
  firstName?: string;
  lastName?: string;
  regionIds: number[];
  regionNames: string[];
  schoolIds?: number[];
  schoolNames?: string[];
};

const SuperintendentAdminConfigPanel: React.FC = () => {
  const [regions, setRegions] = useState<Region[]>([]);
  const [admins, setAdmins] = useState<SuperintendentAdmin[]>([]);
  const [loading, setLoading] = useState(false);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SuperintendentAdmin | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordMap, setPasswordMap] = useState<Record<number, string>>({});
  const [visible, setVisible] = useState<Record<number, boolean>>({});
  const [availableSchools, setAvailableSchools] = useState<Array<{ id: number; name: string }>>([]);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    username: '',
    password: '',
    regionIds: [] as number[],
    schoolIds: [] as number[]
  });

  const load = async () => {
    setLoading(true);
    try {
      const [regionsRes, adminsRes] = await Promise.all([regionsAPI.getAll(), regionsAPI.getSuperintendentAdmins()]);
      setRegions(Array.isArray(regionsRes) ? regionsRes : regionsRes?.regions || []);
      setAdmins(adminsRes?.admins || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const loadSchools = async () => {
      if (!showForm || form.regionIds.length === 0) {
        setAvailableSchools([]);
        setForm((p) => ({ ...p, schoolIds: [] }));
        return;
      }
      setSchoolsLoading(true);
      try {
        const res = await regionsAPI.getSchoolsByRegions(form.regionIds);
        const schools = res?.schools || [];
        setAvailableSchools(schools);
        setForm((p) => ({
          ...p,
          schoolIds: (p.schoolIds || []).filter((id) => schools.some((s: any) => Number(s.id) === Number(id)))
        }));
      } finally {
        setSchoolsLoading(false);
      }
    };
    loadSchools();
  }, [showForm, form.regionIds]);

  const resetForm = () => {
    setForm({ firstName: '', lastName: '', username: '', password: '', regionIds: [], schoolIds: [] });
    setEditing(null);
    setShowForm(false);
    setError(null);
    setShowPassword(false);
    setAvailableSchools([]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.regionIds.length === 0) {
      setError('At least one region is required');
      return;
    }
    if (form.schoolIds.length === 0) {
      setError('At least one school is required');
      return;
    }
    try {
      if (editing) {
        const res = await regionsAPI.updateSuperintendentAdmin(editing.id, {
          firstName: form.firstName,
          lastName: form.lastName,
          username: form.username,
          password: form.password || undefined,
          regionIds: form.regionIds,
          schoolIds: form.schoolIds
        });
        const updated = res?.admin;
        if (updated) setAdmins((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      } else {
        const res = await regionsAPI.createSuperintendentAdmin(form);
        const created = res?.admin;
        if (created) {
          setAdmins((prev) => [created, ...prev]);
          if (form.password) setPasswordMap((prev) => ({ ...prev, [created.id]: form.password }));
        }
      }
      resetForm();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save superintendent admin');
    }
  };

  const handleEdit = (a: SuperintendentAdmin) => {
    setEditing(a);
    setShowForm(true);
    setForm({
      firstName: a.firstName || '',
      lastName: a.lastName || '',
      username: a.username,
      password: '',
      regionIds: a.regionIds || [],
      schoolIds: a.schoolIds || []
    });
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this superintendent admin?')) return;
    await regionsAPI.deleteSuperintendentAdmin(id);
    setAdmins((prev) => prev.filter((a) => a.id !== id));
  };

  const handleResetPassword = async (id: number) => {
    const res = await regionsAPI.resetSuperintendentAdminPassword(id);
    if (res?.password) {
      setPasswordMap((prev) => ({ ...prev, [id]: res.password }));
      setVisible((prev) => ({ ...prev, [id]: true }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Superintendent Admin Management</h2>
        {!showForm ? (
          <button
            onClick={() => setShowForm(true)}
            className="mb-6 flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <UserPlus className="h-5 w-5" />
            Create New Superintendent Admin
          </button>
        ) : (
          <form onSubmit={submit} className="mb-6 bg-gray-50 rounded-lg p-6 border border-gray-200 space-y-4">
            <h3 className="text-lg font-semibold text-gray-900">{editing ? 'Edit Superintendent Admin' : 'Create New Superintendent Admin'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input className="px-3 py-2 border rounded-lg" placeholder="First name" value={form.firstName} onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))} />
              <input className="px-3 py-2 border rounded-lg" placeholder="Last name" value={form.lastName} onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input required className="px-3 py-2 border rounded-lg" placeholder="Username" value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} />
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!editing}
                  className="w-full px-3 py-2 border rounded-lg pr-10"
                  placeholder={editing ? 'New password (optional)' : 'Password'}
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                />
                <button type="button" className="absolute right-2 top-2.5 text-gray-500" onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Assigned Regions (multi-select)</label>
              <select
                multiple
                value={form.regionIds.map(String)}
                onChange={(e) => {
                  const values = Array.from(e.target.selectedOptions).map((o) => Number(o.value));
                  setForm((p) => ({ ...p, regionIds: values }));
                }}
                className="w-full min-h-[130px] px-3 py-2 border rounded-lg"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Assigned Schools (from selected regions)</label>
              <select
                multiple
                value={form.schoolIds.map(String)}
                onChange={(e) => {
                  const values = Array.from(e.target.selectedOptions).map((o) => Number(o.value));
                  setForm((p) => ({ ...p, schoolIds: values }));
                }}
                className="w-full min-h-[130px] px-3 py-2 border rounded-lg"
                disabled={form.regionIds.length === 0 || schoolsLoading}
              >
                {availableSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {schoolsLoading && <div className="text-xs text-gray-500 mt-1">Loading related schools...</div>}
            </div>
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                {error}
              </div>
            )}
            <div className="flex gap-3">
              <button className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700" type="submit">
                {editing ? 'Update Admin' : 'Create Admin'}
              </button>
              <button className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300" type="button" onClick={resetForm}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="text-sm text-gray-500">Loading...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left py-3 px-4">Name</th>
                  <th className="text-left py-3 px-4">Username</th>
                  <th className="text-left py-3 px-4">Regions</th>
                  <th className="text-left py-3 px-4">Schools</th>
                  <th className="text-left py-3 px-4">Password</th>
                  <th className="text-center py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {admins.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4">{`${a.firstName || ''} ${a.lastName || ''}`.trim() || 'N/A'}</td>
                    <td className="py-3 px-4">{a.username}</td>
                    <td className="py-3 px-4">{(a.regionNames || []).join(', ') || '—'}</td>
                    <td className="py-3 px-4">{(a.schoolNames || []).join(', ') || '—'}</td>
                    <td className="py-3 px-4">
                      {passwordMap[a.id] ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono">{visible[a.id] ? passwordMap[a.id] : '••••••••'}</span>
                          <button type="button" onClick={() => setVisible((p) => ({ ...p, [a.id]: !p[a.id] }))}>
                            {visible[a.id] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      ) : (
                        <button className="text-blue-600 underline text-xs" onClick={() => handleResetPassword(a.id)}>
                          Reset & Fetch
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <button onClick={() => handleEdit(a)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg">
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDelete(a.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg">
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
    </div>
  );
};

export default SuperintendentAdminConfigPanel;

