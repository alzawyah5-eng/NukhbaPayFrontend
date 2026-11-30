import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TransferStage, transferInventory, isTransferScreen, type TransferScreen } from './TransferStage';
import { mayShowLiveTransferScreen, previewOutcomes, sampleAmountMinor, sampleTransferAmounts } from './transferJourney';
import './transfer.css';

const base = '/kiosk-api/remittance';
const logoutUrl = 'https://stg-id.uaepass.ae/idshub/logout?redirect_uri=https%3A%2F%2Fstaging.nukhbapay.com%2Fkiosk';
type Configuration = { available: boolean; identityOnly?: boolean; executionEnabled?: boolean };
type Field = { id?: string; type: string; label?: string; value?: string };
const initialValues = Object.fromEntries(transferInventory.flatMap(page => [...page.left, ...page.right] as Field[])
  .filter(block => block.type === 'field' && block.id).map(block => [block.id!, block.value ?? '']));
initialValues.send_amount = 'AED 500.00';
async function api<T>(path: string, body?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(base + '/' + path, { credentials: 'same-origin', cache: 'no-store', signal: signal ?? null,
    ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new Error('The identity sandbox is unavailable. Please try again or ask for help.');
  return result as T;
}
export function RemittanceFlow({ onExit, preview = false, initialScreen = '' }: {
  onExit: () => void; preview?: boolean; initialScreen?: string;
}) {
  const [screen, setScreen] = useState<TransferScreen>(() => preview && isTransferScreen(initialScreen) ? initialScreen : 'mt_start');
  const [config, setConfig] = useState<Configuration>();
  const [verified, setVerified] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() => preview ? { ...initialValues } : {});
  const [minor, setMinor] = useState(50_000);
  const [route, setRoute] = useState('Bank account');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [quoteExpires, setQuoteExpires] = useState<number>();
  const [now, setNow] = useState(Date.now());
  const [edit, setEdit] = useState<{ id: string; label: string }>();
  const [entry, setEntry] = useState('');
  const [editError, setEditError] = useState('');
  const returnTo = useRef<TransferScreen>('mt_start');
  const onExitRef = useRef(onExit);
  const pending = useRef(false);
  const inFlight = useRef<AbortController | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  onExitRef.current = onExit;
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    void api<Configuration>('config', undefined, controller.signal).then(async result => {
      if (controller.signal.aborted) return;
      setConfig(result);
      if (!result.available) return;
      const session = await api<{ state: string }>('session', undefined, controller.signal);
      if (controller.signal.aborted) return;
      if (session.state === 'VERIFIED') { setVerified(true); setScreen('mt_kyc_pending'); }
      else if (new URLSearchParams(location.search).get('transfer') === 'verification-failed') setScreen('mt_auth_expired');
    }).catch(() => { if (!controller.signal.aborted) setConfig({ available: false }); });
    return () => { controller.abort(); inFlight.current?.abort(); };
  }, [preview]);
  async function endSession(exit = false) {
    if (pending.current) return;
    inFlight.current?.abort(); pending.current = true; setBusy(true);
    setEdit(undefined); setValues({}); setVerified(false); setMinor(50_000); setRoute('Bank account'); setQuoteExpires(undefined);
    try {
      if (!preview) {
        const result = await api<{ logoutUrl?: string } | undefined>('end', {}, AbortSignal.timeout(5000));
        if (result?.logoutUrl === logoutUrl) { location.assign(logoutUrl); return; }
      }
      setScreen('mt_end'); setMessage('');
      if (exit) onExitRef.current();
    } catch {
      if (exit) { onExitRef.current(); return; }
      setScreen('mt_safe_exit'); setMessage('The local screen is cleared. Server sign-out could not be confirmed; the session expires automatically. Retry End session.');
    } finally { pending.current = false; setBusy(false); }
  }
  const endRef = useRef(endSession); endRef.current = endSession;
  useEffect(() => {
    let idle: number;
    const reset = () => { window.clearTimeout(idle); idle = window.setTimeout(() => { void endRef.current(true); }, 120_000); };
    reset(); window.addEventListener('pointerdown', reset); window.addEventListener('keydown', reset);
    return () => { clearTimeout(idle); window.removeEventListener('pointerdown', reset); window.removeEventListener('keydown', reset); };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { if (edit && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [edit]);
  async function authorize(target: TransferScreen) {
    if (pending.current) return;
    if (!config?.available) { setMessage('UAE PASS is unavailable at this address. The supplied screens are available in Sample preview.'); return; }
    pending.current = true; setBusy(true); setMessage('');
    const controller = new AbortController(); inFlight.current = controller; setScreen(target);
    try {
      const result = await api<{ url: string }>('verify', {}, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]));
      const destination = new URL(result.url);
      if (destination.origin !== 'https://stg-id.uaepass.ae' || destination.pathname !== '/idshub/authorize') throw new Error('Unexpected identity provider response.');
      location.assign(destination.href);
    } catch (error) { if (!controller.signal.aborted) { setScreen('mt_auth_expired'); setMessage((error as Error).message); } }
    finally { pending.current = false; setBusy(false); }
  }
  function navigate(requested: string, label = '') {
    if (busy) return;
    const aliases: Record<string, string> = { help: 'mt_support', safe_exit: 'mt_safe_exit', track: 'mt_track', resume: returnTo.current };
    const target = aliases[requested] ?? requested; setMessage('');
    if (target === 'more' && screen !== 'more') { void endSession(true); return; }
    if (!isTransferScreen(target)) { setMessage('Return to services to choose another service.'); return; }
    if (target === 'mt_end') { void endSession(); return; }
    if (['mt_support', 'mt_safe_exit'].includes(target) && !['mt_support', 'mt_safe_exit'].includes(screen)) returnTo.current = screen;
    if (!preview) {
      if (['mt_pass_wait', 'mt_return_wait'].includes(target) && ['mt_pass_signup', 'mt_pass_signin'].includes(screen)) { void authorize(target); return; }
      if (['mt_kyc_pending', 'mt_kyc_check'].includes(target) && verified) {
        setScreen('mt_kyc_pending'); setMessage('UAE PASS identity is verified. Document verification, address evidence and compliance approval are still pending.'); return;
      }
      if (screen === 'mt_id_front' && target === 'mt_id_back') {
        setMessage('Document scanning is not connected. No document has been captured. Use UAE PASS to test identity authentication.'); return;
      }
      if (!mayShowLiveTransferScreen(target, verified)) { setMessage('This step requires document verification and KYC approval. Payments and transfers remain disabled.'); return; }
    } else {
      if (screen === 'mt_destination' && target === 'mt_payout' && label !== 'India') {
        setMessage('The supplied sample quote uses the India route. Other destinations need their own live routes and quotes.'); return;
      }
      if (screen === 'mt_amount' && target === 'mt_amount') {
        const next = sampleAmountMinor(label);
        if (next) { setMinor(next); setValues(current => ({ ...current, send_amount: sampleTransferAmounts(next).send })); }
        return;
      }
      if (target === 'mt_recipient_cash') setRoute('Cash pickup');
      if (target === 'mt_recipient_wallet') setRoute('Mobile wallet');
      if (target === 'mt_recipients' || target === 'mt_recipient_bank') setRoute('Bank account');
      if (screen === 'mt_recipient_confirm' && target === 'mt_recipient_bank') {
        setScreen(route === 'Cash pickup' ? 'mt_recipient_cash' : route === 'Mobile wallet' ? 'mt_recipient_wallet' : 'mt_recipient_bank'); return;
      }
      if (['mt_review', 'mt_payment'].includes(target) && quoteExpires !== undefined && quoteExpires <= Date.now()) { setScreen('mt_quote_expired'); return; }
      if (target === 'mt_quote') setQuoteExpires(Date.now() + 120_000);
    }
    if (target === screen) { setMessage(preview ? 'Use a simulated outcome below to review the next state. No real request is running.' : 'No new verified result is available.'); return; }
    setScreen(target);
  }
  function editField(id: string, label: string) {
    if (!preview) { setMessage('Document and profile collection are not enabled in this identity sandbox.'); return; }
    setEntry(id === 'send_amount' ? (minor / 100).toFixed(2) : values[id] ?? ''); setEditError(''); setEdit({ id, label });
  }
  function saveField(event: FormEvent) {
    event.preventDefault(); if (!edit) return;
    const value = entry.trim();
    if (!value || /[\u0000-\u001f\u007f]/.test(value)) { setEditError('Enter a sample value.'); return; }
    if (edit.id === 'send_amount') {
      const next = sampleAmountMinor(value);
      if (!next) { setEditError('Enter AED 0.01 to AED 99,999.99, with at most two decimal places.'); return; }
      setMinor(next); setQuoteExpires(undefined); setValues(current => ({ ...current, send_amount: sampleTransferAmounts(next).send }));
    } else setValues(current => ({ ...current, [edit.id]: value }));
    setEdit(undefined);
  }
  const amounts = sampleTransferAmounts(minor);
  const pairs: Record<string, string> = { Recipient: values.recipient_name ?? 'A. Recipient', Country: 'India',
    Destination: screen === 'mt_review' ? `India • ${route}` : 'India', Method: route, 'Receive method': route, Purpose: values.transfer_purpose ?? 'Family support',
    Relationship: values.recipient_relationship ?? 'Family member', 'Residential address': values.profile_address ?? 'Not provided',
    Residence: values.profile_address ?? 'Not provided', Occupation: values.profile_occupation ?? 'Not provided',
    Account: route === 'Cash pickup' ? 'Selected pickup location' : '•••• ' + (values[route === 'Mobile wallet' ? 'recipient_wallet_id' : 'recipient_account']?.replace(/\D/g, '').slice(-4) || '6789'),
    'Fee / total paid': `${amounts.fee} / ${amounts.total}`,
    Email: values.profile_email ?? 'customer@example.invalid', Mobile: values.profile_phone ?? 'Not provided' };
  const outcomes = preview ? previewOutcomes[screen] ?? [] : [];
  const title = transferInventory.find(page => page.key === screen)?.title ?? 'Money transfer';
  return <section className="transfer-flow" aria-label="Money transfer">
    <div className="transfer-mode" role="note">
      <strong>{preview ? 'Sample preview · fictional data · no transactions' : 'UAE PASS identity sandbox · payments and transfers disabled'}</strong>
      {preview ? <label>Screen <select aria-label="Preview screen" value={screen} onChange={event => {
        if (isTransferScreen(event.target.value)) { setScreen(event.target.value); setMessage(''); }
      }}>{transferInventory.map(page => <option key={page.key} value={page.key}>{page.title}</option>)}</select></label>
        : <a href="/kiosk?preview=1&screen=mt_start" target="_blank" rel="noopener noreferrer">Explore sample screens</a>}
      {preview && <button type="button" onClick={() => { setValues({ ...initialValues }); setMinor(50_000); setRoute('Bank account'); setQuoteExpires(undefined); setScreen('mt_start'); setMessage(''); }}>Reset sample</button>}
    </div>
    <h1 className="transfer-sr-only">{title}</h1>
    <div className="transfer-stage" aria-busy={busy}>
      <TransferStage screen={screen} preview={preview} busy={busy} values={values} pairs={pairs} amounts={amounts}
        quoteSeconds={Math.max(0, Math.ceil(((quoteExpires ?? now + 120_000) - now) / 1000))} onNavigate={navigate} onEdit={editField}/>
    </div>
    {busy && <div className="transfer-feedback" role="status">Connecting securely to UAE PASS…</div>}
    {message && <div className="transfer-feedback" role="status"><span>{message}</span><button type="button" onClick={() => setMessage('')} aria-label="Dismiss message">Dismiss</button></div>}
    {!preview && verified && <div className="transfer-identity-status" role="status">UAE PASS identity verified. Date of birth, ID issue/expiry dates and address still require separate verification. KYC is pending.</div>}
    {outcomes.length > 0 && <div className="transfer-outcomes"><strong>Simulate an outcome</strong>{outcomes.map(([label, target]) => <button key={label} type="button" onClick={() => {
      if (isTransferScreen(target)) { setScreen(target); setMessage('Sample outcome only. No real verification, payment or transfer occurred.'); }
    }}>{label}</button>)}</div>}
    {edit && <dialog ref={dialog} className="transfer-editor" aria-labelledby="transfer-edit-title" onClose={() => setEdit(undefined)}>
      <form onSubmit={saveField}><h2 id="transfer-edit-title">{edit.label}</h2><p>Sample preview only. Enter fictional details.</p>
        <label htmlFor="transfer-entry">{edit.label}<input id="transfer-entry" autoFocus autoComplete="off" value={entry} maxLength={128}
          inputMode={edit.id === 'send_amount' ? 'decimal' : 'text'} onChange={event => setEntry(event.target.value)}/></label>
        {editError && <p role="alert">{editError}</p>}<div><button type="button" onClick={() => setEdit(undefined)}>Cancel</button><button type="submit">Save sample</button></div>
      </form></dialog>}
  </section>;
}
