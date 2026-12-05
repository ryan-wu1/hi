'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// "/" sends signed-in users to their dashboard and everyone else to the login page.
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace(localStorage.getItem('supabase_token') ? '/dashboard' : '/login');
  }, [router]);
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--mint-bg)' }}>
      <p className="text-emerald-800 font-semibold">🌱 Loading GreenQuest…</p>
    </div>
  );
}
