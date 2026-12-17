import type { Config } from 'tailwindcss'

// Scillarick's logo colours: warm black and old gold, on ivory.
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#17140E', 950: '#0A0907', 800: '#2C281D', 500: '#5B5442' },
        ivory: '#FFFCF5',
        paper: { DEFAULT: '#FBF7EE', 2: '#F1E8D3' },
        line: { DEFAULT: '#E3DAC4', strong: '#CFC3A5' },
        gold: { 200: '#EBD48A', DEFAULT: '#C49A3A', 700: '#7A5715', 800: '#8A6D2A' },
        ok: '#1F5C3E', warn: '#8A5610', bad: '#9A2F25',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config
