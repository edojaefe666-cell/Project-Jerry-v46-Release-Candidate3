import { useCallback, useEffect, useState } from 'react';
import { Phone, MessageSquare, Voicemail, RefreshCw, Wifi, WifiOff, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { getOrCreateJerryDeviceId } from '../lib/deviceIdentity';
import { acceptNativeIncomingVoice, disconnectNativeIncomingVoice, registerNativeIncomingVoice, rejectNativeIncomingVoice, requestNativeIncomingCallNotifications } from '../lib/nativeDeviceSigning';

type PhoneStatus = {
  provider: 'twilio';
  serviceStatus: 'unconfigured' | 'awaiting_owner_approval' | 'provisioning' | 'active' | 'suspended' | 'released';
  numberType: 'uk_mobile';
  phoneNumber: string | null;
  capabilities: { voice: boolean; sms: boolean; voicemail: boolean };
  devicePresence: 'online' | 'offline';
  lastHeartbeatAt: string | null;
  activatedAt: string | null;
  paidActivationAllowed: false;
};
type JerryCall = {
  id: string;
  direction: 'inbound' | 'outbound';
  call_status: string;
  duration_seconds: number | null;
  voicemail_duration_seconds: number | null;
  created_at: string;
  has_voicemail: boolean;
};
type JerryVoicemail = {
  id: string;
  created_at: string;
  voicemail_duration_seconds: number | null;
  byte_size: number;
};
type IncomingCall = { callSid: string };
declare global {
  interface Window {
    __jerryPendingIncomingCall?: { callSid: string; cancelled?: boolean } | null;
  }
}
type PhoneMessage = {
  id: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string;
  body: string;
  status: string;
  segments: number | null;
  receivedAt: string;
};

function readableDate(value: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
}

export function JerryPhonePanel({ idToken }: { idToken: string | null }) {
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [messages, setMessages] = useState<PhoneMessage[]>([]);
  const [voicemails, setVoicemails] = useState<JerryVoicemail[]>([]);
  const [calls, setCalls] = useState<JerryCall[]>([]);
  const [voicemailUrl, setVoicemailUrl] = useState<string | null>(null);
  const [playingVoicemailId, setPlayingVoicemailId] = useState<string | null>(null);
  const [voicemailNotice, setVoicemailNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inboxNotice, setInboxNotice] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<'unknown' | 'granted' | 'denied' | 'unavailable'>('unknown');
  const [requestingNotifications, setRequestingNotifications] = useState(false);
  const [approvedDeviceRegistrationId, setApprovedDeviceRegistrationId] = useState<string | null>(null);
  const [registeringIncomingVoice, setRegisteringIncomingVoice] = useState(false);
  const [voiceRegistrationNotice, setVoiceRegistrationNotice] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [callState, setCallState] = useState<string | null>(null);
  const [callActionBusy, setCallActionBusy] = useState(false);
  const [callActionNotice, setCallActionNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!idToken) {
      setStatus(null);
      setMessages([]);
      setApprovedDeviceRegistrationId(null);
      setVoiceRegistrationNotice(null);
      setError('Sign in to view Jerry phone service.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${idToken}` };
      let approvedRegistrationId: string | null = null;
      // Report this installation only if it already has owner-approved device registration.
      // Presence does not grant calling/SMS authority or activate the paid phone number.
      try {
        const deviceId = getOrCreateJerryDeviceId();
        const deviceResponse = await apiFetch('/api/devices', { headers });
        if (deviceResponse.ok) {
          const devicePayload = await deviceResponse.json().catch(() => ({}));
          const activeDevice = Array.isArray(devicePayload.devices)
            ? devicePayload.devices.find((device: { deviceId?: string; id?: string; status?: string }) =>
                device.deviceId === deviceId && device.status === 'active')
            : null;
          if (activeDevice?.id) {
            const heartbeat = await apiFetch('/api/jerry/phone/presence/heartbeat', {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                deviceRegistrationId: activeDevice.id,
                connectionState: navigator.onLine ? 'online' : 'offline',
              }),
            });
            if (heartbeat.ok && navigator.onLine) approvedRegistrationId = activeDevice.id;
          }
        }
      } catch {
        // Missing approval, network or device identity must never be treated as online.
      }
      setApprovedDeviceRegistrationId(approvedRegistrationId);
      const response = await apiFetch('/api/jerry/phone/status', { headers });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Phone service status is unavailable.');
      setStatus(payload as PhoneStatus);
      if (payload.serviceStatus === 'active' && payload.capabilities?.sms) {
        const inbox = await apiFetch('/api/jerry/phone/messages', { headers });
        const inboxPayload = await inbox.json().catch(() => ({}));
        if (inbox.ok && Array.isArray(inboxPayload.messages)) {
          setMessages(inboxPayload.messages as PhoneMessage[]);
          setInboxNotice(null);
        } else {
          setInboxNotice(inboxPayload.error || 'The encrypted inbox is not available yet.');
          setMessages([]);
        }
      } else {
        setMessages([]);
        setInboxNotice('The inbox will be available after separate owner-approved activation.');
      }
      if (payload.serviceStatus === 'active' && payload.capabilities?.voice) {
        const callResponse = await apiFetch('/api/jerry/phone/calls', { headers });
        const callPayload = await callResponse.json().catch(() => ({}));
        setCalls(callResponse.ok && Array.isArray(callPayload.calls) ? callPayload.calls as JerryCall[] : []);
      } else {
        setCalls([]);
      }
      if (payload.serviceStatus === 'active' && payload.capabilities?.voicemail) {
        const voicemailResponse = await apiFetch('/api/jerry/phone/voicemails', { headers });
        const voicemailPayload = await voicemailResponse.json().catch(() => ({}));
        if (voicemailResponse.ok && Array.isArray(voicemailPayload.voicemails)) {
          setVoicemails(voicemailPayload.voicemails as JerryVoicemail[]);
          setVoicemailNotice(null);
        } else {
          setVoicemailNotice(voicemailPayload.error || 'Voicemail storage is not available yet.');
          setVoicemails([]);
        }
      } else {
        setVoicemails([]);
        setVoicemailNotice('Voicemail becomes available after separate owner-approved activation.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phone service is unavailable.');
      setStatus(null);
      setMessages([]);
      setApprovedDeviceRegistrationId(null);
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!idToken) return;
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [idToken, refresh]);

  useEffect(() => () => {
    if (voicemailUrl) URL.revokeObjectURL(voicemailUrl);
  }, [voicemailUrl]);

  useEffect(() => {
    const onIncomingCall = (event: Event) => {
      const detail = (event as CustomEvent<{ callSid?: string; cancelled?: boolean }>).detail;
      if (!detail?.callSid) return;
      if (detail.cancelled) {
        setIncomingCall((current) => current?.callSid === detail.callSid ? null : current);
        setCallState('cancelled');
        setCallActionNotice('The caller cancelled before you answered.');
      } else {
        setIncomingCall({ callSid: detail.callSid });
        setCallState('ringing');
        setCallActionNotice(null);
      }
    };
    const onCallState = (event: Event) => {
      const detail = (event as CustomEvent<{ callSid?: string; state?: string }>).detail;
      if (!detail?.state) return;
      setCallState(detail.state);
      if (['connected', 'connecting', 'reconnecting', 'disconnected', 'failed', 'rejected', 'cancelled'].includes(detail.state)) {
        setIncomingCall(null);
      }
    };
    window.addEventListener('jerry-native-incoming-call', onIncomingCall);
    window.addEventListener('jerry-native-call-state', onCallState);
    if (window.__jerryPendingIncomingCall) {
      onIncomingCall(new CustomEvent('jerry-native-incoming-call', { detail: window.__jerryPendingIncomingCall }));
    }
    return () => {
      window.removeEventListener('jerry-native-incoming-call', onIncomingCall);
      window.removeEventListener('jerry-native-call-state', onCallState);
    };
  }, []);

  const acceptIncomingCall = async () => {
    if (!idToken || !approvedDeviceRegistrationId || !incomingCall || !serviceActive || !deviceOnline) {
      setCallActionNotice('An active phone service and online, owner-approved device are required.');
      return;
    }
    setCallActionBusy(true);
    setCallActionNotice('Requesting microphone permission…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This Android WebView cannot request microphone access safely.');
      }
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      microphone.getTracks().forEach((track) => track.stop());
      setCallActionNotice('Microphone permission granted. Checking call authorization…');
      const headers = { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' };
      const requestBody = { callSid: incomingCall.callSid, deviceRegistrationId: approvedDeviceRegistrationId };
      const authorizeResponse = await apiFetch('/api/jerry/phone/voice/accept/authorize', {
        method: 'POST', headers, body: JSON.stringify(requestBody),
      });
      const authorization = await authorizeResponse.json().catch(() => ({}));
      if (!authorizeResponse.ok || typeof authorization.permit !== 'string') {
        throw new Error(authorization.error || 'Jerry did not authorize this call.');
      }
      const consumeResponse = await apiFetch('/api/jerry/phone/voice/accept/consume', {
        method: 'POST', headers, body: JSON.stringify({ ...requestBody, permit: authorization.permit }),
      });
      const consumed = await consumeResponse.json().catch(() => ({}));
      if (!consumeResponse.ok || consumed.consumed !== true) {
        throw new Error(consumed.error || 'Jerry could not confirm the one-time call authorization.');
      }
      setCallActionNotice('Authorization confirmed. Connecting the call…');
      await acceptNativeIncomingVoice(incomingCall.callSid);
      setCallState('connecting');
      setIncomingCall(null);
      setCallActionNotice('Connecting…');
    } catch (err) {
      setCallActionNotice(err instanceof Error ? err.message : 'Jerry could not answer this call.');
    } finally {
      setCallActionBusy(false);
    }
  };

  const rejectIncomingCall = async () => {
    if (!incomingCall) return;
    setCallActionBusy(true);
    setCallActionNotice(null);
    try {
      await rejectNativeIncomingVoice(incomingCall.callSid);
      setIncomingCall(null);
      setCallState('rejected');
      setCallActionNotice('Call rejected.');
    } catch (err) {
      setCallActionNotice(err instanceof Error ? err.message : 'Jerry could not reject this call.');
    } finally {
      setCallActionBusy(false);
    }
  };

  const hangUpCall = async () => {
    setCallActionBusy(true);
    try {
      await disconnectNativeIncomingVoice();
      setCallActionNotice('Call ended.');
      setCallState('disconnected');
    } catch (err) {
      setCallActionNotice(err instanceof Error ? err.message : 'Jerry could not end this call.');
    } finally {
      setCallActionBusy(false);
    }
  };

  const requestCallNotifications = async () => {
    setRequestingNotifications(true);
    try {
      const result = await requestNativeIncomingCallNotifications();
      setNotificationPermission(result.granted ? 'granted' : 'denied');
    } catch {
      setNotificationPermission('unavailable');
    } finally {
      setRequestingNotifications(false);
    }
  };

  const registerIncomingVoice = async () => {
    if (!idToken || !approvedDeviceRegistrationId || !status?.capabilities.voice || !serviceActive) {
      setVoiceRegistrationNotice('An active phone service and an online, owner-approved device are required.');
      return;
    }
    if (notificationPermission !== 'granted') {
      setVoiceRegistrationNotice('Allow incoming-call notifications first. No call registration was attempted.');
      return;
    }
    setRegisteringIncomingVoice(true);
    setVoiceRegistrationNotice(null);
    try {
      const response = await apiFetch('/api/jerry/phone/voice/token', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceRegistrationId: approvedDeviceRegistrationId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || typeof payload.token !== 'string') {
        throw new Error(payload.error || 'Jerry could not issue an incoming-only voice token.');
      }
      await registerNativeIncomingVoice(payload.token);
      setVoiceRegistrationNotice('This approved Android device is registered for incoming-call push delivery. Live call answering is not enabled yet.');
    } catch (err) {
      setVoiceRegistrationNotice(err instanceof Error ? err.message : 'Incoming-call registration failed.');
    } finally {
      setRegisteringIncomingVoice(false);
    }
  };

  const playVoicemail = async (callId: string) => {
    if (!idToken) return;
    try {
      const response = await apiFetch(`/api/jerry/phone/voicemails/${encodeURIComponent(callId)}/audio`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!response.ok) throw new Error('Jerry could not open this private voicemail.');
      const blob = await response.blob();
      if (voicemailUrl) URL.revokeObjectURL(voicemailUrl);
      setVoicemailUrl(URL.createObjectURL(blob));
      setPlayingVoicemailId(callId);
    } catch (err) {
      setVoicemailNotice(err instanceof Error ? err.message : 'Voicemail playback is unavailable.');
    }
  };

  const serviceActive = status?.serviceStatus === 'active';
  const deviceOnline = status?.devicePresence === 'online';

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">Jerry communications</p>
          <h2 className="mt-1 text-2xl font-bold text-slate-950">Online Phone</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Cloud-hosted UK mobile number for calls, SMS and voicemail. The cloud number and this device's internet presence are monitored separately.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}
      {(incomingCall || ['connecting', 'connected', 'reconnecting'].includes(callState ?? '')) && (
        <article className="rounded-2xl border border-cyan-200 bg-cyan-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-cyan-950">
                {incomingCall ? 'Incoming call to Jerry' : callState === 'connected' ? 'Call connected' : callState === 'reconnecting' ? 'Reconnecting call' : 'Connecting call'}
              </h3>
              <p className="mt-1 text-sm text-cyan-900">
                {incomingCall ? 'Answer only if you want to speak. Microphone permission is requested only when you tap Answer.' : 'The call is controlled from this device.'}
              </p>
              {callActionNotice && <p role="status" className="mt-2 text-sm text-cyan-900">{callActionNotice}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {incomingCall && <>
                <button type="button" onClick={() => void acceptIncomingCall()} disabled={callActionBusy || !serviceActive || !deviceOnline || !approvedDeviceRegistrationId}
                  className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {callActionBusy ? 'Please wait…' : 'Answer'}
                </button>
                <button type="button" onClick={() => void rejectIncomingCall()} disabled={callActionBusy}
                  className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-800 disabled:opacity-50">
                  Reject
                </button>
              </>}
              {!incomingCall && callState === 'connected' && (
                <button type="button" onClick={() => void hangUpCall()} disabled={callActionBusy}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {callActionBusy ? 'Ending…' : 'Hang up'}
                </button>
              )}
            </div>
          </div>
        </article>
      )}


      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600">Cloud number service</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${serviceActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
              {status?.serviceStatus?.replaceAll('_', ' ') ?? 'Checking'}
            </span>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Phone className="h-6 w-6 text-cyan-700" />
            <div>
              <p className="text-lg font-bold text-slate-950">{status?.phoneNumber ?? '+44 7 — not assigned'}</p>
              <p className="text-xs text-slate-500">UK mobile range · +44 7</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-slate-50 p-2"><Phone className="mx-auto mb-1 h-4 w-4" /><span>Voice {status?.capabilities.voice ? 'on' : 'off'}</span></div>
            <div className="rounded-lg bg-slate-50 p-2"><MessageSquare className="mx-auto mb-1 h-4 w-4" /><span>SMS {status?.capabilities.sms ? 'on' : 'off'}</span></div>
            <div className="rounded-lg bg-slate-50 p-2"><Voicemail className="mx-auto mb-1 h-4 w-4" /><span>Voicemail {status?.capabilities.voicemail ? 'on' : 'off'}</span></div>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600">Jerry app connectivity</span>
            {deviceOnline
              ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800"><Wifi className="h-3.5 w-3.5" /> Online</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800"><WifiOff className="h-3.5 w-3.5" /> Offline</span>}
          </div>
          <p className="mt-4 text-sm text-slate-700">Last device heartbeat</p>
          <p className="mt-1 text-base font-semibold text-slate-950">{readableDate(status?.lastHeartbeatAt ?? null)}</p>
          <p className="mt-4 text-xs leading-5 text-slate-500">The app shows offline when no approved device heartbeat is received for 90 seconds. The cloud number may remain reachable independently.</p>
        </article>
      </div>

      {typeof window !== 'undefined' && window.JerryNativeAuth && (
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-950">Incoming-call notifications</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Allow Jerry to show an alert when a Twilio incoming-call invite is received. This does not enable live answering.
              </p>
              {notificationPermission !== 'unknown' && (
                <p className="mt-2 text-xs text-slate-500">
                  {notificationPermission === 'granted' ? 'Android notification permission granted.' :
                    notificationPermission === 'denied' ? 'Permission not granted. You can change it in Android settings.' :
                      'Native notification permission request is unavailable.'}
                </p>
              )}
            </div>
            <button type="button" onClick={() => void requestCallNotifications()} disabled={requestingNotifications || notificationPermission === 'granted'}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
              {requestingNotifications ? 'Requesting…' : notificationPermission === 'granted' ? 'Enabled' : 'Allow alerts'}
            </button>
          </div>
        </article>
      )}

      {typeof window !== 'undefined' && window.JerryNativeAuth && (
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-950">Register this device for incoming calls</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Uses Jerry's short-lived incoming-only token and this Android installation's Firebase push token. Registration is available only while the phone service is active and this approved device is online.
              </p>
              {voiceRegistrationNotice && <p role="status" className="mt-2 text-sm text-slate-600">{voiceRegistrationNotice}</p>}
            </div>
            <button type="button" onClick={() => void registerIncomingVoice()}
              disabled={registeringIncomingVoice || !serviceActive || !status?.capabilities.voice || !deviceOnline || !approvedDeviceRegistrationId || notificationPermission !== 'granted'}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
              {registeringIncomingVoice ? 'Registering…' : 'Register device'}
            </button>
          </div>
        </article>
      )}

      {!serviceActive && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div>
              <h3 className="font-semibold text-blue-950">Paid activation is locked</h3>
              <p className="mt-1 text-sm leading-6 text-blue-900">
                No number has been purchased or activated. No provider credentials or billable actions are enabled. Jerry will wait for a separate, scoped owner approval covering the number rental, usage budget and renewal terms.
              </p>
            </div>
          </div>
        </div>
      )}

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-semibold text-slate-950">Provider cost preview · Twilio UK</h3>
        <p className="mt-1 text-xs text-slate-500">Published USD list prices; not a purchase quote. Rates may change and the provider Console price must be checked before approval.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['UK mobile number', '$2.50 / month'],
            ['Incoming calls', '$0.0100 / minute'],
            ['Outgoing UK landline', '$0.0158 / minute'],
            ['Outgoing UK mobile', '$0.0305 / minute'],
            ['Browser/app voice leg', '$0.0040 / minute'],
            ['Incoming SMS', '$0.0075 / segment'],
            ['Outgoing SMS', '$0.056 / segment'],
          ].map(([label, price]) => (
            <div key={label} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">{price}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Excludes taxes, carrier surcharges, recording, voicemail storage, transcription, data transfer and any Birmingham egress gateway. SMS is charged per segment.
        </p>
        <p className="mt-2 text-sm font-semibold text-amber-800">No charge is authorized. Activation and every paid add-on remain locked until your separate approval sets a hard budget.</p>
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-950">SMS inbox</h3>
          <span className="text-xs text-slate-500">{messages.length} messages</span>
        </div>
        {inboxNotice && <p className="mt-3 text-sm text-slate-500">{inboxNotice}</p>}
        {!inboxNotice && messages.length === 0 && <p className="mt-3 text-sm text-slate-500">No messages received yet.</p>}
        <div className="mt-3 divide-y divide-slate-100">
          {messages.map((message) => (
            <div key={message.id} className="py-3">
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                <span>{message.direction === 'inbound' ? `From ${message.from}` : `To ${message.to}`}</span>
                <span>{readableDate(message.receivedAt)}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">{message.body}</p>
            </div>
          ))}
        </div>
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-950">Recent calls</h3>
          <span className="text-xs text-slate-500">{calls.length} calls</span>
        </div>
        {calls.length === 0 && <p className="mt-3 text-sm text-slate-500">No incoming calls recorded yet.</p>}
        <div className="mt-3 divide-y divide-slate-100">
          {calls.map((call) => (
            <div key={call.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-semibold capitalize text-slate-900">{call.direction} call · {call.call_status.replaceAll('_', ' ')}</p>
                <p className="text-xs text-slate-500">{readableDate(call.created_at)}</p>
              </div>
              <span className="text-xs text-slate-500">
                {call.has_voicemail ? `Voicemail ${call.voicemail_duration_seconds ?? 0}s` : 'No voicemail'}
              </span>
            </div>
          ))}
        </div>
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-950">Private voicemail</h3>
          <span className="text-xs text-slate-500">{voicemails.length} recordings</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Incoming calls currently use a voicemail greeting. Live app-to-app voice answering is still under development.
        </p>
        {voicemailNotice && <p className="mt-3 text-sm text-slate-500">{voicemailNotice}</p>}
        {!voicemailNotice && voicemails.length === 0 && <p className="mt-3 text-sm text-slate-500">No voicemail recordings yet.</p>}
        <div className="mt-3 divide-y divide-slate-100">
          {voicemails.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{readableDate(item.created_at)}</p>
                <p className="text-xs text-slate-500">
                  {item.voicemail_duration_seconds ?? 0}s · {(item.byte_size / 1024).toFixed(0)} KB · encrypted storage
                </p>
              </div>
              <button type="button" onClick={() => void playVoicemail(item.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
                <Voicemail className="h-4 w-4" /> {playingVoicemailId === item.id ? 'Reload audio' : 'Play voicemail'}
              </button>
            </div>
          ))}
        </div>
        {voicemailUrl && <audio className="mt-3 w-full" controls preload="none" src={voicemailUrl}>Audio playback is not supported on this device.</audio>}
      </article>

      <p className="flex items-start gap-2 text-xs leading-5 text-slate-500">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        Third-party services such as WhatsApp and social networks decide whether to accept a virtual number for verification. Jerry cannot guarantee acceptance or bypass their identity, regional or anti-abuse checks.
      </p>
    </section>
  );
}
