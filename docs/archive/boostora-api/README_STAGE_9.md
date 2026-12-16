# Stage 9 — Notifications, Support & fixes

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in. Make the encryption key with:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and paste it into `BANK_ENCRYPTION_KEY`.
3. `npx prisma generate`
4. `npx prisma migrate dev --name stage9_support_and_fixes`
5. `npm run admin:create -- you@example.com yourusername` (asks for a password)
6. `npm run dev`
7. To test with a normal account, register it, then `npm run user:activate -- thatemail@example.com`

Details: `STAGE_9_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
