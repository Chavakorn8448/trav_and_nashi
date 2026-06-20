'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function PairPage() {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);

  // On load: if we're already in a complete bond (as creator or joiner), go to
  // the creature. If we created an invite that's still open, recover the code so
  // the creator isn't stranded after a reload.
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: me } = await supabase
        .from('profiles')
        .select('bond_id')
        .eq('id', user.id)
        .single();
      if (!me?.bond_id) return; // not in any bond yet — show create/join UI
      const { data: bond } = await supabase
        .from('bonds')
        .select('invite_code, user_a, user_b')
        .eq('id', me.bond_id)
        .single();
      if (bond?.user_b) { router.replace('/'); return; } // bond complete
      if (bond && bond.user_a === user.id) setCode(bond.invite_code); // still waiting
    })();
  }, [router]);

  // While waiting as the creator, there's no realtime in Phase 1, so poll for the
  // partner joining and advance to the creature as soon as they do.
  useEffect(() => {
    if (!code) return;
    const supabase = createClient();
    let active = true;
    const t = setInterval(async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) return;
      const { data } = await supabase
        .from('bonds')
        .select('user_b')
        .eq('user_a', user.id)
        .maybeSingle();
      if (data?.user_b && active) {
        active = false;
        clearInterval(t);
        router.replace('/');
      }
    }, 3000);
    return () => { active = false; clearInterval(t); };
  }, [code, router]);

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
