import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', '@prisma/adapter-pg', 'exceljs'],
  eslint: { ignoreDuringBuilds: true },
  webpack(config, { isServer }) {
    if (!isServer) config.optimization.concatenateModules = false;
    return config;
  },
};

export default nextConfig;
