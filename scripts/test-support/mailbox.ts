import { createServer, type Server, type Socket } from "node:net";

interface FakeSmtp {
  server: Server;
  port: number;
  received: { startTls: boolean; authUser: string; authPass: string; from: string; to: string; body: string };
}

/**
 * A throwaway SMTP server: enough of the protocol to prove the client speaks it.
 * `advertiseStartTls` + `closeAfterStartTls` lets a test watch the client demand
 * an upgrade it cannot complete with a self-signed certificate and refuse to
 * send the credential anyway.
 */
export async function startFakeSmtp(
  options: { advertiseStartTls?: boolean; closeAfterStartTls?: boolean; rejectRecipient?: boolean; onMail?: (body: string) => void } = {}
): Promise<FakeSmtp> {
  const state: FakeSmtp = {
    server: createServer(),
    port: 0,
    received: { startTls: false, authUser: "", authPass: "", from: "", to: "", body: "" },
  };

  state.server.on("connection", (socket: Socket) => {
    let buffer = "";
    let dataMode = false;
    let chunk = "";
    // 0 = not authenticating, 1 = waiting for the username, 2 = for the password.
    let authStage = 0;
    socket.setEncoding("utf8");
    socket.write("220 fake.smtp.test ESMTP\r\n");
    socket.on("error", () => {});
    socket.on("data", (data: string) => {
      if (dataMode) {
        chunk += data;
        const end = chunk.indexOf("\r\n.\r\n");
        if (end === -1) return;
        state.received.body = chunk.slice(0, end);
        options.onMail?.(state.received.body);
        dataMode = false;
        chunk = "";
        socket.write("250 2.0.0 queued\r\n");
        return;
      }
      buffer += data;
      for (;;) {
        const index = buffer.indexOf("\r\n");
        if (index === -1) break;
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const upper = line.toUpperCase();

        if (authStage === 1) {
          state.received.authUser = Buffer.from(line, "base64").toString("utf8");
          authStage = 2;
          socket.write("334 UGFzc3dvcmQ6\r\n");
          continue;
        }
        if (authStage === 2) {
          state.received.authPass = Buffer.from(line, "base64").toString("utf8");
          authStage = 0;
          socket.write("235 2.7.0 authenticated\r\n");
          continue;
        }

        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write(
            options.advertiseStartTls
              ? "250-fake.smtp.test\r\n250-STARTTLS\r\n250 AUTH LOGIN\r\n"
              : "250-fake.smtp.test\r\n250 AUTH LOGIN\r\n"
          );
        } else if (upper === "STARTTLS") {
          state.received.startTls = true;
          socket.write("220 go ahead\r\n");
          // A real server would now speak TLS. We cannot present a certificate
          // the client trusts, so the test only needs to see the attempt.
          if (options.closeAfterStartTls) setTimeout(() => socket.destroy(), 20);
        } else if (upper === "AUTH LOGIN") {
          authStage = 1;
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (upper.startsWith("MAIL FROM")) {
          state.received.from = line;
          socket.write("250 2.1.0 ok\r\n");
        } else if (upper.startsWith("RCPT TO")) {
          state.received.to = line;
          socket.write(options.rejectRecipient ? "550 5.1.1 no such mailbox\r\n" : "250 2.1.5 ok\r\n");
        } else if (upper === "DATA") {
          dataMode = true;
          chunk = "";
          socket.write("354 end with <CRLF>.<CRLF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else {
          socket.write("500 5.5.1 unknown\r\n");
        }
      }
    });
  });

  await new Promise<void>((resolve) => state.server.listen(0, "127.0.0.1", resolve));
  const address = state.server.address();
  state.port = typeof address === "object" && address ? address.port : 0;
  return state;
}
