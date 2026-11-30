import type { EngineeringControlPlane, AgentRole, EngineeringWorkItem } from './engineeringControlPlane.ts';
import type { EngineeringWorkBreakdown } from './multidisciplinaryIntelligence.ts';

export interface MaterializedEngineeringPlan {
  items: Array<{ key: string; workItem: EngineeringWorkItem; dependsOnKeys: string[] }>;
  createdCount: number;
}

/** Persists proposed work only; it never starts agents or executes tasks. */
export function materializeEngineeringWorkBreakdown(
  controlPlane: EngineeringControlPlane,
  projectId: string,
  breakdown: EngineeringWorkBreakdown,
): MaterializedEngineeringPlan {
  const known = new Set(breakdown.items.map(item => item.key));
  if (known.size !== breakdown.items.length) throw new Error('Work breakdown keys must be unique.');
  const byKey = new Map(breakdown.items.map(item => [item.key, item]));
  for (const item of breakdown.items) {
    if (item.dependsOn.some(key => !known.has(key))) throw new Error(`Unknown dependency in work item: ${item.key}`);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string): void => {
    if (visiting.has(key)) throw new Error('Work breakdown dependencies contain a cycle.');
    if (visited.has(key)) return;
    visiting.add(key);
    for (const dependency of byKey.get(key)!.dependsOn) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  };
  for (const item of breakdown.items) visit(item.key);
  const roleMap: Record<string, AgentRole> = {
    research: 'research', architect: 'architect', product: 'product', backend: 'backend',
    frontend: 'frontend', mobile: 'mobile', ai: 'ai', database: 'database',
    security: 'security', qa: 'qa', devops: 'devops', documentation: 'documentation',
  };
  const created = new Map<string, EngineeringWorkItem>();
  for (const item of breakdown.items) {
    const role = roleMap[item.specialistRole];
    if (!role) throw new Error(`Unsupported specialist role: ${item.specialistRole}`);
    created.set(item.key, controlPlane.createWorkItem(projectId, {
      title: item.title, description: item.description, agentRole: role,
      approvalRequired: item.approvalRequired,
    }));
  }
  for (const item of breakdown.items) {
    const workItem = created.get(item.key)!;
    controlPlane.setWorkDependencies(workItem.id, item.dependsOn.map(key => created.get(key)!.id));
  }
  return {
    items: breakdown.items.map(item => ({
      key: item.key, workItem: created.get(item.key)!, dependsOnKeys: [...item.dependsOn],
    })),
    createdCount: created.size,
  };
}
