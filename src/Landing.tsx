import { HeroCollage } from "./HeroCollage";
import { Logo } from "./Logo";
import { navigate } from "./lib/routes";

export function Landing() {
  return (
    <div className="landing">
      <header className="landing-top">
        <Logo />
        <div className="landing-actions">
          <button
            className="secondary"
            onClick={() => navigate({ name: "auth", mode: "signin" })}
          >
            Sign in
          </button>
          <button
            className="primary"
            onClick={() => navigate({ name: "interest" })}
          >
            Register interest
          </button>
        </div>
      </header>
      <section className="hero hero-split">
        <div className="hero-copy">
          <p className="eyebrow">Invitation-only pilot</p>
          <h1>Give a little. Together, give more.</h1>
          <p className="lede">
            Create a giving group with your friends, family or colleagues. Pool
            your contributions, choose the causes that matter to you and make a
            bigger difference together.
          </p>
          <p className="pilot-note">
            givemore.ie is currently running an invitation-only pilot. There are
            no card payments yet — each member has an available balance topped
            up by an administrator, then shared across groups and causes.
          </p>
          <div className="hero-actions">
            <button
              className="primary"
              onClick={() => navigate({ name: "auth", mode: "signin" })}
            >
              Sign in
            </button>
            <button
              className="secondary"
              onClick={() => navigate({ name: "interest" })}
            >
              Register interest in the pilot
            </button>
          </div>
        </div>
        <HeroCollage />
      </section>
      <section className="steps" aria-labelledby="how-heading">
        <h2 id="how-heading">How group giving works</h2>
        <ol>
          <li>
            <strong>Join a giving group.</strong>
            <span>Open an invitation from friends, family or colleagues.</span>
          </li>
          <li>
            <strong>Choose your favourite charities.</strong>
            <span>
              Each member picks up to three causes from the directory.
            </span>
          </li>
          <li>
            <strong>Support what your group cares about most.</strong>
            <span>The collective fund is shared across the top charities.</span>
          </li>
        </ol>
      </section>
    </div>
  );
}
