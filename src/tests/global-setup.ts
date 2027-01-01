import "dotenv/config";
import { execSync } from "node:child_process";
import { resolveTestDatabaseUrl } from "./test-env";

export default function setup(): void {
	const databaseUrl = resolveTestDatabaseUrl();

	execSync("npx prisma migrate deploy", {
		env: { ...process.env, DATABASE_URL: databaseUrl },
		stdio: "pipe",
	});
}
