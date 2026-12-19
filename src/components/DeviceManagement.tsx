import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock3, KeyRound, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { bootstrapFirstJerryOwnerDevice, requestAndroidDeviceEnrollment, approvePendingJerryDevice } from '../lib/deviceEnrollmentApi';
import { revokeTrustedJerryDevice } from '../lib/encryptedMemoryApi';
import { getOrCreateJerryDeviceId } from '../lib/deviceIdentity';
import { useAuth } from '../lib/AuthContext';
import { auth } from '../lib/firebase';
import { isOwnerLifecycleCurrent } from '../lib/ownerLifecycle.ts';
import { CURRENT_MEMORY_KEY_VERSION, fetchAndInstallDeviceMemoryKeyEnvelope, getOwnerMemoryRecoveryEnvelope, isAndroidMemoryKeyInstalled, shareAndroidMemoryKeyWithApprovedDevice, storeOwnerMemoryRecoveryEnvelope } from '../lib/encryptedMemoryApi';
import type { DevicePublicKey } from '../lib/memoryKeyEnvelope';
import { createNativeOwnerMemoryRecoveryEnvelope, restoreNativeOwnerMemoryRecoveryEnvelope, type OwnerMemoryRecoveryEnvelope } from '../lib/nativeDeviceSigning';

interface DeviceRecord {
  id: string;
  deviceId: string;
  deviceName: string;
  exchangePublicKey: DevicePublicKey;
  platform: string;
  status: 'pending' | 'active' | 'revoked';
  createdAt: string;
  approvedAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
}

function isAndroidNativeBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.JerryNativeAuth;
}

