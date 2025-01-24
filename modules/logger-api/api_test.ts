import { assertEquals, assertExists, assertStrictEquals } from "@std/assert";
import { beforeEach, describe, it } from "@std/testing/bdd";

import {
  EventInformation,
  Logger,
  LoggerFactory,
  LoggerFactoryProvider,
  LoggingAPI,
  Severity,
} from "./api.ts";

// Mock Logger implementation
class MockLogger implements Logger {
  public logs: Array<
    {
      severity: Severity;
      message: any;
      details?: any;
      eventInfo?: EventInformation;
    }
  > = [];
  private spanContext?: {
    traceId?: string;
    spanId?: string;
    traceFlags?: number;
  };

  setSpanContext(
    context: { traceId?: string; spanId?: string; traceFlags?: number },
  ): void {
    this.spanContext = context;
  }

  clearSpanContext(): void {
    this.spanContext = undefined;
  }

  write(
    severity: Severity,
    message: any,
    details?: any,
    eventInfo?: EventInformation,
  ): void {
    this.logs.push({ severity, message, details, eventInfo });
  }

  trace(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.TRACE, message, details, eventInfo);
  }

  debug(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.DEBUG, message, details, eventInfo);
  }

  info(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.INFO, message, details, eventInfo);
  }

  warn(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.WARN, message, details, eventInfo);
  }

  error(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.ERROR, message, details, eventInfo);
  }

  fatal(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.FATAL, message, details, eventInfo);
  }
}

// Mock LoggerFactory implementation
class MockLoggerFactory implements LoggerFactory {
  createLogger(): Logger {
    return new MockLogger();
  }
}

// Mock LoggerFactoryProvider implementation
class MockLoggerFactoryProvider implements LoggerFactoryProvider {
  getLoggerFactory(): LoggerFactory {
    return new MockLoggerFactory();
  }
}

describe("LoggingAPI", () => {
  let mockProvider: MockLoggerFactoryProvider;

  beforeEach(() => {
    mockProvider = new MockLoggerFactoryProvider();
  });

  describe("provider management", () => {
    it("should set and get provider correctly", () => {
      const result = LoggingAPI.setGlobalFactoryProvider(mockProvider);
      assertEquals(result, true, "setGlobalFactoryProvider should return true");

      const retrievedProvider = LoggingAPI.getFactoryProvider();
      assertStrictEquals(
        retrievedProvider,
        mockProvider,
        "getFactoryProvider should return the set provider",
      );
    });
  });

  describe("logger creation and usage", () => {
    beforeEach(() => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider);
    });

    it("should create and use logger correctly", () => {
      const factory = LoggingAPI.getLoggerFactory("test-logger", "1.0.0");
      assertExists(factory, "getLoggerFactory should return a logger factory");

      const logger = factory.createLogger();
      assertExists(logger, "createLogger should return a logger");

      const mockLogger = logger as MockLogger;
      logger.info("test message", { detail: "test" });

      assertEquals(
        mockLogger.logs[0].severity,
        Severity.INFO,
        "logger should use correct severity level",
      );
      assertEquals(
        mockLogger.logs[0].message,
        "test message",
        "logger should record message correctly",
      );
      assertEquals(
        mockLogger.logs[0].details,
        { detail: "test" },
        "logger should record details correctly",
      );
    });

    it("should handle all severity levels", () => {
      const logger = LoggingAPI.getLoggerFactory("test-logger")
        .createLogger() as MockLogger;

      const testMessage = "test message";
      const testDetails = { detail: "test" };

      logger.trace(testMessage, testDetails);
      logger.debug(testMessage, testDetails);
      logger.info(testMessage, testDetails);
      logger.warn(testMessage, testDetails);
      logger.error(testMessage, testDetails);
      logger.fatal(testMessage, testDetails);

      const expectedSeverities = [
        Severity.TRACE,
        Severity.DEBUG,
        Severity.INFO,
        Severity.WARN,
        Severity.ERROR,
        Severity.FATAL,
      ];

      logger.logs.forEach((log, index) => {
        assertEquals(
          log.severity,
          expectedSeverities[index],
          `logger should record ${
            expectedSeverities[index].toString()
          } severity correctly`,
        );
      });
    });
  });

  describe("span context management", () => {
    let logger: MockLogger;

    beforeEach(() => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider);
      logger = LoggingAPI.getLoggerFactory("test-logger")
        .createLogger() as MockLogger;
    });

    it("should handle span context operations", () => {
      const testContext = {
        traceId: "test-trace-id",
        spanId: "test-span-id",
        traceFlags: 1,
      };

      logger.setSpanContext(testContext);
      logger.info("test with span");

      logger.clearSpanContext();
      logger.info("test without span");

      assertEquals(logger.logs.length, 2, "should record both logs");
    });
  });

  describe("disable functionality", () => {
    it("should handle disable operation", () => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider);
      LoggingAPI.disable();

      const provider = LoggingAPI.getFactoryProvider();
      const logger = provider.getLoggerFactory("test").createLogger();

      // No-op logger should exist but not throw errors when used
      logger.info("This should not throw");
    });
  });
});
