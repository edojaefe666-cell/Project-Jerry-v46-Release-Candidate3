import { useEffect, useState, type FormEvent } from 'react';
import {
  Radar,
  Plus,
  Loader2,
  Download,
  ArrowUpRight,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { IncomeOpportunityCommerceBridgePanel } from './IncomeOpportunityCommerceBridgePanel';
import { loadCommerceWorkspace } from '../lib/commerceWorkspace';
import { gscCommerceWorkspaceApi } from '../lib/gscCommerceWorkspaceAdapter';
import {
  appendSponsorshipReviewEvent,
  createSponsorshipOpportunity,
  createSponsorshipProposalVersion,
  listSponsorshipOpportunities,
  listSponsorshipProposalVersions,
  listSponsorshipReviewHistory,
  recordSponsorshipClaimReview,
  verifySponsorshipOfficialSource,
  type SponsorshipOfficialSourceEvidence,
  type SponsorshipOpportunity,
  type SponsorshipProposalVersion,
  type SponsorshipReviewEvent,
  type SponsorshipClaimDecision,
} from '../lib/sponsorshipReviewClient';
import {
  createGscCommerceOffer,
  decideGscCommerceOffer,
  getGscCommerceOfferHistory,
  getGscCheckoutReadiness,
  type CreateGscOfferInput,
  type GscCommerceOffer,
  type GscOfferEvent,
  type GscCheckoutReadiness,
} from '../lib/gscCommerceOffersClient';
import {
  approveGscCommerceProposal,
  issueGscBuyerCheckoutLink,
  createGscCommerceCustomer,
  createGscCommerceOrder,
  type GscCommerceCustomer,
  type GscCommerceOrder,
} from '../lib/gscCommerceSalesClient';
import {
  createGscCommerceProspect,
  advanceGscCommerceProspect,
  suppressGscCommerceProspect,
  type GscCommerceProspect,
  type GscProspectStage,
  type GscProspectSource,
  type GscProspectPermission,
} from '../lib/gscCommerceProspectsClient';
import {
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  buildIncomeProjection,
  buildVentureRoiSeries,
  validateOpportunityAssessment,
  type IncomeProjectionPoint,
  type VenturePerformancePoint,
} from '../lib/jerryEngine';
import { buildSponsorshipProposalDraft, type SponsorshipProposalInput } from '../lib/sponsorshipProposal';
import { scoreSponsorFit, type SponsorFitEvidence, type SponsorFitAssessment } from '../lib/sponsorshipFit';
import type { DailyOpportunityExecutionPlan } from '../lib/globalOpportunityDiscovery';
import type {
  BusinessOpportunity,
  BusinessVenture,
  IncomeStream,
  OpportunityAlert,
  SalesPerformanceEntry,
} from '../lib/types';

interface BusinessLabProps {
  interestTopics: string[];
  opportunityAlerts: OpportunityAlert[];
  ventures: BusinessVenture[];
  salesReports: SalesPerformanceEntry[];
  opportunities: BusinessOpportunity[];
  incomeStreams: IncomeStream[];
  availableCapitalUsd: number;
  monthlyProfitMinimumUsd?: number;
  weeklyProfitMinimumUsd?: number;
  onUpdateInterests: (topics: string[]) => void;
  onAddOpportunityAlerts: (alerts: OpportunityAlert[]) => void;
  onUpdateAlertStatus: (alertId: string, status: OpportunityAlert['status']) => void;
  onAddOpportunity: (opp: BusinessOpportunity) => void;
  onUpdateOpportunityStatus: (id: string, status: BusinessOpportunity['status']) => void;
  onAddIncomeStream: (stream: IncomeStream) => void;
  onAddVenture: (venture: BusinessVenture) => void;
  onPromoteToGoal: (title: string, strategy: string, capitalUsd: number) => Promise<void>;
}

export function BusinessLab({
  interestTopics,
  opportunityAlerts,
  ventures,
  salesReports,
  opportunities,
  incomeStreams,
  availableCapitalUsd,
  monthlyProfitMinimumUsd = 43200,
  weeklyProfitMinimumUsd = 10080,
  onUpdateInterests,
  onAddOpportunityAlerts,
  onUpdateAlertStatus,
  onAddOpportunity,
  onUpdateOpportunityStatus,
  onAddIncomeStream,
  onAddVenture,
  onPromoteToGoal,
}: BusinessLabProps) {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'radar' | 'research' | 'sales' | 'commerce' | 'sponsorship'>('overview');
  const [newInterest, setNewInterest] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [dailyExecutionPlan, setDailyExecutionPlan] = useState<DailyOpportunityExecutionPlan | null>(null);
  const [promotingDailyActionId, setPromotingDailyActionId] = useState<string | null>(null);
  const [promotedDailyActionIds, setPromotedDailyActionIds] = useState<string[]>([]);

  const [ideaInput, setIdeaInput] = useState('');
  const [assessing, setAssessing] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);

  const [ventureName, setVentureName] = useState('');
  const [ventureRev, setVentureRev] = useState('');
  const [ventureExp, setVentureExp] = useState('');
  const [ventureChannel, setVentureChannel] = useState('Direct B2B Outbound');
  const [chartMetric, setChartMetric] = useState<'roi' | 'profit'>('roi');

  const [sponsorshipOpportunities, setSponsorshipOpportunities] = useState<SponsorshipOpportunity[]>([]);
  const [selectedSponsorshipId, setSelectedSponsorshipId] = useState('');
  const [sponsorshipVersions, setSponsorshipVersions] = useState<SponsorshipProposalVersion[]>([]);
  const [sponsorshipEvents, setSponsorshipEvents] = useState<SponsorshipReviewEvent[]>([]);
  const [sponsorshipClaimReviewNote, setSponsorshipClaimReviewNote] = useState('');
  const [sponsorshipOpportunityDraft, setSponsorshipOpportunityDraft] = useState({
    sponsorName: '', programName: '', sourceUrl: '', geography: 'US', deadlineAt: '',
  });
  const [sponsorshipProposalText, setSponsorshipProposalText] = useState('');
  const [sponsorshipFitEvidence, setSponsorshipFitEvidence] = useState<SponsorFitEvidence>({
    officialSourceVerified: false, officialSourceUrl: '', applicantEligibility: 'unknown',
    geography: 'unknown', stageEligibility: 'unknown', strategicFit: 'unknown',
    benefitRelevance: 'unknown', deadline: 'unknown', upfrontFees: 'unknown',
  });
  const [sponsorshipObjective, setSponsorshipObjective] = useState('');
  const [sponsorshipBenefits, setSponsorshipBenefits] = useState('');
  const [sponsorshipProjectDescription, setSponsorshipProjectDescription] = useState(
    'Project Jerry is an evidence-led AI and workflow automation product under active development. Current capabilities and release readiness are described only where supported by repository tests and verified operational evidence.',
  );
  const [sponsorshipCapability, setSponsorshipCapability] = useState('Evidence-led opportunity discovery and owner-controlled workflow planning');
  const [sponsorshipCapabilityMaturity, setSponsorshipCapabilityMaturity] = useState<'implemented_tested' | 'implemented_not_fully_tested' | 'planned'>('implemented_not_fully_tested');
  const [sponsorshipCapabilityEvidence, setSponsorshipCapabilityEvidence] = useState('');
  const [sponsorshipPilotProblem, setSponsorshipPilotProblem] = useState('');
  const [sponsorshipPilotWorkflow, setSponsorshipPilotWorkflow] = useState('');
  const [sponsorshipPilotWeeks, setSponsorshipPilotWeeks] = useState(4);
  const [sponsorshipPilotMeasures, setSponsorshipPilotMeasures] = useState('Time saved per completed workflow\nTask completion rate');
  const [sponsorshipPilotDeliverables, setSponsorshipPilotDeliverables] = useState('Configured pilot workflow\nEvidence-based pilot report');
  const [sponsorshipScopeApproved, setSponsorshipScopeApproved] = useState(false);
  const [sponsorshipFitAssessment, setSponsorshipFitAssessment] = useState<SponsorFitAssessment | null>(null);
  const [sponsorshipGeneratedFitEvidence, setSponsorshipGeneratedFitEvidence] = useState<SponsorFitEvidence | null>(null);
  const [sponsorshipGeneratedDraft, setSponsorshipGeneratedDraft] = useState('');
  const [sponsorshipSourceRechecked, setSponsorshipSourceRechecked] = useState(false);
  const [sponsorshipLoading, setSponsorshipLoading] = useState(false);
  const [sponsorshipSaving, setSponsorshipSaving] = useState(false);
  const [sponsorshipSourceVerifying, setSponsorshipSourceVerifying] = useState(false);
  const [sponsorshipSourceVerification, setSponsorshipSourceVerification] = useState<SponsorshipOfficialSourceEvidence | null>(null);
  const [sponsorshipOwnerReviewedCurrentTerms, setSponsorshipOwnerReviewedCurrentTerms] = useState(false);
  const [sponsorshipError, setSponsorshipError] = useState<string | null>(null);
  const [sponsorshipNotice, setSponsorshipNotice] = useState<string | null>(null);
  const [commerceOffers, setCommerceOffers] = useState<GscCommerceOffer[]>([]);
  const [commerceWorkspaceState, setCommerceWorkspaceState] = useState<'ready' | 'partial' | 'unavailable' | null>(null);
  const [commerceFailedSections, setCommerceFailedSections] = useState<string[]>([]);
  const [commerceLoading, setCommerceLoading] = useState(false);
  const [commerceSaving, setCommerceSaving] = useState(false);
  const [commerceError, setCommerceError] = useState<string | null>(null);
  const [commerceNotice, setCommerceNotice] = useState<string | null>(null);
  const [buyerCheckoutPageUrl, setBuyerCheckoutPageUrl] = useState<string | null>(null);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [offerHistory, setOfferHistory] = useState<GscOfferEvent[]>([]);
  const [checkoutReadiness, setCheckoutReadiness] = useState<GscCheckoutReadiness | null>(null);
  const [commerceCustomers, setCommerceCustomers] = useState<GscCommerceCustomer[]>([]);
  const [commerceOrders, setCommerceOrders] = useState<GscCommerceOrder[]>([]);
  const [customerDraft, setCustomerDraft] = useState({ displayName: '', email: '', countryCode: 'US', consentReference: '' });
  const [orderDraft, setOrderDraft] = useState({ customerId: '', offerId: '' });
  const [deliverableReference, setDeliverableReference] = useState('');
  const [commerceProspects, setCommerceProspects] = useState<GscCommerceProspect[]>([]);
  const [prospectEvidenceReferences, setProspectEvidenceReferences] = useState<Record<string, string>>({});
  const [prospectDraft, setProspectDraft] = useState({
    sourceType: 'public_web' as GscProspectSource,
    sourceReference: '',
    sourceObservedAt: new Date().toISOString().slice(0, 16),
    evidenceSummary: '',
    confidenceScore: 70,
    countryCode: 'US',
    customerSegment: '',
    buyerProblem: '',
    contactEmail: '',
    contactPermissionStatus: 'unknown' as GscProspectPermission,
    contactPermissionEvidenceRef: '',
    contactPermissionRecordedAt: '',
    nextAction: '',
  });

  const [offerDraft, setOfferDraft] = useState<CreateGscOfferInput>({
    brand: 'company',
    offerType: 'software',
    salesModel: 'direct_digital',
    title: '',
    amountMinorUnits: '',
    currency: 'USD',
    eligibleCountries: ['US'],
    termsVersion: 'v1',
    termsText: '',
  });

  const refreshCommerceOffers = async () => {
    setCommerceLoading(true);
    setCommerceError(null);
    try {
      const [snapshot, readinessResult] = await Promise.all([
        loadCommerceWorkspace(gscCommerceWorkspaceApi),
        getGscCheckoutReadiness().then(value => ({ value, error: null as string | null }))
          .catch(error => ({ value: null, error: error instanceof Error ? error.message : 'Checkout readiness unavailable.' })),
      ]);
      setCommerceWorkspaceState(snapshot.state);
      setCommerceFailedSections(snapshot.failedSections);
      setCommerceOffers(snapshot.offers.map(offer => ({ ...offer, termsText: offer.termsText ?? null })));
      setCommerceCustomers(snapshot.customers);
      setCommerceOrders(snapshot.orders);
      setCommerceProspects(snapshot.prospects);
      setCheckoutReadiness(readinessResult.value);
      if (snapshot.state !== 'ready') {
        setCommerceError(
          snapshot.state === 'unavailable'
            ? 'The shared commerce workspace is unavailable. No empty-data success is assumed.'
            : `Some workspace sections could not be loaded: ${snapshot.failedSections.join(', ')}.`,
        );
      } else if (readinessResult.error) {
        setCommerceError(readinessResult.error);
      }
    } catch (error) {
      setCommerceWorkspaceState('unavailable');
      setCommerceFailedSections(['offers', 'prospects', 'customers', 'orders']);
      setCommerceError(error instanceof Error ? error.message : 'Unable to load the shared commerce workspace.');
    } finally {
      setCommerceLoading(false);
    }
  };

  const refreshSponsorshipReview = async (opportunityId = selectedSponsorshipId) => {
    setSponsorshipLoading(true);
    setSponsorshipError(null);
    try {
      const result = await listSponsorshipOpportunities();
      setSponsorshipOpportunities(result.opportunities);
      const nextId = opportunityId && result.opportunities.some(item => item.id === opportunityId)
        ? opportunityId : result.opportunities[0]?.id ?? '';
      setSelectedSponsorshipId(nextId);
      if (nextId) {
        const [versions, history] = await Promise.all([
          listSponsorshipProposalVersions(nextId),
          listSponsorshipReviewHistory(nextId),
        ]);
        setSponsorshipVersions(versions.versions);
        setSponsorshipEvents(history.events);
      } else {
        setSponsorshipVersions([]);
        setSponsorshipEvents([]);
      }
    } catch (error) {
      setSponsorshipError(error instanceof Error ? error.message : 'Unable to load sponsorship review workspace.');
    } finally {
      setSponsorshipLoading(false);
    }
  };

  const handleCreateSponsorshipOpportunity = async (event: FormEvent) => {
    event.preventDefault();
    if (sponsorshipSaving) return;
    setSponsorshipSaving(true);
    setSponsorshipError(null);
    setSponsorshipNotice(null);
    try {
      await createSponsorshipOpportunity({
        sponsorName: sponsorshipOpportunityDraft.sponsorName.trim(),
        programName: sponsorshipOpportunityDraft.programName.trim(),
        sourceUrl: sponsorshipOpportunityDraft.sourceUrl.trim(),
        geography: sponsorshipOpportunityDraft.geography.trim() || undefined,
        deadlineAt: sponsorshipOpportunityDraft.deadlineAt || undefined,
      });
      setSponsorshipOpportunityDraft({ sponsorName: '', programName: '', sourceUrl: '', geography: 'US', deadlineAt: '' });
      setSponsorshipNotice('Opportunity saved as discovered with eligibility unknown. Verify official terms before drafting an application.');
      await refreshSponsorshipReview('');
    } catch (error) {
      setSponsorshipError(error instanceof Error ? error.message : 'Unable to save sponsorship opportunity.');
    } finally {
      setSponsorshipSaving(false);
    }
  };

  const handleSponsorshipClaimReview = async (
    sourceEventId: string,
    sourceContentSha256: string,
    candidateIndex: number,
    decision: SponsorshipClaimDecision,
  ) => {
    if (!selectedSponsorshipId || sponsorshipSaving) return;
    setSponsorshipSaving(true);
    setSponsorshipError(null);
    setSponsorshipNotice(null);
    try {
      const result = await recordSponsorshipClaimReview(selectedSponsorshipId, {
        sourceEventId, sourceContentSha256, candidateIndex, decision,
        ...(sponsorshipClaimReviewNote.trim() ? { note: sponsorshipClaimReviewNote.trim() } : {}),
      });
      setSponsorshipClaimReviewNote('');
      setSponsorshipNotice(`Owner decision recorded for ${result.review.category}. Automated verification remains not verified; no application was submitted.`);
      await refreshSponsorshipReview(selectedSponsorshipId);
    } catch (error) {
      setSponsorshipError(error instanceof Error ? error.message : 'Unable to record claim review decision.');
    } finally {
      setSponsorshipSaving(false);
    }
  };

  const handleVerifySponsorshipSource = async () => {
    if (!selectedSponsorshipId || sponsorshipSourceVerifying) return;
    setSponsorshipSourceVerifying(true);
    setSponsorshipError(null);
    setSponsorshipNotice(null);
    try {
      const result = await verifySponsorshipOfficialSource(selectedSponsorshipId);
      setSponsorshipSourceVerification(result.evidence);
      setSponsorshipOwnerReviewedCurrentTerms(false);
      setSponsorshipNotice(
        result.evidence.status === 'domain_allowlisted_and_programme_text_matched'
          ? 'Jerry fetched the programme page over pinned HTTPS from an owner-approved domain and matched its sponsor/programme text. Eligibility, fees and award claims remain unverified.'
          : 'Page fetched from an owner-approved domain, but sponsor/programme text did not fully match. Manual review remains required.',
      );
      await refreshSponsorshipReview(selectedSponsorshipId);
    } catch (error) {
      setSponsorshipSourceVerification(null);
      setSponsorshipOwnerReviewedCurrentTerms(false);
      setSponsorshipError(error instanceof Error ? error.message : 'Official source verification failed closed.');
    } finally {
      setSponsorshipSourceVerifying(false);
    }
  };

  const handleGenerateSponsorshipDraft = () => {
    const selected = sponsorshipOpportunities.find(item => item.id === selectedSponsorshipId);
    if (!selected) {
      setSponsorshipError('Select a sponsorship opportunity first.');
      return;
    }
    const sourceCaptureMatches = sponsorshipSourceVerification?.requestedUrl === selected.source_url &&
      sponsorshipSourceVerification.status === 'domain_allowlisted_and_programme_text_matched';
    const officialSourceVerified = sourceCaptureMatches && sponsorshipOwnerReviewedCurrentTerms;
    const fitEvidence: SponsorFitEvidence = {
      ...sponsorshipFitEvidence,
      officialSourceVerified,
      officialSourceUrl: selected.source_url,
      sourceCheckedAt: officialSourceVerified ? sponsorshipSourceVerification?.fetchedAt : undefined,
    };
    const fit = scoreSponsorFit(fitEvidence);
    setSponsorshipFitAssessment(fit);
    setSponsorshipGeneratedFitEvidence(fitEvidence);
    const input: SponsorshipProposalInput = {
      opportunity: {
        programmeName: selected.program_name,
        sponsorName: selected.sponsor_name,
        officialProgrammeUrl: selected.source_url,
        officialSourceVerified: fitEvidence.officialSourceVerified,
        eligibility: fitEvidence.applicantEligibility,
        sponsorObjective: sponsorshipObjective,
        publishedBenefits: sponsorshipBenefits.split(/\n|;/).map(item => item.trim()).filter(Boolean),
        applicationDeadline: selected.deadline_at ?? undefined,
        upfrontFeeStatus: fitEvidence.upfrontFees,
        fitEvidence,
      },
      projectDescription: sponsorshipProjectDescription,
      capabilities: [{
        capability: sponsorshipCapability.trim(),
        maturity: sponsorshipCapabilityMaturity,
        ...(sponsorshipCapabilityEvidence.trim() ? { evidenceReference: sponsorshipCapabilityEvidence.trim() } : {}),
      }],
      pilot: {
        problemToSolve: sponsorshipPilotProblem,
        proposedWorkflow: sponsorshipPilotWorkflow,
        durationWeeks: sponsorshipPilotWeeks,
        successMeasures: sponsorshipPilotMeasures.split(/\n|;/).map(item => item.trim()).filter(Boolean),
        deliverables: sponsorshipPilotDeliverables.split(/\n|;/).map(item => item.trim()).filter(Boolean),
        ownerApprovedScope: sponsorshipScopeApproved,
      },
    };
    const result = buildSponsorshipProposalDraft(input);
    if (result.status === 'ready_for_owner_review' && result.proposal) {
      setSponsorshipGeneratedDraft(result.proposal);
      setSponsorshipProposalText(result.proposal);
      setSponsorshipSourceRechecked(true);
      setSponsorshipNotice('Evidence-gated proposal generated. Review every claim and the official programme terms before saving.');
    } else {
      setSponsorshipGeneratedDraft('');
      setSponsorshipGeneratedFitEvidence(null);
      setSponsorshipProposalText('');
      setSponsorshipGeneratedDraft('');
      setSponsorshipFitAssessment(null);
      setSponsorshipSourceRechecked(false);
      setSponsorshipNotice(null);
      setSponsorshipError(result.blockers.join(' '));
    }
  };

  const handleSaveSponsorshipDraft = async (event: FormEvent) => {
    event.preventDefault();
    if (sponsorshipSaving || !selectedSponsorshipId || !sponsorshipGeneratedDraft || !sponsorshipProposalText.trim() || !sponsorshipSourceRechecked || sponsorshipFitAssessment?.status !== 'qualified_for_owner_review') return;
    setSponsorshipSaving(true);
    setSponsorshipError(null);
    setSponsorshipNotice(null);
    try {
      const saved = await createSponsorshipProposalVersion(selectedSponsorshipId, {
        proposalText: sponsorshipProposalText.trim(),
        sourceCheckedAt: sponsorshipGeneratedFitEvidence?.sourceCheckedAt ?? '',
        fitScore: sponsorshipFitAssessment.score,
        evidence: {
          sourceReview: 'owner-attested manual review; not independently verified by Jerry',
          fitAssessment: sponsorshipFitAssessment,
          fitEvidence: sponsorshipGeneratedFitEvidence,
          proposalGenerator: 'deterministic evidence-gated generator',
        },
      });
      setSponsorshipProposalText('');
      setSponsorshipGeneratedDraft('');
      setSponsorshipGeneratedFitEvidence(null);
      setSponsorshipFitAssessment(null);
      setSponsorshipSourceRechecked(false);
      setSponsorshipNotice(`Proposal version ${saved.version} saved for owner review. No application was submitted.`);
      await refreshSponsorshipReview(selectedSponsorshipId);
    } catch (error) {
      setSponsorshipError(error instanceof Error ? error.message : 'Unable to save sponsorship proposal draft.');
    } finally {
      setSponsorshipSaving(false);
    }
  };

  const handleSponsorshipDecision = async (eventType: 'owner_approved' | 'owner_rejected', version: number) => {
    if (sponsorshipSaving || !selectedSponsorshipId) return;
    setSponsorshipSaving(true);
    setSponsorshipError(null);
    setSponsorshipNotice(null);
    try {
      await appendSponsorshipReviewEvent(selectedSponsorshipId, {
        eventType, proposalVersion: version,
        details: { recordedFrom: 'Business Lab owner review', externalSubmission: false },
      });
      setSponsorshipNotice(eventType === 'owner_approved'
        ? 'Owner review approval recorded. This does not authorize or submit an application.'
        : 'Owner rejection recorded. No external action was taken.');
      await refreshSponsorshipReview(selectedSponsorshipId);
    } catch (error) {
      setSponsorshipError(error instanceof Error ? error.message : 'Unable to record sponsorship review decision.');
    } finally {
      setSponsorshipSaving(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'commerce') void refreshCommerceOffers();
    if (activeSubTab === 'sponsorship') void refreshSponsorshipReview('');
  }, [activeSubTab]);

  const handleCreateCommerceOffer = async (event: FormEvent) => {
    event.preventDefault();
    if (commerceSaving) return;
    const countries = offerDraft.eligibleCountries;
    if (!offerDraft.title.trim() || !/^[1-9][0-9]*$/.test(offerDraft.amountMinorUnits) ||
        countries.length === 0 || countries.some(country => !/^[A-Z]{2}$/.test(country)) ||
        offerDraft.termsText.trim().length < 20 || offerDraft.termsText.trim().length > 20000) {
      setCommerceError('Enter a title, positive minor-unit amount, valid ISO country codes and buyer-readable terms of 20–20,000 characters.');
      return;
    }
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await createGscCommerceOffer({ ...offerDraft, title: offerDraft.title.trim() });
      setOfferDraft(current => ({ ...current, title: '', amountMinorUnits: '', termsText: '' }));
      setCommerceNotice('Draft saved. It is not published and cannot be purchased until separately approved and checkout eligibility is verified.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to create draft offer.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleCreateProspect = async (event: FormEvent) => {
    event.preventDefault();
    if (commerceSaving) return;
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await createGscCommerceProspect({
        ...prospectDraft,
        sourceObservedAt: new Date(prospectDraft.sourceObservedAt).toISOString(),
        sourceReference: prospectDraft.sourceReference.trim(),
        evidenceSummary: prospectDraft.evidenceSummary.trim(),
        countryCode: prospectDraft.countryCode.trim().toUpperCase(),
        customerSegment: prospectDraft.customerSegment.trim(),
        buyerProblem: prospectDraft.buyerProblem.trim(),
        ...(prospectDraft.contactEmail.trim() ? { contactEmail: prospectDraft.contactEmail.trim() } : {}),
        ...(prospectDraft.contactPermissionStatus === 'opted_in' ? {
          contactPermissionEvidenceRef: prospectDraft.contactPermissionEvidenceRef.trim(),
          contactPermissionRecordedAt: new Date(prospectDraft.contactPermissionRecordedAt).toISOString(),
        } : {}),
        ...(prospectDraft.nextAction.trim() ? { nextAction: prospectDraft.nextAction.trim() } : {}),
      });
      setProspectDraft(current => ({
        ...current, sourceReference: '', evidenceSummary: '', customerSegment: '',
        buyerProblem: '', contactEmail: '', contactPermissionEvidenceRef: '',
        contactPermissionRecordedAt: '', nextAction: '',
      }));
      setCommerceNotice('Evidence-backed prospect saved. No message was sent and no marketing permission was inferred.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to save prospect.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleProspectStage = async (prospect: GscCommerceProspect, stage: GscProspectStage, evidenceReference: string) => {
    setCommerceSaving(true);
    setCommerceError(null);
    try {
      await advanceGscCommerceProspect(prospect.id, stage, evidenceReference.trim());
      setCommerceNotice(`Prospect moved to ${stage}. This does not contact the prospect.`);
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Prospect stage update failed.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleSuppressProspect = async (prospect: GscCommerceProspect, evidenceReference: string) => {
    setCommerceSaving(true);
    setCommerceError(null);
    try {
      await suppressGscCommerceProspect(prospect.id, evidenceReference.trim());
      setCommerceNotice('Prospect suppressed. Future outbound contact is blocked.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Prospect suppression failed.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleCreateCustomer = async (event: FormEvent) => {
    event.preventDefault();
    if (commerceSaving) return;
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await createGscCommerceCustomer({
        ...customerDraft,
        displayName: customerDraft.displayName.trim(),
        email: customerDraft.email.trim(),
        countryCode: customerDraft.countryCode.trim().toUpperCase(),
        consentReference: customerDraft.consentReference.trim(),
      });
      setCustomerDraft({ displayName: '', email: '', countryCode: 'US', consentReference: '' });
      setCommerceNotice('Customer record saved. This consent reference does not authorize marketing outreach or customer contact.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to create customer record.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleCreateOrder = async (event?: FormEvent) => {
    event?.preventDefault();
    if (commerceSaving || !orderDraft.customerId || !orderDraft.offerId) return;
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await createGscCommerceOrder(orderDraft);
      setCommerceNotice('Draft order created. It is not a payment request and cannot be counted as revenue.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to create draft order.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleApproveCommerceOrder = async (order: GscCommerceOrder) => {
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await approveGscCommerceProposal(order.id);
      setCommerceNotice('Owner approval recorded. Checkout remains a separate verified step.');
      await refreshCommerceOffers();
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Proposal approval failed.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleIssueBuyerCheckoutLink = async (order: GscCommerceOrder) => {
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    setBuyerCheckoutPageUrl(null);
    try {
      const result = await issueGscBuyerCheckoutLink(order.id);
      setBuyerCheckoutPageUrl(new URL(result.checkoutPagePath, window.location.origin).toString());
      setCommerceNotice('Buyer checkout page prepared. Share this link only with the intended customer.');
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to issue buyer checkout link.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleCopyBuyerCheckoutLink = async () => {
    if (!buyerCheckoutPageUrl) return;
    try {
      await navigator.clipboard.writeText(buyerCheckoutPageUrl);
      setCommerceNotice('Buyer checkout link copied. Share it only with the intended customer.');
    } catch {
      setCommerceError('Clipboard access was unavailable. Select and copy the displayed buyer link manually.');
    }
  };

  const handleOfferDecision = async (offer: GscCommerceOffer, action: 'approve' | 'pause' | 'resume') => {
    setCommerceSaving(true);
    setCommerceError(null);
    setCommerceNotice(null);
    try {
      await decideGscCommerceOffer(offer.id, action);
      setCommerceNotice(`Offer ${action} action recorded.`);
      await refreshCommerceOffers();
      if (selectedOfferId === offer.id) {
        const history = await getGscCommerceOfferHistory(offer.id);
        setOfferHistory(history.events);
      }
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Offer decision failed.');
    } finally {
      setCommerceSaving(false);
    }
  };

  const handleOfferHistory = async (offerId: string) => {
    setSelectedOfferId(offerId);
    setCommerceError(null);
    try {
      const result = await getGscCommerceOfferHistory(offerId);
      setOfferHistory(result.events);
    } catch (error) {
      setCommerceError(error instanceof Error ? error.message : 'Unable to load offer history.');
    }
  };

  const verifiedVentures = ventures.filter(
    (venture) => venture.financialEvidenceStatus === 'verified_from_ledger'
  );
  const verifiedIncomeStreams = incomeStreams.filter(
    (stream) => stream.financialEvidenceStatus === 'verified_from_ledger'
  );
  const totalRevenue = verifiedVentures.reduce((sum, v) => sum + v.monthlyRevenueUsd, 0);
  const totalExpenses = verifiedVentures.reduce((sum, v) => sum + v.monthlyExpensesUsd, 0);
  const netProfit = totalRevenue - totalExpenses;
  const verifiedPayingAccounts = verifiedVentures.reduce((sum, venture) => sum + venture.activeCustomers, 0);
  const marginPct = totalRevenue === 0 ? 0 : Math.round((netProfit / totalRevenue) * 1000) / 10;
  const newAlertsCount = opportunityAlerts.filter((a) => a.status === 'new').length;
  const ventureRoiSeries = buildVentureRoiSeries(ventures);
  const avgProjectedRoi =
    ventureRoiSeries.length > 0
      ? Math.round(
          ventureRoiSeries.reduce((sum, p) => sum + p.projectedRoiPct, 0) / ventureRoiSeries.length
        )
      : 0;
  const avgActualRoi =
    ventureRoiSeries.length > 0
      ? Math.round(
          ventureRoiSeries.reduce((sum, p) => sum + p.actualRoiPct, 0) / ventureRoiSeries.length
        )
      : 0;
  const latestSponsorshipSourceEvent = [...sponsorshipEvents].reverse().find(item => item.event_type === 'source_checked');
  const latestSponsorshipVerification = latestSponsorshipSourceEvent?.details_json?.verification as Record<string, unknown> | undefined;
  const latestSponsorshipClaimEvidence = latestSponsorshipVerification?.claimEvidence as {
    sourceContentSha256?: string;
    candidates?: Array<{ category?: string; excerpt?: string; reviewStatus?: string; verificationStatus?: string }>;
  } | undefined;
  const sponsorshipClaimCandidates = latestSponsorshipClaimEvidence?.candidates ?? [];
  const sponsorshipClaimReviewEvents = sponsorshipEvents
    .filter(item => item.event_type === 'eligibility_reviewed')
    .map(item => item.details_json?.claimReview as Record<string, unknown> | undefined)
    .filter((item): item is Record<string, unknown> => Boolean(item));
  const reviewedSponsorshipClaimIndexes = new Set(sponsorshipClaimReviewEvents
    .filter(item => item.sourceEventId === latestSponsorshipSourceEvent?.event_id &&
      item.sourceContentSha256 === latestSponsorshipClaimEvidence?.sourceContentSha256)
    .map(item => item.candidateIndex)
    .filter((value): value is number => Number.isInteger(value)));

  const incomeProjection = buildIncomeProjection(salesReports, totalRevenue);

  const handleAddInterest = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newInterest.trim();
    if (!trimmed) return;
    if (!interestTopics.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      onUpdateInterests([...interestTopics, trimmed]);
    }
    setNewInterest('');
  };

  const handleRemoveInterest = (topic: string) => {
    onUpdateInterests(interestTopics.filter((t) => t !== topic));
  };

  const handleScanOpportunities = async () => {
    if (interestTopics.length === 0 || scanning) return;
    setScanning(true);
    setScanMessage(null);
    try {
      const response = await apiFetch('/api/jerry/scan-opportunities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interests: interestTopics,
          availableCapitalUsd,
        }),
      });
      const data = (await response.json()) as {
        alerts?: OpportunityAlert[];
        modelUsed?: string;
        error?: string;
        message?: string;
        code?: string;
        dailyExecutionPlan?: DailyOpportunityExecutionPlan;
      };
      if (!response.ok || !data.alerts) {
        throw new Error(data.error || data.message || data.code || `Opportunity Radar scan failed (HTTP ${response.status}).`);
      }
      onAddOpportunityAlerts(data.alerts);
      setDailyExecutionPlan(data.dailyExecutionPlan ?? null);
      setScanMessage(
        `Scanned ${interestTopics.length} areas of interest and surfaced ${data.alerts.length} new opportunity alert${data.alerts.length === 1 ? '' : 's'} (${data.modelUsed ?? 'Jerry Radar'}).`
      );
      setActiveSubTab('radar');
    } catch (err) {
      setScanMessage(err instanceof Error ? err.message : 'Unable to complete opportunity scan.');
    } finally {
      setScanning(false);
    }
  };

  const handleAssessIdea = async (e: FormEvent) => {
    e.preventDefault();
    if (!ideaInput.trim() || assessing) return;
    setAssessing(true);
    setAssessError(null);
    try {
      const response = await apiFetch('/api/jerry/assess-opportunity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: ideaInput.trim() }),
      });
      const data = (await response.json()) as { opportunity?: BusinessOpportunity; error?: string };
      if (!response.ok || !data.opportunity) {
        throw new Error(data.error || 'Assessment failed.');
      }
      onAddOpportunity(data.opportunity);
      setIdeaInput('');
    } catch (err) {
      setAssessError(err instanceof Error ? err.message : 'Unable to assess opportunity.');
    } finally {
      setAssessing(false);
    }
  };

  const handleCreateVenture = (e: FormEvent) => {
    e.preventDefault();
    if (!ventureName.trim()) return;
    const projectedRevenue = Number(ventureRev);
    const projectedExpenses = Number(ventureExp);
    if (
      !Number.isFinite(projectedRevenue) ||
      !Number.isFinite(projectedExpenses) ||
      projectedRevenue < 0 ||
      projectedExpenses < 0
    ) return;
    const projectedProfit = Math.round((projectedRevenue - projectedExpenses) * 100) / 100;
    const projectedRoi = projectedExpenses > 0
      ? Math.round((projectedProfit / projectedExpenses) * 100)
      : 0;
    const ventureId = `ven-${Date.now()}`;
    onAddVenture({
      id: ventureId,
      name: ventureName.trim(),
      stage: 'Pilot',
      monthlyRevenueUsd: 0,
      monthlyExpensesUsd: 0,
      activeCustomers: 0,
      projectedMonthlyRevenueUsd: projectedRevenue,
      projectedMonthlyExpensesUsd: projectedExpenses,
      financialEvidenceStatus: 'unverified',
      businessPlanSummary: `Planned pilot for ${ventureName.trim()}. No paying customers or verified settlements have been recorded.`,
      marketResearchSummary: 'Not yet validated; customer discovery and evidence-backed market research are required.',
      acquisitionChannel: ventureChannel.trim() || 'Direct Outreach',
      targetCacUsd: 0,
      estimatedLtvUsd: 0,
      conversionRatePct: 0,
      projectedRoiPct: projectedRoi,
      projectedMonthlyProfitUsd: projectedProfit,
    });
    onAddIncomeStream({
      id: `stream-${Date.now()}`,
      name: ventureName.trim(),
      channel: ventureChannel.trim() || 'Direct Outreach',
      monthlyRevenueUsd: 0,
      monthlyExpenseUsd: 0,
      projectedMonthlyRevenueUsd: projectedRevenue,
      projectedMonthlyExpenseUsd: projectedExpenses,
      financialEvidenceStatus: 'unverified',
      automationLevel: 'Semi-Automated',
      status: 'pilot',
    });
    setVentureName('');
    setVentureRev('');
    setVentureExp('');
  };

  const handleExportSalesCsv = () => {
    const header = 'Period,Venture,Deals Closed,Pipeline USD,Closed Revenue USD,Expenses USD,Net Profit USD\n';
    const rows = salesReports
      .map(
        (r) =>
          `${r.period},"${r.ventureName}",${r.dealsClosed},${r.pipelineValueUsd},${r.closedRevenueUsd},${r.expensesUsd},${r.closedRevenueUsd - r.expensesUsd}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jerry-business-sales-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Jerry Business Executive Header + Financial Metrics */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Jerry Business
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Ventures, active business plans, financial metrics, customer acquisition, sales reports, and opportunity radar
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto shrink-0">
            {[
              { id: 'overview', label: 'Ventures & Plans' },
              { id: 'radar', label: `Opportunity Radar (${newAlertsCount})` },
              { id: 'research', label: 'Market Research' },
              { id: 'sales', label: 'Acquisition & Sales' },
              { id: 'commerce', label: 'Global Sales Offers' },
              { id: 'sponsorship', label: 'Sponsorship Review' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSubTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Consolidated Financial Performance Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-5 border-t border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">Verified Monthly Gross Revenue</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              ${totalRevenue.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">{ventures.length} managed ventures</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Verified Monthly Operating Expenses</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              ${totalExpenses.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">API, hosting &amp; acquisition spend</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Verified Monthly Net Profit</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-1">
              ${netProfit.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {marginPct}% margin · Min ${monthlyProfitMinimumUsd.toLocaleString()}/mo (${weeklyProfitMinimumUsd.toLocaleString()}/wk)
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Verified Paying Accounts</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {verifiedPayingAccounts}
            </p>
            <p className="text-xs text-slate-500 mt-1">{verifiedIncomeStreams.length} verified revenue streams</p>
          </div>
        </div>
        <p className="text-xs text-slate-500 pt-1">
          Forecasts and unverified workspace entries are excluded. Actual revenue, costs and paying accounts appear only after reconciliation to Jerry's verified ledger.
        </p>
      </section>

      {/* Sub-Tab 1: Managed Ventures & Active Business Plans */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Projected ROI vs Actual Performance Chart */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Projected ROI vs Actual Performance
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Comparing forecasted return against actual monthly performance across{' '}
                  <span className="font-mono tabular-nums text-slate-700">
                    {ventureRoiSeries.length}
                  </span>{' '}
                  active ventures · Avg Projected{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {avgProjectedRoi.toLocaleString()}%
                  </span>{' '}
                  vs Avg Actual{' '}
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    {avgActualRoi.toLocaleString()}%
                  </span>
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setChartMetric('roi')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    chartMetric === 'roi'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ROI (%)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('profit')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    chartMetric === 'profit'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Net Profit ($)
                </button>
              </div>
            </div>

            {ventureRoiSeries.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                No active ventures available yet. Register a venture below to track projected ROI against actual results.
              </div>
            ) : (
              <div className="h-72 w-full" data-testid="venture-roi-chart">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={ventureRoiSeries}
                    margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                    barGap={8}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="shortName"
                      interval={0}
                      tick={{ fill: '#475569', fontSize: 11 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={60}
                      tickFormatter={(val: number) =>
                        chartMetric === 'roi' ? `${val}%` : `$${val.toLocaleString()}`
                      }
                    />
                    <Tooltip
                      cursor={{ fill: '#F8FAFC' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const point = payload[0].payload as VenturePerformancePoint;
                        const varianceSign = point.variancePct >= 0 ? '+' : '';
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-3 text-xs space-y-1.5 min-w-[220px]">
                            <div className="border-b border-slate-100 pb-1.5">
                              <p className="font-semibold text-slate-900">{point.ventureName}</p>
                              <p className="text-slate-500">{point.stage} Stage</p>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Projected ROI</span>
                              <span className="font-mono tabular-nums font-medium text-slate-900">
                                {point.projectedRoiPct.toLocaleString()}% ($
                                {point.projectedProfitUsd.toLocaleString()})
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Actual Performance</span>
                              <span className="font-mono tabular-nums font-semibold text-blue-700">
                                {point.actualRoiPct.toLocaleString()}% ($
                                {point.actualProfitUsd.toLocaleString()})
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                              <span className="text-slate-500">ROI Variance</span>
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  point.variancePct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {varianceSign}
                                {point.variancePct.toLocaleString()}%
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                      iconType="square"
                      itemSorter={null}
                    />
                    <Bar
                      dataKey={chartMetric === 'roi' ? 'projectedRoiPct' : 'projectedProfitUsd'}
                      name={chartMetric === 'roi' ? 'Projected ROI (%)' : 'Projected Net Profit ($)'}
                      fill="#94A3B8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey={chartMetric === 'roi' ? 'actualRoiPct' : 'actualProfitUsd'}
                      name={chartMetric === 'roi' ? 'Actual ROI (%)' : 'Actual Net Profit ($)'}
                      fill="#1D4ED8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Income Projection Section (Historical Trend -> Next-Month Forecast) */}
          <section
            aria-label="Income Projection"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Income Projection</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Next-month revenue forecast ({incomeProjection.nextPeriod}) modeled from{' '}
                  <span className="font-mono tabular-nums text-slate-700">
                    {Math.max(0, incomeProjection.points.length - 1)}
                  </span>{' '}
                  historical months · Estimate, not guaranteed
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className="text-xs text-slate-500">Forecast ({incomeProjection.nextPeriod})</p>
                <p className="text-lg font-semibold text-emerald-700 font-mono tabular-nums">
                  ${incomeProjection.projectedRevenueUsd.toLocaleString()}
                  <span className="text-xs font-medium text-slate-500 ml-1.5">
                    ({incomeProjection.momGrowthPct >= 0 ? '+' : ''}
                    {incomeProjection.momGrowthPct}% MoM)
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-3 border-t border-slate-200 text-xs">
              <div>
                <p className="text-slate-500">Last Month ({incomeProjection.lastPeriod})</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  ${incomeProjection.lastRevenueUsd.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Projected Net Profit</p>
                <p className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
                  ${incomeProjection.projectedNetProfitUsd.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Model Range</p>
                <p className="font-mono tabular-nums font-medium text-slate-800 mt-0.5">
                  ${incomeProjection.conservativeRevenueUsd.toLocaleString()}–$
                  {incomeProjection.optimisticRevenueUsd.toLocaleString()}
                </p>
              </div>
            </div>

            {incomeProjection.points.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                Historical sales performance entries are required to compute a next-month forecast.
              </div>
            ) : (
              <div className="h-64 w-full" data-testid="income-projection-chart">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <ComposedChart
                    data={incomeProjection.points}
                    margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#475569', fontSize: 12 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                      tickFormatter={(val: number) => `$${val.toLocaleString()}`}
                    />
                    <Tooltip
                      cursor={{ fill: '#F8FAFC' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const point = payload[0].payload as IncomeProjectionPoint;
                        const revValue =
                          point.kind === 'Forecast'
                            ? point.forecastRevenueUsd ?? 0
                            : point.actualRevenueUsd ?? 0;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-3 text-xs space-y-1.5 min-w-[220px]">
                            <div className="border-b border-slate-100 pb-1.5">
                              <p className="font-semibold text-slate-900">{point.label}</p>
                              <p className="text-slate-500">{point.kind} Performance</p>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">
                                {point.kind === 'Forecast' ? 'Projected Revenue' : 'Closed Revenue'}
                              </span>
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  point.kind === 'Forecast' ? 'text-emerald-700' : 'text-blue-700'
                                }`}
                              >
                                ${revValue.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Trend Line</span>
                              <span className="font-mono tabular-nums text-slate-900">
                                ${point.trendRevenueUsd.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Net Profit</span>
                              <span className="font-mono tabular-nums font-medium text-emerald-700">
                                ${point.netProfitUsd.toLocaleString()}
                              </span>
                            </div>
                            {point.kind === 'Forecast' &&
                              point.conservativeRevenueUsd !== undefined &&
                              point.optimisticRevenueUsd !== undefined && (
                                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                                  <span className="text-slate-500">Confidence Band</span>
                                  <span className="font-mono tabular-nums text-slate-800">
                                    ${point.conservativeRevenueUsd.toLocaleString()}–$
                                    {point.optimisticRevenueUsd.toLocaleString()}
                                  </span>
                                </div>
                              )}
                          </div>
                        );
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                      iconType="square"
                      itemSorter={null}
                    />
                    <Bar
                      dataKey="actualRevenueUsd"
                      stackId="rev"
                      name="Historical Revenue"
                      fill="#1D4ED8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="forecastRevenueUsd"
                      stackId="rev"
                      name="Projected Next Month"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="trendRevenueUsd"
                      name="Trend Trajectory"
                      stroke="#0F172A"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={{ r: 3, fill: '#0F172A' }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Managed Business Ventures &amp; Active Plans</h2>
              <span className="text-xs text-slate-500">High-level operational &amp; P&amp;L summary</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">Venture &amp; Business Plan</th>
                    <th className="py-2.5 px-3">Stage</th>
                    <th className="py-2.5 px-3 text-right">Customers</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-3 text-right">Expenses</th>
                    <th className="py-2.5 pl-3 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {ventures.map((v) => {
                    const vProfit = v.monthlyRevenueUsd - v.monthlyExpensesUsd;
                    return (
                      <tr key={v.id} className="hover:bg-slate-50/80 align-top">
                        <td className="py-3.5 pr-4 max-w-md">
                          <p className="font-semibold text-slate-900">{v.name}</p>
                          <p className="text-xs text-slate-600 mt-1">{v.businessPlanSummary}</p>
                          <p className="text-xs text-slate-500 mt-1">Market: {v.marketResearchSummary}</p>
                        </td>
                        <td className="py-3.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {v.stage}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {v.activeCustomers}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          ${v.monthlyRevenueUsd.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          ${v.monthlyExpensesUsd.toLocaleString()}
                        </td>
                        <td className="py-3.5 pl-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          ${vProfit.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Add New Venture / Income Stream */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Register New Business Venture</h2>
            <form onSubmit={handleCreateVenture} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label htmlFor="venture-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Venture Name
                </label>
                <input
                  id="venture-name"
                  type="text"
                  required
                  value={ventureName}
                  onChange={(e) => setVentureName(e.target.value)}
                  placeholder="e.g., E-Commerce Margin Recovery Bot"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="venture-channel" className="block text-xs font-medium text-slate-700 mb-1">
                  Acquisition Channel
                </label>
                <input
                  id="venture-channel"
                  type="text"
                  value={ventureChannel}
                  onChange={(e) => setVentureChannel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="venture-rev" className="block text-xs font-medium text-slate-700 mb-1">
                  Projected Rev ($)
                </label>
                <input
                  id="venture-rev"
                  type="number"
                  min="0"
                  step="0.01"
                  value={ventureRev}
                  onChange={(e) => setVentureRev(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="venture-exp" className="block text-xs font-medium text-slate-700 mb-1">
                  Projected Cost ($)
                </label>
                <input
                  id="venture-exp"
                  type="number"
                  min="0"
                  step="0.01"
                  value={ventureExp}
                  onChange={(e) => setVentureExp(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Venture
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Sub-Tab 2: Proactive Opportunity Radar (User-Specified Areas of Interest) */}
      {activeSubTab === 'radar' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Proactive Opportunity Radar — Areas of Interest
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Specify markets, sectors, or investment themes. Jerry researches opportunities and alerts you with profitability and risk analyses.
                </p>
              </div>
              <button
                type="button"
                disabled={scanning || interestTopics.length === 0}
                onClick={() => void handleScanOpportunities()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radar className="w-4 h-4" />}
                Scan Interests Now
              </button>
            </div>

            {/* Watchlist Topics */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {interestTopics.map((topic) => (
                <div
                  key={topic}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg border border-slate-200"
                >
                  <span>{topic}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveInterest(topic)}
                    aria-label={`Remove interest ${topic}`}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddInterest} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="interest-topic-input" className="sr-only">
                Add area of interest
              </label>
              <input
                id="interest-topic-input"
                type="text"
                value={newInterest}
                onChange={(e) => setNewInterest(e.target.value)}
                placeholder="Add area of interest (e.g., AI startups, renewable energy stocks, e-commerce trends)"
                className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={!newInterest.trim()}
                className="px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add Interest
              </button>
            </form>

            {scanMessage && (
              <p className="text-xs text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2.5">
                {scanMessage}
              </p>
            )}
          </section>

          {dailyExecutionPlan && (
            <section aria-label="Daily global opportunity execution plan" className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Today's global opportunity action plan</h2>
                  <p className="text-xs text-slate-600 mt-1">{dailyExecutionPlan.generatedAt.slice(0, 10)} · Rotating daily focus · {dailyExecutionPlan.actions.length} evidence-led action(s)</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">$1/minute net-profit target</p>
                  <p className="text-sm font-semibold text-slate-900">$1,440/day</p>
                  <p className="text-[11px] text-amber-700">Aspirational, not guaranteed</p>
                </div>
              </div>
              <p className="text-xs text-slate-600">{dailyExecutionPlan.disclaimer}</p>
              {dailyExecutionPlan.actions.length === 0 ? (
                <p className="text-xs text-slate-600 border border-dashed border-slate-300 rounded-lg p-3">No source-supported business opportunity passed the research parser today. Jerry will not invent an action or earnings estimate; broaden interests and run a fresh scan.</p>
              ) : dailyExecutionPlan.actions.map((action, index) => (
                <article key={action.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">{index + 1}. {action.opportunityTitle}</p>
                    <span className="text-[11px] text-slate-500">{action.priority.replace('_', ' ')} · {action.estimatedEffort}</span>
                  </div>
                  <p className="text-xs text-slate-700">{action.action}</p>
                  <p className="text-[11px] text-slate-500">Completion evidence: {action.completionEvidence}</p>
                  <p className="text-[11px] text-amber-700">Not executed · no customer contacted · no revenue earned · owner approval required for external action.</p>
                  {promotedDailyActionIds.includes(action.id) ? (
                    <p className="text-[11px] font-medium text-emerald-700">Added to Jerry's goal workflow. Execution and any external action remain subject to their separate controls.</p>
                  ) : (
                    <button
                      type="button"
                      disabled={promotingDailyActionId !== null}
                      onClick={async () => {
                        setPromotingDailyActionId(action.id);
                        try {
                          await onPromoteToGoal(
                            `Daily revenue action: ${action.opportunityTitle}`,
                            `${action.action} Completion evidence: ${action.completionEvidence} This is a $0-upfront-cost validation target, not guaranteed revenue. Do not contact prospects, publish, accept terms or spend without separate owner authorization.`,
                            0,
                          );
                          setPromotedDailyActionIds(current => [...current, action.id]);
                        } catch (error) {
                          setScanMessage(error instanceof Error ? error.message : 'Unable to add this action to Jerry goals.');
                        } finally {
                          setPromotingDailyActionId(null);
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      {promotingDailyActionId === action.id ? 'Adding to Jerry goals…' : 'Add to Jerry goal workflow'}
                    </button>
                  )}
                </article>
              ))}
            </section>
          )}

          {/* Opportunity Alerts Feed */}
          <section className="space-y-4">
            {opportunityAlerts.map((alert) => (
              <article
                key={alert.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div>
                    <span className="font-semibold text-blue-700">{alert.interestTopic}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{alert.kind}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      Est. Capital ${alert.estimatedCapitalUsd.toLocaleString()}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="capitalize">{alert.status.replace('_', ' ')}</span>
                  </div>
                  <span className="font-mono tabular-nums">{alert.createdAt.slice(0, 10)}</span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">{alert.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{alert.summary}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-xs font-semibold text-slate-900">Potential Profitability Analysis</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {alert.profitabilityAnalysis}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-xs font-semibold text-slate-900">Risk Assessment</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{alert.riskAnalysis}</p>
                  </div>
                </div>

                {alert.capitalFit && (
                  <p className={`text-xs font-medium ${alert.capitalFit === 'within_budget' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    Capital fit: {alert.capitalFit === 'within_budget' ? 'Within stated budget' : 'Above stated budget'} — estimate ${alert.estimatedCapitalUsd.toLocaleString()} USD; no spending is authorized.
                  </p>
                )}

                {alert.evidenceStatus && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Evidence status: Source-referenced AI analysis, not independently verified. Treat conclusions and estimates as provisional.
                  </p>
                )}

                {alert.sourceSupportedObservations && alert.sourceSupportedObservations.length > 0 && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-slate-900">Observations supported by retrieved material</p>
                    <ul className="list-disc pl-5 mt-1 space-y-1 text-xs text-slate-600">
                      {alert.sourceSupportedObservations.map((observation, idx) => <li key={idx}>{observation}</li>)}
                    </ul>
                  </div>
                )}

                {alert.estimatesAndAssumptions && alert.estimatesAndAssumptions.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3">
                    <p className="text-xs font-semibold text-amber-900">Estimates and assumptions — not verified facts</p>
                    <ul className="list-disc pl-5 mt-1 space-y-1 text-xs text-amber-900">
                      {alert.estimatesAndAssumptions.map((assumption, idx) => <li key={idx}>{assumption}</li>)}
                    </ul>
                  </div>
                )}

                {alert.sourceReferences && alert.sourceReferences.length > 0 && (
                  <div className="text-xs text-slate-500 flex flex-col gap-2 pt-1">
                    <span className="font-medium text-slate-700">Retrieved references (not independently verified):</span>
                    {alert.sourceReferences.map((src, idx) => (
                      <a key={idx} href={src.uri} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all">
                        {src.title}{src.publishedDate ? ` · ${src.publishedDate.slice(0, 10)}` : ''}
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}

                {alert.verifiedSources.length > 0 && (
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3 pt-1">
                    <span className="font-medium text-slate-700">Independently verified sources:</span>
                    {alert.verifiedSources.map((src, idx) => (
                      <a key={idx} href={src.uri} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                        {src.title}
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-700">
                    <span className="font-medium text-slate-900">Next Step: </span>
                    {alert.nextAction}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {alert.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => onUpdateAlertStatus(alert.id, 'reviewed')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Mark Reviewed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateAlertStatus(alert.id, 'converted_to_goal');
                        void onPromoteToGoal(alert.title, alert.nextAction, alert.estimatedCapitalUsd);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Convert to 8-Level Goal
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        </div>
      )}

      {/* Sub-Tab 3: Market Research & Responsible Opportunity Assessment */}
      {activeSubTab === 'research' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Responsible Opportunity Investigation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jerry evaluates startup cost, demand, competition, legal/ethical considerations, and safer alternatives—separating verified facts from estimates.
              </p>
            </div>

            <form onSubmit={handleAssessIdea} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="assess-idea-input" className="sr-only">
                Business opportunity to investigate
              </label>
              <input
                id="assess-idea-input"
                type="text"
                required
                value={ideaInput}
                onChange={(e) => setIdeaInput(e.target.value)}
                placeholder="Investigate a business idea (e.g., Automated clinic insurance pre-check SaaS)"
                className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={assessing || !ideaInput.trim()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {assessing && <Loader2 className="w-4 h-4 animate-spin" />}
                Run Risk &amp; Return Audit
              </button>
            </form>
            {assessError && <p className="text-xs text-rose-700">{assessError}</p>}
          </section>

          <div className="space-y-4">
            {opportunities.map((opp) => {
              const compliance = validateOpportunityAssessment(opp);
              return (
                <article
                  key={opp.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {opp.sector} · {opp.evidenceType} · Demand: {opp.marketDemand} · Competition:{' '}
                        {opp.competition} · Risk: {opp.riskLevel}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 mt-1">{opp.title}</h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono tabular-nums text-slate-700">
                        Startup ${opp.startupCostUsd.toLocaleString()}
                      </span>
                      <select
                        aria-label={`Status for ${opp.title}`}
                        value={opp.status}
                        onChange={(e) =>
                          onUpdateOpportunityStatus(opp.id, e.target.value as BusinessOpportunity['status'])
                        }
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
                      >
                        <option value="investigating">Investigating</option>
                        <option value="recommended">Recommended</option>
                        <option value="active">Active</option>
                        <option value="declined">Declined</option>
                      </select>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700">
                    <span className="font-medium text-slate-900">Return Profile: </span>
                    {opp.estimatedMonthlyReturn}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                      <p className="font-semibold text-emerald-800">Verified Facts</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700">
                        {opp.verifiedFacts.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                      <p className="font-semibold text-amber-800">Estimates &amp; Assumptions</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700">
                        {opp.estimatesAndAssumptions.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
                    <div>
                      <span className="font-semibold text-slate-800">Legal &amp; Ethical Notes: </span>
                      {opp.legalAndEthicalNotes}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-800">Safer Alternative: </span>
                      {opp.saferAlternative}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      {compliance.compliant
                        ? 'Responsible Assessment Policy Compliant'
                        : compliance.warnings.join(' ')}
                    </span>
                    {opp.status !== 'declined' && (
                      <button
                        type="button"
                        onClick={() =>
                          void onPromoteToGoal(opp.title, opp.saferAlternative, opp.startupCostUsd)
                        }
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Create 8-Level Plan
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Customer Acquisition Strategy & Sales Performance Reports */}
      {activeSubTab === 'sales' && (
        <div className="space-y-6">
          {/* Customer Acquisition Strategy Overviews */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Customer Acquisition Strategy Overview
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Channel economics, target CAC vs LTV ratios, and conversion performance by venture
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">Venture</th>
                    <th className="py-2.5 px-3">Primary Acquisition Channel</th>
                    <th className="py-2.5 px-3 text-right">Target CAC</th>
                    <th className="py-2.5 px-3 text-right">Est. LTV</th>
                    <th className="py-2.5 px-3 text-right">LTV:CAC</th>
                    <th className="py-2.5 pl-3 text-right">Conversion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {ventures.map((v) => {
                    const ratio = v.targetCacUsd > 0 ? (v.estimatedLtvUsd / v.targetCacUsd).toFixed(1) : '—';
                    return (
                      <tr key={v.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900">{v.name}</td>
                        <td className="py-3 px-3 text-xs text-slate-600">{v.acquisitionChannel}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          ${v.targetCacUsd.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          ${v.estimatedLtvUsd.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-medium">
                          {ratio}x
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-700">
                          {v.conversionRatePct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Sales Performance Reports */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Sales Performance Reports</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Monthly closed revenue, pipeline progression, and net contribution across Jerry-managed ventures
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV Report
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">Period</th>
                    <th className="py-2.5 px-3">Scope</th>
                    <th className="py-2.5 px-3 text-right">Deals Closed</th>
                    <th className="py-2.5 px-3 text-right">Pipeline Value</th>
                    <th className="py-2.5 px-3 text-right">Closed Revenue</th>
                    <th className="py-2.5 px-3 text-right">Expenses</th>
                    <th className="py-2.5 pl-3 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {salesReports.map((row) => {
                    const net = row.closedRevenueUsd - row.expensesUsd;
                    return (
                      <tr key={row.id}>
                        <td className="py-3 pr-4 font-mono tabular-nums font-medium text-slate-900">
                          {row.period}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">{row.ventureName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.dealsClosed}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          ${row.pipelineValueUsd.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 font-medium">
                          ${row.closedRevenueUsd.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          ${row.expensesUsd.toLocaleString()}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          ${net.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Sub-Tab 5: Owner-managed Global Sales offer lifecycle */}
      {activeSubTab === 'sponsorship' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5" data-testid="sponsorship-review-workspace">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sponsorship proposal review</h2>
              <p className="text-xs text-slate-500 mt-1">Owner-scoped opportunities, versioned drafts and immutable review history. Browser-entered scores and source attestations are retained as unverified owner assertions; only trusted server verification may qualify a sponsor. Approval here is not an application submission.</p>
            </div>
            <button type="button" onClick={() => void refreshSponsorshipReview()} disabled={sponsorshipLoading} className="px-3 py-2 text-xs border border-slate-300 rounded-md disabled:opacity-50">
              {sponsorshipLoading ? 'Refreshing…' : 'Refresh opportunities'}
            </button>
          </div>
          {sponsorshipError && <p role="alert" className="text-xs text-red-700">{sponsorshipError}</p>}
          {sponsorshipNotice && <p role="status" className="text-xs text-emerald-700">{sponsorshipNotice}</p>}

          <form onSubmit={handleCreateSponsorshipOpportunity} className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border border-slate-200 p-4">
            <div className="md:col-span-2">
              <h3 className="text-xs font-semibold text-slate-800">Record a researched sponsor programme</h3>
              <p className="text-xs text-slate-500 mt-1">Use the official programme page. New records remain unverified and are not applications.</p>
            </div>
            <label className="text-xs text-slate-600">Sponsor name
              <input required maxLength={200} value={sponsorshipOpportunityDraft.sponsorName} onChange={e => setSponsorshipOpportunityDraft(v => ({ ...v, sponsorName: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Programme name
              <input required maxLength={240} value={sponsorshipOpportunityDraft.programName} onChange={e => setSponsorshipOpportunityDraft(v => ({ ...v, programName: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600 md:col-span-2">Official HTTPS programme URL
              <input required type="url" pattern="https://.*" maxLength={2048} value={sponsorshipOpportunityDraft.sourceUrl} onChange={e => setSponsorshipOpportunityDraft(v => ({ ...v, sourceUrl: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="https://official-programme.example" />
            </label>
            <label className="text-xs text-slate-600">Eligible geography (unverified)
              <input maxLength={160} value={sponsorshipOpportunityDraft.geography} onChange={e => setSponsorshipOpportunityDraft(v => ({ ...v, geography: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Deadline (optional)
              <input type="date" value={sponsorshipOpportunityDraft.deadlineAt} onChange={e => setSponsorshipOpportunityDraft(v => ({ ...v, deadlineAt: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="md:col-span-2">
              <button type="submit" disabled={sponsorshipSaving} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md disabled:opacity-50">{sponsorshipSaving ? 'Saving…' : 'Save opportunity for verification'}</button>
            </div>
          </form>

          {sponsorshipLoading && <p className="text-xs text-slate-500">Loading owner sponsorship opportunities…</p>}
          {!sponsorshipLoading && sponsorshipOpportunities.length === 0 && (
            <p className="text-xs text-slate-600 border border-dashed border-slate-300 rounded-lg p-4">No sponsorship opportunities are stored for this owner yet. Run the existing opportunity radar and verify an official programme before creating a proposal.</p>
          )}
          {sponsorshipOpportunities.length > 0 && (
            <>
              <label className="block text-xs font-medium text-slate-700">Sponsorship opportunity
                <select value={selectedSponsorshipId} onChange={async e => {
                  const id = e.target.value;
                  setSelectedSponsorshipId(id);
                  if (!id) return;
                  setSponsorshipLoading(true);
                  setSponsorshipError(null);
                  try {
                    const [versions, history] = await Promise.all([
                      listSponsorshipProposalVersions(id), listSponsorshipReviewHistory(id),
                    ]);
                    setSponsorshipVersions(versions.versions);
                    setSponsorshipEvents(history.events);
                  } catch (error) {
                    setSponsorshipError(error instanceof Error ? error.message : 'Unable to load selected opportunity history.');
                  } finally { setSponsorshipLoading(false); }
                }} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  {sponsorshipOpportunities.map(item => (
                    <option key={item.id} value={item.id}>{item.sponsor_name} · {item.program_name} · {item.eligibility_status}</option>
                  ))}
                </select>
              </label>
              {(() => {
                const selected = sponsorshipOpportunities.find(item => item.id === selectedSponsorshipId);
                return selected ? (
                  <div className="rounded-lg border border-slate-200 p-3 space-y-1">
                    <p className="text-xs font-semibold text-slate-900">{selected.sponsor_name} — {selected.program_name}</p>
                    <a href={selected.source_url} target="_blank" rel="noreferrer" className="text-xs text-blue-700 underline break-all">{selected.source_url}</a>
                    <p className="text-xs text-slate-500">{selected.geography || 'Geography unrecorded'} · {selected.eligibility_status} · {selected.status} · {selected.deadline_at ? new Date(selected.deadline_at).toLocaleDateString() : 'No deadline recorded'}</p>
                    <button type="button" onClick={handleVerifySponsorshipSource} disabled={sponsorshipSourceVerifying} className="mt-2 inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50">
                      {sponsorshipSourceVerifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                      {sponsorshipSourceVerifying ? 'Verifying source…' : 'Fetch & verify official source'}
                    </button>
                    {sponsorshipSourceVerification && sponsorshipSourceVerification.requestedUrl === selected.source_url && (
                      <div className="mt-2 rounded-md bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
                        <p className="font-semibold text-slate-800">{sponsorshipSourceVerification.status === 'domain_allowlisted_and_programme_text_matched' ? 'Domain and programme text matched' : 'Fetched; manual review needed'}</p>
                        <p>Page title: {sponsorshipSourceVerification.pageTitle || 'Not provided'} · Captured: {new Date(sponsorshipSourceVerification.fetchedAt).toLocaleString()}</p>
                        <p>SHA-256: <span className="font-mono break-all">{sponsorshipSourceVerification.contentSha256}</span></p>
                        <p>Eligibility, fees and award verification: not performed.</p>
                      </div>
                    )}
                  </div>
                ) : null;
              })()}
              <section className="rounded-lg border border-slate-200 p-4 space-y-3" data-testid="sponsorship-fit-and-proposal-builder">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">Evidence-gated sponsor fit and proposal builder</h3>
                  <p className="text-xs text-slate-500 mt-1">Unknown facts do not qualify. Source qualification requires a successful pinned-HTTPS page capture from an owner-approved domain, sponsor/programme text match, and your confirmation that you reviewed the current terms. This is not proof of eligibility or an award.</p>
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={sponsorshipOwnerReviewedCurrentTerms} disabled={!sponsorshipSourceVerification || sponsorshipSourceVerification.status !== 'domain_allowlisted_and_programme_text_matched' || sponsorshipSourceVerification.requestedUrl !== sponsorshipOpportunities.find(item => item.id === selectedSponsorshipId)?.source_url} onChange={e => setSponsorshipOwnerReviewedCurrentTerms(e.target.checked)} />
                  I reviewed the captured programme page and confirm its current terms. (Enabled only after Jerry fetches a matching page from an owner-approved domain.)
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-xs text-slate-600">Applicant eligibility
                    <select value={sponsorshipFitEvidence.applicantEligibility} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, applicantEligibility: e.target.value as SponsorFitEvidence['applicantEligibility'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="confirmed_eligible">Confirmed eligible</option><option value="confirmed_ineligible">Confirmed ineligible</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Geographic eligibility
                    <select value={sponsorshipFitEvidence.geography} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, geography: e.target.value as SponsorFitEvidence['geography'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="united_states">United States</option><option value="nigeria">Nigeria</option><option value="worldwide">Worldwide</option><option value="not_eligible">Not eligible</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Project stage eligibility
                    <select value={sponsorshipFitEvidence.stageEligibility} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, stageEligibility: e.target.value as SponsorFitEvidence['stageEligibility'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="confirmed_eligible">Confirmed eligible</option><option value="confirmed_ineligible">Confirmed ineligible</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Strategic fit
                    <select value={sponsorshipFitEvidence.strategicFit} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, strategicFit: e.target.value as SponsorFitEvidence['strategicFit'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="strong">Strong</option><option value="moderate">Moderate</option><option value="weak">Weak</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Published benefit
                    <select value={sponsorshipFitEvidence.benefitRelevance} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, benefitRelevance: e.target.value as SponsorFitEvidence['benefitRelevance'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="cash">Cash funding</option><option value="cloud_or_technical_credits">Cloud/technical credits</option><option value="pilot_or_distribution">Pilot/distribution</option><option value="other_in_kind">Other in-kind</option><option value="none">No relevant benefit</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Application deadline
                    <select value={sponsorshipFitEvidence.deadline} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, deadline: e.target.value as SponsorFitEvidence['deadline'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="open">Open/no fixed deadline</option><option value="within_30_days">Within 30 days</option><option value="within_90_days">Within 90 days</option><option value="not_published">Not published</option><option value="expired">Expired</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600">Upfront fees
                    <select value={sponsorshipFitEvidence.upfrontFees} onChange={e => setSponsorshipFitEvidence(v => ({ ...v, upfrontFees: e.target.value as SponsorFitEvidence['upfrontFees'] }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="unknown">Unknown</option><option value="none_confirmed">No upfront fees confirmed</option><option value="required">Required fee (blocked)</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs text-slate-600">Sponsor objective from official terms
                  <textarea rows={2} value={sponsorshipObjective} onChange={e => setSponsorshipObjective(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Describe the sponsor's stated objective; cite the page in your notes." />
                </label>
                <label className="block text-xs text-slate-600">Published benefits (one per line)
                  <textarea rows={2} value={sponsorshipBenefits} onChange={e => setSponsorshipBenefits(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Only list benefits explicitly published by the programme." />
                </label>
                <label className="block text-xs text-slate-600">Jerry project description
                  <textarea rows={3} value={sponsorshipProjectDescription} onChange={e => setSponsorshipProjectDescription(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-xs text-slate-600">Jerry capability
                    <input value={sponsorshipCapability} onChange={e => setSponsorshipCapability(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs text-slate-600">Capability maturity
                    <select value={sponsorshipCapabilityMaturity} onChange={e => setSponsorshipCapabilityMaturity(e.target.value as typeof sponsorshipCapabilityMaturity)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                      <option value="planned">Planned</option><option value="implemented_not_fully_tested">Implemented; not fully tested</option><option value="implemented_tested">Implemented and tested</option>
                    </select>
                  </label>
                </div>
                {sponsorshipCapabilityMaturity === 'implemented_tested' && (
                  <label className="block text-xs text-slate-600">Evidence reference (required for tested capability)
                    <input required value={sponsorshipCapabilityEvidence} onChange={e => setSponsorshipCapabilityEvidence(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="PR, test report or verified operational evidence URL/ID" />
                  </label>
                )}
                <label className="block text-xs text-slate-600">Sponsor-relevant problem
                  <textarea rows={2} value={sponsorshipPilotProblem} onChange={e => setSponsorshipPilotProblem(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="block text-xs text-slate-600">Bounded pilot workflow
                  <textarea rows={2} value={sponsorshipPilotWorkflow} onChange={e => setSponsorshipPilotWorkflow(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="block text-xs text-slate-600">Pilot duration (1–12 weeks)
                  <input type="number" min={1} max={12} value={sponsorshipPilotWeeks} onChange={e => setSponsorshipPilotWeeks(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="block text-xs text-slate-600">Measurable success measures (one per line)
                  <textarea rows={2} value={sponsorshipPilotMeasures} onChange={e => setSponsorshipPilotMeasures(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="block text-xs text-slate-600">Pilot deliverables (one per line)
                  <textarea rows={2} value={sponsorshipPilotDeliverables} onChange={e => setSponsorshipPilotDeliverables(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={sponsorshipScopeApproved} onChange={e => setSponsorshipScopeApproved(e.target.checked)} />
                  I approve this bounded pilot scope for proposal review (this is not approval to submit or spend).
                </label>
                <button type="button" onClick={handleGenerateSponsorshipDraft} disabled={!selectedSponsorshipId || sponsorshipSaving} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md disabled:opacity-50">Score fit and generate proposal</button>
                {sponsorshipFitAssessment && (
                  <div className="rounded-md border border-slate-200 p-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-900">Sponsor fit: {sponsorshipFitAssessment.score}/100 · {sponsorshipFitAssessment.status.replaceAll('_', ' ')}</p>
                    <ul className="list-disc pl-5 text-xs text-slate-600">
                      {sponsorshipFitAssessment.blockers.map(item => <li key={item}>{item}</li>)}
                      {sponsorshipFitAssessment.verificationNeeded.map(item => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
                )}
              </section>
              <form onSubmit={handleSaveSponsorshipDraft} className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Proposal draft for owner review
                  <textarea required minLength={1} maxLength={50000} rows={7} value={sponsorshipProposalText} onChange={e => setSponsorshipProposalText(e.target.value)} placeholder="Draft a factual, non-binding proposal. Do not include unverified traction, awards, customer counts or financial claims." className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" required checked={sponsorshipSourceRechecked} onChange={e => setSponsorshipSourceRechecked(e.target.checked)} className="mt-0.5" />
                  I have rechecked the official programme page above and confirmed the current terms before saving this draft.
                </label>
                <button type="submit" disabled={sponsorshipSaving || !selectedSponsorshipId || !sponsorshipGeneratedDraft || sponsorshipFitAssessment?.status !== 'qualified_for_owner_review' || !sponsorshipProposalText.trim() || !sponsorshipSourceRechecked} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md disabled:opacity-50">{sponsorshipSaving ? 'Saving…' : 'Save new proposal version'}</button>
              </form>
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-800">Saved proposal versions</h3>
                {sponsorshipVersions.length === 0 && <p className="text-xs text-slate-500">No proposal drafts saved for this opportunity.</p>}
                {sponsorshipVersions.map(version => (
                  <article key={version.proposal_version} className="rounded-lg border border-slate-200 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">Version {version.proposal_version} · {version.fit_score === null ? (typeof version.evidence_json?.ownerSubmittedFitScore === 'number' ? `Owner estimate ${version.evidence_json.ownerSubmittedFitScore}/100 · unverified` : 'Fit not independently scored') : `Fit ${version.fit_score}/100`}</p>
                      <p className="text-xs text-slate-500">{new Date(version.created_at).toLocaleString()}</p>
                    </div>
                    <pre className="whitespace-pre-wrap break-words text-xs text-slate-700 font-sans">{version.proposal_text}</pre>
                    <p className="text-[10px] text-slate-500 break-all">SHA-256: {version.proposal_sha256}</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={sponsorshipSaving} onClick={() => void handleSponsorshipDecision('owner_approved', version.proposal_version)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Record owner approval</button>
                      <button type="button" disabled={sponsorshipSaving} onClick={() => void handleSponsorshipDecision('owner_rejected', version.proposal_version)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Reject draft</button>
                    </div>
                  </article>
                ))}
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-3" data-testid="sponsorship-claim-review">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">Official-source claim review</h3>
                  <p className="text-xs text-slate-500 mt-1">Review excerpts from the latest saved source capture. These are candidate passages, not verified legal terms.</p>
                </div>
                {latestSponsorshipSourceEvent && latestSponsorshipClaimEvidence?.sourceContentSha256 ? (
                  <>
                    <p className="text-[10px] text-slate-500 break-all">Capture event: {latestSponsorshipSourceEvent.event_id} · SHA-256: {latestSponsorshipClaimEvidence.sourceContentSha256}</p>
                    <label className="block text-xs text-slate-600">Owner review note (optional)
                      <textarea maxLength={2000} rows={2} value={sponsorshipClaimReviewNote} onChange={e => setSponsorshipClaimReviewNote(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Record how the excerpt was checked against the current official terms." />
                    </label>
                    {sponsorshipClaimCandidates.length === 0 && <p className="text-xs text-slate-500">No candidate passages were extracted. This does not prove that the source contains no relevant terms.</p>}
                    {sponsorshipClaimCandidates.map((candidate, index) => (
                      <article key={`${latestSponsorshipSourceEvent.event_id}-${index}`} className="rounded-md border border-slate-200 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">{(candidate.category ?? 'unknown').replaceAll('_', ' ')}</span>
                          <span className="text-[10px] text-slate-500">{candidate.verificationStatus ?? 'not verified'} · {candidate.reviewStatus ?? 'review required'}</span>
                        </div>
                        <p className="text-xs text-slate-700 whitespace-pre-wrap">{candidate.excerpt ?? 'No excerpt available.'}</p>
                        {reviewedSponsorshipClaimIndexes.has(index) ? (
                          <p className="text-xs text-slate-600">Owner decision already recorded for this exact source capture.</p>
                        ) : candidate.reviewStatus === 'human_verification_required' && candidate.verificationStatus === 'not_verified' && (
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={sponsorshipSaving} onClick={() => void handleSponsorshipClaimReview(latestSponsorshipSourceEvent.event_id, latestSponsorshipClaimEvidence.sourceContentSha256!, index, 'confirmed_by_owner')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Confirm against official terms</button>
                            <button type="button" disabled={sponsorshipSaving} onClick={() => void handleSponsorshipClaimReview(latestSponsorshipSourceEvent.event_id, latestSponsorshipClaimEvidence.sourceContentSha256!, index, 'rejected_by_owner')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Reject claim</button>
                            <button type="button" disabled={sponsorshipSaving} onClick={() => void handleSponsorshipClaimReview(latestSponsorshipSourceEvent.event_id, latestSponsorshipClaimEvidence.sourceContentSha256!, index, 'needs_more_evidence')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Needs more evidence</button>
                          </div>
                        )}
                      </article>
                    ))}
                  </>
                ) : <p className="text-xs text-slate-500">Fetch and save an official-source capture to review its extracted claim passages.</p>}
                <p className="text-xs text-slate-500">Owner decisions are immutable attestations only. They do not change automated verification status, prove legal eligibility, or authorize applications, awards or payments.</p>
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h3 className="text-xs font-semibold text-slate-800">Immutable review history</h3>
                {sponsorshipEvents.length === 0 && <p className="text-xs text-slate-500">No review events recorded.</p>}
                {sponsorshipEvents.map(item => (
                  <p key={item.event_id} className="text-xs text-slate-600">{item.event_type.replaceAll('_', ' ')} · {item.proposal_version ? `version ${item.proposal_version} · ` : ''}{new Date(item.created_at).toLocaleString()}</p>
                ))}
              </div>
              <p className="text-xs text-slate-500">All displayed drafts are for internal review. Jerry does not submit applications, accept terms, promise deliverables or spend money from this workspace.</p>
            </>
          )}
        </section>
      )}

      {activeSubTab === 'commerce' && (
        <div className="space-y-6" data-testid="global-sales-offers-panel">
          <IncomeOpportunityCommerceBridgePanel />
          {commerceWorkspaceState && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3" data-testid="shared-commerce-workspace-status" aria-live="polite">
              <p className="text-xs font-semibold text-slate-800">
                Shared workspace: {commerceWorkspaceState === 'ready' ? 'All sections loaded' : commerceWorkspaceState === 'partial' ? 'Partially available' : 'Unavailable'}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Offers, prospects, customers and orders use Jerry's shared authenticated service. {commerceFailedSections.length > 0 ? `Unavailable sections: ${commerceFailedSections.join(', ')}.` : 'No platform-specific customer or order store is used.'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Outbound messaging, checkout, payment actions and withdrawals remain disabled by this workspace view.</p>
            </section>
          )}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4" data-testid="global-sales-prospect-pipeline">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Evidence-backed prospect pipeline</h2>
                <p className="text-xs text-slate-500 mt-1">Capture demand evidence and progress prospects before creating a customer order. No outreach or spending is performed here.</p>
              </div>
              <span className="text-xs text-slate-600">{commerceProspects.length} records</span>
            </div>
            <form onSubmit={handleCreateProspect} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 border-y border-slate-200 py-4">
              <label className="text-xs text-slate-600">Evidence source
                <select value={prospectDraft.sourceType} onChange={e => setProspectDraft(v => ({ ...v, sourceType: e.target.value as GscProspectSource }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="public_web">Public web research</option><option value="inbound">Inbound enquiry</option><option value="referral">Referral</option><option value="interview">Customer interview</option><option value="partner">Partner</option><option value="community">Community</option>
                </select>
              </label>
              <label className="text-xs text-slate-600">Official/source URL or evidence ID
                <input required value={prospectDraft.sourceReference} onChange={e => setProspectDraft(v => ({ ...v, sourceReference: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="https://…" />
              </label>
              <label className="text-xs text-slate-600">Evidence observed at (local time; converted to UTC)
                <input required type="datetime-local" value={prospectDraft.sourceObservedAt} onChange={e => setProspectDraft(v => ({ ...v, sourceObservedAt: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Customer country (ISO code)
                <input required maxLength={2} value={prospectDraft.countryCode} onChange={e => setProspectDraft(v => ({ ...v, countryCode: e.target.value.toUpperCase() }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Customer segment
                <input required maxLength={160} value={prospectDraft.customerSegment} onChange={e => setProspectDraft(v => ({ ...v, customerSegment: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. small freight operators" />
              </label>
              <label className="text-xs text-slate-600">Observed customer problem
                <input required maxLength={1000} value={prospectDraft.buyerProblem} onChange={e => setProspectDraft(v => ({ ...v, buyerProblem: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Evidence confidence (0–100)
                <input required type="number" min={0} max={100} value={prospectDraft.confidenceScore} onChange={e => setProspectDraft(v => ({ ...v, confidenceScore: Number(e.target.value) }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600 md:col-span-2">Evidence summary
                <textarea required minLength={12} maxLength={2000} value={prospectDraft.evidenceSummary} onChange={e => setProspectDraft(v => ({ ...v, evidenceSummary: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" rows={2} />
              </label>
              <label className="text-xs text-slate-600">Next action (internal)
                <input maxLength={500} value={prospectDraft.nextAction} onChange={e => setProspectDraft(v => ({ ...v, nextAction: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Contact email (optional; stored as HMAC)
                <input type="email" value={prospectDraft.contactEmail} onChange={e => setProspectDraft(v => ({ ...v, contactEmail: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Contact permission
                <select value={prospectDraft.contactPermissionStatus} onChange={e => setProspectDraft(v => ({ ...v, contactPermissionStatus: e.target.value as GscProspectPermission }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="unknown">Unknown — no outreach permission</option><option value="public_business_contact">Public business contact — verify lawful basis separately</option><option value="opted_in">Explicit opt-in with evidence</option><option value="opted_out">Opted out — suppress</option>
                </select>
              </label>
              {prospectDraft.contactPermissionStatus === 'opted_in' && <>
                <label className="text-xs text-slate-600">Opt-in evidence reference
                  <input required value={prospectDraft.contactPermissionEvidenceRef} onChange={e => setProspectDraft(v => ({ ...v, contactPermissionEvidenceRef: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs text-slate-600">Opt-in recorded at (local time; converted to UTC)
                  <input required type="datetime-local" value={prospectDraft.contactPermissionRecordedAt} onChange={e => setProspectDraft(v => ({ ...v, contactPermissionRecordedAt: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </>}
              <div className="md:col-span-2 xl:col-span-3 flex justify-end">
                <button type="submit" disabled={commerceSaving} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg disabled:opacity-50">{commerceSaving ? 'Saving…' : 'Save researched prospect'}</button>
              </div>
            </form>
            <p className="text-xs text-slate-500">A prospect is not a customer. A recorded email or public source does not itself authorize marketing. Opt-outs are suppressed; customer contact remains disabled in this workflow.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 pr-3">Segment / problem</th><th className="px-3 py-2">Market</th><th className="px-3 py-2">Evidence</th><th className="px-3 py-2">Stage</th><th className="px-3 py-2">Permission</th><th className="py-2 pl-3">Actions</th></tr></thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {commerceProspects.map(prospect => <tr key={prospect.id}>
                    <td className="py-3 pr-3"><p className="font-medium text-slate-900">{prospect.customerSegment}</p><p className="text-slate-600 mt-1">{prospect.buyerProblem}</p><a href={prospect.sourceReference.startsWith('https://') ? prospect.sourceReference : undefined} target="_blank" rel="noreferrer" className="text-blue-700 underline">{prospect.sourceReference}</a></td>
                    <td className="px-3 py-3">{prospect.countryCode}</td>
                    <td className="px-3 py-3"><p>{prospect.confidenceScore}/100</p><p className="text-slate-500 mt-1">{prospect.evidenceSummary}</p></td>
                    <td className="px-3 py-3">{prospect.stage}</td>
                    <td className="px-3 py-3">{prospect.suppressed ? 'Suppressed' : prospect.contactPermissionStatus}</td>
                    <td className="py-3 pl-3"><div className="flex flex-col gap-1 min-w-36">
                      {!prospect.suppressed && <input aria-label={`Evidence reference for ${prospect.customerSegment}`} value={prospectEvidenceReferences[prospect.id] ?? ''} onChange={e => setProspectEvidenceReferences(v => ({ ...v, [prospect.id]: e.target.value }))} placeholder="Evidence reference" className="rounded border border-slate-300 px-2 py-1" />}
                      {!prospect.suppressed && prospect.stage !== 'disqualified' && <select aria-label={`Advance ${prospect.customerSegment}`} disabled={commerceSaving || !(prospectEvidenceReferences[prospect.id] ?? '').trim()} value="" onChange={e => { if (e.target.value) void handleProspectStage(prospect, e.target.value as GscProspectStage, prospectEvidenceReferences[prospect.id] ?? ''); }} className="rounded border border-slate-300 px-2 py-1">
                        <option value="">Advance stage…</option>
                        {prospect.stage === 'researched' && <option value="qualified">Qualified</option>}
                        {prospect.stage === 'qualified' && <option value="engaged">Engaged</option>}
                        {prospect.stage === 'engaged' && <option value="opportunity">Opportunity</option>}
                        {['researched','qualified','engaged','opportunity'].includes(prospect.stage) && <option value="disqualified">Disqualify</option>}
                      </select>}
                      {!prospect.suppressed && <button type="button" disabled={commerceSaving || !(prospectEvidenceReferences[prospect.id] ?? '').trim()} onClick={() => void handleSuppressProspect(prospect, prospectEvidenceReferences[prospect.id] ?? '')} className="text-left text-rose-700 underline">Suppress / opt out</button>}
                    </div></td>
                  </tr>)}
                  {commerceProspects.length === 0 && <tr><td colSpan={6} className="py-5 text-center text-slate-500">No prospects recorded yet. Start with evidence from a real customer problem.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Global Sales Offer Management</h2>
                <p className="text-xs text-slate-500 mt-1">Owner-scoped catalog, explicit country eligibility, approval lifecycle and immutable audit history.</p>
              </div>
              <button type="button" onClick={() => void refreshCommerceOffers()} disabled={commerceLoading}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:opacity-50">
                {commerceLoading ? 'Refreshing…' : 'Refresh offers'}
              </button>
            </div>
            {checkoutReadiness && (
              <div className="rounded-lg border border-slate-200 p-3 space-y-2" data-testid="global-sales-checkout-readiness">
                <p className="text-xs font-semibold text-slate-800">Checkout readiness · fail-closed</p>
                <p className="text-xs text-slate-600">{checkoutReadiness.reason}</p>
                <ul className="text-xs text-slate-600 space-y-1">
                  <li>Provider-profile signing secret: {checkoutReadiness.countryEvidenceSources.verifiedProviderProfile ? 'configured' : 'not configured'}</li>
                  <li>Billing-profile signing secret: {checkoutReadiness.countryEvidenceSources.verifiedBillingProfile ? 'configured' : 'not configured'}</li>
                  <li>Customer country verification: required for every checkout</li>
                  <li>Checkout authorization: disabled until independent policy checks pass</li>
                </ul>
              </div>
            )}
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Approval is not payment readiness. This screen does not start checkout. Flutterwave live mode is separately owner-gated and remains unverified until live merchant onboarding, credentials, fresh customer-country evidence and a real settled pilot are independently confirmed.
            </p>
            {commerceError && <p role="alert" className="text-xs text-rose-700">{commerceError}</p>}
            {commerceNotice && <p role="status" className="text-xs text-emerald-700">{commerceNotice}</p>}
            <form onSubmit={handleCreateCommerceOffer} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 border-t border-slate-200 pt-4">
              <label className="text-xs text-slate-600">Offer title
                <input required maxLength={200} value={offerDraft.title} onChange={e => setOfferDraft(v => ({ ...v, title: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Product or software name" />
              </label>
              <label className="text-xs text-slate-600">Price in minor units
                <input required inputMode="numeric" pattern="[1-9][0-9]*" value={offerDraft.amountMinorUnits} onChange={e => setOfferDraft(v => ({ ...v, amountMinorUnits: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. 1250 = $12.50" />
              </label>
              <label className="text-xs text-slate-600">Currency
                <select value={offerDraft.currency} onChange={e => setOfferDraft(v => ({ ...v, currency: e.target.value as 'USD' | 'NGN' }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="USD">USD</option><option value="NGN">NGN</option>
                </select>
              </label>
              <label className="text-xs text-slate-600">Eligible country codes
                <input value={offerDraft.eligibleCountries.join(',')} onChange={e => setOfferDraft(v => ({ ...v, eligibleCountries: e.target.value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean) }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="US,NG" />
              </label>
              <label className="text-xs text-slate-600">Brand
                <select value={offerDraft.brand} onChange={e => setOfferDraft(v => ({ ...v, brand: e.target.value as CreateGscOfferInput['brand'] }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"><option value="company">Company</option><option value="personal">Personal</option></select>
              </label>
              <label className="text-xs text-slate-600">Offer type
                <select value={offerDraft.offerType} onChange={e => setOfferDraft(v => ({ ...v, offerType: e.target.value as CreateGscOfferInput['offerType'] }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"><option value="software">Software</option><option value="digital_product">Digital product</option><option value="productized_service">Productized service</option></select>
              </label>
              <label className="text-xs text-slate-600">Sales model
                <select value={offerDraft.salesModel} onChange={e => setOfferDraft(v => ({ ...v, salesModel: e.target.value as CreateGscOfferInput['salesModel'] }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="direct_digital">Direct digital</option><option value="affiliate">Affiliate</option><option value="reseller">Reseller</option><option value="dropshipping">Dropshipping</option>
                </select>
              </label>
              <label className="text-xs text-slate-600">Terms version
                <input required maxLength={80} value={offerDraft.termsVersion} onChange={e => setOfferDraft(v => ({ ...v, termsVersion: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600 md:col-span-2 xl:col-span-4">Buyer-facing offer terms
                <textarea required minLength={20} maxLength={20000} rows={6} value={offerDraft.termsText}
                  onChange={e => setOfferDraft(v => ({ ...v, termsText: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Explain deliverables, delivery timing, refund conditions, support, exclusions and any recurring charges." />
              </label>
              <div className="md:col-span-2 xl:col-span-4">
                <button type="submit" disabled={commerceSaving} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg disabled:opacity-50">
                  {commerceSaving ? 'Saving…' : 'Save draft offer'}
                </button>
              </div>
            </form>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4" data-testid="global-sales-customer-pipeline">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Customer acquisition and order pipeline</h3>
              <p className="text-xs text-slate-500 mt-1">Owner-scoped customer records, approved offers, proposals and fulfilment. No customer outreach or payment is sent from these controls.</p>
            </div>
            <form onSubmit={handleCreateCustomer} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
              <label className="text-xs text-slate-600">Customer / organization
                <input required maxLength={160} value={customerDraft.displayName} onChange={e => setCustomerDraft(v => ({ ...v, displayName: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Email (stored as keyed hash)
                <input required type="email" maxLength={254} value={customerDraft.email} onChange={e => setCustomerDraft(v => ({ ...v, email: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Country code
                <input required pattern="[A-Z]{2}" maxLength={2} value={customerDraft.countryCode} onChange={e => setCustomerDraft(v => ({ ...v, countryCode: e.target.value.toUpperCase() }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs text-slate-600">Contact-record consent reference
                <input required maxLength={256} value={customerDraft.consentReference} onChange={e => setCustomerDraft(v => ({ ...v, consentReference: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <div className="flex items-end"><button type="submit" disabled={commerceSaving} className="w-full px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg disabled:opacity-50">Save customer</button></div>
            </form>
            <p className="text-xs text-slate-500">Customer record consent is not marketing consent. Jerry must not contact a customer unless a separate lawful contact basis and permission are recorded.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-slate-200 pt-4">
              <label className="text-xs text-slate-600">Customer
                <select required value={orderDraft.customerId} onChange={e => setOrderDraft(v => ({ ...v, customerId: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Select customer</option>
                  {commerceCustomers.map(customer => <option key={customer.id} value={customer.id}>{customer.displayName} · {customer.countryCode}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-600">Approved offer
                <select required value={orderDraft.offerId} onChange={e => setOrderDraft(v => ({ ...v, offerId: e.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Select approved offer</option>
                  {commerceOffers.filter(offer => offer.status === 'approved').map(offer => <option key={offer.id} value={offer.id}>{offer.title} · {offer.currency} {(Number(offer.amountMinorUnits) / 100).toFixed(2)}</option>)}
                </select>
              </label>
              <div className="flex items-end"><button type="button" onClick={() => void handleCreateOrder()} disabled={commerceSaving || !orderDraft.customerId || !orderDraft.offerId} className="w-full px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg disabled:opacity-50">Create draft proposal</button></div>
            </div>
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-800">Orders and fulfilment</h4>
              {commerceOrders.length === 0 && <p className="text-xs text-slate-500">No customer orders recorded yet.</p>}
              {commerceOrders.map(order => (
                <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">{order.id}</p>
                    <p className="text-xs text-slate-500">{order.status.replaceAll('_', ' ')} · {order.currency} {(Number(order.amountMinorUnits) / 100).toFixed(2)} · terms {order.termsVersion}</p>
                  </div>
                  {order.status === 'proposal_draft' && <button type="button" disabled={commerceSaving} onClick={() => void handleApproveCommerceOrder(order)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Approve proposal</button>}
                  {order.status === 'proposal_approved' && <button type="button" disabled={commerceSaving} onClick={() => void handleIssueBuyerCheckoutLink(order)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Prepare buyer checkout</button>}
                </article>
              ))}
              {buyerCheckoutPageUrl && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-800">Buyer checkout link · share only with the intended customer</p>
                  <p className="mt-1 break-all text-xs text-slate-600">{buyerCheckoutPageUrl}</p>
                  <button type="button" onClick={() => void handleCopyBuyerCheckoutLink()} className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium">Copy buyer link</button>
                </div>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Owner offer catalog</h3>
            {commerceLoading && <p className="text-xs text-slate-500">Loading owner-scoped offers…</p>}
            {!commerceLoading && commerceOffers.length === 0 && <p className="text-xs text-slate-500">No offers found. Create a draft above.</p>}
            <div className="space-y-3">
              {commerceOffers.map(offer => (
                <article key={offer.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">{offer.title}</h4>
                      <p className="text-xs text-slate-500 mt-1">{offer.brand} · {offer.offerType} · {offer.salesModel} · {offer.eligibleCountries.join(', ')}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{offer.status.replaceAll('_', ' ')}</span>
                  </div>
                  <p className="text-sm font-mono text-slate-800">{offer.currency} {(Number(offer.amountMinorUnits) / 100).toFixed(2)}</p>
                  <div className="flex flex-wrap gap-2">
                    {(offer.status === 'draft' || offer.status === 'pending_owner_approval') && (
                      <button type="button" disabled={commerceSaving} onClick={() => void handleOfferDecision(offer, 'approve')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Approve</button>
                    )}
                    {offer.status === 'approved' && (
                      <button type="button" disabled={commerceSaving} onClick={() => void handleOfferDecision(offer, 'pause')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Pause</button>
                    )}
                    {offer.status === 'paused' && (
                      <button type="button" disabled={commerceSaving} onClick={() => void handleOfferDecision(offer, 'resume')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:opacity-50">Resume for re-approval</button>
                    )}
                    <button type="button" onClick={() => void handleOfferHistory(offer.id)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md">Audit history</button>
                  </div>
                </article>
              ))}
            </div>
            {selectedOfferId && (
              <div className="border-t border-slate-200 pt-4 space-y-2" data-testid="offer-audit-history">
                <h4 className="text-xs font-semibold text-slate-800">Audit history · {selectedOfferId}</h4>
                {offerHistory.length === 0 && <p className="text-xs text-slate-500">No lifecycle events returned.</p>}
                {offerHistory.map(event => <p key={event.id} className="text-xs text-slate-600">{event.type} · {new Date(event.createdAt).toLocaleString()}</p>)}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
