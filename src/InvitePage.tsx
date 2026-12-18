import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Logo } from "./Logo";
import { navigate, rememberInvite } from "./lib/routes";
import { supabase } from "./supabase";
import type { InvitePreview } from "./types";

export function InvitePage({
  token,
  user,
}: {
  token: string;
  user: User | null;
}) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [status, setStatus] = useState("Loading invitation…");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [authMode, setAuthMode] = useState<"signup" | "signin">("signup");

  useEffect(() => {
    rememberInvite(token);
    if (!supabase) {
      setStatus("Supabase is not configured.");
      return;
    }
    let cancelled = false;
    supabase
      .rpc("invite_preview", { invite_token: token })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setStatus(error.message);
        else if (!data?.length) setStatus("This invitation link is invalid.");
        else {
          setPreview(data[0] as InvitePreview);
          setStatus("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function join() {
    if (!supabase) return;
    const { data, error } = await supabase.rpc("join_group", {
      invite_token: token,
    });
    if (error) {
      setNotice(error.message);
      return false;
    }
    rememberInvite(null);
    navigate({ name: "group", id: data }, true);
    return true;
  }

  return (
    <div className="simple-page invite-page">
      <Logo />
      {preview ? (
        <>
          <p className="eyebrow">You’re invited</p>
          <h1>{preview.group_name}</h1>
          <p>
            {preview.description ||
              `${preview.organiser_name} invited you to choose charities together.`}
          </p>
          <div className="invite-card">
            <p>
              <strong>How it works</strong>
            </p>
            <p>
              All pilot users receive €1 to donate as they wish. Top-ups are not
              available yet.
            </p>
            <ol>
              <li>Create your account below.</li>
              <li>Put your €1 into the group fund.</li>
              <li>Tap the charities you want the group to support.</li>
            </ol>
            <p>
              {preview.member_count} of {preview.member_limit} places filled
              {preview.spots_left === 0 ? " · group is full" : ""}.
            </p>
          </div>
          {user ? (
            <button
              className="primary"
              disabled={busy || preview.spots_left <= 0}
              onClick={async () => {
                setBusy(true);
                setNotice("");
                await join();
                setBusy(false);
              }}
            >
              {busy ? "Joining…" : "Join this group"}
            </button>
          ) : (
            <section className="invite-auth">
              <h2>
                {authMode === "signup"
                  ? "Create an account to join"
                  : "Sign in to join"}
              </h2>
              {supabase ? (
                <form
                  className="stack-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (!supabase || preview.spots_left <= 0) return;
                    setBusy(true);
                    setNotice("");
                    const fields = new FormData(event.currentTarget);
                    const email = String(fields.get("email"));
                    const password = String(fields.get("password"));
                    const { data, error } =
                      authMode === "signup"
                        ? await supabase.auth.signUp({ email, password })
                        : await supabase.auth.signInWithPassword({
                            email,
                            password,
                          });
                    if (error) {
                      setNotice(error.message);
                      setBusy(false);
                      return;
                    }
                    if (!data.session) {
                      setNotice(
                        "Account created, but no session was returned. Try signing in.",
                      );
                      setAuthMode("signin");
                      setBusy(false);
                      return;
                    }
                    await join();
                    setBusy(false);
                  }}
                >
                  <label>
                    Email address
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                    />
                  </label>
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete={
                        authMode === "signup"
                          ? "new-password"
                          : "current-password"
                      }
                      required
                      minLength={8}
                      placeholder="At least 8 characters"
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={busy || preview.spots_left <= 0}
                  >
                    {busy
                      ? "One moment…"
                      : authMode === "signup"
                        ? "Create account & join"
                        : "Sign in & join"}
                  </button>
                </form>
              ) : (
                <p className="notice" role="status">
                  Supabase is not configured.
                </p>
              )}
              <p className="auth-switch">
                {authMode === "signup"
                  ? "Already have an account?"
                  : "New here?"}{" "}
                <button
                  type="button"
                  onClick={() =>
                    setAuthMode(authMode === "signup" ? "signin" : "signup")
                  }
                >
                  {authMode === "signup" ? "Sign in" : "Create an account"}
                </button>
              </p>
            </section>
          )}
        </>
      ) : (
        <p className="notice" role="status">
          {status}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
