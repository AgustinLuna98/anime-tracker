import { useEffect, useState, type ReactNode } from 'react';
import Icon from './Icon.tsx';

export default function Poster({ src, children }: { src?: string | null; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-line bg-surface-2">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Icon name="watching" className="absolute inset-0 m-auto size-8 text-muted" />
      )}
      {children}
    </div>
  );
}
