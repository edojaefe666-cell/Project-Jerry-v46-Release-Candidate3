import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Clock3, Download, FileKey2, KeyRound, LockKeyhole, RefreshCw, ShieldCheck, UserCheck, Users, X } from 'lucide-react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { apiJson } from '../lib/apiClient';
import { auth } from '../lib/firebase';
import { DeviceManagement } from './DeviceManagement';
import { getOrCreateJerryDeviceId } from '../lib/deviceIdentity';
import { signNativeApprovalDecisionRequest } from '../lib/nativeDeviceSigning';
import { reauthenticateApprovalOwner } from '../lib/approvalReauthentication';

interface ApprovalRequest { id: string; action: string; summary: string; amountUsd?: number; scope?: Record<string, unknown>; scopeHash?: string; status: 'pending' | 'approved' | 'rejected'; createdAt: string; decidedAt?: string; decidedBy?: string; }
interface Contact { id: string; name: string; email: string; purpose: string; status: 'active' | 'revoked'; createdAt: string; updatedAt: string; }
interface AuditEntry { seq: number; actorUid?: string; event: string; details: unknown; createdAt: string; previousHash: string; entryHash: string; }

type Panel = 'approvals' | 'backup' | 'contacts' | 'sessions' | 'audit' | 'provider-usage' | 'devices';

