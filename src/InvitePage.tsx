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
    setBusy(true);
    setNotice("");
    const { data, error } = await supabase.rpc("join_group", {
      invite_token: token,
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else {
      rememberInvite(null);
      navigate({ name: "group", id: data }, true);
    }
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
            <ol>
              <li>Join the group.</li>
              <li>
                Once approved, a founder-funded €1 allocation is added for you.
              </li>
              <li>
                Choose up to three charities. The group fund supports the top
                causes.
              </li>
            </ol>
            <p className="fine-print">
              Pilot contributions are provided by the founder of givemore.ie.
              The platform does not accept donations or hold your money.
            </p>
            <p>
              {preview.member_count} of {preview.member_limit} places filled
              {preview.spots_left === 0 ? " · group is full" : ""}.
            </p>
          </div>
          {user ? (
            <button
              className="primary"
              disabled={busy || preview.spots_left <= 0}
              onClick={() => void join()}
            >
              {busy ? "Joining…" : "Join this group"}
            </button>
          ) : (
            <div className="button-row">
              <button
                className="primary"
                onClick={() => navigate({ name: "auth", mode: "signup" })}
              >
                Create account to join
              </button>
              <button
                className="secondary"
                onClick={() => navigate({ name: "auth", mode: "signin" })}
              >
                Sign in
              </button>
            </div>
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
