export default {
  // Allow the API to return its own 180s timeout and accept two 5 MiB
  // reference photos with Base64 encoding overhead.
  experimental: { proxyTimeout: 190000, proxyClientMaxBodySize: "14mb" },
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:3100/api/:path*",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
