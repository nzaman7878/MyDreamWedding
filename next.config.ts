import type { NextConfig } from "next";

const PRIVATE_TOKEN_HEADERS = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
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
    ];
  },
};

export default nextConfig;
