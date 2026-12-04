import type { ReactNode } from 'react';
import Icon, { type IconName } from './Icon.tsx';

export default function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return <section className="rounded-2xl border border-line bg-surface px-5 py-8 text-center">
    <Icon name={icon} className="mx-auto mb-3 size-7 text-accent" />
    <h2 className="font-display text-[22px] font-semibold">{title}</h2>
    {children && <div className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{children}</div>}
  </section>;
}
