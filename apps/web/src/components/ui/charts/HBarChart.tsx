import { useId } from 'react';

export interface HBarChartItem {
  label: string;
  /** Proporción entre 0 y 1 sobre los minutos totales del año. */
  share: number;
  minutes: number;
}

function truncateLabel(text: string, max = 28): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export default function HBarChart({
  items,
  ariaLabel,
  caption,
  accent = 'accent',
}: {
  items: readonly HBarChartItem[];
  ariaLabel: string;
  caption: string;
  accent?: 'accent' | 'accent-2';
}) {
  const titleId = useId();
  const width = 360;
  const rowHeight = 46;
  const height = Math.max(rowHeight, items.length * rowHeight + 4);
  const fillColor = accent === 'accent' ? 'var(--color-accent)' : 'var(--color-accent-2)';

  const summaryDescription = items
    .map((item) => `${item.label}: ${Math.round(item.share * 100)}%`)
    .join(', ');

  return (
    <div className="relative">
      <svg
        role="img"
        aria-labelledby={titleId}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full select-none"
      >
        <title id={titleId}>{`${ariaLabel}. ${summaryDescription}`}</title>

        {items.map((item, idx) => {
          const y = idx * rowHeight;
          const clamped = Math.max(0, Math.min(1, item.share));
          const pct = Math.round(clamped * 100);
          const barW = clamped > 0 ? Math.max(6, Math.round(clamped * width)) : 0;
          const hours = Math.round(item.minutes / 60);

          return (
            <g key={item.label}>
              <title>{`${item.label}: ${pct}% (${hours} h aprox.)`}</title>
              <text
                x={0}
                y={y + 15}
                fontSize="13"
                fontWeight="500"
                fill="var(--color-text)"
              >
                {truncateLabel(item.label)}
              </text>
              <text
                x={width}
                y={y + 15}
                textAnchor="end"
                fontSize="12.5"
                fontWeight="700"
                fill="var(--color-muted)"
              >
                {pct}%
              </text>
              <rect
                x={0}
                y={y + 24}
                width={width}
                height={10}
                rx={5}
                fill="var(--color-surface-2)"
              />
              {barW > 0 && (
                <rect
                  x={0}
                  y={y + 24}
                  width={barW}
                  height={10}
                  rx={5}
                  fill={fillColor}
                  fillOpacity={idx === 0 ? 1 : 0.8}
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Porcentaje</th>
              <th scope="col">Horas aprox.</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.label}>
                <th scope="row">{item.label}</th>
                <td>{Math.round(Math.max(0, Math.min(1, item.share)) * 100)}%</td>
                <td>{Math.round(item.minutes / 60)} h aprox.</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
