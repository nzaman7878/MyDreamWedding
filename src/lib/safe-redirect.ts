export function getSafeNextPath(
  value: string | string[] | null | undefined,
  fallback: string,
): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "string") return fallback;

  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function buildAuthHref(basePath: "/login" | "/signup", nextPath?: string | null): string {
  if (!nextPath) return basePath;
  const safe = getSafeNextPath(nextPath, "");
  if (!safe) return basePath;
  return `${basePath}?next=${encodeURIComponent(safe)}`;
}
