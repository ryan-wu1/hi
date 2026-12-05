import { DEMO_MODE, installDemoFetch } from './demo';

// Backend base URL. Set NEXT_PUBLIC_API_URL in frontend/.env.local to point at a deployed API.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

// Demo mode: answer every backend call in the browser with sample data (see lib/demo.ts).
if (DEMO_MODE && typeof window !== 'undefined') installDemoFetch(API_URL);