export function SecurityApprovals() {
  const [panel, setPanel] = useState<Panel>('approvals');
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState('financial_commitment');
  const [summary, setSummary] = useState('');
  const [amountUsd, setAmountUsd] = useState('');
  const [btcScope, setBtcScope] = useState({ destination: '', amount: '', fee: '' });
  const [creating, setCreating] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactForm, setContactForm] = useState({ name: '', email: '', purpose: '' });
  const [contactReactivationApprovals, setContactReactivationApprovals] = useState<Record<string, string>>({});
  const [contactMessage, setContactMessage] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreApprovalId, setRestoreApprovalId] = useState('');
  const [backupText, setBackupText] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [integrity, setIntegrity] = useState<{ status: 'verified' | 'failed' | 'unavailable'; entries: number; error?: string } | null>(null);
  const [providerUsage, setProviderUsage] = useState<any>(null);
  const [session, setSession] = useState<any>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [credentialMessage, setCredentialMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true); setError(null);
    try { const query = status === 'all' ? '' : `?status=${status}`; setApprovals((await apiJson<{ approvals: ApprovalRequest[] }>(`/api/security/approvals${query}`)).approvals); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load approvals.'); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { if (panel === 'approvals') void loadApprovals(); }, [panel, loadApprovals]);

  const createApproval = async () => {
    if (!summary.trim()) return; setCreating(true); setError(null);
    try { await apiJson('/api/security/approvals', { method: 'POST', body: JSON.stringify({ action, summary: summary.trim(), ...(amountUsd.trim() ? { amountUsd: Number(amountUsd) } : {}), ...(action === 'bitcoin_transfer' ? { scope: { asset: 'BTC', network: 'Bitcoin Mainnet', destination: btcScope.destination.trim(), amount: Number(btcScope.amount), fee: Number(btcScope.fee) } } : action === 'high_impact_change' ? { scope: { operation: 'security_backup_restore' } } : {}) }) }); setSummary(''); setAmountUsd(''); setBtcScope({ destination: '', amount: '', fee: '' }); setStatus('pending'); await loadApprovals(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not create approval.'); }
    finally { setCreating(false); }
  };
  const decide = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      const owner = auth.currentUser;
      if (!owner) throw new Error('Sign in as the Jerry owner before deciding an approval.');
      await reauthenticateApprovalOwner(owner);
      if (auth.currentUser?.uid !== owner.uid) {
        throw new Error('The Jerry owner identity changed. No approval decision was sent.');
      }
      if (typeof window !== 'undefined' && window.JerryNativeAuth) {
        const ownerUid = owner.uid;
        const deviceId = getOrCreateJerryDeviceId();
        const signed = await signNativeApprovalDecisionRequest(ownerUid, deviceId, id, decision);
        await apiJson(
          `/api/security/approvals/${id}/decision`,
          { method: 'POST', headers: { 'X-Jerry-Device-Proof': signed.proofHeader }, body: signed.body },
        );
      } else {
        await apiJson(`/api/security/approvals/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision }) });
      }
      await loadApprovals();
    } catch (err) { setError(err instanceof Error ? err.message : 'Approval decision failed.'); }
  };

  const loadContacts = useCallback(async () => { try { setContacts((await apiJson<{ contacts: Contact[] }>('/api/security/contacts')).contacts); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load approved contacts.'); } }, []);
  const addContact = async () => { if (!contactForm.name.trim() || !contactForm.email.trim() || !contactForm.purpose.trim()) return; try { await apiJson('/api/security/contacts', { method: 'POST', body: JSON.stringify(contactForm) }); setContactForm({ name: '', email: '', purpose: '' }); await loadContacts(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not add contact.'); } };
  const toggleContact = async (contact: Contact) => {
    try {
      if (contact.status === 'active') {
        await apiJson('/api/security/contacts/' + contact.id + '/status', { method: 'POST', body: JSON.stringify({ status: 'revoked' }) });
        setContactMessage(contact.name + ' was revoked.');
        await loadContacts();
        return;
      }
      const approvalId = contactReactivationApprovals[contact.id];
      if (!approvalId) {
        const created = await apiJson<{ approval: ApprovalRequest }>('/api/security/approvals', {
          method: 'POST',
          body: JSON.stringify({
            action: 'high_impact_change',
            summary: 'Reactivate external-share contact ' + contact.email,
            scope: { operation: 'approved_contact_reactivation', contactId: contact.id },
          }),
        });
        setContactReactivationApprovals(current => ({ ...current, [contact.id]: created.approval.id }));
        setContactMessage('Reactivation approval requested for ' + contact.name + '. Open Approvals, approve that exact request, return here, then press Reactivate.');
        return;
      }
      const approvedRequests = await apiJson<{ approvals: ApprovalRequest[] }>('/api/security/approvals?status=approved');
      if (!approvedRequests.approvals.some(item => item.id === approvalId)) {
        setContactMessage('The reactivation request is not approved yet. Open Approvals, approve that exact request, then return here.');
        return;
      }
      await apiJson('/api/security/contacts/' + contact.id + '/status', {
        method: 'POST',
        body: JSON.stringify({ status: 'active', approvalId }),
      });
      setContactReactivationApprovals(current => {
        const next = { ...current };
        delete next[contact.id];
        return next;
      });
      setContactMessage(contact.name + ' was reactivated using its one-time owner approval.');
      await loadContacts();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update contact.');
      if (contact.status === 'revoked' && contactReactivationApprovals[contact.id]) {
        setContactReactivationApprovals(current => {
          const next = { ...current };
          delete next[contact.id];
          return next;
        });
      }
    }
  };
  useEffect(() => { if (panel === 'contacts') void loadContacts(); }, [panel, loadContacts]);

  const loadAudit = useCallback(async () => {
    setError(null);
    setIntegrity(null);
    try {
      const [auditResponse, integrityResponse] = await Promise.all([
        apiJson<{ entries: AuditEntry[] }>('/api/security/audit?limit=100'),
        apiJson<{ valid: boolean; count: number }>('/api/security/audit/integrity'),
      ]);
      if (!Array.isArray(auditResponse.entries) ||
          typeof integrityResponse.valid !== 'boolean' ||
          !Number.isSafeInteger(integrityResponse.count) ||
          integrityResponse.count < 0) {
        throw new Error('Audit verification response is incomplete or malformed.');
      }
      setAudit(auditResponse.entries);
      setIntegrity({
        status: integrityResponse.valid ? 'verified' : 'failed',
        entries: integrityResponse.count,
      });
    } catch (e) {
      setIntegrity({
        status: 'unavailable',
        entries: 0,
        error: e instanceof Error ? e.message : 'Could not verify audit integrity.',
      });
      setError(e instanceof Error ? e.message : 'Could not load audit.');
    }
  }, []);
  useEffect(() => { if (panel === 'audit') void loadAudit(); }, [panel, loadAudit]);
  const loadProviderUsage = useCallback(async () => { setError(null); try { setProviderUsage(await apiJson('/api/security/provider-usage?days=30')); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load provider usage.'); } }, []);
  useEffect(() => { if (panel === 'provider-usage') void loadProviderUsage(); }, [panel, loadProviderUsage]);
  const loadSession = useCallback(async () => { try { setSession(await apiJson('/api/security/session')); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load session.'); } }, []);
  useEffect(() => { if (panel === 'sessions') void loadSession(); }, [panel, loadSession]);

  const createBackup = async () => { setBackupBusy(true); setError(null); try { const data = await apiJson<{ backup: string; createdAt: string }>('/api/security/backup', { method: 'POST', body: JSON.stringify({ passphrase: backupPassphrase }) }); setBackupText(data.backup); const blob = new Blob([data.backup], { type: 'application/octet-stream' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `jerry-secure-backup-${data.createdAt.slice(0,10)}.jerrybackup`; a.click(); URL.revokeObjectURL(a.href); } catch (e) { setError(e instanceof Error ? e.message : 'Backup failed.'); } finally { setBackupBusy(false); } };
  const restoreBackup = async () => { setRestoreBusy(true); setError(null); try { await apiJson('/api/security/restore', { method: 'POST', body: JSON.stringify({ backup: backupText, passphrase: restorePassphrase, confirm: 'RESTORE_JERRY', approvalId: restoreApprovalId.trim() }) }); window.location.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Restore failed.'); } finally { setRestoreBusy(false); } };
  const loadBackupFile = async (file: File) => { setBackupText(await file.text()); };

  const rotatePassword = async () => {
    setCredentialMessage(null); setError(null);
    const user = auth.currentUser;
    if (!user || user.providerData.every((p) => p.providerId !== 'password')) { setError('This Firebase account does not use an email/password credential. Google-managed credentials must be changed through Google.'); return; }
    if (passwords.next.length < 14 || passwords.next !== passwords.confirm) { setError('New password must be at least 14 characters and both entries must match.'); return; }
    try { await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', passwords.current)); await updatePassword(user, passwords.next); setPasswords({ current: '', next: '', confirm: '' }); setCredentialMessage('Password rotated successfully. Other Firebase refresh sessions should be revoked from the Sessions panel.'); } catch (e) { setError(e instanceof Error ? e.message : 'Credential rotation failed.'); }
  };
  const revokeAll = async () => { setSessionBusy(true); try { const result = await apiJson<{ message: string }>('/api/security/sessions/revoke-all', { method: 'POST', body: '{}' }); setCredentialMessage(result.message); await auth.currentUser?.getIdToken(true); } catch (e) { setError(e instanceof Error ? e.message : 'Session revocation failed.'); } finally { setSessionBusy(false); } };

  const panels: Array<[Panel, string, ReactNode]> = [
    ['approvals', 'Approvals', <ShieldCheck className="h-4 w-4" />],
    ['devices', 'Trusted Devices', <Users className="h-4 w-4" />],
    ['backup', 'Backup & Recovery', <LockKeyhole className="h-4 w-4" />],
    ['contacts', 'Approved Contacts', <Users className="h-4 w-4" />],
    ['sessions', 'Sessions & Credential', <KeyRound className="h-4 w-4" />],
    ['audit', 'Audit Integrity', <FileKey2 className="h-4 w-4" />],
    ['provider-usage', 'Provider Budgets', <Clock3 className="h-4 w-4" />],
  ];

  return <section className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
    <div className="rounded-2xl border border-emerald-500/20 bg-slate-950/70 p-6 shadow-xl shadow-emerald-950/10">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-400"><ShieldCheck className="h-6 w-6" /></div><h1 className="text-2xl font-semibold text-white">Jerry Security Center</h1></div><p className="mt-2 max-w-3xl text-sm text-slate-400">Approvals, encrypted recovery, approved sharing contacts, session controls, credential rotation, and tamper-evident audit verification.</p></div><button onClick={() => window.location.reload()} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button></div>
    </div>
    <div className="flex flex-wrap gap-2">{panels.map(([id, label, icon]) => <button key={id} onClick={() => setPanel(id)} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${panel === id ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}>{icon}{label}</button>)}</div>
    {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">{error}</div>}

    {panel === 'devices' && <DeviceManagement />}
    {panel === 'approvals' && <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><div className="mb-4"><h2 className="text-sm font-semibold text-white">Request owner approval</h2><p className="mt-1 text-xs text-slate-500">Create a durable approval before Jerry performs a high-impact action. The resulting approval ID is the authorization token passed to the execution boundary.</p></div><div className="grid gap-3 md:grid-cols-[180px_1fr_140px_auto]"><select value={action} onChange={e => setAction(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"><option value="financial_commitment">Financial commitment</option><option value="bitcoin_transfer">Bitcoin transfer</option><option value="outgoing_payment">Outgoing payment</option><option value="purchase">Purchase</option><option value="subscription">Subscription</option><option value="contract">Contract</option><option value="confidential_external_share">Confidential share</option><option value="high_impact_change">High-impact change</option></select><input value={summary} onChange={e => setSummary(e.target.value)} placeholder="What exactly is Jerry asking permission to do?" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input value={amountUsd} onChange={e => setAmountUsd(e.target.value)} inputMode="decimal" placeholder="USD amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/>{action === 'bitcoin_transfer' && <><input value={btcScope.destination} onChange={e => setBtcScope({...btcScope,destination:e.target.value})} placeholder="Bitcoin destination address" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input value={btcScope.amount} onChange={e => setBtcScope({...btcScope,amount:e.target.value})} inputMode="decimal" placeholder="BTC amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input value={btcScope.fee} onChange={e => setBtcScope({...btcScope,fee:e.target.value})} inputMode="decimal" placeholder="BTC fee" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/></>}<button disabled={!summary.trim() || creating} onClick={() => void createApproval()} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{creating ? 'Creating…' : 'Request approval'}</button></div></div>
      <div className="flex flex-wrap gap-2">{(['pending','approved','rejected','all'] as const).map(v => <button key={v} onClick={() => setStatus(v)} className={`rounded-lg px-4 py-2 text-xs font-medium ${status === v ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30' : 'bg-slate-900 text-slate-400'}`}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div>
      {loading ? <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-sm text-slate-500">Loading approvals…</div> : <div className="space-y-3">{approvals.map(a => <article key={a.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><span className="rounded-full bg-slate-800 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-300">{a.action.replaceAll('_',' ')}</span><h2 className="mt-3 text-sm font-medium text-white">{a.summary}</h2><p className="mt-1 text-xs text-slate-500">Approval ID: <span className="font-mono">{a.id}</span> · {new Date(a.createdAt).toLocaleString()}{a.amountUsd != null ? ` · $${a.amountUsd.toLocaleString()} USD` : ''}</p></div>{a.status === 'pending' && <div className="flex gap-2"><button onClick={() => void decide(a.id,'rejected')} className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs text-rose-300"><X className="h-3.5 w-3.5"/> Reject</button><button onClick={() => void decide(a.id,'approved')} className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950"><Check className="h-3.5 w-3.5"/> Approve</button></div>}</div>{a.status === 'approved' && <div className="mt-4 text-xs text-emerald-400"><ShieldCheck className="mr-1 inline h-3.5 w-3.5"/> Approved · {a.decidedAt ? new Date(a.decidedAt).toLocaleString() : ''}</div>}</article>)}</div>}
    </div>}

    {panel === 'backup' && <div className="grid gap-5 lg:grid-cols-2"><div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-4"><h2 className="text-sm font-semibold text-white">Create encrypted backup</h2><p className="text-xs text-slate-500">AES-256-GCM encrypted with a memory-hard scrypt-derived key. Jerry never stores the passphrase.</p><input type="password" value={backupPassphrase} onChange={e => setBackupPassphrase(e.target.value)} placeholder="Backup passphrase (12+ characters)" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><button disabled={backupBusy || backupPassphrase.length < 12} onClick={() => void createBackup()} className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"><Download className="h-4 w-4"/>{backupBusy ? 'Encrypting…' : 'Create & download backup'}</button>{backupText && <textarea readOnly value={backupText} className="h-28 w-full rounded-lg border border-slate-800 bg-slate-900 p-2 font-mono text-[10px] text-slate-400"/>}</div><div className="rounded-xl border border-amber-500/20 bg-slate-950/60 p-5 space-y-4"><h2 className="text-sm font-semibold text-white">Restore Jerry</h2><p className="text-xs text-amber-300">Restoration replaces the persisted workspace and security records. Idempotency history is cleared intentionally to prevent replaying old mutations.</p><input ref={fileRef} type="file" accept=".jerrybackup,.txt,application/octet-stream" onChange={e => e.target.files?.[0] && void loadBackupFile(e.target.files[0])} className="w-full text-xs text-slate-400"/><input type="password" value={restorePassphrase} onChange={e => setRestorePassphrase(e.target.value)} placeholder="Backup passphrase" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input type="text" value={restoreApprovalId} onChange={e => setRestoreApprovalId(e.target.value)} placeholder="Approved high-impact change ID" className="w-full rounded-lg border border-amber-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-200"/><label className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" id="restore-confirm" checked={restoreConfirmed} onChange={e => setRestoreConfirmed(e.target.checked)}/> I understand this replaces Jerry's current persisted workspace.</label><button disabled={restoreBusy || !backupText || restorePassphrase.length < 12 || !restoreConfirmed || !restoreApprovalId.trim()} onClick={() => void restoreBackup()} className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{restoreBusy ? 'Restoring…' : 'Restore backup'}</button></div></div>}

    {panel === 'contacts' && <div className="space-y-5"><div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="text-sm font-semibold text-white">Approved external-share contacts</h2><p className="mt-1 text-xs text-slate-500">Only contacts explicitly approved here should be eligible for confidential external sharing. The actual share operation must still carry an approved action ID.</p><div className="mt-4 grid gap-3 md:grid-cols-3"><input value={contactForm.name} onChange={e => setContactForm({...contactForm,name:e.target.value})} placeholder="Name" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input value={contactForm.email} onChange={e => setContactForm({...contactForm,email:e.target.value})} placeholder="Email" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input value={contactForm.purpose} onChange={e => setContactForm({...contactForm,purpose:e.target.value})} placeholder="Permitted purpose" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/></div><button onClick={() => void addContact()} className="mt-3 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950">Add approved contact</button></div><div className="space-y-2">{contactMessage && <p className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs text-slate-300">{contactMessage}</p>}{contacts.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"><div><div className="flex items-center gap-2 text-sm text-white"><UserCheck className="h-4 w-4 text-emerald-400"/>{c.name}<span className={`rounded-full px-2 py-0.5 text-[10px] ${c.status === 'active' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>{c.status}</span></div><div className="mt-1 text-xs text-slate-500">{c.email} · {c.purpose}</div><div className="mt-1 font-mono text-[10px] text-slate-700">{c.id}</div></div><button onClick={() => void toggleContact(c)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">{c.status === 'active' ? 'Revoke' : contactReactivationApprovals[c.id] ? 'Reactivate (after approval)' : 'Request reactivation approval'}</button></div>)}</div></div>}

    {panel === 'sessions' && <div className="grid gap-5 lg:grid-cols-2"><div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-3"><h2 className="text-sm font-semibold text-white">Current Firebase session</h2>{session ? <><div className="text-xs text-slate-400">{session.email ?? session.uid}</div><div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500"><div>Provider<br/><span className="text-slate-200">{session.provider ?? 'unknown'}</span></div><div>Issued<br/><span className="text-slate-200">{session.issuedAt ? new Date(session.issuedAt*1000).toLocaleString() : '—'}</span></div><div>Expires<br/><span className="text-slate-200">{session.expiresAt ? new Date(session.expiresAt*1000).toLocaleString() : '—'}</span></div><div>UID<br/><span className="font-mono text-slate-200">{session.uid}</span></div></div></> : <p className="text-xs text-slate-500">Loading…</p>}<button disabled={sessionBusy} onClick={() => void revokeAll()} className="mt-2 rounded-lg border border-rose-500/30 px-4 py-2 text-xs text-rose-300">{sessionBusy ? 'Revoking…' : 'Revoke all Firebase refresh sessions'}</button></div><div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-3"><h2 className="text-sm font-semibold text-white">Credential rotation</h2><p className="text-xs text-slate-500">For email/password Firebase accounts, re-authenticate before changing the password. Google-managed accounts must be changed with Google.</p><input type="password" value={passwords.current} onChange={e => setPasswords({...passwords,current:e.target.value})} placeholder="Current password" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input type="password" value={passwords.next} onChange={e => setPasswords({...passwords,next:e.target.value})} placeholder="New password (14+ characters)" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><input type="password" value={passwords.confirm} onChange={e => setPasswords({...passwords,confirm:e.target.value})} placeholder="Confirm new password" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"/><button onClick={() => void rotatePassword()} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950">Rotate password</button>{credentialMessage && <div className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-300">{credentialMessage}</div>}</div></div>}

    {panel === 'provider-usage' && <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-white">Provider budget ledger</h2><p className="mt-1 text-xs text-slate-500">Owner-only view · last 30 days · ambiguous reservations remain charged until independently reconciled.</p></div><button onClick={() => void loadProviderUsage()} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Refresh ledger</button></div>
      {!providerUsage ? <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-xs text-slate-500">Loading provider ledger…</div> : <>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><h3 className="text-xs font-semibold text-white">Daily token accounting</h3><div className="mt-3 space-y-2">{providerUsage.tokens.daily.map((d: any) => <div key={d.day} className="rounded-lg bg-slate-900 p-3"><div className="flex justify-between text-xs text-slate-300"><span>{d.day}</span><span>Limit {Number(d.dailyLimitTokens).toLocaleString()}</span></div><div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-500"><span>Reserved: <b className="text-amber-300">{Number(d.reservedTokens).toLocaleString()}</b></span><span>Settled: <b className="text-emerald-300">{Number(d.actualTokens).toLocaleString()}</b></span></div></div>)}{providerUsage.tokens.daily.length === 0 && <p className="text-xs text-slate-500">No token usage recorded.</p>}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><h3 className="text-xs font-semibold text-white">Daily USD cost accounting</h3><p className="mt-1 text-[10px] text-slate-500">Amounts shown in USD; sourced from explicitly configured model rates.</p><div className="mt-3 space-y-2">{providerUsage.costs.daily.map((d: any) => <div key={d.day} className="rounded-lg bg-slate-900 p-3"><div className="flex justify-between text-xs text-slate-300"><span>{d.day}</span><span>Limit \${(Number(d.dailyLimitMicroUsd)/1_000_000).toFixed(4)}</span></div><div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-500"><span>Reserved: <b className="text-amber-300">\${(Number(d.reservedMicroUsd)/1_000_000).toFixed(4)}</b></span><span>Settled: <b className="text-emerald-300">\${(Number(d.actualMicroUsd)/1_000_000).toFixed(4)}</b></span></div></div>)}{providerUsage.costs.daily.length === 0 && <p className="text-xs text-slate-500">No USD cost ledger recorded.</p>}</div></div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><h3 className="text-xs font-semibold text-white">Recent token reservations</h3><div className="mt-3 space-y-2">{providerUsage.tokens.reservations.map((r: any) => <div key={r.reservationId} className="rounded-lg bg-slate-900 p-3"><div className="flex justify-between gap-2 text-[11px]"><span className="font-mono text-slate-400">{r.reservationId.slice(0, 12)}…</span><span className={r.status === 'settled' ? 'text-emerald-300' : 'text-amber-300'}>{r.status === 'settled' ? 'settled' : 'reserved / unresolved'}</span></div><div className="mt-1 text-[10px] text-slate-500">{r.day} · {Number(r.reservedTokens).toLocaleString()} tokens · {new Date(r.createdAt).toLocaleString()}</div></div>)}{providerUsage.tokens.reservations.length === 0 && <p className="text-xs text-slate-500">No reservations recorded.</p>}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5"><h3 className="text-xs font-semibold text-white">Recent USD reservations</h3><div className="mt-3 space-y-2">{providerUsage.costs.reservations.map((r: any) => <div key={r.reservationId} className="rounded-lg bg-slate-900 p-3"><div className="flex justify-between gap-2 text-[11px]"><span className="font-mono text-slate-400">{r.reservationId.slice(0, 12)}…</span><span className={r.status === 'settled' ? 'text-emerald-300' : 'text-amber-300'}>{r.status === 'settled' ? 'settled' : 'reserved / unresolved'}</span></div><div className="mt-1 text-[10px] text-slate-500">{r.day} · \${(Number(r.reservedMicroUsd)/1_000_000).toFixed(6)} reserved · {new Date(r.createdAt).toLocaleString()}</div></div>)}{providerUsage.costs.reservations.length === 0 && <p className="text-xs text-slate-500">No USD reservations recorded.</p>}</div></div>
        </div>
        <p className="text-[10px] text-slate-600">This is a reservation ledger, not a provider invoice. Missing usage metadata, failed calls and ambiguous timeouts remain conservatively reserved. No automatic refund or manual release is available here.</p>
      </>}
    </div>}
    {panel === 'audit' && <div className="space-y-4"><div className={`rounded-xl border p-4 ${integrity?.status === 'verified' ? 'border-emerald-500/20 bg-emerald-500/5' : integrity?.status === 'failed' ? 'border-rose-500/30 bg-rose-500/10' : 'border-amber-500/30 bg-amber-500/10'}`}><div className="flex items-center gap-2 text-sm font-semibold text-white">{integrity?.status === 'verified' ? <ShieldCheck className="h-4 w-4 text-emerald-400"/> : <AlertTriangle className={`h-4 w-4 ${integrity?.status === 'failed' ? 'text-rose-400' : 'text-amber-400'}`}/ >}{integrity ? integrity.status === 'verified' ? `Audit chain verified · ${integrity.entries} entries` : integrity.status === 'failed' ? `Audit chain FAILED · ${integrity.entries} entries` : 'Audit verification unavailable' : 'Checking audit chain…'}</div>{integrity?.error && <p className="mt-2 text-xs text-amber-300">{integrity.error}</p>}</div><div className="space-y-2">{audit.map(a => <div key={a.seq} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-500"><span>#{a.seq} · {a.event}</span><span>{new Date(a.createdAt).toLocaleString()}</span></div><div className="mt-2 text-xs text-slate-300">{JSON.stringify(a.details)}</div><div className="mt-2 break-all font-mono text-[9px] text-slate-700">{a.entryHash}</div></div>)}</div></div>}
  </section>;
}
