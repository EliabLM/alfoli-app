import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', '@prisma/adapter-pg'],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
