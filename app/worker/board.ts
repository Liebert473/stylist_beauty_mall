import { DurableObject } from 'cloudflare:workers'

/** Keeps every open staff screen in step. Sockets sleep between messages, so an idle board costs nothing. */
export class Board extends DurableObject {
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    return new Response(null, { status: 101, webSocket: pair[0] })
  }
  /** Says only that something changed; each screen then loads what its own role may see. */
  async changed(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send('changed') } catch { /* already gone */ }
    }
  }
  override async webSocketMessage(): Promise<void> {}
  override async webSocketClose(ws: WebSocket, code: number): Promise<void> { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* closed */ } }
}
