import React, { useState, useEffect } from 'react';
import { School, Region } from '../types';
import { schoolsAPI, regionsAPI } from '../services/api';
import RegionForm from './RegionForm';
import { RefreshCw, Eye, EyeOff } from 'lucide-react';

interface SchoolFormProps {
  school?: School | null;
  onClose: () => void;
  onSchoolCreated: () => void;
  onSchoolUpdated: () => void;
  refreshTrigger?: number; // Optional prop to trigger refresh when changed
}

// Common country codes with short country codes (for display like "+91 IN")
const countryCodes = [
  { code: '+1', short: 'US' },
  { code: '+44', short: 'UK' },
  { code: '+91', short: 'IN' },
  { code: '+92', short: 'PK' },
  { code: '+971', short: 'AE' },
  { code: '+966', short: 'SA' },
  { code: '+61', short: 'AU' },
  { code: '+27', short: 'ZA' },
  { code: '+33', short: 'FR' },
  { code: '+49', short: 'DE' },
  { code: '+39', short: 'IT' },
  { code: '+34', short: 'ES' },
  { code: '+86', short: 'CN' },
  { code: '+81', short: 'JP' },
  { code: '+82', short: 'KR' },
  { code: '+65', short: 'SG' },
  { code: '+60', short: 'MY' },
  { code: '+62', short: 'ID' },
  { code: '+66', short: 'TH' },
  { code: '+84', short: 'VN' },
  { code: '+20', short: 'EG' },
  { code: '+234', short: 'NG' },
  { code: '+254', short: 'KE' },
  { code: '+55', short: 'BR' },
  { code: '+52', short: 'MX' },
  { code: '+54', short: 'AR' },
];

