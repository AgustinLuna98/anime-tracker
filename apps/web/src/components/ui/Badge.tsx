import type { ReactNode } from 'react';

export default function Badge({ color, children }: { color: string; children: ReactNode }) {
  // AniList entrega un hex de seis dígitos. Elegimos la tinta con mayor contraste.
  const backgroundColor = /^#[0-9a-f]{6}$/i.test(color) ? color : '#7c5cff';
  const [r, g, b] = [1, 3, 5].map(start => {
    const value = parseInt(backgroundColor.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const darkInk = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179;
  return <span className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
    style={{ backgroundColor, color: darkInk ? '#000' : '#fff' }}>{children}</span>;
}
