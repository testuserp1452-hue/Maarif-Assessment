import React, { useEffect, useState } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { MapPin, Building, Users, Shield, Info, Calendar } from 'lucide-react';

const RegionalAdminRegions: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Get the current user's assigned region
        const regionData = await regionsAPI.getMyRegion();
        setMyRegion(regionData);

        // Load all schools to count schools in this region
        const schoolsRes = await schoolsAPI.getAll(1, 1000);
        const schoolList = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setSchools(schoolList);
      } catch (error: any) {
        console.error('Error loading region data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load region data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Filter schools by region
  const regionSchools = React.useMemo(() => {
    if (!myRegion) return [];
    return schools.filter((school) =>
      (school.regions || []).some((r) => r.id === myRegion.id)
    );
  }, [schools, myRegion]);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      {/* Main Layout with Sidebar */}
      <div className="flex pt-16">
        {/* Sidebar */}
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        {/* Main Content Area - Full Width */}
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
          <div className="w-full px-6 py-6">
            {/* Header */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                  <MapPin className="h-8 w-8 text-blue-600" />
                  Regions
                </h1>
              </div>
              <p className="text-gray-600 mt-1">
                View details about your assigned region.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading region data…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">
                  Access Restricted
                </h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : myRegion ? (
              <div className="space-y-6">
                {/* Region Details Card */}
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl shadow-sm border border-blue-200 p-6">
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                      <MapPin className="h-8 w-8 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <h2 className="text-2xl font-bold text-gray-900 mb-2">
                        {myRegion.name}
                      </h2>
                      {myRegion.description && (
                        <p className="text-gray-700 mb-4">{myRegion.description}</p>
                      )}
                      <div className="flex flex-wrap gap-4 mt-4">
                        {myRegion.code && (
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-600">Code:</span>
                            <span className="text-sm font-mono text-gray-900 bg-white px-3 py-1 rounded-lg border border-blue-200">
                              {myRegion.code}
                            </span>
                          </div>
                        )}
                        {myRegion.created_at && (
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-gray-500" />
                            <span className="text-sm text-gray-600">
                              Created: {new Date(myRegion.created_at).toLocaleDateString()}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statistics Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-blue-50 flex items-center justify-center">
                        <Building className="h-7 w-7 text-blue-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">
                          Schools in Region
                        </p>
                        <p className="text-3xl font-bold text-gray-900">
                          {regionSchools.length}
                        </p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-green-50 flex items-center justify-center">
                        <Users className="h-7 w-7 text-green-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">
                          Total Students
                        </p>
                        <p className="text-3xl font-bold text-gray-900">—</p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-indigo-50 flex items-center justify-center">
                        <Info className="h-7 w-7 text-indigo-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">
                          Region Status
                        </p>
                        <p className="text-sm font-semibold text-indigo-600 mt-1">
                          Active
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Region Information */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Info className="h-5 w-5 text-blue-600" />
                    Region Information
                  </h3>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Region Name
                        </label>
                        <p className="text-sm text-gray-900 bg-gray-50 px-3 py-2 rounded-lg">
                          {myRegion.name}
                        </p>
                      </div>
                      {myRegion.code && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Region Code
                          </label>
                          <p className="text-sm text-gray-900 bg-gray-50 px-3 py-2 rounded-lg font-mono">
                            {myRegion.code}
                          </p>
                        </div>
                      )}
                    </div>
                    {myRegion.description && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Description
                        </label>
                        <p className="text-sm text-gray-900 bg-gray-50 px-3 py-2 rounded-lg">
                          {myRegion.description}
                        </p>
                      </div>
                    )}
                    {myRegion.created_at && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Created Date
                        </label>
                        <p className="text-sm text-gray-900 bg-gray-50 px-3 py-2 rounded-lg">
                          {new Date(myRegion.created_at).toLocaleString()}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Schools in Region Summary */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Building className="h-5 w-5 text-blue-600" />
                    Schools in {myRegion.name}
                  </h3>
                  {regionSchools.length === 0 ? (
                    <div className="text-center py-8">
                      <Building className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                      <p className="text-gray-500">
                        No schools are assigned to this region yet.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {regionSchools.map((school) => (
                        <div
                          key={school.id}
                          className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                              <Building className="h-4 w-4 text-blue-600" />
                            </div>
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                {school.name}
                              </p>
                              {school.address && (
                                <p className="text-xs text-gray-500 truncate max-w-md">
                                  {school.address}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                <Shield className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-700 mb-2">
                  No Region Assigned
                </h3>
                <p className="text-gray-500">
                  Your account is not assigned to any region. Please contact an administrator.
                </p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminRegions;
