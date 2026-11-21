/** @aiPurpose Copy original evidence with host-selected presentation language. */
import {useInspectionText} from "./language.js";
import {
  Button,
  Dialog,
  Tabs,
  TabsList,
  TabsTrigger,
} from "../../presentation/foundation/index.js";
import { useEffect, useRef, useState } from "react";
import { formatIssueSummary } from "../evidence-reading.js";
import { formatIssueHandoff, type LoadedIssueHandoff } from "../index.js";

/**
 * @aiPurpose Preview short or complete loaded Issue evidence with a selectable clipboard fallback.
 * @aiUsage Mount for one original scoped Issue; inputs have no request callbacks and formatting is pure.
 * @aiBehavior Opening, mode changes and copying never collect evidence; stale clipboard completions are ignored.
 */
export function StandaloneIssueHandoff({ input }: { readonly input: LoadedIssueHandoff }) {
  const label = useInspectionText();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("summary");
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "manual">("idle");
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  const preview = useRef<string | null>(null);
  const loaded = input;
  const text = mode === "summary" ? formatIssueSummary(loaded) : formatIssueHandoff(loaded);
  useEffect(() => {
    generation.current++;
    preview.current = text;
    setStatus("idle");
    return () => {
      generation.current++;
    };
  }, [text]);
  useEffect(() => {
    if (status === "manual") {
      field.current?.focus();
      field.current?.select();
    }
  }, [status]);
  function changeOpen(value: boolean) {
    generation.current++;
    setStatus("idle");
    setOpen(value);
  }
  async function copy() {
    if (text === null) return;
    const pending = ++generation.current;
    setStatus("copying");
    try {
      if (!globalThis.navigator?.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await globalThis.navigator.clipboard.writeText(text);
      if (pending === generation.current && text === preview.current) setStatus("copied");
    } catch {
      if (pending === generation.current && text === preview.current) setStatus("manual");
    }
  }
  return (
    <>
      <Button ref={trigger} onClick={() => changeOpen(true)}>
        {label("Copy evidence")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={changeOpen}
        title={label("Copy Issue evidence")}
        returnFocus={trigger.current}
        footer={
          <Button disabled={status === "copying" || text === null} onClick={copy}>
            {status === "copying" ? "Copying…" : "Copy"}
          </Button>
        }
      >
        <Tabs value={mode} onValueChange={setMode}>
          <TabsList aria-label="Handoff format">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="complete">Complete</TabsTrigger>
          </TabsList>
        </Tabs>
        {text === null ? (
          <output>Limitations exceed the summary budget. Use Complete.</output>
        ) : (
          <textarea
            aria-label="Evidence copy preview"
            className="dai-issue-raw-text"
            ref={field}
            readOnly
            rows={16}
            value={text}
          />
        )}
        <p aria-live="polite">
          {status === "copied"
            ? "Copied."
            : status === "manual"
              ? "Clipboard unavailable. Select and copy the text manually."
              : ""}
        </p>
      </Dialog>
    </>
  );
}
