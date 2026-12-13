const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+639\d{9}$/;

function text(value, field, maxLength, required = true) {
  if (typeof value !== "string") {
    if (!required && (value === undefined || value === null)) return null;
    throw new TypeError(`${field} must be text.`);
  }
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > maxLength) {
    throw new TypeError(`${field} is required and must be at most ${maxLength} characters.`);
  }
  return normalized || null;
}

function emailOrPhone(value) {
  const input = text(value, "Email or phone", 254);
  if (EMAIL_PATTERN.test(input)) {
    return { email: input.toLowerCase(), phone: null };
  }
  const digits = input.replace(/[\s()-]/g, "");
  const phone = digits.startsWith("09") && digits.length === 11
    ? `+63${digits.slice(1)}`
    : digits.startsWith("639") && digits.length === 12
      ? `+${digits}`
      : digits;
  if (!PHONE_PATTERN.test(phone)) {
    throw new TypeError("Enter a valid email address or Philippine mobile number.");
  }
  return { email: null, phone };
}

function phoneNumber(value) {
  const credentials = emailOrPhone(value);
  if (!credentials.phone) {
    throw new TypeError("Enter a valid Philippine mobile number.");
  }
  return credentials.phone;
}

function password(value) {
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") < 8 ||
      Buffer.byteLength(value, "utf8") > 72) {
    throw new TypeError("Password must be 8 to 72 bytes long.");
  }
  return value;
}

function positiveId(value, field = "ID") {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError(`${field} must be a positive integer.`);
  }
  return id;
}

module.exports = { emailOrPhone, password, phoneNumber, positiveId, text };
