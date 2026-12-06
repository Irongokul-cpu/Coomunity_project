import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface ReportPhotoProps {
  src: string;
  alt: string;
  className?: string;
}

export function ReportPhoto({ src, alt, className = 'w-full h-48 object-cover' }: ReportPhotoProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-500 border border-slate-200 ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="h-6 w-6 mb-1.5 text-slate-400" aria-hidden="true" />
        <span className="text-xs font-medium px-2 text-center">Photo unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
