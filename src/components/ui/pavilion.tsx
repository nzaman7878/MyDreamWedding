// Original line drawing of three chhatris above an arcade.
export function Pavilion({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 132" fill="none" stroke="currentColor" strokeWidth="1.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <circle cx="140" cy="69" r="58" strokeDasharray="1 4" />
      <circle cx="140" cy="69" r="53" />
      {[{ x: 58, scale: 0.63 }, { x: 140, scale: 1 }, { x: 222, scale: 0.63 }].map(({ x, scale }) => (
        <g key={x} transform={`translate(${x} 99) scale(${scale})`}>
          <path d="M-39 0v-45h78V0M-34 0v-45m68 0v-45M-39-45l-6-6h90l-6 6M-40-55h80l5 4h-90z" />
          <path d="M-34-55C-39-78-8-80 0-91C8-80 39-78 34-55M-24-55Q-26-76 0-91Q26-76 24-55M-10-55Q-12-76 0-91Q12-76 10-55M0-91v-8" />
          <circle cy="-94" r="2" fill="currentColor" />
          <path d="M-28 0v-19q-3-7 7-9q0-7 9-7q4-6 12-8q8 2 12 8q9 0 9 7q10 2 7 9V0M-22 0v-18q0-10 22-19q22 9 22 19V0" />
          <path d="M0-36v10m-3 4 3-5 3 5-3 5zM-43 0h86" />
        </g>
      ))}
      <path d="M5 99h270M0 103h280M9 108h262" />
      {Array.from({ length: 13 }, (_, i) => (
        <path key={i} transform={`translate(${20 + i * 20} 132)`} d="M-10 0v-24h20V0M-7 0v-11q0-5 7-9q7 4 7 9V0" />
      ))}
    </svg>
  );
}
