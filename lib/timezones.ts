/** Full IANA list when available, with the two we care about pinned to the top. */
export function timezoneOptions(): string[] {
  const pinned = ['Asia/Bangkok', 'America/New_York'];
  // @ts-expect-error supportedValuesOf is widely available at runtime
  const all: string[] = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  const rest = all.filter((z) => !pinned.includes(z));
  return [...pinned, ...rest];
}

export function guessTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';
}
