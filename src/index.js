export default {
  async fetch(request, env) {
    const auth = request.headers.get("Authorization") || "";
    const expected = "Basic " + btoa(env.SITE_USER + ":" + env.SITE_PASSWORD);
    if (!env.SITE_PASSWORD || auth !== expected) {
      return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Calendari"' } });
    }
    return env.ASSETS.fetch(request);
  }
};
