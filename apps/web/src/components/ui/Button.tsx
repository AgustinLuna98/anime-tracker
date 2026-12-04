import type { ButtonHTMLAttributes } from 'react';

const variants = {
  primary: 'bg-accent-gradient text-white hover:brightness-110',
  secondary: 'border border-line bg-surface-2 hover:bg-surface-3',
  ghost: 'text-muted hover:bg-surface-2 hover:text-text',
};
export function buttonStyle(variant: keyof typeof variants) {
  return `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition duration-150 disabled:cursor-default disabled:opacity-50 ${variants[variant]}`;
}
export default function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return <button type="button" {...props} className={`${buttonStyle(variant)} ${className}`} />;
}
