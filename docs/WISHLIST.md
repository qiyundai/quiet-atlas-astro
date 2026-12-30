# Trashy StrYEET wishlist

[Public signup](https://quietatlas.io/games/trashy-stryeet/#wishlist) requests consent for two announcements, the public demo and the full release. Each new subscriber must confirm by email. Sending either announcement is a separate manual action. Keep this list separate from general studio mail.

## Production

The Pages production deployment uses the D1 binding `TRASHY_WISHLIST` for `quiet-atlas-trashy-wishlist`. On a fresh database, apply `db/wishlist.sql`. Set the Pages secret `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` at quietatlas.io. Keep credentials and subscriber data out of source control, logs and previews. The form accepts the production site and its www alias. Do not attach the live database to preview builds.

`src/wishlist/config.ts` holds the sender name, mailing address, contact URL, consent and game link. Consent text and timestamps are saved with the signup. The verification link expires after 48 hours. A new request can replace it after 15 minutes. The next signup clears expired pending rows. GET only displays a question, POST confirms or removes the subscription. Unsubscribing removes the email immediately.

Use Node 24 in the website root for the offline checks.

```sh
node --test scripts/wishlist.test.mjs scripts/wishlist-notify.test.mjs
npm run build
```

## At each launch

1. Verify that anyone can actually play from the destination in a signed-out browser. Update the game page and signup language for the remaining milestone. Once the game ships, close new signups and resolve any outstanding confirmation links before the last mailing. Keep unsubscribe and contact working.
2. Set `CLOUDFLARE_ACCOUNT_ID`, `WISHLIST_DB_ID` and `CLOUDFLARE_API_TOKEN` in the private operator environment. D1 read access suffices for preview. Use D1 edit access, `RESEND_API_KEY` and the verified `RESEND_FROM_EMAIL` for sending. Pages secrets are separate from shell variables.
3. Preview the correct milestone. These examples assume the game page has been updated with a public play link. The script also accepts public Trashy StrYEET links on itch.io and Epic. Check the copy, destination, eligible count and sending quota. The script checks URL format only.

```sh
node scripts/wishlist-notify.mjs demo https://quietatlas.io/games/trashy-stryeet/
node scripts/wishlist-notify.mjs release https://quietatlas.io/games/trashy-stryeet/
```

4. After approval, append `--send` to **one** reviewed command. Run one sender at a time. It checks consent again for each recipient, includes an individual unsubscribe link, and marks provider acceptance separately for each milestone. Check delivery and bounces in Resend. The first send creates `wishlist_dispatch` for duplicate protection.
5. If interrupted, rerun the identical command within 23 hours. Older uncertain deliveries are held for review. Reconcile them against Resend before retrying. Never clear a send marker to rerun a whole campaign. Retire the list after the final mailing and retain only necessary records.
