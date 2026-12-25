import { useEffect, useState } from "react";
import { z } from "zod";
export function Alerts({ token }: { token?: string }) {
  const [key, configure] = useState<string | null>(null),
    [subscription, remember] = useState<PushSubscription | null>(null),
    [notice, say] = useState("Checking wicket alerts…"),
    [busy, set] = useState(false);
  useEffect(() => {
    let active = true;
    async function check() {
      if (
        !(
          "serviceWorker" in navigator &&
          "PushManager" in window &&
          "Notification" in window
        )
      ) {
        say("Wicket alerts unsupported in this browser.");
        return;
      }
      const data = z
        .object({ publicKey: z.string().nullable() })
        .parse(await (await fetch("/api/push/key")).json());
      const registration = await navigator.serviceWorker.getRegistration();
      const sub = await registration?.pushManager.getSubscription();
      if (active) {
        configure(data.publicKey);
        remember(sub ?? null);
        say(
          !data.publicKey
            ? "Wicket alerts unavailable."
            : !registration
              ? "Reload once to finish setup."
              : Notification.permission === "denied"
                ? "Notifications blocked in browser settings."
                : sub
                  ? "Wicket alerts registered on this browser."
                  : "Receive a notification for each wicket.",
        );
      }
    }
    check().catch(() => {
      if (active) say("Wicket alerts unavailable.");
    });
    return () => {
      active = false;
    };
  }, []);
  async function toggle() {
    if (busy) return;
    set(true);
    try {
      const options: RequestInit = {
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
      };
      if (subscription) {
        const r = await fetch("/api/push/subscription", {
          ...options,
          method: "DELETE",
          body: JSON.stringify(subscription),
        });
        if (!r.ok) {
          say("Could not revoke. Check your session and retry.");
          return;
        }
        await subscription.unsubscribe();
        remember(null);
        say("Wicket alerts off.");
        return;
      }
      if (!key) return;
      if ((await Notification.requestPermission()) !== "granted") {
        say("Notifications not allowed.");
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) {
        say("Reload to finish setup.");
        return;
      }
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      try {
        const r = await fetch("/api/push/subscription", {
          ...options,
          method: "POST",
          body: JSON.stringify(sub),
        });
        if (!r.ok) throw Error("Subscription unavailable");
        remember(sub);
        say("Wicket alerts on.");
      } catch {
        await sub.unsubscribe();
        say("Registration failed. Check your session.");
      }
    } catch {
      say("Could not update notifications. Check browser settings.");
    } finally {
      set(false);
    }
  }
  return (
    <>
      <p role="status">{notice}</p>
      {(key || subscription) && (
        <button disabled={busy} onClick={toggle}>
          {subscription ? "Turn off wicket alerts" : "Enable wicket alerts"}
        </button>
      )}
    </>
  );
}
