export function checkAndNotifyGmpQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
        ? JSON.stringify(err)
        : String(err);
  const upper = text.toUpperCase();

  // Never trigger on empty search results or unavailable route for a remote coordinate
  if (
    upper.includes('ZERO_RESULTS') ||
    upper.includes('NOT_FOUND') ||
    upper.includes('NO ROUTE FOUND')
  ) {
    return false;
  }

  const isQuota =
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    upper.includes('QUOTA') ||
    /\b429\b/.test(upper);

  if (isQuota && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  return isQuota;
}
