import { useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CircleAlert,
  Clock3,
  ListChecks,
  Loader2,
  LockKeyhole,
  MessageCircle,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Volume2,
  Wallet,
} from 'lucide-react';
import type { ChatMessage, JerryState, WorkspaceTab } from '../lib/types';
import { apiFetch } from '../lib/apiClient';
import { OwnerAvatar } from './OwnerAvatar';

interface JerryPresenceBannerProps {
  backendReady: boolean | null;
  onNavigate: (tab: WorkspaceTab) => void;
}

interface JerryWorkspaceCompanionProps {
  state: JerryState;
  authenticated: boolean;
  workspaceLoaded: boolean;
  backendReady: boolean | null;
  onAppendMessages: (messages: ChatMessage[]) => void;
  onSpeakText: (text: string) => Promise<void> | void;
  onNavigate: (tab: WorkspaceTab) => void;
}

function formatMessageTime(timestamp: string): string {
  const parsed = Date.parse(timestamp);
  return Number.isFinite(parsed)
    ? new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
}

export function JerryPresenceBanner({ backendReady, onNavigate }: JerryPresenceBannerProps) {
  const backendLabel = backendReady === true
    ? 'Secure backend ready'
    : backendReady === false
      ? 'Backend unavailable'
      : 'Checking backend';

  return (
    <section className="jerry-presence-banner" aria-label="Jerry AI workspace presence">
      <div className="jerry-holo-orbit">
        <OwnerAvatar name="Jerry" size="xl" className="jerry-holo-avatar" />
      </div>
      <div className="jerry-presence-copy min-w-0">
        <div className="jerry-presence-kicker">
          <Sparkles className="h-3.5 w-3.5" />
          JERRY / PERSONAL AI PARTNER
        </div>
        <h1>Good to see you, Joshua.</h1>
        <p>I’m here to help you build, think things through, or just have a relaxed chat.</p>
        <span className="jerry-ai-disclosure">AI assistant · not a human · owner-controlled actions</span>
      </div>
      <div className="jerry-presence-actions">
        <span className="jerry-connection-chip" role="status">
          <span className={'jerry-status-dot' + (backendReady === true ? ' is-ready' : '')} />
          {backendLabel}
        </span>
        <div className="jerry-presence-buttons">
          <button type="button" className="jerry-primary-action" onClick={() => onNavigate('brain')}>
            <MessageCircle className="h-4 w-4" />
            Chat with Jerry
          </button>
          <button type="button" className="jerry-secondary-action" onClick={() => onNavigate('voice_vision')}>
            <Mic className="h-4 w-4" />
            Voice controls
          </button>
        </div>
      </div>
    </section>
  );
}

