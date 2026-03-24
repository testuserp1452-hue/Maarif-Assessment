import React, { useState, useEffect } from 'react';
import { Region, School, SchoolType } from '../types';
import { schoolsAPI, schoolTypesAPI, locationAPI, regionsAPI } from '../services/api';
import SchoolTypeForm from './SchoolTypeForm';
import RegionForm from './RegionForm';
import { RefreshCw, Eye, EyeOff, CheckCircle, X } from 'lucide-react';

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
    country: '',
    state: '',
    city: '',
    contact_email: '',
    contact_phone: ''
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const [showSuccessMessage, setShowSuccessMessage] = useState(false);
  const [schoolTypes, setSchoolTypes] = useState<SchoolType[]>([]);
  const [selectedSchoolTypeId, setSelectedSchoolTypeId] = useState<number | null>(null);
  const [showSchoolTypeForm, setShowSchoolTypeForm] = useState(false);
  const [showRegionForm, setShowRegionForm] = useState(false);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | ''>('');

  const [countries, setCountries] = useState<Array<{ code: string; name: string }>>([]);
  const [states, setStates] = useState<Array<{ code: string; name: string }>>([]);
  const [cities, setCities] = useState<Array<{ name: string }>>([]);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('');
  const [selectedStateCode, setSelectedStateCode] = useState<string>('');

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

  // Load country list on component mount
  useEffect(() => {
    (async () => {
      try {
        const list = await locationAPI.getCountries();
        setCountries(list || []);
      } catch (err) {
        console.error('Error loading countries:', err);
      }
    })();
  }, []);

  useEffect(() => {
    loadSchoolTypes();
    loadRegions();
  }, [refreshTrigger, showSchoolTypeForm]);

  const loadSchoolTypes = async () => {
    try {
      const response = await schoolTypesAPI.getAll();
      setSchoolTypes(response.schoolTypes || []);
    } catch (err) {
      console.error('Error loading school types:', err);
    }
  };

  const loadRegions = async () => {
    try {
      const response = await regionsAPI.getAll();
      setRegions(response.regions || []);
    } catch (err) {
      console.error('Error loading regions:', err);
    }
  };

  // Load states when country changes
  useEffect(() => {
    (async () => {
      try {
        if (!selectedCountryCode) {
          setStates([]);
          setCities([]);
          return;
        }

        const list = await locationAPI.getStates(selectedCountryCode);
        setStates(list || []);
        setCities([]);
      } catch (err) {
        console.error('Error loading states:', err);
        setStates([]);
        setCities([]);
      }
    })();
  }, [selectedCountryCode]);

  // Load cities when state changes
  useEffect(() => {
    (async () => {
      try {
        if (!selectedStateCode) {
          setCities([]);
          return;
        }

        // Use composite state_code (countryCode:stateCode) to keep cities correct for the selected country.
        const compositeStateCode = selectedCountryCode
          ? `${selectedCountryCode}:${selectedStateCode}`
          : selectedStateCode;
        const list = await locationAPI.getCities(compositeStateCode);
        setCities((list || []).map((c) => ({ name: c.name })));
      } catch (err) {
        console.error('Error loading cities:', err);
        setCities([]);
      }
    })();
  }, [selectedStateCode]);

  useEffect(() => {
    if (school) {
      setFormData({
        name: school.name || '',
        address: school.address || '',
        country: school.country || '',
        state: school.state || '',
        city: school.city || '',
        contact_email: school.contact_email || '',
        contact_phone: school.contact_phone || ''
      });
      setSelectedSchoolTypeId(school.school_type_id ?? null);
      setUsername((school as { username?: string }).username || '');
      setPassword('');
      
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
        schoolsAPI.getById(school.id).then((full) => {
          const u = (full as School & { username?: string }).username;
          if (u) setUsername(u);
        }).catch(() => {});
        if (school.regions && school.regions.length > 0) {
          setSelectedRegionId(school.regions[0].id);
        } else {
          regionsAPI.getBySchool(school.id).then((data) => {
            const list = data.regions || [];
            setSelectedRegionId(list[0]?.id ?? '');
          }).catch(() => setSelectedRegionId(''));
        }
      }
    } else {
      // Reset for new school
      setSelectedRegionId('');
      setCountryCode('+1');
      setPhoneNumber('');

      setSelectedCountryCode('');
      setSelectedStateCode('');
      setStates([]);
      setCities([]);
      setFormData((prev) => ({
        ...prev,
        country: '',
        state: '',
        city: '',
      }));
    }
  }, [school]);

  // When editing: map saved country/state names to dropdown codes.
  useEffect(() => {
    if (!school) return;
    if (!countries.length) return;
    const targetCountry = String(school.country || '').trim().toLowerCase();
    if (!targetCountry) return;

    const found = countries.find((c) => String(c.name || '').trim().toLowerCase() === targetCountry);
    if (found?.code) setSelectedCountryCode(found.code);
  }, [school, countries]);

  useEffect(() => {
    if (!school) return;
    if (!states.length) return;
    const targetState = String(school.state || '').trim().toLowerCase();
    if (!targetState) return;

    const found = states.find((s) => String(s.name || '').trim().toLowerCase() === targetState);
    if (found?.code) setSelectedStateCode(found.code);
  }, [school, states]);

  useEffect(() => {
    if (!school) return;
    if (!cities.length) return;
    const targetCity = String(school.city || '').trim().toLowerCase();
    if (!targetCity) return;

    const found = cities.find((c) => String(c.name || '').trim().toLowerCase() === targetCity);
    if (found?.name) {
      setFormData((prev) => ({ ...prev, city: found.name }));
    }
  }, [school, cities]);

  const handleCountryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    const countryName = countries.find((c) => c.code === code)?.name || '';
    setSelectedCountryCode(code);
    setSelectedStateCode('');
    setStates([]);
    setCities([]);
    setFormData((prev) => ({ ...prev, country: countryName, state: '', city: '' }));
  };

  const handleStateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    const stateName = states.find((s) => s.code === code)?.name || '';
    setSelectedStateCode(code);
    setCities([]);
    setFormData((prev) => ({ ...prev, state: stateName, city: '' }));
  };

  const handleCityChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const name = e.target.value;
    setFormData((prev) => ({ ...prev, city: name }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setShowSuccessMessage(false);
    setCredentials(null);

    try {
      if (isEditing && school) {
        const updateData: any = { ...formData, school_type_id: selectedSchoolTypeId ?? undefined };
        if (username.trim()) updateData.username = username.trim();
        if (password) updateData.password = password;
        const updateResponse = await schoolsAPI.update(school.id, updateData);
        await regionsAPI.assignToSchool(
          school.id,
          selectedRegionId !== '' ? [Number(selectedRegionId)] : []
        );
        onSchoolUpdated();
        if (updateResponse?.credentials) {
          setCredentials(updateResponse.credentials);
        } else {
          onClose();
        }
      } else {
        // Include username, password, and location hierarchy in the request
        const createData: any = {
          ...formData,
          school_type_id: selectedSchoolTypeId ?? undefined,
          username,
          password,
        };
        if (selectedRegionId !== '') {
          createData.regionIds = [Number(selectedRegionId)];
        }
        const response = await schoolsAPI.create(createData);
        
        // Show success message immediately - this should always appear
        setShowSuccessMessage(true);
        
        // Call onSchoolCreated after a brief delay to ensure UI updates
        setTimeout(() => {
          onSchoolCreated();
        }, 50);
        
        // Scroll to top of modal to show success message immediately
        setTimeout(() => {
          const modal = document.querySelector('.bg-white.rounded-lg.p-6');
          if (modal) {
            modal.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }, 100);
        
        // If credentials are returned, show them as well (success message stays visible)
        if (response.credentials) {
          setCredentials(response.credentials);
          // Keep success message visible along with credentials - don't auto-close
        } else {
          // Auto-close after showing success message for 3 seconds
          setTimeout(() => {
            setShowSuccessMessage(false);
            onClose();
          }, 3000);
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save school');
      setShowSuccessMessage(false);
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

        {/* Success Message Popup */}
        {showSuccessMessage && (
          <div className="mb-4 p-4 bg-green-50 border-2 border-green-400 rounded-lg flex items-center justify-between shadow-lg relative z-10">
            <div className="flex items-center gap-3">
              <CheckCircle className="h-6 w-6 text-green-600 flex-shrink-0" />
              <div>
                <p className="text-green-800 font-bold text-lg">School Created Successfully!</p>
                <p className="text-sm text-green-700">The school has been added to the system.</p>
              </div>
            </div>
            <button
              onClick={() => setShowSuccessMessage(false)}
              className="text-green-600 hover:text-green-800 transition-colors"
              title="Dismiss"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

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
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="school_type" className="block text-sm font-medium text-gray-700">
                  School Type *
                </label>
                <button
                  type="button"
                  onClick={() => setShowSchoolTypeForm(true)}
                  className="text-sm text-blue-600 hover:text-blue-800 font-medium"
                >
                  + Add School Type
                </button>
              </div>
              <select
                id="school_type"
                value={selectedSchoolTypeId != null ? String(selectedSchoolTypeId) : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  setSelectedSchoolTypeId(v ? parseInt(v, 10) : null);
                }}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select school type</option>
                {schoolTypes.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Second Row: Country / State / City */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="country" className="block text-sm font-medium text-gray-700 mb-1">
                Country *
              </label>
              <select
                id="country"
                value={selectedCountryCode}
                onChange={handleCountryChange}
                required={!isEditing}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select country</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="state" className="block text-sm font-medium text-gray-700 mb-1">
                State *
              </label>
              <select
                id="state"
                value={selectedStateCode}
                onChange={handleStateChange}
                required={!isEditing}
                disabled={!selectedCountryCode}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
              >
                <option value="">Select state</option>
                {states.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="city" className="block text-sm font-medium text-gray-700 mb-1">
                City *
              </label>
              <select
                id="city"
                value={formData.city}
                onChange={handleCityChange}
                required={!isEditing}
                disabled={!selectedStateCode}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
              >
                <option value="">Select city</option>
                {cities.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Third Row: Address (full width) */}
          <div>
            <label htmlFor="address" className="block text-sm font-medium text-gray-700 mb-1">
              Actual Address
            </label>
            <textarea
              id="address"
              name="address"
              value={formData.address}
              onChange={handleChange}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter school address (street, building, etc.)"
              required={!isEditing}
            />
          </div>

          {/* Fourth Row: Contact Email and Contact Phone */}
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




          {/* Region: below contact email/phone, before login credentials */}
          <div className="border-t border-gray-200 pt-3 mt-2">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="region" className="block text-sm font-medium text-gray-700">
                Region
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
              id="region"
              value={selectedRegionId === '' ? '' : String(selectedRegionId)}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedRegionId(v ? parseInt(v, 10) : '');
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Select region</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* School Login Credentials - show for both create and edit */}
          <div className="border-t pt-3 mt-3">
            <h3 className="text-sm font-semibold text-gray-700 mb-2">School Login Credentials</h3>
            <p className="text-xs text-gray-500 mb-2">
              {isEditing ? 'Set or update school login. Leave password blank to keep existing.' : 'Required for new schools.'}
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-1">
                  Username {!isEditing && '*'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    id="username"
                    name="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required={!isEditing}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                    placeholder={isEditing ? 'Current or new username' : 'Auto-generated from school name'}
                  />
                  {formData.name && (
                    <button
                      type="button"
                      onClick={() => setUsername(generateUsername(formData.name))}
                      className="px-3 py-2 text-sm text-blue-600 border border-blue-300 rounded-md hover:bg-blue-50 flex items-center justify-center"
                      title="Regenerate from school name"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1">{isEditing ? 'Leave blank to keep current username' : 'Auto-generated from school name (editable)'}</p>
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                  Password {!isEditing && '*'}
                </label>
                <div className="flex gap-2">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required={!isEditing}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                    placeholder={isEditing ? 'Leave blank to keep current' : 'Auto-generated secure password'}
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
                <p className="text-xs text-gray-500 mt-1">{isEditing ? 'Fill only to set or change password' : 'Auto-generated secure password (editable)'}</p>
              </div>
            </div>
          </div>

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
            onClose={() => setShowRegionForm(false)}
            onRegionCreated={() => {
              loadRegions();
              setShowRegionForm(false);
            }}
          />
        )}

        {/* School Type Form Modal */}
        {showSchoolTypeForm && (
          <SchoolTypeForm
            onClose={() => setShowSchoolTypeForm(false)}
            onSchoolTypeCreated={(newType) => {
              loadSchoolTypes();
              if (newType) setSelectedSchoolTypeId(newType.id);
              setShowSchoolTypeForm(false);
            }}
          />
        )}
      </div>
    </div>
  );
};

export default SchoolForm;
