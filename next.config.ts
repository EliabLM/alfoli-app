import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // pg and the Prisma adapter run on the server only; keep them out of the bundle.
  serverExternalPackages: ['pg', '@prisma/adapter-pg'],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
