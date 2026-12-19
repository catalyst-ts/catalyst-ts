# End-to-end tests

Tests only, not a package. They run the modules together, as an application uses them: an HTTP controller and
message receivers against `InMemoryChannel` and a plain `Request → Response` function. This is the exit criterion
of Phase 0 in the [roadmap](../../docs/ROADMAP.md).
