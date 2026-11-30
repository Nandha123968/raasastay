import { useEffect, useRef, useState } from 'react';
import { Home } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  priority = false,
}: ResilientImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    setHasError(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [src]);

  if (hasError || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#131815] via-[#171D1A] to-[#0E1210] text-[#B8B2A6] p-6 text-center border border-[#C6A156]/15 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Home className="w-7 h-7 mb-2.5 text-[#DFC07C]/70" strokeWidth={1.4} />
        <span className="text-xs font-medium tracking-wide max-w-[22ch] text-[#D8D2C5]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#121614]">
      {!isLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 raasa-skeleton pointer-events-none"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setIsLoaded(true)}
        onError={() => {
          setHasError(true);
          setIsLoaded(true);
        }}
        className={`${className} transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}

export function StayCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col bg-[#121614] border border-[#C6A156]/20 overflow-hidden"
    >
      <div className="aspect-[4/3] w-full raasa-skeleton" />
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-3 w-28 raasa-skeleton" />
          <div className="h-3 w-14 raasa-skeleton" />
        </div>
        <div className="h-5 w-3/4 raasa-skeleton" />
        <div className="h-3 w-2/3 raasa-skeleton" />
        <div className="pt-4 border-t border-white/10 flex items-center justify-between">
          <div className="h-4 w-24 raasa-skeleton" />
          <div className="h-3 w-20 raasa-skeleton" />
        </div>
      </div>
    </div>
  );
}
