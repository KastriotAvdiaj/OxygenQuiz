import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import SignupProgressDisplay from "./SignupProgressDisplay";
import SignupSteps, { StepFeedback } from "./SignupSteps";
import Steps from "@/common/Steps";
import { Label } from "@/components/ui/form";
import { useRegister } from "@/lib/Auth";
import { useAuthConfig } from "@/lib/auth-config";
import { useNotifications } from "@/common/Notifications";
import {
  useUsernameAvailability,
  useEmailAvailability,
  MIN_USERNAME_LENGTH,
} from "../api/check-availability";
import { signupErrorMessage } from "../api/signup-error-message";

interface SignupFormProps {
  /**
   * The invite code collected (and advisory-validated) by the invite gate before this form is
   * shown — see SignupFlow. When present, it's sent with the register payload and the step
   * numbering continues from the gate (the gate was "Step 1", so the form starts at step 2).
   * Absent when the invite gate is off (open signup): numbering starts at 1.
   */
  inviteCode?: string;
  /**
   * The server rejected the invite code at submit (spent in a race, revoked, expired since the
   * advisory check). The flow returns the user to the invite gate to enter a new one.
   */
  onBadInviteCode?: () => void;
  /** Back pressed on the first form step — return to the method-choice screen. */
  onExit?: () => void;
}

