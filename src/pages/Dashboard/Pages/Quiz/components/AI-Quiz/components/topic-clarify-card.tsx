import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";

import { LiftedButton } from "@/common/LiftedButton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

import type { AiGrounding } from "../../../api/generate-ai-quiz";

import { ChoiceRow } from "./choice-row";
import { TopicField } from "./topic-field";

/**
 * "What did you mean?" — the AI read the topic and it isn't one yet: cut off half-way, or naming
 * nothing (docs/quiz/ai-quiz-generation-flow.md §2g, ADR 0054). In the slot and the frame of the
 * wizard's other pauses, and like them asked before anything is spent.
 *
 * Three ways on, most likely first: one of the finished topics the AI proposes, the author's own
 * words with more added, or the topic exactly as it was — the AI can be wrong about it, so it never
 * gets to refuse. Whichever it is, it isn't asked again.
 */
export const TopicClarifyCard = ({
  question,
  topic,
  onAnswer,
  onBack,
  busy = false,
}: {
  /** A `NeedsTopic`: its `question` and `suggestions`, either of which may be missing. */
  question: AiGrounding;
  /** What the author typed: what the box starts with. */
  topic: string;
  /** The topic to go on with — picked, finished, or unchanged. */
  onAnswer: (topic: string) => void;
  onBack: () => void;
  busy?: boolean;
}) => {
  const [text, setText] = useState(topic);
  const [error, setError] = useState<string>();
  const suggestions = question.suggestions ?? [];

  const finish = () => {
    const next = text.trim();
    if (!next || next === topic.trim()) {
      setError(next ? "Add a few words first, or use the topic as it is." : "Say what the quiz should be about.");
      return;
    }
    onAnswer(next);
  };

  return (
    <Card className="border-2 border-primary/30 bg-background">
      <CardHeader className="border-b border-primary/30 bg-primary/10 py-3">
        <p className="font-semibold">{question.question ?? "Can you say a bit more?"}</p>
        <p className="text-xs text-muted-foreground">
          “{topic.trim()}” isn&apos;t a full topic yet, so the AI would be guessing. Nothing has been used from your daily
          allowance.
        </p>
      </CardHeader>

      <CardContent className="space-y-5 pt-4">
        {suggestions.length > 0 && (
          <div role="group" aria-label="Did you mean" className="grid grid-cols-1 gap-2">
            <p className="text-sm font-medium">Did you mean…</p>
            {suggestions.map((suggestion) => (
              <ChoiceRow key={suggestion} title={suggestion} onClick={() => onAnswer(suggestion)} disabled={busy} />
            ))}
          </div>
        )}

        <div>
          <label htmlFor="ai-topic-clarify" className="text-sm font-medium">
            {suggestions.length > 0 ? "Or finish it yourself" : "Finish your topic"}
          </label>
          <TopicField
            id="ai-topic-clarify"
            value={text}
            onChange={(value) => {
              setText(value);
              setError(undefined);
            }}
            onSubmit={finish}
            disabled={busy}
            error={error}
            errorId="ai-topic-clarify-error"
            autoFocus
          />
          {error && (
            <p
              id="ai-topic-clarify-error"
              role="alert"
              className="mt-1 flex animate-in items-center gap-1 text-xs text-destructive fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap-reverse items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={busy}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground disabled:opacity-60"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to the form
          </button>
          <div className="flex w-full flex-col gap-3 sm:ml-auto sm:w-auto sm:flex-row sm:items-center">
            <LiftedButton
              type="button"
              size="sm"
              outerClassName="w-full sm:w-auto"
              className="flex w-full items-center justify-center gap-2"
              onClick={finish}
              isPending={busy}
            >
              {!busy && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              Continue
            </LiftedButton>
            <LiftedButton
              type="button"
              size="sm"
              outerClassName="w-full sm:w-auto"
              className="flex w-full items-center justify-center gap-2 bg-muted text-foreground"
              liftColor="muted"
              onClick={() => onAnswer(topic.trim())}
              disabled={busy}
            >
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              Use it as it is
            </LiftedButton>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
