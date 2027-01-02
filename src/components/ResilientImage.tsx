import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
}

export function ResilientImage({ src, alt, caption, className = '' }: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-3 bg-[#EFECE6] dark:bg-[#222228]/80 text-stone-600 dark:text-[#D4D0C8] border border-[#E2DFD7] dark:border-[#35353F]/80 p-8 text-center ${className}`}
      >
        <ShieldCheck className="w-8 h-8 text-[#93560D] dark:text-[#E5AE52]" strokeWidth={1.6} />
        <p className="text-sm font-medium max-w-xs">{caption || alt}</p>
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
