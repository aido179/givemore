import { useState } from "react";
import { centsFromEuroInput } from "./lib/money";
import { supabase } from "./supabase";

const AMOUNTS = [100, 200, 500, 1000];

export function FeedbackPrompt({
  groupId,
  roundId,
  onNotice,
}: {
  groupId: string;
  roundId: string;
  onNotice: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [interestOpen, setInterestOpen] = useState(false);
  const [otherAmount, setOtherAmount] = useState("");

  if (!open && !interestOpen) {
    return (
      <section className="panel soft">
        <h2>Help shape the next round</h2>
        <p>
          Optional feedback and a non-binding note about future contributions.
        </p>
        <div className="button-row">
          <button className="secondary" onClick={() => setInterestOpen(true)}>
            Future contributions
          </button>
          <button className="secondary" onClick={() => setOpen(true)}>
            Short questionnaire
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel soft">
      {interestOpen && (
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const fields = new FormData(event.currentTarget);
            const choice = String(fields.get("amount"));
            const notInterested = choice === "none";
            let amount: number | null = null;
            if (choice === "other") amount = centsFromEuroInput(otherAmount);
            else if (!notInterested) amount = Number(choice);
            if (!notInterested && !amount) {
              onNotice("Enter a monthly amount.");
              return;
            }
            const { error } = await supabase.rpc(
              "submit_contribution_interest",
              {
                gid: groupId,
                rid: roundId,
                amount_cents: amount,
                not_interested: notInterested,
              },
            );
            if (error) onNotice(error.message);
            else {
              onNotice(
                "Thanks. This is a non-binding expression of interest — no payment will be collected.",
              );
              setInterestOpen(false);
            }
          }}
        >
          <h2>Would you fund future rounds yourself?</h2>
          <p>
            This is a non-binding expression of interest. No payment will be
            collected.
          </p>
          <div className="choice-grid">
            {AMOUNTS.map((cents) => (
              <label key={cents} className="choice">
                <input type="radio" name="amount" value={cents} required />€
                {(cents / 100).toFixed(0)} / month
              </label>
            ))}
            <label className="choice">
              <input type="radio" name="amount" value="other" />
              Other
            </label>
            <label className="choice">
              <input type="radio" name="amount" value="none" />
              Not interested at the moment
            </label>
          </div>
          <label>
            Other amount (euro)
            <input
              value={otherAmount}
              onChange={(event) => setOtherAmount(event.target.value)}
              placeholder="3"
            />
          </label>
          <button className="secondary">Save interest</button>
        </form>
      )}
      {open && (
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const fields = new FormData(event.currentTarget);
            const answers = {
              clear: String(fields.get("clear")),
              enjoyed: String(fields.get("enjoyed")),
              again: String(fields.get("again")),
              contribute: String(fields.get("contribute")),
              startGroup: String(fields.get("startGroup")),
              better: String(fields.get("better") || ""),
            };
            const { error } = await supabase.rpc("submit_feedback", {
              gid: groupId,
              rid: roundId,
              answers,
            });
            if (error) onNotice(error.message);
            else {
              onNotice("Thanks for the feedback.");
              setOpen(false);
            }
          }}
        >
          <h2>Quick feedback</h2>
          {[
            ["clear", "Was it clear how group giving works?"],
            ["enjoyed", "Did you enjoy choosing charities as part of a group?"],
            ["again", "Would you participate again?"],
            ["contribute", "Would you contribute your own money?"],
            ["startGroup", "Would you start another giving group?"],
          ].map(([name, label]) => (
            <fieldset key={name}>
              <legend>{label}</legend>
              <label>
                <input type="radio" name={name} value="yes" required /> Yes
              </label>
              <label>
                <input type="radio" name={name} value="somewhat" /> Somewhat
              </label>
              <label>
                <input type="radio" name={name} value="no" /> No
              </label>
            </fieldset>
          ))}
          <label>
            What would make the experience better?
            <textarea name="better" rows={3} maxLength={500} />
          </label>
          <button className="secondary">Send feedback</button>
        </form>
      )}
    </section>
  );
}
