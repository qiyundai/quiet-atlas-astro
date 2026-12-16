import type { APIRoute } from 'astro';
import { Resend } from 'resend';

export const prerender = false;

type MailEnvironment = {
  RESEND_API_KEY?: string;
  CONTACT_TO_EMAIL?: string;
  RESEND_FROM_EMAIL?: string;
  RESEND_FROM_NAME?: string;
};

export const POST: APIRoute = async ({ request, locals }) => {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.includes('multipart/form-data') && !contentType.includes('application/x-www-form-urlencoded')) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid content type' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  let name: string;
  let email: string;
  let project: string;

  try {
    const formData = await request.formData();
    name = (formData.get('name') as string)?.trim() ?? '';
    email = (formData.get('email') as string)?.trim() ?? '';
    project = (formData.get('project') as string)?.trim() ?? '';
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid form data' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (!name || !email) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Name and email are required' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const { runtime } = locals as Partial<import('@astrojs/cloudflare').AdvancedRuntime<MailEnvironment>>;
  const env = runtime?.env;
  const key = env?.RESEND_API_KEY || import.meta.env.RESEND_API_KEY;
  if (!key) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Email delivery is unavailable here. Please email qiyund@quietatlas.io directly.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const resend = new Resend(key);
  const toEmail = env?.CONTACT_TO_EMAIL ?? import.meta.env.CONTACT_TO_EMAIL ?? 'hello@quietatlas.io';
  const fromEmail = env?.RESEND_FROM_EMAIL ?? import.meta.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev';
  const fromName = env?.RESEND_FROM_NAME ?? import.meta.env.RESEND_FROM_NAME ?? 'Quiet Atlas Contact';

  const { data, error } = await resend.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: [toEmail],
    replyTo: email,
    subject: `Contact form: ${name}`,
    html: `
      <p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>
      <p><strong>Message:</strong></p>
      <p>${escapeHtml(project || '(No message provided)').replace(/\n/g, '<br>')}</p>
    `,
  });

  if (error) {
    console.error('Resend error:', error);
    return new Response(
      JSON.stringify({ ok: false, error: 'Failed to send message. Please try again or email us directly.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return new Response(
    JSON.stringify({ ok: true, id: data?.id }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
