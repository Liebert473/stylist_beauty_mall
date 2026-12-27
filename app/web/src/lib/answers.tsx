import type { Answers } from '../../../shared/rules.ts'
import { useT } from './i18n.tsx'
/** What the client told us, as short lines. */
export function useAnswers() {
  const t = useT()
  return (a: Answers): { s: string; warn?: boolean }[] => [
    a.hair && { s: t({ short: 'Short hair', shoulder: 'Hair to the shoulder', long: 'Long hair' }[a.hair]) },
    a.gel && { s: t('Old gel to take off') },
    a.lash && { s: t(a.lash === 'new' ? 'New lash set' : 'Lash refill') },
    a.allergy && { s: t('Eye allergy or sore eyes'), warn: true },
    a.therapist && a.therapist !== 'any' && { s: t(a.therapist === 'female' ? 'Wants a woman therapist' : 'Wants a man therapist') },
    ...(a.health ?? []).map((h) => ({ s: t({ pregnant: 'Pregnant or breastfeeding', allergy: 'Allergies or sensitive skin', medicine: 'Taking medicine every day' }[h]), warn: true })),
    a.event && { s: t({ wedding: 'For a wedding', party: 'For a party', photos: 'For photos', other: 'For an event' }[a.event]) },
    a.note && { s: `“${a.note}”` },
  ].filter((x): x is { s: string; warn?: boolean } => !!x)
}
