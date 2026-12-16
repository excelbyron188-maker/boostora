# Stage 10 — Campaign Creation & Pricing

1. `npm install`, then `npx prisma generate`
2. `npx prisma migrate dev --name stage10_pricing_campaigns` (if the database was made from an older stage, delete it and create a fresh one first)
3. `npm run dev`
4. Sign in as admin and create pricing rules with `POST /api/pricing/admin`, e.g.
   `{ "platform": "INSTAGRAM", "engagementType": "LIKES", "unitPriceKobo": 500, "earnerRewardKobo": 300, "minQuantity": 10, "maxQuantity": 10000 }`
   (₦5 per like to the advertiser, ₦3 to the earner; example numbers only)
5. Fund an advertiser with `POST /api/financial/admin/manual-deposits`, then create a campaign.

Details: `STAGE_10_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
