import React, { useState } from 'react';
import { Upload, Download, CheckCircle, X, AlertCircle, Loader2, FileText } from 'lucide-react';

interface SchoolCSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete: () => void;
}

interface CSVRow {
  name: string;
  schoolType?: string;
  address?: string;
  contactEmail?: string;
  contactPhone?: string;
  region?: string;
  username?: string;
  password?: string;
}

interface ImportResult {
  success: number;
  failed: number;
  errors: Array<{ row: number; error: string }>;
  credentials?: Array<{ adminId: number; schoolId: number; username: string; password: string }>;
}

const SchoolCSVImportModal: React.FC<SchoolCSVImportModalProps> = ({ isOpen, onClose, onImportComplete }) => {
  const [step, setStep] = useState<'upload' | 'preview' | 'importing' | 'results'>('upload');
  const [csvData, setCsvData] = useState<CSVRow[]>([]);
  const [importResults, setImportResults] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string>('');

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
      setError('Please select a valid CSV file');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const csvText = e.target?.result as string;
        const rows = csvText.split('\n').filter(row => row.trim());
        
        if (rows.length < 2) {
          setError('CSV file must have at least a header row and one data row');
          return;
        }

        // Function to parse CSV line with proper quote handling
        const parseCSVLine = (line: string): string[] => {
          const result: string[] = [];
          let current = '';
          let inQuotes = false;
          
          for (let i = 0; i < line.length; i++) {
            const char = line[i];
            
            if (char === '"') {
              if (inQuotes && line[i + 1] === '"') {
                // Escaped quote
                current += '"';
                i++; // Skip next quote
              } else {
                // Toggle quote state
                inQuotes = !inQuotes;
              }
            } else if (char === ',' && !inQuotes) {
              // End of field
              result.push(current.trim());
              current = '';
            } else {
              current += char;
            }
          }
          
          // Add the last field
          result.push(current.trim());
          return result;
        };

        const header = parseCSVLine(rows[0]).map(h => h.trim().toLowerCase());
        
        // Check for required columns
        const requiredColumns = ['name'];
        const missingColumns = requiredColumns.filter(col => !header.includes(col));
        
        if (missingColumns.length > 0) {
          setError(`Missing required columns: ${missingColumns.join(', ')}`);
          return;
        }

        // Parse data rows
        const data: CSVRow[] = [];
        for (let i = 1; i < rows.length; i++) {
          const values = parseCSVLine(rows[i]);
          if (values.length >= 1) {
            const nameIndex = header.indexOf('name');
            const schoolTypeIndex = header.indexOf('school type') >= 0 ? header.indexOf('school type') : header.indexOf('schooltype');
            const addressIndex = header.indexOf('address');
            const contactEmailIndex = header.indexOf('contact email') >= 0 ? header.indexOf('contact email') : header.indexOf('contactemail');
            const contactPhoneIndex = header.indexOf('contact phone') >= 0 ? header.indexOf('contact phone') : header.indexOf('contactphone');
            const regionIndex = header.indexOf('region');
            const usernameIndex = header.indexOf('username');
            const passwordIndex = header.indexOf('password');

            const name = values[nameIndex]?.trim() || '';
            if (!name) {
              continue; // Skip empty rows
            }

            data.push({
              name,
              schoolType: schoolTypeIndex >= 0 ? (values[schoolTypeIndex]?.trim() || '') : '',
              address: addressIndex >= 0 ? (values[addressIndex]?.trim() || '') : '',
              contactEmail: contactEmailIndex >= 0 ? (values[contactEmailIndex]?.trim() || '') : '',
              contactPhone: contactPhoneIndex >= 0 ? (values[contactPhoneIndex]?.trim() || '') : '',
              region: regionIndex >= 0 ? (values[regionIndex]?.trim() || '') : '',
              username: usernameIndex >= 0 ? (values[usernameIndex]?.trim() || '') : '',
              password: passwordIndex >= 0 ? (values[passwordIndex]?.trim() || '') : ''
            });
          }
        }

        if (data.length === 0) {
          setError('No valid data rows found in CSV file');
          return;
        }

        setCsvData(data);
        setError('');
        setStep('preview');
      } catch (err) {
        setError('Error parsing CSV file. Please check the file format.');
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setStep('importing');
    setError('');

    try {
      const { schoolsAPI } = await import('../services/api');
      const result = await schoolsAPI.importFromCSV(csvData);
      
      // Store passwords in localStorage if credentials are returned
      if (result.credentials && Array.isArray(result.credentials)) {
        const stored = JSON.parse(localStorage.getItem('school_admin_passwords') || '{}');
        result.credentials.forEach((cred: { adminId: number; password: string }) => {
          if (cred.adminId && cred.password) {
            stored[cred.adminId] = cred.password;
          }
        });
        localStorage.setItem('school_admin_passwords', JSON.stringify(stored));
      }
      
      setImportResults(result);
      setStep('results');
      onImportComplete();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to import schools');
      setStep('preview');
    }
  };

  const downloadTemplate = () => {
    const headers = ['name', 'school type', 'address', 'contact email', 'contact phone', 'region', 'username', 'password'];
    const sampleData = [
      ['Ajyal International School', 'International', 'Prince Naif Rd, Al Madinah', 'info@ajyalschool.edu.sa', '+966 54 899 0419', 'Al Madinah', 'school_ajyal_international', 'SecurePass123!'],
      ['Al-Faisaliah Islamic School', 'National & International', 'Al Rehab Dist, Jeddah', 'info@alfaisaliah.edu.sa', '+966 12 345 6789', 'Jeddah', 'school_alfaisaliah_islamic', 'SecurePass456!'],
      ['Green Hills School', 'National', 'Al-Rayyan Dist, Jeddah', 'info@greenhills.edu.sa', '+966 12 606 5282', 'Jeddah', 'school_green_hills', 'SecurePass789!']
    ];
    
    const csvContent = [
      headers.join(','),
      ...sampleData.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'schools_import_template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleClose = () => {
    setStep('upload');
    setCsvData([]);
    setImportResults(null);
    setError('');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 overflow-y-auto py-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-4xl mx-4 my-auto max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">Import Schools from CSV</h2>
          <button
            onClick={handleClose}
            className="text-gray-500 hover:text-gray-700"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700">
            <AlertCircle className="h-5 w-5" />
            {error}
          </div>
        )}

        {step === 'upload' && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <h3 className="font-semibold text-blue-900 mb-2">Instructions:</h3>
              <ul className="list-disc list-inside text-sm text-blue-800 space-y-1">
                <li>Download the sample CSV template to see the required format</li>
                <li>Required column: <strong>name</strong></li>
                <li>Optional columns: school type, address, contact email, contact phone, region, username, password</li>
                <li>If username/password are not provided, they will be auto-generated</li>
                <li>CSV file must have a header row</li>
              </ul>
            </div>

            <div className="flex gap-3">
              <button
                onClick={downloadTemplate}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 flex items-center gap-2"
              >
                <Download className="h-4 w-4" />
                Download Sample CSV
              </button>
            </div>

            <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
              <Upload className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600 mb-4">Upload your CSV file</p>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="hidden"
                id="csv-upload"
              />
              <label
                htmlFor="csv-upload"
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer inline-flex items-center gap-2"
              >
                <FileText className="h-4 w-4" />
                Choose CSV File
              </label>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-green-800">
                <strong>{csvData.length}</strong> schools found in CSV file. Review the data below before importing.
              </p>
            </div>

            <div className="overflow-x-auto max-h-96 border border-gray-200 rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">Name</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">School Type</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">Address</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">Email</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">Phone</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-700">Region</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {csvData.slice(0, 10).map((row, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      <td className="px-4 py-2">{row.name}</td>
                      <td className="px-4 py-2">{row.schoolType || '-'}</td>
                      <td className="px-4 py-2">{row.address || '-'}</td>
                      <td className="px-4 py-2">{row.contactEmail || '-'}</td>
                      <td className="px-4 py-2">{row.contactPhone || '-'}</td>
                      <td className="px-4 py-2">{row.region || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {csvData.length > 10 && (
              <p className="text-sm text-gray-500">Showing first 10 rows. Total: {csvData.length} schools</p>
            )}

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setStep('upload')}
                className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleImport}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
              >
                <Upload className="h-4 w-4" />
                Import {csvData.length} Schools
              </button>
            </div>
          </div>
        )}

        {step === 'importing' && (
          <div className="text-center py-8">
            <Loader2 className="h-12 w-12 text-blue-600 animate-spin mx-auto mb-4" />
            <p className="text-gray-600">Importing schools...</p>
          </div>
        )}

        {step === 'results' && importResults && (
          <div className="space-y-4">
            <div className={`p-4 rounded-lg ${importResults.failed === 0 ? 'bg-green-50 border border-green-200' : 'bg-yellow-50 border border-yellow-200'}`}>
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className={`h-5 w-5 ${importResults.failed === 0 ? 'text-green-600' : 'text-yellow-600'}`} />
                <h3 className="font-semibold">
                  Import Complete
                </h3>
              </div>
              <p className="text-sm">
                <strong>{importResults.success}</strong> schools imported successfully.
                {importResults.failed > 0 && (
                  <span className="ml-2"><strong>{importResults.failed}</strong> schools failed to import.</span>
                )}
              </p>
            </div>

            {importResults.errors.length > 0 && (
              <div className="border border-red-200 rounded-lg p-4 max-h-64 overflow-y-auto">
                <h4 className="font-semibold text-red-700 mb-2">Errors:</h4>
                <ul className="space-y-1">
                  {importResults.errors.map((err, index) => (
                    <li key={index} className="text-sm text-red-600">
                      Row {err.row}: {err.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end">
              <button
                onClick={handleClose}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SchoolCSVImportModal;
