import "dotenv/config";
import { afterAll } from "vitest";
import { applyTestEnvironment } from "./test-env";

applyTestEnvironment();

afterAll(async () => {
	const { prisma } = await import("../utils/prisma");

	await prisma.$disconnect();
});
