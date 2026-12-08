# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The app itself is a React web app wrapped with Capacitor for Android/iOS, so its design language is web. The marketing website is a separate web surface.

## Stack

Marketing website: delegated. The user said "you can use three.js or any other library". The site will be a standalone static site, separate from the app in `interiro-frontend/`, and the exact tooling is chosen at build time. The app's stack is already set (React 19, Vite 7, Tailwind 4, Capacitor 8).

## Users

GatiVidhi has two kinds of user. The firm buys it and the homeowner sees it.

- **Buyer (who the website sells to):** owners of interior design firms in India, from small studios (about 2–25 people, with many home projects managed over WhatsApp and calls) to larger design-build firms (site teams, contractors, many projects running at once, needing control and reporting). The website speaks to both equally.
- **Firm team inside the app:** owner, manager and designer roles. They create clients and projects, plan tasks, post daily updates, raise approvals, send quotations, and track payments, invoices and receipts.
- **Homeowner (the firm's client):** follows a single home project from a phone: daily photo updates, progress, approvals, quotations, payments, weekly AI reports, design PDF and 3D/AR, tickets, and chat with the team.
- **Site worker:** submits daily site photos and videos for the one project assigned to them.

## Product Purpose

GatiVidhi runs an interior firm's projects end to end and gives each homeowner a live view of their own home being built. The name is Hindi for activity or progress. The firm gets one place for the work: tasks, site updates, approvals, quotations, payments and team access. The homeowner stops chasing the firm for updates, because every step reaches their phone. Success for a firm: fewer "what's the status?" calls, faster approvals and payments, and a more professional client experience that helps it win the next project.

## Positioning

The firm sells it under its own name. Each firm gets its own deployment and app, carrying the firm's name, colours, assistant name, emails and PDF documents, so its homeowners see the firm's app, not a third-party tool. The site photos workers send become the homeowner's daily update, and the homeowner's approvals, quotation acceptances and payments flow back to the team.

## Operating Context

- Indian market: ₹ and en-IN formatting, GST on quotations and invoices, document numbers by Indian financial year (e.g. `QT/26-27/0001`).
- Homeowners use their phones. The app is mobile-first and ships as an Android app (Play Store release in preparation), with web and installable-PWA access as well.
- The workflow in order: invite team → create client and project → add design PDF, 3D model and AR → task list from templates → assign a site worker → workers send photos/videos → team posts the daily update → approvals → quotation (revisions, accept or decline) → payment plan with installment invoices and receipts → Monday AI weekly report → tickets and chat.

## Capabilities and Constraints

Confirmed features: team accounts with owner/manager/designer roles (designers see only their assigned projects); client creation with emailed credentials; daily updates with photos/videos, worker submissions and room/task tagging; task lists from 6 built-in plus custom templates; approvals; quotations grouped by room with GST, discount, revisions, and accept or request changes in the app; payment plans with branded PDF invoices and receipts plus email reminders; spendings log; weekly AI progress report (Gemini) by email and in the app; an AI chatbot for homeowners that knows their project data; client ⇄ team chat that can reference updates, approvals and tickets; support tickets; design PDF viewer; 3D model and AR view (Android Scene Viewer / iOS Quick Look); materials, notes, reports; web and native push notifications; 30-day sessions.

Not offered: no online payment collection (payments are tracked, not processed). Currency is fixed to ₹.

Undecided: pricing (a pricing page comes later and is out of scope for now); how setup and onboarding of a new firm is sold (done-for-you deployment is the current reality).

## Brand Commitments

- The product is named **GatiVidhi**. The website sells GatiVidhi the product, not Tanika Associates.
- Inside the app, everything firm-specific comes from brand config, and Tanika Associates is only the default brand. The purple/pink look in the app is Tanika's brand and does not bind the GatiVidhi website.
- Website calls to action: **book a demo call** (primary) and **chat on WhatsApp** (secondary). The WhatsApp number and demo-booking link still need to come from the user.

## Evidence on Hand

- Tanika Associates, an interior design firm, runs its projects on GatiVidhi and may be named on the website.
- The working app can be screenshotted for real screens (`interiro-frontend/`), and its branded PDF quotations, invoices and receipts can be rendered.
- No testimonials, customer counts, usage metrics or press exist yet. The website must not invent any. Illustrative demo data (a sample project, homeowner, quotation) is allowed if labeled as sample data.

## Product Principles

1. **The firm's name comes first.** Everything a homeowner sees carries the firm's brand, and GatiVidhi stays in the background.
2. **Show the site, not just the status.** Real photos from the site each day beat status labels.
3. **Every money step gets a document.** Quotations, invoices and receipts are real, numbered, GST-ready PDFs.
4. **Built for phones on a building site.** Fast and readable on a phone, with large system fonts and on mid-range Android phones.
5. **Prove it working.** Sell by showing the app in use, never with made-up numbers.
