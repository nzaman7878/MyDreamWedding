export interface ParsedYouTubeVideo {
  videoId: string;
  watchUrl: string;
  embedUrl: string;
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const STANDARD_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const NOCOOKIE_HOSTS = new Set(["youtube-nocookie.com", "www.youtube-nocookie.com"]);

/**
 * Strictly validates and extracts a YouTube video ID from supported URL forms.
 * Rejects lookalike hosts (e.g. youtube.com.evil.example, evil-youtube.com),
 * non-http(s) schemes, and URLs containing embedded credentials.
 */
export function parseYouTubeUrl(input: string): ParsedYouTubeVideo | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500 || !URL.canParse(trimmed)) {
    return null;
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);
  let candidateId: string | null = null;

  if (host === "youtu.be") {
    if (segments.length === 1) {
      candidateId = segments[0] ?? null;
    }
  } else if (STANDARD_HOSTS.has(host)) {
    if (segments.length === 1 && segments[0] === "watch") {
      candidateId = parsed.searchParams.get("v");
    } else if (
      segments.length === 2 &&
      (segments[0] === "live" || segments[0] === "embed" || segments[0] === "shorts")
    ) {
      candidateId = segments[1] ?? null;
    }
  } else if (NOCOOKIE_HOSTS.has(host)) {
    if (segments.length === 2 && segments[0] === "embed") {
      candidateId = segments[1] ?? null;
    }
  } else {
    return null;
  }

  if (!candidateId || !VIDEO_ID_PATTERN.test(candidateId)) {
    return null;
  }

  return {
    videoId: candidateId,
    watchUrl: `https://www.youtube.com/watch?v=${candidateId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${candidateId}?rel=0`,
  };
}
