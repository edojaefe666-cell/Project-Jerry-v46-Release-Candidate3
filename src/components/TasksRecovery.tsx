import { useEffect, useState, type FormEvent } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Play,
  PauseOctagon,
  Plus,
  DollarSign,
  Loader2,
  History,
} from 'lucide-react';
import { buildDailyProfitPlan } from '../lib/jerryEngine';
import type { ApprovalRequest, AutonomousTask, Goal, JerryState, TaskExecutionStatus } from '../lib/types';
import { apiFetch } from '../lib/apiClient';

type OwnerExecutionHistory = {
  executionId:string; taskId:string; action:string; status:string; attemptCount:number; maxAttempts:number;
  failureCode:string|null; externalReference:string|null; createdAt:string; updatedAt:string;
  startedAt:string|null; finishedAt:string|null;
  attempts:Array<{attemptNumber:number;status:string;workerId:string;startedAt:string;finishedAt:string|null;failureCode:string|null}>;
  events:Array<{eventType:string;workerId:string;createdAt:string}>;
  reviewNotes:Array<{noteId:string;disposition:'reviewed'|'needs_follow_up';note:string;createdAt:string}>;
};
type OwnerReconciliation = { reconciliationId:string; executionId:string; decision:'confirmed_effect'|'confirmed_no_effect'|'unresolved'; evidenceSource:string; evidenceReference:string; evidenceSha256:string; observedAt:string; ownerStatement:string; createdAt:string };
type ReconciliationDraft = { decision:'confirmed_effect'|'confirmed_no_effect'|'unresolved'; evidenceSource:'provider_dashboard'|'bank_statement'|'blockchain_explorer'|'recipient_confirmation'|'service_record'|'other'; evidenceReference:string; evidenceSha256:string; observedAt:string; ownerStatement:string };
type EvidenceIntegrityCheck = { integrityCheckId:string; reconciliationId:string; executionId:string; claimedSha256:string; computedSha256:string; contentBytes:number; integrityMatches:boolean; checkedAt:string };
type OwnerTrustedReceipt = { trustedReceiptId:string; executionId:string; providerName:string; keyId:string; receiptId:string; action:string; outcome:'accepted'|'rejected'|'settled'|'not_found'; externalReference:string|null; issuedAt:string; expiresAt:string; signedReceiptSha256:string; signatureSha256:string; recordedAt:string };
type CanonicalDryRun = {
  mode: 'dry_run';
  dryRunId: string;
  emergencyStopActive: boolean;
  dispatchPerformed: false;
  externalActionsPerformed: false;
  summary: { total: number; readyForOwnerReview: number; blocked: number; notAuthorized: number; alreadyTerminal: number };
  items: Array<{ taskId: string; title: string; status: string; decision: string; blockers: string[] }>;
};

interface TasksRecoveryProps {
  tasks: AutonomousTask[];
  goals: Goal[];
  autonomyThresholdUsd: number;
  dailyProfitThresholdUsd?: number;
  monthlyNetProfitUsd?: number;
  profitReserveUsd?: number;
  lastDailyProfitRunDate?: string;
  onCreateTask: (input: {
    goalId: string;
    title: string;
    description: string;
    category: AutonomousTask['category'];
    financialImpactUsd: number;
    expectedRevenueUsd?: number;
    backgroundEligible: boolean;
  }) => { ok: boolean; error?: string };
  onRecoverInterrupted: () => number;
  onUpdateTaskStatus: (taskId: string, status: TaskExecutionStatus, checkpoint?: string) => void;
  onExecuteTaskForIncome: (taskId: string, expectedRevenueUsd: number, approvalId?: string) => Promise<string>;
  onRunDailyProfitAutopilot: () => Promise<string>;
  onServerState: (state: JerryState) => void;
}

const FILTER_OPTIONS: Array<{ id: 'all' | TaskExecutionStatus; label: string }> = [
  { id: 'all', label: 'All Tasks' },
  { id: 'awaiting_approval', label: 'Awaiting Approval' },
  { id: 'running', label: 'Running' },
  { id: 'interrupted', label: 'Interrupted' },
  { id: 'completed', label: 'Completed' },
];

const INCOME_PRESETS = [
  {
    title: 'Deliver Carrier Invoice Variance Audit for Pilot Client',
    description: 'Run automated OCR audit on 25 carrier bills of lading and bill fixed pilot fee.',
    category: 'operations' as const,
    expectedRevenueUsd: 295,
  },
  {
    title: 'Process Document Extraction API Overage Settlement',
    description: 'Reconcile monthly API metered usage and settle invoice to Bitcoin settlement record.',
    category: 'operations' as const,
    expectedRevenueUsd: 180,
  },
  {
    title: 'Complete B2B Workflow Automation Milestone Deliverable',
    description: 'Ship automated ledger sync module for retainer client and record milestone payout.',
    category: 'engineering' as const,
    expectedRevenueUsd: 650,
  },
];

