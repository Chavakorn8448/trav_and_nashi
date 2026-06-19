'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { timezoneOptions, guessTimezone } from '@/lib/timezones';

export default function OnboardingPage() {
  const router = useRouter();
  const [tz, setTz] = useState('Asia/Bangkok');
  const [name, setName] = useState('');
  const options = timezoneOptions();

  useEffect(() => {
    // The device's timezone is only knowable on the client; SSR/first paint
    // uses the Asia/Bangkok default, then we sync to the real zone on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTz(guessTimezone());
  }, []);

  async function save() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return router.replace('/login');
    await supabase.from('profiles').update({ timezone: tz, display_name: name || null }).eq('id', user.id);
    router.replace('/pair');
  }

  return (
    <main className="min-h-dvh grid place-items-center px-6">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-neutral-300">Where are you?</h1>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name (optional)"
          className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-neutral-100 outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
        />
        <select
          value={tz}
          onChange={(e) => setTz(e.target.value)}
          className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-neutral-100 outline-none ring-1 ring-neutral-800"
        >
          {options.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <button onClick={save} className="w-full rounded-lg bg-neutral-100 px-4 py-3 font-medium text-neutral-900">
          Continue
        </button>
      </div>
    </main>
  );
}