export const SignupForm: React.FC<SignupFormProps> = ({
  inviteCode,
  onBadInviteCode,
  onExit,
}) => {
  const navigate = useNavigate();
  const { mutate: registerUser, isPending } = useRegister();

  // With the gate on, the invite screen already consumed "Step 1", so the form's steps are
  // numbered 2..5; open signup numbers them 1..4. Nothing here is hard-coded to either.
  const offset = inviteCode !== undefined ? 1 : 0;
  const TOTAL_STEPS = 4 + offset;
  const FIRST_STEP = 1 + offset;

  const [step, setStep] = useState(FIRST_STEP);
  const [formData, setFormData] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  // Live, debounced uniqueness checks. These hooks self-gate, so they only hit the
  // API once the value is plausibly valid, and they never throw (see throwOnError).
  const usernameAvail = useUsernameAvailability(formData.username);
  const emailAvail = useEmailAvailability(formData.email);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setBlocked(null);
  };

  // Set when Continue is pressed before the step can go on; shown only on the step it was
  // pressed on, so moving between steps by the progress display needs no reset.
  const [blocked, setBlocked] = useState<{ step: number; message: string } | null>(null);

  const handlePreviousStep = () => {
    // Backing out of the first form step leaves the form (to the method choice), not step 0.
    if (step === FIRST_STEP) onExit?.();
    else setStep((prev) => prev - 1);
  };

  // From the server, not a constant here — see useAuthConfig().minPasswordLength.
  const { minPasswordLength } = useAuthConfig();
  const passwordValid = formData.password.length >= minPasswordLength;
  const passwordsMatch =
    formData.confirmPassword.length > 0 &&
    formData.confirmPassword === formData.password;

  // Compute the feedback + gate for whichever step is showing.
  const getFeedback = (): StepFeedback => {
    // Map the visible step back to the content-step numbering (1 = username, …).
    switch (step - offset) {
      case 1: {
        const name = formData.username.trim();
        if (name.length > 0 && name.length < MIN_USERNAME_LENGTH)
          return {
            error: `Username must be at least ${MIN_USERNAME_LENGTH} characters`,
            nextDisabled: true,
          };
        if (usernameAvail.isChecking)
          return { isChecking: true, nextDisabled: true };
        if (usernameAvail.isTaken)
          return { error: "This username is already taken", nextDisabled: true };
        if (usernameAvail.isAvailable)
          return { success: "Username is available", nextDisabled: false };
        // Couldn't reach the check — don't hard-block; the server still enforces
        // uniqueness on submit (409) and we bounce back here if it's taken.
        if (usernameAvail.isError) return { nextDisabled: false };
        return { nextDisabled: true };
      }
      case 2: {
        if (formData.email.length > 0 && !emailAvail.validFormat)
          return { error: "Enter a valid email address", nextDisabled: true };
        if (emailAvail.isChecking)
          return { isChecking: true, nextDisabled: true };
        if (emailAvail.isTaken)
          return {
            error: "This email is already registered",
            nextDisabled: true,
          };
        if (emailAvail.isAvailable)
          return { success: "Email is available", nextDisabled: false };
        if (emailAvail.isError) return { nextDisabled: false };
        return { nextDisabled: true };
      }
      case 3: {
        if (formData.password.length > 0 && !passwordValid)
          return {
            error: `Password must be at least ${minPasswordLength} characters`,
            nextDisabled: true,
          };
        return { nextDisabled: !passwordValid };
      }
      case 4: {
        if (formData.confirmPassword.length > 0 && !passwordsMatch)
          return { error: "Passwords do not match", nextDisabled: true };
        if (passwordsMatch)
          return { success: "Passwords match", nextDisabled: isPending };
        return { nextDisabled: true };
      }
      default:
        return { nextDisabled: true };
    }
  };

  const feedback = getFeedback();

  const handleFinalSubmit = () => {
    registerUser(
      {
        email: formData.email.trim(),
        username: formData.username.trim(),
        password: formData.password,
        // Only send a code when the gate is on; in open mode the field doesn't exist.
        ...(inviteCode !== undefined ? { inviteCode: inviteCode.trim() } : {}),
      },
      {
        onSuccess: () => {
          useNotifications.getState().addNotification({
            type: "success",
            title: "Welcome!",
            message: "Your account has been created.",
          });
          navigate("/");
        },
        onError: (error: unknown) => {
          const message = signupErrorMessage(error);
          useNotifications.getState().addNotification({
            type: "error",
            title: "Sign up failed",
            message,
          });
          // If the server reports a duplicate (race between the live check and submit),
          // bounce the user back to the field that needs fixing. A bad invite code goes
          // all the way back to the invite gate — the code was collected there.
          const lower = String(message).toLowerCase();
          // Order matters. A code bound to one address fails with a message naming BOTH the
          // invite and the email ("issued for a different email address"), and that one belongs
          // on the email step — the code is fine, the address is wrong, and sending the user back
          // to re-type a code that was never the problem is a dead end.
          if (lower.includes("different email"))
            setStep(2 + offset);
          else if (lower.includes("invite") || lower.includes("code"))
            onBadInviteCode?.();
          else if (lower.includes("email")) setStep(2 + offset);
          else if (lower.includes("username")) setStep(1 + offset);
          // Too short or too common: back to the password, where it can be changed.
          else if (lower.includes("password")) setStep(3 + offset);
        },
      }
    );
  };

  /** What the visible step still needs, when its own feedback doesn't already say. */
  const explainBlock = (): string | null => {
    switch (step - offset) {
      case 1:
        if (usernameAvail.isChecking || formData.username.trim()) return "Hang on — still checking that username";
        return "Choose a username to continue";
      case 2:
        if (emailAvail.isChecking || formData.email.trim()) return "Hang on — still checking that email";
        return "Enter your email to continue";
      case 3:
        return "Choose a password to continue";
      case 4:
        if (isPending) return null; // already creating the account
        return "Type your password again to continue";
      default:
        return null;
    }
  };

  // Single guarded entry point shared by the Continue button and the Enter key.
  const advance = () => {
    if (feedback.nextDisabled) {
      const message = feedback.error ? null : explainBlock();
      if (message) setBlocked({ step, message });
      return;
    }
    if (step === TOTAL_STEPS) handleFinalSubmit();
    else setStep((prev) => prev + 1);
  };

  return (
    <>
      <section className="flex flex-col justify-center gap-4 mb-5 sm:gap-5 sm:mb-6">
        <Label className="self-center text-xs font-bold uppercase tracking-widest text-muted-foreground/60">
          Step {step} of {TOTAL_STEPS}
        </Label>
        <Steps currentStep={step} totalSteps={TOTAL_STEPS} />
      </section>

      <SignupProgressDisplay
        step={step}
        username={formData.username}
        email={formData.email}
        setStep={setStep}
        offset={offset}
      />

      <form
        className="space-y-4 sm:space-y-5 text-base min-h-[210px] sm:min-h-[250px] flex flex-col justify-center"
        onSubmit={(e) => {
          e.preventDefault();
          advance();
        }}
      >
        <SignupSteps
          step={step}
          offset={offset}
          formData={formData}
          handleChange={handleChange}
          handleNext={advance}
          handlePreviousStep={handlePreviousStep}
          canGoBack={step > FIRST_STEP || onExit !== undefined}
          feedback={
            blocked?.step === step && !feedback.error ? { ...feedback, error: blocked.message } : feedback
          }
        />
      </form>
    </>
  );
};

export default SignupForm;
