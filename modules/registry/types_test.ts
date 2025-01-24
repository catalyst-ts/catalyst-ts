import { expect } from "@std/expect";
import { describe, it } from "@std/testing/bdd";

import {
  $optional,
  $required,
  EventContext,
  isValidComponentKey,
  OPTIONAL_TOKEN,
  REQUIRED_TOKEN,
  Scope,
} from "./types.ts";

describe("Types", () => {
  describe("ComponentKey Validation", () => {
    it("should validate symbol keys", () => {
      const symbolKey = Symbol("test");
      expect(isValidComponentKey(symbolKey)).toBe(true);
    });

    it("should validate valid string keys", () => {
      const validKeys = [
        "myService",
        "my-service",
        "my:service",
        "my/service",
        "my.service",
        "service{param}",
        "a123",
      ];

      for (const key of validKeys) {
        expect(isValidComponentKey(key)).toBe(true);
      }
    });

    it("should reject invalid string keys", () => {
      const invalidKeys = [
        "",
        "123service",
        "my service",
        "my@service",
        "my#service",
        "_service",
      ];

      for (const key of invalidKeys) {
        expect(isValidComponentKey(key)).toBe(false);
      }
    });
  });

  describe("Scope", () => {
    it("should have correct scope values", () => {
      expect(Scope.Application).toBe("Application");
      expect(Scope.Event).toBe("Event");
      expect(Scope.Prototype).toBe("Prototype");
    });
  });

  describe("Tokens", () => {
    it("should have correct required token symbol", () => {
      expect(REQUIRED_TOKEN.toString()).toBe(
        "Symbol(@catalyst/registry.types.REQUIRED_TOKEN)",
      );
      expect($required()).toBe(REQUIRED_TOKEN);
    });

    it("should have correct optional token symbol", () => {
      expect(OPTIONAL_TOKEN.toString()).toBe(
        "Symbol(@catalyst/registry.types.OPTIONAL_TOKEN)",
      );
      expect($optional()).toBe(OPTIONAL_TOKEN);
    });
  });

  describe("Type Interfaces", () => {
    // Test EventContext interface
    it("should allow creating valid event context", () => {
      const event: EventContext = {
        eventId: "123",
        customField: "value",
      };
      expect(event.eventId).toBe("123");
      expect(event.customField).toBe("value");
    });
  });
});
