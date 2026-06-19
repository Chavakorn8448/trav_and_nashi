'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function PairPage() {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function createInvite() {
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc('create_bond');
    if (error) setError(error.message);
    else setCode(data as string);
  }

  async function join() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.rpc('join_bond', { p_code: entry.trim() });
    if (error) setError(error.message);
    else router.replace('/');
  }

  return (
    <main className="min-h-dvh grid place-items-center px-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <section className="space-y-2">
          <button onClick={createInvite} className="w-full rounded-lg bg-neutral-100 px-4 py-3 font-medium text-neutral-900">
            Create an invite
          </button>
          {code && (
            <p className="text-neutral-300">
              Share this code: <span className="font-mono text-lg tracking-widest text-neutral-100">{code}</span>
            </p>
          )}
        </section>

        <div className="text-neutral-600">or</div>

        <section className="space-y-2">
          <input
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            placeholder="Enter a code"
            className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-center font-mono tracking-widest text-neutral-100 outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
          />
          <button onClick={join} className="w-full rounded-lg px-4 py-3 font-medium text-neutral-200 ring-1 ring-neutral-700">
            Join
          </button>
        </section>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </main>
  );
}
