import { describe, expect, it } from "vitest";
import { pushConfig, pushEndpoint } from "../src/notifications/transport.js";

describe("notification transport boundaries", () => {
  it("accepts only supported secure provider endpoints", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/example",
      "https://updates.push.services.mozilla.com/wpush/v2/example",
      "https://web.push.apple.com/example",
    ])
      expect(pushEndpoint(endpoint)).not.toBeNull();
    for (const endpoint of [
      "http://fcm.googleapis.com/example",
      "https://127.0.0.1/example",
      "https://fcm.googleapis.com.attacker.test/example",
      "https://attacker.test/fcm.googleapis.com",
      "https://user@fcm.googleapis.com/example",
      "https://fcm.googleapis.com:8443/example",
      "https://[::1]/example",
      "https://localhost/example",
      "https://169.254.169.254/example",
      "https://web.push.apple.com.attacker.test/example",
    ])
      expect(pushEndpoint(endpoint)).toBeNull();
  });
  it("keeps native push disabled without explicit valid configuration", () => {
    expect(pushConfig({})).toBeUndefined();
    expect(pushConfig({ PROBU_PUSH_ENABLED: "0" })).toBeUndefined();
  });
});
