import { useState } from "react";
import { OnboardingDialog } from "@/components/onboarding-dialog";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { STORAGE_KEYS } from "@/lib/settings/constants";

/**
 * The first-run tour, until this browser completes it. Phones and `deferred`
 * hide it without completing it.
 */
export function FirstRunOnboarding({
  deferred = false,
  onComplete,
}: {
  deferred?: boolean;
  onComplete?: () => void;
}) {
  const { isMobile } = useResponsiveBreakpoint();
  const [pending, setPending] = useState(
    () => !getLocalStorage(STORAGE_KEYS.ONBOARDING_COMPLETED, false),
  );
  if (!pending) return null;
  return (
    <OnboardingDialog
      open={!isMobile && !deferred}
      onComplete={() => {
        setLocalStorage(STORAGE_KEYS.ONBOARDING_COMPLETED, true);
        setPending(false);
        onComplete?.();
      }}
    />
  );
}
