/** Normalises a Myanmar mobile number (or any +number) to E.164. Returns null when it can't be a phone number. */
export const normalPhone = (raw: string): string | null => {
  const ascii = raw.replace(/[၀-၉]/g, (c) => String(c.charCodeAt(0) - 0x1040))
  let s = ascii.replace(/[^\d+]/g, '')
  if (s.startsWith('00')) s = '+' + s.slice(2)
  if (s.startsWith('+95')) s = '+95' + s.slice(3).replace(/^0/, '')
  else if (s.startsWith('+')) return /^\+[1-9]\d{7,14}$/.test(s) ? s : null
  else if (s.startsWith('959')) s = '+' + s
  else if (s.startsWith('09')) s = '+95' + s.slice(1)
  else if (/^9\d{7,9}$/.test(s)) s = '+95' + s
  return /^\+959\d{7,9}$/.test(s) ? s : null
}
/** +959420118220 → 09 420 118 220 */
export const showPhone = (p: string | null | undefined) =>
  !p ? '' : p.startsWith('+959') ? '09 ' + p.slice(4).replace(/(\d{3})(?=\d)/g, '$1 ').trim() : p