const SchoolForm: React.FC<SchoolFormProps> = ({ school, onClose, onSchoolCreated, onSchoolUpdated, refreshTrigger }) => {
  const [formData, setFormData] = useState({
    name: '',
    address: '',
    contact_email: '',
    contact_phone: '',
    school_type: '' as 'National & International' | 'National' | 'International' | ''
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegionIds, setSelectedRegionIds] = useState<number[]>([]);
  const [showRegionForm, setShowRegionForm] = useState(false);
  const [countryCode, setCountryCode] = useState('+1'); // Default to US/Canada
  const [phoneNumber, setPhoneNumber] = useState('');

  const isEditing = !!school;

  // Generate username from school name
  const generateUsername = (schoolName: string): string => {
    if (!schoolName) return '';
    // Convert to lowercase, replace spaces and special chars with underscores, limit to 20 chars
    const base = schoolName.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 20);
    // Remove multiple consecutive underscores
    const cleaned = base.replace(/_+/g, '_').replace(/^_|_$/g, '');
    return `school_${cleaned}`;
  };

  // Generate random password
  const generatePassword = (): string => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let password = '';
    for (let i = 0; i < 12; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
  };

  // Auto-generate username and password when school name changes (only for new schools)
  useEffect(() => {
    if (!isEditing && formData.name) {
      const generatedUsername = generateUsername(formData.name);
      setUsername(generatedUsername);
      
      // Only generate password if it's empty (first time)
      if (!password) {
        setPassword(generatePassword());
      }
    }
  }, [formData.name, isEditing]);

  // Load regions on component mount and whenever form is shown
  useEffect(() => {
    loadRegions();
  }, []);

  // Reload regions when refreshTrigger changes or when RegionForm closes
  useEffect(() => {
    loadRegions();
  }, [refreshTrigger, showRegionForm]);

  const loadRegions = async () => {
    try {
      const response = await regionsAPI.getAll();
      setRegions(response.regions || []);
    } catch (error) {
      console.error('Error loading regions:', error);
    }
  };

  useEffect(() => {
    if (school) {
      setFormData({
        name: school.name || '',
        address: school.address || '',
        contact_email: school.contact_email || '',
        contact_phone: school.contact_phone || '',
        school_type: school.school_type || ''
      });
      
      // Parse existing phone number to extract country code and local number
      if (school.contact_phone) {
        const phone = school.contact_phone.trim();
        // Try to find matching country code (check longer codes first to avoid partial matches)
        const sortedCodes = [...countryCodes].sort((a, b) => b.code.length - a.code.length);
        const matchedCode = sortedCodes.find(cc => phone.startsWith(cc.code));
        if (matchedCode) {
          setCountryCode(matchedCode.code);
          // Extract local number and remove any non-digits, limit to 10 digits
          const localNumber = phone.substring(matchedCode.code.length).replace(/\D/g, '').substring(0, 10);
          setPhoneNumber(localNumber);
          // Update formData with combined phone number
          setFormData(prev => ({
            ...prev,
            contact_phone: matchedCode.code + localNumber
          }));
        } else {
          // Default to +1 if no match found, treat entire phone as local number
          setCountryCode('+1');
          const localNumber = phone.replace(/\D/g, '').substring(0, 10);
          setPhoneNumber(localNumber);
          setFormData(prev => ({
            ...prev,
            contact_phone: '+1' + localNumber
          }));
        }
      } else {
        setCountryCode('+1');
        setPhoneNumber('');
      }
      
      // Load school regions if editing
      if (school.id) {
        loadSchoolRegions(school.id);
      }
    } else {
      // Reset for new school
      setCountryCode('+1');
      setPhoneNumber('');
    }
  }, [school]);

  const loadSchoolRegions = async (schoolId: number) => {
    try {
      const response = await regionsAPI.getBySchool(schoolId);
      setSelectedRegionIds((response.regions || []).map((r: Region) => r.id));
    } catch (error) {
      console.error('Error loading school regions:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isEditing && school) {
        const updateData: any = { ...formData };
        if (!updateData.school_type) {
          delete updateData.school_type;
        }
        await schoolsAPI.update(school.id, updateData);
        onSchoolUpdated();
        onClose();
      } else {
        // Include username, password, and regionIds in the request
        const createData: any = {
          ...formData,
          username,
          password,
          regionIds: selectedRegionIds
        };
        // Remove empty school_type if it's empty string
        if (!createData.school_type) {
          delete createData.school_type;
        }
        const response = await schoolsAPI.create(createData);
        // If credentials are returned, show them before closing
        if (response.credentials) {
          setCredentials(response.credentials);
          onSchoolCreated();
          // Don't close immediately - let user see credentials
        } else {
          onSchoolCreated();
          onClose();
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save school');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  // Handle phone number input - only allow numbers and limit to 10 digits
  const handlePhoneNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    // Only allow digits
    const numericValue = value.replace(/\D/g, '');
    // Limit to 10 digits
    if (numericValue.length <= 10) {
      setPhoneNumber(numericValue);
      // Update formData with combined phone number
      const fullPhone = countryCode + numericValue;
      setFormData(prev => ({
        ...prev,
        contact_phone: fullPhone
      }));
    }
  };

  // Handle country code change
  const handleCountryCodeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newCode = e.target.value;
    setCountryCode(newCode);
    // Update formData with combined phone number
    const fullPhone = newCode + phoneNumber;
    setFormData(prev => ({
      ...prev,
      contact_phone: fullPhone
    }));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 overflow-y-auto py-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-5xl mx-4 my-auto max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">
            {isEditing ? 'Edit School' : 'Add New School'}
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

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* First Row: School Name and School Type */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
                School Name *
              </label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter school name"
              />
            </div>

            <div>
              <label htmlFor="school_type" className="block text-sm font-medium text-gray-700 mb-1">
                School Type *
              </label>
              <select
                id="school_type"
                name="school_type"
                value={formData.school_type}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select school type</option>
                <option value="National & International">National & International</option>
                <option value="National">National</option>
                <option value="International">International</option>
              </select>
            </div>
          </div>

          {/* Second Row: Address (full width) */}
          <div>
            <label htmlFor="address" className="block text-sm font-medium text-gray-700 mb-1">
              Address
            </label>
            <textarea
              id="address"
              name="address"
              value={formData.address}
              onChange={handleChange}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter school address"
            />
          </div>

          {/* Third Row: Contact Email and Contact Phone */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact_email" className="block text-sm font-medium text-gray-700 mb-1">
                Contact Email
              </label>
              <input
                type="email"
                id="contact_email"
                name="contact_email"
                value={formData.contact_email}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter contact email"
              />
            </div>

            <div>
              <label htmlFor="contact_phone" className="block text-sm font-medium text-gray-700 mb-1">
                Contact Phone
              </label>
              <div className="flex gap-2">
                {/* Country Code Dropdown */}
                <select
                  value={countryCode}
                  onChange={handleCountryCodeChange}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  style={{ minWidth: '120px' }}
                >
                  {countryCodes.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.code} {country.short}
                    </option>
                  ))}
                </select>
                {/* Phone Number Input */}
                <input
                  type="tel"
                  id="contact_phone"
                  name="contact_phone"
                  value={phoneNumber}
                  onChange={handlePhoneNumberChange}
                  maxLength={10}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Enter 10-digit phone number"
                  pattern="[0-9]{10}"
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {phoneNumber.length}/10 digits
              </p>
            </div>
          </div>

          {/* Region Selection */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="regions" className="block text-sm font-medium text-gray-700">
                Regions
              </label>
              <button
                type="button"
                onClick={() => setShowRegionForm(true)}
                className="text-sm text-blue-600 hover:text-blue-800 font-medium"
              >
                + Add Region
              </button>
            </div>
            <select
              id="regions"
              multiple
              value={selectedRegionIds.map(String)}
              onChange={(e) => {
                const selected = Array.from(e.target.selectedOptions, option => parseInt(option.value));
                setSelectedRegionIds(selected);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[80px]"
              size={3}
            >
              {regions.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.name} {region.code ? `(${region.code})` : ''}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Hold Ctrl/Cmd to select multiple regions
            </p>
          </div>

          {/* School Login Credentials - Only show when creating new school */}
          {!isEditing && (
            <>
              <div className="border-t pt-3 mt-3">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">School Login Credentials</h3>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-1">
                      Username *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        id="username"
                        name="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                        placeholder="Auto-generated from school name"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (formData.name) {
                            setUsername(generateUsername(formData.name));
                          }
                        }}
                        className="px-3 py-2 text-sm text-blue-600 border border-blue-300 rounded-md hover:bg-blue-50 flex items-center justify-center"
                        title="Regenerate from school name"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">Auto-generated from school name (editable)</p>
                  </div>

                  <div>
                    <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                      Password *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        id="password"
                        name="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                        placeholder="Auto-generated secure password"
                      />
                      <button
                        type="button"
                        onClick={() => setPassword(generatePassword())}
                        className="px-3 py-2 text-sm text-blue-600 border border-blue-300 rounded-md hover:bg-blue-50 flex items-center justify-center"
                        title="Generate new password"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="px-3 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 flex items-center justify-center"
                        title={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">Auto-generated secure password (editable)</p>
                  </div>
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="text-red-600 text-sm bg-red-50 p-3 rounded-md">
              {error}
            </div>
          )}

          {credentials && (
            <div className="bg-green-50 border border-green-200 rounded-md p-4 space-y-3">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <h3 className="text-sm font-semibold text-green-800">School Login Credentials Created</h3>
              </div>
              <div className="space-y-2 text-sm">
                <div>
                  <span className="font-medium text-gray-700">Username:</span>
                  <div className="mt-1 p-2 bg-white border border-gray-300 rounded font-mono text-gray-900">
                    {credentials.username}
                  </div>
                </div>
                <div>
                  <span className="font-medium text-gray-700">Password:</span>
                  <div className="mt-1 p-2 bg-white border border-gray-300 rounded font-mono text-gray-900">
                    {credentials.password}
                  </div>
                </div>
                <p className="text-xs text-gray-600 mt-2">
                  ⚠️ Please save these credentials securely. The password will not be shown again.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCredentials(null);
                  onClose();
                }}
                className="w-full px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
              >
                I've Saved the Credentials
              </button>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-3">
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
              {loading ? 'Saving...' : (isEditing ? 'Update School' : 'Create School')}
            </button>
          </div>
        </form>

        {/* Region Form Modal */}
        {showRegionForm && (
          <RegionForm
            onClose={() => {
              setShowRegionForm(false);
            }}
            onRegionCreated={() => {
              loadRegions();
              setShowRegionForm(false);
            }}
          />
        )}
      </div>
    </div>
  );
};

export default SchoolForm;
