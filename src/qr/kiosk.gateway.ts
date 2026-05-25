import { Injectable } from "@nestjs/common";
import { Server as HttpServer } from "http";
import { WebSocket, WebSocketServer } from "ws";

export type KioskEvent =
  | { type: "CONNECTED"; inside_count: number }
  | { type: "SCAN_RESULT"; status: "success" | "failure"; inside_count: number };

@Injectable()
export class KioskGateway {
  private readonly clients = new Set<WebSocket>();
  private server?: WebSocketServer;
  private insideCount = 0;

  attach(httpServer: HttpServer): void {
    if (this.server) return;
    this.server = new WebSocketServer({ noServer: true });
    httpServer.on("upgrade", (request, socket, head) => {
      if (request.url !== "/public/ws/kiosk") return;
      this.server!.handleUpgrade(request, socket, head, (ws) => {
        this.clients.add(ws);
        this.send(ws, { type: "CONNECTED", inside_count: this.insideCount });
        ws.on("close", () => this.clients.delete(ws));
        ws.on("error", () => this.clients.delete(ws));
      });
    });
  }

  setInsideCount(count: number): void {
    this.insideCount = count;
  }

  broadcast(message: KioskEvent): void {
    this.insideCount = message.inside_count;
    for (const client of this.clients) {
      this.send(client, message);
    }
  }

  private send(client: WebSocket, message: KioskEvent): void {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message));
  }
}
