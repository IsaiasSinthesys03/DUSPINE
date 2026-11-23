import type { NextConfig } from "next";

// Host del proyecto de Supabase (imágenes de Storage), tomado de NEXT_PUBLIC_SUPABASE_URL
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  experimental: {
    proxyTimeout: 30000,
    // Subida de documentos (M2): hasta 10 MB por archivo; el cliente envía lotes de ≤ 40 MB
    serverActions: { bodySizeLimit: "50mb" },
  },
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost }] : [],
  },
};

export default nextConfig;
