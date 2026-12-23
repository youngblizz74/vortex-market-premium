import React, { useState } from 'react';
import {
  ArrowLeft,
  UserPlus,
  Mail,
  MessageCircle,
  Send,
  Check,
  Shield,
  Sparkles,
  Lock,
  Phone,
  User,
  Zap,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { UserPrivate } from '../../types/marketplace';

interface UserManagerModalProps {
  open: boolean;
  onClose: () => void;
  onAddUser: (userData: {
    username: string;
    email: string;
    phone: string;
    password?: string;
    role?: string;
  }) => Promise<void>;
}

export function UserManagerModal({ open, onClose, onAddUser }: UserManagerModalProps) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+255 ');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'user' | 'developer' | 'admin'>('user');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent, inviteMode: 'direct' | 'whatsapp' | 'email') => {
    e.preventDefault();
    setErrorMsg('');
    if (username.trim().length < 2) {
      setErrorMsg('Tafadhali weka jina la mtumiaji lenye angalau herufi 2.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Tafadhali weka barua pepe (email) sahihi.');
      return;
    }
    if (password.trim().length < 6) {
      setErrorMsg('Nenosiri (password) lazima liwe na angalau herufi au namba 6 ili mtumiaji aweze ku-login.');
      return;
    }
    setSubmitting(true);
    try {
      await onAddUser({ username: username.trim(), email: email.trim(), phone: phone.trim(), password: password.trim(), role });
      if (inviteMode === 'whatsapp' && phone) {
        const url = `https://wa.me/${phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
          `Hello ${username}, you have been invited to Vortex Premium Market! Your ${role} account has been created.`
        )}`;
        window.open(url, '_blank');
      } else if (inviteMode === 'email') {
        const url = `mailto:${email}?subject=${encodeURIComponent(
          'Invitation to Vortex Premium Market'
        )}&body=${encodeURIComponent(
          `Hi ${username},\n\nYou have been invited to join Vortex Premium Market as a ${role}!\n\nBest regards,\nVortex Super Admin Team`
        )}`;
        window.open(url, '_blank');
      }
      setUsername('');
      setEmail('');
      setPhone('+255 ');
      setPassword('');
      setRole('user');
      setSuccessMsg('Mtumiaji ameongezwa kikamilifu kwenye database ya mfumo!');
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1200);
    } catch (err) {
      console.error(err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kuongeza mtumiaji. Jaribu tena.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Top Enterprise Full-Page Navigation Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400" />
              <span>Back to Users</span>
            </button>
            <div className="h-4 w-px bg-white/15 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-sm sm:text-base truncate">User Manager</span>
            </div>
          </div>

          <div className="hidden sm:block text-xs text-[#9CA3AF] whitespace-nowrap">
            Account Provisioning
          </div>
        </div>
      </header>

      {/* Main Full Page Canvas */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-8 space-y-6">
        <div className="p-6 sm:p-8 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-2xl">
          <div className="flex items-center gap-4 border-b border-white/10 pb-5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <UserPlus className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Create New User Account or Send Invite</h1>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Ongeza mtumiaji mpya moja kwa moja au tuma mwaliko kwa WhatsApp na Barua Pepe (Email)
              </p>
            </div>
          </div>

          {successMsg ? (
            <div className="p-6 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-center text-sm font-semibold flex items-center justify-center gap-2">
              <Check className="w-5 h-5" />
              {successMsg}
            </div>
          ) : (
            <form className="space-y-6">
              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 text-xs font-medium">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-white mb-1.5 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-emerald-400" />
                    Username (Jina la Mtumiaji)
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. youngblizz"
                    className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-white mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-400" />
                    Email Address (Barua Pepe)
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@example.com"
                    className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-white mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-amber-400" />
                    Phone Number (Namba ya Simu yenye Country Code)
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+255 700 000 000"
                    className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-white mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-purple-400" />
                    Initial Password (Nenosiri la Awali)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Angalau herufi/namba 6"
                      className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Role Assignment */}
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-2">
                <label className="block text-xs font-semibold text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  Assign Role (Idhini ya Akaunti)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { id: 'user', label: 'Standard Member', desc: 'Can browse & download' },
                    { id: 'developer', label: 'Seller / Developer', desc: 'Can upload & sell APKs' },
                    { id: 'admin', label: 'Super Administrator', desc: 'Full console privileges' },
                  ].map(({ id, label, desc }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRole(id as any)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        role === id
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-black/30 border-white/5 text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      <p className="text-xs font-bold text-white">{label}</p>
                      <p className="text-[10px] text-[#9CA3AF] mt-0.5">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={(e) => handleSubmit(e, 'direct')}
                  className="px-5 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-lg"
                >
                  <UserPlus className="w-4 h-4" />
                  Add User Directly
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={(e) => handleSubmit(e, 'whatsapp')}
                  className="px-5 py-3.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  Invite via WhatsApp
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={(e) => handleSubmit(e, 'email')}
                  className="px-5 py-3.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <Mail className="w-4 h-4 text-amber-400" />
                  Invite via Email
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
