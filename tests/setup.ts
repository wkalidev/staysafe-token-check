import { beforeEach } from "vitest";
import { resetCircuitBreakers } from "@/lib/net/breaker";

// Circuit breakers live in module state per instance: every test starts with all circuits closed.
beforeEach(() => resetCircuitBreakers());
