"use strict";

const { onRequest } = require("firebase-functions/v2/https");

function healthHandler(request, response) {
  response.set("Cache-Control", "no-store");
  if (request.method !== "GET") {
    return response.set("Allow", "GET").status(405).json({ error: "method_not_allowed" });
  }
  return response.status(200).json({ ok: true });
}

exports.datelineHealth = onRequest({
  region: "asia-southeast1",
  invoker: "private",
  serviceAccount: "dateline-fn-runtime@dateline-bb0ff.iam.gserviceaccount.com",
  maxInstances: 2,
  timeoutSeconds: 10
}, healthHandler);
