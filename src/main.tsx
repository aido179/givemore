import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { User } from "@supabase/supabase-js";
import { LogOut, Shield } from "lucide-react";
import { AccountSettings } from "./AccountSettings";
import { AdminPage } from "./AdminPage";
import { AuthPage } from "./AuthPage";
import { GroupDashboard } from "./GroupDashboard";
import { HistoryPage } from "./HistoryPage";
import { HomePage } from "./HomePage";
import { InterestForm } from "./InterestForm";
import { InvitePage } from "./InvitePage";
import { Landing } from "./Landing";
import { Logo } from "./Logo";
import { RequestGroup } from "./RequestGroup";
import { VotePage } from "./VotePage";
import {
  navigate,
  parseRoute,
  rememberedInvite,
  rememberInvite,
  type Route,
} from "./lib/routes";
import { eurosFromCents } from "./lib/money";
import { applyTheme } from "./lib/themes";
import { supabase } from "./supabase";
import type { Profile } from "./types";
import "./style.css";

function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute());
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [notice, setNotice] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  useEffect(() => {
    applyTheme("atlantic");
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function refreshProfile() {
    if (!supabase || !user) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("id,name,email,is_admin,balance_cents")
      .eq("id", user.id)
      .maybeSingle();
    setProfile(data as Profile | null);
  }

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }
    void refreshProfile();
  }, [user]);

  useEffect(() => {
    if (!ready) return;
    if (user && route.name === "landing") {
      const invite = rememberedInvite();
      if (invite) navigate({ name: "invite", token: invite }, true);
      else navigate({ name: "home" }, true);
    }
    if (
      !user &&
      [
        "home",
        "group",
        "vote",
        "history",
        "account",
        "admin",
        "request-group",
      ].includes(route.name)
    ) {
      navigate({ name: "auth", mode: "signin" }, true);
    }
  }, [ready, user, route]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const name =
    profile?.name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "there";

  const authedShell =
    ready &&
    user &&
    !["landing", "auth", "invite", "interest"].includes(route.name);

  return (
    <div className={authedShell ? "app" : undefined}>
      {!ready ? (
        <div className="loading">
          <Logo />
          <p>Loading…</p>
        </div>
      ) : (
        <>
          {authedShell && (
            <header className="topbar">
              <button
                className="logo-button"
                onClick={() => navigate({ name: "home" })}
              >
                <Logo compact />
              </button>
              <nav className="top-nav">
                <button
                  className="text-link"
                  onClick={() => navigate({ name: "home" })}
                >
                  Groups
                </button>
                <button
                  className="text-link"
                  onClick={() => navigate({ name: "account" })}
                >
                  Account
                </button>
                {profile?.is_admin && (
                  <button
                    className="text-link"
                    onClick={() => navigate({ name: "admin" })}
                  >
                    <Shield size={16} /> Admin
                  </button>
                )}
                <button
                  className="secondary compact"
                  onClick={async () => {
                    rememberInvite(null);
                    await supabase?.auth.signOut();
                    navigate({ name: "landing" }, true);
                  }}
                >
                  <LogOut size={16} />
                  Sign out
                </button>
              </nav>
            </header>
          )}
          {notice && (
            <div className="toast" role="status">
              {notice}
            </div>
          )}
          {route.name === "landing" && <Landing />}
          {route.name === "interest" && <InterestForm />}
          {route.name === "auth" && (
            <AuthPage
              mode={route.mode}
              notice={authNotice}
              onNotice={setAuthNotice}
            />
          )}
          {route.name === "invite" && (
            <InvitePage token={route.token} user={user} />
          )}
          {route.name === "home" && user && (
            <HomePage
              name={name}
              balanceCents={profile?.balance_cents ?? 0}
            />
          )}
          {route.name === "group" && user && (
            <GroupDashboard
              groupId={route.id}
              onNotice={setNotice}
              onBalanceChange={() => void refreshProfile()}
            />
          )}
          {route.name === "vote" && user && (
            <VotePage groupId={route.id} onNotice={setNotice} />
          )}
          {route.name === "history" && user && (
            <HistoryPage groupId={route.id} onNotice={setNotice} />
          )}
          {route.name === "request-group" && user && (
            <RequestGroup onNotice={setNotice} />
          )}
          {route.name === "admin" &&
            user &&
            (profile?.is_admin ? (
              <AdminPage onNotice={setNotice} />
            ) : (
              <div className="page">
                <p className="notice">Administrator access required.</p>
              </div>
            ))}
          {route.name === "account" && user && (
            <div className="page">
              <section className="panel" aria-labelledby="account-heading">
                <h2 id="account-heading">Your account</h2>
                <p>{profile?.email || user.email}</p>
                <p className="notice">
                  Available balance:{" "}
                  <strong>
                    {eurosFromCents(profile?.balance_cents ?? 0)}
                  </strong>
                  . Share it across your groups and causes. In this pilot, only
                  an administrator can top up balances (no card payments yet).
                </p>
                {profile && (
                  <AccountSettings
                    name={profile.name}
                    onNameSaved={(saved) =>
                      setProfile({ ...profile, name: saved })
                    }
                  />
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
