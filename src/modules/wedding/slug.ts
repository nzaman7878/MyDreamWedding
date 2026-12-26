function normalizeSegment(value: string, fallback: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return normalized.length > 0 ? normalized : fallback;
}

export function buildBaseWeddingSlug(
  brideName: string,
  groomName: string,
  weddingDate: string,
): string {
  const bride = normalizeSegment(brideName, "bride");
  const groom = normalizeSegment(groomName, "groom");
  const [year = "2027", month = "01", day = "01"] = weddingDate.split("-");
  return `${bride}-${groom}-${day}${month}${year}`;
}

export function withSlugSuffix(baseSlug: string, suffixNumber: number): string {
  return suffixNumber <= 1 ? baseSlug : `${baseSlug}-${suffixNumber}`;
}