export function JerryWorkspaceCompanion({
  state,
  authenticated,
  workspaceLoaded,
  backendReady,
  onAppendMessages,
  onSpeakText,
  onNavigate,
}: JerryWorkspaceCompanionProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatReady = authenticated && workspaceLoaded && backendReady === true;
  const visibleMessages = chatReady ? state.messages.slice(-4) : [];
  const activeGoals = state.goals.filter((goal) => goal.status !== 'completed').length;
  const openTasks = state.tasks.filter((task) => task.status === 'queued' || task.status === 'running').length;
  const approvalTasks = state.tasks.filter((task) => task.status === 'awaiting_approval').length;
  const interruptedTasks = state.tasks.filter((task) => task.status === 'interrupted').length;
  const recentTasks = [...state.tasks]
    .sort((a, b) => {
      const aTime = Date.parse(a.updatedAt);
      const bTime = Date.parse(b.updatedAt);
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    })
    .slice(0, 3);

  const connectionNote = !authenticated
    ? 'Sign in to start a private conversation.'
    : !workspaceLoaded
      ? 'Loading your private workspace before chat becomes available.'
      : backendReady === true
        ? 'Private chat is connected to Jerry’s authenticated backend.'
        : backendReady === false
          ? 'The secure backend is unavailable. No message has been sent.'
          : 'Checking the secure backend connection…';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !chatReady || loading) return;

    setError(null);
    setLoading(true);
    setInput('');

    const userMessage: ChatMessage = {
      id: 'msg-' + Date.now() + '-rail-u',
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
      mode: 'text',
    };
    const history = state.messages.slice(-8).map((message) => ({
      role: message.role,
      content: message.content,
    }));
    const contextSummary = [
      'Owner prefers to be addressed as Joshua.',
      'Workspace snapshot: ' + state.goals.length + ' saved goals, ' + state.tasks.length + ' saved tasks, and ' + state.memories.length + ' saved memory entries.',
      'Task counts: ' + openTasks + ' queued or running, ' + approvalTasks + ' awaiting approval, and ' + interruptedTasks + ' interrupted.',
      'Financial policy: USD is the sole fiat accounting currency; native Bitcoin Mainnet BTC is the only supported cryptocurrency/network.',
      'Treat workspace financial values as reported data unless independently verified; distinguish received funds from pending or projected income.',
      'Conversation is not authorization for purchases, transfers, subscriptions, messages, contracts, or other high-impact actions.',
    ].join('\n');

    onAppendMessages([userMessage]);
    try {
      const response = await apiFetch('/api/jerry/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history,
          contextSummary,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        modelUsed?: string;
        error?: string;
      };
      if (!response.ok || !data.reply?.trim()) {
        throw new Error(data.error || 'Jerry could not respond right now.');
      }
      const jerryMessage: ChatMessage = {
        id: 'msg-' + Date.now() + '-rail-j',
        role: 'jerry',
        content: data.reply.trim(),
        timestamp: new Date().toISOString(),
        mode: 'text',
        modelUsed: data.modelUsed,
      };
      onAppendMessages([jerryMessage]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jerry chat is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="jerry-companion-rail" aria-label="Jerry AI chat and workspace insights">
      <section className="jerry-companion-card" data-testid="jerry-mini-chat">
        <div className="jerry-companion-heading">
          <div>
            <div className="jerry-presence-kicker"><Bot className="h-3.5 w-3.5" /> AI CHAT</div>
            <h2>Talk with Jerry</h2>
            <p>Ask about a plan, share an idea, or just chat. It doesn’t all have to be work.</p>
          </div>
          <button type="button" className="jerry-companion-open" onClick={() => onNavigate('brain')} aria-label="Open full Jerry conversation">
            Open <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="jerry-mini-messages" role="log" aria-live="polite" aria-relevant="additions text">
          {visibleMessages.length === 0 ? (
            <div className="jerry-mini-empty">
              {chatReady
                ? 'Hey Joshua. I’m here — we can talk through an idea, solve something, or simply have a chat.'
                : connectionNote}
            </div>
          ) : visibleMessages.map((message) => (
            <div
              key={message.id}
              className={'jerry-mini-message ' + (message.role === 'user' ? 'jerry-mini-message--owner' : 'jerry-mini-message--jerry')}
            >
              <div className="jerry-mini-meta">
                <span>{message.role === 'user' ? 'Joshua' : 'Jerry'}</span>
                <span>{formatMessageTime(message.timestamp)}</span>
              </div>
              <p>{message.content.length > 420 ? message.content.slice(0, 420) + '…' : message.content}</p>
              {message.role === 'jerry' && (
                <button type="button" className="jerry-mini-speak" onClick={() => void onSpeakText(message.content)}>
                  <Volume2 className="h-3 w-3" />
                  Read aloud
                </button>
              )}
            </div>
          ))}
          {loading && (
            <div className="jerry-mini-status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Jerry is thinking…
            </div>
          )}
        </div>

        {error && <p className="jerry-mini-error" role="alert">{error}</p>}

        <form className="jerry-mini-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="jerry-companion-input">Message Jerry</label>
          <input
            id="jerry-companion-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={4000}
            placeholder="Say hello or ask Jerry something…"
            disabled={!chatReady || loading}
            autoComplete="off"
          />
          <button type="submit" aria-label="Send message to Jerry" disabled={!chatReady || loading || !input.trim()}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
        <p className="jerry-mini-status">
          {chatReady ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
          {connectionNote}
        </p>
        <p className="jerry-mini-status"><Mic className="h-3.5 w-3.5" /> Microphone is off in this panel; voice starts only when you open Voice controls.</p>
      </section>

      <section className="jerry-companion-card" aria-labelledby="jerry-insights-heading">
        <div className="jerry-companion-heading">
          <div>
            <div className="jerry-presence-kicker"><Activity className="h-3.5 w-3.5" /> WORKSPACE INSIGHTS</div>
            <h2 id="jerry-insights-heading">Current workspace</h2>
          </div>
        </div>
        <div className="jerry-insight-grid">
          <div className="jerry-insight-tile"><span>Active goals</span><strong>{activeGoals}</strong><Target className="h-3.5 w-3.5 text-blue-700" /></div>
          <div className="jerry-insight-tile"><span>Open tasks</span><strong>{openTasks}</strong><ListChecks className="h-3.5 w-3.5 text-cyan-400" /></div>
          <div className="jerry-insight-tile"><span>Awaiting approval</span><strong>{approvalTasks}</strong><ShieldCheck className="h-3.5 w-3.5 text-amber-700" /></div>
          <div className="jerry-insight-tile"><span>Interrupted</span><strong>{interruptedTasks}</strong><Clock3 className="h-3.5 w-3.5 text-violet-400" /></div>
        </div>
      </section>

      <section className="jerry-companion-card" aria-labelledby="jerry-activity-heading">
        <div className="jerry-companion-heading">
          <div>
            <div className="jerry-presence-kicker"><ListChecks className="h-3.5 w-3.5" /> ACTIVITY</div>
            <h2 id="jerry-activity-heading">Latest task updates</h2>
          </div>
        </div>
        <div className="jerry-activity-list">
          {recentTasks.length === 0 ? (
            <p className="jerry-voice-preference">No task activity has been recorded yet.</p>
          ) : recentTasks.map((task) => (
            <div className="jerry-activity-row" key={task.id}>
              <p>{task.title}</p>
              <span>{task.status.replace(/_/g, ' ')}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="jerry-companion-card" aria-label="Voice preference">
        <div className="jerry-policy-kicker"><Mic className="h-3.5 w-3.5" /> VOICE PREFERENCE</div>
        <p className="jerry-voice-preference">Saved preference: <strong>{state.owner.preferredVoice}</strong>. This is not proof that a provider is configured or currently active.</p>
        {state.owner.voiceProfile && <p className="jerry-voice-preference">{state.owner.voiceProfile}</p>}
      </section>

      <section className="jerry-companion-card" aria-label="Safety and cost controls">
        <div className="jerry-policy-card">
          <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400" />
          <div>
            <strong>Owner-controlled safety</strong>
            <p>High-impact actions require scoped approval and fresh confirmation. Voice alone cannot authorize sensitive actions.</p>
          </div>
        </div>
        <div className="jerry-policy-card mt-3">
          <Wallet className="h-4 w-4 shrink-0 text-blue-700" />
          <div>
            <strong>Financial boundaries</strong>
            <p>USD is the fiat reporting currency; Bitcoin Mainnet BTC is the only supported crypto network. This panel cannot initiate a transfer.</p>
          </div>
        </div>
        <div className="jerry-policy-card mt-3">
          <LockKeyhole className="h-4 w-4 shrink-0 text-violet-400" />
          <div>
            <strong>Cost discipline</strong>
            <p>Prefer free, local and open-source capabilities. Paid APIs, subscriptions and purchases need explicit owner approval; external data and network costs may still apply.</p>
          </div>
        </div>
      </section>
    </aside>
  );
}
