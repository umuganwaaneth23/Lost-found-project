function validateRequired(data, fields) {
  for (const field of fields) {
    if (data[field] === undefined || data[field] === null || String(data[field]).trim() === '') {
      return `The ${field} field is required.`;
    }
  }
  return null;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function itemFieldsValid(input) {
  const requiredError = validateRequired(
    input,
    ['item_name', 'category', 'description', 'location', 'item_date'],
  );
  if (requiredError) return requiredError;

  const date = String(input.item_date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'item_date must use YYYY-MM-DD format.';

  const [year, month, day] = date.split('-').map(Number);
  if (year < 1000) return 'item_date must be a valid calendar date.';
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    return 'item_date must be a valid calendar date.';
  }

  return null;
}

module.exports = { isValidEmail, itemFieldsValid, validateRequired };
