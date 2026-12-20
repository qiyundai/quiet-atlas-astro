import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = () => new Response(null, {
  status: 302,
  headers: {
    Location: 'https://discord.gg/qVGfQSsRHy',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  },
});
