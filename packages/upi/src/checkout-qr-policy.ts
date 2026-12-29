export interface CheckoutCapabilitiesView {
  upiIntent?: boolean;
  providerSupportsQr?: boolean;
  realQrScanAvailable?: boolean;
  dynamicQr?: boolean;
  dynamicQrAvailable?: boolean;
  dynamicQrAvailableForRealScan?: boolean;
  testSimulationAvailable?: boolean;
  qrFallbackMessage?: string | null;
}

export interface CheckoutDisplayMode {
  isTestMode: boolean;
  showTestSimulation: boolean;
  showRealQr: boolean;
  testModeMessage: string | null;
}

/**
 * Determines whether a hosted checkout view should show a real scannable QR code
 * or a test-mode simulation notice.
 */
export function getCheckoutDisplayMode(input: {
  environment?: string | null;
  capabilities?: CheckoutCapabilitiesView | null;
}): CheckoutDisplayMode {
  const isTestMode = String(input.environment ?? "").toUpperCase() === "TEST";
  const showTestSimulation = Boolean(input.capabilities?.testSimulationAvailable);
  const showRealQr =
    !showTestSimulation &&
    input.capabilities?.realQrScanAvailable !== false &&
    input.capabilities?.dynamicQr !== false &&
    input.capabilities?.dynamicQrAvailable !== false;

  return {
    isTestMode,
    showTestSimulation,
    showRealQr,
    testModeMessage: showTestSimulation
      ? "Real UPI QR scanning is unavailable in Razorpay Test Mode. Use the test payment options to verify the integration."
      : null,
  };
}
