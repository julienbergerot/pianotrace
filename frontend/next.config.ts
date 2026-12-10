import type { NextConfig } from "next";

// Le navigateur n'appelle jamais le backend directement : /api/* est relayé par Next.
// -> même domaine que le site (cookie de session « premier parti », pas de CORS),
//    et l'adresse du backend (tunnel vers le PC) n'est lue qu'ici, côté serveur.
const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:8000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
};

export default nextConfig;
