import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import type { NextConfig } from 'next';

// Produksi: ekspor statis (folder out/), di-host sebagai static site Render "2m-pos-web".
// /api/* diteruskan oleh static site ke https://2msembako.id/pos-api/*, dan header keamanan
// diatur di render.yaml (pengganti rewrites() dan headers() di versi asli).
// Dev (next dev): /api/* diteruskan ke backend NestJS lokal, jadi cookie sesi tetap satu domain.
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export default function config(phase: string): NextConfig {
  const base: NextConfig = {
    trailingSlash: true,
    images: { unoptimized: true },
    poweredByHeader: false,
  };
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return { ...base, async rewrites() { return [{ source: '/api/:path*', destination: `${API}/api/:path*` }]; } };
  }
  return { ...base, output: 'export' };
}
