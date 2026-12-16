import { createHmac, timingSafeEqual } from "crypto";
import type { CheckoutRequest, CheckoutResult, NormalizedPaymentEvent, PaymentProvider, VerifiedPayment, PayoutProvider, PayoutRequest, PayoutResult, PayoutBank, ResolvedBankAccount, NormalizedPayoutEvent } from "../contracts";

const API_BASE = "https://api.korapay.com/merchant/api/v1";
type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}
function amountToKobo(value: unknown): number {
  // Kora's NGN charge API expresses amounts in naira; Boostora stores kobo.
  const amount = typeof value === "string" ? Number(value) : value;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return 0;
  const kobo = Math.round(amount * 100);
  return Number.isSafeInteger(kobo) && Math.abs(kobo / 100 - amount) < 0.000001 ? kobo : 0;
}
function eventData(body: JsonObject): JsonObject { return asObject(body.data); }

export class KorapayProvider implements PaymentProvider, PayoutProvider {
  readonly name = "korapay";
  constructor(private readonly secretKey: string, private readonly timeoutMs = 15_000) {
    if (!secretKey || !secretKey.startsWith("sk_")) throw new Error("A valid Korapay secret key is required.");
  }

  private async request(path: string, init: RequestInit): Promise<JsonObject> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...init, signal: controller.signal,
        headers: { Authorization: `Bearer ${this.secretKey}`, Accept: "application/json", "Content-Type": "application/json", ...(init.headers || {}) },
      });
      const body = asObject(await response.json().catch(() => ({})));
      if (!response.ok || body.status === false || body.status === "false") {
        const message = typeof body.message === "string" ? body.message : `Korapay request failed (${response.status}).`;
        throw Object.assign(new Error(message), { statusCode: response.status, providerResponse: body });
      }
      return body;
    } finally { clearTimeout(timer); }
  }

  async initializeCheckout(input: CheckoutRequest): Promise<CheckoutResult> {
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0 || input.amountKobo % 100 !== 0) {
      throw new Error("Korapay NGN checkout requires a positive whole-naira amount.");
    }
    const response = await this.request("/charges/initialize", { method: "POST", body: JSON.stringify({
      amount: input.amountKobo / 100, currency: "NGN", reference: input.reference,
      redirect_url: input.callbackUrl, notification_url: input.metadata?.notificationUrl,
      narration: "Boostora advertiser wallet funding", channels: ["card", "bank_transfer", "pay_with_bank"],
      customer: { email: input.customerEmail }, merchant_bears_cost: false,
      metadata: { platform: "boostora", ...(input.metadata?.userId ? { userId: String(input.metadata.userId) } : {}) },
    }) });
    const data = asObject(response.data);
    const checkoutUrl = typeof data.checkout_url === "string" ? data.checkout_url : "";
    const reference = typeof data.reference === "string" ? data.reference : input.reference;
    if (!checkoutUrl || !/^https:\/\//i.test(checkoutUrl)) throw new Error("Korapay did not return a valid checkout URL.");
    return { checkoutUrl, providerReference: reference };
  }

  async verifyTransaction(reference: string): Promise<VerifiedPayment> {
    const response = await this.request(`/charges/${encodeURIComponent(reference)}`, { method: "GET" });
    const data = asObject(response.data);
    const returnedRef = typeof data.reference === "string" ? data.reference : reference;
    const status = String(data.status ?? "").toLowerCase();
    const amountKobo = amountToKobo(data.amount_paid ?? data.amount_accepted ?? data.amount);
    return { reference: returnedRef, providerReference: returnedRef, amountKobo, currency: String(data.currency ?? "").toUpperCase() as "NGN", paid: status === "success" || status === "successful" };
  }

  async getAvailableBalance(currency: "NGN" = "NGN"): Promise<number> {
    const response = await this.request("/balances", { method: "GET" });
    const data = asObject(response.data);
    const balance = asObject(data[currency]);
    const naira = Number(balance.available_balance);
    return Number.isFinite(naira) && naira >= 0 ? Math.round(naira * 100) : 0;
  }

  async listBanks(countryCode: "NG" = "NG"): Promise<PayoutBank[]> {
    const response = await this.request(`/misc/banks?countryCode=${encodeURIComponent(countryCode)}`, { method: "GET" });
    const rows = Array.isArray(response.data) ? response.data : [];
    return rows.map(row => {
      const item = asObject(row);
      return { name: String(item.name ?? ""), code: String(item.code ?? ""), slug: String(item.slug ?? ""), country: String(item.country ?? countryCode) };
    }).filter(bank => bank.name && bank.code && bank.country === countryCode);
  }

  async resolveBankAccount(bankCode: string, accountNumber: string): Promise<ResolvedBankAccount> {
    const response = await this.request("/misc/banks/resolve", { method: "POST", body: JSON.stringify({ bank: bankCode, account: accountNumber, currency: "NG" }) });
    const data = asObject(response.data);
    const resolved = { bankName: String(data.bank_name ?? ""), bankCode: String(data.bank_code ?? ""), accountNumber: String(data.account_number ?? ""), accountName: String(data.account_name ?? "").trim() };
    if (!resolved.bankName || !resolved.bankCode || resolved.accountNumber !== accountNumber || !resolved.accountName) throw new Error("Korapay could not verify this bank account. Check the bank and account number.");
    return resolved;
  }

  async createPayout(input: PayoutRequest): Promise<PayoutResult> {
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0) throw new Error("Payout amount must be a positive integer number of kobo.");
    const response = await this.request("/transactions/disburse", { method: "POST", body: JSON.stringify({
      reference: input.reference,
      destination: {
        type: "bank_account", amount: Number((input.amountKobo / 100).toFixed(2)), currency: "NGN",
        narration: "Boostora wallet withdrawal",
        bank_account: { bank: input.bankCode, account: input.accountNumber },
        customer: { name: input.customerName, email: input.customerEmail },
      },
      notification_url: input.notificationUrl,
      metadata: { platform: "boostora", withdrawalRef: input.reference },
    }) });
    const data = asObject(response.data);
    const status = String(data.status ?? "processing").toLowerCase();
    const normalized = status === "success" || status === "successful" ? "success" : status === "failed" ? "failed" : "processing";
    const feeKobo = data.fee === undefined || data.fee === null ? undefined : amountToKobo(data.fee);
    return { providerReference: String(data.reference ?? input.reference), accepted: true, status: normalized, ...(feeKobo === undefined ? {} : { feeKobo }) };
  }

  async verifyPayout(reference: string) {
    const response = await this.request(`/transactions/${encodeURIComponent(reference)}`, { method: "GET" });
    const data = asObject(response.data);
    const status = String(data.status ?? "").toLowerCase();
    const amount = amountToKobo(data.amount);
    const feeKobo = data.fee === undefined || data.fee === null ? undefined : amountToKobo(data.fee);
    return { reference: String(data.reference ?? reference), amountKobo: amount, ...(feeKobo === undefined ? {} : { feeKobo }), currency: String(data.currency ?? "").toUpperCase(), paid: status === "success" || status === "successful", failed: status === "failed", pending: !["success", "successful", "failed"].includes(status) };
  }

  verifyPayoutWebhookSignature(rawBody: Buffer, signature: string): boolean {
    return this.verifyWebhookSignature(rawBody, signature);
  }

  parsePayoutWebhook(rawBody: Buffer): NormalizedPayoutEvent | null {
    try {
      const body = asObject(JSON.parse(rawBody.toString("utf8")));
      const data = eventData(body);
      const eventType = String(body.event ?? "");
      if (!(eventType === "transfer.success" || eventType === "transfer.failed") || typeof data.reference !== "string") return null;
      return {
        eventId: createHmac("sha256", "boostora-korapay-payout-event").update(`${eventType}:${JSON.stringify(data)}`).digest("hex"),
        eventType, reference: data.reference, amountKobo: amountToKobo(data.amount), ...(data.fee === undefined || data.fee === null ? {} : { feeKobo: amountToKobo(data.fee) }), currency: String(data.currency ?? "").toUpperCase(), status: String(data.status ?? "").toLowerCase(),
      };
    } catch { return null; }
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    if (!Buffer.isBuffer(rawBody) || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    try {
      const body = asObject(JSON.parse(rawBody.toString("utf8")));
      const data = eventData(body);
      const expected = createHmac("sha256", this.secretKey).update(JSON.stringify(data)).digest();
      const supplied = Buffer.from(signature, "hex");
      return supplied.length === expected.length && timingSafeEqual(supplied, expected);
    } catch { return false; }
  }

  parseWebhook(rawBody: Buffer): NormalizedPaymentEvent | null {
    try {
      const body = asObject(JSON.parse(rawBody.toString("utf8")));
      const data = eventData(body);
      const eventType = String(body.event ?? "");
      if (!(eventType === "charge.success" || eventType === "charge.failed") || typeof data.reference !== "string") return null;
      const status = String(data.status ?? "").toLowerCase();
      return {
        eventId: createHmac("sha256", "boostora-korapay-event").update(`${eventType}:${JSON.stringify(data)}`).digest("hex"),
        eventType, reference: data.reference, providerReference: String(data.payment_reference ?? data.reference),
        amountKobo: amountToKobo(data.amount), currency: String(data.currency ?? "").toUpperCase() as "NGN",
        paid: eventType === "charge.success" && (status === "success" || status === "successful"),
      };
    } catch { return null; }
  }
}
