const paths = {
  watching: 'M3 5h18v14H3z M9.5 9l5 3-5 3z',
  calendar: 'M3 8h18 M7 3v4m10-4v4 M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z M7 12h2m3 0h2m-7 4h2',
  discover: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0z M16 8l-2.6 5.4L8 16l2.6-5.4z',
  list: 'M5 4h14v17l-7-4-7 4z',
  bookmark: 'M6 4h12a1 1 0 011 1v16l-7-4-7 4V5a1 1 0 011-1z',
  filter: 'M4 6h16 M7 12h10 M10 18h4',
  star: 'M12 3.5l2.7 5.5 6 .9-4.35 4.2 1 6L12 17.3 6.65 20.1l1-6L3.3 9.9l6-.9z',
  bell: 'M15 17H5l1.4-1.4A2 2 0 007 14.2V10a5 5 0 0110 0v4.2a2 2 0 00.6 1.4L19 17h-4 M9.5 17a2.5 2.5 0 005 0',
  refresh: 'M20 11a8 8 0 10-2.3 5.7 M20 4v7h-7',
  down: 'm7 10 5 5 5-5',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  import: 'M12 3v12m-5-5 5 5 5-5 M4 16v4h16v-4',
  settings: 'M4 7h7m5 0h4M4 17h2m5 0h9 M16 7a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z M11 17a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z',
  logout: 'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  check: 'm5 12 4.5 4.5L19 7',
  play: 'm7 4 13 8-13 8z',
  edit: 'm14 5 5 5m-3-7 5 5-12 12-6 1 1-6z',
  pause: 'M8 5v14M16 5v14',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16z m10 2-4.35-4.35',
  summary: 'M5 19v-7 M12 19V5 M19 19v-10',
  close: 'M18 6 6 18M6 6l12 12',
  external: 'M14 5h5v5 M10 14 19 5 M19 14v5H5V5h5',
};
export type IconName = keyof typeof paths;

export default function Icon({
  name,
  className = 'size-5',
  filled = false,
}: {
  name: IconName;
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={paths[name]} />
    </svg>
  );
}
