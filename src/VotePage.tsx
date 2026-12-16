import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { navigate } from "./lib/routes";
import { supabase } from "./supabase";
import type { Charity, Dashboard } from "./types";

export function VotePage({
  groupId,
  onNotice,
}: {
  groupId: string;
  onNotice: (message: string) => void;
}) {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [charities, setCharities] = useState<Charity[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    Promise.all([
      supabase.rpc("group_dashboard", { gid: groupId }),
      supabase.rpc("list_active_charities", { search: "" }),
    ]).then(async ([dashboard, directory]) => {
      if (cancelled) return;
      if (dashboard.error) {
        onNotice(dashboard.error.message);
        return;
      }
      const payload = dashboard.data as Dashboard;
      setDash(payload);
      setCharities((directory.data || []) as Charity[]);
      if (payload.round?.id) {
        const votes = await supabase!.rpc("my_votes", {
          rid: payload.round.id,
        });
        if (!cancelled && votes.data)
          setSelected(
            votes.data.map((row: { charity_id: string }) => row.charity_id),
          );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const handle = setTimeout(() => {
      void client
        .rpc("list_active_charities", { search })
        .then(({ data }) => setCharities((data || []) as Charity[]));
    }, 200);
    return () => clearTimeout(handle);
  }, [search]);

  if (!dash?.round) {
    return (
      <div className="page">
        <p>Loading charities…</p>
      </div>
    );
  }

  const maxVotes = dash.round.maxVotesPerMember;

  return (
    <div className="page">
      <button
        className="text-link"
        onClick={() => navigate({ name: "group", id: groupId })}
      >
        Back to group
      </button>
      <section className="intro">
        <p className="eyebrow">Choose charities</p>
        <h1>Pick up to {maxVotes}</h1>
        <p>
          Each selection counts as one equal vote. You can change your choices
          until voting closes. Individual choices stay private.
        </p>
      </section>
      <label className="search-label">
        Search the directory
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name or cause"
        />
      </label>
      <p className="meta">
        {selected.length} of {maxVotes} selected
      </p>
      <div className="charity-grid">
        {charities.map((charity) => {
          const active = selected.includes(charity.id);
          return (
            <button
              key={charity.id}
              className={"charity-card" + (active ? " selected" : "")}
              aria-pressed={active}
              onClick={() => {
                setSaved(false);
                setSelected((current) => {
                  if (current.includes(charity.id))
                    return current.filter((id) => id !== charity.id);
                  if (current.length >= maxVotes) return current;
                  return [...current, charity.id];
                });
              }}
            >
              <div className="charity-top">
                <span className="category">{charity.category}</span>
                {active && <Check size={16} />}
              </div>
              <strong>{charity.name}</strong>
              <p>{charity.description}</p>
              <span className="fine-print">
                RCN {charity.registered_number}
              </span>
            </button>
          );
        })}
      </div>
      <div className="button-row sticky-actions">
        <button
          className="primary"
          disabled={busy || selected.length === 0}
          onClick={async () => {
            if (!supabase || !dash.round) return;
            setBusy(true);
            const { error } = await supabase.rpc("save_votes", {
              rid: dash.round.id,
              charity_ids: selected,
            });
            setBusy(false);
            if (error) onNotice(error.message);
            else {
              setSaved(true);
              onNotice("Your charity selections are saved.");
            }
          }}
        >
          {busy ? "Saving…" : "Save selections"}
        </button>
        <button
          className="secondary"
          onClick={() => setSuggestOpen((open) => !open)}
        >
          Suggest a charity
        </button>
      </div>
      {saved && (
        <p className="notice" role="status">
          You’re all set. You can come back and change your selections until
          voting closes.
        </p>
      )}
      {suggestOpen && (
        <form
          className="panel stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const fields = new FormData(event.currentTarget);
            const { error } = await supabase.rpc("suggest_charity", {
              charity_name: String(fields.get("name")),
              charity_description: String(fields.get("description")),
              charity_category: String(fields.get("category")),
              charity_website: String(fields.get("website")),
              charity_number: String(fields.get("number")),
            });
            if (error) onNotice(error.message);
            else {
              onNotice("Thanks — an administrator will review this charity.");
              setSuggestOpen(false);
              event.currentTarget.reset();
            }
          }}
        >
          <h2>Suggest a charity</h2>
          <p>
            Suggested charities need approval before they can receive votes.
          </p>
          <label>
            Name
            <input name="name" required maxLength={120} />
          </label>
          <label>
            Category
            <input
              name="category"
              required
              maxLength={80}
              placeholder="Community support"
            />
          </label>
          <label>
            Short description
            <textarea name="description" required maxLength={600} rows={3} />
          </label>
          <label>
            Website
            <input name="website" type="url" required placeholder="https://" />
          </label>
          <label>
            Registered charity number
            <input name="number" required maxLength={40} />
          </label>
          <button className="secondary">Submit suggestion</button>
        </form>
      )}
    </div>
  );
}
