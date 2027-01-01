const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export const TEST_JWT_SECRET = "segredo-somente-para-testes-automatizados-0123456789";

export const resolveTestDatabaseUrl = (): string => {
	const url = process.env.TEST_DATABASE_URL;

	if (!url) {
		throw new Error(
			"Defina TEST_DATABASE_URL com um banco PostgreSQL local exclusivo para testes. Os testes apagam todos os dados desse banco."
		);
	}

	let parsed: URL;

	try {
		parsed = new URL(url);
	} catch {
		throw new Error("TEST_DATABASE_URL não é uma URL válida.");
	}

	if (!LOCAL_HOSTS.has(parsed.hostname)) {
		throw new Error("TEST_DATABASE_URL precisa apontar para um banco local (localhost). Os testes não rodam contra banco remoto.");
	}

	const databaseName = parsed.pathname.replace(/^\//, "");

	if (!databaseName.toLowerCase().includes("test")) {
		throw new Error('O nome do banco em TEST_DATABASE_URL precisa conter "test", por exemplo techstation_test.');
	}

	return url;
};

export const applyTestEnvironment = (): void => {
	process.env.DATABASE_URL = resolveTestDatabaseUrl();
	process.env.NODE_ENV = "test";
	process.env.JWT_SECRET = TEST_JWT_SECRET;
	process.env.LOG_LEVEL = "silent";
	process.env.CORS_ORIGINS = "http://localhost:5173";
	process.env.GOOGLE_CLIENT_ID = "";
	process.env.TRUST_PROXY = "false";
	delete process.env.AUTH_COOKIE_SAMESITE;
};
