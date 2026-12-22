const rounded = (value) => Number(value.toFixed(3));

export function bassClefMetrics(x, faLineY, spacing = 18) {
  const scale = spacing / 18;
  return {
    scale,
    reference: { x: rounded(x + 10 * scale), y: faLineY, r: rounded(5.5 * scale) },
    upperDot: { x: rounded(x + 72 * scale), y: faLineY - spacing / 2, r: rounded(4.25 * scale) },
    lowerDot: { x: rounded(x + 72 * scale), y: faLineY + spacing / 2, r: rounded(4.25 * scale) }
  };
}

export function renderBassClef(x, faLineY, spacing = 18) {
  const metrics = bassClefMetrics(x, faLineY, spacing);
  const circle = (name, point) => `<circle class="bass-clef-dot bass-clef-${name}" cx="${point.x}" cy="${point.y}" r="${point.r}"/>`;
  return `<g class="bass-clef" data-fa-line-y="${faLineY}" aria-hidden="true">
    <g transform="translate(${x} ${faLineY}) scale(${rounded(metrics.scale)})">
      <path class="bass-clef-body" d="M 16 50 C 34 60 52 48 48 32 C 45 20 32 14 18 8 C 2 0 4 -18 18 -28 C 32 -38 52 -32 56 -18 C 60 -4 46 8 32 5 C 22 3 18 -5 24 -12 C 29 -18 39 -15 40 0"/>
    </g>
    ${circle('reference', metrics.reference)}
    ${circle('upper-dot', metrics.upperDot)}
    ${circle('lower-dot', metrics.lowerDot)}
  </g>`;
}
