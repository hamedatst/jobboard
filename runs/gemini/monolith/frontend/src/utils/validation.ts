const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export function validateEmailInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Email address is required.";
  }
  if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return "Enter a valid email address (for example, name@example.com).";
  }
  return null;
}

export function validateRegistrationPassword(value: string): string | null {
  if (!value) {
    return "Password is required.";
  }
  if (value.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!value.trim()) {
    return "Password cannot consist only of spaces.";
  }
  if (value.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  return null;
}

export function validateLoginPassword(value: string): string | null {
  if (!value) {
    return "Password is required.";
  }
  return null;
}

export function validateTextLength(
  value: string,
  options: { label: string; min: number; max: number }
): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return `${options.label} is required.`;
  }
  if (trimmed.length < options.min) {
    return `${options.label} must be at least ${options.min} characters.`;
  }
  if (trimmed.length > options.max) {
    return `${options.label} must be ${options.max} characters or fewer.`;
  }
  return null;
}

export function validateOptionalHttpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 2048 || /\s/.test(trimmed)) {
    return "Enter a valid absolute HTTP or HTTPS URL (for example, https://example.com/resume.pdf).";
  }
  try {
    const parsed = new URL(trimmed);
    const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
    const hasValidHost =
      Boolean(parsed.hostname) &&
      !parsed.hostname.startsWith(".") &&
      !parsed.hostname.endsWith(".") &&
      !parsed.hostname.includes("..") &&
      (parsed.hostname.includes(".") || parsed.hostname === "localhost");
    if (!isHttp || !hasValidHost) {
      return "Enter a valid absolute HTTP or HTTPS URL (for example, https://example.com/resume.pdf).";
    }
    return null;
  } catch {
    return "Enter a valid absolute HTTP or HTTPS URL (for example, https://example.com/resume.pdf).";
  }
}
