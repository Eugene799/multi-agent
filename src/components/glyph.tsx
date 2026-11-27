export function Glyph({ size = 22 }: { size?: number }) {
  const dots = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const isCorner = (row === 0 || row === 3) && (col === 0 || col === 3);
      dots.push(
        <rect
          key={`${row}-${col}`}
          x={col * 5}
          y={row * 5}
          width={3.2}
          height={3.2}
          rx={0.8}
          fill={isCorner ? "currentColor" : "currentColor"}
          opacity={isCorner ? 1 : 0.45}
        />,
      );
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18.2 18.2"
      aria-hidden="true"
      style={{ color: "var(--color-accent)" }}
    >
      {dots}
    </svg>
  );
}
