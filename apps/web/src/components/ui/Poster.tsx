import type { ReactNode } from 'react';
import Icon from './Icon.tsx';

export default function Poster({ src, children }: { src?: string | null; children?: ReactNode }) {
  return <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-line bg-surface-2">
    {src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" /> :
      <Icon name="watching" className="absolute inset-0 m-auto size-8 text-muted" />}
    {children}
  </div>;
}
