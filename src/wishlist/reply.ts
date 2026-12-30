import { consentText, contactUrl, mailingAddress, senderName, wishlistUrl } from './config.ts';

const privacy = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

export function page(status: number, title: string, message: string, button?: string) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} | Quiet Atlas</title>
    <style>
      body{margin:0;background:#faf9f3;color:#142f36;font:1.12rem/1.55 system-ui,sans-serif}
      main{max-width:34rem;margin:10vh auto;padding:0 6vw}
      h1{font:normal clamp(2.35rem,6vw,3.5rem)/1.06 Georgia,serif;letter-spacing:-.04em}
      a{color:inherit}strong{color:#b84124}button{font:inherit;color:#faf9f3;background:#142f36;border:0;
        border-radius:40px;padding:13px 23px;cursor:pointer}footer{margin-top:3rem;font-size:.9rem}
    </style></head><body><main>
    <strong>Trashy StrYEET · Quiet Atlas</strong><h1>${title}</h1>
    <p>${message}</p>
    ${button ? `<form method="post"><button type="submit">${button}</button></form>` : ''}
    <p><a href="${wishlistUrl}">Back to Trashy StrYEET</a></p>
    <footer>${senderName}<br>${mailingAddress}<br><a href="${contactUrl}">Contact us</a> · Unsubscribe at any time.</footer>
    </main></body></html>`, {status, headers:{...privacy, 'Content-Type':'text/html; charset=utf-8'}});
}

export function result(request: Request, status: number, message: string) {
  const ok = status === 200;
  return request.headers.get('accept')?.includes('application/json')
    ? Response.json({ok, message}, {status, headers:privacy})
    : page(status, ok ? 'Check your inbox' : 'We couldn’t process your signup', message);
}

export const confirmPage = () => page(200, 'Join the wishlist?', consentText, 'Confirm my email');
export const stopPage = () => page(200, 'Leave the wishlist?', 'You’ll stop receiving emails about the Trashy StrYEET demo and release.', 'Unsubscribe');
