import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import scalar from "@scalar/fastify-api-reference";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import { env } from "./config/env";
import productRoutes from "./routes/products.routes";
import categoryRoutes from "./routes/categories.routes";
import orderRoutes from "./routes/orders.routes";
import authRoutes from "./routes/auth.routes";
import { errorHandler } from "./middlewares/error.middleware";
import { AUTH_COOKIE_NAME, SESSION_DURATION_IN_SECONDS } from "./utils/auth-cookie";
import { AppError, ForbiddenError } from "./utils/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

interface BuildAppOptions {
	rateLimit?: boolean;
}

const isSameHost = (origin: string, host: string | undefined) => {
	try {
		return host !== undefined && new URL(origin).host === host;
	} catch {
		return false;
	}
};

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
	const fastify = Fastify({
		trustProxy: env.trustProxy,
		logger: {
			level: env.logLevel,
			serializers: {
				req(request) {
					return {
						method: request.method,
						url: request.url,
					};
				},
				res(reply) {
					return {
						statusCode: reply.statusCode,
					};
				},
			},
		},
	});

	fastify.setErrorHandler(errorHandler);

	fastify.register(fastifyCookie);

	fastify.register(jwt, {
		secret: env.jwtSecret,
		sign: {
			expiresIn: SESSION_DURATION_IN_SECONDS,
		},
		cookie: {
			cookieName: AUTH_COOKIE_NAME,
			signed: false,
		},
	});

	fastify.register(cors, {
		origin: [...env.corsOrigins],
		credentials: true,
		methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
	});

	fastify.register(helmet, {
		contentSecurityPolicy: false,
	});

	if (options.rateLimit !== false) {
		await fastify.register(rateLimit, {
			global: true,
			max: 300,
			timeWindow: "1 minute",
			errorResponseBuilder: () => new AppError("Muitas requisições. Tente novamente em instantes.", 429),
		});
	}

	fastify.addHook("onRequest", async (request) => {
		if (SAFE_METHODS.has(request.method)) {
			return;
		}

		const origin = request.headers.origin;

		if (!origin) {
			return;
		}

		const normalizedOrigin = origin.replace(/\/+$/, "");

		if (env.corsOrigins.includes(normalizedOrigin) || isSameHost(origin, request.headers.host)) {
			return;
		}

		throw new ForbiddenError("Origem não permitida");
	});

	fastify.register(swagger, {
		openapi: {
			openapi: "3.0.0",
			info: {
				title: "TechStation API",
				description: "TechStation API",
				version: "1.0.0",
			},
			servers: [],
			components: {
				securitySchemes: {
					bearerAuth: {
						type: "http",
						scheme: "bearer",
						bearerFormat: "JWT",
						description: "Autenticação via token JWT",
					},
				},
			},
		},
	});

	fastify.register(scalar, {
		routePrefix: "/api-docs",
		configuration: {
			theme: "default",
		},
	});

	fastify.register(productRoutes, { prefix: "/products" });
	fastify.register(categoryRoutes, { prefix: "/categories" });
	fastify.register(orderRoutes, { prefix: "/orders" });
	fastify.register(authRoutes, { prefix: "/auth" });

	fastify.get("/", async () => {
		return {
			message: "TechStation API",
			version: "1.0.0",
			status: "running",
		};
	});

	fastify.get("/health", async () => {
		return {
			status: "ok",
			timestamp: new Date().toISOString(),
		};
	});

	await fastify.ready();

	return fastify;
}
