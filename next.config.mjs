/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  eslint: {
    // Warning: This allows production builds to successfully complete
    // even if your project has ESLint errors.
    ignoreDuringBuilds: true,
  },
  compress: true,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  compiler: {
    // Strip console.log/info/debug in production but keep console.error / .warn for diagnostics.
    removeConsole: { exclude: ['error', 'warn'] },
  },
  experimental: {
    optimizePackageImports: ['framer-motion'],
  },
  // /estatez is the Signature Estatez site: a static export copied into
  // public/estatez (built from the separate villa-scroll project). Next serves
  // public files as-is but not directory index pages, so map the folder to it.
  async rewrites() {
    return [
      { source: '/estatez', destination: '/estatez/index.html' },
      { source: '/estatez/', destination: '/estatez/index.html' },
      // DSA exam revision: one self-contained page in public/aimaan.
      { source: '/aimaan/revision', destination: '/aimaan/revision.html' },
      // LPP exam study kit: one self-contained page in public/aimaan.
      { source: '/aimaan/lpp', destination: '/aimaan/lpp.html' },
      // DSA Lab (C++ practical) revision: one self-contained page in public/aimaan.
      { source: '/aimaan/dsalab', destination: '/aimaan/dsalab.html' },
      // DBMS Lab experiments 9 to 12 (MySQL), taught from zero: one self-contained page in public/aimaan.
      { source: '/aimaan/dbms', destination: '/aimaan/dbms.html' },
    ];
  },
  async headers() {
    return [
      {
        // Frame and media URLs carry ?v= content stamps; _next files are hashed.
        source: '/estatez/:dir(frames|media|_next)/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  // Disable webpack's filesystem cache in dev. The project lives on OneDrive,
  // whose sync activity intermittently locks/relocates files in `.next/cache`,
  // which corrupts webpack's chunk map and causes random "Cannot find module
  // './XXX.js'" or 404'd static asset errors. Using memory-only cache avoids
  // this entirely. Trade-off: cold dev starts are slightly slower (no warm
  // cache between sessions), but hot reloads during a session stay fast and
  // — most importantly — never desync.
  webpack: (config, { dev }) => {
    if (dev) {
      config.cache = { type: "memory" };
      config.watchOptions = {
        ...(config.watchOptions || {}),
        // Poll the filesystem instead of relying on inotify-style events.
        // OneDrive's syncer can swallow change events; polling is reliable.
        poll: 1000,
        aggregateTimeout: 300,
        ignored: ["**/node_modules", "**/.next", "**/.git"],
      };
    }
    return config;
  },
};

export default nextConfig;