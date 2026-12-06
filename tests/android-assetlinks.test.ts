import { describe, expect, it } from "bun:test";
import assetLinks from "../public/.well-known/assetlinks.json";

describe("Android website association", () => {
  it("authorizes the distributed Android package and signing certificate", () => {
    expect(assetLinks).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "shop.bazardobie.twa",
          sha256_cert_fingerprints: [
            "10:7A:FE:8A:C2:74:6D:DA:15:4A:9B:EC:58:2D:4B:31:FE:A5:73:2C:A0:AE:CD:38:BE:DA:79:70:67:A6:8A:F0",
          ],
        },
      },
    ]);
  });
});