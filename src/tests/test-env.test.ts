import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTestDatabaseUrl } from "./test-env";

describe("trava do banco de testes", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("recusa rodar sem TEST_DATABASE_URL", () => {
		vi.stubEnv("TEST_DATABASE_URL", "");

		expect(() => resolveTestDatabaseUrl()).toThrow(/TEST_DATABASE_URL/);
	});

	it("recusa banco remoto", () => {
		vi.stubEnv("TEST_DATABASE_URL", "postgresql://usuario:senha@db.exemplo.com:5432/techstation_test");

		expect(() => resolveTestDatabaseUrl()).toThrow(/banco local/);
	});

	it("recusa banco local cujo nome não indica teste", () => {
		vi.stubEnv("TEST_DATABASE_URL", "postgresql://usuario:senha@localhost:5432/techstation");

		expect(() => resolveTestDatabaseUrl()).toThrow(/conter "test"/);
	});

	it("aceita banco local de teste", () => {
		const url = "postgresql://usuario:senha@127.0.0.1:5432/techstation_test";

		vi.stubEnv("TEST_DATABASE_URL", url);

		expect(resolveTestDatabaseUrl()).toBe(url);
	});
});
