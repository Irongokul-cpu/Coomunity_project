import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ImageOff } from 'lucide-react';
import { auth } from '../services/firebaseConfig';

interface ReportPhotoProps {
  src: string;
  alt: string;
  className?: string;
}

function isProtectedPhotoEndpoint(src: string): boolean {
  const trimmed = src.trim();
  if (trimmed.startsWith('/api/photos/') || trimmed.startsWith('/api/uploads/')) {
    return true;
  }
  if (typeof window !== 'undefined' && trimmed.startsWith(window.location.origin)) {
    const pathname = trimmed.slice(window.location.origin.length);
    return (
      pathname.startsWith('/api/photos/') ||
      pathname.startsWith('/api/uploads/')
    );
  }
  return false;
}

export function ReportPhoto({
  src,
  alt,
  className = 'w-full h-48 object-cover',
}: ReportPhotoProps) {
  const protectedRoute = Boolean(src) && isProtectedPhotoEndpoint(src);
  const [resolvedSrc, setResolvedSrc] = useState<string>(
    protectedRoute ? '' : src
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc('');
      return;
    }

    if (!protectedRoute) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    let objectUrl = '';
    const controller = new AbortController();

    const loadProtectedPhoto = async () => {
      try {
        let user = auth.currentUser;
        if (!user) {
          user = await new Promise((resolve) => {
            const unsub = onAuthStateChanged(auth, (fbUser) => {
              unsub();
              resolve(fbUser);
            });
          });
        }
        if (!active) return;
        if (!user) {
          setFailed(true);
          return;
        }

        const token = await user.getIdToken();
        const response = await fetch(src, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const blob = await response.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFailed(true);
      }
    };

    setResolvedSrc('');
    void loadProtectedPhoto();

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, protectedRoute]);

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

  if (protectedRoute && !resolvedSrc) {
    return (
      <div
        className={`animate-pulse bg-slate-100 border border-slate-200 ${className}`}
        role="img"
        aria-label={`Loading ${alt}`}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
