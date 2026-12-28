# Good Side

**[Open the demo](https://sean08255.github.io/good-side/)** (sample data, no sign-up)

Online booking, walk-ins and reports for a barbershop. Good Side is a made-up shop, and everything in the demo is sample data.

- **Customers** pick a service, a barber (or anyone free) and an open time. They can point at a haircut on the poster, and a private link lets them move or cancel the booking later.
- **The shop** sees every chair for the day. Walk-ins go into the same schedule as online bookings, so nobody gets double-booked. One tap starts a haircut, and one finishes it with the payment and tip.
- **Barbers** have their own login. They see the schedule and what they earned that day, but not the shop's reports.
- **The owner** gets income, busiest hours, no-shows, and what to pay each barber, with an Excel download. Services, prices, hours, days off and logins are all changed in the app.

GCash and Maya are only recorded here. The app doesn't connect to them or move any money. It also doesn't send texts or emails, so there are no reminders.

## Try the demo

```
npm install
npm run demo
```

The demo runs the same server code inside the browser. Nothing is sent anywhere, and refreshing starts over. The clock always opens at 1:20 in the afternoon, so there is something going on. It builds into the `docs` folder, which GitHub Pages serves.

## How double bookings are stopped

A barber's day is split into 5-minute pieces, and the database allows only one booking per piece. If two people pick the same time at the same moment, one gets it and the other is asked to pick again. Bookings, walk-ins, breaks and moved bookings all go through the same rule.

## Run it on one computer

```
npm run build
npm start
```

Open http://localhost:8787/#/shop and use the setup code printed in the terminal. Everything is saved in `shop.sqlite`, so back that file up. Other devices can't log in this way, because logins need HTTPS. Use Cloudflare for that.

## Put a real shop online (Cloudflare)

You need your own Cloudflare account. Each shop gets its own copy and database.

1. `npx wrangler login`
2. `npx wrangler d1 create good-side`, then put the `database_id` it prints into `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply good-side --remote`
4. `npm run deploy`
5. `npx wrangler secret put SETUP_CODE` and type a long code only you know.
6. Open the address from step 4, add `#/shop` to the end, enter that code, and create the owner login.

Back up now and then with `npx wrangler d1 export good-side --remote --output backup.sql`.

There is no "forgot password" email. An owner can set a new password for anyone under Set up, so give a second trusted person an owner login.

## Customer details

A booking keeps a first name, a mobile number and an optional note. Only people with a shop login can see them. Numbers and notes are deleted 60 days after the visit, the next time someone logs in.

Times are Philippine time.

## Tests

`npm test` checks the open times, bookings, walk-ins, payments, logins and reports on both databases it supports (Node's SQLite and Cloudflare D1). It includes ten people trying to take two chairs at the same moment.

Built with React, TypeScript, Hono and SQLite, with help from AI coding tools.

The Oleo Script, Alfa Slab One and Libre Franklin fonts are used under the SIL Open Font License (see `web/public/fonts.txt`).
