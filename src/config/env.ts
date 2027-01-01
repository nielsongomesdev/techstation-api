import "dotenv/config";
import z from "zod";

const DEFAULT_PRODUCTION_ORIGINS = "https://techstation-ecommerce.vercel.app";
const DEFAULT_DEVELOPMENT_ORIGINS = "http://localhost:5173";
const DEFAULT_PRODUCTION_TRUST_PROXY = "loopback,linklocal,uniquelocal";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
	PORT: z.coerce.number().int().positive().default(3000),
	HOST: z.string().min(1).default("0.0.0.0"),
	LOG_LEVEL: z.string().min(1).default("info"),
	DATABASE_URL: z.string("DATABASE_URL é obrigatória"),
	JWT_SECRET: z.string("JWT_SECRET é obrigatório").min(32, "JWT_SECRET deve ter pelo menos 32 caracteres"),
	CORS_ORIGINS: z.string().optional(),
	TRUST_PROXY: z.string().optional(),
	AUTH_COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).optional(),
	GOOGLE_CLIENT_ID: z.string().optional(),
});

const withoutBlankValues = Object.fromEntries(
	Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== "")
);

const parsed = envSchema.safeParse(withoutBlankValues);

if (!parsed.success) {
	const problems = parsed.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`).join("\n");

	throw new Error(`Variáveis de ambiente inválidas:\n${problems}`);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === "production";

const parseList = (value: string) =>
	value
		.split(",")
		.map((item) => item.trim().replace(/\/+$/, ""))
		.filter((item) => item.length > 0);

const parseTrustProxy = (value: string | undefined): boolean | string => {
	if (value === undefined) {
		return isProduction ? DEFAULT_PRODUCTION_TRUST_PROXY : false;
	}

	if (value === "true") return true;
	if (value === "false") return false;

	return value;
};


export const env = {
	nodeEnv: raw.NODE_ENV,
	isProduction,
	port: raw.PORT,
	host: raw.HOST,
	logLevel: raw.LOG_LEVEL,
	jwtSecret: raw.JWT_SECRET,
	corsOrigins: parseList(raw.CORS_ORIGINS ?? (isProduction ? DEFAULT_PRODUCTION_ORIGINS : DEFAULT_DEVELOPMENT_ORIGINS)),
	trustProxy: parseTrustProxy(raw.TRUST_PROXY),
	authCookieSameSite: raw.AUTH_COOKIE_SAMESITE ?? (isProduction ? "none" : "lax"),
	googleClientId: raw.GOOGLE_CLIENT_ID?.trim(),
} as const;
