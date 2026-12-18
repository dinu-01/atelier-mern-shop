export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#F8F6F2', ink: '#171717', beige: '#D8C3A5', gold: { DEFAULT: '#B9975B', deep: '#7D612C' }, soft: '#F3F4F6', muted: '#6E6E6E',
        navy: { DEFAULT: '#16223B', light: '#243352' }, steel: '#4A6488',
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['Manrope', 'Inter', 'sans-serif'], serif: ['"Playfair Display"', 'Georgia', 'serif'] },
      boxShadow: { soft: '0 10px 30px -12px rgba(23,23,23,.14)' },
      maxWidth: { page: '1440px' },
    },
  },
};
