import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './style.css';
import { initTheme } from './lib/theme.js';

// index.html temayi ilk boyanistan once uyguladi; burada Otomatik dinleyicisi kurulur ve
// masaustu uygulamasindaysa config.json'daki secim (varsa) yerel kayda uygulanir.
initTheme();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
