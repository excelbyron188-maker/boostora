/** Provider-neutral contracts. Implementations must verify provider signatures server-side. */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  link?: string;
  idempotencyKey?: string;
};

export type EmailDeliveryResult = {
  accepted: boolean;
  providerMessageId?: string;
};

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailDeliveryResult>;
}

export type CheckoutRequest = {
  reference: string;
  amountKobo: number;
  currency: "NGN";
  customerEmail: string;
  callbackUrl: string;
  metadata?: Record<string, string | number | boolean>;
};

export type CheckoutResult = {
  checkoutUrl: string;
  providerReference: string;
};

export type VerifiedPayment = {
  reference: string;
  providerReference: string;
  amountKobo: number;
  currency: "NGN";
  paid: boolean;
};

export type NormalizedPaymentEvent = {
  eventId: string;
  eventType: string;
  reference: string;
  providerReference: string;
  amountKobo: number;
  currency: "NGN";
  paid: boolean;
};

/**
 * A payment adapter must never trust a browser redirect as proof of payment.
 * The API must verify the transaction with the provider and/or validate a signed webhook.
 */
export interface PaymentProvider {
  readonly name: string;
  initializeCheckout(input: CheckoutRequest): Promise<CheckoutResult>;
  verifyTransaction(reference: string): Promise<VerifiedPayment>;
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean;
  parseWebhook(rawBody: Buffer): NormalizedPaymentEvent | null;
}

export type PayoutRequest = {
  reference: string;
  amountKobo: number;
  currency: "NGN";
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  customerName: string;
  customerEmail: string;
  notificationUrl: string;
};

export type PayoutResult = {
  providerReference: string;
  accepted: boolean;
  status: "processing" | "success" | "failed" | "unknown";
  feeKobo?: number;
};

export type PayoutBank = { name: string; code: string; slug: string; country: string };
export type ResolvedBankAccount = { bankName: string; bankCode: string; accountNumber: string; accountName: string };
export type NormalizedPayoutEvent = { eventId: string; eventType: string; reference: string; amountKobo: number; feeKobo?: number; currency: string; status: string };

export interface PayoutProvider {
  readonly name: string;
  getAvailableBalance(currency: "NGN"): Promise<number>;
  listBanks(countryCode: "NG"): Promise<PayoutBank[]>;
  resolveBankAccount(bankCode: string, accountNumber: string): Promise<ResolvedBankAccount>;
  createPayout(input: PayoutRequest): Promise<PayoutResult>;
  verifyPayout(reference: string): Promise<{ reference: string; amountKobo: number; feeKobo?: number; currency: string; paid: boolean; failed: boolean; pending: boolean }>;
  verifyPayoutWebhookSignature(rawBody: Buffer, signature: string): boolean;
  parsePayoutWebhook(rawBody: Buffer): NormalizedPayoutEvent | null;
}

/** Where proof screenshots are kept (Stage 42). Files are private; the API reads them back and serves them only to the owner and admins. */
export type StoredFileRef = { key: string; ref: string | null };

export interface StorageProvider {
  readonly name: "local" | "cloudinary";
  /** Store the image. `ref` is the provider's own handle (the Cloudinary public id), or null when the key alone is enough. */
  put(input: { key: string; bytes: Buffer; mimeType: string }): Promise<{ ref: string | null }>;
  /** The stored bytes, or null when the file does not exist (any other failure throws). */
  read(file: StoredFileRef & { mimeType: string }): Promise<Buffer | null>;
  /** Delete the file. Deleting a file that is already gone is not an error. */
  remove(file: StoredFileRef): Promise<void>;
}
