import { useId } from "react";
import { Controller } from "react-hook-form";
import { AnimatePresence, motion } from "framer-motion";
import { CircleCheck, Send } from "lucide-react";
import { Form, Input, Textarea } from "@/components/ui/form";
import { Checkbox } from "@/components/ui/checkbox";
import { LiftedButton } from "@/common/LiftedButton";
import { apiErrorMessage } from "@/lib/Api-client";
import { copyrightNoticeSchema, useSubmitCopyrightNotice } from "../api/copyright";

/**
 * The public notice form on `/copyright` (docs/media/copyright.md). No account needed — the
 * people who send these mostly don't have one. What it asks is what we need to find the material
 * and to act on the claim: who you are and how to reply, the work, where it appears, and the two
 * statements a takedown rests on, signed with your typed name.
 *
 * After sending it shows the reference instead of the form. There is no confirmation email on
 * purpose: the form takes any address, and mailing it automatically would let anyone make us send
 * mail to a stranger. The first email is the decision.
 */
export function CopyrightNoticeForm() {
  const submit = useSubmitCopyrightNotice();
  const goodFaithId = useId();
  const accurateId = useId();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {submit.isSuccess ? (
        <motion.div
          key="sent"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="status"
          className="flex flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center dark:border-foreground/30"
        >
          <CircleCheck className="h-10 w-10 text-primary" aria-hidden="true" />
          <p className="text-lg font-semibold">Notice received</p>
          <p className="text-sm text-muted-foreground">
            Your reference is <span className="font-mono text-foreground">{submit.data.reference}</span>. A
            moderator will review it, and we'll email you what we decided.
          </p>
        </motion.div>
      ) : (
        <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <Form
            schema={copyrightNoticeSchema}
            options={{
              defaultValues: {
                claimantName: "",
                claimantEmail: "",
                onBehalfOf: "",
                work: "",
                contentUrl: "",
                details: "",
                signature: "",
                website: "",
              },
            }}
            onSubmit={(values) =>
              submit.mutate({
                ...values,
                onBehalfOf: values.onBehalfOf || undefined,
                details: values.details || undefined,
              })
            }
            className="relative mt-0 space-y-4 px-0"
          >
            {({ register, formState, control }) => (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    variant="settings"
                    label="Your name"
                    autoComplete="name"
                    error={formState.errors.claimantName}
                    registration={register("claimantName")}
                  />
                  <Input
                    variant="settings"
                    type="email"
                    label="Your email"
                    autoComplete="email"
                    error={formState.errors.claimantEmail}
                    registration={register("claimantEmail")}
                  />
                </div>
                <Input
                  variant="settings"
                  label="Acting for (optional) — the owner, if it isn't you"
                  autoComplete="organization"
                  error={formState.errors.onBehalfOf}
                  registration={register("onBehalfOf")}
                />
                <Textarea
                  variant="settings"
                  label="Your work — its title, and where it can be seen"
                  rows={3}
                  error={formState.errors.work}
                  registration={register("work")}
                />
                <Input
                  variant="settings"
                  type="url"
                  inputMode="url"
                  label="Link to where it appears on Oxygen Quiz"
                  placeholder="https://oxygenquiz.com/q/…"
                  error={formState.errors.contentUrl}
                  registration={register("contentUrl")}
                />
                <Textarea
                  variant="settings"
                  label="Which question, or what the clip shows (optional)"
                  rows={2}
                  error={formState.errors.details}
                  registration={register("details")}
                />

                {/* A field people never see: bots fill every input. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" {...register("website")} />
                  </label>
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/40 p-4 dark:border-foreground/20">
                  {(
                    [
                      {
                        name: "goodFaith",
                        id: goodFaithId,
                        text: "I believe in good faith that this use of the work isn't authorised by its owner, their agent, or the law.",
                      },
                      {
                        name: "accurate",
                        id: accurateId,
                        text: "The information in this notice is accurate, and I own the work or am authorised to act for its owner.",
                      },
                    ] as const
                  ).map((s) => (
                    <div key={s.name}>
                      <div className="flex items-start gap-2 text-sm">
                        <Controller
                          control={control}
                          name={s.name}
                          render={({ field }) => (
                            <Checkbox
                              id={s.id}
                              checked={field.value === true}
                              onCheckedChange={(c) => field.onChange(c === true)}
                              onBlur={field.onBlur}
                              className="mt-0.5"
                            />
                          )}
                        />
                        <label htmlFor={s.id} className="cursor-pointer">
                          {s.text}
                        </label>
                      </div>
                      {formState.errors[s.name] && (
                        <p className="ml-6 mt-1 text-xs text-red-500">{formState.errors[s.name]?.message}</p>
                      )}
                    </div>
                  ))}
                  <Input
                    variant="settings"
                    label="Signature — type your full name"
                    autoComplete="name"
                    error={formState.errors.signature}
                    registration={register("signature")}
                  />
                </div>

                <AnimatePresence initial={false}>
                  {submit.isError && (
                    <motion.p
                      role="alert"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="text-sm text-red-500"
                    >
                      {apiErrorMessage(submit.error)}
                    </motion.p>
                  )}
                </AnimatePresence>

                <LiftedButton type="submit" disabled={submit.isPending} className="flex items-center gap-2">
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {submit.isPending ? "Sending…" : "Send notice"}
                </LiftedButton>
              </>
            )}
          </Form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
