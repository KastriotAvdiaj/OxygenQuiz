import { Link } from "react-router-dom";
import React from "react";
import { Mail } from "lucide-react";

// import { Button } from "@/components/ui/button";
import { LiftedButton } from "@/common/LiftedButton";
import SocialButtons from "@/lib/SocialButtons/SocialButtons";
import { useAuthConfig } from "@/lib/auth-config";
import type { ExternalSignupRequired } from "@/lib/Auth";
import type { ExternalProvider } from "@/lib/auth-config";

interface MethodChoiceProps {
  /** Rendered behind the invite gate? Then offer a way back to re-enter the code. */
  onBack?: () => void;
  onChooseManual: () => void;
  onLoggedIn: () => void;
  onNeedsSignup: (
    info: ExternalSignupRequired & { provider: ExternalProvider },
  ) => void;
}

/**
 * The fork after the invite gate (or the first screen when signup is open): create the
 * account manually, or start from a Google/Microsoft account. Provider buttons render here
 * and ONLY here — never before the gate — so an external signup can't begin without an
 * invite code (docs/auth/social-login-plan.md §6).
 *
 * Note the wording on the provider path: clicking a provider button here *starts signup*,
 * but if the provider account already belongs to a user we simply log them in (their invite
 * code stays unspent — the gate only guards account creation).
 */
const MethodChoice: React.FC<MethodChoiceProps> = ({
  // onBack,
  onChooseManual,
  onLoggedIn,
  onNeedsSignup,
}) => {
  const { google, microsoft } = useAuthConfig();
  const hasProviders = google.enabled || microsoft.enabled;

  // justify-center: the stage reserves a minimum height so the card doesn't resize between
  // stages; without it the spare room all pooled under the last button.
  return (
    <div className="flex flex-col justify-center min-h-[210px] sm:min-h-[250px] mt-6">
      {/* <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6">
        How would you like to create your account?
      </p> */}

      {/* Same width and height as the provider buttons below (SocialButtons caps them at
          300px and 40px tall) — the two ways in are alternatives, so neither should look
          bigger than the other. */}
      <div className="flex w-full justify-center">
        <div className="w-full max-w-[300px]">
          <LiftedButton
            type="button"
            className="text-sm sm:text-base font-bold shadow-xl"
            outerClassName="w-full h-10"
            onClick={onChooseManual}
          >
            <Mail className="w-4 h-4" />
            Continue with email
          </LiftedButton>
        </div>
      </div>

      {hasProviders && (
        <>
          {/* Divider */}
          <div className="relative my-5 sm:my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              {/* bg-card, not bg-background: this sits inside the signup card now. */}
              <span className="bg-card px-3 text-muted-foreground font-medium">
                Or
              </span>
            </div>
          </div>

          <SocialButtons
            onLoggedIn={onLoggedIn}
            onNeedsSignup={onNeedsSignup}
          />
        </>
      )}

      {/* The agreement every account is opened under (ADR 0053): what may be uploaded, and that
          the uploader answers for it. Shown on the first screen, before any way of signing up. */}
      <p className="mt-5 text-center text-xs text-muted-foreground">
        By signing up, you agree to the{" "}
        <Link to="/terms" target="_blank" className="text-primary underline-offset-2 hover:underline">
          Terms of use
        </Link>{" "}
        and the{" "}
        <Link to="/copyright" target="_blank" className="text-primary underline-offset-2 hover:underline">
          Copyright policy
        </Link>
        .
      </p>

      {/* {onBack && (
        <Button
          type="button"
          variant="outline"
          className="mt-6 self-start text-muted-foreground p-2 border-none shadow-none text-xs hover:bg-background hover:text-foreground"
          onClick={onBack}
        >
          <ArrowLeft className="w-4 h-4" />
          Use a different invite code
        </Button>
      )} */}
    </div>
  );
};

export default MethodChoice;
