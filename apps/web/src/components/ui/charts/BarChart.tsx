import { useId } from 'react';

export interface BarChartItem {
  label: string;
  fullLabel: string;
  value: number;
  highlight?: boolean;
}

export default function BarChart({
  items,
  ariaLabel,
  caption,
  unit = 'episodios',
}: {
  items: readonly BarChartItem[];
  ariaLabel: string;
  caption: string;
  unit?: string;
}) {
  const titleId = useId();
  const width = 600;
  const height = 220;
  const padTop = 28;
  const padBottom = 34;
  const padX = 10;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(1, ...items.map((item) => item.value));
  const count = Math.max(1, items.length);
  const slot = plotW / count;
  const barW = Math.max(12, Math.min(34, slot * 0.62));
  const gridLevels = [0.25, 0.5, 0.75, 1];

  const summaryDescription = items.map((item) => `${item.fullLabel}: ${item.value}`).join(', ');

  return (
    <div className="relative">
      <svg
        role="img"
        aria-labelledby={titleId}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full select-none"
      >
        <title id={titleId}>{`${ariaLabel}. ${summaryDescription}`}</title>

        {gridLevels.map((level) => {
          const y = padTop + plotH * (1 - level);
          return (
            <line
              key={level}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="var(--color-line)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          );
        })}

        <line
          x1={padX}
          y1={padTop + plotH}
          x2={width - padX}
          y2={padTop + plotH}
          stroke="var(--color-line)"
          strokeWidth="1.2"
        />

        {items.map((item, idx) => {
          const cx = padX + slot * idx + slot / 2;
          const x = cx - barW / 2;
          const barH = item.value > 0 ? Math.max(6, Math.round((item.value / maxVal) * plotH)) : 2;
          const y = padTop + plotH - barH;
          const fill =
            item.value === 0
              ? 'var(--color-surface-3)'
              : item.highlight
                ? 'var(--color-accent)'
                : 'var(--color-accent-2)';

          return (
            <g key={item.label}>
              <title>{`${item.fullLabel}: ${item.value} ${unit}`}</title>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={item.value > 0 ? 6 : 1}
                fill={fill}
                fillOpacity={item.value === 0 ? 0.6 : item.highlight ? 1 : 0.78}
              />
              {item.value > 0 && (
                <text
                  x={cx}
                  y={Math.max(14, y - 7)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={item.highlight ? 700 : 500}
                  fill={item.highlight ? 'var(--color-text)' : 'var(--color-muted)'}
                >
                  {item.value}
                </text>
              )}
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight={item.highlight ? 700 : 500}
                fill={item.highlight ? 'var(--color-accent)' : 'var(--color-muted)'}
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.fullLabel}>
                <th scope="row">{item.fullLabel}</th>
                <td>{item.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
