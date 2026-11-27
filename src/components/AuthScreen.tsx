import React, { useState } from 'react';
import { ShieldCheck, HeartPulse, ArrowRight, UserCheck, Stethoscope, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const AuthScreen: React.FC = () => {
  const { login, demoLogin, register, loading, error } = useAuth();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('ananya@pulseora.in');
  const [password, setPassword] = useState('pulseora-demo');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [role, setRole] = useState<'patient' | 'caregiver' | 'doctor'>('patient');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') {
      await login(email, password);
    } else {
      await register({ name, email, password, role, city });
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F1A1C] flex flex-col justify-between px-4 py-8 sm:px-8">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-[#721B2E] text-[#FAF7F2] flex items-center justify-center">
            <HeartPulse className="w-5 h-5" />
          </div>
          <span className="font-display text-2xl font-semibold tracking-tight text-[#721B2E]">PULSEORA</span>
        </div>
        <span className="text-xs text-[#6B5E62]">Listen to Your Health · Detect Early · Respond Smarter</span>
      </div>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-7 bg-white border border-[#E6DDD0] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#1D6F72] tracking-wide">
              Preventive Healthcare · WomenCare · SHAKTI Safety
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#1F1A1C] leading-tight">
              Calm, multilingual preventive care and routine-aware safety.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[#574B4F]">
              Built for Indian families with 14-day personal baseline monitoring, deterministic early health warnings,
              privacy-first CycleSense tracking, SHAKTI Safe Passage, and natural English, ಕನ್ನಡ, हिन्दी, and ತುಳು guidance.
            </p>

            <div className="mt-8 border-t border-[#E6DDD0] pt-6">
              <p className="text-xs font-semibold text-[#6B5E62] mb-3">
                One-Click Demo Profiles (Role-Based Access Control)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void demoLogin('ananya@pulseora.in')}
                  disabled={loading}
                  className="text-left p-3.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#721B2E] transition-colors flex items-start gap-3"
                >
                  <UserCheck className="w-5 h-5 text-[#721B2E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1A1C]">Ananya Rao</div>
                    <div className="text-xs text-[#6B5E62]">Patient · Full health, WomenCare & SHAKTI</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void demoLogin('meera@pulseora.in')}
                  disabled={loading}
                  className="text-left p-3.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#1D6F72] transition-colors flex items-start gap-3"
                >
                  <Users className="w-5 h-5 text-[#1D6F72] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1A1C]">Meera Rao</div>
                    <div className="text-xs text-[#6B5E62]">Caregiver · Consented alerts & SOS view</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void demoLogin('kavitha@pulseora.in')}
                  disabled={loading}
                  className="text-left p-3.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#1E5B8C] transition-colors flex items-start gap-3"
                >
                  <Stethoscope className="w-5 h-5 text-[#1E5B8C] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1A1C]">Dr. Kavitha Nair</div>
                    <div className="text-xs text-[#6B5E62]">Doctor · Clinical trends & alert review</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void demoLogin('rohan@pulseora.in')}
                  disabled={loading}
                  className="text-left p-3.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#721B2E] transition-colors flex items-start gap-3"
                >
                  <ShieldCheck className="w-5 h-5 text-[#574B4F] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1A1C]">Rohan Verma</div>
                    <div className="text-xs text-[#6B5E62]">Separate Patient · Isolated private data</div>
                  </div>
                </button>
              </div>
            </div>
          </div>

          <p className="mt-6 text-xs text-[#6B5E62] border-t border-[#E6DDD0] pt-4">
            Early-warning support tool only — not a medical diagnosis. Menstrual health and location data stay private by default.
          </p>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E6DDD0] rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 bg-[#F2ECE1] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'signin' ? 'bg-white text-[#721B2E] shadow-xs' : 'text-[#574B4F] hover:text-[#1F1A1C]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'register' ? 'bg-white text-[#721B2E] shadow-xs' : 'text-[#574B4F] hover:text-[#1F1A1C]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#574B4F] mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Priya Sharma"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#721B2E]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-role" className="block text-xs font-medium text-[#574B4F] mb-1">
                      Account Role
                    </label>
                    <select
                      id="auth-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as 'patient' | 'caregiver' | 'doctor')}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#721B2E]"
                    >
                      <option value="patient">Patient</option>
                      <option value="caregiver">Caregiver</option>
                      <option value="doctor">Doctor</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="auth-city" className="block text-xs font-medium text-[#574B4F] mb-1">
                      City
                    </label>
                    <input
                      id="auth-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#721B2E]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#574B4F] mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#721B2E]"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#574B4F] mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#721B2E]"
              />
              {mode === 'signin' && (
                <p className="mt-1 text-[11px] text-[#6B5E62]">
                  Demo password: <span className="font-mono">pulseora-demo</span>
                </p>
              )}
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-[#721B2E] hover:bg-[#5A1423] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{loading ? 'Signing in...' : mode === 'signin' ? 'Sign In to PULSEORA' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-[#6B5E62]">
        PULSEORA Healthcare Ecosystem · Privacy-first in-memory session security · India 112 Emergency Ready
      </footer>
    </div>
  );
};
