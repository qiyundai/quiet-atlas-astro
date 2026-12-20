import type { APIRoute } from 'astro';

export function discordInvite(code: string): APIRoute {
  return () => new Response(null, {
    status: 302,
    headers: {
      Location: `https://discord.gg/${code}`,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