export function TasksRecovery({
  tasks,
  goals,
  autonomyThresholdUsd,
  dailyProfitThresholdUsd = 1000,
  monthlyNetProfitUsd = 4731,
  profitReserveUsd = 1450,
  lastDailyProfitRunDate,
  onCreateTask,
  onRecoverInterrupted,
  onUpdateTaskStatus,
  onExecuteTaskForIncome,
  onRunDailyProfitAutopilot,
  onServerState,
}: TasksRecoveryProps) {
  const [filter, setFilter] = useState<'all' | TaskExecutionStatus>('all');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goalId, setGoalId] = useState(goals[0]?.id ?? 'goal-b2b-invoicing');
  const [category, setCategory] = useState<AutonomousTask['category']>('operations');
  const [financialImpact, setFinancialImpact] = useState('0');
  const [expectedRevenue, setExpectedRevenue] = useState('0');
  const [approvalId, setApprovalId] = useState('');
  const [backgroundEligible, setBackgroundEligible] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);\n  const [taskApprovals, setTaskApprovals] = useState<ApprovalRequest[]>([]);\n  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [runningDailyRoutine, setRunningDailyRoutine] = useState(false);
  const [canonicalDryRun, setCanonicalDryRun] = useState<CanonicalDryRun | null>(null);
  const [loadingDryRun, setLoadingDryRun] = useState(false);
  const [executionHistory,setExecutionHistory] = useState<OwnerExecutionHistory[]>([]);
  const [loadingExecutionHistory,setLoadingExecutionHistory] = useState(false);
  const [reviewDrafts,setReviewDrafts] = useState<Record<string,string>>({});
  const [savingReviewId,setSavingReviewId] = useState<string|null>(null);
  const [reconciliationItems,setReconciliationItems] = useState<Record<string,OwnerReconciliation[]>>({});
  const [reconciliationDrafts,setReconciliationDrafts] = useState<Record<string,ReconciliationDraft>>({});
  const [savingReconciliationId,setSavingReconciliationId] = useState<string|null>(null);
  const [evidenceContentDrafts,setEvidenceContentDrafts] = useState<Record<string,string>>({});
  const [integrityChecks,setIntegrityChecks] = useState<Record<string,EvidenceIntegrityCheck[]>>({});
  const [checkingEvidenceId,setCheckingEvidenceId] = useState<string|null>(null);
  const [trustedReceipts,setTrustedReceipts] = useState<Record<string,OwnerTrustedReceipt[]>>({});
  const [trustedReceiptDrafts,setTrustedReceiptDrafts] = useState<Record<string,string>>({});
  const [trustedSignatureDrafts,setTrustedSignatureDrafts] = useState<Record<string,string>>({});
  const [submittingTrustedReceiptId,setSubmittingTrustedReceiptId] = useState<string|null>(null);
  const [lookingUpTrustedReceiptId,setLookingUpTrustedReceiptId] = useState<string|null>(null);

  const loadTaskApprovals = async () => {
    try {
      const response = await apiFetch('/api/approvals');
      const data = await response.json() as { approvals?: ApprovalRequest[]; error?: string };
      if (!response.ok || !Array.isArray(data.approvals)) throw new Error(data.error || 'Unable to load task approvals.');
      setTaskApprovals(data.approvals.filter(item => item.kind === 'autonomous_task'));
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to load task approvals.');
    }
  };
  useEffect(() => { void loadTaskApprovals(); }, []);

  const requestTaskApproval = async (task: AutonomousTask) => {
    if (approvalBusyId || task.status !== 'awaiting_approval' || !task.requiresApproval || task.financialImpactUsd !== 0) return;
    setApprovalBusyId(task.id);
    try {
      const response = await apiFetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'autonomous_task',
          subjectId: task.id,
          title: task.title,
          reason: 'Request owner review of this exact zero-cost task.',
        }),
      });
      const data = await response.json() as { approval?: ApprovalRequest; state?: JerryState; error?: string };
      if (!response.ok || !data.approval?.scopeHash || !data.state) throw new Error(data.error || 'Server did not create a scope-bound task approval.');
      onServerState(data.state);
      await loadTaskApprovals();
      setFeedback('Task approval request recorded by the server. No task has started.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to request task approval.');
    } finally { setApprovalBusyId(null); }
  };

  const decideTaskApproval = async (approval: ApprovalRequest, decision: 'approved' | 'rejected') => {
    if (approvalBusyId || approval.decision !== 'pending' || !approval.scopeHash) return;
    setApprovalBusyId(approval.id);
    try {
      const response = await apiFetch('/api/approvals/' + encodeURIComponent(approval.id) + '/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const data = await response.json() as { approval?: ApprovalRequest; state?: JerryState; error?: string };
      if (!response.ok || !data.approval || !data.state) throw new Error(data.error || 'Server rejected the task approval decision.');
      onServerState(data.state);
      await loadTaskApprovals();
      setFeedback(decision === 'approved'
        ? 'Owner approval recorded. The task is queued only; execution remains disabled until a verified adapter is connected.'
        : 'Task rejection recorded by the server. No task was executed.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to record task approval decision.');
    } finally { setApprovalBusyId(null); }
  };

  const dailyPlan = buildDailyProfitPlan(
    dailyProfitThresholdUsd,
    monthlyNetProfitUsd,
    lastDailyProfitRunDate
  );

  const handlePreviewCanonicalTasks = async () => {
    if (loadingDryRun) return;
    setLoadingDryRun(true);
    try {
      const response = await apiFetch('/api/jerry/tasks/dry-run?limit=100');
      const data = await response.json() as CanonicalDryRun & { error?: string };
      if (!response.ok || data.mode !== 'dry_run' || data.dispatchPerformed !== false || data.externalActionsPerformed !== false) {
        throw new Error(data.error || 'Jerry could not verify a safe dry-run preview.');
      }
      setCanonicalDryRun(data);
      setFeedback('Read-only task preview completed. No tasks were dispatched and no external actions were performed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load canonical task execution preview.');
    } finally {
      setLoadingDryRun(false);
    }
  };
  const transitionCanonicalTask = async (taskId: string, to: 'planned' | 'blocked' | 'cancelled') => {
    try {
      const response = await apiFetch('/api/jerry/tasks/' + encodeURIComponent(taskId) + '/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, reason: 'Owner action from the canonical task monitor; no execution authority granted.' }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Task review transition was rejected.');
      setFeedback(to === 'cancelled' ? 'Task cancelled. No external action was performed.' : to === 'blocked' ? 'Task paused in the planning queue. No external action was performed.' : 'Task returned to planning. It remains unauthorized and will not execute.');
      await handlePreviewCanonicalTasks();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update canonical task review state.');
    }
  };
  const handleLoadExecutionHistory = async () => {
    if (loadingExecutionHistory) return;
    setLoadingExecutionHistory(true);
    try {
      const response = await apiFetch('/api/jerry/tasks/executions/history?limit=50');
      const data = await response.json() as {items?:OwnerExecutionHistory[];error?:string;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if (!response.ok || !Array.isArray(data.items) || data.dispatchPerformed !== false || data.externalActionsPerformed !== false) {
        throw new Error(data.error || 'Unable to verify owner execution history.');
      }
      setExecutionHistory(data.items);
      setFeedback(`Loaded ${data.items.length} owner-scoped execution records.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load execution history.');
    } finally { setLoadingExecutionHistory(false); }
  };

  const handleLoadTrustedReceipts = async (executionId:string) => {
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/trusted-receipts');
      const data=await response.json() as {items?:OwnerTrustedReceipt[];error?:string;providerSourceAuthenticityVerified?:boolean;realWorldOutcomeIndependentlyConfirmed?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || !Array.isArray(data.items) || data.providerSourceAuthenticityVerified!==false || data.realWorldOutcomeIndependentlyConfirmed!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Trusted receipt history response failed its safety checks.');
      setTrustedReceipts(current=>({...current,[executionId]:data.items!}));
    } catch(error) { setFeedback(error instanceof Error ? error.message : 'Unable to load trusted provider receipts.'); }
  };

  const handleLookupTrustedReceipt = async (executionId:string) => {
    if(lookingUpTrustedReceiptId) return;
    setLookingUpTrustedReceiptId(executionId);
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/trusted-receipts/lookup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})});
      const data=await response.json() as {error?:string;status?:string;providerSourceAuthenticityVerified?:boolean;realWorldOutcomeIndependentlyConfirmed?:boolean;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || data.providerSourceAuthenticityVerified!==false || data.realWorldOutcomeIndependentlyConfirmed!==false || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Read-only receipt lookup failed its safety checks.');
      await handleLoadTrustedReceipts(executionId);
      setFeedback(data.status==='verified_and_recorded'?'Signed provider receipt retrieved, verified and recorded. No task was dispatched.':data.status==='receipt_not_found'?'Provider returned no signed receipt. The execution remains quarantined.':'No read-only provider adapter is configured. The execution remains quarantined.');
    } catch(error) { setFeedback(error instanceof Error ? error.message : 'Unable to query provider receipt.'); }
    finally { setLookingUpTrustedReceiptId(null); }
  };
  const handleSubmitTrustedReceipt = async (executionId:string) => {
    if(submittingTrustedReceiptId) return;
    let receipt:unknown;
    try { receipt=JSON.parse(trustedReceiptDrafts[executionId] ?? ''); } catch { setFeedback('The provider receipt must be valid JSON.'); return; }
    const signatureHex=(trustedSignatureDrafts[executionId] ?? '').trim();
    if(!receipt || typeof receipt!=='object' || !/^[a-f0-9]{128}$/i.test(signatureHex)) { setFeedback('Provide a receipt JSON object and a 128-character hexadecimal Ed25519 signature.'); return; }
    setSubmittingTrustedReceiptId(executionId);
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/trusted-receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt,signatureHex})});
      const data=await response.json() as {error?:string;signatureVerified?:boolean;providerSourceAuthenticityVerified?:boolean;realWorldOutcomeIndependentlyConfirmed?:boolean;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;receipt?:OwnerTrustedReceipt};
      if(!response.ok || data.signatureVerified!==true || data.providerSourceAuthenticityVerified!==false || data.realWorldOutcomeIndependentlyConfirmed!==false || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || !data.receipt) throw new Error(data.error || 'Provider receipt was not safely verified.');
      setTrustedReceiptDrafts(current=>({...current,[executionId]:''}));
      setTrustedSignatureDrafts(current=>({...current,[executionId]:''}));
      await handleLoadTrustedReceipts(executionId);
      setFeedback('Provider receipt signature verified and recorded. This does not independently prove the external outcome or authorize retry.');
    } catch(error) { setFeedback(error instanceof Error ? error.message : 'Unable to submit trusted provider receipt.'); }
    finally { setSubmittingTrustedReceiptId(null); }
  };
  const handleSaveExecutionReview = async (executionId:string,disposition:'reviewed'|'needs_follow_up') => {
    const note=(reviewDrafts[executionId] ?? '').trim();
    if (!note || savingReviewId) return;
    setSavingReviewId(executionId);
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/review',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({disposition,note}),
      });
      const data=await response.json() as {error?:string;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;review?:unknown};
      if (!response.ok || data.ledgerStatusChanged !== false || data.retryAuthorized !== false || !data.review) {
        throw new Error(data.error || 'Review note could not be verified.');
      }
      setReviewDrafts(current=>({...current,[executionId]:''}));
      await handleLoadExecutionHistory();
      setFeedback('Review note saved. Ledger status unchanged; no retry authorized.');
    } catch(err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save review note.');
    } finally { setSavingReviewId(null); }
  };

  const localDateTimeInputValue = () => { const now=new Date(); return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16); };
  const defaultReconciliationDraft = (): ReconciliationDraft => ({decision:'unresolved',evidenceSource:'other',evidenceReference:'',evidenceSha256:'',observedAt:localDateTimeInputValue(),ownerStatement:''});
  const handleLoadReconciliation = async (executionId:string) => {
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/reconciliation');
      const data=await response.json() as {items?:OwnerReconciliation[];error?:string;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || !Array.isArray(data.items) || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Reconciliation evidence response was not safe.');
      setReconciliationItems(current=>({...current,[executionId]:data.items!}));
    } catch(err) { setFeedback(err instanceof Error ? err.message : 'Unable to load reconciliation evidence.'); }
  };
  const handleVerifyEvidenceContent = async (executionId:string,reconciliationId:string) => {
    const evidenceContent=evidenceContentDrafts[reconciliationId] ?? '';
    if(!evidenceContent.trim() || checkingEvidenceId) return;
    setCheckingEvidenceId(reconciliationId);
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/reconciliation/'+encodeURIComponent(reconciliationId)+'/integrity-checks',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({evidenceContent}),
      });
      const data=await response.json() as {error?:string;check?:EvidenceIntegrityCheck;evidenceIntegrityVerified?:boolean;sourceAuthenticityVerified?:boolean;executionOutcomeVerified?:boolean;evidenceContentPersisted?:boolean;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || !data.check || data.evidenceIntegrityVerified!==data.check.integrityMatches || data.sourceAuthenticityVerified!==false || data.executionOutcomeVerified!==false || data.evidenceContentPersisted!==false || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Evidence integrity result failed its safety checks.');
      setIntegrityChecks(current=>({...current,[reconciliationId]:[...(current[reconciliationId] ?? []),data.check!]}));
      setEvidenceContentDrafts(current=>({...current,[reconciliationId]:''}));
      setFeedback(data.check.integrityMatches ? 'Evidence digest matches the supplied UTF-8 content. Source authenticity and execution outcome remain unverified.' : 'Evidence digest mismatch. The evidence does not match the owner-claimed SHA-256 digest.');
    } catch(err) { setFeedback(err instanceof Error ? err.message : 'Unable to verify evidence content.'); }
    finally { setCheckingEvidenceId(null); }
  };
  const handleLoadEvidenceIntegrityChecks = async (executionId:string,reconciliationId:string) => {
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/reconciliation/'+encodeURIComponent(reconciliationId)+'/integrity-checks');
      const data=await response.json() as {items?:EvidenceIntegrityCheck[];error?:string;sourceAuthenticityVerified?:boolean;executionOutcomeVerified?:boolean;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || !Array.isArray(data.items) || data.sourceAuthenticityVerified!==false || data.executionOutcomeVerified!==false || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Evidence integrity history response was not safe.');
      setIntegrityChecks(current=>({...current,[reconciliationId]:data.items!}));
    } catch(err) { setFeedback(err instanceof Error ? err.message : 'Unable to load evidence integrity history.'); }
  };

  const handleSaveReconciliation = async (executionId:string) => {
    const draft=reconciliationDrafts[executionId] ?? defaultReconciliationDraft();
    if(savingReconciliationId || !draft.evidenceReference.trim() || !/^[a-f0-9]{64}$/.test(draft.evidenceSha256) || !Number.isFinite(new Date(draft.observedAt).getTime()) || !draft.ownerStatement.trim()) return;
    setSavingReconciliationId(executionId);
    try {
      const response=await apiFetch('/api/jerry/tasks/executions/'+encodeURIComponent(executionId)+'/reconciliation',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,observedAt:new Date(draft.observedAt).toISOString()}),
      });
      const data=await response.json() as {error?:string;reconciliation?:OwnerReconciliation;evidenceIndependentlyVerifiedByJerry?:boolean;ledgerStatusChanged?:boolean;retryAuthorized?:boolean;dispatchPerformed?:boolean;externalActionsPerformed?:boolean};
      if(!response.ok || !data.reconciliation || data.evidenceIndependentlyVerifiedByJerry!==false || data.ledgerStatusChanged!==false || data.retryAuthorized!==false || data.dispatchPerformed!==false || data.externalActionsPerformed!==false) throw new Error(data.error || 'Reconciliation record could not be verified.');
      setReconciliationDrafts(current=>({...current,[executionId]:defaultReconciliationDraft()}));
      await handleLoadReconciliation(executionId);
      setFeedback('Owner-attested evidence recorded. Jerry has not independently verified it; quarantine remains and no retry is authorized.');
    } catch(err) { setFeedback(err instanceof Error ? err.message : 'Unable to save reconciliation evidence.'); }
    finally { setSavingReconciliationId(null); }
  };

  const handleRunDailyRoutine = async () => {
    setRunningDailyRoutine(true);
    try {
      const msg = await onRunDailyProfitAutopilot();
      setFeedback(msg);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to complete daily routine right now.'
      );
    } finally {
      setRunningDailyRoutine(false);
    }
  };

  const interruptedCount = tasks.filter((t) => t.status === 'interrupted').length;
  const filteredTasks = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);
  const totalTaskRevenue = tasks.reduce((sum, t) => sum + (t.realizedRevenueUsd ?? 0), 0);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const result = onCreateTask({
      goalId,
      title: title.trim(),
      description: description.trim() || 'Autonomous operational work unit.',
      category,
      financialImpactUsd: Number(financialImpact) || 0,
      expectedRevenueUsd: Number(expectedRevenue) || 0,
      backgroundEligible,
    });
    if (!result.ok) {
      setFeedback(result.error ?? 'Duplicate task blocked by idempotency guard.');
      return;
    }
    setFeedback('Task queued with idempotency lock.');
    setTitle('');
    setDescription('');
    setFinancialImpact('0');
    setExpectedRevenue('0');
    setApprovalId('');
  };

  const handleResumeAll = () => {
    const recovered = onRecoverInterrupted();
    setFeedback(
      recovered > 0
        ? `Recovered ${recovered} interrupted task${recovered === 1 ? '' : 's'} from server-verified checkpoints.`
        : 'Recovery is currently blocked: no verified server-side recovery worker is connected. No task was resumed.'
    );
  };

  const handleRunTask = async (task: AutonomousTask, customRevenue?: number) => {
    setExecutingId(task.id);
    try {
      const rev = customRevenue ?? task.expectedRevenueUsd ?? 0;
      const summary = await onExecuteTaskForIncome(task.id, rev, approvalId.trim() || undefined);
      setFeedback(summary);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Task execution encountered a network error.'
      );
    } finally {
      setExecutingId(null);
    }
  };

  const handleQueuePresetIncomeTask = (preset: (typeof INCOME_PRESETS)[number]) => {
    const result = onCreateTask({
      goalId: goals[0]?.id ?? 'goal-b2b-invoicing',
      title: preset.title,
      description: preset.description,
      category: preset.category,
      financialImpactUsd: 0,
      expectedRevenueUsd: preset.expectedRevenueUsd,
      backgroundEligible: true,
    });
    if (!result.ok) {
      setFeedback(result.error ?? 'This revenue task is already active in your queue.');
      return;
    }
    setFeedback(
      `Queued income task "${preset.title}" (${preset.expectedRevenueUsd} potential revenue only). This is only an estimate; no task has run and no revenue has been earned.`
    );
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Canonical Task Engine · Evidence-Gated Preview</h2>
            <p className="text-xs text-slate-500 mt-1">Read-only scheduling preview of persisted owner tasks. Dependencies must be completed and verified. High-impact actions remain blocked for separate task-scoped approval.</p>
          </div>
          <button type="button" onClick={() => void handlePreviewCanonicalTasks()} disabled={loadingDryRun} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {loadingDryRun ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {loadingDryRun ? 'Checking tasks…' : 'Preview task readiness'}
          </button>
        </div>
        {canonicalDryRun && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 p-3"><strong>{canonicalDryRun.summary.total}</strong><p className="text-slate-500">Tasks checked</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><strong>{canonicalDryRun.summary.readyForOwnerReview}</strong><p className="text-slate-500">Ready for review</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><strong>{canonicalDryRun.summary.blocked}</strong><p className="text-slate-500">Blocked</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><strong>{canonicalDryRun.summary.notAuthorized}</strong><p className="text-slate-500">Not authorized</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><strong>{canonicalDryRun.summary.alreadyTerminal}</strong><p className="text-slate-500">Terminal</p></div>
            </div>
            <p className="text-xs font-medium text-slate-700">{canonicalDryRun.emergencyStopActive ? 'Emergency stop is active: all dispatch remains blocked.' : 'Emergency stop is not active. This preview still performs no dispatch.'}</p>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {canonicalDryRun.items.map(item => (
                <div key={item.taskId} className="p-3 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-900">{item.title}</span>
                    <span className="text-[11px] rounded-full bg-slate-100 px-2 py-1 text-slate-700">{item.decision.replaceAll('_', ' ')}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">Status: {item.status}{item.blockers.length ? ' · ' + item.blockers.join('; ') : ''}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(item.status === 'evaluated' || item.status === 'planned' || item.status === 'waiting_for_approval') && <button type="button" onClick={() => void transitionCanonicalTask(item.taskId, 'blocked')} className="text-[11px] rounded border border-amber-300 px-2 py-1 text-amber-800">Pause planning</button>}
                    {item.status === 'blocked' && <button type="button" onClick={() => void transitionCanonicalTask(item.taskId, 'planned')} className="text-[11px] rounded border border-slate-300 px-2 py-1 text-slate-700">Return to planning</button>}
                    {(item.status === 'evaluated' || item.status === 'planned' || item.status === 'waiting_for_approval' || item.status === 'blocked') && <button type="button" onClick={() => void transitionCanonicalTask(item.taskId, 'cancelled')} className="text-[11px] rounded border border-red-200 px-2 py-1 text-red-700">Cancel task</button>}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">Dry-run {canonicalDryRun.dryRunId.slice(0, 16)}… · dispatchPerformed: false · externalActionsPerformed: false</p>
          </div>
        )}
      </section>

      {/* Header & Recovery Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-base font-semibold text-slate-900">
            Autonomous Task Engine, Execution &amp; Income Generation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Routine tasks and revenue deliverables execute under idempotent checkpoints; commitments above{' '}
            <span className="font-mono tabular-nums font-medium text-slate-900">
              ${autonomyThresholdUsd.toLocaleString()}
            </span>{' '}
            pause for explicit approval. Task-generated income:{' '}
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              ${totalTaskRevenue.toLocaleString()}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleResumeAll}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Resume Interrupted Tasks ({interruptedCount})
        </button>
      </section>

      {feedback && (
        <div className="bg-slate-900 text-white text-xs px-4 py-3 rounded-lg flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-300 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top-Most Priority Daily $1,000+ Profit Playbook (Separated from Investment) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Top-Most Priority Daily Routine · Minimum ${dailyPlan.dailyMinimumUsd.toLocaleString()}/Day Profit (Non-Investment Reserve)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero investment drawdown ($0 capital risk). Daily profit generated here is saved directly into your Bitcoin Profit Reserve (current reserve:{' '}
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                ${profitReserveUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              ) and kept separate from investment capital.
            </p>
          </div>
          <button
            type="button"
            disabled={runningDailyRoutine || dailyPlan.executedToday}
            onClick={() => void handleRunDailyRoutine()}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              dailyPlan.executedToday
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            {runningDailyRoutine ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running Daily Routine...
              </>
            ) : dailyPlan.executedToday ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Daily +${dailyPlan.playbookTotalUsd.toLocaleString()} Saved Today
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Carry Out Daily ${dailyPlan.playbookTotalUsd.toLocaleString()} Routine
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {dailyPlan.steps.map((step) => (
            <div key={step.id} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-semibold text-emerald-700">+${step.netProfitUsd}</span>
                <span className="text-slate-500">${step.capitalRiskUsd} investment</span>
              </div>
              <p className="text-xs font-semibold text-slate-900">{step.title}</p>
              <p className="text-xs text-slate-500">{step.channel}</p>
            </div>
          ))}
        </div>
      </section>

      {/* One-Click Income-Generating Tasks */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Ready-to-Execute Revenue Tasks
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Queue a legitimate client deliverable or billing task for Jerry to carry out and settle into Jerry Wallet.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {INCOME_PRESETS.map((preset) => (
            <div
              key={preset.title}
              className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-xs font-mono tabular-nums font-semibold text-emerald-700">
                  +${preset.expectedRevenueUsd} USD Projected Revenue
                </p>
                <p className="text-xs font-semibold text-slate-900">{preset.title}</p>
                <p className="text-xs text-slate-600">{preset.description}</p>
              </div>
              <button
                type="button"
                onClick={() => handleQueuePresetIncomeTask(preset)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <DollarSign className="w-3.5 h-3.5 text-emerald-700" />
                Queue Income Task
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Queue Custom Task Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Dispatch Custom Task</h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label htmlFor="task-title-input" className="block text-xs font-medium text-slate-700 mb-1">
              Task Title
            </label>
            <input
              id="task-title-input"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Audit Q4 carrier pricing tier"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="task-goal-select" className="block text-xs font-medium text-slate-700 mb-1">
              Linked Goal
            </label>
            <select
              id="task-goal-select"
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title.slice(0, 32)}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="task-category-select" className="block text-xs font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              id="task-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as AutonomousTask['category'])}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="research">Research</option>
              <option value="operations">Operations</option>
              <option value="engineering">Engineering</option>
              <option value="outreach">Outreach</option>
              <option value="financial">Financial</option>
            </select>
          </div>
          <div className="md:col-span-1">
            <label htmlFor="task-impact-input" className="block text-xs font-medium text-slate-700 mb-1">
              Cost ($)
            </label>
            <input
              id="task-impact-input"
              type="number"
              min="0"
              value={financialImpact}
              onChange={(e) => setFinancialImpact(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-1">
            <label htmlFor="task-revenue-input" className="block text-xs font-medium text-slate-700 mb-1">
              Rev ($)
            </label>
            <input
              id="task-revenue-input"
              type="number"
              min="0"
              value={expectedRevenue}
              onChange={(e) => setExpectedRevenue(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={!title.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Queue Task
            </button>
          </div>
          <div className="md:col-span-9">
            <label htmlFor="task-desc-input" className="block text-xs font-medium text-slate-700 mb-1">
              Execution Scope
            </label>
            <input
              id="task-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Checkpoint instructions or deliverable details"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-2 pb-2">
            <input
              id="task-bg-eligible"
              type="checkbox"
              checked={backgroundEligible}
              onChange={(e) => setBackgroundEligible(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-700"
            />
            <label htmlFor="task-bg-eligible" className="text-xs text-slate-700">
              Eligible for background WorkManager execution
            </label>
          </div>
        </form>
      </section>

      {/* Filter Bar & Task Queue */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {filteredTasks.length} of {tasks.length} tasks
          </span>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-medium text-slate-700">No tasks match this status filter</p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-2 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Show all tasks
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredTasks.map((task) => {
              const isExecuting = executingId === task.id;
              return (
                <div
                  key={task.id}
                  className="py-4 first:pt-2 last:pb-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="capitalize font-medium text-slate-700">{task.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium inline-flex items-center gap-1 ${
                          task.status === 'completed'
                            ? 'text-emerald-700'
                            : task.status === 'awaiting_approval'
                              ? 'text-amber-700'
                              : task.status === 'interrupted' || task.status === 'rejected'
                                ? 'text-rose-700'
                                : 'text-blue-700'
                        }`}
                      >
                        {task.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {task.status === 'awaiting_approval' && <ShieldAlert className="w-3.5 h-3.5" />}
                        {task.status === 'interrupted' && <AlertTriangle className="w-3.5 h-3.5" />}
                        {task.status.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        ${task.financialImpactUsd.toLocaleString()} cost
                      </span>
                      {(task.expectedRevenueUsd ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-emerald-700 font-medium">
                            +${(task.realizedRevenueUsd ?? task.expectedRevenueUsd ?? 0).toLocaleString()} revenue
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Attempts: {task.attempts}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{task.title}</h3>
                    <p className="text-xs text-slate-600">{task.description}</p>
                    <p className="text-xs text-slate-500">Checkpoint: {task.lastCheckpoint}</p>
                    {task.deliverableOutput && (
                      <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
                        Deliverable: {task.deliverableOutput}
                      </p>
                    )}
                    {task.approvalReason && task.status === 'awaiting_approval' && (
                      <p className="text-xs text-amber-800 font-medium">
                        Gate reason: {task.approvalReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {task.status === 'awaiting_approval' && (() => {
                      const approval = taskApprovals.find(item => item.subjectId === task.id && item.decision === 'pending');
                      if (task.financialImpactUsd !== 0) {
                        return <p className="max-w-xs text-xs text-amber-800">This task has a financial commitment. It cannot use generic task approval; an exact amount, recipient and purpose authorization is required.</p>;
                      }
                      if (!approval) {
                        return <button type="button" disabled={approvalBusyId === task.id} onClick={() => void requestTaskApproval(task)} className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{approvalBusyId === task.id ? 'Requesting…' : 'Request owner approval'}</button>;
                      }
                      return <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-amber-800">Owner decision pending · scope-bound</span>
                        <button type="button" disabled={approvalBusyId === approval.id} onClick={() => void decideTaskApproval(approval, 'rejected')} className="rounded-md border border-rose-300 px-3 py-1.5 text-xs text-rose-700 disabled:opacity-50">Reject</button>
                        <button type="button" disabled={approvalBusyId === approval.id} onClick={() => void decideTaskApproval(approval, 'approved')} className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Approve task</button>
                      </div>;
                    })()}
                    {(task.status === 'queued' || task.status === 'running') && (
                      <p className="max-w-xs text-xs text-blue-800">Approval is not execution. This task remains queued until a verified execution adapter is configured and separately enabled.</p>
                    )}

                    {task.status === 'interrupted' && (
                      <p className="max-w-xs text-xs text-slate-600">
                        Resume is unavailable until a server-backed execution adapter and recovery authorization are configured.
                      </p>
                    )}

                    {task.status === 'running' && <p className="max-w-xs text-xs text-slate-600">Task state is server-owned; pause and recovery controls are unavailable without the verified execution worker.</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Execution History &amp; Reconciliation Review</h2>
            <p className="text-xs text-slate-500 mt-1">Immutable owner-scoped ledger and lifecycle evidence. Review notes do not change execution status or authorize retries.</p>
          </div>
          <button type="button" onClick={() => void handleLoadExecutionHistory()} disabled={loadingExecutionHistory} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {loadingExecutionHistory ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
            {loadingExecutionHistory ? 'Loading…' : 'Load execution history'}
          </button>
        </div>
        {executionHistory.length === 0 ? <p className="text-xs text-slate-500">Load your private execution records to inspect attempts and outcomes.</p> : (
          <div className="divide-y divide-slate-200">
            {executionHistory.map(item => <article key={item.executionId} className="space-y-3 py-4 first:pt-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <strong className="text-slate-900">{item.action.replaceAll('_',' ')}</strong>
                <span className="rounded bg-slate-100 px-2 py-1">{item.status.replaceAll('_',' ')}</span>
                <span className="text-slate-500">Attempts {item.attemptCount}/{item.maxAttempts}</span>
                <span className="text-slate-500">{new Date(item.createdAt).toLocaleString()}</span>
              </div>
              <p className="break-all font-mono text-[10px] text-slate-500">{item.executionId}</p>
              {item.failureCode && <p className="text-xs text-rose-700">Failure: {item.failureCode}</p>}
              {item.externalReference && <p className="text-xs text-slate-600">Provider reference: {item.externalReference}</p>}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Lifecycle evidence</p>
                {item.events.map((event,index)=><p key={event.eventType+event.createdAt+index} className="text-[11px] text-slate-600">{event.eventType.replaceAll('_',' ')} · {new Date(event.createdAt).toLocaleString()} · {event.workerId}</p>)}
                {item.attempts.map(attempt=><p key={attempt.attemptNumber} className="text-[11px] text-slate-500">Attempt {attempt.attemptNumber}: {attempt.status} · {attempt.workerId}{attempt.failureCode ? ' · '+attempt.failureCode : ''}</p>)}
              </div>
              {item.status === 'reconciliation_required' && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Human reconciliation required. Verify the provider outcome independently; Jerry will not replay this action automatically.</div>}
              {item.status === 'reconciliation_required' && <div className="space-y-3 rounded-lg border border-indigo-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-slate-800">Signed provider receipt</strong><div className="flex flex-wrap gap-3"><button type="button" disabled={lookingUpTrustedReceiptId!==null} onClick={()=>void handleLookupTrustedReceipt(item.executionId)} className="text-xs underline disabled:opacity-50">{lookingUpTrustedReceiptId===item.executionId?'Checking provider…':'Check provider (read-only)'}</button><button type="button" onClick={()=>void handleLoadTrustedReceipts(item.executionId)} className="text-xs underline">Load receipt history</button></div></div>
                <p className="text-[11px] text-slate-600">Paste a provider-signed receipt and its Ed25519 signature. Jerry selects the expected provider from its server-side trusted registry; you cannot choose the trust root here.</p>
                <textarea rows={5} value={trustedReceiptDrafts[item.executionId] ?? ''} onChange={e=>setTrustedReceiptDrafts(current=>({...current,[item.executionId]:e.target.value}))} placeholder="Signed receipt JSON" className="w-full rounded border p-2 font-mono text-[11px]"/>
                <input value={trustedSignatureDrafts[item.executionId] ?? ''} onChange={e=>setTrustedSignatureDrafts(current=>({...current,[item.executionId]:e.target.value}))} placeholder="128-character hexadecimal Ed25519 signature" className="w-full rounded border p-2 font-mono text-[11px]"/>
                <button type="button" disabled={submittingTrustedReceiptId!==null || !(trustedReceiptDrafts[item.executionId] ?? '').trim() || !(trustedSignatureDrafts[item.executionId] ?? '').trim()} onClick={()=>void handleSubmitTrustedReceipt(item.executionId)} className="rounded-md bg-indigo-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{submittingTrustedReceiptId===item.executionId?'Verifying…':'Verify and record receipt'}</button>
                {(trustedReceipts[item.executionId] ?? []).map(receipt=><div key={receipt.trustedReceiptId} className="rounded bg-slate-50 p-2 text-[11px] text-slate-700"><strong>{receipt.providerName}</strong> · {receipt.outcome.replaceAll('_',' ')} · {new Date(receipt.recordedAt).toLocaleString()}<p className="break-all">Receipt: {receipt.receiptId}</p>{receipt.externalReference && <p className="break-all">External reference: {receipt.externalReference}</p>}<p className="break-all font-mono">SHA-256: {receipt.signedReceiptSha256}</p></div>)}
                <p className="text-[10px] text-amber-800">A valid signature proves only that the receipt was signed by the holder of a configured trusted key. It does not independently authenticate the provider service or prove settlement. It never clears quarantine, changes ledger status, or permits retry.</p>
              </div>}
              {item.status === 'reconciliation_required' && (() => {
                const draft=reconciliationDrafts[item.executionId] ?? defaultReconciliationDraft();
                const updateDraft=(patch:Partial<ReconciliationDraft>)=>setReconciliationDrafts(current=>({...current,[item.executionId]:{...(current[item.executionId] ?? defaultReconciliationDraft()),...patch}}));
                return <div className="space-y-3 rounded-lg border border-amber-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-slate-800">Owner evidence record</strong><button type="button" onClick={()=>void handleLoadReconciliation(item.executionId)} className="text-xs underline">Load evidence history</button></div>
                  {(reconciliationItems[item.executionId] ?? []).map(entry=><div key={entry.reconciliationId} className="space-y-2 rounded bg-slate-50 p-2 text-[11px] text-slate-700"><strong>{entry.decision.replaceAll('_',' ')}</strong> · {entry.evidenceSource.replaceAll('_',' ')} · {new Date(entry.createdAt).toLocaleString()}<p className="break-all">{entry.evidenceReference}</p><p>{entry.ownerStatement}</p><p className="font-mono break-all">SHA-256: {entry.evidenceSha256}</p>
                    <p className="text-[10px] text-slate-500">Paste the exact UTF-8 text used to calculate this digest. Maximum 64 KiB; the content is hashed in memory and not stored.</p>
                    <textarea rows={3} value={evidenceContentDrafts[entry.reconciliationId] ?? ''} onChange={e=>setEvidenceContentDrafts(current=>({...current,[entry.reconciliationId]:e.target.value}))} placeholder="Paste exact evidence text for digest comparison" className="w-full rounded border p-2 text-xs"/>
                    <div className="flex flex-wrap gap-2"><button type="button" disabled={checkingEvidenceId!==null || !(evidenceContentDrafts[entry.reconciliationId] ?? '').trim()} onClick={()=>void handleVerifyEvidenceContent(item.executionId,entry.reconciliationId)} className="rounded border px-3 py-1.5 text-xs disabled:opacity-50">{checkingEvidenceId===entry.reconciliationId?'Checking…':'Verify content digest'}</button><button type="button" onClick={()=>void handleLoadEvidenceIntegrityChecks(item.executionId,entry.reconciliationId)} className="rounded border px-3 py-1.5 text-xs">Load check history</button></div>
                    {(integrityChecks[entry.reconciliationId] ?? []).map(check=><p key={check.integrityCheckId} className={check.integrityMatches?'text-emerald-700':'text-rose-700'}>{check.integrityMatches?'Digest matches':'Digest mismatch'} · {check.contentBytes} bytes · {new Date(check.checkedAt).toLocaleString()}<span className="block break-all font-mono">Computed: {check.computedSha256}</span></p>)}
                    <p className="text-[10px] text-amber-800">A digest match proves byte integrity only. It does not authenticate the source or prove whether the external action occurred.</p>
                  </div>)}
                  <p className="text-[11px] text-amber-800">This is an owner attestation only. Jerry does not inspect or verify the referenced evidence. Even “confirmed no effect” does not clear quarantine, approve a retry, or dispatch anything.</p>
                  <label className="block text-xs">Observed outcome<select value={draft.decision} onChange={e=>updateDraft({decision:e.target.value as ReconciliationDraft['decision']})} className="mt-1 w-full rounded border p-2"><option value="unresolved">Unresolved</option><option value="confirmed_effect">Effect confirmed</option><option value="confirmed_no_effect">No effect confirmed by owner</option></select></label>
                  <label className="block text-xs">Evidence source<select value={draft.evidenceSource} onChange={e=>updateDraft({evidenceSource:e.target.value as ReconciliationDraft['evidenceSource']})} className="mt-1 w-full rounded border p-2"><option value="provider_dashboard">Provider dashboard</option><option value="bank_statement">Bank statement</option><option value="blockchain_explorer">Blockchain explorer</option><option value="recipient_confirmation">Recipient confirmation</option><option value="service_record">Service record</option><option value="other">Other</option></select></label>
                  <input value={draft.evidenceReference} onChange={e=>updateDraft({evidenceReference:e.target.value})} maxLength={1024} placeholder="Evidence reference / URL / record ID" className="w-full rounded border p-2 text-xs"/>
                  <input value={draft.evidenceSha256} onChange={e=>updateDraft({evidenceSha256:e.target.value.toLowerCase()})} maxLength={64} placeholder="64-character SHA-256 digest of evidence" className="w-full rounded border p-2 font-mono text-xs"/>
                  <input type="datetime-local" value={draft.observedAt} onChange={e=>updateDraft({observedAt:e.target.value})} className="w-full rounded border p-2 text-xs"/>
                  <textarea rows={2} maxLength={2000} value={draft.ownerStatement} onChange={e=>updateDraft({ownerStatement:e.target.value})} placeholder="Describe exactly what was checked and what the evidence shows" className="w-full rounded border p-2 text-xs"/>
                  <button type="button" disabled={savingReconciliationId!==null || !draft.evidenceReference.trim() || !/^[a-f0-9]{64}$/.test(draft.evidenceSha256) || !Number.isFinite(new Date(draft.observedAt).getTime()) || !draft.ownerStatement.trim()} onClick={()=>void handleSaveReconciliation(item.executionId)} className="rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{savingReconciliationId===item.executionId?'Saving…':'Record owner attestation'}</button>
                </div>;
              })()}
              {item.reviewNotes.map(note=><p key={note.noteId} className="text-xs text-slate-700"><strong>{note.disposition.replaceAll('_',' ')}:</strong> {note.note}</p>)}
              <textarea rows={2} maxLength={2000} value={reviewDrafts[item.executionId] ?? ''} onChange={e=>setReviewDrafts(current=>({...current,[item.executionId]:e.target.value}))} placeholder="What did you verify, or what still needs follow-up?" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900" />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!reviewDrafts[item.executionId]?.trim() || savingReviewId!==null} onClick={()=>void handleSaveExecutionReview(item.executionId,'reviewed')} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-50">Record reviewed</button>
                <button type="button" disabled={!reviewDrafts[item.executionId]?.trim() || savingReviewId!==null} onClick={()=>void handleSaveExecutionReview(item.executionId,'needs_follow_up')} className="rounded-md border border-amber-300 px-3 py-1.5 text-xs text-amber-800 disabled:opacity-50">Needs follow-up</button>
              </div>
            </article>)}
          </div>
        )}
      </section>
    </div>
  );
}
