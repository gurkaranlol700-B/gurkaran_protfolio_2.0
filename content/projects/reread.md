---
slug: reread
title: ReRead
summary: "A marketplace where school students buy and sell second-hand textbooks, with chat, escrow checkout and reviews."
date: "2026-07"
end: "2026-08"
updated: "2026-11-18"
code: web
kind: personal
status: live
visibility: public
stack:
  - Next.js 16
  - React 19
  - TypeScript
  - Tailwind CSS v4
  - shadcn/ui
  - Supabase Postgres
  - Razorpay (test mode)
  - Recharts
repo: gurkaranlol700-B/web-app-for-reread-
links:
  live: https://web-app-for-reread.vercel.app
  repo: https://github.com/gurkaranlol700-B/web-app-for-reread-
cover:
  src: /media/reread/cover.webp
  alt: "The ReRead home page, headed 'Pass knowledge forward.', above a row of marketplace stats"
  w: 1600
  h: 1000
featured: 6
proofFor: ["webapps"]
facts:
  - label: Handover code
    value: "6 digits, entered in person to release payment"
    source: reread/src/lib/orders.ts
  - label: Home page and dashboard figures
    value: "Seeded demo data, not real trading"
    source: reread/scripts/seed-activity.ts
---

## What it is

ReRead is a marketplace where school students buy and sell second-hand textbooks. I built it as a real startup idea and pitched it at a Shark Tank-style event. In Indian schools the used-book trade already runs through class WhatsApp groups; ReRead gives it listings, search and a safer way to pay.

## What I built

I built a Next.js app on Postgres with accounts, listings with photos, search and filters, built-in chat, two-way reviews, and a Verified Student badge that an admin approves. Checkout uses escrow: the money is held until the seller types a six-digit handover code when they meet the buyer, and only then is the seller paid. Listings can be shared straight to WhatsApp, and the site installs on a phone like an app.

## The hard part

I needed a live demo I could trust on stage. The first version stored data in files, which a serverless host can't write to, so sign-up and selling broke online; moving to Postgres fixed it. A transaction test now runs the whole path against the real database (chat, buy, escrow, handover, payout, reviews) and checks that a wrong code is refused and that a buyer can't confirm their own handover. A health page names any missing setting on a broken deploy.

## Result

ReRead is live. Payments run in Razorpay's test mode, so no real money moves. The figures on the home page and the dashboard, including sales and reviews, are seeded demo data written through the real tables, not real trading.
