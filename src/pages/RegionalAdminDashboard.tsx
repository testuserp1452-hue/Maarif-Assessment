import React, { useEffect, useState } from 'react';
import Navigation from '../components/Navigation';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { BarChart3, Building, MapPin, Users } from 'lucide-react';

const RegionalAdminDashboard: React.FC = () => {
  const [regions, setRegions] = useState<Region[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | ''>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      try {
        const regionsRes = await regionsAPI.getAll();
        const regionList = Array.isArray(regionsRes) ? regionsRes : (regionsRes?.regions || []);
        setRegions(regionList);

        const schoolsRes = await schoolsAPI.getAll(1, 1000);
        const schoolList = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setSchools(schoolList);
      } catch (error) {
        console.error('Error loading regional dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const regionArray = Array.isArray(regions) ? regions : [];
  const schoolArray = Array.isArray(schools) ? schools : [];

  const filteredSchools =
    selectedRegionId === ''
      ? []
      : schoolArray.filter((school) =>
          (school.regions || []).some((r) => r.id === selectedRegionId)
        );

  const selectedRegion = regionArray.find((r) => r.id === selectedRegionId);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      <div className="pt-16">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <BarChart3 className="h-6 w-6 text-blue-600" />
                Regional Admin Dashboard
              </h1>
              <p className="text-sm text-gray-600">
                View schools and basic metrics for a specific region.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="flex items-center gap-3 text-gray-600">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                <span>Loading regional data…</span>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-blue-600" />
                  Select Region
                </label>
                <select
                  value={selectedRegionId}
                  onChange={(e) =>
                    setSelectedRegionId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="mt-1 w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">-- Choose a region --</option>
                  {regionArray.map((region) => (
                    <option key={region.id} value={region.id}>
                      {region.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedRegion && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
                        <Building className="h-5 w-5 text-blue-600" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-gray-500">
                          Schools in {selectedRegion.name}
                        </p>
                        <p className="text-2xl font-semibold text-gray-900">
                          {filteredSchools.length}
                        </p>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
                        <Users className="h-5 w-5 text-green-600" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-gray-500">
                          Placeholder Metric
                        </p>
                        <p className="text-2xl font-semibold text-gray-900">—</p>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
                        <BarChart3 className="h-5 w-5 text-indigo-600" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-gray-500">
                          Region Overview
                        </p>
                        <p className="text-sm text-gray-700">
                          Reports restricted to schools in this region.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl shadow-sm border border-gray-200">
                    <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                        <Building className="h-4 w-4 text-blue-600" />
                        Schools in {selectedRegion.name}
                      </h2>
                    </div>
                    {filteredSchools.length === 0 ? (
                      <div className="p-6 text-sm text-gray-500">
                        No schools are assigned to this region yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="text-left px-4 py-2 font-semibold text-gray-700">
                                School
                              </th>
                              <th className="text-left px-4 py-2 font-semibold text-gray-700">
                                Address
                              </th>
                              <th className="text-left px-4 py-2 font-semibold text-gray-700">
                                Contact
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {filteredSchools.map((school) => (
                              <tr key={school.id} className="hover:bg-gray-50">
                                <td className="px-4 py-2 text-gray-900">{school.name}</td>
                                <td className="px-4 py-2 text-gray-600">
                                  {school.address || '—'}
                                </td>
                                <td className="px-4 py-2 text-gray-600">
                                  {school.contact_phone || school.contact_email || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default RegionalAdminDashboard;

