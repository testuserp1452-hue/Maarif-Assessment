import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, User, ClipboardCheck } from 'lucide-react';
import MetronomeLogo from '../images/Metronome.jpg';

const Navigation: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (!user) return null;

  const isReviewer = user.role === 'reviewer' || user.role === 'admin';
  const isReviewerPage = location.pathname.startsWith('/reviewer');

  return (
    <nav className="bg-white shadow-sm border-b-2 border-yellow-400 fixed top-0 left-0 right-0 z-50">
      <div className="w-full px-6">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-4">
            <div 
              onClick={() => {
                if (user?.role === 'admin') {
                  navigate('/admin', { state: { activeTab: 'dashboard' } });
                } else if (user?.role === 'reviewer') {
                  navigate('/reviewer');
                } else if (user?.role === 'regional') {
                  navigate('/regional_admin_dashboard');
                } else if (user?.role === 'superintendent') {
                  navigate('/superintendent/dashboard');
                } else if (user?.role === 'school') {
                  navigate('/school');
                } else if (user?.role === 'teacher') {
                  navigate('/teacher?tab=overview');
                } else {
                  // default student
                  navigate('/dashboard');
                }
              }}
              className="flex items-center space-x-3 cursor-pointer hover:opacity-80 transition-opacity"
            >
              <img 
                src={MetronomeLogo} 
                alt="Metronome Logo" 
                width={120}
                height={40}
                className="h-10 w-auto object-contain"
              />
              <h1 className="text-xl font-bold text-gray-900">Assessment Portal</h1>
            </div>

            {/* Reviewer Navigation Link */}
            {isReviewer && (
              <button
                onClick={() => navigate('/reviewer')}
                className={`ml-6 flex items-center space-x-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isReviewerPage
                    ? 'bg-blue-100 text-blue-700 border border-blue-300'
                    : 'text-gray-600 hover:text-blue-600 hover:bg-blue-50'
                }`}
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>Review Questions</span>
              </button>
            )}

            {/* Admin Submissions Management Link */}
            {/* {user?.role === 'admin' && (
              <button
                onClick={() => navigate('/admin/grading')}
                className={`ml-6 flex items-center space-x-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  location.pathname.startsWith('/admin/grading')
                    ? 'bg-green-100 text-green-700 border border-green-300'
                    : 'text-gray-600 hover:text-green-600 hover:bg-green-50'
                }`}
              >
                <Edit3 className="h-4 w-4" />
                <span>Manage Submissions</span>
              </button>
            )} */}
          </div>

          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 px-3 py-1 bg-yellow-50 rounded-lg border border-yellow-200">
              <User className="h-4 w-4 text-yellow-600" />
              <span className="text-yellow-700 font-medium text-sm">
                {user.firstName && user.lastName 
                  ? `${user.firstName} ${user.lastName}` 
                  : user.username}
                {user.school?.name && (
                  <span className="text-yellow-600 font-normal"> · {user.school.name}</span>
                )}
              </span>
              <span className="text-yellow-600 text-xs capitalize">({user.role})</span>
            </div>
            <button
              onClick={logout}
              className="flex items-center space-x-2 px-4 py-2 text-gray-700 hover:text-pink-600 hover:bg-pink-50 rounded-lg transition-all duration-200 border border-gray-200 hover:border-pink-200"
            >
              <LogOut className="h-4 w-4" />
              <span className="text-sm font-medium">Logout</span>
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navigation;