import React, { useState } from 'react';

interface BrandLogoProps {
  variant?: 'light' | 'on-blue';
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'light', compact = false }) => {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="flex items-center gap-3 shrink-0">
      {!imgError ? (
        <img
          src="/assets/aistudio/WhatsApp_Image_2026-12-03_at_15.12.10_21bf3c10.jpeg"
          alt="Clinic Care — Santé Plus Polyclinic Logo"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-11 w-11 rounded-lg object-contain bg-white p-0.5 shrink-0"
        />
      ) : (
        <div
          className={`h-11 w-11 rounded-lg flex items-center justify-center shrink-0 border ${
            variant === 'on-blue'
              ? 'bg-white text-[#1668DC] border-white/30'
              : 'bg-[#1668DC] text-white border-[#1668DC]'
          }`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none">
            <rect x="13" y="5" width="6" height="22" rx="1.5" fill="currentColor" />
            <rect x="5" y="13" width="22" height="6" rx="1.5" fill="currentColor" />
          </svg>
        </div>
      )}
      {!compact && (
        <div className="min-w-0">
          <div
            className={`text-base font-bold leading-tight whitespace-nowrap ${
              variant === 'on-blue' ? 'text-white' : 'text-[#0B1B36] dark:text-white'
            }`}
          >
            Clinic Care
          </div>
          <div
            className={`text-xs leading-tight whitespace-nowrap ${
              variant === 'on-blue' ? 'text-[#D6E4FF]' : 'text-[#526484] dark:text-[#9AB0D4]'
            }`}
          >
            Santé Plus · Bamenda
          </div>
        </div>
      )}
    </div>
  );
};
