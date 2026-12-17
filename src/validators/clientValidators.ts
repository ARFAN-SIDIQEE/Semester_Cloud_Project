const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s\-().]{7,20}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (!EMAIL_REGEX.test(trimmed)) return 'Enter a valid email address.';
  return null;
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Include at least one number.';
  return null;
}

export function validateRestaurantForm(input: {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.name.trim().length < 2) {
    errors.name = 'Restaurant name must be at least 2 characters.';
  }
  if (input.contactPerson.trim().length < 2) {
    errors.contactPerson = 'Contact person name is required.';
  }
  const emailErr = validateEmail(input.email);
  if (emailErr) errors.email = emailErr;
  if (!PHONE_REGEX.test(input.phone.trim())) {
    errors.phone = 'Enter a valid phone number (7–20 digits).';
  }
  if (input.address.trim().length < 5) {
    errors.address = 'Street address is required.';
  }
  return errors;
}

export function validateImageFileClient(file: File, maxMb = 10): string | null {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    return 'Only PNG, JPG, and JPEG menu images are supported.';
  }
  if (file.size === 0) {
    return 'Selected file is empty.';
  }
  if (file.size > maxMb * 1024 * 1024) {
    return `File exceeds maximum allowed size of ${maxMb} MB.`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
