import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, GraduationCap } from 'lucide-react';
import { ssoAPI } from '../services/api';
import MetronomeLogo from '../images/Metronome.jpg';
import loginBg from '../images/login_bg.png';

const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Handle SSO token from URL
  useEffect(() => {
    const ssoToken = searchParams.get('sso_token');

    if (ssoToken) {
      handleSSOLogin(ssoToken);
    }
  }, [searchParams]);

  useEffect(() => {
    if (user) {
      const redirectPath = 
        user.role === 'admin' ? '/admin' 
        : user.role === 'reviewer' ? '/reviewer' 
        : user.role === 'school' ? '/school'
        : user.role === 'teacher' ? '/teacher'
        : user.role === 'regional' ? '/regional_admin_dashboard'
        : user.role === 'superintendent' ? '/superintendent/dashboard'
        : '/dashboard';
      navigate(redirectPath, { replace: true });
    }
  }, [user, navigate]);

  const handleSSOLogin = async (token: string) => {
    setLoading(true);
    setError('');

    try {
      const response = await ssoAPI.validateToken(token);
      const { token: mapToken, user: userData } = response;

      // Store token and user
      localStorage.setItem('token', mapToken);
      localStorage.setItem('user', JSON.stringify(userData));

      // Redirect to appropriate dashboard
      const redirectPath = 
        userData.role === 'admin' ? '/admin' 
        : userData.role === 'reviewer' ? '/reviewer'
        : userData.role === 'school' ? '/school'
        : userData.role === 'teacher' ? '/teacher'
        : userData.role === 'regional' ? '/regional_admin_dashboard'
        : userData.role === 'superintendent' ? '/superintendent/dashboard'
        : '/dashboard';
      window.location.href = redirectPath;
    } catch (error: any) {
      console.error('SSO login error:', error);
      setError(error.response?.data?.error || 'SSO authentication failed. Please try logging in manually.');
      setLoading(false);
      // Remove SSO params from URL
      navigate('/login', { replace: true });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Simulate network delay for UX
      await new Promise(resolve => setTimeout(resolve, 500));
      const userData: any = await login(username, password);

      // Route based on role so each user lands on the correct dashboard
      if (userData?.role === 'admin') {
        navigate('/admin', { replace: true });
      } else if (userData?.role === 'reviewer') {
        navigate('/reviewer', { replace: true });
      } else if (userData?.role === 'school') {
        navigate('/school', { replace: true });
      } else if (userData?.role === 'teacher') {
        navigate('/teacher', { replace: true });
      } else if (userData?.role === 'regional') {
        navigate('/regional_admin_dashboard', { replace: true });
      } else if (userData?.role === 'superintendent') {
        navigate('/superintendent/dashboard', { replace: true });
      } else {
        // Default: student dashboard
        navigate('/dashboard', { replace: true });
      }
    } catch (error: any) {
      console.error('Login error:', error.message);
      setError(error.response?.data?.error || error.message || 'Invalid username or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100">
      <main id="main-content" className="w-full flex">
        {/* Left Panel - Login Form */}
        <section className="w-full lg:w-1/2 flex items-center justify-center p-8 lg:p-12 bg-white" aria-label="Login form">
          <div className="w-full max-w-md">
            {/* Logo and Title Section - Centered */}
            <div className="flex flex-col items-center mb-10">
              <div className="flex items-center justify-center mb-4">
                <img
                  src={MetronomeLogo}
                  alt="Metronome"
                  className="h-16 w-auto object-contain"
                />
              </div>
              <h1 className="text-xl font-bold text-gray-900 tracking-wide uppercase">
                Assessment Portal
              </h1>
            </div>

            {/* Welcome Section */}
            <div className="text-center mb-10">
              <h2 className="text-4xl font-bold text-gray-900 mb-3">Welcome Back!</h2>
              <p className="text-gray-600 text-base">Sign in to continue your learning journey</p>
            </div>

            {/* Error Message */}
            {error && (
              <div
                className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl"
                role="alert"
                aria-live="polite"
              >
                <div className="flex items-center space-x-3">
                  <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-medium text-red-800">Login Failed</h3>
                    <p className="text-red-700 text-sm mt-1">{error}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Username Field */}
              <div>
                <label
                  htmlFor="username"
                  className="block text-base font-semibold text-gray-800 mb-3"
                >
                  Username
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-5 flex items-center pointer-events-none">
                    <GraduationCap className="h-5 w-5 text-gray-500" aria-hidden="true" />
                  </div>
                  <input
                    id="username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-12 pr-5 py-4 text-base bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500 focus:ring-opacity-30 transition-all placeholder:text-gray-500"
                    placeholder="Enter your username"
                    aria-label="Enter your username"
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-base font-semibold text-gray-800 mb-3"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-5 flex items-center pointer-events-none">
                    <svg className="h-5 w-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-12 pr-14 py-4 text-base bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500 focus:ring-opacity-30 transition-all placeholder:text-gray-500"
                    placeholder="Enter your password"
                    aria-label="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 px-5 flex items-center text-gray-500 hover:text-gray-700 transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {/* Sign In Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-yellow-400 to-orange-500 hover:from-yellow-500 hover:to-orange-600 text-gray-900 py-4 px-6 rounded-xl font-semibold text-base shadow-lg shadow-orange-200 focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <span className="sr-only">Signing in...</span>
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-gray-900 border-t-transparent" aria-hidden="true"></div>
                  </>
                ) : (
                  <>
                    Sign In
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </>
                )}
              </button>
            </form>
          </div>
        </section>

        {/* Right Panel - Decorative Background */}
        <aside className="hidden lg:flex lg:w-1/2 relative overflow-hidden" aria-label="Decorative background">
          {/* Background Image - Login Background */}
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat"
            style={{
              backgroundImage: `url(${loginBg})`,
              filter: 'brightness(0.6)'
            }}
            aria-hidden="true"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-blue-900/30 to-purple-900/30" aria-hidden="true" />

          {/* Feature Content */}
          <div className="relative w-full h-full p-12 flex flex-col justify-center">
            {/* Header */}
            <div className="mb-10">
              <h2 className="text-4xl font-bold text-white mb-4 leading-tight">
                Empowering Education<br />Through Smart Assessment
              </h2>
              <p className="text-white/80 text-lg">
                Track progress, analyze performance, and make data-driven decisions to enhance learning outcomes.
              </p>
            </div>

            {/* Feature Cards */}
            <div className="space-y-4 max-w-md mx-auto">
              {/* Standard Assessment Card */}
              <article className="bg-white/20 backdrop-blur-md rounded-2xl p-5 shadow-xl border border-white/30">
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-white/30 rounded-xl flex-shrink-0 backdrop-blur-sm">
                    <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-semibold text-white text-base mb-1">Standard Assessment</h3>
                    <p className="text-white/80 text-sm">Pre-selected questions from the question bank. All students receive the same set of questions in a fixed or random order with consistent evaluation criteria.</p>
                  </div>
                </div>
              </article>

              {/* Adaptive Assessment Card */}
              <article className="bg-white/20 backdrop-blur-md rounded-2xl p-5 shadow-xl border border-white/30">
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-white/30 rounded-xl flex-shrink-0 backdrop-blur-sm">
                    <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-semibold text-white text-base mb-1">Adaptive Assessment</h3>
                    <p className="text-white/80 text-sm">Dynamic question selection that adjusts difficulty automatically based on student responses, personalizing the assessment experience.</p>
                  </div>
                </div>
              </article>

              {/* AI Assessment & Analysis Card */}
              <article className="bg-white/20 backdrop-blur-md rounded-2xl p-5 shadow-xl border border-white/30">
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-white/30 rounded-xl flex-shrink-0 backdrop-blur-sm">
                    <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-semibold text-white text-base mb-1">AI Assessment & Analysis</h3>
                    <p className="text-white/80 text-sm">AI-powered question generation, automated grading for essays and short answers, plus detailed performance analysis and competency recommendations.</p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
};

export default LoginPage;