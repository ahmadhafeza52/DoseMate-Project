import { t } from './i18n'
import { cues, cycles } from './recurrence.js'

const paths = {
  water:'M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13ZM9 15q0 3 3 3',
  night:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM17 3v6m-3-3h6',
  before:'M4 3v5q3 4 6 0V3M7 3v18m13-18v18m0-18q-6 4-4 9h4M15 16l-3 3 3 3',
  after:'M4 3v5q3 4 6 0V3M7 3v18m13-18v18m0-18q-6 4-4 9h4M12 16l3 3-3 3',
}
export function Directions({ ids }) {
  if (!Array.isArray(ids) || !ids.length) return null
  return <span className="rx-cues">{ids.filter(id => Object.hasOwn(paths,id)).map(id =>
    <span key={id}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[id]}/></svg>{t(cues[id])}</span>)}</span>
}

export function Frequency({ plan }) {
  const cycle = plan.cycle || 'weekly'
  if (cycle === 'two' || cycle === 'three') return t(cycles[cycle])
  return <>{cycle === 'alternate' && t(cycles.alternate)+' · '}{plan.weekdays.map(t).join(', ')}</>
}