export function DeviceManagement() {
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState('Jerry Android phone');
  const [recoverySecret, setRecoverySecret] = useState('');
  const [recoveryEnvelope, setRecoveryEnvelope] = useState<OwnerMemoryRecoveryEnvelope | null>(null);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryBackupAcknowledged, setRecoveryBackupAcknowledged] = useState(false);
  const [recoveryConfigured, setRecoveryConfigured] = useState(false);
  const { user, reauthenticateWithGoogle } = useAuth();
  const ownerUidRef = useRef<string | null>(user?.uid ?? null);
  const lifecycleRef = useRef(0);

  useEffect(() => {
    lifecycleRef.current += 1;
    ownerUidRef.current = user?.uid ?? null;
    setDevices([]);
    setLoading(true);
    setBusy(false);
    setError(null);
    setRecoverySecret('');
    setRecoveryEnvelope(null);
    setRecoveryInput('');
    setRecoveryBackupAcknowledged(false);
    setRecoveryConfigured(false);
    return () => {
      lifecycleRef.current += 1;
      setRecoverySecret('');
      setRecoveryEnvelope(null);
      setRecoveryInput('');
      setRecoveryBackupAcknowledged(false);
    };
  }, [user?.uid]);

  const currentDeviceId = useMemo(() => {
    try { return getOrCreateJerryDeviceId(); } catch { return null; }
  }, []);
  const nativeAvailable = isAndroidNativeBridgeAvailable();

  const loadDevices = useCallback(async () => {
    const ownerUid = user?.uid ?? null;
    const request = { generation: lifecycleRef.current, ownerUid };
    const isCurrent = () => isOwnerLifecycleCurrent(
      request,
      lifecycleRef.current,
      ownerUidRef.current,
      auth.currentUser?.uid ?? null,
    );
    setLoading(true);
    setError(null);
    try {
      const result = await apiJson<{ devices: DeviceRecord[] }>('/api/devices');
      if (!isCurrent()) return;
      setDevices(result.devices);
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Could not load registered devices.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [user?.uid]);

  useEffect(() => { void loadDevices(); }, [loadDevices]);

  const registerThisDevice = async () => {
    if (!currentDeviceId || !nativeAvailable) {
      setError('Device enrollment requires Jerry running inside the Android app with its secure Keystore bridge.');
      return;
    }
    const ownerUid = user?.uid ?? null;
    const generation = lifecycleRef.current;
    const stillCurrent = () => isOwnerLifecycleCurrent(
      { generation, ownerUid }, lifecycleRef.current, ownerUidRef.current, auth.currentUser?.uid ?? null,
    );
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const registration = await requestAndroidDeviceEnrollment(deviceName.trim() || 'Jerry Android phone');
      if (!stillCurrent()) return;
      setMessage(`This phone is registered as pending (registration ${registration.id}). If it is the first trusted device, complete the owner-confirmed first-device setup below.`);
      await loadDevices();
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Device registration failed.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const bootstrapFirstDevice = async () => {
    if (!currentRecord || currentRecord.status !== 'pending') return;
    const ownerUid = user?.uid ?? null;
    const generation = lifecycleRef.current;
    const stillCurrent = () => isOwnerLifecycleCurrent(
      { generation, ownerUid }, lifecycleRef.current, ownerUidRef.current, auth.currentUser?.uid ?? null,
    );
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await bootstrapFirstJerryOwnerDevice(currentRecord.id);
      if (!stillCurrent()) return;
      setMessage('This phone is now Jerry’s first trusted owner device. The server verified recent owner authentication and the Android Keystore confirmation.');
      await loadDevices();
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'First-device trust could not be established.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const approveDevice = async (target: DeviceRecord) => {
    if (!currentDeviceId || !nativeAvailable) {
      setError('Approval requires an already-active Jerry Android device with its Keystore signing key.');
      return;
    }
    const ownerUid = user?.uid ?? null;
    const generation = lifecycleRef.current;
    const stillCurrent = () => isOwnerLifecycleCurrent(
      { generation, ownerUid }, lifecycleRef.current, ownerUidRef.current, auth.currentUser?.uid ?? null,
    );
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await approvePendingJerryDevice(target.id);
      if (!stillCurrent()) return;
      setMessage(`${target.deviceName} is now approved. The server verified this active device’s Keystore signature.`);
      await loadDevices();
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Device approval failed.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const revokeDevice = async (target: DeviceRecord) => {
    if (!currentDeviceId || !nativeAvailable || target.status !== 'active' ||
        target.deviceId === currentDeviceId || !currentRecord || currentRecord.status !== 'active') {
      setError('Revocation requires another active device and this phone must be an active trusted device.');
      return;
    }
    const ownerUid = user?.uid;
    const generation = lifecycleRef.current;
    const stillCurrent = () => lifecycleRef.current === generation &&
      ownerUidRef.current === ownerUid && auth.currentUser?.uid === ownerUid;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await revokeTrustedJerryDevice(target.id);
      if (!stillCurrent()) return;
      setMessage(`${target.deviceName} was revoked. Jerry preserved encrypted memory records and invalidated its active memory-key envelopes.`);
      await loadDevices();
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Device revocation was not confirmed.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const createRecoveryBackup = async () => {
    const ownerUid = user?.uid;
    if (!ownerUid || !currentRecord || currentRecord.status !== 'active' || !nativeAvailable) return;
    const generation = lifecycleRef.current;
    const stillCurrent = () => lifecycleRef.current === generation && ownerUidRef.current === ownerUid && auth.currentUser?.uid === ownerUid;
    setBusy(true); setError(null); setMessage(null);
    try {
      await reauthenticateWithGoogle();
      if (!stillCurrent()) return;
      const existing = await getOwnerMemoryRecoveryEnvelope(ownerUid, CURRENT_MEMORY_KEY_VERSION);
      if (!stillCurrent()) return;
      if (existing) {
        setRecoveryConfigured(true);
        setMessage('An encrypted recovery envelope already exists for the current memory-key version. Jerry will not overwrite it.');
        return;
      }
      if (!(await isAndroidMemoryKeyInstalled(ownerUid, CURRENT_MEMORY_KEY_VERSION))) {
        throw new Error('The current protected memory key is not installed on this phone.');
      }
      if (!stillCurrent()) return;
      const created = await createNativeOwnerMemoryRecoveryEnvelope(
        ownerUid, currentDeviceId || getOrCreateJerryDeviceId(), CURRENT_MEMORY_KEY_VERSION,
      );
      if (!stillCurrent()) return;
      setRecoverySecret(created.recoveryKey);
      setRecoveryEnvelope(created.envelope);
      setRecoveryBackupAcknowledged(false);
      setMessage('Your one-time recovery secret is ready. Store it offline before saving the encrypted envelope.');
    } catch {
      if (stillCurrent()) setError('Recovery setup could not be completed. Check owner authentication, connection and protected memory-key status.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const storeRecoveryBackup = async () => {
    const ownerUid = user?.uid;
    if (!ownerUid || !recoverySecret || !recoveryEnvelope || !recoveryBackupAcknowledged) return;
    const generation = lifecycleRef.current;
    const stillCurrent = () => lifecycleRef.current === generation && ownerUidRef.current === ownerUid && auth.currentUser?.uid === ownerUid;
    setBusy(true); setError(null); setMessage(null);
    try {
      await reauthenticateWithGoogle();
      if (!stillCurrent()) return;
      await storeOwnerMemoryRecoveryEnvelope(recoveryEnvelope, ownerUid, CURRENT_MEMORY_KEY_VERSION);
      if (!stillCurrent()) return;
      setRecoverySecret('');
      setRecoveryEnvelope(null);
      setRecoveryBackupAcknowledged(false);
      setRecoveryConfigured(true);
      setMessage('Encrypted recovery envelope stored. The recovery secret was not sent to Jerry.');
    } catch {
      if (stillCurrent()) setError('Recovery storage was not confirmed. Keep your offline secret safe and check the existing envelope before retrying.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const restoreFromOwnerRecovery = async () => {
    const ownerUid = user?.uid;
    const suppliedRecoveryKey = recoveryInput.trim();
    if (!ownerUid || !nativeAvailable || !/^[A-Za-z0-9_-]{43}$/.test(suppliedRecoveryKey)) return;
    const generation = lifecycleRef.current;
    const stillCurrent = () => lifecycleRef.current === generation && ownerUidRef.current === ownerUid && auth.currentUser?.uid === ownerUid;
    setBusy(true); setError(null); setMessage(null);
    try {
      await reauthenticateWithGoogle();
      if (!stillCurrent()) return;
      const stored = await getOwnerMemoryRecoveryEnvelope(ownerUid, CURRENT_MEMORY_KEY_VERSION);
      if (!stillCurrent()) return;
      if (!stored) throw new Error('No recovery envelope exists for the supported key version.');
      await restoreNativeOwnerMemoryRecoveryEnvelope(
        stored, suppliedRecoveryKey, ownerUid, getOrCreateJerryDeviceId(), CURRENT_MEMORY_KEY_VERSION,
      );
      if (!stillCurrent()) return;
      if (!(await isAndroidMemoryKeyInstalled(ownerUid, CURRENT_MEMORY_KEY_VERSION))) {
        throw new Error('Android did not confirm local memory-key installation.');
      }
      if (!stillCurrent()) return;
      setRecoveryInput('');
      setMessage('Owner-held recovery succeeded. The memory key is protected locally on this phone; encrypted records were not changed.');
    } catch {
      if (stillCurrent()) setError('Memory recovery failed. Confirm the owner account, offline secret, network connection and supported key version.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const restoreSharedMemoryKey = async () => {
    const ownerUid = user?.uid;
    if (!ownerUid || !currentRecord || currentRecord.status !== 'active' || !nativeAvailable) return;
    const generation = lifecycleRef.current;
    const stillCurrent = () => isOwnerLifecycleCurrent(
      { generation, ownerUid },
      lifecycleRef.current,
      ownerUidRef.current,
      auth.currentUser?.uid ?? null,
    );
    setBusy(true); setError(null); setMessage(null);
    try {
      await fetchAndInstallDeviceMemoryKeyEnvelope(ownerUid, CURRENT_MEMORY_KEY_VERSION);
      if (!stillCurrent()) return;
      if (!(await isAndroidMemoryKeyInstalled(ownerUid, CURRENT_MEMORY_KEY_VERSION))) {
        throw new Error('Android did not confirm that the restored memory key was installed.');
      }
      if (stillCurrent()) setMessage('The shared encrypted-memory key was restored to this approved phone. Existing ciphertext was not changed.');
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Memory-key restoration failed.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const shareMemoryKey = async (target: DeviceRecord) => {
    const ownerUid = user?.uid;
    if (!ownerUid || !currentRecord || currentRecord.status !== 'active' ||
        target.status !== 'active' || !target.exchangePublicKey || !nativeAvailable) return;
    const generation = lifecycleRef.current;
    const stillCurrent = () => isOwnerLifecycleCurrent(
      { generation, ownerUid },
      lifecycleRef.current,
      ownerUidRef.current,
      auth.currentUser?.uid ?? null,
    );
    setBusy(true); setError(null); setMessage(null);
    try {
      if (!(await isAndroidMemoryKeyInstalled(ownerUid, CURRENT_MEMORY_KEY_VERSION))) {
        throw new Error('This phone does not have the local protected memory key. Restore it first.');
      }
      if (!stillCurrent()) return;
      await shareAndroidMemoryKeyWithApprovedDevice(
        ownerUid, target.deviceId, target.exchangePublicKey, CURRENT_MEMORY_KEY_VERSION,
      );
      if (stillCurrent()) setMessage(`A wrapped memory-key envelope was stored for ${target.deviceName}. The recipient must restore it separately on that approved device.`);
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Memory-key sharing failed.');
    } finally {
      if (stillCurrent()) setBusy(false);
    }
  };

  const currentRecord = devices.find((device) => device.deviceId === currentDeviceId);
  const pendingDevices = devices.filter((device) => device.status === 'pending' && device.deviceId !== currentDeviceId);

  return (
    <section className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-300"><Smartphone className="h-5 w-5" /></div>
            <div><h2 className="text-sm font-semibold text-white">Trusted Jerry devices</h2><p className="mt-1 text-xs text-slate-400">Enroll this phone and approve additional devices using an existing active device.</p></div>
          </div>
          <button type="button" onClick={() => void loadDevices()} disabled={loading || busy} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        </div>
        {!nativeAvailable && <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">The Android Keystore bridge is not available here. View existing registrations, but enroll and approve only from the Jerry Android app.</p>}
        {currentRecord && <p className="mt-4 rounded-lg border border-slate-700 p-3 text-xs text-slate-300">This phone: <strong>{currentRecord.status}</strong> · Device ID <span className="font-mono">{currentRecord.deviceId}</span></p>}
        {currentRecord?.status === 'pending' && !devices.some((device) => device.status === 'active') && <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="text-xs font-semibold text-amber-100">First trusted device setup</p>
          <p className="mt-1 text-xs text-amber-200">No active owner device exists. After a recent Firebase sign-in, you can establish this phone as the first trusted device. Android will ask you to confirm explicitly.</p>
          <button type="button" onClick={() => void bootstrapFirstDevice()} disabled={busy || !nativeAvailable} className="mt-3 rounded-lg bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{busy ? 'Working…' : 'Trust this phone as first device'}</button>
        </div>}
        {!currentRecord && currentDeviceId && <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <input value={deviceName} onChange={(event) => setDeviceName(event.target.value)} maxLength={80} aria-label="Device name" placeholder="Device name" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100" />
          <button type="button" onClick={() => void registerThisDevice()} disabled={busy || !nativeAvailable} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{busy ? 'Working…' : 'Enroll this phone'}</button>
        </div>}
        <p className="mt-3 text-[11px] text-slate-500">Enrollment stores only public keys on Jerry’s server. Android signing keys remain in Android Keystore; the Android 10 exchange private key is locally encrypted using an Android Keystore-protected AES key.</p>
      </div>

      <section className="rounded-xl border border-cyan-900/60 bg-slate-950/60 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Owner-held encrypted memory recovery</h2>
          <p className="mt-1 text-xs text-slate-400">Your offline recovery secret stays with you. Jerry stores only the encrypted envelope. Recovery uses the app's currently supported memory-key version.</p>
        </div>
        {currentRecord?.status === 'active' && !recoverySecret && !recoveryConfigured && (
          <button type="button" onClick={() => void createRecoveryBackup()} disabled={busy || !nativeAvailable || !user?.uid} className="rounded-lg border border-cyan-500/40 px-3 py-2 text-xs font-semibold text-cyan-200 disabled:opacity-40">
            {busy ? 'Working…' : 'Create one-time recovery secret'}
          </button>
        )}
        {recoveryConfigured && <p className="rounded-lg border border-emerald-500/30 p-3 text-xs text-emerald-200">An encrypted recovery envelope already exists for the currently supported memory-key version. Existing recovery data cannot be overwritten.</p>}
        {recoverySecret && recoveryEnvelope && (
          <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
            <p className="text-xs font-semibold text-amber-100">Your recovery secret — shown once</p>
            <p className="text-xs text-amber-200">Write it down or store it in a secure offline password manager. Do not send it to anyone, paste it into a chat, or capture a screenshot.</p>
            <div className="break-all rounded-lg bg-slate-900 p-3 font-mono text-sm tracking-wider text-white select-all">{recoverySecret}</div>
            <label className="flex items-start gap-2 text-xs text-slate-200">
              <input type="checkbox" checked={recoveryBackupAcknowledged} onChange={(event) => setRecoveryBackupAcknowledged(event.target.checked)} />
              I have stored this secret offline and understand that losing it together with every trusted device makes encrypted memory unrecoverable.
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void storeRecoveryBackup()} disabled={busy || !recoveryBackupAcknowledged} className="rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">Store encrypted envelope</button>
              <button type="button" onClick={() => { setRecoverySecret(''); setRecoveryEnvelope(null); setRecoveryBackupAcknowledged(false); }} disabled={busy} className="rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200">Discard secret</button>
            </div>
          </div>
        )}
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-semibold text-white">Recover on a replacement phone</h3>
          <p className="text-xs text-slate-400">Sign in to the same Jerry owner account, enter your offline recovery secret, and restore locally after reauthentication.</p>
          <input type="password" autoComplete="off" spellCheck={false} maxLength={43} value={recoveryInput} onChange={(event) => setRecoveryInput(event.target.value)} placeholder="43-character offline recovery secret" aria-label="Owner memory recovery secret" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white" />
          <button type="button" onClick={() => void restoreFromOwnerRecovery()} disabled={busy || !nativeAvailable || !user?.uid || !/^[A-Za-z0-9_-]{43}$/.test(recoveryInput.trim())} className="rounded-lg border border-cyan-500/40 px-3 py-2 text-xs font-semibold text-cyan-200 disabled:opacity-40">
            {busy ? 'Working…' : 'Reauthenticate and restore memory'}
          </button>
        </div>
      </section>

      {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{message}</p>}

      <div className="space-y-3">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Registered devices</h3><span className="text-xs text-slate-500">{devices.length} total</span></div>
        {loading ? <p className="rounded-lg border border-slate-800 p-5 text-center text-xs text-slate-500">Loading devices…</p> : devices.length === 0 ? <p className="rounded-lg border border-slate-800 p-5 text-center text-xs text-slate-500">No devices have been enrolled yet.</p> : devices.map((device) => (
          <article key={device.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-medium text-white"><Smartphone className="h-4 w-4 text-slate-400" />{device.deviceName}{device.deviceId === currentDeviceId ? ' (this phone)' : ''}</div><p className="mt-1 break-all font-mono text-[10px] text-slate-500">{device.deviceId}</p><p className="mt-1 text-[11px] text-slate-500">Added {new Date(device.createdAt).toLocaleString()} · {device.platform}</p></div>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${device.status === 'active' ? 'bg-emerald-500/10 text-emerald-300' : device.status === 'pending' ? 'bg-amber-500/10 text-amber-200' : 'bg-slate-800 text-slate-400'}`}>{device.status}</span>
            </div>
            {device.status === 'pending' && device.deviceId !== currentDeviceId && <button type="button" onClick={() => void approveDevice(device)} disabled={busy || !nativeAvailable || !currentRecord || currentRecord.status !== 'active'} className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5" /> Approve from this active device</button>}
            {device.status === 'pending' && device.deviceId === currentDeviceId && <p className="mt-3 flex items-center gap-2 text-xs text-amber-200"><Clock3 className="h-3.5 w-3.5" /> Waiting for approval from another active device.</p>}
            {device.status === 'active' && <p className="mt-3 flex items-center gap-2 text-xs text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Owner-approved device</p>}
            {device.status === 'active' && device.deviceId === currentDeviceId && <button type="button" onClick={() => void restoreSharedMemoryKey()} disabled={busy || !nativeAvailable || !user?.uid} className="mt-3 rounded-lg border border-cyan-500/40 px-3 py-2 text-xs font-semibold text-cyan-200 disabled:opacity-40">Restore shared memory key to this phone</button>}
            {device.status === 'active' && device.deviceId !== currentDeviceId && currentRecord?.status === 'active' && <button type="button" onClick={() => void shareMemoryKey(device)} disabled={busy || !nativeAvailable || !user?.uid || !device.exchangePublicKey} className="mt-3 rounded-lg border border-cyan-500/40 px-3 py-2 text-xs font-semibold text-cyan-200 disabled:opacity-40">Share memory key to this approved device</button>}
            {device.status === 'active' && device.deviceId !== currentDeviceId && <button type="button" onClick={() => void revokeDevice(device)} disabled={busy || !nativeAvailable || currentRecord?.status !== 'active'} className="mt-3 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-200 disabled:opacity-40">Revoke this device (Android confirmation required)</button>}
          </article>
        ))}
      </div>
      {pendingDevices.length > 0 && !devices.some((device) => device.status === 'active' && device.deviceId === currentDeviceId) && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">An already-active device is required to approve pending devices. This phone cannot approve itself.</p>}
      <div className="rounded-lg border border-slate-800 p-4 text-xs text-slate-500"><KeyRound className="mr-2 inline h-4 w-4" />Revocation requires an active trusted Android device and a separate native confirmation. Jerry will not revoke this phone or the last active owner device; encrypted memory records are preserved.</div>
    </section>
  );
}
