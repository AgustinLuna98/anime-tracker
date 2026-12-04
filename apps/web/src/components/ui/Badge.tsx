import type { ReactNode } from 'react';

export default function Badge({ complete, children }: { complete: boolean; children: ReactNode }) {
  const tone = complete ? 'text-success' : 'text-accent';
  return <span className={`inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-semibold ${tone}`}>
    {children}
  </span>;
}
