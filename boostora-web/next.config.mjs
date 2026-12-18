const isProd = process.env.NODE_ENV === "production";
const apiOrigin = "";\nconst apiProxyTarget = process.env.BOOSTORA_API_ORIGIN ?? process.env.NEXT_PUBLIC_API_URL;

// Content-Security-Policy: the page may load code, styles and fonts only from itself, talk only to itself and the Boostora API,
// and cannot be put in a frame on another site. 'unsafe-inline' for scripts/styles is needed by Next.js without a per-request nonce;
// 'unsafe-eval' is added only in development (hot reload).
const csp = [
  "default-src 'self'",
  `script-src 'self' https://challenges.cloudflare.com 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin} https://challenges.cloudflare.com${isProd ? "" : " ws: http://localhost:*"}`.trim(),
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {\n    if (!apiProxyTarget) return [];\n    return [{ source: "/api/:path*", destination: `${apiProxyTarget.replace(/\\/$/, "")}/api/:path*` }];\n  },\n  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker file must always be re-checked so an updated worker (or a removal) reaches devices promptly.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};
export default nextConfig;
