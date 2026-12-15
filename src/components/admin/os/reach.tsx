"use client";

// One-tap "I was in touch": log a message, call or meet-up with someone you'd
// like to hear from, today, without opening their page. Used on People and
// on the Overview's "Your day".
import { Coffee, MessageCircle, Phone } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow } from "@/lib/os/db";
import type { Interaction, InteractionKind, Person } from "@/lib/os/people";
import { IconButton } from "../admin-ui";
import { useToast } from "../toast";

const QUICK: { kind: InteractionKind; label: string; done: string; icon: React.ReactNode }[] = [
  { kind: "message", label: "Messaged", done: "Messaged", icon: <MessageCircle className="size-3.5" /> },
  { kind: "call", label: "Called", done: "Called", icon: <Phone className="size-3.5" /> },
  { kind: "met", label: "Met up with", done: "Met up with", icon: <Coffee className="size-3.5" /> },
];

/** Three small buttons that log today's contact with `person`, with Undo in the toast. */
export function QuickLog({ person, today, onLogged, onUnlogged, onError }: { person: Person; today: string; onLogged: (i: Interaction) => void; onUnlogged: (id: string) => void; onError: (e: unknown) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const log = async (kind: InteractionKind, done: string) => {
    setBusy(true);
    try {
      const row = (await insertRow("interactions", { person_id: person.id, day: today, kind, initiated: "me", feeling: null, note: "" })) as Interaction;
      onLogged(row);
      toast({
        tone: "ok",
        title: `${done} ${person.name}`,
        body: (
          <span>
            Nice, that counts.{" "}
            <button
              type="button"
              className="font-medium text-a-text underline underline-offset-2"
              onClick={async () => {
                try {
                  await deleteRow("interactions", row.id);
                  onUnlogged(row.id);
                } catch (e) {
                  onError(e);
                }
              }}
            >
              Undo
            </button>
          </span>
        ),
      });
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };
  return (
    <span className="flex shrink-0" role="group" aria-label={`Log contact with ${person.name}`}>
      {QUICK.map((q) => (
        <IconButton key={q.kind} label={`${q.label} ${person.name} today`} disabled={busy} onClick={() => log(q.kind, q.done)}>
          {q.icon}
        </IconButton>
      ))}
    </span>
  );
}
