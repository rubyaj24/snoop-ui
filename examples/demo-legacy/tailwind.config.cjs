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

/* Duplicate token definitions — triggers token/duplicate */
const duplicateTheme = {
  accent: '#1e5fd8',
  canvas: '#f0eef5',
};

/* OVERRIDDEN: hardcoded values matching tokens — triggers token/overridden */
const overridden = {
  accentHex: '#2f6feb',
  canvasHex: '#f8f7f4',
};

/* Global leaky selectors — triggers selector/leak */
const leakySelectors = {
  button: { fontFamily: 'inherit' },
  '.card': { border: '1px solid #ddd', borderRadius: '8px', padding: '16px' },
  img: { maxWidth: '100%', height: 'auto' },
};

/* Apply duplicate tokens to the actual theme for the scanner to detect */
Object.assign(module.exports.theme.extend.colors, {
  accent: '#1e5fd8',
  canvas: '#f0eef5',
});
