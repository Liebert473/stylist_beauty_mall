import type { Me } from '../../../shared/types.ts'
export const homeOf = (me: { role: Me['role'] } | null | undefined) => (!me || me.role === 'client' ? '/' : me.role === 'stylist' ? '/team' : '/desk')
