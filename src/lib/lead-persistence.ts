export interface PersistedLead {
  updatedAt?: string;
}

export function mergeLeadMaps<T extends PersistedLead>(
  remote: Record<string, T>,
  cached: Record<string, T>
): Record<string, T> {
  const merged = { ...remote };

  for (const [id, cachedLead] of Object.entries(cached)) {
    const remoteLead = remote[id];
    if (!remoteLead) continue;

    const cachedUpdatedAt = Date.parse(cachedLead.updatedAt || '');
    const remoteUpdatedAt = Date.parse(remoteLead.updatedAt || '');
    if (cachedUpdatedAt > remoteUpdatedAt) {
      merged[id] = cachedLead;
    }
  }

  return merged;
}
