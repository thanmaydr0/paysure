export const CHART_PALETTE = [
  '#0F5C54', // Teal
  '#2D5A7B', // Slate
  '#9A6200', // Ochre
  '#A32C2C', // Brick
  '#4D7C5B', // Sage
  '#8A795D', // Sand
] as const;

export const CHART_GRID_PROPS = {
  stroke: '#E4E1D8',
  strokeDasharray: '3 3',
  vertical: false,
} as const;

export const CHART_AXIS_TICK = {
  fill: '#5F5C53',
  fontSize: 12,
  fontFamily: 'IBM Plex Sans, sans-serif',
} as const;

export const CHART_AXIS_LINE = {
  stroke: '#E4E1D8',
  strokeWidth: 1,
} as const;
