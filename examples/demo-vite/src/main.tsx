import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DataProvider, ThemeProvider } from './context';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <DataProvider>
        <App />
      </DataProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
