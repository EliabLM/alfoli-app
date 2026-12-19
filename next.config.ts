import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', '@prisma/adapter-pg', 'exceljs'],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
