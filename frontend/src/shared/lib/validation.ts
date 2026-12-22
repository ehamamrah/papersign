/** Same loose check everywhere: something@something.tld. The API has the final say. */
export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
