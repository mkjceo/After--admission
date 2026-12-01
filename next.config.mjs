/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        // Baseline hardening headers for every route, including /widget/*.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // The owner-facing app should never be framed by another site. The
        // public widget is deliberately excluded - see /widget/[slug], which
        // is meant to be embedded on a business's own website.
        source: "/dashboard/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/login",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/signup",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/forgot-password",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/reset-password",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/onboarding/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
    ];
  },
};

export default nextConfig;
