import type { ModelTask } from './modelRouter';

/**
 * Lightweight deterministic intent routing for the executive chat surface.
 * This selects a model capability class; it never grants execution authority.
 */
export function inferBrainTask(message: string): ModelTask {
  const text = message.trim().toLowerCase();
  if (!text) return 'chat';

  // Explicit implementation/debugging intent takes precedence over domain labels.
  const coding = /\b(debug|fix\b.{0,48}\b(?:bug|error|crash)|implement|refactor|write (?:code|a function|a class|a script|a component)|typescript|javascript|kotlin|sql migration|unit test|compile|build (?:an? )?(?:app|android app|software|feature|api))\b/;
  if (coding.test(text)) return 'coding';

  const digitalGrowthPlanning = /\b(seo|search engine optimization|social media|digital marketing|organic traffic|growth engine|content marketing|website ranking|google ranking|keyword strategy|content calendar)\b/;
  if (digitalGrowthPlanning.test(text)) return 'planning';

  const projectDelivery = /\b(project status|project progress|task tracking|track tasks|backlog|sprint planning|blocked tasks|delivery status|workstream|project roadmap|project milestone)\b/;
  if (projectDelivery.test(text)) return 'planning';

  const planning = /\b(plan|planning|roadmap|milestone|strategy|prioriti[sz]e|timeline|execution steps|break (?:this|it) down|goal setting|business plan|start (?:a )?business|grow (?:my |the )?business|launch (?:a )?business|sales strategy|marketing strategy)\b/;
  if (planning.test(text)) return 'planning';

  const businessResearch = /\b(business idea|business opportunit(?:y|ies)|business model|customer segment|customer acquisition|go-to-market|market entry|market demand|startup idea|side hustle|new revenue stream|competitor)\b/;
  if (businessResearch.test(text)) return 'research';

  const sensitiveAnalysis = /\b(security audit|security review|privacy review|vulnerability|threat model|incident analysis|authentication review|authorization review|authentication and authorization vulnerabilities|cash flow analysis|financial analysis|profitability analysis|investment risk analysis|expense analysis|revenue analysis|budget analysis)\b/;
  if (sensitiveAnalysis.test(text)) return 'research';

  const research = /\b(research|investigate|compare|competitor|market size|market demand|find evidence|sources|latest|benchmark|due diligence|analyse|analyze)\b/;
  if (research.test(text)) return 'research';

  return 'chat';
}
