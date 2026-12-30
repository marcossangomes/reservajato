/**
 * US21 Android config regressions from the security review (M21-05) and the Play data-safety form:
 * no app data backup, only the permissions the app needs, background location never.
 */
import { describe, expect, it } from "vitest";
import { androidConfig } from "../../mobile/config/android";

describe("mobile/config/android.ts", () => {
  it("M21-05: Android backup of app data is off", () => {
    expect(androidConfig.allowBackup).toBe(false);
  });

  it("asks only for notifications and foreground location; blocks background location, camera and microphone", () => {
    expect([...(androidConfig.permissions ?? [])].sort()).toEqual([
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.POST_NOTIFICATIONS",
    ]);
    expect(androidConfig.blockedPermissions).toEqual(
      expect.arrayContaining([
        "android.permission.ACCESS_BACKGROUND_LOCATION",
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
      ]),
    );
  });

  it("uses the agreed package id", () => {
    expect(androidConfig.package).toBe("br.com.reservajato.app");
  });
});
