import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Creature } from '@/components/Creature';
import type { BondConfig } from '@/lib/creature/state';

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: me } = await supabase
    .from('profiles')
    .select('timezone, bond_id')
    .eq('id', user.id)
    .single();

  if (!me?.timezone) redirect('/onboarding');
  if (!me?.bond_id) redirect('/pair');

  const { data: bond } = await supabase
    .from('bonds')
    .select('user_a, user_b, day_anchor_user, anchor_tz, day_start_min, day_end_min')
    .eq('id', me.bond_id)
    .single();

  if (!bond?.user_b || !bond.day_anchor_user || !bond.anchor_tz) redirect('/pair');

  const { data: dino } = await supabase
    .from('creature_state')
    .select('growth_points, fed_morning_on, fed_night_on, last_tended_at')
    .eq('bond_id', me.bond_id)
    .single();

  const initialDino = {
    growthPoints: dino?.growth_points ?? 0,
    fedMorningOn: dino?.fed_morning_on ?? null,
    fedNightOn: dino?.fed_night_on ?? null,
    lastTendedAt: dino?.last_tended_at ?? null,
  };

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name')
    .eq('bond_id', me.bond_id);

  const names: Record<string, string> = {};
  for (const p of profiles ?? []) names[p.id] = p.display_name ?? 'them';

  const config: BondConfig = {
    userA: bond.user_a,
    userB: bond.user_b,
    dayAnchorUser: bond.day_anchor_user,
    anchorTz: bond.anchor_tz,
    dayStartMin: bond.day_start_min,
    dayEndMin: bond.day_end_min,
  };

  // Request-time clock seeds the creature's first render so SSR and the client's
  // first paint agree (see Creature.tsx). Reading the clock here is intentional.
  // eslint-disable-next-line react-hooks/purity
  const initialNow = Date.now();

  return (
    <Creature
      bond={config}
      viewerId={user.id}
      names={names}
      initialNow={initialNow}
      initialDino={initialDino}
    />
  );
}
