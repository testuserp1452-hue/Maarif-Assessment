import React, { useEffect, useState } from 'react';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI } from '../services/api';
import { Region, School } from '../types';
import { Building, MapPin, Search, X, Mail, Phone, Shield } from 'lucide-react';

const RegionalAdminSchools: React.FC = () => {
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [allSchools, setAllSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Get the current user's assigned region
        const regionData = await regionsAPI.getMyRegion();
        setMyRegion(regionData);

        // Load all schools (we'll filter by region on the frontend)
        const schoolsRes = await schoolsAPI.getAll(1, 1000);
        const schoolList = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setAllSchools(schoolList);
        setSchools(schoolList);
      } catch (error: any) {
        console.error('Error loading schools data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load schools data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Filter schools by region and search term
  const filteredSchools = React.useMemo(() => {
    let filtered = allSchools;

    // Filter by region
    if (myRegion) {
      filtered = filtered.filter((school) =>
        (school.regions || []).some((r) => r.id === myRegion.id)
      );
    }

    // Filter by search term
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter((school) => {
        return (
          (school.name && school.name.toLowerCase().includes(searchLower)) ||
          (school.address && school.address.toLowerCase().includes(searchLower)) ||
          (school.contact_email && school.contact_email.toLowerCase().includes(searchLower)) ||
          (school.contact_phone && school.contact_phone.toLowerCase().includes(searchLower)) ||
          (school.school_type && school.school_type.toLowerCase().includes(searchLower))
        );
      });
    }

    return filtered;
  }, [allSchools, myRegion, searchTerm]);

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
                  <Building className="h-8 w-8 text-blue-600" />
                  Schools
                </h1>
              </div>
              {myRegion && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span className="text-sm">
                    Managing: <span className="font-semibold text-gray-900">{myRegion.name}</span>
                  </span>
                </div>
              )}
              <p className="text-gray-600 mt-1">
                View and manage schools in your assigned region.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading schools…</span>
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
                {/* Search Bar */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <label className="block text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                    <Search className="h-5 w-5 text-gray-500" />
                    <span>Search Schools</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search by name, address, email, or phone..."
                      className="w-full px-4 py-3 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                    />
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                    {searchTerm && (
                      <button
                        onClick={() => setSearchTerm('')}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Results Count */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                  <p className="text-sm text-gray-600">
                    Showing <span className="font-semibold text-gray-900">{filteredSchools.length}</span> {filteredSchools.length === 1 ? 'school' : 'schools'} in {myRegion.name}
                  </p>
                </div>

                {/* Schools List */}
                {filteredSchools.length === 0 ? (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                    <Building className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-700 mb-2">
                      {searchTerm ? 'No schools found' : 'No schools assigned'}
                    </h3>
                    <p className="text-gray-500">
                      {searchTerm 
                        ? 'Try adjusting your search to see more results.'
                        : 'No schools are assigned to this region yet.'}
                    </p>
                    {searchTerm && (
                      <button
                        onClick={() => setSearchTerm('')}
                        className="mt-4 inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-200">
                      <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <Building className="h-5 w-5 text-blue-600" />
                        Schools in {myRegion.name}
                      </h2>
                    </div>
                    <div className="divide-y divide-gray-200">
                      {filteredSchools.map((school) => (
                        <div
                          key={school.id}
                          className="px-6 py-4 hover:bg-gray-50 transition-colors"
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center space-x-3 mb-2">
                                <div className="flex-shrink-0">
                                  <div className="h-10 w-10 rounded-lg bg-blue-100 flex items-center justify-center">
                                    <Building className="h-5 w-5 text-blue-600" />
                                  </div>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-gray-900 truncate">
                                    {school.name}
                                  </p>
                                  {school.school_type && (
                                    <p className="text-xs text-gray-500 mt-1">
                                      {school.school_type}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {school.address && (
                                <div className="flex items-start gap-2 mt-2 ml-12">
                                  <MapPin className="h-4 w-4 text-gray-400 mt-0.5 flex-shrink-0" />
                                  <p className="text-sm text-gray-600">{school.address}</p>
                                </div>
                              )}
                              <div className="flex items-center gap-4 mt-3 ml-12">
                                {school.contact_email && (
                                  <div className="flex items-center gap-2">
                                    <Mail className="h-4 w-4 text-gray-400" />
                                    <p className="text-sm text-gray-600">{school.contact_email}</p>
                                  </div>
                                )}
                                {school.contact_phone && (
                                  <div className="flex items-center gap-2">
                                    <Phone className="h-4 w-4 text-gray-400" />
                                    <p className="text-sm text-gray-600">{school.contact_phone}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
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

export default RegionalAdminSchools;
