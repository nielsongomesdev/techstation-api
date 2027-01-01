import { buildApp } from "./app";
import { env } from "./config/env";

const startServer = async () => {
	const app = await buildApp();

	try {
		await app.listen({ port: env.port, host: env.host });
		console.log(`🚀 Server running at http://localhost:${env.port}`);
		console.log(`📚 API Docs at http://localhost:${env.port}/api-docs`);
	} catch (err) {
		app.log.error(err);
		process.exit(1);
	}
};

startServer();
