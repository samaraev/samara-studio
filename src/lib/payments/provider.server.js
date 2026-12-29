// Payment provider interface, server half.
//
// Nothing here can take money. It exists so the rest of the platform can ask "are payments live?"
// and get an honest answer, and so a real adapter has a defined place to go.

import { secrets } from "base44:runtime";
import { PROVIDER_IDS, providerContract } from "@/lib/payments/provider";

export const PAYMENTS_DISABLED = "payments_not_configured";

export class PaymentsNotConfiguredError extends Error {
  constructor() {
    super("No payment provider is connected. Orders are saved and settled manually.");
    this.name = "PaymentsNotConfiguredError";
    this.code = PAYMENTS_DISABLED;
  }
}

// Presence only. A key in the environment is not an adapter: the interface below still has to be
// implemented before a single charge could be created.
function credentialsPresent() {
  return {
    stripe: Boolean(secrets.get("STRIPE_SECRET_KEY")),
    wix: Boolean(secrets.get("WIX_PAYMENTS_API_KEY")),
    paypal: Boolean(secrets.get("PAYPAL_CLIENT_SECRET")),
  };
}

export function paymentsStatus() {
  const present = credentialsPresent();
  return {
    configured: false,
    live: false,
    providers: PROVIDER_IDS,
    credentials_present: present,
    contract: providerContract(),
    message: "Payments are not connected. Orders stay pending and only an operator can settle one.",
  };
}

// The one place an adapter is plugged in. Until it returns configured: true, every call throws, so
// no code path can pretend to have charged someone.
export function resolveProvider() {
  return {
    configured: false,
    name: "none",
    testMode: true,
    createCheckout() {
      throw new PaymentsNotConfiguredError();
    },
    verifyWebhook() {
      throw new PaymentsNotConfiguredError();
    },
    parseEvent() {
      throw new PaymentsNotConfiguredError();
    },
  };
}

export function requireProvider() {
  const provider = resolveProvider();
  if (!provider.configured) throw new PaymentsNotConfiguredError();
  return provider;
}