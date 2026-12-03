import { useEffect, useState } from 'react'
import { emptyData } from '../core/data'
import { GarminProvider } from '../garmin'
import { detectLanguage, useT } from '../i18n'
import { DataProvider, loadData, useData } from '../store'
import { Calendar } from './Calendar'
import { leaveField, type Tab } from './common'
import { Install, shouldInstallFirst } from './Install'
import { Me } from './Me'
import { Progress } from './Progress'
import { Recovery } from './Recovery'
import { Setup } from './Setup'
import { Today } from './Today'
import { Update } from './Update'

const TABS: Tab[] = ['today', 'calendar', 'progress', 'me']

export function App() {
  const [loaded, setLoaded] = useState(loadData)
  return <DataProvider key={loaded.status} initial={loaded.status === 'ok' ? loaded.data : emptyData(detectLanguage())}>
    {loaded.status === 'unreadable' ? <Recovery raw={loaded.raw} onFixed={() => setLoaded(loadData())} /> : <GarminProvider><Shell /></GarminProvider>}
  </DataProvider>
}

function Shell() {
  const { t, lang } = useT()
  const { data, saveFailed } = useData()
  const [tab, setTab] = useState<Tab>('today')
  const [taps, setTaps] = useState(0) // remounts the tab, so tapping the current one returns to its first screen
  const [skipInstall, setSkipInstall] = useState(false)
  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const error = saveFailed && <p className="save-error" role="alert">{t.saveFailed}</p>
  if (!data.profile && !skipInstall && shouldInstallFirst()) return <Install onSkip={() => setSkipInstall(true)} />
  if (!data.profile) return <>{error}<Setup onDone={() => setTab('calendar')} /></>
  return <>
    {error}
    {tab === 'today' && !saveFailed && <Update />}
    {tab === 'today' ? <Today key={taps} /> : tab === 'calendar' ? <Calendar key={taps} /> : tab === 'progress' ? <Progress key={taps} /> : <Me key={taps} />}
    <nav className="tabs">{TABS.map(x =>
      <button key={x} type="button" aria-current={x === tab ? 'page' : undefined} onClick={() => { leaveField(); setTab(x); setTaps(taps + 1) }}>{t.tabs[x]}</button>)}</nav>
  </>
}
