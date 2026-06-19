/** Full IANA list when available, with the two we care about pinned to the top. */
export function timezoneOptions(): string[] {
  const pinned = ['Asia/Bangkok', 'America/New_York'];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: string[] = (Intl as any).supportedValuesOf ? (Intl as any).supportedValuesOf('timeZone') : [];
  const rest = all.filter((z) => !pinned.includes(z));
  return [...pinned, ...rest];
}

export function guessTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';
}
