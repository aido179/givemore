export type Route =
  | { name: "landing" }
  | { name: "auth"; mode: "signin" | "signup" }
  | { name: "invite"; token: string }
  | { name: "home" }
  | { name: "group"; id: string }
  | { name: "vote"; id: string }
  | { name: "history"; id: string }
  | { name: "account" }
  | { name: "admin" }
  | { name: "interest" }
  | { name: "request-group" };

export function parseRoute(pathname = location.pathname): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "landing" };
  if (path === "/sign-in") return { name: "auth", mode: "signin" };
  if (path === "/register") return { name: "auth", mode: "signup" };
  if (path === "/home") return { name: "home" };
  if (path === "/account") return { name: "account" };
  if (path === "/admin") return { name: "admin" };
  if (path === "/interest") return { name: "interest" };
  if (path === "/request-group") return { name: "request-group" };
  const invite = path.match(/^\/invite\/([^/]+)$/);
  if (invite) return { name: "invite", token: decodeURIComponent(invite[1]) };
  const vote = path.match(/^\/groups\/([^/]+)\/vote$/);
  if (vote) return { name: "vote", id: decodeURIComponent(vote[1]) };
  const history = path.match(/^\/groups\/([^/]+)\/history$/);
  if (history) return { name: "history", id: decodeURIComponent(history[1]) };
  const group = path.match(/^\/groups\/([^/]+)$/);
  if (group) return { name: "group", id: decodeURIComponent(group[1]) };
  return { name: "landing" };
}

export function pathFor(route: Route): string {
  switch (route.name) {
    case "landing":
      return "/";
    case "auth":
      return route.mode === "signup" ? "/register" : "/sign-in";
    case "invite":
      return `/invite/${encodeURIComponent(route.token)}`;
    case "home":
      return "/home";
    case "group":
      return `/groups/${encodeURIComponent(route.id)}`;
    case "vote":
      return `/groups/${encodeURIComponent(route.id)}/vote`;
    case "history":
      return `/groups/${encodeURIComponent(route.id)}/history`;
    case "account":
      return "/account";
    case "admin":
      return "/admin";
    case "interest":
      return "/interest";
    case "request-group":
      return "/request-group";
  }
}

export function navigate(route: Route, replace = false) {
  const path = pathFor(route);
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const INVITE_KEY = "givemore-invite-token";

export function rememberInvite(token: string | null) {
  if (!token) sessionStorage.removeItem(INVITE_KEY);
  else sessionStorage.setItem(INVITE_KEY, token);
}

export function rememberedInvite(): string | null {
  return sessionStorage.getItem(INVITE_KEY);
}

export const INVITE_SHARE_TEXT =
  "We're trying givemore.ie — a way for friends to pool small charitable contributions and choose which charities to support together. Join our group and help decide where the money goes.";

export function whatsappShareUrl(inviteUrl: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${INVITE_SHARE_TEXT}\n\n${inviteUrl}`)}`;
}
