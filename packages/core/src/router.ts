import { PaymentError } from "./errors.js";
import type { PaymentProvider } from "./provider.js";
import { normalizeProviderName, type PaymentEnvironment } from "./statuses.js";

/**
 * Error codes guaranteed to have occurred BEFORE a usable provider order/payment
 * was created. Only these errors are safe to fall back to the next priority provider.
 * PROVIDER_TIMEOUT and post-INITIATED errors MUST NEVER fall back automatically.
 */
export const SAFE_PRE_INITIATION_FALLBACK_CODES: ReadonlySet<string> = new Set([
  "PROVIDER_CREDENTIALS_MISSING",
  "PROVIDER_AUTH_FAILED",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_NOT_IMPLEMENTED",
  "UNSUPPORTED_PROVIDER",
]);

export function isSafePreInitiationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code: unknown }).code) : "";
  return SAFE_PRE_INITIATION_FALLBACK_CODES.has(code);
}

/**
 * Registry-based provider router enforcing strict TEST/LIVE environment isolation.
 * Never crosses environment boundaries or switches a locked payment's provider.
 */
export class PaymentProviderRouter {
  #providers = new Map<string, PaymentProvider>();

  #key(name: string, environment: PaymentEnvironment): string {
    return `${normalizeProviderName(name)}:${environment}`;
  }

  register(provider: PaymentProvider): this {
    this.#providers.set(this.#key(provider.providerName, provider.environment), provider);
    return this;
  }

  getLockedProvider(
    providerName: string,
    environment: PaymentEnvironment,
  ): PaymentProvider {
    const normalized = normalizeProviderName(providerName);
    const provider = this.#providers.get(this.#key(normalized, environment));
    if (!provider) {
      throw new PaymentError(
        `Provider ${normalized || "unknown"} (${environment}) is not registered.`,
        { statusCode: 400, code: "PROVIDER_DISABLED" },
      );
    }
    if (provider.environment !== environment) {
      throw new PaymentError(
        "Registered provider environment does not match the requested environment.",
        { statusCode: 409, code: "PROVIDER_ENVIRONMENT_MISMATCH" },
      );
    }
    return provider;
  }

  list(environment?: PaymentEnvironment): PaymentProvider[] {
    const all = [...this.#providers.values()];
    return environment ? all.filter((p) => p.environment === environment) : all;
  }
}
