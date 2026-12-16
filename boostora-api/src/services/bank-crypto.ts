import { env } from "../config/env";
import { decryptWithKey, encryptWithKey } from "../lib/crypto";

export const encryptAccountNumber = (plain: string) => encryptWithKey(plain, env.BANK_ENCRYPTION_KEY);
export const decryptAccountNumber = (enc: string) => decryptWithKey(enc, env.BANK_ENCRYPTION_KEY);
