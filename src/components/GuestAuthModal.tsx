import { FormEvent, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Lock, Mail, Phone, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import { GuestAccount } from '../types/stay';
import { sanitizeUiAuthError } from '../lib/authErrors';
import { loginGuestAccount, registerGuestAccount } from '../lib/guestApi';
import { useBodyScrollLock } from '../utils/scrollLock';
import { GoogleLogo } from './GoogleLogo';

interface GuestAuthModalProps {
  isOpen: boolean;
  contextMessage?: string;
  onClose: () => void;
  onEmailAuthSuccess: (guest: GuestAccount, token: string) => void;
  onGoogleSignIn: () => Promise<void>;
}

export function GuestAuthModal({
  isOpen,
  contextMessage,
  onClose,
  onEmailAuthSuccess,
  onGoogleSignIn,
}: GuestAuthModalProps) {
  useBodyScrollLock(isOpen);

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState('');
  const [alreadyExistsEmail, setAlreadyExistsEmail] = useState(false);
  const [googleError, setGoogleError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setAlreadyExistsEmail(false);
    setGoogleError('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setError('');
    setAlreadyExistsEmail(false);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    if (mode === 'register' && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setBusy(true);
    try {
      const result =
        mode === 'register'
          ? await registerGuestAccount({
              fullName: trimmedName,
              email: trimmedEmail,
              phone: phone.trim(),
              password,
            })
          : await loginGuestAccount({
              email: trimmedEmail,
              password,
            });

      if (!result.ok || !result.guest || !result.token) {
        setError(result.error || 'Authentication failed. Please check your details.');
        setAlreadyExistsEmail(Boolean(result.alreadyExists));
        return;
      }

      setPassword('');
      onEmailAuthSuccess(result.guest, result.token);
      onClose();
    } catch {
      setError('Unable to complete authentication right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    if (busy || googleBusy) return;
    setError('');
    setGoogleError('');
    setGoogleBusy(true);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      setGoogleError(sanitizeUiAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-auth-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />

          <div className="min-h-full flex items-center justify-center p-3 sm:p-6">
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden bg-[#101412] text-[#F4F0E8] border border-[#C6A156]/40 shadow-2xl"
            >
              <div className="shrink-0 px-5 py-3.5 bg-[#0C0F0E] text-[#F4F0E8] flex items-center justify-between gap-4 border-b border-[#C6A156]/25">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#DFC07C]">
                    Raasa Guest Access
                  </p>
                  <h2
                    id="guest-auth-title"
                    className="font-display text-xl sm:text-2xl font-semibold text-[#F4F0E8] truncate"
                  >
                    {mode === 'register' ? 'Create Guest Account' : 'Guest Sign In'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close sign-in panel"
                  className="w-9 h-9 border border-[#C6A156]/40 bg-[#151A17] text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#0B0D0C] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="raasa-scroll overflow-y-auto px-5 py-4 space-y-3.5">
                {contextMessage && (
                  <div className="px-3.5 py-2.5 bg-[#151A17] border border-[#C6A156]/30 text-xs text-[#D4CEC2] leading-relaxed">
                    {contextMessage}
                  </div>
                )}

                {/* Primary Google Sign-In */}
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={busy || googleBusy}
                    onClick={() => void handleGoogleClick()}
                    className="w-full py-3 px-4 bg-[#F4F0E8] hover:bg-white disabled:opacity-50 text-[#0B0D0C] text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer"
                  >
                    <GoogleLogo className="w-[18px] h-[18px] shrink-0" />
                    <span>{googleBusy ? 'Connecting to Google...' : 'Sign in with Google'}</span>
                  </button>
                  {googleError && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-[#FECACA] bg-[#2B1214] border border-[#F87171]/40 px-3 py-2 leading-relaxed"
                    >
                      {googleError}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A8A296]">
                    Or with Name &amp; Password
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                {/* Mode Tabs */}
                <div className="grid grid-cols-2 border border-[#C6A156]/30 bg-[#151A17]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className={`py-2.5 text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[#DFC07C] text-[#0B0D0C]'
                        : 'text-[#A8A296] hover:text-[#F4F0E8]'
                    }`}
                  >
                    New Guest
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                    className={`py-2.5 text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[#DFC07C] text-[#0B0D0C]'
                        : 'text-[#A8A296] hover:text-[#F4F0E8]'
                    }`}
                  >
                    Sign In
                  </button>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="guest-auth-name"
                        className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A8A296] mb-1"
                      >
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#8C867A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="guest-auth-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Karthik Sundaram"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#C6A156]/25 bg-[#151A17] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="guest-auth-email"
                      className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A8A296] mb-1"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8C867A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="guest-auth-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="karthik@example.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#C6A156]/25 bg-[#151A17] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                      />
                    </div>
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="guest-auth-phone"
                        className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A8A296] mb-1"
                      >
                        Phone / WhatsApp (for Concierge)
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#8C867A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="guest-auth-phone"
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98450 00000"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#C6A156]/25 bg-[#151A17] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="guest-auth-password"
                      className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A8A296] mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8C867A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="guest-auth-password"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === 'register' ? 'Create password (min 6 chars)' : 'Enter password'
                        }
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#C6A156]/25 bg-[#151A17] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                      />
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="text-xs font-medium text-[#FECACA] bg-[#2B1214] border border-[#F87171]/40 px-3 py-2 leading-relaxed flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>{error}</span>
                      {alreadyExistsEmail && mode === 'register' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('login');
                            setError('');
                            setAlreadyExistsEmail(false);
                          }}
                          className="underline font-semibold text-[#DFC07C] cursor-pointer"
                        >
                          Switch to Sign In
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-4 bg-[#DFC07C] hover:bg-[#EAD092] disabled:opacity-50 text-[#0B0D0C] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
                  >
                    {busy
                      ? 'Please wait...'
                      : mode === 'register'
                      ? 'Create Account & Continue'
                      : 'Sign In & Continue'}
                  </button>
                </form>

                <p className="text-[11px] text-[#A8A296] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#DFC07C] shrink-0" />
                  <span>Your itinerary and guest profile sync securely for faster check-in.</span>
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
