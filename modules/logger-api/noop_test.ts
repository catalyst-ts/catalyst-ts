import { assertEquals, assertExists } from "@std/assert";
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd";
import { assertSpyCall, assertSpyCalls, restore, spy } from "@std/testing/mock";

import {
  EventInformation,
  Logger,
  LoggerFactoryOptions,
  LoggerOptions,
  Severity,
} from "./api.ts";
import {
  NoopLogger,
  NoopLoggerFactory,
  NoopLoggerFactoryProvider,
} from "./noop.ts";
import { _diag } from "./internal.ts";

type DiagType = typeof _diag;

describe("NoopLoggerFactoryProvider", () => {
  let provider: NoopLoggerFactoryProvider;

  beforeEach(() => {
    provider = new NoopLoggerFactoryProvider();
  });

  afterEach(() => {
    restore();
  });

  describe("getLoggerFactory", () => {
    it("should create a NoopLoggerFactory with correct diagnostics", () => {
      const diagTraceSpy = spy(_diag, "trace") as ReturnType<
        typeof spy<DiagType>
      >;
      const diagWarnSpy = spy(_diag, "warn") as ReturnType<
        typeof spy<DiagType>
      >;

      const name = "test-logger";
      const version = "1.0.0";
      const options: LoggerFactoryOptions = { schemaUrl: "test-schema" };

      const factory = provider.getLoggerFactory(name, version, options);

      assertExists(factory);
      assertEquals(factory instanceof NoopLoggerFactory, true);

      // Verify diagnostic logs
      assertSpyCalls(diagTraceSpy, 1);
      assertSpyCall(diagTraceSpy, 0, {
        args: ["NoopLoggerFactoryProvider::getLoggerFactory", {
          name,
          version,
          options,
        }],
      });
      assertSpyCalls(diagWarnSpy, 1);
      assertSpyCall(diagWarnSpy, 0, {
        args: ["Creating a NoopLoggerFactory, no logs will be emitted"],
      });
    });
  });
});

describe("NoopLoggerFactory", () => {
  let factory: NoopLoggerFactory;

  beforeEach(() => {
    factory = new NoopLoggerFactory();
  });

  afterEach(() => {
    restore();
  });

  describe("createLogger", () => {
    it("should create a NoopLogger with correct diagnostics", () => {
      const diagTraceSpy = spy(_diag, "trace") as ReturnType<
        typeof spy<DiagType>
      >;

      const options: LoggerOptions = {
        scope: "test-scope",
        attributes: { key: "value" },
      };

      const logger = factory.createLogger(options);

      assertExists(logger);
      assertEquals(logger instanceof NoopLogger, true);

      // Verify diagnostic logs
      assertSpyCalls(diagTraceSpy, 1);
      assertSpyCall(diagTraceSpy, 0, {
        args: ["NoopLoggerFactory::createLogger", { options }],
      });
    });
  });
});

describe("NoopLogger", () => {
  let logger: NoopLogger;

  beforeEach(() => {
    logger = new NoopLogger();
  });

  afterEach(() => {
    restore();
  });

  describe("span context operations", () => {
    it("should handle span context operations with correct diagnostics", () => {
      const diagTraceSpy = spy(_diag, "trace") as ReturnType<
        typeof spy<DiagType>
      >;

      const context = {
        traceId: "test-trace-id",
        spanId: "test-span-id",
        traceFlags: 1,
      };

      logger.setSpanContext(context);
      logger.clearSpanContext();

      assertSpyCalls(diagTraceSpy, 2);
      assertSpyCall(diagTraceSpy, 0, {
        args: ["NoopLogger::setSpanContext", { context }],
      });
      assertSpyCall(diagTraceSpy, 1, {
        args: ["NoopLogger::clearSpanContext"],
      });
    });
  });

  describe("logging methods", () => {
    const testCases = [
      { method: "trace", severity: Severity.TRACE },
      { method: "debug", severity: Severity.DEBUG },
      { method: "info", severity: Severity.INFO },
      { method: "warn", severity: Severity.WARN },
      { method: "error", severity: Severity.ERROR },
      { method: "fatal", severity: Severity.FATAL },
    ] as const;

    testCases.forEach(({ method, severity }) => {
      it(`should handle ${method} method with correct diagnostics`, () => {
        const diagTraceSpy = spy(_diag, "trace") as ReturnType<
          typeof spy<DiagType>
        >;

        const message = "test message";
        const details = { key: "value" };
        const eventInfo: EventInformation = {
          observedTimestamp: new Date(),
        };

        // Call the logging method
        logger[method](message, details, eventInfo);

        // Verify diagnostic logs
        assertSpyCalls(diagTraceSpy, 1);
        assertSpyCall(diagTraceSpy, 0, {
          args: [`NoopLogger::${method}`, { message, details, eventInfo }],
        });
      });
    });

    it("should handle write method with correct diagnostics", () => {
      const diagTraceSpy = spy(_diag, "trace") as ReturnType<
        typeof spy<DiagType>
      >;

      const severity = Severity.INFO;
      const message = "test message";
      const details = { key: "value" };
      const eventInfo: EventInformation = {
        observedTimestamp: new Date(),
      };

      logger.write(severity, message, details, eventInfo);

      assertSpyCalls(diagTraceSpy, 1);
      assertSpyCall(diagTraceSpy, 0, {
        args: ["NoopLogger::write", { severity, message, details, eventInfo }],
      });
    });
  });
});
