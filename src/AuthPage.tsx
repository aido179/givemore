import { useState } from "react";
import { Logo } from "./Logo";
import {
  navigate,
  pathFor,
  rememberedInvite,
  rememberInvite,
} from "./lib/routes";
import { supabase } from "./supabase";

export function AuthPage({
  mode,
  notice,
  onNotice,
}: {
  mode: "signin" | "signup";
  notice: string;
  onNotice: (message: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const signup = mode === "signup";
  const client = supabase;
  const invite = rememberedInvite();

  return (
    <div className="auth-page">
      <section className="auth-story">
        <button
          className="logo-button"
          onClick={() => navigate({ name: "landing" })}
        >
          <Logo />
        </button>
        <div className="landing-copy">
          <p className="eyebrow">Social giving</p>
          <h1>Give a little. Together, give more.</h1>
          <p>
            {invite
              ? "Finish creating your account to join your giving group."
              : "Join an invited giving group, choose charities together, and see the collective impact."}
          </p>
        </div>
      </section>
      <section className="auth-form">
        <h1>{signup ? "Create your account" : "Welcome back."}</h1>
        <p>
          {signup
            ? "Create an account to join the pilot."
            : "Sign in to your Give More account."}
        </p>
        {client ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setLoading(true);
              onNotice("");
              const fields = new FormData(event.currentTarget);
              const email = String(fields.get("email"));
              const password = String(fields.get("password"));
              const redirectTo =
                window.location.origin +
                (invite ? pathFor({ name: "invite", token: invite }) : "/home");
              const { error } = signup
                ? await client.auth.signUp({
                    email,
                    password,
                    options: {
                      emailRedirectTo: redirectTo,
                      data: { full_name: String(fields.get("name")) },
                    },
                  })
                : await client.auth.signInWithPassword({ email, password });
              setLoading(false);
              if (error) onNotice(error.message);
              else if (signup)
                onNotice(
                  "Check your email to confirm your account, then sign in.",
                );
              else if (invite)
                navigate({ name: "invite", token: invite }, true);
              else navigate({ name: "home" }, true);
            }}
          >
            {signup && (
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  placeholder="Alex Morgan"
                />
              </label>
            )}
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
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={8}
                placeholder="At least 8 characters"
              />
            </label>
            <button className="primary" disabled={loading}>
              {loading ? "One moment…" : signup ? "Create account" : "Sign in"}
            </button>
          </form>
        ) : (
          <p className="notice" role="status">
            Supabase is not configured. Add <code>VITE_SUPABASE_URL</code> and{" "}
            <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code>.
          </p>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {client && (
          <p className="auth-switch">
            {signup ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              onClick={() => {
                if (invite) rememberInvite(invite);
                navigate({
                  name: "auth",
                  mode: signup ? "signin" : "signup",
                });
              }}
            >
              {signup ? "Sign in" : "Create an account"}
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
