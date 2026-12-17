import { useEffect, useRef, useState } from "react";
import { listExecutors } from "@/lib/api/domains/settings-api";
import { testWorkerGitLab } from "@/lib/api/domains/gitlab-api";
import type { TestGitLabConnectionResult } from "@/lib/types/gitlab";

export function useWorkerConnection(workspaceId: string, enabled: boolean, initial = "") {
  const [selected, setSelected] = useState<string>();
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [result, setResult] = useState<TestGitLabConnectionResult>();
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const profile = selected ?? initial;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void listExecutors({ cache: "no-store" })
      .then(({ executors }) => {
        if (active)
          setProfiles(
            executors
              .filter(
                (e) =>
                  e.provider?.identity === "plugin:kandev-plugin-worker:worker" &&
                  e.provider.available,
              )
              .flatMap((e) => e.profiles ?? []),
          );
      })
      .catch(() => {
        if (active) setProfiles([]);
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, [enabled, workspaceId]);
  const select = (id?: string) => {
    generation.current++;
    setSelected(id);
    setResult(undefined);
    setBusy(false);
  };
  const probe = async () => {
    const owner = ++generation.current;
    setBusy(true);
    setResult(undefined);
    try {
      const value = await testWorkerGitLab(profile, { workspaceId });
      if (owner === generation.current) setResult(value);
    } catch {
      if (owner === generation.current) setResult({ ok: false });
    } finally {
      if (owner === generation.current) setBusy(false);
    }
  };
  return {
    profile,
    profiles,
    select,
    probe,
    busy,
    result,
    dirty: profile !== initial || Boolean(result?.ok),
  };
}
