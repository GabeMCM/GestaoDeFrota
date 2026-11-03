import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET_STRING = Deno.env.get("JWT_SECRET") || "frota_default_secret_key_change_in_production_2026";
const secretKey = new TextEncoder().encode(JWT_SECRET_STRING);

export interface TokenPayload {
  userId: string;
  name: string;
  email: string;
  role: "admin" | "driver";
}

/**
 * Cria um token JWT assinado para a sessão do usuário
 */
export async function createToken(payload: TokenPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d") // 30 dias para evitar deslogar motoristas em rota
    .sign(secretKey);
}

/**
 * Valida o token JWT e retorna o payload do usuário
 */
export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    return {
      userId: payload.userId as string,
      name: payload.name as string,
      email: payload.email as string,
      role: payload.role as ("admin" | "driver"),
    };
  } catch (_err) {
    return null;
  }
}

/**
 * Gera hash seguro para a senha
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return await bcrypt.hash(password, salt);
}

/**
 * Compara senha em texto puro com o hash gravado
 */
export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}
