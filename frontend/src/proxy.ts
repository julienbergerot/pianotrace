import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Le backend est exposé par un tunnel ngrok gratuit. Sans cet en-tête, ngrok répond
// aux requêtes venant d'un navigateur par une page d'avertissement HTML au lieu de
// relayer la réponse de l'API. Les appels /api/* sont relayés par Next (next.config.ts) :
// on ajoute l'en-tête ici, avant le rewrite.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("ngrok-skip-browser-warning", "1");
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: "/api/:path*",
};
