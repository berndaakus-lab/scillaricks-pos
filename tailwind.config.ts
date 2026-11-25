import type { Config } from 'tailwindcss'

// Palette taken from the Scillarick's logo: warm black and old gold, on ivory paper.
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#17140E', 950: '#0A0907', 900: '#12100B', 800: '#1D1A13', 700: '#2C281D', 600: '#443E2E', 500: '#625B48', 400: '#8B846F', 300: '#B5AE99' },
        paper: { DEFAULT: '#F6F1E6', 2: '#EFE8D8' },
        ivory: '#FFFCF5',
        line: { DEFAULT: '#E3DAC4', strong: '#CFC3A5' },
        gold: { 50: '#FBF6E6', 100: '#F5E8BD', 200: '#EBD48A', 300: '#DDB95F', 400: '#D0A444', DEFAULT: '#C49A3A', 600: '#A57B23', 700: '#845F18', 800: '#5F4411' },
        cash: { DEFAULT: '#1F5C3E', dark: '#17472F', soft: '#E3F0E8' },
        momo: { DEFAULT: '#FFCB05', dark: '#E5B500', soft: '#FFF6CC' },
        ok: '#2E7D4F', warn: '#B4731A', bad: '#B23A2E',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        lift: '0 1px 0 rgba(23,20,14,.04), 0 8px 24px -12px rgba(23,20,14,.28)',
        sheet: '0 -12px 40px -12px rgba(10,9,7,.45)',
      },
      borderRadius: { xl: '14px', '2xl': '20px' },
    },
  },
  plugins: [],
} satisfies Config
