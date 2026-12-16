import type { EmailProvider } from "../contracts";
import { env } from "../../config/env";

/** Development-only transport. It intentionally never reports successful delivery. */
export const consoleEmailProvider: EmailProvider = {
  name: "console",
  async send(message) {
    if (env.NODE_ENV !== "production") {
      console.log(`\n[mail:dev] To: ${message.to}\n[mail:dev] Subject: ${message.subject}\n[mail:dev] ${message.text}${message.link ? `\n[mail:dev] Link: ${message.link}` : ""}\n`);
    } else {
      console.warn(`[mail] Console email transport is disabled in production; message "${message.subject}" was not delivered.`);
    }
    return { accepted: false };
  },
};
