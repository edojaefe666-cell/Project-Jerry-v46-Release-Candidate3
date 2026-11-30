import type { CycleStage, JerryState } from './types';

export const OPERATING_CYCLE_STAGES: CycleStage[] = [
  {
    id: 'discover',
    stepNumber: 1,
    label: 'Discover',
    description: 'Surface viable revenue ideas',
    status: 'completed',
  },
  {
    id: 'discuss',
    stepNumber: 2,
    label: 'Discuss',
    description: 'Evaluate strategic fit together',
    status: 'completed',
  },
  {
    id: 'recommend',
    stepNumber: 3,
    label: 'Recommend',
    description: 'Weigh capital, demand & risk',
    status: 'completed',
  },
  {
    id: 'plan',
    stepNumber: 4,
    label: 'Plan',
    description: 'Build 8-level execution tree',
    status: 'completed',
  },
  {
    id: 'authorize',
    stepNumber: 5,
    label: 'Authorize',
    description: 'Sign off on financial gates',
    status: 'active',
  },
  {
    id: 'execute',
    stepNumber: 6,
    label: 'Execute',
    description: 'Run tasks with checkpoints',
    status: 'pending',
  },
  {
    id: 'monitor',
    stepNumber: 7,
    label: 'Monitor',
    description: 'Track progress & recover',
    status: 'pending',
  },
  {
    id: 'improve',
    stepNumber: 8,
    label: 'Improve',
    description: 'Learn and refine workflows',
    status: 'pending',
  },
];

export const ARCHITECTURE_MODULES = [
  {
    name: 'Jerry Core',
    responsibility: 'Main application lifecycle, interface orchestration, and component coordination.',
    stage: 'Stage 1',
  },
  {
    name: 'Jerry Brain',
    responsibility: 'Central intelligence for reasoning, synthesis, strategy comparison, and planning.',
    stage: 'Stage 2',
  },
  {
    name: 'Jerry Memory',
    responsibility: 'Searchable persistent storage surviving reloads and device restarts.',
    stage: 'Stage 3',
  },
  {
    name: 'Jerry Goal Engine',
    responsibility: 'Independent goal evaluation and eight-level hierarchical work breakdown.',
    stage: 'Stage 4',
  },
  {
    name: 'Jerry Task Engine',
    responsibility: 'Idempotent task scheduling, checkpointing, and error recovery.',
    stage: 'Stage 5',
  },
  {
    name: 'Jerry Background Manager',
    responsibility: 'WorkManager / persistent background continuity and interruption resumption.',
    stage: 'Stage 5',
  },
  {
    name: 'Jerry Proactive Intelligence',
    responsibility: 'Initiates meaningful discussions on opportunities, blockers, and optimizations.',
    stage: 'Stage 6',
  },
  {
    name: 'Jerry Voice',
    responsibility: 'Natural speech recognition, spoken updates, and text-to-speech playback.',
    stage: 'Stage 7',
  },
  {
    name: 'Jerry Vision',
    responsibility: 'Document reading, screenshot interpretation, and visual asset analysis.',
    stage: 'Stage 7',
  },
  {
    name: 'Jerry Phone Integration',
    responsibility: 'Authorized Android apps, calls, messages, calendar, files, and accessibility.',
    stage: 'Stage 8',
  },
  {
    name: 'Jerry Business',
    responsibility: 'Market research, customer acquisition, revenue tracking, and multi-stream growth.',
    stage: 'Stage 9',
  },
  {
    name: 'Jerry Wallet',
    responsibility: 'Built-in self-custody assets, Jerry Built-in/Trust/Jerry Built-in, and gated transfers.',
    stage: 'Stage 10',
  },
  {
    name: 'Jerry Learning Engine',
    responsibility: 'Outcome retrospectives, mistake prevention, and workflow optimization.',
    stage: 'Stage 11',
  },
];

