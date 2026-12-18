import { useState } from "react";
import { Logo } from "./Logo";
import { navigate } from "./lib/routes";
import { supabase } from "./supabase";

export function InterestForm() {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="simple-page">
      <Logo />
      <h1>Register interest</h1>
      <p>
        Tell us you’d like to join the invitation-only pilot. We are not
        accepting card payments yet.
      </p>
      <form
        className="stack-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!supabase) {
            setNotice("Supabase is not configured yet.");
            return;
          }
          setBusy(true);
          setNotice("");
          const fields = new FormData(event.currentTarget);
          const { error } = await supabase.rpc("register_pilot_interest", {
            full_name: String(fields.get("name")),
            contact_email: String(fields.get("email")),
            note: String(fields.get("note") || ""),
          });
          setBusy(false);
          if (error) setNotice(error.message);
          else {
            setNotice("Thanks — we’ve recorded your interest.");
            event.currentTarget.reset();
          }
        }}
      >
        <label>
          Your name
          <input name="name" required maxLength={100} autoComplete="name" />
        </label>
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Anything we should know?
          <textarea name="note" maxLength={500} rows={3} />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "Sending…" : "Register interest"}
        </button>
      </form>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <button
        className="text-link"
        onClick={() => navigate({ name: "landing" })}
      >
        Back to home
      </button>
    </div>
  );
}
