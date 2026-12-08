import type { AppConfig } from "../config/env.js";
import { AppError } from "./AppError.js";
import { containsSensitiveData, SENSITIVE_DATA_MESSAGE } from "./sensitiveData.js";

export function hasServerSensitiveData(value: string, config: AppConfig): boolean {
  const secrets = [config.AI_API_KEY, config.JWT_SECRET, config.PROXY_CLIENT_IP_SECRET];
  return secrets.some((secret) => secret.trim() !== "" && value.includes(secret.trim())) ||
    containsSensitiveData(value);
}

export function assertNoSensitiveData(value: string, config: AppConfig): void {
  if (hasServerSensitiveData(value, config)) {
    throw new AppError(400, "VALIDATION_ERROR", SENSITIVE_DATA_MESSAGE);
  }
}
