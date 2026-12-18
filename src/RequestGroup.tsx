import { useState } from "react";
import { navigate } from "./lib/routes";
import { supabase } from "./supabase";

export function RequestGroup({
  onNotice,
}: {
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <div className="page">
      <button className="text-link" onClick={() => navigate({ name: "home" })}>
        Back
      </button>
      <section className="intro">
        <p className="eyebrow">Organic growth</p>
        <h1>Request a new group</h1>
        <p>
          Group creation needs administrator approval so pilot balances and
          group funds stay controlled. Requesting a group does not automatically
          grant funding.
        </p>
      </section>
      <form
        className="panel stack-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!supabase) return;
          setBusy(true);
          const fields = new FormData(event.currentTarget);
          const { error } = await supabase.rpc("request_new_group", {
            group_name: String(fields.get("name")),
            group_description: String(fields.get("description") || ""),
          });
          setBusy(false);
          if (error) onNotice(error.message);
          else {
            onNotice("Group request sent. An administrator will review it.");
            navigate({ name: "home" });
          }
        }}
      >
        <label>
          Proposed group name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Purpose
          <textarea name="description" rows={4} maxLength={500} />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "Sending…" : "Request group"}
        </button>
      </form>
    </div>
  );
}
