/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Cairo', 'system-ui', 'sans-serif'] },
      colors: {
        ink: '#141211',
        cream: '#FBF8F4',
        beige: { 50: '#F7F1E9', 100: '#EFE6DA', 200: '#E2D4C2', 300: '#CDBA9F' },
        blush: { 50: '#FBEFEF', 100: '#F6DEDF', 200: '#EDC3C6', 400: '#D98C98', 600: '#B85C6C' },
      },
      boxShadow: { soft: '0 8px 30px -12px rgba(20,18,17,.18)' },
      keyframes: { rise: { from: { opacity: 0, transform: 'translateY(10px)' }, to: { opacity: 1, transform: 'none' } } },
      animation: { rise: 'rise .5s ease-out both' },
    },
  },
  plugins: [],
}
