import { useEffect } from "react";
import { navigate } from "./lib/routes";

/** Voting lives on the group page after allocation. */
export function VotePage({ groupId }: { groupId: string; onNotice: (message: string) => void }) {
  useEffect(() => {
    navigate({ name: "group", id: groupId }, true);
  }, [groupId]);

  return (
    <div className="page">
      <p>Opening the group vote…</p>
    </div>
  );
}
