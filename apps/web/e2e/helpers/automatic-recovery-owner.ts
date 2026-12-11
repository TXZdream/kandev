import type { Page } from "@playwright/test";

export async function failAutomaticRecovery(page: Page, taskId: string, sessionId: string) {
  const attempts = { resume: 0, restore: 0, status: 0, manual: 0, finishManual: () => {} };
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      if (typeof message !== "string") return server.send(message);
      for (const part of message.split("\n").filter(Boolean)) {
        const frame = JSON.parse(part);
        if (frame.type !== "request" || frame.payload?.session_id !== sessionId) {
          server.send(part);
          continue;
        }
        let payload;
        if (frame.action === "session.recover") {
          attempts.manual++;
          attempts.finishManual = () =>
            socket.send(
              JSON.stringify({
                id: frame.id,
                type: "response",
                action: frame.action,
                payload: { success: false, error: "Manual resume transport failed" },
              }),
            );
          continue;
        } else if (frame.action === "task.session.status") {
          attempts.status++;
          payload = {
            task_id: taskId,
            session_id: sessionId,
            state: "FAILED",
            is_agent_running: false,
            is_resumable: true,
            needs_resume: true,
            auto_resume_allowed: true,
          };
        } else if (frame.action === "session.launch") {
          const restore = frame.payload.intent === "restore_workspace";
          if (restore) attempts.restore++;
          else attempts.resume++;
          payload = {
            success: false,
            task_id: taskId,
            session_id: sessionId,
            state: "FAILED",
            error: restore
              ? "Automatic workspace restore failed"
              : "Automatic resume transport failed",
          };
        } else {
          server.send(part);
          continue;
        }
        socket.send(
          JSON.stringify({ id: frame.id, type: "response", action: frame.action, payload }),
        );
      }
    });
    server.onMessage((message) => socket.send(message));
  });
  return attempts;
}
