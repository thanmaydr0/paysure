/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--rgb-canvas) / <alpha-value>)',
        surface: 'rgb(var(--rgb-surface) / <alpha-value>)',
        subtle: 'rgb(var(--rgb-subtle) / <alpha-value>)',
        hairline: 'rgb(var(--rgb-border) / <alpha-value>)',
        control: 'rgb(var(--rgb-border-control) / <alpha-value>)',
        ink: 'rgb(var(--rgb-ink) / <alpha-value>)',
        secondary: 'rgb(var(--rgb-secondary) / <alpha-value>)',
        tertiary: 'rgb(var(--rgb-tertiary) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--rgb-accent) / <alpha-value>)',
          hover: 'rgb(var(--rgb-accent-hover) / <alpha-value>)',
          tint: 'rgb(var(--rgb-accent-tint) / <alpha-value>)',
          border: 'rgb(var(--rgb-accent-border) / <alpha-value>)',
        },
        ok: {
          DEFAULT: 'rgb(var(--rgb-ok) / <alpha-value>)',
          tint: 'rgb(var(--rgb-ok-tint) / <alpha-value>)',
          border: 'rgb(var(--rgb-ok-border) / <alpha-value>)',
        },
        warn: {
          DEFAULT: 'rgb(var(--rgb-warn) / <alpha-value>)',
          tint: 'rgb(var(--rgb-warn-tint) / <alpha-value>)',
          border: 'rgb(var(--rgb-warn-border) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--rgb-danger) / <alpha-value>)',
          hover: 'rgb(var(--rgb-danger-hover) / <alpha-value>)',
          tint: 'rgb(var(--rgb-danger-tint) / <alpha-value>)',
          border: 'rgb(var(--rgb-danger-border) / <alpha-value>)',
        },
        info: {
          DEFAULT: 'rgb(var(--rgb-info) / <alpha-value>)',
          tint: 'rgb(var(--rgb-info-tint) / <alpha-value>)',
          border: 'rgb(var(--rgb-info-border) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        caption: ['12px', { lineHeight: '16px' }],
        table: ['13px', { lineHeight: '18px' }],
        base: ['14px', { lineHeight: '20px' }],
        section: ['15px', { lineHeight: '22px' }],
        title: ['20px', { lineHeight: '28px', letterSpacing: '-0.015em' }],
        kpi: ['28px', { lineHeight: '32px', letterSpacing: '-0.02em' }],
      },
      borderRadius: {
        none: '0px',
        DEFAULT: '4px',
        sm: '4px',
        md: '6px',
      },
      boxShadow: {
        floating: '0 8px 24px -4px rgba(27, 27, 24, 0.10), 0 2px 6px -1px rgba(27, 27, 24, 0.05)',
      },
      maxWidth: {
        workspace: '1360px',
      },
    },
  },
  plugins: [],
};
