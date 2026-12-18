import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, KeyRound, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { signNativeDeviceApprovalChallenge, signNativeDeviceSessionCheck, signNativeDeviceRequestBodyCheck, signNativeDeviceRevocation } from '../lib/nativeDeviceSigning';
import { bootstrapFirstJerryOwnerDevice, requestAndroidDeviceEnrollment } from '../lib/deviceEnrollmentApi';
import { initializeAndroidMemoryKey, fetchAndInstallDeviceMemoryKeyEnvelope, shareAndroidMemoryKeyWithApprovedDevice } from '../lib/encryptedMemoryApi';
import { useAuth } from '../lib/AuthContext';
import { getOrCreateJerryDeviceId } from '../lib/deviceIdentity';

interface DeviceRecord {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  status: 'pending' | 'active' | 'revoked';
  createdAt: string;
  approvedAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
  exchangePublicKey?: { kty: 'EC'; crv: 'P-256'; x: string; y: string } | null;
}

interface DeviceChallenge {
  challengeId: string;
  nonce: string;
  ownerUid: string;
  approverDeviceId: string;
  targetRegistrationId: string;
  expiresAt: string;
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
  const [sessionCheck, setSessionCheck] = useState<string | null>(null);
  const [signedBodyCheck, setSignedBodyCheck] = useState<string | null>(null);
  const [memoryKeyStatus, setMemoryKeyStatus] = useState<string | null>(null);
  const { user } = useAuth();

