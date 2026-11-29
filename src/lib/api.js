// Single source of truth for the backend URL.
// - VITE_API_URL wins when set (e.g. in .env.production for Vercel builds).
// - In local dev (`npm run dev`) requests stay relative, so the Vite proxy in
//   vite.config.js forwards /api and /graphql to your local backend (VITE_SERVER_URL, default http://localhost:3001).
// - Otherwise fall back to the hosted backend on Render.
const fromEnv = import.meta.env?.VITE_API_URL;
const isDev = Boolean(import.meta.env?.DEV) && import.meta.env?.MODE !== 'test';

export const API_BASE_URL = (fromEnv || (isDev ? '' : 'https://krimson-3cnv.onrender.com')).replace(/\/$/, '');
