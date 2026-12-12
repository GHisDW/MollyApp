import type { ModelInfo, ProviderConfigRecord } from '@molly/shared';

export interface RouteRequest {
  preferredModelId?: string | null;
  preferredConfigId?: string | null;
  requiresTools: boolean;
  requiresCoding: boolean;
  estimatedContextTokens?: number;
  allowPaidFallback: boolean;
}

export interface RouteResult {
  model: ModelInfo;
  config: ProviderConfigRecord;
  isFallback: boolean;
  fallbackReason?: string;
}

export class ModelRouter {
  private readonly cooldownUntil = new Map<string, number>();

  public markRateLimited(configId: string, cooldownMs = 60_000): void {
    this.cooldownUntil.set(configId, Date.now() + cooldownMs);
  }

  public isCoolingDown(configId: string): boolean {
    const until = this.cooldownUntil.get(configId);
    if (!until) return false;
    if (Date.now() >= until) {
      this.cooldownUntil.delete(configId);
      return false;
    }
    return true;
  }

  public selectModel(
    models: ModelInfo[],
    configs: ProviderConfigRecord[],
    req: RouteRequest,
  ): RouteResult | null {
    const validConfigs = new Map(
      configs
        .filter((c) => c.enabled && c.validationStatus !== 'invalid' && c.validationStatus !== 'expired' && !this.isCoolingDown(c.id))
        .map((c) => [c.id, c]),
    );

    const eligible = models.filter((m) => {
      if (!m.enabled || m.availabilityStatus === 'unavailable' || m.availabilityStatus === 'deprecated') return false;
      const cfg = validConfigs.get(m.configId);
      if (!cfg) return false;
      if (req.requiresTools && m.toolCalling === 'unsupported') return false;
      if (req.estimatedContextTokens && m.contextWindow && m.contextWindow < req.estimatedContextTokens) return false;
      return true;
    });

    if (eligible.length === 0) return null;

    // 1. Check exact preferred model
    if (req.preferredModelId) {
      const exact = eligible.find(
        (m) =>
          (m.id === req.preferredModelId || m.modelId === req.preferredModelId) &&
          (!req.preferredConfigId || m.configId === req.preferredConfigId),
      );
      if (exact) {
        return { model: exact, config: validConfigs.get(exact.configId)!, isFallback: false };
      }
    }

    // 2. Fallback selection: respect allowPaidFallback!
    const fallbackPool = req.allowPaidFallback
      ? eligible
      : eligible.filter((m) => m.freeTierEligibility !== 'paid_only');

    const pool = fallbackPool.length > 0 ? fallbackPool : [];
    if (pool.length === 0) return null;

    const scored = [...pool].sort((a, b) => this.scoreModel(b, req) - this.scoreModel(a, req));
    const chosen = scored[0]!;
    const reason = req.preferredModelId
      ? `Preferred model "${req.preferredModelId}" unavailable or rate-limited; routed to ${chosen.name} (${chosen.providerId}).`
      : undefined;

    return {
      model: chosen,
      config: validConfigs.get(chosen.configId)!,
      isFallback: Boolean(req.preferredModelId),
      fallbackReason: reason,
    };
  }

  private scoreModel(m: ModelInfo, req: RouteRequest): number {
    let score = 0;
    if (m.favorite) score += 40;
    if (req.requiresTools && m.toolCalling === 'verified') score += 25;
    if (req.requiresCoding && m.codingCapability === 'strong_coding') score += 20;
    if (m.freeTierEligibility === 'free_tier') score += 15;
    if (m.contextWindow && m.contextWindow >= 100_000) score += 10;
    return score;
  }
}
