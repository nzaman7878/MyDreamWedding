import type { NextConfig } from "next";

const PRIVATE_TOKEN_HEADERS = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

function getAllowedDevOrigins(): string[] | undefined {
  const appUrl = process.env.APP_URL;
  if (!appUrl || !URL.canParse(appUrl)) return undefined;
  const { hostname } = new URL(appUrl);
  if (hostname === "localhost" || hostname === "127.0.0.1") return undefined;
  return [hostname];
}

const allowedDevOrigins = getAllowedDevOrigins();

const nextConfig: NextConfig = {
  ...(allowedDevOrigins ? { allowedDevOrigins } : {}),
  async headers() {
    return [
      {
        source: "/invite/:path*",
        headers: PRIVATE_TOKEN_HEADERS,
      },
      {
        source: "/api/public/invitations/:path*",
        headers: PRIVATE_TOKEN_HEADERS,
      },
      {
        source: "/member-invite",
        headers: PRIVATE_TOKEN_HEADERS,
      },
      {
        source: "/gallery/:path*",
        headers: PRIVATE_TOKEN_HEADERS,
      },
      {
        source: "/api/public/gallery/:path*",
        headers: PRIVATE_TOKEN_HEADERS,
      },
    ];
  },
};

export default nextConfig;
