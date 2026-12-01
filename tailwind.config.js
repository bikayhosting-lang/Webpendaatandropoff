/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef3f8',
          100: '#d6e1ee',
          200: '#adc2da',
          300: '#7f9ec2',
          400: '#5478a5',
          500: '#355b89',
          600: '#26466e',
          700: '#1d3760',
          800: '#16294a',
          900: '#111d36',
          950: '#0a1222',
        },
      },
    },
  },
  plugins: [],
};
