import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, Download, Mail, Trash2, X } from 'lucide-react';
import {
  downloadReservationVoucherPdf,
  resendReservationEmailOnServer,
} from '../lib/guestApi';
import { Reservation } from '../types/stay';
import { formatINR } from '../utils/booking';
import { useBodyScrollLock } from '../utils/scrollLock';
import { ResilientImage } from './ResilientImage';

interface TripsDrawerProps {
  isOpen: boolean;
  reservations: Reservation[];
  bearerToken?: string | null;
  googleUserEmail?: string | null;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onClose: () => void;
  onCancelReservation: (reservationId: string) => void;
  onBrowseStays: () => void;
}

export function TripsDrawer({
  isOpen,
  reservations,
  bearerToken = null,
  googleUserEmail,
  onSignInGoogle,
  onSignOutGoogle,
  onClose,
  onCancelReservation,
  onBrowseStays,
}: TripsDrawerProps) {
  useBodyScrollLock(isOpen);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [emailFeedback, setEmailFeedback] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trips-drawer-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-md bg-[#101412] text-[#F4F0E8] h-full shadow-2xl border-l border-[#C6A156]/30 flex flex-col"
          >
            <div className="px-6 py-5 border-b border-[#C6A156]/25 flex items-center justify-between gap-4 bg-[#0C0F0E]">
              <div>
                <h2
                  id="trips-drawer-title"
                  className="font-display text-2xl font-semibold text-[#F4F0E8]"
                >
                  Your Reservations
                </h2>
                <p className="text-xs text-[#A8A296] tabular-nums mt-0.5">
                  {reservations.length} upcoming {reservations.length === 1 ? 'stay' : 'stays'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close reservations drawer"
                className="w-9 h-9 rounded-none border border-[#C6A156]/35 bg-[#151A17] text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#0B0D0C] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(googleUserEmail || onSignInGoogle) && (
              <div className="px-6 py-3 bg-[#151A17] border-b border-white/10 flex items-center justify-between gap-3 text-xs">
                {googleUserEmail ? (
                  <>
                    <span className="text-[#B8B2A6] truncate">
                      Signed in as <strong className="text-[#F4F0E8]">{googleUserEmail}</strong>
                    </span>
                    {onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#DFC07C] hover:underline shrink-0 cursor-pointer"
                      >
                        Sign out
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-[#B8B2A6]">Sign in to manage &amp; sync your stays</span>
                    <button
                      type="button"
                      onClick={onSignInGoogle}
                      className="px-3 py-1.5 bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-[10px] font-semibold uppercase tracking-[0.12em] shrink-0 cursor-pointer"
                    >
                      Guest Sign In
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="raasa-scroll flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              {reservations.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                  <Calendar className="w-8 h-8 text-[#DFC07C]/70 mb-3" strokeWidth={1.5} />
                  <h3 className="text-base font-semibold text-[#F4F0E8] mb-1">
                    No reservations yet
                  </h3>
                  <p className="text-sm text-[#A8A296] mb-5 max-w-xs leading-relaxed">
                    Explore our architectural villas and select dates to confirm your stay.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBrowseStays();
                    }}
                    className="px-5 py-2.5 rounded-none bg-[#DFC07C] text-[#0B0D0C] text-xs uppercase tracking-[0.12em] font-semibold hover:bg-[#EAD092] transition-colors cursor-pointer"
                  >
                    Explore Residences
                  </button>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {reservations.map((res) => (
                    <motion.div
                      key={res.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                      transition={{ duration: 0.2 }}
                      className="bg-[#151A17] rounded-none border border-[#C6A156]/25 overflow-hidden"
                    >
                      <div className="flex gap-3.5 p-4">
                        <div className="w-20 h-20 rounded-none overflow-hidden bg-[#101412] border border-white/10 shrink-0">
                          <ResilientImage
                            src={res.stayImage}
                            alt={res.stayTitle}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#A8A296] mb-0.5">
                            <span className="font-semibold text-[#DFC07C] tabular-nums">
                              {res.confirmationCode}
                            </span>
                            <span className="tabular-nums">{res.quote.nights} nights</span>
                          </div>
                          <h3 className="text-sm font-semibold text-[#F4F0E8] truncate">
                            {res.stayTitle}
                          </h3>
                          <p className="text-xs text-[#A8A296] truncate mb-2">
                            {res.stayLocation}
                          </p>
                          <p className="text-xs text-[#D4CEC2] tabular-nums">
                            {res.checkIn} &rarr; {res.checkOut} · {res.guests}{' '}
                            {res.guests === 1 ? 'guest' : 'guests'}
                          </p>
                        </div>
                      </div>

                      {emailFeedback[res.id] && (
                        <div className="px-4 py-2 bg-[#101412] border-t border-white/10 text-[11px] text-[#DFC07C]">
                          {emailFeedback[res.id]}
                        </div>
                      )}

                      <div className="px-4 py-3 bg-[#101412] border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-xs text-[#A8A296]">
                          Total:{' '}
                          <strong className="text-sm text-[#DFC07C] tabular-nums">
                            {formatINR(res.quote.totalAmount)}
                          </strong>
                        </div>

                        <div className="flex items-center gap-3">
                          {bearerToken && res.id !== 'res-sample-1' && (
                            <button
                              type="button"
                              disabled={resendingId === res.id}
                              onClick={async () => {
                                setResendingId(res.id);
                                try {
                                  const out = await resendReservationEmailOnServer(
                                    res.id,
                                    bearerToken
                                  );
                                  setEmailFeedback((prev) => ({
                                    ...prev,
                                    [res.id]: out.emailStatus?.sent
                                      ? `Sent to ${out.emailStatus.recipient}`
                                      : out.emailStatus?.message ||
                                        out.error ||
                                        'Download PDF voucher directly.',
                                  }));
                                } finally {
                                  setResendingId(null);
                                }
                              }}
                              aria-label={`Email confirmation for ${res.confirmationCode}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4CEC2] hover:text-[#DFC07C] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>{resendingId === res.id ? 'Sending...' : 'Email'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={downloadingId === res.id}
                            onClick={async () => {
                              setDownloadingId(res.id);
                              try {
                                await downloadReservationVoucherPdf(res);
                              } finally {
                                setDownloadingId(null);
                              }
                            }}
                            aria-label={`Download PDF voucher for ${res.confirmationCode}`}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DFC07C] hover:text-[#EAD092] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{downloadingId === res.id ? 'PDF...' : 'PDF Voucher'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onCancelReservation(res.id)}
                            aria-label={`Cancel reservation ${res.confirmationCode} at ${res.stayTitle}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#F87171] hover:text-[#FCA5A5] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
