# Shoppiii

Personal Shopee (shopee.vn) voucher-hunting **assistant** browser extension (Chrome/Edge, MV3).
The full product and technical spec is in [SHOPPIII_SPEC.md](SHOPPIII_SPEC.md); read §1–§4 before coding.

## Non-negotiable
The extension never clicks, submits or otherwise performs Shopee actions for the user, never
simulates human behavior or evades anti-bot systems, never calls Shopee private APIs, never
auto-reloads or polls Shopee, and never touches cookies/credentials. See spec §2. The owner
has asked for auto-claim before; the answer is no.

## Working agreements
- Reply to the owner in Vietnamese; code, comments and docs in English.
- Build only the phase requested (spec §12). Unverified Shopee rules are configuration (spec §14).
- Stack: WXT + React + TypeScript strict, Tailwind in Shadow DOM, Vitest, Playwright on local mock pages.
