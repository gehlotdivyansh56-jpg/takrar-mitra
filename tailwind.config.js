/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          indigo: '#6366f1',
          violet: '#8b5cf6',
        },
      },
    },
  },
  plugins: [],
}
