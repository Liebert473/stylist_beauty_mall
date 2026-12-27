import { readdirSync, readFileSync } from 'node:fs'
/** Every English phrase inside t(…) on the screens that exist in both languages. */
export function phrases() {
  const files = ['client', 'team', 'lib'].flatMap((d) => readdirSync(`web/src/${d}`).filter((f) => /\.tsx$/.test(f)).map((f) => `web/src/${d}/${f}`)).concat('web/src/main.tsx')
  const out = new Set<string>()
  for (const f of files) {
    const s = readFileSync(f, 'utf8')
    for (const m of s.matchAll(/(?<![\w.$])t\(/g)) {
      let depth = 1, i = m.index + 2, comma = false
      while (depth && i < s.length) {
        const c = s[i]!
        if (c === "'") { let j = i + 1; while (s[j] !== "'") j += s[j] === '\\' ? 2 : 1; const v = s.slice(i + 1, j).replace(/\\(.)/g, '$1'); if (!comma && /[A-Z{+]|\s/.test(v)) out.add(v); i = j }
        else if ('({['.includes(c)) depth++
        else if (')}]'.includes(c)) depth--
        else if (c === ',' && depth === 1) comma = true
        i++
      }
    }
  }
  return [...out].sort()
}
