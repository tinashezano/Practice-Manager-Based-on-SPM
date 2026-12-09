import type { NextConfig } from "next";

// Security headers for every response. Pages that firms embed on their own
// website (the enquiry form) may be framed; everything else may not, so the
// app can't be loaded inside someone else's page to trick a click.
const base = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Client document uploads go through server actions (15 MB per file, several at once).
    serverActions: { bodySizeLimit: "50mb" },
  },
  async headers() {
    return [
      { source: "/((?!enquiry).*)", headers: [...base, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
      { source: "/enquiry/:path*", headers: base },
      { source: "/enquiry", headers: base },
    ];
  },
};

export default nextConfig;
