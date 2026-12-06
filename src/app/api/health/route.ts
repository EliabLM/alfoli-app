import { NextResponse } from 'next/server';
import { getDb } from '@/server/db';
import { checkHealth, pingDatabase } from '@/server/health';

// Always evaluated at request time: a cached answer would hide a dead database.
export const dynamic = 'force-dynamic';

/** Health check for Coolify, Traefik and the daily ops check. 200 if the database answers, 503 if not. */
export async function GET() {
  const health = await checkHealth(() => pingDatabase(getDb()));
  return NextResponse.json(health, { status: health.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