  const currentDeviceId = useMemo(() => {
    try { return getOrCreateJerryDeviceId(); } catch { return null; }
  }, []);
  const nativeAvailable = isAndroidNativeBridgeAvailable();
  const currentRecord = devices.find((device) => device.deviceId === currentDeviceId);
  const pendingDevices = devices.filter((device) => device.status === 'pending' && device.deviceId !== currentDeviceId);


  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiJson<{ devices: DeviceRecord[] }>('/api/devices');
      setDevices(result.devices);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load registered devices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDevices(); }, [loadDevices]);

  const registerThisDevice = async () => {
    if (!currentDeviceId || !nativeAvailable) {
      setError('Device enrollment requires Jerry running inside the Android app with its secure Keystore bridge.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const registration = await requestAndroidDeviceEnrollment(deviceName.trim() || 'Jerry Android phone');
      setMessage(`This device was registered as pending (registration ${registration.id}). If no trusted device exists, complete first-device setup below; otherwise approve it from another active device.`);
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const bootstrapFirstDevice = async () => {
    if (!currentRecord || currentRecord.status !== 'pending' || !user?.uid || !nativeAvailable) {
      setError('First-device setup requires this phone to be pending, a signed-in owner, and the Android Keystore bridge.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await bootstrapFirstJerryOwnerDevice(currentRecord.id);
      setMessage('This phone is now the first owner-approved Jerry device. Its device signature was verified by the server.');
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'First-device bootstrap failed. Recent owner reauthentication may be required.');
    } finally {
      setBusy(false);
    }
  };

  const initializeMemoryKey = async () => {
    if (!user?.uid || !currentDeviceId || currentRecord?.status !== 'active' || !nativeAvailable) {
      setError('Initialize encrypted memory only from an active, owner-approved Android device.');
      return;
    }
    setBusy(true);
    setError(null);
    setMemoryKeyStatus(null);
    try {
      await initializeAndroidMemoryKey(user.uid, 1);
      setMemoryKeyStatus('Encrypted memory key is initialized or already present in Android-protected storage on this device.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Encrypted memory key initialization failed.');
    } finally {
      setBusy(false);
    }
  };

  const installMemoryKey = async () => {
    if (!user?.uid || currentRecord?.status !== 'active' || !nativeAvailable) {
      setError('Install a shared memory key only on an active, owner-approved Android device.');
      return;
    }
    setBusy(true);
    setError(null);
    setMemoryKeyStatus(null);
    try {
      await fetchAndInstallDeviceMemoryKeyEnvelope(user.uid, 1);
      setMemoryKeyStatus('The owner-approved memory key envelope was verified and installed in Android-protected storage.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Memory key installation failed.');
    } finally {
      setBusy(false);
    }
  };

  const shareMemoryKey = async (target: DeviceRecord) => {
    if (!user?.uid || !currentDeviceId || currentRecord?.status !== 'active' ||
        target.status !== 'active' || !target.exchangePublicKey || !nativeAvailable) {
      setError('Memory-key sharing requires two active owner-approved devices with published exchange public keys.');
      return;
    }
    setBusy(true);
    setError(null);
    setMemoryKeyStatus(null);
    try {
      await shareAndroidMemoryKeyWithApprovedDevice(user.uid, target.deviceId, target.exchangePublicKey, 1);
      setMemoryKeyStatus(`An encrypted memory-key envelope was created for ${target.deviceName}. The key itself was not sent to the server.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Memory key sharing failed.');
    } finally {
      setBusy(false);
    }
  };

  const verifyThisDeviceSession = async () => {
    if (!user?.uid || !currentDeviceId || !nativeAvailable || currentRecord?.status !== 'active') {
      setError('Session verification requires an authenticated owner and an active enrolled Android device.');
      return;
    }
    setBusy(true);
    setError(null);
    setSessionCheck(null);
    try {
      const proofHeader = await signNativeDeviceSessionCheck(user.uid, currentDeviceId);
      const result = await apiJson<{ authorized: boolean; ownerUid: string; deviceBound: boolean; checkedAt: string }>(
        '/api/security/device-session-check',
        { method: 'GET', headers: { 'X-Jerry-Device-Proof': proofHeader } },
      );
      if (result.authorized !== true || result.ownerUid !== user.uid || result.deviceBound !== true) {
        throw new Error('Server did not confirm the expected owner-bound device session.');
      }
      setSessionCheck(`Verified by server at ${new Date(result.checkedAt).toLocaleString()}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device session verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const verifySignedBodyRequest = async () => {
    if (!user?.uid || !currentDeviceId || !nativeAvailable || currentRecord?.status !== 'active') {
      setError('Signed-body verification requires an authenticated owner and an active enrolled Android device.');
      return;
    }
    setBusy(true);
    setError(null);
    setSignedBodyCheck(null);
    try {
      const signed = await signNativeDeviceRequestBodyCheck(user.uid, currentDeviceId);
      const result = await apiJson<{ authorized: boolean; deviceBound: boolean; bodyBytes: number; bodySha256: string }>(
        '/api/security/device-request-body-check',
        {
          method: 'POST',
          headers: { 'X-Jerry-Device-Proof': signed.proofHeader, 'Content-Type': 'application/json' },
          body: signed.body,
        },
      );
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signed.body));
      const expectedDigest = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      if (result.authorized !== true || result.deviceBound !== true ||
          result.bodyBytes !== new TextEncoder().encode(signed.body).byteLength ||
          result.bodySha256 !== expectedDigest) {
        throw new Error('Server response did not match the exact signed request bytes.');
      }
      setSignedBodyCheck('Server verified the exact JSON bytes signed by Android Keystore.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Signed-body verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const revokeDevice = async (target: DeviceRecord) => {
    if (!user?.uid || !currentDeviceId || !nativeAvailable ||
        currentRecord?.status !== 'active' || target.deviceId === currentDeviceId) {
      setError('Revocation requires a different active device to confirm the operation.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const proofHeader = await signNativeDeviceRevocation(user.uid, currentDeviceId, target.id);
      const result = await apiJson<{ revoked: boolean; status: string; deviceId: string }>(
        `/api/devices/${encodeURIComponent(target.id)}/revoke`,
        { method: 'DELETE', headers: { 'X-Jerry-Device-Proof': proofHeader } },
      );
      if (result.revoked !== true || result.status !== 'revoked') {
        throw new Error('Server did not confirm device revocation.');
      }
      setMessage(`${target.deviceName} was revoked. Its future device-bound requests will be rejected.`);
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device revocation failed.');
    } finally {
      setBusy(false);
    }
  };

  const approveDevice = async (target: DeviceRecord) => {
    if (!currentDeviceId || !nativeAvailable) {
      setError('Approval requires an already-active Jerry Android device with its Keystore signing key.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { challenge } = await apiJson<{ challenge: DeviceChallenge }>(
        `/api/devices/${encodeURIComponent(target.id)}/approval-challenge`,
        { method: 'POST', body: JSON.stringify({ approverDeviceId: currentDeviceId }) },
      );
      const proof = await signNativeDeviceApprovalChallenge(challenge);
      await apiJson('/api/devices/approval/complete', {
        method: 'POST',
        body: JSON.stringify({ challengeId: proof.challengeId, signature: proof.signature }),
      });
      setMessage(`${target.deviceName} is now approved. The server verified the active device's Keystore signature.`);
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device approval failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-300"><Smartphone className="h-5 w-5" /></div>
            <div><h2 className="text-sm font-semibold text-white">Trusted Jerry devices</h2><p className="mt-1 text-xs text-slate-400">Enroll this phone, bootstrap the first trusted device with recent owner reauthentication, and approve additional devices from an active device.</p></div>
          </div>
          <button type="button" onClick={() => void loadDevices()} disabled={loading || busy} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        </div>
        {!nativeAvailable && <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">The Android Keystore bridge is not available here. View existing registrations, but enroll and approve only from the Jerry Android app.</p>}
        {currentRecord && <p className="mt-4 rounded-lg border border-slate-700 p-3 text-xs text-slate-300">This phone: <strong>{currentRecord.status}</strong> · Device ID <span className="font-mono">{currentRecord.deviceId}</span></p>}
        {currentRecord?.status === 'pending' && !devices.some((device) => device.status === 'active') && <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3"><p className="text-xs text-amber-100">No trusted owner device exists yet. First-device setup requires recent owner reauthentication and a native confirmation on this phone.</p><button type="button" onClick={() => void bootstrapFirstDevice()} disabled={busy || !nativeAvailable || !user} className="mt-3 rounded-lg bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{busy ? 'Working…' : 'Trust this phone as first device'}</button></div>}
        {currentRecord?.status === 'active' && <div className="mt-3 space-y-2">
          <div className="rounded-lg border border-slate-700 p-3">
            <p className="text-xs font-semibold text-slate-200">Encrypted memory key · version 1</p>
            <p className="mt-1 text-[11px] text-slate-500">The data key remains on approved devices. Sharing creates an encrypted envelope for the recipient's public exchange key.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void initializeMemoryKey()} disabled={busy || !nativeAvailable || !user} className="rounded-lg border border-violet-500/40 px-3 py-2 text-xs font-semibold text-violet-200 disabled:opacity-40">Initialize local memory key</button>
              <button type="button" onClick={() => void installMemoryKey()} disabled={busy || !nativeAvailable || !user} className="rounded-lg border border-sky-500/40 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-40">Install shared memory key</button>
            </div>
            {memoryKeyStatus && <p role="status" className="mt-2 text-xs text-emerald-300">{memoryKeyStatus}</p>}
          </div>
          <button type="button" onClick={() => void verifyThisDeviceSession()} disabled={busy || !nativeAvailable || !user} className="rounded-lg border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40">{busy ? 'Verifying…' : 'Verify this device session'}</button>
          {sessionCheck && <p role="status" className="text-xs text-emerald-300">{sessionCheck}</p>}
          <button type="button" onClick={() => void verifySignedBodyRequest()} disabled={busy || !nativeAvailable || !user} className="rounded-lg border border-sky-500/40 px-4 py-2 text-xs font-semibold text-sky-200 disabled:opacity-40">{busy ? 'Verifying…' : 'Verify signed request body'}</button>
          {signedBodyCheck && <p role="status" className="text-xs text-sky-300">{signedBodyCheck}</p>}
        </div>}
        {!currentRecord && currentDeviceId && <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <input value={deviceName} onChange={(event) => setDeviceName(event.target.value)} maxLength={80} aria-label="Device name" placeholder="Device name" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100" />
          <button type="button" onClick={() => void registerThisDevice()} disabled={busy || !nativeAvailable} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40">{busy ? 'Working…' : 'Enroll this phone'}</button>
        </div>}
        <p className="mt-3 text-[11px] text-slate-500">Enrollment sends only public keys to Jerry's server. The exchange private key is encrypted at rest using Android Keystore protection; the device-signing private key remains in Android Keystore.</p>
      </div>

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
            {device.status === 'active' && device.deviceId !== currentDeviceId && <div className="mt-3 space-y-1"><p className="text-[11px] text-slate-500">{device.exchangePublicKey ? 'Memory exchange public key available' : 'Memory sharing unavailable until this device is re-enrolled with an exchange key.'}</p><button type="button" onClick={() => void shareMemoryKey(device)} disabled={busy || !nativeAvailable || !user || currentRecord?.status !== 'active' || !device.exchangePublicKey} className="rounded-lg border border-violet-500/40 px-3 py-2 text-xs font-semibold text-violet-200 disabled:opacity-40">Share encrypted memory key</button></div>}
            {device.status === 'active' && device.deviceId !== currentDeviceId && <button type="button" onClick={() => void revokeDevice(device)} disabled={busy || !nativeAvailable || currentRecord?.status !== 'active'} className="mt-3 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-200 disabled:opacity-40">Revoke from this active device</button>}
          </article>
        ))}
      </div>
      {pendingDevices.length > 0 && devices.some((device) => device.status === 'active') && !devices.some((device) => device.status === 'active' && device.deviceId === currentDeviceId) && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">An already-active device is required to approve pending devices. Use one of the existing owner-approved devices.</p>}
      <div className="rounded-lg border border-slate-800 p-4 text-xs text-slate-500"><KeyRound className="mr-2 inline h-4 w-4" />Revocation requires a native confirmation on another active enrolled Android device. Jerry prevents revoking the final active recovery device.</div>
    </section>
  );
}
