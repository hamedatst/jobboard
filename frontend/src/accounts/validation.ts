export function validateFields(email: string, password: string, registering: boolean) {
  const errors: { email?: string; password?: string } = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }
  if (!password) {
    errors.password = "Enter your password.";
  } else if (registering && Array.from(password).length < 8) {
    errors.password = "Use at least 8 characters.";
  }
  return errors;
}
