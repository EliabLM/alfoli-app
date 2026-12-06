import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // pg and the Prisma adapter run on the server only; keep them out of the bundle.
  serverExternalPackages: ['pg', '@prisma/adapter-pg'],
};

export default nextConfig;
