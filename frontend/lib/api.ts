// Backend base URL. Set NEXT_PUBLIC_API_URL in frontend/.env.local to point at a deployed API.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
