import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "crypto";
import { KorapayProvider } from "../src/integrations/providers/korapay";

const secret = "sk_test_boostora_test_secret";
const provider = new KorapayProvider(secret);
afterEach(() => vi.unstubAllGlobals());

describe("Korapay pay-in adapter", () => {
  it("verifies the x-korapay-signature over JSON.stringify(data), per Kora docs", () => {
    const data = { reference: "BKP_1", currency: "NGN", amount: 5000, status: "success" };
    const body = Buffer.from(JSON.stringify({ event: "charge.success", data }));
    const signature = createHmac("sha256", secret).update(JSON.stringify(data)).digest("hex");
    expect(provider.verifyWebhookSignature(body, signature)).toBe(true);
    expect(provider.verifyWebhookSignature(body, "0".repeat(64))).toBe(false);

    // Kora signs only the data object, so formatting outside data is not signed.
    expect(provider.verifyWebhookSignature(Buffer.from(body.toString() + " "), signature)).toBe(true);
    // Any change to signed transaction data must still invalidate the signature.
    const changedData = Buffer.from(JSON.stringify({ event: "charge.success", data: { ...data, amount: 5001 } }));
    expect(provider.verifyWebhookSignature(changedData, signature)).toBe(false);
  });

  it("normalizes a successful NGN charge event into integer kobo", () => {
    const body = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: "BKP_2", payment_reference: "KORA-2", amount: 1250, currency: "NGN", status: "success" } }));
    const event = provider.parseWebhook(body);
    expect(event).toMatchObject({ eventType: "charge.success", reference: "BKP_2", providerReference: "KORA-2", amountKobo: 125000, currency: "NGN", paid: true });
    expect(event?.eventId).toHaveLength(64);
  });

  it("initializes a whole-naira NGN charge using Kora's documented checkout endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: true, data: { reference: "BKP_3", checkout_url: "https://checkout.korapay.com/pay/abc" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await provider.initializeCheckout({ reference: "BKP_3", amountKobo: 500000, currency: "NGN", customerEmail: "advertiser@example.test", callbackUrl: "https://app.example.test/advertiser/wallet", metadata: { notificationUrl: "https://api.example.test/api/webhooks/korapay", userId: "user_1" } });
    expect(result).toEqual({ checkoutUrl: "https://checkout.korapay.com/pay/abc", providerReference: "BKP_3" });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.korapay.com/merchant/api/v1/charges/initialize");
    expect(options.headers.Authorization).toBe(`Bearer ${secret}`);
    expect(JSON.parse(options.body)).toMatchObject({ amount: 5000, currency: "NGN", reference: "BKP_3", notification_url: "https://api.example.test/api/webhooks/korapay", channels: ["card", "bank_transfer", "pay_with_bank"] });
  });

  it("verifies transaction status server-side and normalizes provider amount to kobo", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: true, data: { reference: "BKP_4", amount: "2500", currency: "NGN", status: "success" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(provider.verifyTransaction("BKP_4")).resolves.toMatchObject({ reference: "BKP_4", providerReference: "BKP_4", amountKobo: 250000, currency: "NGN", paid: true });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.korapay.com/merchant/api/v1/charges/BKP_4");
  });

  it("rejects fractional naira amounts instead of rounding financial values", async () => {
    await expect(provider.initializeCheckout({ reference: "BKP_5", amountKobo: 10050, currency: "NGN", customerEmail: "a@example.test", callbackUrl: "https://app.example.test" })).rejects.toThrow("whole-naira");
  });
});

describe("Korapay payout adapter", () => {
  const payoutProvider = new KorapayProvider(secret);

  it("lists the current Nigerian banks with the public key and resolves an account", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, data: [{ name: "Access Bank", code: "044", slug: "access", country: "NG" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, data: { bank_name: "Access Bank", bank_code: "044", account_number: "0123456789", account_name: "TEST CUSTOMER" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(payoutProvider.listBanks("NG")).resolves.toEqual([{ name: "Access Bank", code: "044", slug: "access", country: "NG" }]);
    await expect(payoutProvider.resolveBankAccount("044", "0123456789")).resolves.toMatchObject({ bankName: "Access Bank", bankCode: "044", accountName: "TEST CUSTOMER" });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${secret}`);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe(`Bearer ${secret}`);
  });

  it("submits a bank payout with a stable reference and merchant-paid fees", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: true, data: { reference: "BOW_123", status: "processing", fee: "25.00" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(payoutProvider.createPayout({ reference: "BOW_123", amountKobo: 250000, currency: "NGN", bankCode: "044", bankName: "Access Bank", accountNumber: "0123456789", accountName: "TEST CUSTOMER", customerName: "Test Customer", customerEmail: "test@example.test", notificationUrl: "https://api.example.test/api/webhooks/korapay" })).resolves.toEqual({ providerReference: "BOW_123", accepted: true, status: "processing", feeKobo: 2500 });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.korapay.com/merchant/api/v1/transactions/disburse");
    expect(options.headers.Authorization).toBe(`Bearer ${secret}`);
    expect(JSON.parse(options.body)).toMatchObject({ reference: "BOW_123", notification_url: "https://api.example.test/api/webhooks/korapay", destination: { type: "bank_account", amount: 2500, currency: "NGN", bank_account: { bank: "044", account: "0123456789" }, customer: { name: "Test Customer", email: "test@example.test" } } });
  });

  it("verifies payout status and parses signed transfer webhooks", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, data: { reference: "BOW_123", amount: "2500.00", fee: "25.00", currency: "NGN", status: "success" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, data: { NGN: { available_balance: "10000.00" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(payoutProvider.verifyPayout("BOW_123")).resolves.toMatchObject({ reference: "BOW_123", amountKobo: 250000, feeKobo: 2500, currency: "NGN", paid: true, failed: false });
    await expect(payoutProvider.getAvailableBalance("NGN")).resolves.toBe(1000000);
    const data = { reference: "BOW_123", amount: 2500, fee: 25, currency: "NGN", status: "success" };
    const body = Buffer.from(JSON.stringify({ event: "transfer.success", data }));
    const signature = createHmac("sha256", secret).update(JSON.stringify(data)).digest("hex");
    expect(payoutProvider.verifyPayoutWebhookSignature(body, signature)).toBe(true);
    expect(payoutProvider.parsePayoutWebhook(body)).toMatchObject({ eventType: "transfer.success", reference: "BOW_123", amountKobo: 250000, feeKobo: 2500, currency: "NGN", status: "success" });
  });
});
