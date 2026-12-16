import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export function AccountSettings({
  name,
  onNameSaved,
}: {
  name: string;
  onNameSaved: (name: string) => void;
}) {
  const [fullName, setFullName] = useState(name);
  const [saving, setSaving] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  useEffect(() => {
    setFullName(name);
  }, [name]);

  return (
    <div className="account-settings">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          const updatedName = fullName.trim();
          if (!updatedName) {
            setNotice("Enter your full name.");
            return;
          }
          setSaving(true);
          setNotice("");
          try {
            if (!supabase) throw new Error("Account service is unavailable.");
            const { error } = await supabase.rpc("update_profile_name", {
              full_name: updatedName,
            });
            if (error) throw error;
            onNameSaved(updatedName);
            setNotice("Name updated.");
          } catch (error) {
            setNotice(
              error && typeof error === "object" && "message" in error
                ? String(error.message)
                : "Could not update your name. Please try again.",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        <label>
          Full name
          <input
            name="fullName"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            required
            maxLength={100}
            disabled={saving}
          />
        </label>
        <button className="primary" disabled={saving}>
          {saving ? "Saving…" : "Save name"}
        </button>
        {notice && <p role="status">{notice}</p>}
      </form>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (passwordBusy) return;
          const form = event.currentTarget;
          const fields = new FormData(form);
          const password = String(fields.get("password"));
          if (password !== fields.get("confirmPassword")) {
            setPasswordNotice("Passwords don’t match.");
            return;
          }
          setPasswordBusy(true);
          setPasswordNotice("");
          try {
            if (!supabase) throw new Error("Account service is unavailable.");
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            form.reset();
            setPasswordNotice("Password updated.");
          } catch (error) {
            setPasswordNotice(
              error && typeof error === "object" && "message" in error
                ? String(error.message)
                : "Could not update your password. Please try again.",
            );
          } finally {
            setPasswordBusy(false);
          }
        }}
      >
        <h3>Change password</h3>
        <label>
          New password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            disabled={passwordBusy}
          />
        </label>
        <label>
          Confirm new password
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            disabled={passwordBusy}
          />
        </label>
        <button className="primary" disabled={passwordBusy}>
          {passwordBusy ? "Updating…" : "Update password"}
        </button>
        {passwordNotice && <p role="status">{passwordNotice}</p>}
      </form>
    </div>
  );
}
