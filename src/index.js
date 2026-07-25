/**
 * Cloudflare Workers to store/supply solar information.
 *
 * - Run `npx wrangler dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npx wrangler deploy` to publish your worker
 *
 * Created using : https://developers.cloudflare.com/workers/get-started/guide/ 
 *
 */

export default {
	async fetch(request, env, ctx) {

    // Ensure user is allowed!
    if (!safeEqual(request.headers.get("X-User-Token"), env.USER_TOKEN)) {
      	return cors(new Response("Unauthorized", { status: 401 }));
    }

	if (request.method === "OPTIONS") {
		console.log("options");	
		return cors(new Response(null, { status: 204 }));
	}

	// Rate limiting middleware (simplified)
	const clientIP = request.headers.get('CF-Connecting-IP')

	const { success } = await env.MY_RATE_LIMITER.limit({ key: clientIP});
	if (!success) {
		return cors(new Response(`429 Failure – rate limit exceeded for ${clientIP}`, { status: 429 }));
	}

	// Now we've reached here lets see what we want to do
    const url = new URL(request.url);
    const path = url.pathname;
    const host = url.hostname;

    const stub = env.SOLAR.get(env.SOLAR.idFromName("singleton"));
	
	// Solar POST from Pi
    if (path === "/sync" && request.method === "POST") {
      return stub.fetch("https://do/sync", { method: "POST", body: await request.text() });
    }

    // ---------- Web page requests ----------
    if (path === "/status" && request.method === "GET") {
      return cors(await stub.fetch("https://do/status"));
    }

    if (path === "/history" && request.method === "GET") {
      return cors(await stub.fetch("https://do/history"));
    }

    return new Response("Not Found", { status: 404 });
  },
};

// Constant-time comparison (avoids token timing attacks)
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function cors(resp) {
  const r = new Response(resp.body, resp);
  r.headers.set("Access-Control-Allow-Origin", "*");
  r.headers.set("Access-Control-Allow-Headers", "X-User-Token, Content-Type");
  r.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  return r;
}

// ============================================================================
//  Durable Object: shared state, serialized access (consistency + atomicity)
// ============================================================================
export class SolarState {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.data = null;
  }

  async load() {
	  //this.storage.deleteAll(); // clear all data on startup - so we can start again and test.

    if (!this.data) {
      this.data = (await this.storage.get("data")) || {
        total: 0,
		    pvnow: 0,
        lastSeen: 0,
        battery: "battery_unknown",
        time: 0,
        usedtoday: "used_unknown",
        hotwater: "hotwater_unknown",
        history: [],
      };
    }
    if (!this.data.history) this.data.history = [];
    return this.data;
  }

  // Event log (rolling 72 h, cap 200). Stores type + server time.
  logEvent(type, now) {
    this.data.history.push({ t: type, ts: now });
    const cutoff = now - 72 * 3600 * 1000;
    this.data.history = this.data.history.filter(e => e.ts >= cutoff).slice(-200);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const data = await this.load();
    const now = Date.now();

	  // console.log(data);
	  //{"pvnow": "2484", "total": "18.4", "time": "1784989027693", "usedtoday": "", "hotwater": "", "battery": ""}


    // Pi: publish data, read and CONSUME command
    if (path === "/sync") {
      const body = await request.json().catch(() => ({}));
	  
      // console.log("sync: ", body);

      data.pvnow = parseFloat(body.pvnow) || 0;
      data.total = parseFloat(body.total) || 0;
      data.usedtoday = parseFloat(body.usedtoday) || "unknown";
      data.hotwater = parseFloat(body.hotwater) || "unknown";
      data.battery = body.battery || "unknown";
      data.lastSeen = now;
      data.time = body.time;
	  
      // Log (Pi events) if required.
  	  this.logEvent("solar-update", now);

      // battery is LOW or OK
      if (body.battery === "LOW") {
        this.logEvent("battery_low", now);
      } else if (body.battery === "OK") {
        this.logEvent("battery_ok", now);
      } else {
        this.logEvent("battery_unknown", now);
      }

	    await this.storage.put("data", data);
      return new Response("Ok", { status: 200 });
    }

    // Web page: read state
    if (path === "/status") {
      const online = data.lastSeen > 0 && now - data.lastSeen < 90_000; // < 90 s
      return Response.json({
        time: data.time,
        total: data.total,
        pvnow: data.pvnow,
		    usedtoday: data.usedtoday,
		    hotwater: data.hotwater,
		    battery: data.battery,
        ageSec: data.lastSeen ? Math.floor((now - data.lastSeen) / 1000) : null,
      });
    }

    // Web page: event log (rolling 72 h)
    if (path === "/history") {
      const cutoff = now - 72 * 3600 * 1000;
      return Response.json({ events: (data.history || []).filter(e => e.ts >= cutoff) });
    }

    return new Response("Not Found", { status: 404 });
  }
}