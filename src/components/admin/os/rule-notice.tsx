"use client";
// The note when task rules ran, with a way to take back what they did.
import { useCallback } from "react";
import type { Task } from "@/lib/os/db";
import { undoRun, type Ran } from "@/lib/os/task-automation";
import { ruleNotice } from "@/lib/os/task-rules";
import { useToast } from "../toast";

/** Shows what rules did; Undo removes the tasks they added and puts back what they changed. */
export function useRuleNotice() {
  const { toast } = useToast();
  return useCallback(
    (ran: Ran | null, onUndone?: (task: Task, removed: string[]) => void) => {
      if (!ran) return;
      const { title, body } = ruleNotice(ran.fired, ran.made);
      toast({
        tone: "info",
        title,
        body: (
          <>
            {body}{" "}
            <button
              type="button"
              className="font-medium text-a-text underline underline-offset-2"
              onClick={async (e) => {
                e.currentTarget.disabled = true;
                try {
                  const task = await undoRun(ran);
                  onUndone?.(task, ran.made.map((t) => t.id));
                  toast({ tone: "info", title: ran.fired.length > 1 ? "Rules undone" : "Rule undone" });
                } catch {
                  toast({ tone: "bad", title: "Couldn’t undo the rule", body: "Open Tasks and change it there." });
                }
              }}
            >
              Undo rule
            </button>
          </>
        ),
      });
    },
    [toast],
  );
}
