"use client";

import { useState } from "react";

const tasks = ["Confirm the photographer", "Choose the Sangeet playlist", "Send invitations"];

export function SampleChecklist() {
  const [done, setDone] = useState([false, false, true]);
  return (
    <fieldset>
      <legend className="mb-sm font-semibold">Try the family checklist</legend>
      {tasks.map((task, i) => (
        <label key={task} className="flex min-h-14 cursor-pointer items-center gap-md border-t border-outline text-sm">
          <input type="checkbox" checked={done[i]} className="size-5 accent-primary"
            onChange={() => setDone(values => values.map((v, j) => i === j ? !v : v))} />
          {done[i] ? <s className="text-on-surface-secondary">{task}</s> : task}
        </label>
      ))}
      <p aria-live="polite" className="text-sm text-on-surface-secondary">
        {done.filter(Boolean).length} of 3 sample tasks complete
      </p>
    </fieldset>
  );
}
