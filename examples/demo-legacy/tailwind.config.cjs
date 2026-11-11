/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: '#2f6feb',
        canvas: '#f8f7f4',
        ink: '#1f2933',
        muted: '#667085',
        surface: '#ffffff',
      },
    },
  },
  plugins: [],
};
