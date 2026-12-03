import { useT } from '../i18n'
import { Heading } from './common'

/** iPhone browser tab, not the installed app. */
export const shouldInstallFirst = () =>
  /iPhone/.test(navigator.userAgent)
  && !(navigator as { standalone?: boolean }).standalone
  && !globalThis.matchMedia?.('(display-mode: standalone)').matches

export function Install({ onSkip }: { onSkip(): void }) {
  const { t } = useT()
  return <main className="page">
    <Heading>{t.install.title}</Heading>
    <p className="muted">{t.install.why}</p>
    <ol className="box list">{t.install.steps.map(s => <li key={s}>{s}</li>)}</ol>
    <button type="button" className="quiet" onClick={onSkip}>{t.install.skip}</button>
  </main>
}