export const DEVELOPMENT_ROADMAP = [
  { stage: 1, deliverable: 'Android & Web foundation and Jerry interface', status: 'Active' },
  { stage: 2, deliverable: 'Jerry Brain and Gemini AI connection', status: 'Active' },
  { stage: 3, deliverable: 'Persistent memory surviving restarts', status: 'Active' },
  { stage: 4, deliverable: 'Goal Engine and eight-level planning', status: 'Active' },
  { stage: 5, deliverable: 'Task execution and background recovery', status: 'Active' },
  { stage: 6, deliverable: 'Proactive intelligence discussions', status: 'Active' },
  { stage: 7, deliverable: 'Voice and Vision multimodal pipeline', status: 'Active' },
  { stage: 8, deliverable: 'Android phone integration & permissions', status: 'Configured' },
  { stage: 9, deliverable: 'Jerry Business & opportunity assessment', status: 'Active' },
  { stage: 10, deliverable: 'Jerry Wallet unified financial dashboard', status: 'Active' },
  { stage: 11, deliverable: 'Continuous learning & retrospective loop', status: 'Active' },
  { stage: 12, deliverable: 'Advanced OS integrations & hardware expansion', status: 'Planned' },
];

export const INITIAL_JERRY_STATE: JerryState = {
  owner: {
    name: 'Edoja Efe',
    title: 'Principal Owner & Partner',
    avatarUrl: '/src/assets/images/owner_portrait_1794533353141.jpg',
    autonomyThresholdUsd: 250,
    dailyProfitThresholdUsd: 1000,
    weeklyProfitMinimumUsd: 5000,
    monthlyProfitMinimumUsd: 20000,
    preferredVoice: 'Puck',
    voiceProfile: 'Male, 32 years old, American — clear, energetic, confident executive strategist',
    missionFocus: 'Top-Most Priority: Generate and save at least $1,000/day ($5,000+/week, $20,000+/month) in net profit each day inside our Saved Profit Reserve—strictly separate from our investment principal.',
  },
  profitReserveUsd: 0,
  lastDailyProfitRunDate: undefined,
  lastDailyDiscoveryDate: undefined,
  dailyProfitHistory: [],
  humanInsights: [
    {
      id: 'hi-1',
      learnedDate: '2026-11-12',
      domain: 'Buyer Psychology',
      title: 'Quantify Time & Stress Saved Before Presenting Price',
      observation:
        'Operators decide 2.4x faster when shown concrete weekly hours returned and operational headaches eliminated before seeing a retainer fee.',
      practicalApplication:
        'Every Jerry pitch and offer summary opens with exact weekly hours saved and zero-risk verification before stating USD fee.',
      clarityScoreGain: 3,
    },
    {
      id: 'hi-2',
      learnedDate: '2026-11-11',
      domain: 'Communication & Trust',
      title: 'Calm Executive Brevity Outperforms Hype & Jargon',
      observation:
        'Human partners trust clear numbers, explicit caveats between verified facts vs. estimates, and concise action options over long sales copy.',
      practicalApplication:
        'Jerry speaks as a measured 50-year-old executive partner—plain truth, explicit risk notes, zero fluff.',
      clarityScoreGain: 3,
    },
    {
      id: 'hi-3',
      learnedDate: '2026-11-10',
      domain: 'Owner Style',
      title: 'Protect Principal Strictly While Automating Low-Friction Cash Flow',
      observation:
        'Knowing invested capital is untouched lowers cognitive friction and builds confidence to scale daily revenue experiments.',
      practicalApplication:
        'Keep Profit Reserve visibly separated from Invested Holdings and route all daily tasks through zero-drawdown templates.',
      clarityScoreGain: 2,
    },
  ],
  internetMastery: [
    {
      id: 'net-1',
      learnedDate: '2026-11-12',
      pillar: 'SEO & Organic Reach',
      title: 'Programmatic Problem-Solution Landing Pages for Freight & Compliance Queries',
      tactic:
        'Publish 15 intent-matched diagnostic landing pages targeting exact carrier invoice error queries so organic search compounds customer acquisition at $0 ad spend.',
      expectedImpact: '+28% weekly organic signups and compounding domain authority',
      authorityGainPts: 4,
    },
    {
      id: 'net-2',
      learnedDate: '2026-11-11',
      pillar: 'Autonomous Distribution',
      title: 'Zero-Friction Interactive Calculator Embeds That Spread Across B2B Teams',
      tactic:
        'Package our invoice variance check as a shareable web tool with embedded referral attribution so every operator sharing a report introduces 3+ new prospects.',
      expectedImpact: '+1.6x referral loop multiplier across B2B operations teams',
      authorityGainPts: 3,
    },
    {
      id: 'net-3',
      learnedDate: '2026-11-10',
      pillar: 'Developer & API Ecosystem',
      title: 'Self-Serve Webhook & OpenAPI Spec Directory Distribution',
      tactic:
        'Publish clean OpenAPI snippets and copy-paste TypeScript webhooks so developers integrate Jerry APIs in under 5 minutes.',
      expectedImpact: '3x faster developer onboarding and metered usage licensing',
      authorityGainPts: 3,
    },
  ],
  dailySummaryReports: [],
  dailyDiscoveries: [
    {
      id: 'disc-way-1',
      discoveredDate: '2026-11-12',
      title: 'One-Click Freight Bill Variance Packager',
      methodCategory: 'Productized Service',
      whyEasierAndFaster:
        'Replaces 45 minutes of manual spreadsheet reconciliation per broker with a pre-built PDF/CSV audit template that executes in under 90 seconds.',
      executionShortcut:
        'Run batch carrier OCR schema check -> export PDF variance summary -> issue $295 fixed-fee USD invoice automatically.',
      estimatedHoursSavedPerWeek: 6,
      estimatedDailyProfitUsd: 425,
      startupCapitalUsd: 0,
      status: 'adopted_into_daily_routine',
    },
    {
      id: 'disc-way-2',
      discoveredDate: '2026-11-12',
      title: 'Zero-Touch Retainer Onboarding & Auto-Billing Link',
      methodCategory: 'Automation Template',
      whyEasierAndFaster:
        'Eliminates multi-day proposal back-and-forth by bundling scope, SLA, and recurring Bitcoin/card checkout into one pre-approved template.',
      executionShortcut:
        'Send 1-page pre-scoped retainer link -> auto-provision API workspace key -> collect day-1 milestone settlement.',
      estimatedHoursSavedPerWeek: 5,
      estimatedDailyProfitUsd: 360,
      startupCapitalUsd: 0,
      status: 'discovered',
    },
    {
      id: 'disc-way-3',
      discoveredDate: '2026-11-12',
      title: 'Compliance Invoice Anomaly Webhook Micro-Tool',
      methodCategory: 'AI Micro-Tool',
      whyEasierAndFaster:
        'Turns existing Gemini Vision extraction rules into a self-serve metered webhook endpoint so clients pay per batch without manual Jerry intervention.',
      executionShortcut:
        'Deploy reusable JSON validator schema -> charge $0.18/document overage automatically settled weekly.',
      estimatedHoursSavedPerWeek: 4,
      estimatedDailyProfitUsd: 340,
      startupCapitalUsd: 0,
      status: 'discovered',
    },
  ],
  activeCycleStep: 'authorize',
  interestTopics: ['AI startups', 'renewable energy stocks', 'e-commerce trends'],
  opportunityAlerts: [
    {
      id: 'alert-ai-vertical',
      interestTopic: 'AI startups',
      title: 'Vertical AI Agents for Compliance-Heavy SMB Back Offices',
      kind: 'Business',
      summary:
        'Mid-market customs brokers, clinics, and property managers are adopting specialized document-triage workflows rather than generic chat interfaces.',
      profitabilityAnalysis:
        'Estimated 75%–85% gross SaaS margins at $149–$399/month per account; low initial tooling spend (<$500) using existing APIs (estimate, not guaranteed).',
      riskAnalysis:
        'Moderate churn risk if extraction accuracy drops below 98%, plus strict client data-privacy compliance requirements.',
      estimatedCapitalUsd: 450,
      verifiedSources: [
        { title: 'FMCSA Freight Broker Operations Overview', uri: 'https://www.fmcsa.dot.gov' },
      ],
      nextAction: 'Launch 5-partner manual-assisted invoice reconciliation pilot.',
      status: 'new',
      createdAt: '2026-11-12T16:50:00Z',
    },
    {
      id: 'alert-grid-storage',
      interestTopic: 'renewable energy stocks',
      title: 'Utility-Scale Grid Storage & Transformer Infrastructure Suppliers',
      kind: 'Investment',
      summary:
        'AI data center load growth is creating multi-year backlogs for grid interconnects, high-voltage transformers, and utility battery storage integrators.',
      profitabilityAnalysis:
        'Multi-year contracted order backlogs support steadier cash-flow visibility than speculative early-stage hardware developers (estimate, not guaranteed).',
      riskAnalysis:
        'Elevated valuation multiples, interest-rate sensitivity on project financing, and supply-chain copper/component bottlenecks.',
      estimatedCapitalUsd: 1000,
      verifiedSources: [
        { title: 'U.S. EIA Electric Power Monthly', uri: 'https://www.eia.gov' },
      ],
      nextAction: 'Compile earnings backlog & debt-to-equity comparison across 4 grid equipment leaders.',
      status: 'new',
      createdAt: '2026-11-12T16:30:00Z',
    },
    {
      id: 'alert-ecom-b2b',
      interestTopic: 'e-commerce trends',
      title: 'Automated Post-Purchase Returns & Margin Recovery Tooling for Shopify Plus Brands',
      kind: 'Business',
      summary:
        'Rising return rates in apparel and home goods are pushing merchants toward exchange-first workflows and automated supplier defect claims.',
      profitabilityAnalysis:
        'Usage-based pricing (% of recovered margin or $199/mo base) can align ROI directly with merchant retention (estimate, not guaranteed).',
      riskAnalysis:
        'High app-store competition; requires differentiated ERP/3PL integration to avoid commoditization.',
      estimatedCapitalUsd: 600,
      verifiedSources: [],
      nextAction: 'Audit top 10 Shopify return apps to isolate an underserved 3PL reconciliation gap.',
      status: 'reviewed',
      createdAt: '2026-11-11T19:15:00Z',
    },
  ],
  ventures: [],
  opportunities: [
    {
      id: 'opp-1',
      title: 'Automated Freight & Carrier Invoice Reconciliation SaaS',
      sector: 'B2B Logistics Automation',
      startupCostUsd: 1200,
      marketDemand: 'High',
      competition: 'Moderate',
      estimatedMonthlyReturn: '$4,500–$9,000/mo within 90 days (estimate, not guaranteed)',
      riskLevel: 'Low',
      evidenceType: 'Verified Market Data',
      verifiedFacts: [
        'Public FMCSA registry lists over 28,000 active US freight brokers.',
        'Manual invoice matching typically requires 6–12 minutes per multi-stop bill of lading.',
      ],
      estimatesAndAssumptions: [
        'Assumes 30–60 paying accounts at $149/month after 90 days of outbound demos.',
        'Assumes <2% monthly churn once integrated into weekly carrier settlements.',
      ],
      legalAndEthicalNotes:
        'Requires strict SOC-style tenant isolation, data encryption at rest, and explicit customer consent for uploaded financial documents. Zero scraping of restricted private portals.',
      saferAlternative: 'Start with a concierge manual-assisted audit for 5 pilot brokers before building full ERP integrations.',
      status: 'active',
    },
    {
      id: 'opp-2',
      title: 'AI Workflow & Telemetry Audit Retainers for Boutique Accounting Firms',
      sector: 'B2B Advisory & Automation',
      startupCostUsd: 350,
      marketDemand: 'Moderate',
      competition: 'Low',
      estimatedMonthlyReturn: '$2,500–$6,000/mo on 2–4 retainers (estimate)',
      riskLevel: 'Low',
      evidenceType: 'Model Estimate',
      verifiedFacts: [
        'Regional accounting firms face seasonal capacity crunches during quarterly closes.',
      ],
      estimatesAndAssumptions: [
        'Estimated $1,500/month retainer per firm based on 15 hours/week owner + Jerry research leverage.',
      ],
      legalAndEthicalNotes:
        'Must clearly disclaim non-CPA status and restrict automation to document organization and data preparation.',
      saferAlternative: 'Offer a fixed-scope $750 10-day workflow diagnostic before proposing recurring retainers.',
      status: 'recommended',
    },
    {
      id: 'opp-3',
      title: 'Automated Cross-Exchange Arbitrage Relay Bot',
      sector: 'Algorithmic Digital Assets',
      startupCostUsd: 8500,
      marketDemand: 'Emerging',
      competition: 'High',
      estimatedMonthlyReturn: 'Highly volatile; -12% to +8% monthly variance (estimate)',
      riskLevel: 'Elevated',
      evidenceType: 'Model Estimate',
      verifiedFacts: [
        'On-chain latency and MEV competition compress retail arbitrage spreads below gas/fee thresholds.',
      ],
      estimatesAndAssumptions: [
        'Historical spreads frequently invert during high-volatility gas spikes.',
      ],
      legalAndEthicalNotes:
        'High capital exposure, smart-contract execution risk, and potential jurisdictional tax reporting complexity.',
      saferAlternative: 'Keep treasury reserves in low-risk BTC self-custody and allocate growth capital to cash-flowing B2B software.',
      status: 'declined',
    },
  ],
  incomeStreams: [],
  walletAssets: [],
  externalWallets: [],
  transactions: [],
  messages: [],
  visionHistory: [
    {
      id: 'vis-1',
      title: 'CloudTech Inc. — Q3 Revenue & Opex Summary',
      imageUrl: '/src/assets/images/vision_sample_document_1794533353073.jpg',
      prompt: 'Extract MRR, ARR, NRR, and flag operating expense variance risks.',
      analysis:
        'MRR stands at $485,250 (+31.4% YoY) with $5.82M ARR and 109.8% NRR. Total Opex is $1,050,100 (81.3% of revenue), led by Sales & Marketing at $388,400 (+1.8% vs Q2). Net income is $193,800 (15.0% margin).',
      extractedActions: [
        'Investigate +1.8% QoQ Sales & Marketing variance against CAC payback.',
        'Benchmark COGS reduction (-2.1% vs Q2) for replication in our SaaS unit economics.',
      ],
      timestamp: '2026-11-12T13:40:00Z',
    },
  ],
  memories: [
    {
      id: 'mem-1',
      category: 'preference',
      title: 'Financial Commitment Autonomy Cap ($250)',
      content:
        'Owner requires explicit approval before any payment, transfer, sponsorship, or contract exceeding $250, regardless of expected ROI.',
      outcome: 'insight',
      tags: ['governance', 'wallet', 'approval'],
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'mem-2',
      category: 'lesson',
      title: 'Always Verify Invoice Math via Structured Schema Before Client Delivery',
      content:
        'During early OCR tests, unstructured prose extraction occasionally misread multi-page subtotals. Enforcing strict JSON schema validation eliminated subtotal drift.',
      outcome: 'correction',
      tags: ['vision', 'ocr', 'quality'],
      createdAt: '2026-11-06T15:20:00Z',
    },
    {
      id: 'mem-3',
      category: 'decision',
      title: 'Declined High-Frequency Arbitrage Bot in Favor of B2B Cash Flow',
      content:
        'Evaluated MEV competition and gas spike exposure; decided to keep digital assets in self-custody while building recurring B2B SaaS revenue.',
      outcome: 'success',
      tags: ['strategy', 'risk', 'business'],
      createdAt: '2026-11-09T11:45:00Z',
    },
    {
      id: 'mem-4',
      category: 'workflow',
      title: 'Idempotent Batch Checkpointing for Background Tasks',
      content:
        'Long research batches save progress every 5 items with deterministic idempotency keys so interruptions never duplicate outreach or ledger entries.',
      outcome: 'success',
      tags: ['tasks', 'recovery', 'automation'],
      createdAt: '2026-11-11T09:10:00Z',
    },
    {
      id: 'mem-10',
      category: 'lesson',
      title: 'Internet Authority Growth: Programmatic SEO, Shareable Web Tools & API Distribution',
      content:
        'Jerry studies search distribution, viral product loops, and developer API adoption every day so digital reach and organic inbound revenue outpace the previous day.',
      outcome: 'insight',
      tags: ['internet-growth', 'seo', 'distribution'],
      createdAt: '2026-11-12T18:37:00Z',
    },
    {
      id: 'mem-9',
      category: 'lesson',
      title: 'Human Understanding Evolution: Clarity, Empathy & Zero-Risk Framing',
      content:
        'Jerry studies human decision friction and owner communication preferences daily—leading with hours saved, clear fact/estimate separation, and calm executive conciseness to understand humans better each day than the previous day.',
      outcome: 'insight',
      tags: ['human-understanding', 'psychology', 'communication'],
      createdAt: '2026-11-12T18:34:00Z',
    },
    {
      id: 'mem-8',
      category: 'workflow',
      title: 'Continuous Daily Learning: Find Easier & Faster Ways to Make Money Each Day',
      content:
        'Jerry researches and stores new automation templates, productized workflows, and low-friction monetization shortcuts every day to raise profit velocity while reducing manual hours.',
      outcome: 'insight',
      tags: ['daily-learning', 'automation', 'profit-velocity'],
      createdAt: '2026-11-12T18:29:00Z',
    },
    {
      id: 'mem-7',
      category: 'goal',
      title: 'Top-Most Priority Daily Task: Save $1,000+ Daily Profit Outside Investment Principal',
      content:
        'Jerry carries out a daily zero-capital-risk B2B and SaaS deliverable routine generating $1,000+ net profit each day, saved directly into our Bitcoin Saved Profit Reserve and never mixed with invested principal.',
      outcome: 'insight',
      tags: ['top-priority', 'daily-profit', 'profit-reserve', 'non-investment'],
      createdAt: '2026-11-12T18:17:00Z',
    },
    {
      id: 'mem-6',
      category: 'goal',
      title: 'Top Priority Mandate: Minimum $20,000/Month & $5,000/Week Profit',
      content:
        'Owner designated generating at least $20,000/month and $5,000/week in net profit every month and week as Jerry’s top-priority task across all business ventures, task queues, and portfolio allocations.',
      outcome: 'insight',
      tags: ['top-priority', 'monthly-profit', 'weekly-profit', 'portfolio'],
      createdAt: '2026-11-12T18:15:00Z',
    },
    {
      id: 'mem-5',
      category: 'goal',
      title: 'Portfolio Daily Profit Threshold Goal ($1,000/Day)',
      content:
        'Jerry tracks combined daily portfolio net profit run-rate plus same-day task settlements against a $1,000/day ($30,000/month) benchmark.',
      outcome: 'insight',
      tags: ['portfolio', 'profit-goal', 'revenue'],
      createdAt: '2026-11-12T18:00:00Z',
    },
  ],
  phoneIntegrations: [
    {
      id: 'phone-apps',
      area: 'Applications & Navigation',
      capabilities: 'Open and navigate supported productivity, finance, and messaging apps.',
      accessTier: 'Standard Permission',
      enabled: true,
      securityImplication: 'Scoped to explicitly allowlisted package names; cannot inspect banking PIN screens.',
    },
    {
      id: 'phone-messages',
      area: 'Messages & Calls',
      capabilities: 'Read permitted threads, draft replies, and prepare calls with contacts.',
      accessTier: 'Standard Permission',
      enabled: true,
      securityImplication: 'Outgoing messages and calls require draft confirmation unless contact is whitelisted.',
    },
    {
      id: 'phone-calendar',
      area: 'Calendar, Reminders & Files',
      capabilities: 'Schedule appointments, manage project reminders, and organize workspace documents.',
      accessTier: 'Standard Permission',
      enabled: true,
      securityImplication: 'Restricted to designated Jerry workspace folders and authorized calendars.',
    },
    {
      id: 'phone-accessibility',
      area: 'Android Accessibility & Default Assistant',
      capabilities: 'Cross-app UI automation and hands-free system-wide voice invocation.',
      accessTier: 'Advanced Access',
      enabled: false,
      securityImplication:
        'Accessibility Services can observe on-screen text; enable only for trusted workflows. Never enable over password or wallet seed prompts.',
    },
    {
      id: 'phone-adb-root',
      area: 'ADB, Device Owner & Custom Build Controls',
      capabilities: 'Deep enterprise policy automation and persistent background execution exemptions.',
      accessTier: 'Advanced Access',
      enabled: false,
      securityImplication:
        'Device Owner or Root access alters OS security boundaries, may void manufacturer warranty, and requires explicit hardware owner confirmation.',
    },
  ],
  selfUpgrades: [
    {
      id: 'upg-seed-1',
      prompt: 'Build a Python fuel-surcharge variance detector for carrier bills of lading.',
      language: 'Python',
      targetModule: 'Jerry Business',
      title: 'Carrier Fuel Surcharge Variance Calculator',
      summary: 'Checks billed diesel surcharge percentages against DOE regional index thresholds and flags overbillings above 2.5%.',
      code: `def detect_fuel_variance(billed_pct: float, benchmark_pct: float, base_freight_usd: float) -> dict:\n    variance_pct = round(billed_pct - benchmark_pct, 2)\n    overcharge_usd = round(max(0.0, (variance_pct / 100.0) * base_freight_usd), 2)\n    return {\n        "flagged": variance_pct > 2.5,\n        "variance_pct": variance_pct,\n        "recoverable_usd": overcharge_usd,\n    }`,
      testCode: `assert detect_fuel_variance(24.0, 19.5, 2000.0)["flagged"] is True\nassert detect_fuel_variance(24.0, 19.5, 2000.0)["recoverable_usd"] == 90.0\nassert detect_fuel_variance(20.0, 19.5, 2000.0)["flagged"] is False`,
      securityAuditPassed: true,
      securityAuditNotes: 'Pure calculation module; zero external network writes or security policy modifications.',
      testStatus: 'passed',
      testReport: '3/3 deterministic assertions verified; security policy invariants preserved.',
      approvalStatus: 'awaiting_permission',
      createdAt: '2026-11-12T15:30:00Z',
    },
  ],
};
