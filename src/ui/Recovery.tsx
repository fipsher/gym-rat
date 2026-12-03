import { useT } from '../i18n'
import { clearData, saveData } from '../store'
import { Heading, RestoreBackup, saveFile } from './common'

export function Recovery({ raw, onFixed }: { raw: string; onFixed(): void }) {
  const { t } = useT()
  return <main className="page">
    <Heading>{t.recovery.title}</Heading>
    <p>{t.recovery.text}</p>
    <button type="button" className="main" onClick={() => void saveFile(new File([raw], 'gym-rat-raw.txt', { type: 'text/plain' })).catch(() => alert(t.me.shareFailed))}>{t.recovery.saveRaw}</button>
    <RestoreBackup label={t.recovery.restore} onRestore={d => { if (saveData(d)) onFixed(); else alert(t.saveFailed) }} />
    <button type="button" className="quiet" onClick={() => { if (confirm(t.recovery.confirm)) { clearData(); onFixed() } }}>{t.recovery.startAgain}</button>
  </main>
}
