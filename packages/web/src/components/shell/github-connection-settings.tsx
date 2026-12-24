import { useRef, useState, type FormEvent } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiGithub } from 'react-icons/fi';
import { appBridge, ask } from '@/lib/hosts/shell/bridge';
import { openTsugiCommunity } from '@/lib/hosts/shell/community';
import { collectLocalManga, snapshotManga } from '@/lib/backup/manga';

export function GithubConnectionSettings() {
  const bridge = appBridge();
  const tokenInput = useRef<HTMLInputElement>(null);
  const [discussing, setDiscussing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const showExport = bridge?.platform === 'windows' && !!bridge.backupStore && !!bridge.reading;

  async function connect() {
    setError('');setDiscussing(true);
    try { await openTsugiCommunity('welcome'); }
    catch { setError(t`Couldn’t open TSUGI Community. Try again.`); }
    finally { setDiscussing(false); }
  }

  async function exportProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = tokenInput.current;
    if (exporting || !confirmed || !field) return;
    if (document.querySelector('.tsugi-chapter-reader')) {
      setError(t`Close the current chapter before exporting manga progress.`);
      return;
    }
    const repository = String(new FormData(event.currentTarget).get('repository') ?? '').trim();
    const token = field.value.trim();
    field.value = '';
    setConfirmed(false);setNotice('');setError('');setExporting(true);
    try {
      const local = await collectLocalManga();
      const backup = snapshotManga(local.map(row => ({ ...row, categories: [] })), []);
      const request = crypto.randomUUID();
      const response = await ask({type:'github-progress-export',request,export:{repository,token,payload:JSON.stringify(backup)}},
        'github-progress-export-result',{matches: result => result.request === request,timeoutMs: 65_000});
      if (!response.file) {
        setError(response.error === 'github-backup-not-private' ? t`TSUGI only exports to an eligible private repository. No upload was sent.`
          : response.error === 'github-backup-token' || response.error === 'github-backup-access' ? t`GitHub rejected the token or destination. Check the repository and Contents permissions.`
          : t`Couldn’t verify the export. Check the destination before retrying.`);
        return;
      }
      const filename = response.file;
      setNotice(t`Saved ${filename} in ${repository}.`);
    } catch {
      setError(t`Couldn’t verify the export. Check the destination before retrying.`);
    } finally {setExporting(false);}
  }

  return <section className="tsugi-app-general" aria-label={t`GitHub`} data-ui="github-connection">
    <h3><FiGithub aria-hidden/><Trans>GitHub</Trans></h3>
    <p><Trans>TSUGI Community replies are public. GitHub sign-in stays in the TSUGI community window and does not grant backup access.</Trans></p>
    {bridge?.communityThreads?.includes('welcome')
      ? <button className="tsugi-read-action" type="button" disabled={discussing} onClick={()=>void connect()}><Trans>Open GitHub sign-in</Trans></button>
      : <p><Trans>Community sign-in is not configured in this build.</Trans></p>}
    {showExport && <details>
      <summary><Trans>Export manga progress to a private repository</Trans></summary>
      <form className="space-y-3" onSubmit={event=>void exportProgress(event)}>
        <p><Trans>Exports manga titles, chapter names, read status, bookmarks and reading positions. No chapter files or account credentials are included.</Trans></p>
        <label><Trans>Private repository (owner/name)</Trans>
          <input required name="repository" className="tsugi-read-input w-full" autoComplete="off" maxLength={140} disabled={exporting}/>
        </label>
        <label><Trans>Fine-grained GitHub token</Trans>
          <input required ref={tokenInput} type="password" className="tsugi-read-input w-full" autoComplete="off" maxLength={256} disabled={exporting}/>
        </label>
        <p><Trans>Use a token limited to this repository with Contents read/write. TSUGI uses it once and does not save it.</Trans></p>
        <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={exporting}/>
          <Trans>Anyone with access to this repository can read my unencrypted backup. If it becomes public, so does its history.</Trans>
        </label>
        <button className="tsugi-read-action" type="submit" disabled={!confirmed||exporting}>
          {exporting ? t`Exporting manga progress…` : t`Export manga progress`}
        </button>
      </form>
    </details>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
