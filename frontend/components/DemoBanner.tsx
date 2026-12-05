'use client';

import { useState } from 'react';
import { DEMO_MODE, resetDemo } from '@/lib/demo';

// Small floating pill shown only in demo mode, with a reset button.
export default function DemoBanner() {
  const [open, setOpen] = useState(false);
  if (!DEMO_MODE) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 text-sm font-['Nunito']">
      {open && (
        <div className="mb-2 w-72 rounded-xl bg-white p-4 shadow-lg ring-1 ring-emerald-100 text-gray-700">
          <p className="font-bold text-[#1F3A2E] mb-1">Demo mode</p>
          <p className="mb-3">No external services are connected. Sign-in, AI and data are simulated in this browser with sample data.</p>
          <button
            onClick={() => { resetDemo('sample'); window.location.reload(); }}
            className="w-full rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700"
          >
            Reset sample data
          </button>
        </div>
      )}
      <button
        onClick={() => setOpen(o => !o)}
        className="ml-auto block rounded-full bg-[#1F3A2E] px-4 py-2 font-semibold text-white shadow-md hover:bg-emerald-800"
        aria-expanded={open}
      >
        🧪 Demo mode
      </button>
    </div>
  );
}
