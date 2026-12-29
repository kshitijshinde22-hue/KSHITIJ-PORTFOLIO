// Bold chunky geometric pixel-block monogram matching Lusion's F / P / Y / n aesthetic.
// Uses pure CSS keyframes keyed by slideKey (zero useEffect / setState).

const GLYPHS = {
  // Bold 4x5 block K
  K: [
    [1, 0, 0, 1],
    [1, 0, 1, 0],
    [1, 1, 0, 0],
    [1, 0, 1, 0],
    [1, 0, 0, 1],
  ],
  // Bold 4x5 block B
  B: [
    [1, 1, 1, 0],
    [1, 0, 0, 1],
    [1, 1, 1, 0],
    [1, 0, 0, 1],
    [1, 1, 1, 0],
  ],
  // Bold 3x5 block F (direct match to Lusion screenshot 002)
  F: [
    [1, 1, 1],
    [1, 0, 0],
    [1, 1, 0],
    [1, 0, 0],
    [1, 0, 0],
  ],
};

const GHOSTS = [
  { x: -1, y: 1, o: 0.12 },
  { x: 3, y: 0, o: 0.08 },
  { x: 4, y: 3, o: 0.11 },
  { x: 0, y: 5, o: 0.09 },
];

export default function PixelMonogram({ letter = 'K', slideKey = 0 }) {
  const grid = GLYPHS[letter] || GLYPHS.K;
  const cols = grid[0].length;
  const rows = grid.length;
  const cell = 26;
  const pad = 16;

  return (
    <svg
      key={`${letter}-${slideKey}`}
      viewBox={`0 0 ${cols * cell + pad * 2} ${rows * cell + pad * 2}`}
      className="w-20 h-24 sm:w-28 sm:h-32 md:w-32 md:h-36 select-none pointer-events-none overflow-visible"
      aria-hidden="true"
    >
      <style>{`
        @keyframes lusionMonoPop {
          0% { opacity: 0; transform: translateY(6px) scale(0.88); }
          100% { opacity: 0.96; transform: translateY(0) scale(1); }
        }
        @keyframes lusionMonoGhost {
          0% { opacity: 0; }
          100% { opacity: var(--ghost-o, 0.1); }
        }
      `}</style>

      {GHOSTS.map((g, idx) => (
        <rect
          key={`g-${idx}`}
          x={pad + g.x * cell}
          y={pad + g.y * cell}
          width={cell}
          height={cell}
          fill={idx % 2 === 0 ? '#ef4444' : '#ffffff'}
          style={{
            '--ghost-o': g.o,
            opacity: 0,
            animation: `lusionMonoGhost 380ms ease ${idx * 45 + 120}ms forwards`,
          }}
        />
      ))}

      {grid.map((row, ry) =>
        row.map((on, rx) => {
          if (!on) return null;
          const delay = ((rx + ry) % 6) * 28;
          return (
            <rect
              key={`${ry}-${rx}`}
              x={pad + rx * cell}
              y={pad + ry * cell}
              width={cell + 0.6}
              height={cell + 0.6}
              fill="#ffffff"
              style={{
                opacity: 0,
                transformOrigin: `${pad + rx * cell + cell / 2}px ${pad + ry * cell + cell / 2}px`,
                animation: `lusionMonoPop 340ms cubic-bezier(0.22,1,0.36,1) ${delay}ms forwards`,
              }}
            />
          );
        })
      )}
    </svg>
  );
}
